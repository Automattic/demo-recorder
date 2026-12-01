<?php
/**
 * Builds the demo site's content. Run through site/build.sh (WP-CLI eval-file, WordPress loaded).
 *
 * Safe to re-run: everything is found by a stable key and updated, never duplicated. It never
 * deletes content; things that shouldn't show go to draft. That's what lets a change like
 * "replace the site logo" be one line here and a re-run, not a rebuild by hand.
 *
 * Fill in the sections below for this demo. The State of the Word 2026 build that this pattern
 * comes from turned the Ipsum theme's demo content into a persona's blog: site options, the
 * persona as the admin user, the theme's images imported once each, posts kept or drafted, a home
 * template built from the theme's own patterns with the persona's name swapped in.
 */

require_once ABSPATH . 'wp-admin/includes/image.php';
require_once ABSPATH . 'wp-admin/includes/file.php';
require_once ABSPATH . 'wp-admin/includes/media.php';

function demo_log( $m ) {
	WP_CLI::log( $m );
}

/**
 * Imports an image once and returns its attachment ID. `$key` is a stable name (it's stored as
 * `_demo_source` meta); `$file` is a path in the theme (`theme:assets/images/x.webp`) or in
 * site/images/ (`images/x.jpg`). Record every image's source in SOURCES.md.
 */
function demo_image( $key, $file, $alt = '', $title = '' ) {
	$existing = get_posts( array( 'post_type' => 'attachment', 'meta_key' => '_demo_source', 'meta_value' => $key, 'numberposts' => 1, 'fields' => 'ids' ) );
	if ( $existing ) {
		return $existing[0];
	}
	$src = 0 === strpos( $file, 'theme:' ) ? get_theme_file_path( substr( $file, 6 ) ) : WP_CONTENT_DIR . '/demo-import/' . $file;
	if ( ! file_exists( $src ) ) {
		demo_log( "image $key: no file at $src" );
		return 0;
	}
	$tmp = wp_tempnam( basename( $src ) );
	copy( $src, $tmp );
	$id = media_handle_sideload( array( 'name' => basename( $src ), 'tmp_name' => $tmp ), 0, $title ?: ucfirst( str_replace( '-', ' ', $key ) ) );
	if ( is_wp_error( $id ) ) {
		demo_log( "image $key failed: " . $id->get_error_message() );
		return 0;
	}
	update_post_meta( $id, '_wp_attachment_image_alt', $alt );
	update_post_meta( $id, '_demo_source', $key );
	return $id;
}

/**
 * Creates or updates a post or page by its slug, and returns its ID.
 */
function demo_post( $slug, $fields ) {
	$type     = $fields['post_type'] ?? 'post';
	$existing = get_page_by_path( $slug, OBJECT, $type );
	$id       = wp_insert_post( wp_slash( array_merge( array( 'post_status' => 'publish', 'post_author' => get_user_by( 'login', 'admin' )->ID ), $fields, array( 'ID' => $existing ? $existing->ID : 0, 'post_name' => $slug ) ) ) );
	foreach ( wp_get_post_revisions( $id ) as $r ) {
		wp_delete_post_revision( $r );
	}
	return $id;
}

/**
 * Saves a post's current content as its original: ./demo reset-site (and an AI clip's reset)
 * puts it back after a take changes it. Use for anything a take edits: a template, a page.
 */
function demo_save_original( $post_id ) {
	update_post_meta( $post_id, '_demo_original_content', wp_slash( get_post_field( 'post_content', $post_id ) ) );
}

/**
 * The site's identity: its name, tagline and logo (an attachment ID from demo_image()). Every demo
 * site gets all three (STANDARD, Part 2, The demo site 5). The name is a place, not the persona's
 * own name: the editor shows both, side by side. A photo is fine as a logo.
 */
function demo_identity( $name, $tagline, $logo_id ) {
	update_option( 'blogname', $name );
	update_option( 'blogdescription', $tagline );
	if ( $logo_id ) {
		update_option( 'site_logo', (int) $logo_id ); // The Site Logo block.
		set_theme_mod( 'custom_logo', (int) $logo_id ); // Classic themes.
	}
	$admin = get_user_by( 'login', 'admin' );
	foreach ( array( $admin->user_login, $admin->display_name, $admin->first_name, trim( $admin->first_name . ' ' . $admin->last_name ) ) as $n ) {
		if ( $n && 0 === strcasecmp( trim( $n ), trim( $name ) ) ) {
			demo_log( "Warning: the site name \"$name\" is the persona's own name. Give the site a name of its own." );
		}
	}
}

/**
 * Creates or updates a person and returns their ID. `$avatar` is an attachment ID from demo_image()
 * (the persona and anyone whose face shows), or 0 for an initials avatar (minor characters). The
 * demo-avatars mu-plugin shows it. Without a `user_pass`, a new user gets a random one: no one types it.
 */
function demo_user( $login, $fields, $avatar = 0 ) {
	$existing = get_user_by( 'login', $login );
	$fields   = array_merge( $fields, array( 'user_login' => $login ) );
	if ( $existing ) {
		$id = wp_update_user( array_merge( $fields, array( 'ID' => $existing->ID ) ) );
	} else {
		$id = wp_insert_user( array_merge( array( 'user_pass' => wp_generate_password( 32 ), 'user_email' => "$login@example.com" ), $fields ) );
	}
	if ( is_wp_error( $id ) ) {
		demo_log( "user $login failed: " . $id->get_error_message() );
		return 0;
	}
	if ( $avatar ) {
		update_user_meta( $id, 'demo_avatar', $avatar );
	} else {
		delete_user_meta( $id, 'demo_avatar' );
	}
	return $id;
}

