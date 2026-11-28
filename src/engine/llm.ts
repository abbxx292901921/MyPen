import { PROVIDER_PRESETS } from "./config";
import type { PromptMessage } from "./prompt";
import type { AppSettings, ProviderPresetId } from "./types";

export function normalizeEndpoint(input: string): string {
  const raw = String(input || "").trim();
  if (!raw) throw new Error("No endpoint configured.");

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("Endpoint must be a valid URL starting with http:// or https://");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Endpoint must start with http:// or https://");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Do not embed credentials inside the endpoint URL.");
  }

  const trimmedPath = parsed.pathname.replace(/\/+$/, "");
  if (/\/chat\/completions$/i.test(trimmedPath)) {
    parsed.pathname = trimmedPath;
  } else {
    parsed.pathname = `${trimmedPath}/chat/completions`;
  }
  return parsed.toString();
}

export function modelsEndpoint(input: string): string {
  const raw = String(input || "").trim();
  if (!raw) throw new Error("No endpoint configured.");

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("Endpoint must be a valid URL starting with http:// or https://");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Endpoint must start with http:// or https://");
  }

  const basePath = parsed.pathname
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/i, "");
  parsed.pathname = `${basePath}/models`;
  return parsed.toString();
}

export function activeProviderBadge(settings: AppSettings): string {
  if (settings.mock || settings.preset === "offline") {
    return "Offline Demo";
  }
  const preset = PROVIDER_PRESETS[settings.preset] || PROVIDER_PRESETS.custom;
  const model = settings.model.trim() || "unconfigured";
  return `${preset.shortLabel} · ${model}`;
}

export function validateConnectionPreflight(settings: AppSettings): void {
  if (settings.mock || settings.preset === "offline") return;

  normalizeEndpoint(settings.endpoint);
  if (!settings.model.trim()) {
    throw new Error("Choose or enter a model ID in Settings before sending a turn.");
  }
  const preset = PROVIDER_PRESETS[settings.preset as ProviderPresetId];
  const needsKey = preset ? preset.requiresKey : false;
  if (needsKey && !settings.apiKey.trim()) {
    throw new Error(
      `${preset.label} requires an API key. Enter your key in Settings or switch to Offline Demo.`,
    );
  }
}

export function buildChatRequest(
  settings: AppSettings,
  messages: PromptMessage[],
): { url: string; headers: Record<string, string>; body: string } {
  const url = normalizeEndpoint(settings.endpoint);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream",
  };
  if (settings.apiKey.trim()) {
    headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
  }

  // Preserve temperature === 0 cleanly instead of falling back via ||
  const parsedTemp = Number(settings.temperature);
  const temperature = Number.isFinite(parsedTemp)
    ? Math.max(0, Math.min(2, parsedTemp))
    : 0.9;

  const parsedMaxTokens = Number(settings.maxTokens);
  const maxTokens = Number.isFinite(parsedMaxTokens)
    ? Math.max(256, Math.min(8192, Math.round(parsedMaxTokens)))
    : 1400;

  return {
    url,
    headers,
    body: JSON.stringify({
      model: settings.model.trim(),
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: true,
    }),
  };
}

export interface StreamSseResult {
  fullText: string;
}

export async function parseSseStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onToken?: (token: string) => void,
): Promise<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";

  const processLine = (rawLine: string) => {
    const line = rawLine.replace(/\r$/, "").trim();
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(data) as Record<string, unknown>;
    } catch {
      return;
    }
    if (json?.error && typeof json.error === "object") {
      const errObj = json.error as Record<string, unknown>;
      throw new Error(String(errObj.message || "The endpoint reported an error."));
    }
    const token = extractDelta(json);
    if (token) {
      full += token;
      onToken?.(token);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      // Flush remaining decoder bytes and parse the final buffer even without trailing newline
      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const rem of buffer.split("\n")) {
          processLine(rem);
        }
      }
      break;
    }
    buffer += decoder.decode(value, { stream: true });

    let newline: number;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      processLine(line);
    }
  }

  return full;
}

