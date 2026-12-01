<?php
/**
 * Example: the Icon block clip (clips/example-icon-block.mjs). From the State of the Word 2026 set, on Lorena's site: puts the page "Elsewhere" back to its starting state.
 * Two of its three lines have icons; the take adds the missing one. Safe to re-run before every
 * take. Prints {"page": ID}.
 */
// Editor for this clip: the block toolbar next to the block (no top toolbar), templates shown.
$lorena = get_user_by( 'login', 'admin' );
$key    = $GLOBALS['wpdb']->prefix . 'persisted_preferences';
$prefs  = get_user_meta( $lorena->ID, $key, true ) ?: array();
$prefs['core']['fixedToolbar']             = false;
$prefs['core']['renderingModes']['ipsum'] = array( 'page' => 'template-locked', 'post' => 'template-locked' );
$prefs['_modified'] = gmdate( 'c' );
update_user_meta( $lorena->ID, $key, $prefs );

$row = function ( $icon, $text ) {
	$icon_block = $icon ? "<!-- wp:icon {\"icon\":\"$icon\"} /-->\n" : '';
	return "<!-- wp:group {\"layout\":{\"type\":\"flex\",\"flexWrap\":\"nowrap\",\"verticalAlignment\":\"center\"}} -->\n<div class=\"wp-block-group\">{$icon_block}<!-- wp:paragraph -->\n<p>$text</p>\n<!-- /wp:paragraph --></div>\n<!-- /wp:group -->";
};
$content = implode( "\n\n", array(
	"<!-- wp:heading {\"level\":1} -->\n<h1 class=\"wp-block-heading\">Elsewhere</h1>\n<!-- /wp:heading -->",
	"<!-- wp:paragraph -->\n<p>Where else to find me, besides here.</p>\n<!-- /wp:paragraph -->",
	// Version 2: the Porto line starts with WordPress's default icon (info), ready to be replaced.
	$row( 'core/info', 'Porto, Portugal' ),
	$row( 'core/envelope', 'Write to me' ),
	$row( 'core/rss', 'Follow the blog' ),
) );
$page = get_page_by_path( 'elsewhere' );
$id   = wp_insert_post( wp_slash( array(
	'ID'           => $page ? $page->ID : 0,
	'post_type'    => 'page',
	'post_title'   => 'Elsewhere',
	'post_name'    => 'elsewhere',
	'post_status'  => 'publish',
	'post_author'  => get_user_by( 'login', 'admin' )->ID,
	'post_content' => $content,
) ) );
// Ipsum's "Page (no title)" template: no featured image block, so no empty placeholder. The title
// is a heading in the content instead.
delete_post_thumbnail( $id );
update_post_meta( $id, '_wp_page_template', 'page-no-title' );
foreach ( wp_get_post_revisions( $id ) as $r ) {
	wp_delete_post_revision( $r );
}
update_post_meta( $id, '_demo_keep', 1 );
echo wp_json_encode( array( 'page' => $id ) );
