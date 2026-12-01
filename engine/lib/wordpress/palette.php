<?php
/**
 * Applies one of the active theme's style variations as the user's global styles, or clears them.
 * Usage: wp eval-file palette.php <variation> [user]
 *   <variation>: a file name without .json from the theme's styles/colors/ or styles/ folder
 *   (Ipsum: 01-blue-hour, 02-sunrise...), or "none" for the theme's default.
 * Anything else in the user's global styles (a font changed in a take, say) is cleared too.
 * Run through the engine: site.palette(name).
 */
$name = $args[0] ?? 'none';
// As an administrator, like saving in the Site Editor: with the Gutenberg plugin active, global
// styles saved without a user are filtered down to nothing but their title.
$user = get_user_by( 'login', $args[1] ?? 'admin' );
if ( $user ) {
	wp_set_current_user( $user->ID );
}
$post = WP_Theme_JSON_Resolver::get_user_data_from_wp_global_styles( wp_get_theme(), true );
$id   = $post['ID'];
$data = array( 'version' => 3, 'isGlobalStylesUserThemeJSON' => true, 'styles' => new stdClass() );
if ( 'none' !== $name ) {
	$file = get_theme_file_path( "styles/colors/$name.json" );
	if ( ! file_exists( $file ) ) {
		$file = get_theme_file_path( "styles/$name.json" );
	}
	if ( ! file_exists( $file ) ) {
		WP_CLI::error( "No style variation $name in styles/colors/ or styles/" );
	}
	$v    = json_decode( file_get_contents( $file ), true );
	$data = array(
		'version'                     => 3,
		'isGlobalStylesUserThemeJSON' => true,
		'title'                       => $v['title'],
		'settings'                    => $v['settings'] ?? new stdClass(),
		'styles'                      => $v['styles'] ?? new stdClass(),
	);
}
// Written directly: with the Gutenberg trunk plugin active, wp_update_post() filters a global
// styles post down to its title (even as an administrator). This is the demo site's own data.
global $wpdb;
$wpdb->update( $wpdb->posts, array( 'post_content' => wp_json_encode( $data ) ), array( 'ID' => $id ) );
clean_post_cache( $id );
if ( class_exists( 'WP_Theme_JSON_Resolver' ) ) {
	WP_Theme_JSON_Resolver::clean_cached_data();
}
wp_clean_theme_json_cache();
foreach ( wp_get_post_revisions( $id ) as $r ) {
	wp_delete_post_revision( $r );
}
echo wp_json_encode( array( 'palette' => $name ) );
