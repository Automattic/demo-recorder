<?php
/**
 * Example: the list-indent clip (clips/example-list-indent.mjs). From the State of the Word 2026 set, on Lorena's site: puts the draft "Caldo verde, the long
 * version" back to its starting state, with a flat ingredients list for Lorena to tidy into groups.
 * Safe to re-run before every take. Prints {"post": ID}. Run by the clip's reset():
 * ctx.evalFile('site/examples/recipe-list.php', 'top-toolbar').
 */
$lorena = get_user_by( 'login', 'admin' );

// Editor: templates shown; the block toolbar next to the block, or at the top with `top-toolbar`
// (the argument top-toolbar), which this clip uses.
$key   = $GLOBALS['wpdb']->prefix . 'persisted_preferences';
$prefs = get_user_meta( $lorena->ID, $key, true ) ?: array();
$prefs['core']['fixedToolbar']             = ( $args[0] ?? '' ) === 'top-toolbar';
$prefs['core']['renderingModes']['ipsum'] = array( 'page' => 'template-locked', 'post' => 'template-locked' );
$prefs['_modified'] = gmdate( 'c' );
update_user_meta( $lorena->ID, $key, $prefs );

$items = array( 'For the soup', '4 floury potatoes', '1 onion', '2 cloves of garlic', 'To finish', 'A bunch of kale, cut thin as hair', 'A few slices of chouriço', 'Good olive oil' );
$list  = "<!-- wp:list -->\n<ul class=\"wp-block-list\">" . implode( '', array_map( function ( $i ) {
	return "<!-- wp:list-item -->\n<li>$i</li>\n<!-- /wp:list-item -->";
}, $items ) ) . "</ul>\n<!-- /wp:list -->";
$content = implode( "\n\n", array(
	"<!-- wp:paragraph -->\n<p>For when it isn't Saturday, and there's time to do it properly.</p>\n<!-- /wp:paragraph -->",
	$list,
	"<!-- wp:paragraph -->\n<p>Simmer the potatoes, onion and garlic until soft, then blend. The kale goes in last: two minutes, no more.</p>\n<!-- /wp:paragraph -->",
) );

$post = get_page_by_path( 'caldo-verde-the-long-version', OBJECT, 'post' );
$id   = wp_insert_post( wp_slash( array(
	'ID'            => $post ? $post->ID : 0,
	'post_title'    => 'Caldo verde, the long version',
	'post_name'     => 'caldo-verde-the-long-version',
	'post_status'   => 'draft',
	'post_author'   => $lorena->ID,
	'post_content'  => $content,
	'post_category' => array( get_term_by( 'name', 'Notes', 'category' )->term_id ),
) ) );
$img = get_posts( array( 'post_type' => 'attachment', 'meta_key' => '_demo_source', 'meta_value' => 'cover-pictures', 'numberposts' => 1, 'fields' => 'ids' ) );
if ( $img ) {
	set_post_thumbnail( $id, $img[0] );
}
foreach ( wp_get_post_revisions( $id ) as $r ) {
	wp_delete_post_revision( $r );
}
// Part of the site now: ./demo reset-site keeps it.
update_post_meta( $id, '_demo_keep', 1 );
echo wp_json_encode( array( 'post' => $id ) );
