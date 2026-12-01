---
description: Start a demo project in the current folder (config, scripts, site build, example clips)
argument-hint: "[what the demos are about]"
---

# /demo-new

Start a demo project: a folder that holds one set of demos, with its site scripts, clips, scripts doc and outputs. The plugin's engine stays in the plugin; the project only holds what's specific to these demos.

The template is at `${CLAUDE_PLUGIN_ROOT}/templates/project/`. If that path doesn't exist, the plugin root is the folder with `.claude-plugin/plugin.json`.

1. **Where.** Use the current folder if it's empty or is clearly meant for this, or a new folder named after the demo set (ask if unsure). Never overwrite existing files:
   ```bash
   cp -Rn "${CLAUDE_PLUGIN_ROOT}/templates/project/." <folder>/
   rm -f <folder>/out/.gitkeep <folder>/site/images/.gitkeep
   ```
2. **Ask only what you can't infer** from the request ($ARGUMENTS) and defaults:
   - **WordPress or another web app?** For WordPress: the feature, the version and the theme (default: the default theme of the newest version that has the feature). For another app: its URL.
   - **Shape:** 16:9 (default) or 4:3.
3. **Write `demo.config.json`.**

   WordPress:
   ```json
   { "name": "…", "kind": "wordpress", "site": { "path": "~/Studio/<site>", "user": "admin", "theme": "<theme slug>", "wp": "<version>" }, "aspect": "16:9", "capture": "region", "takes": 2 }
   ```
   Leave `url` out: the engine asks Studio for the site's URL.

   Other web apps:
   ```json
   { "name": "…", "kind": "web", "url": "https://…", "aspect": "16:9", "capture": "region", "takes": 2 }
   ```
   For a web project, delete `site/build.sh`, `site/build.php`, `site/mu-plugins/`, `site/AGENTS-conventions.md` and `site/examples/` and the example clips, which are WordPress-only. Keep `site/` for a `site/setup` script if the page needs state put in place.

   `capture` is `region` (hands off the Mac during takes) or `window` (only the browser window is recorded, so the person can keep working). `length` can override the targets per clip type, e.g. `"length": { "standard": [20, 40] }`. They're targets: the check never fails a clip for length.
4. **Write the launcher and check the setup:**
   ```bash
   cd <folder> && node "${CLAUDE_PLUGIN_ROOT}/engine/doctor.mjs" --quiet --project
   ```
   This writes `./demo` (pointing at this plugin's engine). If it lists needs, run /demo-setup.
5. **Say what's there** in a few lines: `SCRIPTS.md`, `clips/`, `site/`, `SOURCES.md`, `BUGS.md`, `out/`. Then carry on with the demo itself (the record-demo skill), starting at the demo site.
