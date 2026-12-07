# demo-recorder

A Claude Code plugin for making product demo videos. Ask for a demo:

> Make a demo of Notes reactions in the latest Ipsum theme.

Claude handles the whole stack:
- **setup:** WordPress Studio, Playwright, screen capture;
- **a demo site** with real content;
- **a script** to agree;
- **an exploration pass**, so problems are fixed in the setup;
- **a 60 fps recording** with a drawn, human-moving cursor, from the screen or headless;
- **a review** against the demo standard.

It ends with an MP4 ready for a light editing pass in Screen Studio, or any editor that imports MP4.

The rules come from the demos made for State of the Word 2026: [`skills/record-demo/STANDARD.md`](skills/record-demo/STANDARD.md). For people, start with [`docs/GUIDE.md`](docs/GUIDE.md).

## Install

> **Beta.** This is 0.2.0. Expect rough edges, especially in setup, and please report them.

### Before you start

- A Mac with macOS 14 or later, and Node 20 or later (`node --version` in Terminal; else the LTS installer from [nodejs.org](https://nodejs.org)).
- [Claude Code](https://claude.com/claude-code): the `claude` command in a terminal, or the Code tab of the Claude desktop app.
- **For screen capture** (the default, and the most faithful): a main display with room for the recording window, at least 1728 x 1100 points at Retina (2x). An external display set as the main display works. So does a MacBook screen set to **More Space** in System Settings → Displays. A 14-inch MacBook Pro at its default size is too small; see [The screen](docs/GUIDE.md#the-screen). Without it, the recorder records headless instead (see [Screen capture or headless](#screen-capture-or-headless)).
- For WordPress demos: [WordPress Studio](https://developer.wordpress.com/studio/), opened once.

### 1. Add the plugin

You need the `claude` command in Terminal. Check with `claude --version`. If it isn't there, install Claude Code:

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

**From GitHub:**

```bash
claude plugin marketplace add Automattic/demo-recorder
```

```bash
claude plugin install demo-recorder@demo-recorder
```

**From a zip** (for a beta shared as a file):

1. Unzip `demo-recorder-<version>.zip`, and move the `demo-recorder` folder into your home folder.
2. In Terminal:

   ```bash
   claude plugin marketplace add ~/demo-recorder
   ```

   ```bash
   claude plugin install demo-recorder@demo-recorder
   ```

Inside a Claude Code session, the same commands work with a slash: `/plugin marketplace add …`, then `/plugin install …`. Restart Claude Code (or the Claude app) afterwards, so it loads the plugin.

### 2. Run setup

In a Claude Code session, run:

```
/demo-setup
```

Claude checks the Mac and fixes what it can, with your OK. It installs Playwright, its Chromium, and a bundled ffmpeg into the plugin's own folder (about 300 MB), and compiles a small screen-capture helper. Nothing is installed system-wide without asking.

Two steps are always yours. Both are only for screen capture: if you skip them, or can't do them right away, setup still ends ready, and recordings are made headless until you do.

1. **Command line tools,** if they're missing: a system dialog asks to install them. Click Install.
2. **Screen Recording permission,** on every first install. macOS gives it to the app that runs Claude (the Claude app, Terminal, iTerm, your editor), not to the plugin.
   - When the setup's test capture asks, choose **Open System Settings**. Or go to System Settings → Privacy & Security → **Screen & System Audio Recording** yourself.
   - Turn it on for that app.
   - **Quit and reopen the app.** macOS only applies the permission on restart, and quitting ends the conversation.
   - Open a session again, run `/demo-setup` once more, and it carries on where it stopped.

Setup is done when it says **Ready to record** (or **Ready to record headless**, when screen capture still needs something).

### 3. Make a first demo

Make an empty folder, open Claude Code in it, and ask:

> Make a demo of Notes reactions in WordPress 7.2, in the Ipsum theme.

Claude sets up the folder with `/demo-new` and creates a WordPress Studio site. It writes a script for you to agree, explores the feature, then records. It reviews the clip against the standard, then hands you `out/01-…/01-….mp4`, with notes on anything it would flag. For a web page that isn't WordPress, give the URL instead.

Don't use the Mac while a screen-capture take records: the recording is of the screen. If you need to keep working, ask for window capture, or for a headless recording. While it records, the recorder keeps the Mac awake on its own (no screen saver, no sleep), so you don't need a mouse jiggler. Leave the lid open. Between takes, Claude keeps working through the screen saver; only sleep stops it. The Claude app's **Keep computer awake while Claude works** setting (on by default) covers that.

### Screen capture or headless

The recorder records in one of two ways:

- **Screen capture** (the default): it films the browser window on screen. Everything is real, including the system's own dropdown menus, and it can record the WordPress Studio app (AI demos). It needs the Screen Recording permission and room on the main display.
- **Headless:** the browser sends its own frames, at the same 2x and 60 fps. No permission, any display, and you can keep using the Mac during takes. It sees only the web page, so what the system draws outside it (a dropdown's menu, a file picker, a file dragged in from the desktop) appears as a drawn stand-in: plain, rounded and dark like the keycaps, clearly part of the demo rather than any operating system. Every stand-in is listed in the review.

When screen capture can't run, the recorder records headless on its own, then says what happened, what that means for the clip, and how to finish the setup. You decide whether to carry on or set up screen capture. To choose headless from the start, ask for it, or set `"capture": "headless"` in the project's `demo.config.json`.

### Updating

From GitHub:

```bash
claude plugin marketplace update demo-recorder
```

```bash
claude plugin update demo-recorder@demo-recorder
```

From a zip: replace `~/demo-recorder` with the new version's folder, then run the same two commands. Restart Claude Code afterwards. The next session notices the new version and runs setup again quietly.

## What's here

| Path | What it is |
| --- | --- |
| `skills/record-demo/` | The workflow Claude follows (`SKILL.md`), the standard, WordPress and Studio know-how, and the editing pass. |
| `commands/` | `/demo-setup` checks and guides the install. `/demo-new` starts a demo project. |
| `engine/` | The recorder: Playwright, ScreenCaptureKit capture (`tools/sck-record.swift`, compiled at setup), cursor and keycap compositing, encode, post-encode checks, setup doctor. Generic and versioned. |
| `editors/screen-studio/` | Swaps a re-record into a copy of an edited Screen Studio project. The engine never depends on an editor. |
| `templates/project/` | What `/demo-new` copies: config, SCRIPTS.md, SOURCES.md, BUGS.md, a re-runnable site build, the mu-plugins (clean recording, demo avatars), and example clips. |
| `docs/GUIDE.md` | The people-facing guide, kept in step with the standard by a test. |
| `test/` | The engine's tests: `cd engine && npm test`. No screen or network needed. |

A demo project lives in the person's own folder, separate from the engine. Its `demo.config.json` names the site, URL, aspect ratio and capture mode, and `./demo` runs the engine (`record`, `rehearse`, `shot`, `doctor`, `site`, `palette`, `reset-site`).

## Rules as code

The engine does these by default, so a clip can't forget them:
- **Picture:** 60 fps capture at 2x, in 16:9 or 4:3, from the screen or headless.
- **Stand-ins:** abstract, drawn dropdown menus, file pickers and file drags where the system's own UI can't be recorded, always listed in the review.
- **Awake:** the Mac stays awake while a take records.
- **Start and end:** automatic still holds; a random quiet cursor start, saved with the take for exact re-records; a clean end.
- **Typing and values:** rhythm typing; `take.setValue()`, which drags a slider when the control has one.
- **Hover flags:** moves to controls that only appear on hover are flagged for the review.
- **Guard rails:** they catch typed slider values, Tab after typing, and instant text.
- **Post-encode checks:** frame rate, still ends, the cursor at the end, rests on links, controls that appear on hover (a flag), foreign UI on screen, stand-ins (listed), a headless fallback (flagged), and length (a target, never a failure).

## Requirements

- macOS 14 or later, and Node 20 or later.
- For screen capture: Screen Recording permission for the app that runs Claude, Xcode command line tools, and a Retina main display with at least 1728 x 1100 points of room (16:9 clips) or 1296 x 1100 (4:3). Without these, recordings are headless.
- WordPress Studio, for WordPress demos.

`/demo-setup` walks through all of it. ffmpeg comes bundled through npm, so nothing else needs installing system-wide.

## Development

```bash
cd engine && npm install && npm test
```

The tests need no screen or network. To try the headless fallback on a Mac where screen capture works, run a recording with `DEMO_RECORDER_NO_SCREEN=1`. The Screen Studio swap tests run only with `SWAP_FIXTURE` pointing at a reference `.screenstudio` project. To try local changes, add your clone as a marketplace (`claude plugin marketplace add /path/to/demo-recorder`) and reinstall.

## License

GPL-2.0-or-later, like WordPress. See [LICENSE](LICENSE).
