<?php
// Activates a theme by its folder name: ./demo site site/activate-theme.php <slug>
switch_theme( $args[0] );
echo wp_json_encode( array( 'theme' => get_stylesheet(), 'version' => wp_get_theme()->get( 'Version' ) ) );
