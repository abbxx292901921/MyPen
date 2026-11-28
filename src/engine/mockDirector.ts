import type {
  AppSettings,
  CheckResult,
  DirectorDelta,
  SaveProgress,
  WorldDefinition,
} from "./types";

export function generateMockReply({
  state,
  userText,
  mode,
  checkResult,
  settings,
  world,
}: {
  state: SaveProgress;
  userText: string;
  mode: "turn" | "check" | "ooc";
  checkResult?: CheckResult | null;
  settings: Pick<AppSettings, "toggles">;
  world?: WorldDefinition;
}): string {
  const text = String(userText || "").trim();
  const lower = text.toLowerCase();
  const name = state.protagonist.name || "Ren";

  if (mode === "ooc") {
    return oocReply(state, text, lower, world);
  }
  if (mode === "check" && checkResult) {
    return checkContinuation(state, checkResult, name, settings);
  }

  // Route look-around / travel beats when on a journey or route
  if (
    lower.includes("look around") ||
    lower.includes("scenery") ||
    lower.includes("take in the view")
  ) {
    return lookAroundBeat(state, name, settings);
  }

  if (
    lower.includes("step off the road") ||
    lower.includes("pocket") ||
    lower.includes("make camp")
  ) {
    return pocketBeat(state, name, lower, settings);
  }

  // First meeting in Brass Kettle
  if (!state.flags.met_mara && state.currentMapId === "brass-kettle") {
    return firstMeeting(state, name, text, settings);
  }

  if (lower.includes("recap")) {
    return recapBeat(state, name, settings);
  }
  if (
    lower.includes("letter") ||
    lower.includes("seal") ||
    lower.includes("wax") ||
    lower.includes("envelope")
  ) {
    return letterBeat(state, name, settings);
  }
  if (
    lower.includes("leave") ||
    lower.includes("door") ||
    lower.includes("outside") ||
    lower.includes("watcher") ||
    lower.includes("oilskin") ||
    lower.includes("man")
  ) {
    return doorBeat(state, name, settings);
  }
  if (lower.includes("key") || lower.includes("moth") || lower.includes("lock")) {
    return keyBeat(state, name, settings);
  }
  if (
    lower.includes("saltwatch") ||
    lower.includes("glassfen") ||
    lower.includes("travel") ||
    lower.includes("road")
  ) {
    return travelHintBeat(state, name, settings);
  }

  if (
    settings.toggles.dice &&
    !state.flags.check_done &&
    !state.flags.check_pending
  ) {
    return theCheck(state, name, settings);
  }

  if (!settings.toggles.dice && !state.flags.check_done) {
    return theCheckResolved(state, name, settings);
  }

  return responsiveAmbientBeat(state, name, text, settings);
}

function firstMeeting(
  state: SaveProgress,
  name: string,
  userText: string,
  settings: Pick<AppSettings, "toggles">,
): string {
  const addressedAction = userText
    ? `At ${name}'s approach ("${userText.slice(0, 72)}"), the back table becomes a small island of green lamplight.`
    : `The Brass Kettle's back table is a small island of green lamplight.`;

  const prose = `${addressedAction} Mara Voss sets down her tweezers and looks at ${name} for the first time — not at the letter, at ${name} — and her expression does something complicated and quickly put away.

"You're the courier," she says. It isn't a question. "Sit down. Don't put that letter on the table."

Behind her, the wall of clocks ticks out of step. One of them, a fat brass thing with a cracked face, has stopped entirely. Mara waits, then follows the silence to the dead clock. "That one's been dead for years," she says. "It just hasn't agreed to lie down."

Outside, the rain thickens. A shape moves past the window — a man in an oilskin coat, collar up, hands empty. He does not come in. He does not walk on. He stands at the edge of the awning as if waiting for the weather to make up its mind.`;

  return raw(
    prose,
    {
      delta: {
        time: { advance_minutes: 6 },
        flags: { met_mara: true },
        npcs: {
          update: [
            {
              id: "mara-voss",
              note: "Has not touched her tea. Watching the door as much as the letter.",
              attitude: "watchful",
            },
          ],
        },
        recap: `${name} is at the back table of the Brass Kettle with Mara Voss, who recognized the letter and warned ${name} not to put it on the table. A man in an oilskin coat watches from outside.`,
      },
      suggestions: [
        "Ask Mara why the letter is warm",
        "Show her the wax seal",
        "Watch the man outside",
      ],
    },
    settings,
  );
}

