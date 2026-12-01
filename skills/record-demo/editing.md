# The editing pass

The rules are [STANDARD.md, Part 3](STANDARD.md#part-3-the-editing-pass-any-editor). This is how to hand a clip over for it, and how to help with it.

## What the recording is, and isn't

`out/NN-name/NN-name.mp4` is:
- H.264 High at CRF 2 (near-lossless);
- 60 fps;
- at 2x: 3456 x 1944 for 16:9, or 2592 x 1944 for 4:3;
- silent, with no audio track.

It has:
- about 2 s of stillness at the start and 2.5 s at the end;
- the cursor drawn in, with its clicks;
- keycaps where a shortcut is the point.

It has **no** zooms, background, border, titles or speed-ups. Those are the editor's job.

## Tell the person, at hand-off

1. Import the MP4 into the editor as a new project (Screen Studio: File → Create project from video). Save the project in `out/NN-name/`. The recorder never touches anything there that it didn't make.
2. Add zooms where a small control matters. Trim the still ends to taste. Speed up long typing if the clip feels slow.
3. Add the background, padding and framing in the editor. Hide the editor's own cursor, since the recording already has one.
4. Export at 4K (3840 x 2160), 60 fps, H.264, no audio.

Keep it short: the steps, and anything specific to this clip (where a zoom helps most, the stretch worth speeding up).

## Re-recording an edited clip

A re-record reuses the seed and cursor start of the take before it, so its steps land at almost the same times and the zooms usually still fit. After re-recording:

- **Screen Studio:** offer the swap helper. It works on a copy and never changes the original:
  ```bash
  node <plugin root>/editors/screen-studio/swap.mjs "out/NN-name/<project>.screenstudio" out/NN-name/NN-name.mp4
  ```
  It reports:
  - zooms or trims past the new end;
  - a changed size or frame rate;
  - each step's time shift, and which zooms to nudge.
  
  It reveals the copy in Finder. Use `--open` to open it instead, if the person agrees. See `editors/screen-studio/README.md`.
- **Other editors:** there's no adapter yet. Tell the person which steps moved and by how much: compare the `steps` in the old and new `NN-name.take.json` (the old one is in `out/_work/NN-name/vN/`).

A future editor gets its own folder under `editors/`. Nothing in the recorder depends on any editor.
