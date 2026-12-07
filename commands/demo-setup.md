---
description: Check and guide the demo-recorder setup (Node, Playwright, ffmpeg, screen capture, permission, WordPress Studio), step by step
---

# /demo-setup

Get this Mac ready to record demos, and explain every step in plain words. The person is comfortable with a Mac and WordPress, but not necessarily with the command line.

The engine is at `${CLAUDE_PLUGIN_ROOT}/engine`. If that path doesn't exist, the plugin root is the folder that holds `.claude-plugin/plugin.json` and `engine/doctor.mjs` (look under `~/.claude/plugins/` if needed).

## 1. Check

```bash
node "${CLAUDE_PLUGIN_ROOT}/engine/doctor.mjs" --json --mcp
```

If `node` itself is missing, nothing else can run. Tell the person to install Node 20 or later (the LTS installer from https://nodejs.org, or `brew install node`), restart the app that runs Claude, and run /demo-setup again. Stop there.

Each check has:
- an `id`;
- a `need`;
- a `status`: `ok`, `missing`, `warn`, `ask` or `skip`;
- a `detail`;
- a `fix`;
- a `who`: `claude` (a user-space step you can run with the person's OK) or `person` (it needs a system dialog, a password, a purchase or a choice).

Show the result as a short checklist: one line per item, ✓ for ok, ✗ for missing, ! for warn, ? for ask. Keep `detail` short.

## 2. Fix, in this order

Work through the missing items top to bottom; later ones depend on earlier ones. Four items are only for screen capture: `clt`, `capture`, `display` and `permission`. Without them the recorder still works: it records headless (from inside the browser, web pages only, with drawn stand-ins for dropdown menus, file pickers and file drags). Offer them, explain that screen capture is the more faithful way (real dropdown menus; the only way to record the Studio app for AI demos), and let the person choose to do them now or later. Do the `claude` steps yourself, after one OK from the person for the lot (say what each will download or install, and roughly how big it is). Give the `person` steps as exact, numbered instructions, then wait.

| Item | What to do |
| --- | --- |
| `macos` | Mac only, macOS 14 or later. If it's missing, stop and say so. |
| `clt` | With OK, run `xcode-select --install`. A system dialog opens; the person clicks **Install** and waits until it finishes (a few minutes). Then check again. |
| `node` | The person installs Node 20 or later (nodejs.org LTS installer, or Homebrew). |
| `deps` | `node "${CLAUDE_PLUGIN_ROOT}/engine/doctor.mjs" --fix deps`: npm install in the plugin's engine folder (Playwright, plus ffmpeg and ffprobe as npm packages, so no system install is needed; about 100 MB). |
| `chromium` | `node "${CLAUDE_PLUGIN_ROOT}/engine/doctor.mjs" --fix chromium`: Playwright's Chromium (about 200 MB, in `~/Library/Caches/ms-playwright`). |
| `ffmpeg` | Usually fixed by `deps`. If it's still missing, offer `brew install ffmpeg`, with OK (only if Homebrew is there). |
| `capture` | `node "${CLAUDE_PLUGIN_ROOT}/engine/doctor.mjs" --fix capture`: compiles the small screen-capture helper with swiftc (seconds). |
| `display` | The recording window always opens on the **main display** (the one with the menu bar), and needs at least **1728 x 1100 points at 2x** for 16:9 (1296 x 1100 for 4:3: the same height). An external display isn't required, but a MacBook's built-in screen at its default size is usually too small. Two fixes, both the person's: make the larger display the main one (System Settings → Displays → select it → **Use as: Main display**), or on the MacBook choose **More Space** in System Settings → Displays. A 14-inch MacBook Pro needs More Space (1800 x 1169); a 16-inch one fits at its default size. Recording quality doesn't change with either. |
| `permission` | **Expect this on every first install.** macOS gives Screen Recording permission to the app that runs Claude (the Claude app, or the terminal or editor Claude Code runs in), never to the recorder itself. The doctor's test capture is the first capture, so macOS may show a dialog asking whether that app may record the screen. Give the person these steps: 1. In the dialog, choose **Open System Settings**. With no dialog, open **System Settings → Privacy & Security → Screen & System Audio Recording**. 2. Turn it on for the app named in the check's `fix` (add it with **+** if it isn't listed). 3. **Quit and reopen that app**: macOS only applies the permission on restart. Warn them first that quitting ends this conversation; afterwards they reopen it (or start a new one) and run /demo-setup again, and setup carries on where it stopped. You can't click any of this for them. |

For WordPress demos (skip these if the person only makes demos of other web apps):

| Item | What to do |
| --- | --- |
| `studio` | The person downloads WordPress Studio from https://developer.wordpress.com/studio/, installs it, and opens it once. |
| `studio-cli` | The CLI comes with Studio: Settings → General → **WordPress Studio CLI** (on by default; it links `studio` into `~/.local/bin`). If it's a warn ("not on PATH"), with OK, add `export PATH="$HOME/.local/bin:$PATH"` to `~/.zshrc`; it applies in new terminals and after restarting the app running Claude. The standalone alternative is `npm install -g wp-studio`. |
| `studio-mcp` | Optional. With OK: `claude mcp add wordpress-studio -- studio mcp`. Studio's Settings → Agents shows the same. It applies to new sessions. |
| `studio-ai` | Only for AI demos: the person connects an AI provider in Studio, under Settings → Providers. Ask whether they'll make AI demos; if not, skip it. |

Optional extras:

| Item | What to do |
| --- | --- |
| `figma` | Check whether Figma tools are available in this session. If they aren't, explain that with a Figma file the plugin can import demo content (copy, images, colours); the person authorises the Figma connector in Claude's settings. Optional. |
| `editor` | Screen Studio (`/Applications/Screen Studio.app`) has a helper for re-recording without losing an edit. Any editor that imports MP4 works for the editing pass. Optional; nothing to install. |

## 3. Confirm

Run the check again. When every required item is ok, say "Ready to record". If a screen-capture item is still missing, say "Ready to record headless" instead, name what screen capture still needs, and say the recorder will fall back to headless until then. Mention the other optional items left only if they matter for what the person wants to make. If a demo project is open (a `demo.config.json` here or above), also run `node "${CLAUDE_PLUGIN_ROOT}/engine/doctor.mjs" --quiet --project` to refresh its `./demo` launcher.

Later, macOS (15 and newer) may ask again from time to time whether the app may keep recording the screen. If that dialog appears during a take, the recorder's foreign-UI check fails that take: the person clicks **Allow**, and you record again.

Never enter a password, click a system dialog or grant a permission on the person's behalf. Setup is safe to re-run, and quick when everything is in place.