function theCheck(
  _state: SaveProgress,
  name: string,
  settings: Pick<AppSettings, "toggles">,
): string {
  const prose = `Mara's tweezers click against the saucer. She has not touched her tea. "I'm going to ask you something," she says, "and I need you to answer with your face, not your mouth."

The green lamp gutters. Across the room, the man in the oilskin has come in after all. He stands by the door with his hat dripping onto the mat, and the bell above him is still swinging. Mara's hand has slipped beneath the table. The drawer beside her knee is open an inch. Something brass catches the lamplight and disappears into her palm.

The man takes a step. The floorboard under him complains. Mara's eyes are on ${name} now, sharp and steady, and the whole room has gone quiet enough to hear the rain in the gutters.`;

  return raw(
    prose,
    {
      delta: {
        time: { advance_minutes: 2 },
        flags: { check_pending: true },
        npcs: {
          update: [
            {
              id: "mara-voss",
              note: "Hand under the table. Something brass in her palm.",
              attitude: "tense",
            },
          ],
        },
      },
      check: {
        attr: "wis",
        skill: "Observation",
        dc: 13,
        stakes: `Catch what Mara palmed before the man by the door reaches ${name}'s table.`,
      },
      suggestions: [],
    },
    settings,
  );
}

function theCheckResolved(
  _state: SaveProgress,
  name: string,
  settings: Pick<AppSettings, "toggles">,
): string {
  const prose = `Mara's tweezers click against the saucer. She has not touched her tea. "I'm going to ask you something," she says, "and I need you to answer with your face, not your mouth."

The green lamp gutters. Across the room, the man in the oilskin has come in after all. He stands by the door with his hat dripping onto the mat. Mara's hand slips beneath the table, and when it returns there is a small brass key in her fingers, its bow shaped like a moth.

"Good," she says, watching ${name}'s face. "You're not blind." She sets the key on the table between them. "That letter is a key too. The difference is that this one has a lock. Take it, and you'll learn what you're carrying."

The man by the door takes a step.`;

  return raw(
    prose,
    {
      delta: {
        time: { advance_minutes: 4 },
        flags: { check_done: true },
        inventory: {
          add: [
            {
              name: "Moth key",
              note: "Brass, ornate, warm. The bow is shaped like a moth.",
              qty: 1,
              slot: null,
            },
          ],
        },
        quests: {
          add: [
            {
              title: "Find the lock the moth key opens",
              detail: "Mara gave it up too easily. Check her workshop or the outer harbor.",
              targetNodeId: "marrow-bay",
            },
          ],
        },
        npcs: {
          update: [
            {
              id: "mara-voss",
              note: `Gave ${name} the moth key. Watching the man by the door.`,
              attitude: "afraid",
            },
          ],
        },
        recap: `Mara gave ${name} a brass moth key and warned that the letter has a matching lock.`,
      },
      suggestions: [
        "Take the moth key",
        "Ask what the lock opens",
        "Step outside toward Saltwatch",
      ],
    },
    settings,
  );
}

function checkContinuation(
  state: SaveProgress,
  result: CheckResult,
  name: string,
  settings: Pick<AppSettings, "toggles">,
): string {
  if (state.flags.missed_key || !result.success) {
    const prose = `The drawer clicks shut. By the time the sound registers, Mara's hand is back on the table, empty, and her face has closed like a shop at the end of the day.

"You didn't see it," she says. It isn't a question.

The man by the door folds his newspaper, sets a coin on the counter, and leaves. The bell swings behind him. Mara watches the door for a long moment, then looks at ${name} with something that might be pity.

"Someone has been waiting for that letter," she says. "They know you have it. They know you're here. And now they know you're not quick." She picks up her tweezers again. "If you mean to outrun them, check the Old Sluice Road toward Saltwatch Landing before high tide."`;

    return raw(
      prose,
      {
        delta: {
          time: { advance_minutes: 3 },
          flags: { check_done: true, check_pending: false, missed_key: true },
          quests: {
            update: [
              {
                id: "deliver-the-letter",
                detail:
                  "Mara says Saltwatch watchers are hunting the letter. Check her workshop or the Old Sluice Road.",
              },
            ],
          },
          npcs: {
            update: [
              {
                id: "mara-voss",
                note: "Unimpressed. Keeping her secrets close.",
                attitude: "guarded",
              },
            ],
          },
          recap: `${name} missed whatever Mara palmed. The man in oilskin departed. Mara pointed toward Saltwatch Landing.`,
        },
        suggestions: [
          "Ask Mara what she palmed",
          "Explore Marrow Bay outside",
          "Head east on Old Sluice Road",
        ],
      },
      settings,
    );
  }

  const prose = `The drawer clicks shut. In the lamplight, Mara's knuckles are white around something small: a brass key, its bow shaped like a moth. She sees that ${name} has caught sight of it, and for a moment she looks older than the silver in her hair.

"Good," she says. "You're not blind."

The man by the door takes another step. Mara sets the key on the table between them, deliberate as a chess move. "That letter is a key too," she says. "The difference is that this one has a lock. My workshop down the cobbles holds the ledger box, and beneath the pier — when the water drops — lies the older lock."`;

  return raw(
    prose,
    {
      delta: {
        time: { advance_minutes: 3 },
        flags: { check_done: true, check_pending: false, saw_moth_key: true },
        inventory: {
          add: [
            {
              name: "Moth key",
              note: "Brass, ornate, warm. The bow is shaped like a moth.",
              qty: 1,
              slot: null,
            },
          ],
        },
        quests: {
          add: [
            {
              title: "Find the lock the moth key opens",
              detail:
                "Mara mentioned a ledger box in her workshop and a tidal lock under Marrow Bay's pier.",
              targetNodeId: "marrow-bay",
            },
          ],
        },
        map: {
          revealNodes: ["glassfen-crossing"],
        },
        npcs: {
          update: [
            {
              id: "mara-voss",
              note: `Gave ${name} the moth key. Watching the man by the door.`,
              attitude: "afraid",
            },
          ],
        },
        recap: `Mara gave ${name} the brass moth key and mentioned both her workshop ledger box and a lock beneath the pier.`,
      },
      suggestions: [
        "Take the key to Mara's shop",
        "Check the pier in Marrow Bay",
        "Travel Old Sluice Road",
      ],
    },
    settings,
  );
}

