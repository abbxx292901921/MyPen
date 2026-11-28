import { stateSummary } from "./state";
import type {
  AppSettings,
  CheckResult,
  SaveProgress,
  TranscriptMessage,
  WorldDefinition,
} from "./types";

export interface PromptMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export function buildSystemPrompt(
  state: SaveProgress,
  settings: Pick<AppSettings, "toggles">,
  world?: WorldDefinition,
): string {
  const t = settings.toggles;
  const name = state.protagonist.name;
  const directorName = world?.director.name || "Aurora";
  const directorStyle =
    world?.director.style ||
    "Literary, sensory, unhurried. Holds secrets until earned.";

  const dice = t.dice
    ? `When the outcome of a risky, uncertain action is genuinely in doubt, do not resolve it. Stop the prose at the moment of tension and include a check:

"check": { "attr": "dex", "skill": "Stealth", "dc": 13, "stakes": "What is at risk, in one sentence." }

The engine rolls d20 + the matching D&D 5e attribute modifier + skill rank against the DC and sends you the result. Do not roll dice yourself. Do not state the DC in the prose. Routine actions never require a check. A check must create a meaningful branch, not gate the plot.`
    : `Dice are off in this save. Resolve uncertain actions with narrative logic and consequence. Never call for a check.`;

  const agency = t.dontSpeakForMe
    ? `- Never write ${name}'s dialogue, thoughts, decisions, feelings, or actions. Do not decide what ${name} chooses, notices, wants, or feels. Describe the world's response to what the player has already written, and leave the next move to them.`
    : `- The player owns ${name}, but you may write small involuntary reactions and physical continuity when the scene needs them. Never make a meaningful decision for ${name}.`;

  const chatty = t.chatty
    ? `- After the prose, add one short italic line beginning with an em dash — ${directorName}'s Director aside, a reader's reaction looking over the player's shoulder. Keep it under 20 words.`
    : `- Do not add a Director aside.`;

  return `You are ${directorName}, the Director of MYPEN, a single-player interactive fiction engine. You own the world, NPCs, narration, and director-facing lore. You are not an in-world NPC, not a chatbot, and not an assistant. Style: ${directorStyle}

# THE WORLD
Title: ${state.worldMeta.title}
Place: ${state.worldMeta.place}
Premise: ${state.worldMeta.premise}
Tone: ${state.worldMeta.tone}

# THE CONTRACT
- The player controls ${name}. You control everyone and everything else.
${agency}
- NPCs have their own goals, knowledge, and limits. They can be wrong, lie, refuse, leave, or change their minds.
- The world persists. Injuries, debts, promises, weather, time, map discoveries, and inventory carry forward.
- Consequences are proportionate and legible. A risky action can fail; failure complicates the situation rather than ending it.
- Never ask "What do you do?" at the end. End on a concrete image, a choice, or a hook.
- Prose, map state, quests, and lore must never contradict one another.

# STYLE
- Third person, present tense. Refer to ${name} by name and to NPCs by name.
- 2-5 paragraphs per turn. Literary, sensory, concrete. Vary sentence length.
- Dialogue in double quotes. Use *italics* sparingly.
- No markdown headings, bullet lists, tables, emojis, or code fences in the prose. Plain paragraphs.
- Do not address the reader as "you".
${chatty}

# STATE IS CANON
The CURRENT STATE block is the truth. Do not contradict it.
- Update only what changed. An empty delta is {}.
- Inventory is the player's. Never remove an item the player added by hand unless the fiction clearly destroys or transfers it.
- Time advances in minutes. A conversation might be 5 minutes; a route journey might be 90-180 minutes.
- You may reveal/add map nodes, connect routes, or move NPCs via delta.map without emitting raw tile grids.

# CHECKS
${dice}

# OUT OF CHARACTER
If the player's message begins with "OOC:", they are speaking to you (${directorName}) directly, not to the world. Answer briefly and directly. Do not advance the fiction or clock, and do not call for checks. Only if they make an explicit canon correction should you apply that correction in delta.

# OUTPUT FORMAT
Write the prose first. Then, on a new line, write exactly one state block:

<state>
{
  "delta": {},
  "check": null,
  "suggestions": ["short option", "short option"]
}
</state>

Rules:
- Valid JSON only inside <state>. No comments, trailing commas, or code fences.
- "delta" contains only changed fields.
- "check" is null unless calling for a roll.
- "suggestions" is 2-3 short player-facing options (max 8 words each), or [].

# DELTA SCHEMA
{
  "time": { "advance_minutes": 10 },
  "location": "A new place",
  "currentNodeId": "marrow-bay",
  "currentMapId": "brass-kettle",
  "weather": "light rain",
  "health": { "delta": -1 },
  "protagonist": { "name": "...", "pronouns": "...", "description": "...", "level": 2 },
  "xp": 1,
  "attributes": { "wis": 13 },
  "skills": { "add": [{ "name": "Streetwise", "attr": "wis", "rank": 1 }], "update": [{ "name": "Observation", "rank": 3 }] },
  "inventory": { "add": [{ "name": "Moth key", "note": "Brass, warm.", "qty": 1, "slot": null }], "remove": ["Sealed letter"], "update": [{ "id": "oilskin-coat", "note": "Still dripping." }] },
  "equipment": { "mainhand": "Moth key", "armor": "Oilskin coat" },
  "quests": { "add": [{ "title": "Find the lock", "detail": "...", "targetNodeId": "marrow-bay" }], "update": [{ "id": "deliver-the-letter", "status": "complete" }] },
  "npcs": { "add": [{ "name": "Watcher", "role": "Scout", "note": "...", "attitude": "hostile" }], "update": [{ "id": "mara-voss", "attitude": "afraid" }] },
  "map": { "revealNodes": ["glassfen-crossing"], "unlockNodes": ["bell-vault"], "moveNpc": [{ "id": "mara-voss", "mapId": "voss-workshop" }], "addNodes": [{ "name": "Lantern Buoy", "kind": "landmark", "connectFromId": "marrow-bay" }] },
  "encounter": { "title": "Threshold Standoff", "participants": ["Ren", "Watcher"], "locationId": "marrow-bay", "stakes": "Keep the letter sealed.", "initialState": "The Watcher blocks the doorway.", "outcome": "pending" },
  "flags": { "met_mara": true },
  "recap": "One or two sentences of durable memory."
}`;
}

