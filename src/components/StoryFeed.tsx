import React, { useEffect, useRef, useState } from "react";
import { Pencil, Trash2, ArrowDown, Sparkles } from "lucide-react";
import { parseRichParagraphs } from "../engine/security";
import { visibleStreamText } from "../engine/protocol";
import { AuroraAvatar } from "./AuroraAvatar";
import type {
  AppSettings,
  PendingCheckState,
  SaveProgress,
  TranscriptMessage,
} from "../engine/types";

interface StoryFeedProps {
  messages: TranscriptMessage[];
  state: SaveProgress;
  settings: AppSettings;
  busy: boolean;
  streamRaw: string | null;
  pendingCheck: PendingCheckState | null;
  onSelectSuggestion: (text: string) => void;
  onEditMessage: (id: string, nextText: string) => Promise<void>;
  onDeleteMessage: (id: string) => Promise<void>;
  onResolvePendingCheck: () => void;
}

export const StoryFeed: React.FC<StoryFeedProps> = ({
  messages,
  state,
  settings,
  busy,
  streamRaw,
  pendingCheck,
  onSelectSuggestion,
  onEditMessage,
  onDeleteMessage,
  onResolvePendingCheck,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [followBottom, setFollowBottom] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState("");

  const reduceMotion = !settings.toggles.motion;

  const scrollToBottom = (instant = false) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: instant || reduceMotion ? "auto" : "smooth",
    });
  };

  useEffect(() => {
    if (followBottom) {
      scrollToBottom(true);
    }
  }, [messages.length, streamRaw]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    setFollowBottom(gap < 90);
  };

  let lastNarratorIndex = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === "narrator") {
      lastNarratorIndex = i;
      break;
    }
  }

  const startEdit = (msg: TranscriptMessage) => {
    setEditingId(msg.id);
    setDraftText(msg.text);
  };

  const saveEdit = async (id: string) => {
    const trimmed = draftText.trim();
    if (!trimmed) return;
    await onEditMessage(id, trimmed);
    setEditingId(null);
  };

  const renderRichNodes = (text: string) => {
    const paragraphs = parseRichParagraphs(text);
    return paragraphs.map((segments, pIdx) => (
      <p key={pIdx}>
        {segments.map((seg, sIdx) => {
          if (seg.type === "dialogue") {
            return (
              <span key={sIdx} className="dialogue">
                {seg.value}
              </span>
            );
          }
          if (seg.type === "aside") {
            return (
              <span key={sIdx} className="aside">
                {seg.value}
              </span>
            );
          }
          if (seg.type === "strong") {
            return <strong key={sIdx}>{seg.value}</strong>;
          }
          if (seg.type === "em") {
            return <em key={sIdx}>{seg.value}</em>;
          }
          return <React.Fragment key={sIdx}>{seg.value}</React.Fragment>;
        })}
      </p>
    ));
  };

  return (
    <div className="relative flex-1 min-h-0 overflow-hidden bg-[var(--bg)]">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        aria-live="polite"
        data-testid="story-feed"
        className="h-full overflow-y-auto mypen-scroll px-5 sm:px-10 lg:px-14 pt-6 pb-14"
      >
        {messages.length === 0 && (
          <p className="max-w-[720px] mx-auto text-sm italic font-literary text-[var(--ink-faint)]">
            The page is blank. Write the first line, or restart the scenario from the menu.
          </p>
        )}

        {messages.map((msg, idx) => {
          if (editingId === msg.id && msg.role !== "check") {
            return (
              <article key={msg.id} className="max-w-[720px] mx-auto mb-7">
                <label className="sr-only" htmlFor={`edit-${msg.id}`}>
                  Edit passage
                </label>
                <textarea
                  id={`edit-${msg.id}`}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  rows={4}
                  className="w-full rounded-lg border border-[var(--brass)] bg-[var(--panel)] p-3 font-literary text-[16px] text-[var(--ink)] leading-relaxed"
                />
                <div className="flex justify-end gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="px-3 py-1.5 rounded-md border border-[var(--line)] text-xs text-[var(--ink-dim)] hover:text-[var(--ink)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveEdit(msg.id)}
                    className="px-3 py-1.5 rounded-md bg-[var(--brass)] text-[#1a1208] text-xs font-semibold"
                  >
                    Save passage
                  </button>
                </div>
              </article>
            );
          }

          if (msg.role === "check") {
            const res = msg.result;
            const check = msg.check;
            const label =
              res?.label ||
              (check?.skill
                ? `${check.skill} check`
                : `${(check?.attr || "wis").toUpperCase()} check`);
            const outcomeText = !res
              ? "Rolling…"
              : res.crit === "success"
                ? "Critical success"
                : res.crit === "failure"
                  ? "Critical failure"
                  : res.success
                    ? "Success"
                    : "Failure";
            const borderCls = !res
              ? "border-[var(--line)]"
              : res.success
                ? "border-[var(--teal)]/50"
                : "border-[var(--rose)]/50";
            const outcomeColor = !res
              ? "text-[var(--brass)]"
              : res.success
                ? "text-[var(--teal)]"
                : "text-[var(--rose)]";
            const formula = res
              ? `d20 ${res.roll} ${res.modifier >= 0 ? "+" : "−"} ${Math.abs(res.modifier)} = ${res.total}`
              : "rolling…";

            return (
              <div
                key={msg.id}
                data-testid="check-card"
                className={`group max-w-[720px] mx-auto mb-7 rounded-xl border ${borderCls} bg-[var(--panel)] px-4 py-3.5`}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-xs font-semibold tracking-wider uppercase text-[var(--ink)]">
                    {label}
                  </span>
                  <span className="font-mono-tab text-xs text-[var(--ink-faint)]">
                    {formula}
                  </span>
                </div>
                {check?.stakes && (
                  <p className="mt-1.5 text-xs text-[var(--ink-dim)] leading-relaxed">
                    {check.stakes}
                  </p>
                )}
                <div className="flex items-center justify-between gap-2 mt-2.5">
                  <span className={`font-mono-tab text-xs font-medium ${outcomeColor}`}>
                    {outcomeText}
                  </span>
                  {/* Visible on hover AND keyboard focus-within */}
                  <div className="opacity-60 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onDeleteMessage(msg.id)}
                      aria-label={`Delete check ${label}`}
                      className="p-1.5 rounded-md text-[var(--ink-faint)] hover:text-[var(--rose)] focus-visible:opacity-100 disabled:opacity-30"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          if (msg.role === "ooc" || msg.isDirectorNote) {
            return (
              <article
                key={msg.id}
                className="group max-w-[720px] mx-auto mb-7 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3.5"
              >
                <div className="flex items-center gap-2.5 mb-2">
                  <AuroraAvatar size={22} />
                  <span className="text-[11px] font-medium tracking-wider uppercase text-[var(--teal)]">
                    {msg.role === "ooc" ? "You (OOC)" : "Aurora · Director"}
                  </span>
                </div>
                <div className="text-sm text-[var(--ink-dim)] leading-relaxed">
                  {renderRichNodes(msg.text)}
                </div>
                <div className="flex justify-end gap-1 mt-2 opacity-60 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => startEdit(msg)}
                    aria-label="Edit OOC note"
                    className="p-1.5 rounded-md text-[var(--ink-faint)] hover:text-[var(--ink)] disabled:opacity-30"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onDeleteMessage(msg.id)}
                    aria-label="Delete OOC note and rewind"
                    className="p-1.5 rounded-md text-[var(--ink-faint)] hover:text-[var(--rose)] disabled:opacity-30"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          }

          if (msg.role === "user") {
            return (
              <article
                key={msg.id}
                className="group max-w-[720px] mx-auto mb-7 pl-4 border-l border-[var(--brass)]/60"
              >
                <div className="text-[10px] tracking-widest uppercase text-[var(--brass)] mb-1">
                  {state.protagonist.name}
                </div>
                <div
                  className={`font-literary text-[17px] leading-relaxed text-[var(--ink)] whitespace-pre-wrap ${
                    settings.toggles.italicUser ? "italic" : ""
                  }`}
                >
                  {msg.text}
                </div>
                <div className="flex justify-end gap-1 mt-1.5 opacity-60 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => startEdit(msg)}
                    aria-label="Edit player passage"
                    className="p-1.5 rounded-md text-[var(--ink-faint)] hover:text-[var(--ink)] disabled:opacity-30"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onDeleteMessage(msg.id)}
                    aria-label="Delete player passage and rewind"
                    className="p-1.5 rounded-md text-[var(--ink-faint)] hover:text-[var(--rose)] disabled:opacity-30"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          }

          // Narrator passage
          const isLastNarrator = idx === lastNarratorIndex;
          return (
            <article
              key={msg.id}
              data-testid="narrator-passage"
              className="group max-w-[720px] mx-auto mb-8"
            >
              <div className="prose-reading text-[var(--ink)]">
                {renderRichNodes(msg.text)}
              </div>
              <div className="flex justify-end gap-1 mt-2 opacity-60 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => startEdit(msg)}
                  aria-label="Edit narrator passage"
                  className="p-1.5 rounded-md text-[var(--ink-faint)] hover:text-[var(--ink)] disabled:opacity-30"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onDeleteMessage(msg.id)}
                  aria-label="Delete narrator passage and rewind"
                  className="p-1.5 rounded-md text-[var(--ink-faint)] hover:text-[var(--rose)] disabled:opacity-30"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {isLastNarrator &&
                !busy &&
                !pendingCheck &&
                Array.isArray(msg.suggestions) &&
                msg.suggestions.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-4">
                    {msg.suggestions.map((sug, sIdx) => (
                      <button
                        key={sIdx}
                        type="button"
                        onClick={() => onSelectSuggestion(sug)}
                        className="px-3.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel)] text-xs text-[var(--ink-dim)] hover:border-[var(--brass)] hover:text-[var(--brass)] text-left transition-colors"
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                )}
            </article>
          );
        })}

        {/* Pending Check Recovery Action (when a check rolled before reload/Stop/error) */}
        {pendingCheck && !busy && (
          <div className="max-w-[720px] mx-auto mb-8 rounded-xl border border-[var(--brass)]/60 bg-[var(--panel)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--brass)]">
                Pending Check Resolution
              </div>
              <p className="text-xs text-[var(--ink-dim)] mt-1">
                {pendingCheck.result.text} — ready for Aurora to narrate the outcome.
              </p>
            </div>
            <button
              type="button"
              onClick={onResolvePendingCheck}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--brass)] text-[#1a1208] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Resolve with Aurora</span>
            </button>
          </div>
        )}

        {/* Live streaming bubble */}
        {streamRaw !== null && (
          <article className="max-w-[720px] mx-auto mb-8">
            <div
              className={`prose-reading text-[var(--ink)] whitespace-pre-wrap ${
                !reduceMotion ? "streaming-caret" : ""
              }`}
            >
              {visibleStreamText(streamRaw) || "…"}
            </div>
          </article>
        )}
      </div>

      {!followBottom && (
        <button
          type="button"
          onClick={() => scrollToBottom(false)}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[var(--line)] bg-[var(--panel)] text-xs text-[var(--ink-dim)] hover:border-[var(--brass)] hover:text-[var(--brass)] shadow-lg"
        >
          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Latest</span>
        </button>
      )}
    </div>
  );
};