function letterBeat(
  _state: SaveProgress,
  name: string,
  settings: Pick<AppSettings, "toggles">,
): string {
  const prose = `Mara does not look at the letter in ${name}'s hand. That is the first thing that is wrong. People look at letters. She keeps her eyes on ${name}'s face and her hands flat on the table, as if the envelope might move on its own.

"The wax," she says. "Is it still warm?"

The rain ticks against the window. On the wall behind her, the dead clock has begun to tick again — slow, deliberate, out of step with every other clock in the room. Mara's jaw tightens.

"Don't open it here," she says. "Not in front of the clocks."`;

  return raw(
    prose,
    {
      delta: {
        time: { advance_minutes: 3 },
        flags: { examined_seal: true },
        weather: "steady rain, wind picking up",
        npcs: {
          update: [
            {
              id: "mara-voss",
              note: "Refuses to look at the letter. Knows what the seal means.",
              attitude: "afraid",
            },
          ],
        },
        recap: `Mara refused to look at the letter and asked whether ${name}'s wax seal was still warm. She warned not to open it near the clocks.`,
      },
      suggestions: [
        "Ask what the seal means",
        "Watch the man by the door",
        "Step out into Marrow Bay",
      ],
    },
    settings,
  );
}

function doorBeat(
  state: SaveProgress,
  name: string,
  settings: Pick<AppSettings, "toggles">,
): string {
  const prose = `The bell over the door has not rung, but the man in the oilskin is inside now. He stands just beyond the mat, hat in hand, water running off his sleeves in thin ropes. He does not look at Mara. He looks at ${name}'s coat pocket.

"Evening," he says. His voice is quiet and almost apologetic. "I'm not here to make a scene. I'm here for the envelope."

Mara's hand finds the edge of the table. "You're late," she says, to him. "And you're dripping on my floor."

The man smiles without warmth. Outside, the rain keeps falling.`;

  return raw(
    prose,
    {
      delta: {
        time: { advance_minutes: 2 },
        npcs: {
          add: [
            {
              name: "The man in oilskin",
              role: "Watcher",
              note: "Quiet, polite, and entirely unwelcome. Wants the letter.",
              attitude: "hostile",
            },
          ],
        },
        encounter: {
          title: "Standoff at the Brass Kettle Door",
          participants: [name, "The man in oilskin"],
          locationId: state.currentNodeId,
          stakes: "Keep the warm sealed letter out of Saltwatch hands.",
          initialState:
            "The man in oilskin stands just inside the threshold, blocking the door while Mara guards the back table.",
          outcome: "pending",
          notes: "Triggered inside The Brass Kettle.",
        },
        recap: `The man in the oilskin stepped inside and asked ${name} for the envelope. Mara is between them.`,
      },
      suggestions: [
        "Ask who sent him from Saltwatch",
        "Hold the letter close and watch him",
        "Slip out toward the harbor",
      ],
    },
    settings,
  );
}

