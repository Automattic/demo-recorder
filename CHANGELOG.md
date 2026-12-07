# Changelog

## 0.2.0 (3 December 2026)

- **Headless recording.** The browser sends its own frames, at the same 2x and 60 fps: no Screen Recording permission, any display, and the Mac stays free to use during takes. Choose it with `"capture": "headless"` or `--capture headless`.
- **Automatic fallback.** When screen capture can't run (no permission, too little room on the main display, no capture helper), the recorder records headless instead, flags it in the checks, and gives the setup steps. Claude shows the clip, explains what headless means for it, and recommends carrying on or finishing the setup. Clips that drive the Studio app, and screen capture asked for by name, still stop with the fixes.
- **Stand-ins** for what the system draws outside the page: `take.pickOption()` for dropdown menus, `take.chooseFile()` for file pickers, `take.dropFile()` for files dragged in from the desktop. They're drawn in post, abstract and in the keycaps' style, and every one is listed in the review. In a headless take, clicking a `<select>` directly fails a check.
- **Setup is shorter.** Screen capture's items (command line tools, the capture helper, the display, the permission) are optional: without them setup ends "Ready to record headless".
- **Awake while recording.** The recorder keeps the Mac from sleeping (display and system) during a take, so the screen saver can't spoil it. No jiggler needed.
- The skill says never to work around the recorder: if it can't record, Claude stops and says why.

Known limits:
- Screen capture still uses stand-ins for `pickOption()`; recording the system's real dropdown menu on screen is next.
- Headless records web pages only: no Studio app, no browser chrome.

## 0.1.0-beta.1 (1 December 2026)

The first beta.

- The `record-demo` skill: setup, demo site, content, script, exploration, recording, review and hand-off, following the demo standard.
- `/demo-setup` checks and guides the install. `/demo-new` starts a demo project from the template.
- The engine records 60 fps, 2x clips with ScreenCaptureKit, and draws a human-moving cursor and keycaps afterwards. Re-records reuse the seed and cursor start, so timing stays the same.
- Rules as code:
  - still starts and ends, a quiet random cursor start, and a clean end;
  - rhythm typing, and `setValue()` on sliders;
  - a review flag on controls that only appear on hover;
  - guard rails, and post-encode checks.
- WordPress: Studio sites pinned to a version, theme install from WordPress.org, a zip or GitHub, the theme's demo content, cookie sign-in, resets, style variations, and a site identity check (name, logo, avatars).
- The Screen Studio helper swaps a re-record into a copy of an edited project.
- `docs/GUIDE.md`, the guide for people.

Known limits:
- The recording window needs a main display of at least 1728 x 1100 points at 2x (1296 x 1100 for 4:3). A 14-inch MacBook Pro needs "More Space" or an external main display.
- AI demos drive the Studio app, which must be started with remote debugging (Studio is restarted, which stops its sites).
- Tested on one Mac so far.
