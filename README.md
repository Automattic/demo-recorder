# demo-recorder

A Claude Code plugin for making product demo videos. Ask for a demo:

> Make a demo of Notes reactions in the latest Ipsum theme.

Claude handles the whole stack:
- **setup:** WordPress Studio, Playwright, screen capture;
- **a demo site** with real content;
- **a script** to agree;
- **an exploration pass**, so problems are fixed in the setup;
- **a 60 fps recording** with a drawn, human-moving cursor;
- **a review** against the demo standard.

It ends with an MP4 ready for a light editing pass in Screen Studio, or any editor that imports MP4.

The rules come from the demos made for State of the Word 2026: [`skills/record-demo/STANDARD.md`](skills/record-demo/STANDARD.md). For people, start with [`docs/GUIDE.md`](docs/GUIDE.md).

## Install

> **Beta.** This is 0.1.0-beta.1. Expect rough edges, especially in setup, and please report them.

### Before you start

- A Mac with macOS 14 or later, and Node 20 or later (`node --version` in Terminal; else the LTS installer from [nodejs.org](https://nodejs.org)).
- [Claude Code](https://claude.com/claude-code): the `claude` command in a terminal, or the Code tab of the Claude desktop app.
- **A main display with room for the recording window:** at least 1728 x 1100 points at Retina (2x). An external display set as the main display works. So does a MacBook screen set to **More Space** in System Settings → Displays. A 14-inch MacBook Pro at its default size is too small; see [The screen](docs/GUIDE.md#the-screen).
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

Two steps are always yours:

1. **Command line tools,** if they're missing: a system dialog asks to install them. Click Install.
2. **Screen Recording permission,** on every first install. macOS gives it to the app that runs Claude (the Claude app, Terminal, iTerm, your editor), not to the plugin.
   - When the setup's test capture asks, choose **Open System Settings**. Or go to System Settings → Privacy & Security → **Screen & System Audio Recording** yourself.
   - Turn it on for that app.
   - **Quit and reopen the app.** macOS only applies the permission on restart, and quitting ends the conversation.
   - Open a session again, run `/demo-setup` once more, and it carries on where it stopped.

Setup is done when it says **Ready to record**.

### 3. Make a first demo

Make an empty folder, open Claude Code in it, and ask:

> Make a demo of Notes reactions in WordPress 7.2, in the Ipsum theme.

Claude sets up the folder with `/demo-new` and creates a WordPress Studio site. It writes a script for you to agree, explores the feature, then records. It reviews the clip against the standard, then hands you `out/01-…/01-….mp4`, with notes on anything it would flag. For a web page that isn't WordPress, give the URL instead.

Don't use the Mac while a take records: the recording is of the screen. If you need to keep working, ask for window capture.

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
- **Picture:** 60 fps capture at 2x, in 16:9 or 4:3.
- **Start and end:** automatic still holds; a random quiet cursor start, saved with the take for exact re-records; a clean end.
- **Typing and values:** rhythm typing; `take.setValue()`, which drags a slider when the control has one.
- **Hover flags:** moves to controls that only appear on hover are flagged for the review.
- **Guard rails:** they catch typed slider values, Tab after typing, and instant text.
- **Post-encode checks:** frame rate, still ends, the cursor at the end, rests on links, controls that appear on hover (a flag), foreign UI on screen, and length (a target, never a failure).

## Requirements

- macOS 14 or later, with Screen Recording permission for the app that runs Claude.
- A Retina main display with at least 1728 x 1100 points of room (16:9 clips) or 1296 x 1100 (4:3).
- Xcode command line tools and Node 20 or later.
- WordPress Studio, for WordPress demos.

`/demo-setup` walks through all of it. ffmpeg comes bundled through npm, so nothing else needs installing system-wide.

## Development

```bash
cd engine && npm install && npm test
```

The tests need no screen or network. The Screen Studio swap tests run only with `SWAP_FIXTURE` pointing at a reference `.screenstudio` project. To try local changes, add your clone as a marketplace (`claude plugin marketplace add /path/to/demo-recorder`) and reinstall.

## License

GPL-2.0-or-later, like WordPress. See [LICENSE](LICENSE).
