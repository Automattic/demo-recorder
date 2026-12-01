# Demo video standard

The rules the demo plugin follows by default. They come from the State of the Word 2026 demos (November 2026) and the reviews of them. A person can ask for something different in a given demo; without that, these hold.

Part 1 applies to any app or website. Part 2 adds the WordPress specifics. Where a rule is built into the recorder, the line says **(built in)**. Those are defaults in code, not reminders.

---

## Part 1: any demo

### Process

1. **Script first.** Write a short script (who, what, the steps, the ending, about how long) and agree it with the person before recording. If they've said to go ahead while they're away, a best-guess draft is fine; mark it DRAFT.
2. **One or two takes, then review.** Check every take before showing it. If a take is flawed, show it anyway and say what's wrong.
3. **Work on your own and report at the end.** Ask only when blocked, or when the answer changes what gets recorded.
4. **Keep versions.** Each clip gets a numbered folder, `out/NN-name/`. Earlier versions go to `out/_work/`. Never move, rename or change the person's own edit projects or their exports. Helpers work on copies.
5. **Length:** 15–30 s for most clips; 45–60 s only for big features; 30–45 s for AI demos, with the waiting compressed. These are targets, not limits: when the agreed script needs longer, go longer and say why in the script and the clip's notes. The recorder's length check only ever reports a note.
6. **One feature per clip.** A viewer understands it with the sound off and no explanation.
7. **Log bugs.** Anything that looks like a real bug in the product goes in `BUGS.md`. Where a known bug would spoil the clip, work around it before recording and note the workaround.

### Capture

1. **60 fps (built in).** Capture uses ScreenCaptureKit at the display's refresh rate. A steady 30 beats a juddery 60, so the checks after each encode flag dropped frames.
2. **Sharp at 2x (built in).** The browser viewport renders at a real 2x scale and is never resized.
   - **16:9 (default):** a 1728 x 972 viewport, recorded at 3456 x 1944.
   - **4:3 (on request):** a 1296 x 972 viewport, recorded at 2592 x 1944. Same height, same text size, so 4:3 and 16:9 clips match in a set.
3. **Near-lossless output (built in).** H.264 High at CRF 2, `yuv420p`, BT.709 tags, no audio. The editor zooms into it and re-encodes, so it has to hold up.
4. **No background, border, titles or zooms in the recording.** Those are added in the editing pass, in whatever editor is used (Screen Studio today).
5. **The cursor is drawn afterwards (built in).** The recorder records the cursor's path and draws it on every frame. Paths curve and ease, and the pauses vary in length so nothing looks mechanical.
6. **Hands off during takes.** Recording takes over the screen region. The default is that nobody uses the computer while a take runs. If the person has to keep working, use window capture. It's less robust, and macOS shows a capture icon instead of the window's traffic lights.
7. **Final export at 4K** (3840 x 2160, 60 fps, H.264) from the editor.

### Start and end

1. **A still start and a still end (built in).** About 2 s before the first movement and about 2.5 s after the last, so the editor has room to set the stage.
2. **The cursor starts somewhere new each clip (built in).** It starts at a random point in a quiet area: nothing there reacts to hover, and it isn't on top of the first thing it will touch. The point is saved with the take, so a retake can reuse it.
3. **A clean end (built in).** After the last real action, do nothing extra. Two exceptions:
   - If the cursor is covering something, move it out of frame.
   - If an open selection, toolbar or menu would spoil the final frame, make one quiet click to close it (in an editor, the root breadcrumb), then move the cursor out of frame.

   No clicks that steal focus, no clicks just to tidy up.
4. **Rest where nothing reacts.** Between steps the cursor rests where no hover state or tooltip shows. In a browser, never on a link: Chromium shows the URL in the corner.
5. **Leave nothing behind.** No stray tooltips, hover outlines, open menus or popovers after a step.

### Interaction

