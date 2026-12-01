# Demo project

Made with the demo-recorder Claude Code plugin. Ask Claude for a demo in this folder, for example "Make a demo of the Icon block in the default theme".

- `demo.config.json`: the site, its URL, the aspect ratio and the capture mode.
- `SCRIPTS.md`: each clip's script, agreed before recording.
- `clips/`: one file per clip, the steps a take runs. `example-*.mjs` are patterns from the 2026 set.
- `site/`: the re-runnable site build (`site/build.sh`), per-clip setup scripts, the mu-plugins (clean recording, demo avatars), and images.
- `SOURCES.md`: where every image comes from. `BUGS.md`: product bugs found on the way.
- `out/NN-name/`: each clip's video, review files and NOTES.md. Earlier versions go to `out/_work/`. Your own edit projects can live here too; the recorder never touches them.

`./demo` runs the recorder: `./demo record NN-name`, `./demo rehearse NN-name`, `./demo shot /path`, `./demo doctor`.
