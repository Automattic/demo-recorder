---
name: record-demo
description: Make a product demo video end to end, for a WordPress feature (on a WordPress Studio site) or any web page. Sets up the demo site and real content, writes a short script, explores and validates the feature, records a 60 fps clip with a drawn, human-moving cursor, reviews it against the demo standard, and hands over an MP4 ready for a light editing pass (Screen Studio or any editor). Use when someone asks for a demo, demo video, screen recording, feature clip or walkthrough video, e.g. "Make a demo of Notes reactions in the latest Ipsum theme", or wants to re-record, fix or review a demo clip.
---

# Record a demo

You make the whole demo: setup, demo site, content, script, validation, recording and review. The person gets an MP4 for a light editing pass. They're comfortable with a Mac and WordPress, not with Playwright, ffmpeg or ScreenCaptureKit, so you run the tools and explain in plain words.

**The rules are in [STANDARD.md](STANDARD.md).** Read it before the first demo in a session. Part 1 applies to every demo. Part 2 adds WordPress, and [wordpress.md](wordpress.md) has the Studio and editor know-how. Part 3 and [editing.md](editing.md) cover the editing pass. The rules marked **(built in)** are done by the recorder; don't redo them in clips.

**Paths.** The plugin root is two folders above this skill's directory, so the engine is `<plugin root>/engine`. In a demo project, `./demo` runs that engine (`./demo record`, `./demo rehearse`, `./demo shot`, `./demo doctor`, `./demo site`, `./demo palette`, `./demo reset-site`). If `./demo` is missing or points somewhere stale, run `node <plugin root>/engine/doctor.mjs --quiet --project` in the project folder to rewrite it.

## 0. Silent check

Before anything else, in the demo project's folder (or wherever the person is), run:

```bash
node <plugin root>/engine/doctor.mjs --quiet --project
```

If it prints `ready`, say nothing about setup. If it lists needs, run /demo-setup's steps for those items only (see `commands/demo-setup.md`), then carry on.

## 1. Understand the ask

Find out the feature, the product version, the theme or site, and who the clip is for. Ask only what changes the result, and decide the rest from defaults:

- **WordPress version:** the newest build that has the feature. That may be an RC or beta: check with `curl -s https://api.wordpress.org/core/version-check/1.7/?channel=development` and the versions Studio already has in `~/.studio/server-files/wordpress-versions/`.
- **Theme:** the default theme of that WordPress version (Ipsum in 7.2), unless the person names one. "The latest X theme" means its development source (often GitHub trunk), pinned to a commit.
- **Shape:** 16:9, unless asked for 4:3.
- **Length:** a target, not a limit. Go longer when the script needs it, and say why.

No demo project yet? Run /demo-new's steps (`commands/demo-new.md`) in the folder the person is in, or in a new folder named after the demo set.

## 2. The demo site

**WordPress** (STANDARD Part 2, [wordpress.md](wordpress.md)):

1. Create a Studio site, pinned to the version you chose:
   ```bash
   studio create --path ~/Studio/<name> --name "<Name>" --wp <version> --skip-browser
   ```
   This prints an admin password. Never repeat it, store it or type it: the recorder logs in with cookies.