1. **Act as a person would.** This is the rule behind the rest of this list. When in doubt, do what a real user would do in that moment.
2. **Type at a human pace (built in: rhythm typing).** The pace drifts, with small breaths after punctuation and the occasional pause. Pasting is fine where a person would paste, for example copying from Word into an editor. It isn't fine as a shortcut for text a person would type, such as a prompt or a note.
3. **Use the analog control.** If a value has a slider, drag handle, colour picker or dial, use it, the way a person would. Type a number only when there's no analog control. Then type it and stop: no Tab to the next field.

   *Check every script for this.* It's the rule most easily missed: the 30 Nov form-controls clip typed a border radius even though the control had a slider.
4. **Show shortcuts (built in: keycaps).** When a keyboard shortcut is the point of the step, show it as a keycap overlay at the bottom of the frame, Screen Studio style.
5. **Show the control and its effect together.** Both are on screen at the moment of change. Scroll the panel or the canvas into view first.
6. **Every change visibly applies.** Nothing loads or flashes on camera. Check the frames after each click.
7. **Check what appears on hover.** Some controls only appear when the pointer is over them: a note's "Add reaction", a row's actions. On camera the cursor can seem to head for a spot where nothing is showing yet. The recorder flags every move to such a control; look at the frames just before it, and name it as a flaw if it reads wrong. There is no fixed fix: a scripted pause tried for this looked like a bug.

### Content and design

1. **Real content.** A named persona, plausible copy, no lorem ipsum, no "Test heading", no stock-style portrait testimonials.
2. **Licensed images only, and every source recorded.** Keep the source of every image in `SOURCES.md`. Theme assets, the WordPress Photo Directory (CC0), and images the person owns or provides are fine. When unsure, ask.
3. **Show what's actually new.** Build the clip around the part of the feature that's new, not something that already existed.
4. **Clean UI.** No notices or welcome guides. Turn on extra tools (plugins, extensions) only for the clip that needs them. If a theme or setting hides the feature, adjust it before recording and say so in the clip notes.
5. **Variety across a set.** Vary the colour scheme or look between clips. Prefer bright, crisp schemes.
6. **Legible colour effects.** Colour effects on text keep at least 3:1 contrast with their background at every point. The colours come from the content around them, never a rainbow.

### AI demos

1. **Real results.** The AI does the work for real; nothing is faked or pre-baked.
2. **Compress the waiting (built in).** Waiting time is sped up to a few seconds, with a visible cue that time has passed.
3. **Steer the AI the honest way.** Use the tool's own configuration, such as an `AGENTS.md` file, not hidden tricks.

### Review (before showing anything)

1. Check a contact sheet of the whole clip.
2. Check full-size frames at every step where small text or a control matters.
3. **Built-in checks after each encode:** the frame rate holds, the still start and end are there, the cursor leaves the frame or rests cleanly, and the length is in range.
4. Write `out/NN-name/review/NOTES.md`, with every rule marked pass or waived (and why).

### Safety

1. Never upload, post or share anything. The person does that.
2. Use only content you're allowed to use, and record every source.
3. Never type, enter or repeat passwords or API keys. The person enters them.
4. Don't install system software without the person's OK. Where the system asks for approval (an installer dialog, a permission prompt), the person clicks it.
5. Ask before quitting or closing the person's apps or windows.
6. Refer to people by name or as they/them unless you know their pronouns.

---

## Part 2: WordPress demos

### The demo site

1. **One WordPress Studio site per demo set.** Create it with `studio create`:
   - Pin `--wp` to the version being demoed (an RC, say). Use a second site pinned to the old version for before/after comparisons.
   - Install and activate the theme the person names: from WordPress.org, a zip, or a GitHub repo.
2. **Demo content from the best source available, in order:**
   1. what the person provides;
   2. the theme's own demo content (a WXR file, a blueprint, starter content, pattern copy);
   3. a Figma file, if the person gives one and the Figma connector is authorised;
   4. a persona written together with the person.

   Reuse a theme's copy and images verbatim where they fit; they're licensed with the theme.