function keyBeat(
  state: SaveProgress,
  name: string,
  settings: Pick<AppSettings, "toggles">,
): string {
  const hasKey = state.inventory.some((i) => i.name.toLowerCase().includes("moth key"));
  const prose = hasKey
    ? `The moth key sits warm against ${name}'s palm, nearly the same temperature as the letter's wax. Mara taps the table once with a fingernail.

"My shop up the lane holds an iron ledger box," she murmurs. "That is the smaller lock. The larger one waits beneath the harbor pilings when the ebb tide drops below the third iron rung."`
    : `Mara glances down at the locked drawer beside her knee. "Keys only matter once you know what you mean to open," she says dryly. "Watch carefully first."`;

  return raw(
    prose,
    {
      delta: {
        time: { advance_minutes: 3 },
        map: hasKey ? { unlockNodes: ["bell-vault"] } : undefined,
      },
      suggestions: [
        "Visit Mara's Clockwork Shop",
        "Inspect the harbor pier",
        "Look at the Atlas map",
      ],
    },
    settings,
  );
}

function travelHintBeat(
  state: SaveProgress,
  name: string,
  settings: Pick<AppSettings, "toggles">,
): string {
  const prose = `Beyond Marrow Bay's damp cobblestones, the coastal road runs east along the Old Sluice dikes toward Saltwatch Landing, while the Tidewater Causeway winds south into the reeds of Glassfen Crossing.

"If you take the dike road," Mara says without looking up from her loupe, "mind the fog-lanterns. Saltwatch pays watchers out of its own tariff chest. And if you need air, step off the road—there are quiet fords where nobody keeps a ledger."

${name} can use the Atlas & Map view at any time to walk the streets, journey along a route, or step off the road into a pocket clearing.`;

  return raw(
    prose,
    {
      delta: {
        time: { advance_minutes: 2 },
        map: { revealNodes: ["saltwatch-landing", "glassfen-crossing"] },
      },
      suggestions: [
        "Open the Map and walk Marrow Bay",
        "Journey along Old Sluice Road",
        "Ask Aurora about Saltwatch",
      ],
    },
    settings,
  );
}

function lookAroundBeat(
  state: SaveProgress,
  name: string,
  settings: Pick<AppSettings, "toggles">,
): string {
  const loc = state.location || "the road";
  const prose = `${name} pauses at ${loc} and lets the rush drop away.

Salt mist threads slowly through the damp air, smelling of wet slate, kelp, and distant peat smoke. Somewhere out over the flats a gull gives a single unhurried cry, and the water beneath the pilings laps in a calm, even cadence. Nothing leaps from the reeds; no ledger-clerk calls a toll. For a minute, the world simply holds still and lets ${name} breathe.`;

  return raw(
    prose,
    {
      delta: {
        time: { advance_minutes: 4 },
      },
      suggestions: [
        "Step off the road",
        "Continue along the route",
        "Make camp for a quiet rest",
      ],
    },
    settings,
  );
}

function pocketBeat(
  state: SaveProgress,
  name: string,
  lower: string,
  settings: Pick<AppSettings, "toggles">,
): string {
  const isCamp = lower.includes("camp");
  const prose = isCamp
    ? `${name} spreads a dry corner of oilskin beneath the windbreak and boils a small tin of rain-tea. The heat coaxes stiffness out of boots and shoulders while the weather rolls past overhead.`
    : `${name} steps off the packed cobble path into a sheltered fold of marsh and stone. Reeds rustle softly in the sea breeze, and the water runs clear over flat slate stepping-stones—a small pocket of quiet away from every road watcher.`;

  return raw(
    prose,
    {
      delta: {
        time: { advance_minutes: isCamp ? 25 : 8 },
        health: isCamp ? { delta: 1 } : undefined,
      },
      suggestions: [
        "Look around quietly",
        "Return to the road",
        "Inspect the landmark nearby",
      ],
    },
    settings,
  );
}

function recapBeat(
  state: SaveProgress,
  name: string,
  settings: Pick<AppSettings, "toggles">,
): string {
  const quests = state.quests
    .filter((q) => q.status === "active")
    .map((q) => q.title);
  const prose = `Mara sets her tweezers down and folds her hands.

"Where ${name} stands," she says quietly. "You came in out of the rain with a letter that refuses to cool. Saltwatch watchers are sniffing around the quay, and the clocks in Marrow Bay are drifting out of true."

${state.recap}${quests.length ? `\n\nActive threads: ${quests.join("; ")}.` : ""}`;

  return raw(
    prose,
    {
      delta: {
        time: { advance_minutes: 2 },
        recap: state.recap,
      },
      suggestions: [
        "Ask Mara about the clocks",
        "Explore Marrow Bay outside",
        "Open the Lore archive",
      ],
    },
    settings,
  );
}

