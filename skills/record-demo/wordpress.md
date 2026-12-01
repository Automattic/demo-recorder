# WordPress demos: Studio and editor know-how

The rules for WordPress demos are [STANDARD.md, Part 2](STANDARD.md#part-2-wordpress-demos): one Studio site per set, content sources in order, a rebuildable site, no logins, and the editor defaults. They live only there. This file is the how-to that goes with them.

## Studio sites

- **Create one, pinned to a version:**
  ```bash
  studio create --path ~/Studio/<name> --name "<Name>" --wp 7.2-RC3 --skip-browser
  ```
  `--wp` takes a version (`7.1.5`, `7.2-RC3`) or `auto-update`. For a before/after comparison, make a second site pinned to the old version.
- **Passwords:** `studio create` prints the admin password. Don't repeat or store it. The recorder signs in with cookies minted through WP-CLI (`WordPressSite.authCookies()`), so no password is ever typed.
- **Commands:**
  - `studio list` lists the sites and their URLs;
  - `studio status --format json` (in the site folder) gives `siteUrl`, `isOnline` and `wpVersion`;
  - `studio start --skip-browser` and `studio stop` start and stop a site.
  
  The engine starts a stopped site itself.
- **Quitting the Studio app stops its sites.** Ask before quitting it.
- **Run WP-CLI** through `studio wp …` in the site folder, or through `./demo site site/x.php` from the project, which runs a PHP file with WordPress loaded and prints its last JSON line.
- **The Studio MCP server** (`studio mcp`, added with `claude mcp add wordpress-studio -- studio mcp`) gives agents tools to create and manage sites. Use it when it's simpler than the CLI. It's optional.
- **Studio's own copies of WordPress** are in `~/.studio/server-files/wordpress-versions/<version>/`, with that version's bundled themes. The reset uses them when the project has no theme snapshot.
- **Which WordPress is newest:**
  - stable: `curl -s https://api.wordpress.org/core/version-check/1.7/`;
  - development: add `?channel=development`.
  
  A pre-release exists if `https://wordpress.org/wordpress-<version>.zip` answers 200 (e.g. `7.2-RC3`).

## Themes

- **From WordPress.org:** `studio wp theme install <slug> --activate`. Pin the version with `--version=<x>` for a re-runnable build.
- **From a zip:** `studio wp theme install /path/to/theme.zip --activate`.
- **From GitHub, pinned to a commit:** download `https://codeload.github.com/<org>/<repo>/zip/<commit>`, then rsync it into `wp-content/themes/<slug>/` without the repo's development files (`.github`, `bin`, `node_modules`, package files). Put it in `site/theme.sh`, re-runnable, with the commit at the top. "The latest Ipsum" was `WordPress/ipsum` trunk.
- **Default themes:** the bundled default is `twentytwentyfive` up to 7.1, and Ipsum (`ipsum`) from 7.2.
- **After installing:** run `./demo snapshot-theme`. It keeps a pristine copy in `site/_pristine/<theme>/` for resets, because an AI take may edit theme files.
- **Style variations:** `./demo palette <name>` (or `ctx.site.palette(name)` in a clip) applies one of the theme's style variations (`styles/colors/<name>.json` or `styles/<name>.json`) as the user's global styles; `none` goes back. It writes to the database directly, so it works with the Gutenberg plugin active. Vary the variation across a set; prefer bright, crisp ones.

## Content

- **The theme's own demo content comes first** (after anything the person provides).
  - Ipsum's is a WXR file in its repo: `.github/ipsum-demo-content.xml`, with a Playground blueprint beside it (`.github/blueprint.json`). Its image attachments point at the theme's own images on GitHub, so the import fetches them.
  - Other themes may have a blueprint, starter content, or copy in their patterns.
- **Import a WXR once**, from `site/build.sh`, guarded by an option:
  ```bash
  studio wp plugin install wordpress-importer --activate
  studio wp import wp-content/demo-import/demo-content.xml --authors=create
  studio wp plugin deactivate wordpress-importer
  studio wp option update demo_wxr_imported 1
  ```
  Ipsum's blueprint also drafts WordPress's "Hello world!" post and sample page.
- **Make the persona the admin user** (first name, display name), and reassign the demo content's author to them. The demo content's own persona name may be a placeholder joke (Ipsum's is "Lorem"), so choose a real name.
- **Extra people** (an editor who leaves notes, say): `demo_user( $login, $fields, $avatar )`, which gives a new user a random password. Minor characters get initials: leave `$avatar` out.
- **Site identity:** a name of its own, a logo and avatars on every site (STANDARD, Part 2, The demo site 5).
  - Set them in `build.php`: `demo_identity( $name, $tagline, $logo_id )` and `demo_user( 'admin', $fields, $avatar_id )`, with both images imported through `demo_image()`. The identity call warns if the name is the persona's.
  - `./demo identity` shows what's set, and every recording repeats the check as a warning.
  - **Ipsum's images:**
    - `ipsum-portrait-editorial.webp`: a profile in shadow, face away from the camera, a good persona avatar.
    - `ipsum-portrait-tall.webp`: the same person, so don't use it for a second person on the same site.
    - `ipsum-avatar-cora.webp`, `ipsum-avatar-iris.webp`: faces to the camera. Avoid them as avatars.
    - The object photos (`ipsum-sculpture`, `ipsum-studio-closeup`, `ipsum-capital`) make good logos.
    - Ipsum's header shows the site title and tagline, but has no Site Logo block. The logo is still set for anything that uses it (a Site Logo block, the site's patterns, other themes). Add the block to the header only when a clip needs the logo on screen.
  - A second recognisable-but-unidentifiable person needs an image from elsewhere. Search the WordPress Photo Directory (CC0) for "camera", "back", "silhouette", and ask before downloading.
- **`build.php` helpers** from the template:
  - `demo_image( $key, 'theme:assets/images/x.webp', $alt )` imports an image once;
  - `demo_identity( $name, $tagline, $logo_id )` sets the site's name, tagline and logo;
  - `demo_user( $login, $fields, $avatar_id )` creates or updates a person and their avatar;
  - `demo_post( $slug, $fields )` creates or updates a post;
  - `demo_save_original( $id )` saves the content a reset puts back;
  - `demo_clean_editor( $theme )` sets the editor preferences;
  - the final `demo_baseline` line records the baseline.
- **Clip-specific state** lives in its own `site/NN-something.php`, which every take's `reset()` runs. It must be safe to re-run, and it marks what it makes with `_demo_keep` meta so `./demo reset-site` keeps it.

## The mu-plugins

`site/mu-plugins/demo-clean.php`, which `site/build.sh` installs, removes:
- the admin bar on the front end;
- admin notices;
- update checks;
- the translate offer.

Add clip-specific switches to it only behind an option a clip's setup sets and its cleanup clears.

`site/mu-plugins/demo-avatars.php`, installed beside it, gives demo people avatars, since they have no Gravatar. A user's `demo_avatar` meta holds an attachment ID or an image URL; without one, it draws initials as an SVG file. Set it with `demo_user()` in `build.php`, or `studio wp user meta update <user> demo_avatar <id>`.

## Editor defaults

These are set through the user's `wp_persisted_preferences` meta (the template's `demo_clean_editor()` does it):

