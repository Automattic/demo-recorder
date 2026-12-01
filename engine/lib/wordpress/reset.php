<?php
/**
 * Puts a demo site back to its baseline after a take, usually an AI take that edits freely.
 * Generalised from the State of the Word 2026 resets. Run through the engine:
 * site.resetToBaseline(opts) or site.markBaseline().
 *
 * Usage: wp eval-file reset.php '<json options>'
 *   markBaseline  true: only record the newest post ID as the baseline, then stop.
 *   restore       true (default): every post (any type, templates included) that has its
 *                 original saved in `_demo_original_content` meta gets that content back.
 *   css           true (default): clear Additional CSS (global styles' css and custom_css posts).
 *   delete        true (default): delete posts, pages, attachments and templates with an ID
 *                 above the baseline, except those with `_demo_keep` meta or a slug in `keep`.
 *   keep          [slugs] to keep even above the baseline.
 *   styles        true: also clear the user's global styles entirely (palette "none").
 *
 * build.php saves originals with demo_save_original( $post_id ) and finishes with
 * update_option( 'demo_baseline', <max ID> ), so this knows what the site looked like.
 */
global $wpdb;
$o = json_decode( $args[0] ?? '{}', true ) ?: array();
$o = array_merge( array( 'restore' => true, 'css' => true, 'delete' => true, 'keep' => array(), 'styles' => false ), $o );
$max = (int) $wpdb->get_var( "SELECT MAX(ID) FROM $wpdb->posts" );

if ( ! empty( $o['markBaseline'] ) ) {
	update_option( 'demo_baseline', $max );
	echo wp_json_encode( array( 'baseline' => $max ) );
	return;
}

$user = get_user_by( 'login', $o['user'] ?? 'admin' );
if ( $user ) {
	wp_set_current_user( $user->ID );
}
$done = array( 'restored' => 0, 'deleted' => 0, 'css' => 0 );

if ( $o['restore'] ) {
	$ids = $wpdb->get_col( "SELECT post_id FROM $wpdb->postmeta WHERE meta_key = '_demo_original_content'" );
	foreach ( $ids as $id ) {
		$original = get_post_meta( (int) $id, '_demo_original_content', true );
		$wpdb->update( $wpdb->posts, array( 'post_content' => $original ), array( 'ID' => (int) $id ) );
		clean_post_cache( (int) $id );
		foreach ( wp_get_post_revisions( (int) $id ) as $r ) {
			wp_delete_post_revision( $r );
		}
		$done['restored']++;
	}
}

if ( $o['css'] || $o['styles'] ) {
	foreach ( get_posts( array( 'post_type' => 'wp_global_styles', 'post_status' => 'any', 'numberposts' => -1 ) ) as $g ) {
		$c = json_decode( $g->post_content, true ) ?: array();
		if ( $o['styles'] ) {
			$c = array( 'version' => 3, 'isGlobalStylesUserThemeJSON' => true, 'styles' => new stdClass() );
		} else {
			unset( $c['styles']['css'] );
			if ( empty( $c['styles'] ) ) {
				$c['styles'] = new stdClass();
			}
		}
		// Written directly: with the Gutenberg plugin active, wp_update_post() can filter a global
		// styles post down to its title.
		$wpdb->update( $wpdb->posts, array( 'post_content' => wp_json_encode( $c ) ), array( 'ID' => $g->ID ) );
		clean_post_cache( $g->ID );
		$done['css']++;
	}
	foreach ( get_posts( array( 'post_type' => 'custom_css', 'post_status' => 'any', 'numberposts' => -1, 'fields' => 'ids' ) ) as $id ) {
		wp_delete_post( $id, true );
	}
	if ( class_exists( 'WP_Theme_JSON_Resolver' ) ) {
		WP_Theme_JSON_Resolver::clean_cached_data();
	}
	if ( function_exists( 'wp_clean_theme_json_cache' ) ) {
		wp_clean_theme_json_cache();
	}
}

if ( $o['delete'] ) {
	$base = (int) get_option( 'demo_baseline' );
	if ( ! $base ) {
		// First run, before any take: what's here now is the baseline.
		$base = $max;
		update_option( 'demo_baseline', $base );
	}
	$types = "'post','page','attachment','wp_template','wp_template_part','wp_block','wp_navigation'";
	$rows  = $wpdb->get_results( $wpdb->prepare( "SELECT ID, post_type, post_name FROM $wpdb->posts WHERE ID > %d AND post_type IN ($types)", $base ) );
	foreach ( $rows as $p ) {
		if ( in_array( $p->post_name, (array) $o['keep'], true ) || get_post_meta( (int) $p->ID, '_demo_keep', true ) ) {
			continue;
		}
		if ( 'attachment' === $p->post_type ) {
			wp_delete_attachment( (int) $p->ID, true );
		} else {
			wp_delete_post( (int) $p->ID, true );
		}
		$done['deleted']++;
	}
}

echo wp_json_encode( $done );
