<?php
/**
 * Plugin Name: Demo recording helpers
 * Description: Keeps a demo site clean for recordings: no admin bar, no notices, no update checks, no translate offer. Local avatars are in demo-avatars.php. Installed by site/build.sh; part of the demo-recorder project template.
 */

// No admin bar on the frontend.
add_filter( 'show_admin_bar', '__return_false' );

// No admin notices (update nags, Studio notices, etc.).
add_action( 'admin_init', function () {
	remove_all_actions( 'admin_notices' );
	remove_all_actions( 'all_admin_notices' );
	remove_all_actions( 'network_admin_notices' );
}, PHP_INT_MAX );

// No update checks while recording.
add_filter( 'pre_site_transient_update_core', '__return_null' );
add_filter( 'pre_site_transient_update_plugins', '__return_null' );
add_filter( 'pre_site_transient_update_themes', '__return_null' );

// No translate offer on recordings: on a Mac whose language isn't English, Chromium offers to
// translate every page, and screen capture records the offer over the page. (The recorder turns
// translation off too; this covers other browsers and the Studio app's preview.)
add_action( 'admin_head', function () {
	echo '<meta name="google" content="notranslate">' . "\n";
} );
add_action( 'wp_head', function () {
	echo '<meta name="google" content="notranslate">' . "\n";
} );
