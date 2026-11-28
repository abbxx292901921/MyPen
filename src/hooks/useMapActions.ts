import { useCallback, useRef } from "react";
import {
  createEncounterFromRouteEvent,
  dismissConcludedEncounter,
  findSignificantFastTravelEvent,
  isSignificantRouteEvent,
  resolveNarrativeEncounter,
} from "../engine/encounters";
import { applyDelta } from "../engine/state";
import {
  createTacticalEncounter,
  detachTacticalView,
  executeTacticalAction,
  stepTacticalMove,
  type TacticalAction,
} from "../engine/tactical";
import { generatePocketMap } from "../engine/tileMapGen";
import { advanceWorldSimulation, hydratePoi } from "../engine/worldSimulation";
import { putSave } from "../services/db";
import type { WorkspaceView } from "../components/HeaderBar";
import type {
  EncounterRecord,
  JourneyState,
  NpcToken,
  PoiInteraction,
  RouteDefinition,
  RouteEvent,
  SaveProgress,
  WorldDefinition,
} from "../engine/types";

export function useMapActions({
  activeSave,
  setActiveSave,
  activeWorld,
  busy,
  viewMode,
  setViewMode,
  setMobilePanelOpen,
  persistSaveAndCache,
  persistWorldAndCache,
  runTurn,
  showToast,
}: {
  activeSave: SaveProgress | null;
  setActiveSave: React.Dispatch<React.SetStateAction<SaveProgress | null>>;
  activeWorld: WorldDefinition | null;
  busy: boolean;
  viewMode: WorkspaceView;
  setViewMode: React.Dispatch<React.SetStateAction<WorkspaceView>>;
  setMobilePanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  persistSaveAndCache: (nextSave: SaveProgress) => Promise<SaveProgress>;
  persistWorldAndCache: (nextWorld: WorldDefinition) => Promise<void>;
  runTurn: (rawInput: string) => Promise<void>;
  showToast: (message: string, tone?: "info" | "warn" | "error") => void;
}) {
  const moveSaveTimerRef = useRef<number | null>(null);

  const handleMovePlayer = useCallback(
    (nx: number, ny: number) => {
      if (!activeSave) return;
      const next: SaveProgress = {
        ...activeSave,
        playerPos: { x: nx, y: ny },
        updatedAt: Date.now(),
      };
      setActiveSave(next);
      if (moveSaveTimerRef.current) {
        window.clearTimeout(moveSaveTimerRef.current);
      }
      moveSaveTimerRef.current = window.setTimeout(() => {
        putSave(next).catch(() => {});
      }, 220);
    },
    [activeSave, setActiveSave],
  );

  const handleWarpToMap = useCallback(
    async (
      targetMapId: string,
      spawnX: number,
      spawnY: number,
      label: string,
      nodeId?: string,
    ) => {
      if (!activeSave || !activeWorld || busy) return;
      const plan = activeWorld.mapPlans[targetMapId];
      if (!plan) {
        showToast(`Destination map "${targetMapId}" is not available yet.`, "warn");
        return;
      }
      const nextNodeId = plan.atlasNodeId || nodeId || activeSave.currentNodeId;
      const discoveredIds = activeSave.discoveredIds.includes(nextNodeId)
        ? activeSave.discoveredIds
        : [...activeSave.discoveredIds, nextNodeId];

      const simulated = advanceWorldSimulation(activeWorld, activeSave, 3, "walking discovery");
      const hydrated = hydratePoi(simulated.world, simulated.state, nextNodeId, {
        activePoiId: activeSave.currentNodeId,
        reason: "walking discovery",
      });
      if (simulated.events.length > 0 || hydrated.changed) {
        await persistWorldAndCache(hydrated.world);
      }
      const next: SaveProgress = {
        ...hydrated.state,
        currentMapId: plan.id,
        currentNodeId: nextNodeId,
        location: plan.name || label,
        playerPos: { x: spawnX, y: spawnY },
        discoveredIds,
        journey: plan.kind === "route" ? activeSave.journey : null,
      };
      await persistSaveAndCache(next);
      showToast(`Entered ${plan.name}.`, "info");
    },
    [activeSave, activeWorld, busy, persistSaveAndCache, persistWorldAndCache, showToast],
  );

  const handleStartJourney = useCallback(
    async (route: RouteDefinition, mode: JourneyState["mode"]) => {
      if (!activeSave || !activeWorld || busy) return;
      const destId =
        route.fromId === activeSave.currentNodeId ? route.toId : route.fromId;
      const destNode = activeWorld.atlasNodes.find((n) => n.id === destId);
      const direction =
        route.fromId === activeSave.currentNodeId ? "forward" : "backward";

      if (mode === "fast") {
        const significant = findSignificantFastTravelEvent(route);
        if (significant) {
          const midProgress = Math.max(1, Math.floor(route.length / 2));
          const simulated = advanceWorldSimulation(activeWorld, activeSave, midProgress * 20, "fast travel");
          const encounter = createEncounterFromRouteEvent(
            simulated.state,
            route,
            significant.event,
            midProgress,
          );
          const journey: JourneyState = {
            routeId: route.id,
            fromId: activeSave.currentNodeId,
            toId: destId,
            direction,
            progress: midProgress,
            length: route.length,
            mode: "fast",
            activeEvent: { ...significant.event, progress: midProgress },
            pocketMapKey: null,
            lastLookAroundBeat: null,
          };
          const routePlan = activeWorld.mapPlans[route.mapPlanId];
          const next: SaveProgress = {
            ...simulated.state,
            currentMapId: routePlan?.id || simulated.state.currentMapId,
            location: routePlan?.name || route.name,
            playerPos: routePlan ? { ...routePlan.spawn } : simulated.state.playerPos,
            journey,
            activeEncounter: encounter,
          };
          if (simulated.events.length > 0) await persistWorldAndCache(simulated.world);
          await persistSaveAndCache(next);
          showToast(
            `Fast travel on ${route.name} interrupted: ${significant.event.title}.`,
            "warn",
          );
          return;
        }

        const destPlan = destNode?.mapId
          ? activeWorld.mapPlans[destNode.mapId]
          : null;
        const simulated = advanceWorldSimulation(activeWorld, activeSave, route.length * 25, "fast travel");
        const hydrated = hydratePoi(simulated.world, simulated.state, destId, {
          activePoiId: activeSave.currentNodeId,
          reason: "completed journey",
        });
        if (simulated.events.length > 0 || hydrated.changed) await persistWorldAndCache(hydrated.world);
        const next: SaveProgress = {
          ...hydrated.state,
          currentNodeId: destId,
          currentMapId: destPlan?.id || activeSave.currentMapId,
          location: destPlan?.name || destNode?.name || activeSave.location,
          playerPos: destPlan ? { ...destPlan.spawn } : activeSave.playerPos,
          discoveredIds: hydrated.state.discoveredIds.includes(destId)
            ? hydrated.state.discoveredIds
            : [...hydrated.state.discoveredIds, destId],
          journey: null,
        };
        await persistSaveAndCache(next);
        showToast(
          `Fast-traveled via ${route.name} to ${destNode?.name || destId}.`,
          "info",
        );
        return;
      }

      const ev = route.eventTable.length > 0 ? route.eventTable[0] : null;
      const journey: JourneyState = {
        routeId: route.id,
        fromId: activeSave.currentNodeId,
        toId: destId,
        direction,
        progress: 0,
        length: route.length,
        mode,
        activeEvent: ev ? { ...ev, progress: 0 } : null,
        pocketMapKey: null,
        lastLookAroundBeat: null,
      };

      const routePlan = activeWorld.mapPlans[route.mapPlanId];
      const nextEncounter =
        ev && isSignificantRouteEvent(ev)
          ? createEncounterFromRouteEvent(activeSave, route, ev, 0)
          : activeSave.activeEncounter;

      const next: SaveProgress = {
        ...activeSave,
        journey,
        activeEncounter: nextEncounter,
        currentMapId:
          mode === "walk" && routePlan ? routePlan.id : activeSave.currentMapId,
        location:
          mode === "walk" && routePlan ? routePlan.name : `Traveling ${route.name}`,
        playerPos:
          mode === "walk" && routePlan ? { ...routePlan.spawn } : activeSave.playerPos,
      };
      await persistSaveAndCache(next);
      showToast(
        mode === "walk"
          ? `Walking ${route.name}.`
          : `Set out on ${route.name} toward ${destNode?.name || destId}.`,
        "info",
      );
    },
    [activeSave, activeWorld, busy, persistSaveAndCache, persistWorldAndCache, showToast],
  );

  const handleAdvanceJourney = useCallback(
    async (choice?: RouteEvent["resolvedChoice"]) => {
      if (!activeSave || !activeWorld || !activeSave.journey || busy) return;
      const j = activeSave.journey;
      const route = activeWorld.routes.find((r) => r.id === j.routeId);
      if (!route) return;

      let workingState = activeSave;
      if (j.activeEvent && workingState.activeEncounter?.outcome === "pending") {
        if (choice === "avoid") {
          workingState = resolveNarrativeEncounter(
            workingState,
            "avoided",
            `Avoided "${j.activeEvent.title}" along ${route.name}.`,
          );
        } else if (choice === "continue" || choice === "scout" || choice === "investigate") {
          workingState = resolveNarrativeEncounter(
            workingState,
            "resolved",
            `Chose to ${choice} "${j.activeEvent.title}" along ${route.name}.`,
          );
        }
      }

      if (choice === "stop") {
        await persistSaveAndCache({
          ...workingState,
          journey: { ...j, activeEvent: null },
        });
        showToast(`Paused along ${route.name}.`, "info");
        return;
      }

      const nextProgress = j.progress + 1;
      const simulated = advanceWorldSimulation(activeWorld, workingState, 25, "route travel step");
      const applied = { state: simulated.state };
      if (simulated.events.length > 0) await persistWorldAndCache(simulated.world);

      if (nextProgress >= j.length) {
        const destNode = activeWorld.atlasNodes.find((n) => n.id === j.toId);
        const destPlan = destNode?.mapId
          ? activeWorld.mapPlans[destNode.mapId]
          : null;
        const hydrated = hydratePoi(simulated.world, applied.state, j.toId, {
          activePoiId: activeSave.currentNodeId,
          reason: "completed journey",
        });
        if (hydrated.changed) await persistWorldAndCache(hydrated.world);
        const next: SaveProgress = {
          ...hydrated.state,
          currentNodeId: j.toId,
          currentMapId: destPlan?.id || applied.state.currentMapId,
          location: destPlan?.name || destNode?.name || applied.state.location,
          playerPos: destPlan ? { ...destPlan.spawn } : applied.state.playerPos,
          discoveredIds: hydrated.state.discoveredIds.includes(j.toId)
            ? hydrated.state.discoveredIds
            : [...hydrated.state.discoveredIds, j.toId],
          journey: null,
        };
        await persistSaveAndCache(next);
        showToast(`Arrived at ${destNode?.name || j.toId}.`, "info");
        return;
      }

      const nextEventSpec =
        route.eventTable.length > 0
          ? route.eventTable[nextProgress % route.eventTable.length]
          : null;

      const nextEncounter =
        nextEventSpec && isSignificantRouteEvent(nextEventSpec)
          ? createEncounterFromRouteEvent(
              applied.state,
              route,
              nextEventSpec,
              nextProgress,
            )
          : applied.state.activeEncounter;

      const nextJourney: JourneyState = {
        ...j,
        progress: nextProgress,
        pocketMapKey: null,
        activeEvent: nextEventSpec
          ? {
              ...nextEventSpec,
              progress: nextProgress,
              resolvedChoice: choice,
            }
          : null,
      };
      await persistSaveAndCache({
        ...applied.state,
        journey: nextJourney,
        activeEncounter: nextEncounter,
      });
    },
    [activeSave, activeWorld, busy, persistSaveAndCache, persistWorldAndCache, showToast],
  );

  const handleStepOffRoad = useCallback(async () => {
    if (!activeSave || !activeWorld || !activeSave.journey || busy) return;
    const j = activeSave.journey;
    const route = activeWorld.routes.find((r) => r.id === j.routeId);
    if (!route) return;
    const pocket = generatePocketMap({
      routeId: route.id,
      routeName: route.name,
      progress: j.progress,
      routeSeed: route.seed,
      biome: route.biome,
      returnMapId: route.mapPlanId,
    });
    const pocketKey = pocket.key;
    const discoveredPocketKeys = activeSave.discoveredPocketKeys.includes(
      pocketKey,
    )
      ? activeSave.discoveredPocketKeys
      : [...activeSave.discoveredPocketKeys, pocketKey];

    const applied = applyDelta(activeSave, { time: { advance_minutes: 10 } });
    await persistSaveAndCache({
      ...applied.state,
      currentMapId: pocketKey,
      location: pocket.plan.name,
      playerPos: { ...pocket.plan.spawn },
      discoveredPocketKeys,
      journey: {
        ...j,
        pocketMapKey: pocketKey,
      },
    });
    showToast(`Stepped off the road into ${pocket.plan.name}.`, "info");
  }, [activeSave, activeWorld, busy, persistSaveAndCache, showToast]);

  const handleLookAround = useCallback(async () => {
    if (!activeSave || !activeWorld || busy) return;
    if (activeSave.journey) {
      const route = activeWorld.routes.find(
        (r) => r.id === activeSave.journey?.routeId,
      );
      const beat = `${activeSave.protagonist.name} pauses along ${route?.name || "the road"} (${activeSave.weather}) — nothing lunges from the ditches; only wind, lantern-oil, and the tide-line.`;
      await persistSaveAndCache({
        ...activeSave,
        journey: {
          ...activeSave.journey,
          lastLookAroundBeat: beat,
        },
      });
    }
    setViewMode((v) => (v === "map" ? "split" : v));
    await runTurn("Look around peacefully and take in the road.");
  }, [activeSave, activeWorld, busy, persistSaveAndCache, runTurn, setViewMode]);

  const handleMakeCamp = useCallback(async () => {
    if (!activeSave || !activeWorld || busy) return;
    const simulated = advanceWorldSimulation(activeWorld, activeSave, 60, "make camp");
    if (simulated.events.length > 0) await persistWorldAndCache(simulated.world);
    const applied = applyDelta(simulated.state, {
      health: { delta: 2 },
    });
    await persistSaveAndCache(applied.state);
    showToast("Made camp for an hour (+2 HP).", "info");
    if (viewMode === "story" || viewMode === "split") {
      await runTurn("Make camp beside the road and tend to gear.");
    }
  }, [activeSave, activeWorld, busy, persistSaveAndCache, persistWorldAndCache, runTurn, showToast, viewMode]);

  const handleAskAurora = useCallback(
    (topic: string) => {
      setMobilePanelOpen(false);
      if (viewMode === "map") setViewMode("split");
      void runTurn(`OOC: ${topic}`);
    },
    [runTurn, setMobilePanelOpen, setViewMode, viewMode],
  );

  const handleTalkNpc = useCallback(
    (npc: NpcToken) => {
      if (viewMode === "map") setViewMode("split");
      void runTurn(`Approach ${npc.name} (${npc.role}) and speak with them.`);
    },
    [runTurn, setViewMode, viewMode],
  );

  const handleInspectPoi = useCallback(
    (poi: PoiInteraction) => {
      if (viewMode === "map") setViewMode("split");
      void runTurn(`Inspect ${poi.name}: ${poi.description}`);
    },
    [runTurn, setViewMode, viewMode],
  );

  const handleResolveNarrativeEncounter = useCallback(
    async (
      outcome: Exclude<EncounterRecord["outcome"], "pending">,
      note?: string,
    ) => {
      if (!activeSave || !activeSave.activeEncounter || busy) return;
      const next = resolveNarrativeEncounter(activeSave, outcome, note);
      await persistSaveAndCache(next);
      showToast(
        next.activeEncounter?.notes || `Encounter ${outcome}.`,
        "info",
      );
    },
    [activeSave, busy, persistSaveAndCache, showToast],
  );

  const handleDismissEncounter = useCallback(async () => {
    if (!activeSave || !activeSave.activeEncounter || busy) return;
    const next = dismissConcludedEncounter(activeSave);
    await persistSaveAndCache(next);
  }, [activeSave, busy, persistSaveAndCache]);

  // Optional Pokémon-style tactical encounter actions (reuses existing EncounterRecord)
  const handleStartTacticalSkirmish = useCallback(async () => {
    if (!activeSave || !activeWorld || busy) return;
    if (activeSave.activeEncounter?.tactical) {
      return;
    }
    const encounter = createTacticalEncounter(activeSave, activeWorld);
    await persistSaveAndCache({
      ...activeSave,
      activeEncounter: encounter,
    });
  }, [activeSave, activeWorld, busy, persistSaveAndCache]);

  const handleTacticalMove = useCallback(
    (dx: number, dy: number) => {
      if (!activeSave) return;
      const next = stepTacticalMove(activeSave, dx, dy);
      if (next !== activeSave) {
        void persistSaveAndCache(next);
      }
    },
    [activeSave, persistSaveAndCache],
  );

  const handleTacticalAction = useCallback(
    (action: TacticalAction) => {
      if (!activeSave) return;
      const next = executeTacticalAction(activeSave, action);
      void persistSaveAndCache(next);
    },
    [activeSave, persistSaveAndCache],
  );

  const handleCloseTacticalToNarrative = useCallback(async () => {
    if (!activeSave) return;
    const summary =
      activeSave.activeEncounter?.notes ||
      (activeSave.activeEncounter
        ? `Returned to narrative encounter "${activeSave.activeEncounter.title}".`
        : "Returned to narrative.");
    const next = detachTacticalView(activeSave);
    await persistSaveAndCache(next);
    showToast(summary, "info");
  }, [activeSave, persistSaveAndCache, showToast]);

  return {
    handleMovePlayer,
    handleWarpToMap,
    handleStartJourney,
    handleAdvanceJourney,
    handleStepOffRoad,
    handleLookAround,
    handleMakeCamp,
    handleAskAurora,
    handleTalkNpc,
    handleInspectPoi,
    handleResolveNarrativeEncounter,
    handleDismissEncounter,
    handleStartTacticalSkirmish,
    handleTacticalMove,
    handleTacticalAction,
    handleCloseTacticalToNarrative,
  };
}