/**
 * Moves a person to a given user ID. WordPress colours a note's highlight in the editor by its
 * author's ID: ID % 7 picks purple, red, orange, magenta, olive, teal or cyan (0 to 6). To choose a
 * note author's colour, give them an ID with that remainder: 6 for cyan, the closest to blue.
 * Safe to re-run; it moves their posts, comments (notes) and meta along with them.
 */
function demo_user_id( $login, $new_id ) {
	global $wpdb;
	$user = get_user_by( 'login', $login );
	if ( ! $user || (int) $user->ID === (int) $new_id ) {
		return $user ? (int) $user->ID : 0;
	}
	if ( get_user_by( 'id', $new_id ) ) {
		demo_log( "user $login: ID $new_id is taken, keeping {$user->ID}" );
		return (int) $user->ID;
	}
	$old = (int) $user->ID;
	$wpdb->update( $wpdb->users, array( 'ID' => $new_id ), array( 'ID' => $old ) );
	$wpdb->update( $wpdb->usermeta, array( 'user_id' => $new_id ), array( 'user_id' => $old ) );
	$wpdb->update( $wpdb->posts, array( 'post_author' => $new_id ), array( 'post_author' => $old ) );
	$wpdb->update( $wpdb->comments, array( 'user_id' => $new_id ), array( 'user_id' => $old ) );
	clean_user_cache( $old );
	clean_user_cache( $new_id );
	return (int) $new_id;
}

/**
 * A clean editor for every user (STANDARD, Part 2, Editor defaults): no welcome guides or pattern
 * modal, full screen, "Show template" on, the block toolbar next to the block.
 */
function demo_clean_editor( $theme_slug ) {
	foreach ( get_users( array( 'fields' => 'ID' ) ) as $uid ) {
		$key   = $GLOBALS['wpdb']->prefix . 'persisted_preferences';
		$prefs = get_user_meta( $uid, $key, true ) ?: array();
		$prefs['core']['fixedToolbar']             = false;
		$prefs['core']['welcomeGuide']             = false;
		$prefs['core']['enableChoosePatternModal'] = false;
		$prefs['core']['renderingModes'][ $theme_slug ] = array( 'page' => 'template-locked', 'post' => 'template-locked' );
		$prefs['core/edit-post'] = array_merge( $prefs['core/edit-post'] ?? array(), array( 'welcomeGuide' => false, 'welcomeGuideTemplate' => false, 'fullscreenMode' => true ) );
		$prefs['core/edit-site'] = array_merge( $prefs['core/edit-site'] ?? array(), array( 'welcomeGuide' => false, 'welcomeGuideStyles' => false, 'welcomeGuidePage' => false, 'welcomeGuideTemplate' => false ) );
		$prefs['_modified']      = gmdate( 'c' );
		update_user_meta( $uid, $key, $prefs );
	}
}

/* -------------------------------------------------------------- images */
// Every image once, with its source in SOURCES.md. Prefer the theme's own images.
// The logo can be any photo; it doesn't have to look like a logo.
$img['logo'] = 0; // TODO: demo_image( 'logo', 'theme:assets/images/x.webp', 'Describe the picture.' );
// The persona's avatar: a person, but not one anyone could recognise. Turned away from the camera,
// or with the face hidden (a camera held up to it, say). Ipsum's ipsum-portrait-editorial.webp is
// a profile in shadow. Vary who's pictured across demos.
$img['persona'] = 0; // TODO: demo_image( 'avatar-persona', 'theme:assets/images/x.webp', '' );

/* -------------------------------------------------------------- people */
// The persona is the admin user: their name shows in the editor, on posts and in notes.
demo_user( 'admin', array( 'first_name' => 'Name', 'last_name' => '', 'display_name' => 'Name', 'nickname' => 'Name' ), $img['persona'] ); // TODO
// Minor characters (a colleague who leaves one note, say) get initials: no avatar.
// demo_user( 'sam', array( 'first_name' => 'Sam', 'last_name' => 'Ito', 'display_name' => 'Sam', 'role' => 'editor' ) );
// demo_user_id( 'sam', 6 ); // Their notes highlight in cyan rather than the colour their ID gives.
demo_clean_editor( get_stylesheet() );

/* ---------------------------------------------------------------- site */
// TODO: a name for the site that isn't the persona's own name.
demo_identity( 'Site name', 'Tagline', $img['logo'] );
update_option( 'permalink_structure', '/%postname%/' );
flush_rewrite_rules();

/* --------------------------------------------------------------- posts */
// $id = demo_post( 'a-first-post', array( 'post_title' => '…', 'post_content' => '…' ) );
// set_post_thumbnail( $id, demo_image( 'hero', 'theme:assets/images/hero.webp', 'Describe the picture.' ) );

/* ------------------------------------------------------------- baseline */
// Anything created after this point counts as made by a take, and ./demo reset-site removes it.
global $wpdb;
update_option( 'demo_baseline', (int) $wpdb->get_var( "SELECT MAX(ID) FROM $wpdb->posts" ) );
demo_log( 'Built. Baseline: post ' . get_option( 'demo_baseline' ) );
