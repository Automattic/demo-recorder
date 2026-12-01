#!/bin/zsh
# Builds the demo site: safe to re-run at any time. Usage: site/build.sh
#
# 1. Installs the mu-plugins in site/mu-plugins/: clean recording, and demo avatars.
# 2. Copies site/images/ into the site for build.php to import (each image once).
# 3. Adds the project's conventions to the site's AGENTS.md, which Studio Code follows.
# 4. Imports the theme's own demo content (a WXR file), once, if WXR_URL is set.
# 5. Runs build.php with WordPress loaded (WP-CLI eval-file), which sets up content and records
#    the baseline that ./demo reset-site goes back to.
set -euo pipefail
# The theme's demo content, if it has a WXR (STANDARD, Part 2, content source 2). Pin it to the
# same version or commit as the theme. Ipsum's: https://raw.githubusercontent.com/WordPress/ipsum/<commit>/.github/ipsum-demo-content.xml
WXR_URL=
HERE=${0:A:h}
ROOT=${HERE:h}
SITE=$(node -e 'const c=require(process.argv[1]); console.log(c.site.path.replace(/^~/, process.env.HOME))' $ROOT/demo.config.json)
[[ -d $SITE/wp-content ]] || { echo "No WordPress site at $SITE (site.path in demo.config.json)"; exit 1; }

mkdir -p $SITE/wp-content/mu-plugins
cp $HERE/mu-plugins/*.php $SITE/wp-content/mu-plugins/

rm -rf $SITE/wp-content/demo-import
mkdir -p $SITE/wp-content/demo-import
[[ -d $HERE/images ]] && cp -R $HERE/images $SITE/wp-content/demo-import/

# Studio Code reads the site's AGENTS.md: replace our section (always the last one) with the current one.
if [[ -f $HERE/AGENTS-conventions.md ]]; then
	if [[ -f $SITE/AGENTS.md ]]; then
		sed -i '' '/^## Site conventions/,$d' $SITE/AGENTS.md
		printf '\n' >> $SITE/AGENTS.md
	fi
	cat $HERE/AGENTS-conventions.md >> $SITE/AGENTS.md
fi

if [[ -n $WXR_URL && "$(cd $SITE && studio wp option get demo_wxr_imported 2>/dev/null || true)" != "1" ]]; then
	curl -sfL -o $SITE/wp-content/demo-import/demo-content.xml $WXR_URL
	(
		cd $SITE
		studio wp plugin install wordpress-importer --activate
		studio wp import wp-content/demo-import/demo-content.xml --authors=create
		studio wp plugin deactivate wordpress-importer
		studio wp option update demo_wxr_imported 1
	)
fi

cd $ROOT
./demo site site/build.php
rm -rf $SITE/wp-content/demo-import
