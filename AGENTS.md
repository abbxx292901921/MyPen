# MyPen Agent Instructions

## Active implementation handoff

- For the geography-first world-generation replacement, read [`docs/geography-pipeline-roadmap.md`](docs/geography-pipeline-roadmap.md) before editing. It contains the current repository state, canonical architecture, ordered implementation steps, verification gates, and a fresh-session handoff prompt. Keep its completion log updated after verified checkpoints.

## Build workflow

- **Application building, feature implementation, UI generation, and code-generation work is authorized in OpenCode.** Preserve the existing architecture, data model, assets, and behavior unless the user explicitly requests a change.
- **Use the Brave browser through the `browse` browser-driving tools for web automation** (GitHub, downloads, external services). Do not use the in-app `browser` tools unless the user explicitly authorizes them.
- File inspection, test execution, diagnostics, and JS/DOM-based verification are part of the normal workflow.
- If a web service requires login, account selection, CAPTCHA, or another user-only step, stop and ask the user to complete it in the visible browser.

## Asset and verification safety

- Do not call screenshot tools or read raw PNG images into model context.
- Do not dump large raw contents from `Dawnlike.atlas` or `monsters_index.json`.
- Inspect sprites and rendering through Node/browser JavaScript measurements: alpha coverage, pixel bounds, frame dimensions, checksums, and console errors. Let the user perform visual inspection in the browser.