function responsiveAmbientBeat(
  state: SaveProgress,
  name: string,
  userText: string,
  settings: Pick<AppSettings, "toggles">,
): string {
  const snippet = userText.replace(/\s+/g, " ").trim().slice(0, 70);
  const loc = state.location || "Marrow Bay";
  const prose = snippet
    ? `In ${loc}, ${name}'s move ("${snippet}") ripples gently through the rain-lit quiet.

A nearby brass lamp gutters against the damp draft, and Mara adjusts a tiny gear between thumb and forefinger without breaking her rhythm. "Careful," she murmurs, glancing toward the misty panes. "In this town, even small gestures leave marks on somebody's ledger."`
    : `The green lamp in ${loc} hums steadily while rain beads along the sill. Mara turns a pocket-watch spring half a notch, watching ${name} with quiet expectation.`;

  return raw(
    prose,
    {
      delta: {
        time: { advance_minutes: 4 },
      },
      suggestions: [
        "Inspect the surroundings",
        "Ask Mara about the letter",
        "Open the Map & walk around",
      ],
    },
    settings,
  );
}

function oocReply(
  state: SaveProgress,
  text: string,
  lower: string,
  world?: WorldDefinition,
): string {
  // Check if the player clicked "Ask Aurora" about a specific place or lore entry
  if (lower.includes("lore:") || lower.includes("place:") || lower.includes("ask aurora")) {
    const cleanQ = text.replace(/^ooc\s*:\s*/i, "").trim();
    const matchedLore = world?.lore.find(
      (l) =>
        lower.includes(l.title.toLowerCase()) ||
        lower.includes(l.id.toLowerCase()),
    );
    if (matchedLore) {
      return `*Aurora (Director's Note).* Regarding **${matchedLore.title}**: ${matchedLore.publicText} (In-world tension: keep an eye on how ${state.protagonist.name}'s current choices intersect with ${matchedLore.tags.join(", ")}.)`;
    }
    const matchedNode = world?.atlasNodes.find((n) =>
      lower.includes(n.name.toLowerCase()),
    );
    if (matchedNode) {
      return `*Aurora (Director's Note).* **${matchedNode.name}** (${matchedNode.kind}): ${matchedNode.summary} Services available: ${matchedNode.services.join(", ") || "none"}.`;
    }
    return `*Aurora (Director's Note).* Answering "${cleanQ.slice(0, 80)}": ${state.protagonist.name} is currently at ${state.location}. No time passed and no dice were rolled.`;
  }

  if (lower.includes("recap")) {
    const quests = state.quests.map(
      (q) => `${q.status === "complete" ? "done" : "active"}: ${q.title}`,
    );
    return `*Aurora (Director's Note).* ${state.recap}${quests.length ? ` Threads: ${quests.join("; ")}.` : ""}`;
  }

  if (lower.includes("dice") || lower.includes("roll") || lower.includes("check")) {
    return `*Aurora (Director's Note).* Checks follow D&D 5e style math: d20 + ability modifier + skill rank against a hidden DC. Only risky, uncertain moments trigger a roll; failure complicates the scene rather than ending it.`;
  }

  if (
    lower.includes("canon") ||
    lower.includes("correction") ||
    lower.includes("actually") ||
    lower.includes("not my")
  ) {
    const correction = text.replace(/^ooc\s*:\s*/i, "").slice(0, 260);
    return raw(
      `*Aurora (Director's Note).* Canon correction recorded. I will hold that true going forward.`,
      {
        delta: {
          flags: { canon_correction: true },
          recap: `Canon note: ${correction}`,
        },
        suggestions: [],
      },
      { toggles: { chatty: false } },
    );
  }

  return `*Aurora (Director's Note).* Heard clearly. The clock is paused at ${state.location} while we speak out of character—step back into the scene whenever you are ready.`;
}

function raw(
  prose: string,
  payload: {
    delta: DirectorDelta;
    check?: { attr: string; skill: string; dc: number; stakes: string } | null;
    suggestions?: string[];
  },
  settings: { toggles: { chatty?: boolean } },
): string {
  const aside = settings.toggles?.chatty
    ? `\n\n*— Aurora watches the rain against the glass, waiting for your next move.*`
    : "";
  return `${prose.trim()}${aside}\n\n<state>\n${JSON.stringify(payload, null, 2)}\n</state>`;
}