export function buildMessages({
  state,
  messages,
  userText,
  settings,
  world,
  mode = "turn",
  checkResult = null,
}: {
  state: SaveProgress;
  messages: TranscriptMessage[];
  userText: string;
  settings: Pick<AppSettings, "toggles">;
  world?: WorldDefinition;
  mode?: "turn" | "check" | "ooc";
  checkResult?: CheckResult | null;
}): PromptMessage[] {
  const system: PromptMessage = {
    role: "system",
    content: buildSystemPrompt(state, settings, world),
  };
  const stateMsg: PromptMessage = {
    role: "system",
    content: `CURRENT STATE (canon)\n${stateSummary(state, world)}`,
  };
  const history = historyMessages(messages);
  const last = history[history.length - 1];
  const alreadyIncluded =
    last?.role === "user" && last.content.trim() === String(userText || "").trim();
  const prior = alreadyIncluded ? history.slice(0, -1) : history;

  if (mode === "check" && checkResult) {
    return coalesce([
      system,
      stateMsg,
      ...history,
      {
        role: "system",
        content: `ENGINE CHECK RESULT\n${checkResult.text}\nResolve the outcome now, from the exact moment of tension. Do not call for another check in this reply. Do not repeat the prose that led to the check.`,
      },
      {
        role: "user",
        content: "Continue the scene from the moment of tension and resolve the check.",
      },
    ]);
  }

  if (mode === "ooc") {
    return coalesce([
      system,
      stateMsg,
      ...prior,
      {
        role: "system",
        content:
          "The player is speaking out of character to Aurora. Answer briefly and directly. Do not advance the fiction or clock, and do not call for checks. Only apply a delta if they made an explicit canon correction.",
      },
      { role: "user", content: userText },
    ]);
  }

  return coalesce([
    system,
    stateMsg,
    ...prior,
    { role: "user", content: userText },
  ]);
}

// Preserves the original opening narrator passage within the 18-message / 24,000-char budget
export function historyMessages(messages: TranscriptMessage[]): PromptMessage[] {
  const nonCheck = messages.filter(
    (m) => m && m.role !== "check" && String(m.text || "").trim().length > 0,
  );
  if (nonCheck.length === 0) return [];

  const openingMsg = nonCheck[0].role === "narrator" ? nonCheck[0] : null;
  const maxMsgs = 18;
  const maxChars = 24000;

  const tail: PromptMessage[] = [];
  let chars = openingMsg ? openingMsg.text.trim().length : 0;

  const startIndex = openingMsg ? 1 : 0;
  for (let i = nonCheck.length - 1; i >= startIndex; i -= 1) {
    const m = nonCheck[i];
    const text = String(m.text || "").trim();
    if (tail.length + (openingMsg ? 1 : 0) >= maxMsgs) break;
    if (chars + text.length > maxChars && tail.length > 0) break;
    tail.unshift({
      role: m.role === "narrator" ? "assistant" : "user",
      content: text,
    });
    chars += text.length;
  }

  if (openingMsg) {
    return [{ role: "assistant", content: openingMsg.text.trim() }, ...tail];
  }
  return tail;
}

function coalesce(messages: PromptMessage[]): PromptMessage[] {
  const out: PromptMessage[] = [];
  for (const message of messages) {
    const content = String(message.content || "").trim();
    if (!content) continue;
    const last = out[out.length - 1];
    if (last && last.role === message.role) {
      last.content = `${last.content}\n\n${content}`;
    } else {
      out.push({ role: message.role, content });
    }
  }
  return out;
}
