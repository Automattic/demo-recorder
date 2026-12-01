#!/bin/zsh
# Installs and activates the demo's theme. Safe to re-run; pin a version or commit so a rebuild
# gets the same theme. Pick one way and delete the others. Then: ./demo snapshot-theme
set -euo pipefail
ROOT=${0:A:h:h}
SITE=$(node -e 'const c=require(process.argv[1]); console.log(c.site.path.replace(/^~/, process.env.HOME))' $ROOT/demo.config.json)
SLUG=twentytwentyfive   # the theme's folder name; also site.theme in demo.config.json

# 1. Bundled with WordPress (the default theme of the pinned version): nothing to install.

# 2. From WordPress.org, pinned:
# (cd $SITE && studio wp theme install $SLUG --version=1.2 --force)

# 3. From GitHub, pinned to a commit (e.g. "the latest Ipsum": REPO=WordPress/ipsum, SLUG=ipsum):
# REPO=WordPress/ipsum
# COMMIT=<full sha>
# TMP=$(mktemp -d); trap 'rm -rf $TMP' EXIT
# curl -sfL -o $TMP/theme.zip https://codeload.github.com/$REPO/zip/$COMMIT
# unzip -q $TMP/theme.zip -d $TMP
# rsync -a --delete --exclude .github --exclude .husky --exclude bin --exclude node_modules \
# 	--exclude 'package*.json' --exclude 'composer.*' --exclude '.*rc*' --exclude .wp-env.json --exclude .gitignore \
# 	$TMP/${REPO#*/}-$COMMIT/ $SITE/wp-content/themes/$SLUG/

# 4. From a zip the person provides:
# (cd $SITE && studio wp theme install /path/to/theme.zip --force)

cd $ROOT
./demo site site/activate-theme.php $SLUG
./demo snapshot-theme