3. **Rebuildable.** The site is built by a script (`build.sh` plus `build.php` through `studio wp eval-file`) that's safe to re-run. Each clip's setup script puts the exact state in place before every take, and a cleanup step undoes it afterwards. "Replace the site logo" then means changing one line and re-recording, not rebuilding by hand.
4. **No logins in the recorder.** The recorder signs in with an auth cookie minted through WP-CLI, so no password is ever typed.
5. **Its own name, a logo and avatars.** Every demo site gets these, because the editor and the site show them:
   - **A site name of its own,** not the persona's name or username: a place, a project, a publication.
   - **A site logo.** A photo is fine; it doesn't have to look like a logo.
   - **Avatars,** shown by the demo-avatars mu-plugin, since demo people have no Gravatar. The persona's is a photo of a person who can't be recognised: turned away from the camera, or with the face hidden (a camera held up to it, say). Who's pictured doesn't matter, but vary it across demos: not always white people. Minor characters get initials, not stock-style faces.
   - **Images from the theme first,** else from the web where the licence allows (the WordPress Photo Directory is CC0). Record each in `SOURCES.md` like any other image.

   The recorder warns when one of these is missing (`./demo identity`).

### Editor defaults

1. **Block toolbar next to the block (default).** The floating block toolbar hides itself while you type, so it rarely gets in the way. Use the top toolbar only where the floating one would cover the text being shown, and say so in the script.
2. **Show template on.** The page looks like the site, not a blank document.
3. **Clean editor.** No welcome guides or pattern modal. Full-screen mode.
4. **Frame the canvas.** Scroll the canvas so the content of the demo is in view: usually the title and the block, rather than a big featured image.
5. **Colour scheme:** vary the theme's style variations across a set. When colour pickers show theme and custom palettes, check that the swatch names don't clash.

### Feature notes from the 2026 set (examples, not rules)

These are lessons from specific features, kept as examples of the judgement the rules need:

- **Notes:** show notes in the canvas, not the All notes drawer, which is an archive. A note on a text selection demos better than a note on a whole block.
- **Icons in WordPress 7.2:** the admin icons are new throughout, so a "before" still from a 7.1 site shows the change best.
- **Transforms** (Gutenberg trunk): a trunk build has to be installed as a plugin, and is active only for its own clip.

### WordPress Studio and Studio Code

1. For AI demos, start Studio with remote debugging (`open -a Studio --args --remote-debugging-port=9333`). The recorder drives it through that.
2. Studio Code follows the site's `AGENTS.md`. Add the project's conventions there (for example, "edit the template, not the theme CSS").
3. Quitting Studio stops its sites. Restart them with `studio start --skip-browser`.
4. The `studio` command-line tool comes with the app: Settings → General → WordPress Studio CLI, which is on by default. A standalone install also exists: `npm install -g wp-studio`.
5. Studio also has an MCP server (`studio mcp`) for agents to create and manage sites. Use it where it's simpler than the CLI.
6. Studio Code's AI is set up in Studio under Settings → Providers.

---

## Part 3: the editing pass (any editor)

The recorder's output is a plain MP4 that any editor can take: still start and end, no zooms, no background. Zooms, trims, speed-ups, background and framing are the editor's job. Screen Studio is the editor today and may be replaced, so nothing in Parts 1 and 2 depends on it.

1. Import the recorded MP4 as a new project. In Screen Studio: File → Create project from video.
2. Add the zooms, trims and speed-ups. Long typing can be sped up here, so the take doesn't need to rush it.
3. Export at 4K, 60 fps, H.264, no audio.
4. **Re-recording without losing the edit.** Swap the new MP4 into a *copy* of the edited project; never change the original. For Screen Studio, the plugin's swap helper does this:
   1. copies `name.screenstudio` to `name (take N).screenstudio`, next to the original;
   2. replaces the one MP4 in the copy's `recording/` folder with the new take;
   3. compares the two takes and warns when:
      - the new take is shorter than the edit's last zoom or trim (these are stored as source times in `project.json`);
      - the resolution differs;
      - a step lands at a noticeably different time than in the old take.

   Then open the copy and check the zooms. A retake with the same seed keeps nearly the same timing, so zooms usually still fit.
