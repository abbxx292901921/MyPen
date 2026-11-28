# MyPen Agent Instructions

## Build workflow — user-mandated

- **All application building, feature implementation, UI generation, and code-generation work must be done exclusively in Google AI Studio Build.** Do not implement those changes directly with OpenCode or another coding agent unless the user explicitly authorizes it in their own words.
- **Prioritize continuing the same application/project in Google AI Studio.** Preserve its existing architecture, data model, assets, and conversation/build history. Do not create a separate or replacement application unless the user explicitly requests one.(Hey this is the user, for simplicity's sake, import everything from github so the model can use it, assets and all. Upon each completion of Google AI Studio's build process, make sure you upload/push that to GitHub seamlessly)
- **Prioritize the Brave browser through the `browse` browser-driving tools for all web automation, including Google AI Studio and GitHub.** Do not use the in-app `browser` tools unless the user explicitly authorizes them.
- File inspection, test execution, diagnostics, and JS/DOM-based verification are allowed. Direct source edits are not application building when they are limited to a user-explicit instruction or correction.
- If AI Studio requires login, account selection, CAPTCHA, or another user-only step, stop and ask the user to complete it in the visible browser.

## Asset and verification safety

- Do not call screenshot tools or read raw PNG images into model context.
- Do not dump large raw contents from `Dawnlike.atlas` or `monsters_index.json`.
- Inspect sprites and rendering through Node/browser JavaScript measurements: alpha coverage, pixel bounds, frame dimensions, checksums, and console errors. Let the user perform visual inspection in the browser.