export async function streamChat({
  settings,
  messages,
  signal,
  onToken,
}: {
  settings: AppSettings;
  messages: PromptMessage[];
  signal?: AbortSignal;
  onToken?: (token: string) => void;
}): Promise<string> {
  validateConnectionPreflight(settings);
  const req = buildChatRequest(settings, messages);

  let response: Response;
  try {
    response = await fetch(req.url, {
      method: "POST",
      headers: req.headers,
      body: req.body,
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new Error(
      `Network or CORS error reaching ${req.url}. Verify endpoint CORS policy and network connectivity.`,
    );
  }

  if (!response.ok) {
    throw new Error(await errorText(response));
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/event-stream") || !response.body) {
    const json = (await response.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const text = extractContent(json);
    if (!text) throw new Error("The endpoint returned no text.");
    onToken?.(text);
    return text;
  }

  const full = await parseSseStream(response.body.getReader(), onToken);
  if (!full.trim()) throw new Error("The model returned an empty reply.");
  return full;
}

export async function fetchModels(settings: AppSettings): Promise<string[]> {
  const url = modelsEndpoint(settings.endpoint);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (settings.apiKey.trim()) {
    headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
  }

  let response: Response;
  try {
    response = await fetch(url, { headers });
  } catch {
    throw new Error(
      `CORS or network error calling ${url}. Some providers disallow browser /models requests; you can still enter a model ID manually.`,
    );
  }

  if (!response.ok) {
    throw new Error(await errorText(response));
  }
  const json = (await response.json().catch(() => null)) as
    | { data?: Array<{ id?: string }> }
    | Array<{ id?: string }>
    | null;
  const rows = Array.isArray((json as { data?: unknown })?.data)
    ? (json as { data: Array<{ id?: string }> }).data
    : Array.isArray(json)
      ? json
      : [];
  return rows
    .map((r) => (typeof r?.id === "string" ? r.id.trim() : ""))
    .filter(Boolean)
    .slice(0, 200);
}

export async function testConnection(settings: AppSettings): Promise<{
  ok: boolean;
  models: string[];
  message: string;
}> {
  if (settings.mock || settings.preset === "offline") {
    return {
      ok: true,
      models: ["aurora-demo"],
      message: "Offline Demo active — no network call required.",
    };
  }
  const preset = PROVIDER_PRESETS[settings.preset as ProviderPresetId];
  if (preset?.requiresKey && !settings.apiKey.trim()) {
    throw new Error(`Add an API key for ${preset.label} first.`);
  }
  const models = await fetchModels(settings);
  return {
    ok: true,
    models,
    message: models.length
      ? `Connected · ${models.length} models visible.`
      : "Connected · endpoint responded cleanly.",
  };
}

function extractDelta(json: Record<string, unknown>): string {
  const choices = Array.isArray(json?.choices) ? json.choices : [];
  const choice = choices[0] as Record<string, unknown> | undefined;
  if (!choice) return "";
  const delta = choice.delta as Record<string, unknown> | undefined;
  const message = choice.message as Record<string, unknown> | undefined;
  return String(
    delta?.content || delta?.text || message?.content || choice.text || "",
  );
}

function extractContent(json: Record<string, unknown> | null): string {
  if (!json) return "";
  const choices = Array.isArray(json?.choices) ? json.choices : [];
  const choice = choices[0] as Record<string, unknown> | undefined;
  if (!choice) return "";
  const message = choice.message as Record<string, unknown> | undefined;
  const delta = choice.delta as Record<string, unknown> | undefined;
  return String(message?.content || choice.text || delta?.content || "");
}

async function errorText(response: Response): Promise<string> {
  let body = "";
  try {
    body = await response.text();
  } catch {
    body = "";
  }
  body = body.replace(/\s+/g, " ").trim().slice(0, 320);
  if (response.status === 401 || response.status === 403) {
    return `Authentication failed (${response.status}): check your API key.${body ? ` ${body}` : ""}`;
  }
  if (response.status === 404) {
    return `Endpoint returned 404 Not Found: verify the base URL.${body ? ` ${body}` : ""}`;
  }
  if (response.status === 429) {
    return `Rate limited (429): wait briefly and retry.${body ? ` ${body}` : ""}`;
  }
  return `Endpoint ${response.status}${response.statusText ? ` ${response.statusText}` : ""}${body ? `: ${body}` : ""}`;
}