| Default | Preference |
| --- | --- |
| Block toolbar next to the block | `core.fixedToolbar = false`. Use `true` (the top toolbar) only where the floating one would cover the text being shown, and say so in the script. |
| Show template on | `core.renderingModes.<theme> = { page: 'template-locked', post: 'template-locked' }` |
| No welcome guides or pattern modal | `core.welcomeGuide`, `core.enableChoosePatternModal`, the `welcomeGuide*` keys under `core/edit-post` and `core/edit-site` |
| Full screen | `core/edit-post.fullscreenMode = true`. In WordPress 7.2 the admin bar still shows above the editor even in full screen; that's the product, not a setup problem. |
| Settings sidebar open | `core.isComplementaryAreaVisible = true` |

- **Framing:** frame the canvas with `take.frame(canvas.locator('h1, .wp-block-post-title').first(), { top: 40 })` after `take.imagesReady(canvasFrame)`. Fonts and images arrive late and move the page. Without this the framing (and so the whole cursor path) can differ between takes.
- **The canvas is an iframe:** `page.frameLocator('iframe[name="editor-canvas"]')`. `take.click()` and `take.setValue()` handle coordinates inside it.
- **Deselecting:** the root breadcrumb ("Post" or "Page", bottom left) deselects all blocks. `cleanEnd: { breadcrumb: true }` clicks it once at the end.

## Feature notes (examples of the judgement the rules need)

- **Notes (7.2):**
  - Show notes in the canvas, never the All notes panel (the archive).
  - A note on a few words demos better than a note on a whole block.
  - Inline notes are `<mark class="wp-note" data-id="ID">` in the content, with the note IDs in the block's `metadata.noteId`. Each note is a comment of type `note`, made through the REST API as the other user and set to `hold` (open; approved means resolved).
  - Reactions are new in 7.2: open a note, then "Add reaction".
  - **Highlight colours** come from the note author's user ID: ID % 7 picks purple, red, orange, magenta, olive, teal or cyan (0 to 6). There's no blue; cyan (ID 6, 13…) is closest. `demo_user_id( $login, 6 )` in `build.php` moves a person to that ID. Pick a colour that suits the theme's palette.
  - "Add reaction" is hidden until the pointer is over the note card, so the recorder's `hover` check flags it. Opening a note re-lays out its card, and the button can stay hidden until the pointer moves.
  - After a reaction the picker closes under the pointer: `take.park()` the real mouse on the note, or the post content shows a hover outline.
- **Icons in 7.2:** the admin icons are new throughout, so a "before" still from a 7.1 site shows the change best.
- **Gutenberg trunk features:** install the trunk build as a plugin and keep it active only for its own clip (its setup activates it, its cleanup deactivates it).

## WordPress Studio app and Studio Code (AI demos)

- **Remote debugging:** start Studio with it, so the recorder can drive it. This quits Studio and stops its sites, so ask first:
  ```bash
  open -a Studio --args --remote-debugging-port=9333
  ```
  Then start the site again (`studio start --skip-browser`). The port is `studioApp.debugPort` in `demo.config.json`.
- **Clip settings:** set `studio: true` and `type: 'ai'`, and keep region capture (the default). Window capture of Studio's frameless window shows a capture icon in place of its traffic lights.
- **The preview:** it's a `<webview>`. Use `ctx.studio.Preview.open(host)` to read and scroll it, and `ctx.studio.previewOffset(ui)` to click into it through the app's page.
- **Steering the AI:** Studio Code follows the site's `AGENTS.md`. Put the project's conventions in `site/AGENTS-conventions.md`, which `build.sh` appends, for example "edit the template, not the theme CSS". That's the honest way to steer it.
- **The AI provider:** it's set up in Studio under Settings → Providers. The person does this.
- **Results are real:** they're never faked. Compress the waiting with `take.compressFrom()` / `take.compressTo(6)`.
- **Reset:** reset with `ctx.site.resetToBaseline()` before every take. It:
  - restores the theme files;
  - puts back anything saved with `demo_save_original`;
  - clears Additional CSS;
  - deletes what the AI made above the baseline.
