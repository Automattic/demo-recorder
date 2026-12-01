<?php
/**
 * Reports what the recorder checks about a demo site's identity (STANDARD, Part 2, The demo site 5):
 * the site name, tagline and logo, the persona, and each person's avatar.
 * Usage: wp eval-file identity.php [persona-login]. Run through the engine: site.identity().
 */
$persona = get_user_by( 'login', $args[0] ?? 'admin' );
$logo    = (int) get_option( 'site_logo' ) ?: (int) get_theme_mod( 'custom_logo' );
$people  = array();
foreach ( get_users( array( 'orderby' => 'ID' ) ) as $u ) {
	$a = get_user_meta( $u->ID, 'demo_avatar', true );
	$people[] = array(
		'login'   => $u->user_login,
		'name'    => $u->display_name,
		'first'   => $u->first_name,
		'last'    => $u->last_name,
		'persona' => $persona && $u->ID === $persona->ID,
		// image: a photo from the media library or a URL; initials: drawn by demo-avatars.php.
		'avatar'  => is_numeric( $a ) && $a ? ( wp_attachment_is_image( (int) $a ) ? 'image' : 'missing' ) : ( $a ? 'image' : 'initials' ),
	);
}
echo wp_json_encode( array(
	'name'         => get_option( 'blogname' ),
	'tagline'      => get_option( 'blogdescription' ),
	'logo'         => $logo && wp_attachment_is_image( $logo ) ? $logo : 0,
	'avatarPlugin' => file_exists( WPMU_PLUGIN_DIR . '/demo-avatars.php' ),
	'people'       => $people,
) ) . "\n";
