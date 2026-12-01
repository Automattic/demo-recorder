# Changelog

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