2. Leave `url` out of `demo.config.json`. The engine reads the site's URL from Studio itself.
3. Install the theme with a re-runnable `site/theme.sh`: from WordPress.org with `studio wp theme install <slug> --activate`, from a zip, or from GitHub pinned to a commit. Then run `./demo snapshot-theme`.
4. Fill in `site/build.php` (people and avatars, the site's name and logo, content, clean editor preferences) and run `site/build.sh`. Re-run it after every change. It installs the mu-plugins (clean recording, demo avatars) and records the baseline for resets.
5. Run `./demo identity`. It should pass: a site name of its own, a logo, and an avatar for the persona (see Content below).

**Any other web app or page:** set `kind: "web"` and `url` in `demo.config.json`. If the page needs a particular state (signed in, data present, a setting on), write `site/setup` (a script) to put it in place, and call it from the clip's `reset()` with `ctx.sh('site/setup')`.

## 3. Content

Use real content from the best source available, in this order:

1. what the person provides;
2. the theme's own demo content (a WXR, a blueprint, starter content, pattern copy; see [wordpress.md](wordpress.md));
3. a Figma file, if the person gives one and the Figma tools are present in this session;
4. a persona written together with the person.

- **Persona:** give them a name, plausible copy, and no lorem ipsum.
- **Theme copy:** reuse it verbatim where it fits; it's licensed with the theme.
- **Site identity (WordPress):** every demo site gets a name, a logo and avatars, even when no clip is about them (STANDARD, Part 2, The demo site 5). Suggest them while agreeing the content.
  - The site name is not the persona's name or username.
  - The logo can be any photo.
  - The persona's avatar shows a person who can't be recognised: turned away, or the face hidden. Vary who across demos, and not always white people.
  - Minor characters get initials (no `demo_avatar`).
  - Take images from the theme first. Else, look for images on the web whose licence allows it (the WordPress Photo Directory is CC0), and ask before downloading. Import each with `demo_image()`, and record it in `SOURCES.md`.
- **Sources:** record every image in `SOURCES.md`.
- **Bugs:** log anything that looks like a product bug in `BUGS.md`.

## 4. Script

Add the clip to `SCRIPTS.md` using its template:
- who;
- the story;
- what's new;
- setup;
- steps;
- the ending;
- the length;
- risks.

Build the clip around what's actually new. Check every step for the analog-control rule: if a value has a slider, handle or picker, the clip drags it. Agree the script with the person before recording. If they said to go ahead while they're away, mark it **DRAFT** and continue.

## 5. Validate (explore before recording)

Fix the setup, not the take. Before writing the clip's steps:

1. Put the state in place (the clip's site script), then look:
   ```bash
   ./demo shot "/wp-admin/post.php?post=12&action=edit" editor --wait 'iframe[name="editor-canvas"]'
   ./demo shot <path> name --aria '[role=region][aria-label="Editor top bar"]'   # roles and names
   ./demo shot <path> name --boxes '.wp-note'                                    # where things are, canvas included
   ./demo shot <path> name --click 'button[aria-label="Settings"]'               # open something first
   ```
   Read the screenshots (they're in `out/_explore/`).
2. Confirm that the feature exists in this build, that the controls are where the script expects, and that nothing hides them: theme overrides, notices, other plugins, an unframed canvas.
3. Write the clip (below), then rehearse it. A rehearsal runs every step with no recording, and takes screenshots around each click:
   ```bash
   ./demo rehearse NN-name
   ```
   Read `out/NN-name/rehearsal/` (the click screenshots, `end.png`, `rehearsal.json` with any rule warnings). Repeat until it's right.

### Writing a clip

`clips/NN-name.mjs`:

```js
export const clip = {
	slug: 'NN-name',
	start: '/wp-admin/post.php?post={post}&action=edit', // {post} comes from ctx.vars, set in reset()
	type: 'standard',          // 'big' or 'ai': only changes the length target
	cleanEnd: true,            // or { breadcrumb: true } to close a selection first, or false
	// aspect: '4:3', capture: 'window', studio: true (drive the WordPress Studio app), work: true (out/_work/)
};
export function reset(ctx) { ctx.vars.post = ctx.evalFile('site/NN-setup.php').post; } // before every take
export async function setup(take, ctx) { /* wait for content, take.imagesReady(), take.frame(...) */ }
export async function run(take, ctx) { /* only the steps */ }
export function cleanup(ctx) {}                                                        // after every take
```

The engine runs the rest: the still start and end, a random quiet cursor start, the clean end, the checks. So don't call `stageStart`, `stageEnd` or `cleanEnd` in `run()`. The examples in `clips/example-*.mjs` show real clips from the 2026 set.

The `take` API:

| Method | What it does |
| --- | --- |
| `take.click(target, { jitter })` | Moves like a hand, then clicks. Takes a locator or `[x, y]`. A click on a control that was hidden until hover is flagged by the `hover` check (see Review). |
| `take.moveTo(target)` | Moves without clicking. |
| `take.type(text, { cps })` | Rhythm typing. Never `.fill()`, and never `keyboard.type()` for text a person would type. |
| `take.setValue(field, value)` | Drags the field's slider when it has one; otherwise types the value. Never Tab afterwards. |
| `take.drag(from, to, { duration })` | A drag. Also `take.sketch(pathFn)` for freehand strokes. |
| `take.pickOption(select, value)` | Chooses an option in a native `<select>`. Its real menu is drawn by the system, outside the page, so a drawn stand-in shows the options; the page gets the real choice. In a headless take, never `take.click()` a `<select>`: the `native-menu` check fails it. |
| `take.chooseFile(trigger, file, { others })` | Clicks what opens a file picker; a drawn stand-in lists the file (and `others`); the page gets the real file. |
| `take.dropFile(target, file, { from })` | Drags a file in from outside the page: the cursor leaves the frame and comes back holding a drawn file card. The page gets real drag events and the file. |
| `take.wheel(dy, { at })` | Scrolls like a hand. |
| `take.tapKey('Tab', 'tab')` | Shows a keycap. Also `take.keyShow(name)` and `take.keyHide(name)` around a held key. Keycaps: shift, tab, enter, escape, cmd, option. |
| `take.pause(ms)` | A varied hold. `take.wait(ms)` is an exact wait. |
| `take.park(x, y)` | Moves only the real mouse, so a hover outline or tooltip doesn't linger where a menu closed. |
| `take.compressFrom()` / `take.compressTo(seconds)` | Marks AI waiting time, which the encode speeds up. |
| `take.frame(locator, { top })` | Scrolls the view so the locator sits `top` px down, and waits until it holds still. Same framing means the same cursor path. |
| `take.imagesReady(frame)` | Waits until images have decoded. |
| `take.cursorAt(x, y)` | In `setup()`: a fixed cursor start (rarely needed). |

The `ctx` helpers:

| Helper | What it does |
| --- | --- |
| `ctx.vars` | Values shared between `reset()` and the start URL. |
| `ctx.evalFile('site/x.php', ...args)` | Runs PHP with WordPress loaded; returns its last JSON line. |
| `ctx.sh('site/x.sh', ...args)` | Runs a project script. |
| `ctx.site.palette(name)` | Switches the theme's style variation. |
| `ctx.site.resetToBaseline()` | Puts a WordPress site back after an AI take. |
| `ctx.studio.Preview` | The Studio app's site preview (AI clips). |
| `ctx.config` | The project's settings. |

## 6. Record

```bash
./demo record NN-name
```

- **What a take is:** reset → setup → cursor start → still start → steps → clean end → still end, up to `takes` times until there are no dropped frames. Then it encodes, runs the checks and writes the review files.
- **Re-records:** they reuse the last take's seed and cursor start, so timing and path stay the same. Use `--fresh` for a new start.
- **Hands off:** region capture (the default) records the screen where the window is, so nobody may use the Mac while a take runs; say so before the first take (STANDARD, Capture 6). If the person has to keep working, use window capture (`--capture window`, or `"capture": "window"` in `demo.config.json`). It records only the browser window, even when something covers it. Either way, the foreign-UI check compares the first frame with the page, and fails the take if anything else shows.
- **Headless capture** (`--capture headless`, or `"capture": "headless"`): Chromium sends its own frames, so it needs no Screen Recording permission and no particular display, and the person can keep using the Mac. It records the page only: no Studio app, no browser chrome, and the system's own UI (dropdown menus, file pickers, files dragged in) only as stand-ins.
- **Stand-ins** are drawn in post in the keycaps' style: abstract and plain, so they read as part of the demo and not as any operating system. The recorder lists each one in the checks; name them in NOTES.md and in the hand-off.
- **Awake:** while it records, the recorder keeps the Mac awake: no display sleep, so no screen saver or lock, and no idle sleep. It lets go when the run ends. Nothing to install. It can't stop a closed lid, and it can't stop someone locking the screen by hand, which spoils a screen-capture take (a headless take carries on).
- **Headless fallback:** when screen capture can't run (no Screen Recording permission, too little room on the main display, no capture helper), the recorder records headless on its own and flags it in the checks (`capture-fallback`); the fixes are in the `.take.json` under `fallback`. After such a take, review it as usual, then tell the person, in plain words:
  1. that it was recorded headless, and why (the first line of each problem);
  2. what that means for this clip: which stand-ins appear (the `stand-ins` note), and anything the script needs that headless can't show (the Studio app, browser chrome);
  3. your recommendation: carry on headless when the stand-ins don't matter (a small feature, a page without dropdowns or file pickers); finish the setup when they do (WordPress screens with dropdown menus whose real look matters, or AI demos in Studio, which need screen capture);
  4. the full setup steps from the `fallback` fixes, including the restart for the permission, and that the restart ends the conversation, so they come back and say "record again".

  Then let them choose. Don't ask before the first take: the clip helps them decide. The fallback never applies when screen capture was asked for by name (`--capture region`, `"headlessFallback": false`) or the clip drives the Studio app: then the recorder stops with the fixes.
- **If capture fails** with a permission error, see /demo-setup's Screen Recording step.
- **Never work around the recorder.** If it can't record, stop and tell the person why and what fixes it. Don't write your own recording script, don't loop screenshots into a video, don't stitch frames by hand, don't record any other way. A clip made outside the engine skips the standard and its checks. No clip is better than a hacked one.

## 7. Review (before showing anything)

1. Read the checks the recorder printed. A FAIL is a real flaw. A note (length) is information.
   - A `hover` warn lists moves to controls that were hidden until the pointer reached them (a note's "Add reaction", a row's actions). For each, look at the second or so before it: extract frames from the clip at that time with ffmpeg (four or six a second). If the cursor seems to aim at a spot where nothing shows yet, name it in the flaws, and say what would help (hovering the thing that reveals the control first, as a person would, if the script allows). Don't add a fixed pause: it reads as a bug.
2. Look at `out/NN-name/review/contact.jpg`, then at the full-size `frames/` wherever small text or a control matters: before and after each click, the start and the end.
3. Look for what the checks can't see:
   - a hover outline or tooltip left behind;
   - a control and its effect not on screen together;
   - something loading or flashing;
   - an unframed view;
   - placeholder content;
   - a selection or toolbar spoiling the last frame;
   - colour contrast.
4. Fix the setup or the clip and re-record if a flaw is fixable. One or two takes, then show the person what you have.
5. Turn `review/NOTES.draft.md` into `review/NOTES.md`: fill in the story, mark every rule Pass or Waived (with the reason), and list the flaws. If there's a `stand-ins` note, list each stand-in under the flaws to name, so nobody takes it for the real UI.

## 8. Hand-off

- **Give:**
  - the MP4's path;
  - its length;
  - what's in it;
  - any flaws, named plainly.
- **Then:** the editing steps from [editing.md](editing.md), in short.
- **Re-recording an edited clip:** offer the editor's swap helper (Screen Studio: `editors/screen-studio/swap.mjs`), which works on a copy.
- **Never** upload, post or share anything; the person does that.

## Safety, always

- **Credentials:** never type, enter or repeat passwords or API keys. The person enters them.
- **System software:** don't install it without the person's OK. System dialogs and permission prompts are the person's to click.
- **The person's apps:** ask before quitting or closing their apps or windows. Quitting Studio stops its sites.
- **Their edits:** never move, rename or change the person's own edit projects or exports. The recorder moves only its own earlier output to `out/_work/`.
- **People:** refer to them by name, or as they/them.
