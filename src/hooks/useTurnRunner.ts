import { useCallback, useMemo, useRef, useState } from "react";
import { streamChat, validateConnectionPreflight } from "../engine/llm";
import { generateMockReply } from "../engine/mockDirector";
import { buildMessages } from "../engine/prompt";
import { parseDirectorReply } from "../engine/protocol";
import { regenerateId } from "../engine/security";
import {
  applyDelta,
  clone,
  hydrateProgress,
  resolveCheck,
} from "../engine/state";
import {
  findPendingCheckForRecovery,
  TurnTokenManager,
} from "../engine/turnController";
import {
  deleteMessagesFrom,
  listMessages,
  putMessage,
} from "../services/db";
import type {
  AppSettings,
  PendingCheckState,
  SaveProgress,
  TranscriptMessage,
  WorldDefinition,
} from "../engine/types";

export function useTurnRunner({
  settings,
  busy,
  setBusy,
  activeSave,
  activeWorld,
  messages,
  setMessages,
  nextTimestamp,
  persistSaveAndCache,
  persistWorldAndCache,
  showToast,
  onOpenSettings,
  tokenMgrRef,
}: {
  settings: AppSettings;
  busy: boolean;
  setBusy: React.Dispatch<React.SetStateAction<boolean>>;
  activeSave: SaveProgress | null;
  activeWorld: WorldDefinition | null;
  messages: TranscriptMessage[];
  setMessages: React.Dispatch<React.SetStateAction<TranscriptMessage[]>>;
  nextTimestamp: (existing?: TranscriptMessage[]) => number;
  persistSaveAndCache: (nextSave: SaveProgress) => Promise<SaveProgress>;
  persistWorldAndCache: (nextWorld: WorldDefinition) => Promise<void>;
  showToast: (message: string, tone?: "info" | "warn" | "error") => void;
  onOpenSettings: () => void;
  tokenMgrRef: React.MutableRefObject<TurnTokenManager>;
}) {
  const [composerText, setComposerText] = useState("");
  const [streamRaw, setStreamRaw] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const pendingCheck: PendingCheckState | null = useMemo(() => {
    if (!activeSave) return null;
    return findPendingCheckForRecovery(activeSave, messages);
  }, [activeSave, messages]);

  const requestDirectorText = useCallback(
    async ({
      state,
      history,
      userText,
      mode,
      checkResult,
      world,
      signal,
      token,
    }: {
      state: SaveProgress;
      history: TranscriptMessage[];
      userText: string;
      mode: "turn" | "check" | "ooc";
      checkResult?: PendingCheckState["result"] | null;
      world: WorldDefinition;
      signal: AbortSignal;
      token: number;
    }): Promise<string> => {
      if (settings.mock || settings.preset === "offline") {
        const reply = generateMockReply({
          state,
          userText,
          mode,
          checkResult,
          settings,
          world,
        });
        if (!settings.toggles.motion) {
          return reply;
        }
        const visiblePart = reply.split("<state>")[0];
        const stepSize = 24;
        for (let i = stepSize; i < visiblePart.length; i += stepSize) {
          if (signal.aborted || !tokenMgrRef.current.isCurrent(token)) {
            throw new DOMException("Aborted", "AbortError");
          }
          setStreamRaw(visiblePart.slice(0, i));
          await new Promise((r) => window.setTimeout(r, 14));
        }
        return reply;
      }

      const promptMessages = buildMessages({
        state,
        messages: history,
        userText,
        settings,
        world,
        mode,
        checkResult: checkResult || null,
      });

      return streamChat({
        settings,
        messages: promptMessages,
        signal,
        onToken: (tok) => {
          if (tokenMgrRef.current.isCurrent(token)) {
            setStreamRaw((prev) => (prev ?? "") + tok);
          }
        },
      });
    },
    [settings, tokenMgrRef],
  );

  const runCheckContinuation = useCallback(
    async ({
      stateAfterCheck,
      history,
      world,
      pending,
      token,
      signal,
    }: {
      stateAfterCheck: SaveProgress;
      history: TranscriptMessage[];
      world: WorldDefinition;
      pending: PendingCheckState;
      token: number;
      signal: AbortSignal;
    }) => {
      setStreamRaw("");
      const rawReply = await requestDirectorText({
        state: stateAfterCheck,
        history,
        userText: "",
        mode: "check",
        checkResult: pending.result,
        world,
        signal,
        token,
      });

      if (!tokenMgrRef.current.isCurrent(token) || signal.aborted) return;

      const parsed = parseDirectorReply(rawReply);
      if (parsed.warning === "missing_state_block") {
        showToast(
          "Director omitted <state> block — prose applied with empty state delta.",
          "warn",
        );
      } else if (parsed.warning) {
        showToast(
          `State block warning (${parsed.error || parsed.warning}); world state left unchanged.`,
          "warn",
        );
      }

      const applied = applyDelta(stateAfterCheck, parsed.delta, { world });
      const resolvedState: SaveProgress = {
        ...applied.state,
        pendingCheck: null,
        turn: applied.state.turn + 1,
      };
      if (applied.worldUpdated) {
        await persistWorldAndCache(applied.worldUpdated);
      }

      const narratorMsg: TranscriptMessage = {
        id: regenerateId("msg"),
        saveId: resolvedState.id,
        role: "narrator",
        text: parsed.prose || rawReply,
        createdAt: nextTimestamp(history),
        suggestions: parsed.suggestions,
        stateBefore: clone(stateAfterCheck),
        stateAfter: clone(resolvedState),
      };

      await putMessage(narratorMsg);
      await persistSaveAndCache(resolvedState);
      if (tokenMgrRef.current.isCurrent(token)) {
        setMessages((prev) => [...prev, narratorMsg]);
      }
    },
    [
      nextTimestamp,
      persistSaveAndCache,
      persistWorldAndCache,
      requestDirectorText,
      setMessages,
      showToast,
      tokenMgrRef,
    ],
  );

  const runTurn = useCallback(
    async (rawInput: string) => {
      if (!activeSave || !activeWorld || busy) return;
      const text = rawInput.trim();
      const isContinue = text.length === 0;

      try {
        validateConnectionPreflight(settings);
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : "Invalid connection configuration.",
          "error",
        );
        onOpenSettings();
        return;
      }

      const token = tokenMgrRef.current.next();
      const controller = new AbortController();
      abortRef.current = controller;
      setBusy(true);
      setStreamRaw("");

      let committedUserMsg: TranscriptMessage | null = null;
      const stateSnapshotBefore = clone(activeSave);
      let workingHistory = [...messages];

      try {
        const isOoc = /^ooc:/i.test(text);
        const allowCanonCorrection =
          isOoc && /\b(canon|correction|fix state|retcon)\b/i.test(text);

        if (!isContinue) {
          const userMsg: TranscriptMessage = {
            id: regenerateId("msg"),
            saveId: activeSave.id,
            role: isOoc ? "ooc" : "user",
            text,
            createdAt: nextTimestamp(workingHistory),
            stateBefore: stateSnapshotBefore,
          };
          await putMessage(userMsg);
          committedUserMsg = userMsg;
          workingHistory = [...workingHistory, userMsg];
          setMessages(workingHistory);
          setComposerText("");
        }

        const promptText = isOoc
          ? text.replace(/^ooc:\s*/i, "").trim()
          : text;

        const rawReply = await requestDirectorText({
          state: activeSave,
          history: workingHistory,
          userText: promptText,
          mode: isOoc ? "ooc" : "turn",
          world: activeWorld,
          signal: controller.signal,
          token,
        });

        if (!tokenMgrRef.current.isCurrent(token) || controller.signal.aborted) {
          return;
        }

        const parsed = parseDirectorReply(rawReply);
        if (parsed.warning === "missing_state_block") {
          showToast(
            "Director omitted <state> block — prose applied cleanly.",
            "warn",
          );
        } else if (parsed.warning) {
          showToast(
            `State block could not be parsed (${parsed.error || parsed.warning}).`,
            "warn",
          );
        }

        const applied = applyDelta(activeSave, parsed.delta, {
          ooc: isOoc,
          allowCanonCorrection,
          world: activeWorld,
        });
        let nextWorld = activeWorld;
        if (applied.worldUpdated) {
          nextWorld = applied.worldUpdated;
          await persistWorldAndCache(nextWorld);
        }

        const wantsCheck =
          Boolean(parsed.check) && settings.toggles.dice && !isOoc;
        let nextState: SaveProgress = {
          ...applied.state,
          turn: isOoc
            ? applied.state.turn
            : applied.state.turn + (wantsCheck ? 0 : 1),
        };

        const narratorMsg: TranscriptMessage = {
          id: regenerateId("msg"),
          saveId: nextState.id,
          role: "narrator",
          text: parsed.prose || rawReply,
          createdAt: nextTimestamp(workingHistory),
          isDirectorNote: isOoc,
          suggestions: wantsCheck ? [] : parsed.suggestions,
          stateBefore: stateSnapshotBefore,
          stateAfter: clone(nextState),
        };

        await putMessage(narratorMsg);
        workingHistory = [...workingHistory, narratorMsg];
        setMessages(workingHistory);

        if (wantsCheck && parsed.check) {
          const result = resolveCheck(nextState, parsed.check);
          const checkMsg: TranscriptMessage = {
            id: regenerateId("msg"),
            saveId: nextState.id,
            role: "check",
            text: result.text,
            createdAt: nextTimestamp(workingHistory),
            check: parsed.check,
            result,
            stateBefore: clone(nextState),
          };
          const pending: PendingCheckState = {
            checkMessageId: checkMsg.id,
            check: parsed.check,
            result,
          };
          nextState = {
            ...nextState,
            pendingCheck: pending,
          };
          checkMsg.stateAfter = clone(nextState);
          await putMessage(checkMsg);
          await persistSaveAndCache(nextState);
          workingHistory = [...workingHistory, checkMsg];
          setMessages(workingHistory);

          await runCheckContinuation({
            stateAfterCheck: nextState,
            history: workingHistory,
            world: nextWorld,
            pending,
            token,
            signal: controller.signal,
          });
        } else {
          await persistSaveAndCache(nextState);
        }
      } catch (err) {
        const aborted =
          (err instanceof DOMException && err.name === "AbortError") ||
          !tokenMgrRef.current.isCurrent(token);
        if (aborted) {
          if (committedUserMsg) {
            await deleteMessagesFrom(activeSave.id, committedUserMsg.createdAt);
            const cleanMsgs = await listMessages(activeSave.id);
            setMessages(cleanMsgs);
          }
        } else {
          showToast(
            err instanceof Error ? err.message : "Turn failed.",
            "error",
          );
        }
      } finally {
        if (tokenMgrRef.current.isCurrent(token)) {
          setBusy(false);
          setStreamRaw(null);
        }
        abortRef.current = null;
      }
    },
    [
      activeSave,
      activeWorld,
      busy,
      messages,
      nextTimestamp,
      onOpenSettings,
      persistSaveAndCache,
      persistWorldAndCache,
      requestDirectorText,
      runCheckContinuation,
      setMessages,
      settings,
      showToast,
      tokenMgrRef,
    ],
  );

  const handleStop = useCallback(() => {
    tokenMgrRef.current.invalidate();
    abortRef.current?.abort();
    setBusy(false);
    setStreamRaw(null);
    showToast("Turn stopped.", "info");
  }, [showToast, tokenMgrRef]);

  const handleResolvePendingCheck = useCallback(async () => {
    if (!activeSave || !activeWorld || !pendingCheck || busy) return;
    try {
      validateConnectionPreflight(settings);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Connection needs attention.",
        "error",
      );
      onOpenSettings();
      return;
    }
    const token = tokenMgrRef.current.next();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    try {
      await runCheckContinuation({
        stateAfterCheck: activeSave,
        history: messages,
        world: activeWorld,
        pending: pendingCheck,
        token,
        signal: controller.signal,
      });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        showToast(
          err instanceof Error ? err.message : "Check resolution failed.",
          "error",
        );
      }
    } finally {
      if (tokenMgrRef.current.isCurrent(token)) {
        setBusy(false);
        setStreamRaw(null);
      }
      abortRef.current = null;
    }
  }, [
    activeSave,
    activeWorld,
    busy,
    messages,
    onOpenSettings,
    pendingCheck,
    runCheckContinuation,
    settings,
    showToast,
    tokenMgrRef,
  ]);

  const handleUndoLastTurn = useCallback(async () => {
    if (!activeSave || busy || messages.length <= 1) return;
    let cutIndex = -1;
    for (let i = messages.length - 1; i >= 1; i -= 1) {
      if (messages[i].role === "user" || messages[i].role === "ooc") {
        cutIndex = i;
        break;
      }
    }
    if (cutIndex === -1) cutIndex = messages.length - 1;
    const targetMsg = messages[cutIndex];
    const restored = targetMsg.stateBefore
      ? hydrateProgress(targetMsg.stateBefore, activeWorld || undefined)
      : activeSave;
    restored.pendingCheck = null;
    await deleteMessagesFrom(activeSave.id, targetMsg.createdAt);
    await persistSaveAndCache(restored);
    const remaining = await listMessages(activeSave.id);
    setMessages(remaining);
    if (targetMsg.role === "user" || targetMsg.role === "ooc") {
      setComposerText(targetMsg.text);
    }
    showToast("Last turn undone.", "info");
  }, [
    activeSave,
    activeWorld,
    busy,
    messages,
    persistSaveAndCache,
    setMessages,
    showToast,
  ]);

  const handleEditMessage = useCallback(
    async (id: string, nextText: string) => {
      if (!activeSave || busy) return;
      const target = messages.find((m) => m.id === id);
      if (!target) return;
      const updated: TranscriptMessage = { ...target, text: nextText };
      await putMessage(updated);
      setMessages((prev) => prev.map((m) => (m.id === id ? updated : m)));
    },
    [activeSave, busy, messages, setMessages],
  );

  const handleDeleteMessage = useCallback(
    async (id: string) => {
      if (!activeSave || busy) return;
      const idx = messages.findIndex((m) => m.id === id);
      if (idx <= 0) {
        showToast("The opening scene cannot be deleted.", "warn");
        return;
      }
      const target = messages[idx];
      const restored = target.stateBefore
        ? hydrateProgress(target.stateBefore, activeWorld || undefined)
        : activeSave;
      restored.pendingCheck = null;
      await deleteMessagesFrom(activeSave.id, target.createdAt);
      await persistSaveAndCache(restored);
      const remaining = await listMessages(activeSave.id);
      setMessages(remaining);
      showToast("Rewound transcript from deleted message.", "info");
    },
    [
      activeSave,
      activeWorld,
      busy,
      messages,
      persistSaveAndCache,
      setMessages,
      showToast,
    ],
  );

  return {
    composerText,
    setComposerText,
    busy,
    streamRaw,
    pendingCheck,
    runTurn,
    handleStop,
    handleResolvePendingCheck,
    handleUndoLastTurn,
    handleEditMessage,
    handleDeleteMessage,
  };
}
