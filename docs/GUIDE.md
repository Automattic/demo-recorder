# Making demo videos with Claude

A guide for designers and developers who want short, polished product demos without learning screen-recording tools. You ask Claude for a demo. Claude sets up the site, writes the content and the script, records the clip and checks it, and you finish it in a video editor.

The rules behind every clip are in the [demo video standard](../skills/record-demo/STANDARD.md), which came from the State of the Word 2026 demos. This guide explains them in plain words; where the two differ, the standard wins.

## Get set up (once)

You need:
- a Mac with macOS 14 or later;
- for screen capture: a Retina main display with room for the recording window, at least 1728 x 1100 points (see "The screen" below);
- Node 20 or later;
- WordPress Studio, for WordPress demos.

Then install the plugin (see the [README](../README.md#install)).

In Claude Code, run:

```
/demo-setup
```

Claude checks everything and fixes what it can (with your OK). For the rest, it gives you exact steps. Two of those are always yours, and both are only for screen capture. Until they're done, recordings are made headless (see "Screen capture or headless" below):

- **Command line tools.** A system dialog asks you to install them; click Install.
- **Screen Recording permission.** Expect this the first time. macOS asks whether the app you run Claude in (the Claude app, Terminal, your editor) may record the screen.
  1. Choose **Open System Settings** in the dialog, or go to System Settings → Privacy & Security → Screen & System Audio Recording.
  2. Turn it on for that app.
  3. Quit and reopen the app. This ends the conversation; reopen it and run `/demo-setup` again to carry on.

  Later, macOS may ask again from time to time. If its dialog lands in a take, the take fails its checks; click Allow and Claude records again.

### Screen capture or headless

- **Screen capture** (the default) films the browser window on screen. Everything is real, including the system's own dropdown menus, and it can record the WordPress Studio app. It needs the permission above and room on the screen.
- **Headless** records from inside the browser: the same sharpness and 60 fps, no permission, any display, and you can keep using your Mac during takes. It sees only the web page, so dropdown menus, file pickers and files dragged in from the desktop appear as drawn stand-ins: plain, rounded and dark like the keycaps, clearly part of the demo. Claude lists each one when it hands over the clip.

If screen capture can't run, Claude records headless anyway, then tells you what happened, whether it matters for this demo, and how to finish the setup. For WordPress, where real dropdown menus matter, finishing the setup is usually worth it. For a quick demo of a small feature, headless is often all you need.

While a take records, the recorder keeps your Mac awake, so the screen saver can't spoil it. Keep the lid open.

### The screen

The recording window opens on your **main display** (the one with the menu bar), at Retina sharpness. For 16:9 clips it needs at least 1728 x 1100 points of room; 4:3 needs the same height.

- **An external display is the easy way.** Make it the main display: System Settings → Displays → select it → Use as: Main display.
- **On a MacBook alone,** choose **More Space** in System Settings → Displays. A 14-inch MacBook Pro needs it; a 16-inch one fits at its default size. The recording's quality is the same either way.
- If you unplug the external display, the MacBook's screen becomes the main display, and recording stops with a message until there's room again.

Setup is safe to run again at any time, and it's quick once everything is in place.

## Make a demo

In an empty folder, ask for what you want:

> Make a demo of Notes reactions in the latest Ipsum theme.

Claude runs `/demo-new` to set up the folder, then works through these steps.

1. **Understands the ask.** Which feature, which version of WordPress (or which web app), which theme, who it's for. It only asks what changes the result.
2. **Builds the demo site.** For WordPress, it creates a Studio site pinned to the right version, installs the theme, and writes a build script, so the site can be rebuilt at any time.
3. **Fills it with real content.** From what you provide, else the theme's own demo content, else a Figma file, else a persona you agree on together.
4. **Writes a script** in `SCRIPTS.md`: who, the story, the steps, the ending, the length. You agree it before anything is recorded. If you've said to go ahead while you're away, it's marked DRAFT.
5. **Explores before recording.** It opens the feature, takes screenshots, finds the controls and rehearses every step, so problems are fixed in the setup rather than in a take.
6. **Records.** Each take starts from exactly the same state.
7. **Reviews.** It checks the clip against the standard and writes `NOTES.md`, then shows you the clip and names its flaws.
8. **Hands over** the MP4, with the editing steps.

Everything for a clip ends up in `out/NN-name/`: the video, a contact sheet, full-size frames and the notes. Earlier versions move to `out/_work/`. Your own editor projects can live in `out/NN-name/` too; Claude never touches them.

## Change something and re-record

Because a script sets up each clip's state, a change is one line and a re-record, not a redo. Say "use a different photo", and Claude edits the site script and records again. The re-record reuses the cursor's starting point and path, so the timing stays the same and your zooms still fit.

If you've already edited the clip in Screen Studio, Claude can swap the new take into a **copy** of your project. See "The editing pass" below.

## What the standard asks, and why

### Process

- **Script first.** A short script, agreed before recording, saves takes.
- **One or two takes, then review.** Every take is checked before you see it. If it's flawed, you see it anyway, with the flaw named.
- **Work on your own and report at the end.** Claude asks only when it's blocked, or when the answer changes what gets recorded.
- **Keep versions.** Each clip has a numbered folder, and earlier versions are kept.
- **Length:** about 15–30 s for most clips, 45–60 s for big features, and 30–45 s for AI demos. These are targets, not limits: if the script needs longer, the clip is longer and the notes say why.
- **One feature per clip.** It has to make sense with the sound off.
- **Log bugs.** Product bugs go in `BUGS.md`, with any workaround used.

### Capture

- **60 fps (built in).** Smooth motion, and a check flags any dropped frames.
- **Sharp at 2x (built in).** The page renders at Retina resolution and is never scaled. 16:9 is the default; 4:3 is available, at the same text size.
- **Near-lossless output (built in).** So your editor can zoom in without the picture falling apart.
- **No background, border, titles or zooms in the recording.** Those belong to the editing pass.
- **The cursor is drawn afterwards (built in).** It moves along eased, slightly curved paths at a hand's pace, so it never looks robotic.
- **Hands off during takes.** By default, don't use the Mac while a take runs. If you need to keep working, ask for window capture.
- **Final export at 4K** from your editor.

### Start and end

- **A still start and a still end (built in).** About 2 s each, so you have room to set the stage in the editor.
- **The cursor starts somewhere new each clip (built in).** It starts in a quiet spot, away from the first thing it touches.
- **A clean end (built in).** After the last action, the cursor leaves the frame, or rests where nothing reacts. If a selection or menu would spoil the last frame, it makes one quiet click to close it.
- **Rest where nothing reacts.** No hover states and no link previews.
- **Leave nothing behind.** No stray tooltips, outlines or open menus.

### Interaction

- **Act as a person would.** This is the rule behind all the others.
- **Type at a human pace (built in: rhythm typing).** Text is typed with natural pauses, not pasted, unless a person would paste it.
- **Use the analog control.** If a value has a slider, it gets dragged. The recorder's `setValue` does this, and flags a clip that types into a field that has a slider.
- **Show shortcuts (built in: keycaps).** When a shortcut is the point, a keycap shows at the bottom of the frame.
- **Show the control and its effect together.** Both are on screen when the change happens.
- **Every change visibly applies.** Nothing loads or flashes on camera.
- **Check what appears on hover.** Some buttons only show when the pointer is over them. The recorder flags every click on one, and Claude looks at those moments in the review and tells you if the cursor seems to aim at nothing.

### Content and design

- **Real content.** A named persona and plausible copy. No "lorem ipsum", no "Test heading".
- **Licensed images only, and every source recorded.** Theme images, the WordPress Photo Directory, or your own. All of them are listed in `SOURCES.md`.
- **Show what's actually new.** The clip is built around the new part of the feature.
- **Clean UI.** No notices or welcome guides. Extra plugins are on only for the clip that needs them.
- **Variety across a set.** Change the colour scheme from clip to clip.
- **Legible colour effects.** At least 3:1 contrast, with colours drawn from the content around them.

### AI demos

- **Real results.** The AI really does the work.
- **Compress the waiting (built in).** The wait plays back in a few seconds.
- **Steer the AI the honest way.** Through the tool's own settings, such as the site's `AGENTS.md`.

### Review (before showing anything)

- Claude checks a contact sheet of the whole clip, and full-size frames where details matter.
- **Built-in checks after each encode:**
  - a steady frame rate;
  - the still start and end;
  - a clean ending;
  - no rests on links;
  - the analog-control and typing rules;
  - a flag on every button that only appears on hover;
  - nothing on screen but the page (no browser bars or notifications);
  - the length (as a note).
- Every rule is marked pass or waived, with the reason, in `NOTES.md`.

### Safety

- Claude never uploads, posts or shares anything. You do that.
- It uses only content you're allowed to use, and records every source.
- It never types passwords or API keys. The recorder signs in to WordPress without one.
- It doesn't install system software without your OK. System dialogs are always yours to click.
- It asks before closing your apps. (Quitting Studio stops its sites.)

## WordPress demos

### The demo site

- **One WordPress Studio site per demo set.** It is pinned to the WordPress version being shown, with the theme you name. Without a name, it’s the default theme of that version.
- **Demo content from the best source available, in order:**
  1. what you provide;
  2. the theme's own demo content;
  3. a Figma file;
  4. a persona written with you.
- **Rebuildable.** `site/build.sh` rebuilds the site at any time, and each clip's script puts its exact state in place before every take.
- **No logins in the recorder.** It signs in with a cookie, so no password is typed.
- **Its own name, a logo and avatars.** The editor shows all three, so every demo site gets them:
  - a site name that isn't the persona's name;
  - a logo, which can simply be a photo;
  - avatars that show a person without showing who they are (turned away, or the face hidden behind a camera, say), with different people across demos;
  - initials for minor characters.

  Theme images come first, then images from the web you're allowed to use. Claude records where each one came from, and the recorder warns if any of this is missing.

### Editor defaults

- **Block toolbar next to the block (default).** The top toolbar only where the floating one would cover what's being shown.
- **Show template on.** The page looks like the site.
- **Clean editor.** No welcome guides or pattern modal, and full screen.
- **Frame the canvas.** The content of the demo is in view.
- **Colour scheme:** vary the theme's style variations across a set.

### WordPress Studio and Studio Code

AI demos drive the Studio app itself, so Studio must be started in a particular way. Claude tells you when, and asks before quitting Studio. You connect Studio's AI provider yourself, in Settings → Providers.

## The editing pass (any editor)

The recording is a plain MP4: still at both ends, with no zooms and no background. Your editor adds those. Screen Studio is the editor we use today, but any editor that imports MP4 works.

1. Import the MP4 as a new project (Screen Studio: File → Create project from video), and save the project in the clip's folder.
2. Add zooms, trims and speed-ups. Long typing can be sped up here.
3. Export at 4K, 60 fps, H.264, without audio.
4. **Re-recording without losing the edit.** For Screen Studio, ask Claude to swap the new take into your project. It makes a copy named `… (take 2).screenstudio` next to the original, puts the new video in it, and tells you whether any zoom needs nudging. Your original is never changed.
