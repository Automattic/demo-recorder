# Screen Studio adapter

[Screen Studio](https://screen.studio) is the editor the 2026 demos were finished in. Nothing in the recorder depends on it: any editor that imports an MP4 works. This folder only adds a helper for re-recording a clip that has already been edited.

## Import

1. File → Create project from video, and pick `out/NN-name/NN-name.mp4`.
2. Save the project next to the video, in `out/NN-name/`. The recorder never moves or changes it there.

## Edit

- Add zooms where a small control matters, and trim the still start and end to taste. The recording has about 2 s of stillness at each end for this.
- Long typing can be sped up here, so the take doesn't have to rush it.
- Background, padding, rounded corners and shadow are added here. The recording has none of them.
- Keep Screen Studio's own cursor hidden: the recorder already draws one, with its clicks.

## Export

4K (3840 x 2160), 60 fps, H.264, no audio.

## Re-record without losing the edit

After a change to the site or the clip, re-record (`./demo record NN-name`). The re-record reuses the seed and cursor start, so the timing stays close. Then:

```bash
node <plugin>/editors/screen-studio/swap.mjs "out/NN-name/NN-name.screenstudio" out/NN-name/NN-name.mp4
```

What the helper does:

1. Copies the project to `NN-name (take 2).screenstudio` next to it. The copy is an APFS clone: it's instant and takes no extra space. The original is never written to.
2. Replaces the one MP4 in the copy's `recording/` folder. If there's no MP4, or more than one, it stops and changes nothing.
3. Warns if a zoom or trim ends after the new video does, or if the size or frame rate changed.
4. Lists how far each step moved between the two takes, and which zooms to nudge. It finds the old take's data by matching frame counts against `out/NN-name/` and `out/_work/NN-name/v*/`, or you can name it with `--old-take`.
5. Leaves Screen Studio's own files (`recording/metadata.json`, `cache/`, `QuickLook/`) alone, then reveals the copy in Finder. Use `--open` to open it instead, or `--json` for machine-readable output.

Screen Studio accepts a swapped video whose length differs a little from what its `metadata.json` says. In the 2026 set, a 21.13 s take replaced a 21.77 s one and the project worked.

Open the copy and play it through, watching each zoom. If the copy is right, you can delete the old project yourself. The helper never deletes anything.
