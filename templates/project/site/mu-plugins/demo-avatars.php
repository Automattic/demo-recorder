<?php
/**
 * Plugin Name: Demo avatars
 * Description: Local avatars for demo users, who have no Gravatar. A user's `demo_avatar` meta holds an
 * attachment ID or an image URL. Users without one get an initials avatar, drawn as SVG.
 *
 * Install as a must-use plugin (wp-content/mu-plugins/demo-avatars.php). Set an avatar with:
 *   studio wp user meta update <user> demo_avatar <attachment-id-or-url>
 */

add_filter( 'pre_get_avatar_data', function ( $args, $id_or_email ) {
	// get_avatar() is called with many kinds of argument: find the user behind it.
	$user = false;
	if ( is_numeric( $id_or_email ) ) {
		$user = get_user_by( 'id', (int) $id_or_email );
	} elseif ( $id_or_email instanceof WP_User ) {
		$user = $id_or_email;
	} elseif ( $id_or_email instanceof WP_Post ) {
		$user = get_user_by( 'id', (int) $id_or_email->post_author );
	} elseif ( $id_or_email instanceof WP_Comment ) {
		$user = $id_or_email->user_id ? get_user_by( 'id', (int) $id_or_email->user_id ) : false;
	} elseif ( is_string( $id_or_email ) ) {
		$user = get_user_by( 'email', $id_or_email );
	}
	if ( ! $user ) {
		return $args; // Not a site user (a guest commenter, say): leave it to WordPress.
	}

	$avatar = get_user_meta( $user->ID, 'demo_avatar', true );
	if ( is_numeric( $avatar ) ) {
		$src = wp_get_attachment_image_src( (int) $avatar, 'thumbnail' );
		$url = $src ? $src[0] : '';
	} else {
		$url = (string) $avatar;
	}

	if ( ! $url ) {
		// Initials on a calm colour, picked by user ID so each person keeps theirs.
		$colors   = array( '#1f3a4d', '#7a4b2a', '#3d5a40', '#5b3a5e' );
		$bg       = $colors[ $user->ID % count( $colors ) ];
		$initials = strtoupper( mb_substr( $user->first_name ?: $user->display_name, 0, 1 ) . mb_substr( $user->last_name, 0, 1 ) );
		$svg      = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="' . $bg . '"/><text x="48" y="61" font-family="Helvetica, Arial, sans-serif" font-size="38" font-weight="600" fill="#fff" text-anchor="middle">' . esc_html( $initials ) . '</text></svg>';
		// A real file, not a data URI: avatars go into srcset, which can't hold the comma in a data URI.
		$uploads = wp_upload_dir();
		$file    = $uploads['basedir'] . '/demo-avatars/' . $user->ID . '.svg';
		if ( ! file_exists( $file ) || md5_file( $file ) !== md5( $svg ) ) {
			wp_mkdir_p( dirname( $file ) );
			file_put_contents( $file, $svg );
		}
		$url = $uploads['baseurl'] . '/demo-avatars/' . $user->ID . '.svg';
	}

	$args['url']          = $url;
	$args['found_avatar'] = true;
	return $args;
}, 10, 2 );
