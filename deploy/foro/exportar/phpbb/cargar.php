<?php
// Carga en un phpBB 3.3 recien instalado el paquete del foro de CV Chat (tools/foro/exportar.js; el formato esta en su
// README.md): una categoria "Círculo Vicioso" con los foros (con los permisos del foro de ejemplo de phpBB), las personas
// (sin contraseña: cada una la pone con "Olvidé mi contraseña" con su mail), los temas y los mensajes con sus autores,
// fechas, ediciones, cerrados y fijados, y las encuestas con sus votos. Los mensajes van en BBCode (el campo bbcode del
// paquete), pasados por el analizador de phpBB. Los "me gusta" no tienen lugar en phpBB sin una extension: quedan en el
// paquete. Corre adentro del phpBB, por consola:
//
//   php cargar.php /ruta/del/paquete
//
// Despues: reconstruir el indice de busqueda desde el panel de administracion (Mantenimiento > Indice de busqueda).
define('IN_PHPBB', true);
$phpbb_root_path = (getenv('PHPBB_ROOT') ?: '/var/www/html') . '/';
$phpEx = 'php';
include($phpbb_root_path . 'common.' . $phpEx);
include_once($phpbb_root_path . 'includes/functions_user.' . $phpEx);
include_once($phpbb_root_path . 'includes/functions_admin.' . $phpEx);
include_once($phpbb_root_path . 'includes/functions_content.' . $phpEx);

$paquete = rtrim($argv[1] ?? '', '/');
if (!$paquete || !is_file("$paquete/mensajes.jsonl")) { fwrite(STDERR, "Uso: php cargar.php /ruta/del/paquete\n"); exit(1); }
$user->session_begin();
$auth->acl($user->data);
$user->setup();

function leer($f) { global $paquete; $out = []; foreach (file("$paquete/$f", FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $l) $out[] = json_decode($l, true); return $out; }
function cuando($iso) { $t = $iso ? strtotime($iso) : false; return $t ?: time(); }
// phpBB guarda el texto en utf8 de 3 bytes: los caracteres de 4 (los emojis) van como referencias (&#128512;), como lo
// hace phpBB al publicar; en los nombres de usuario, afuera
function ncr($t) { return preg_replace_callback('/[\x{10000}-\x{10FFFF}]/u', function ($m) { return '&#' . mb_ord($m[0], 'UTF-8') . ';'; }, (string) $t); }
function sin4($t) { return trim(preg_replace('/[\x{10000}-\x{10FFFF}]/u', '', (string) $t)); }

$foros = leer('foros.jsonl');
$temas = leer('temas.jsonl');
$mensajes = leer('mensajes.jsonl');
$personas = leer('personas.jsonl');
$encuestas = leer('encuestas.jsonl');
echo 'paquete: ' . count($foros) . ' foros, ' . count($temas) . ' temas, ' . count($mensajes) . ' mensajes, ' . count($personas) . " personas\n";

// ── Las personas ──
$sql = 'SELECT group_id FROM ' . GROUPS_TABLE . " WHERE group_name = 'REGISTERED'";
$res = $db->sql_query($sql); $grupo = (int) $db->sql_fetchfield('group_id'); $db->sql_freeresult($res);
$usado = [];
$res = $db->sql_query('SELECT username_clean FROM ' . USERS_TABLE); while ($r = $db->sql_fetchrow($res)) $usado[$r['username_clean']] = true; $db->sql_freeresult($res);
$idDe = [];
$nombreDe = [];
foreach ($personas as $p) {
	$base = sin4($p['nombre'] ?: $p['usuario']) ?: sin4($p['usuario']) ?: 'Alguien';
	$nombre = $base; $k = 2;
	while (isset($usado[utf8_clean_string($nombre)])) $nombre = $base . ' (' . $k++ . ')';
	$usado[utf8_clean_string($nombre)] = true;
	$id = user_add([
		'username' => $nombre,
		'user_password' => $phpbb_container->get('passwords.manager')->hash(bin2hex(random_bytes(24))),
		'user_email' => (string) ($p['email'] ?? ''),
		'group_id' => $grupo,
		'user_type' => USER_NORMAL,
		'user_regdate' => cuando($p['alta'] ?? null),
		'user_lang' => $config['default_lang'],
	]);
	$idDe[$p['id']] = (int) $id;
	$nombreDe[$p['id']] = $nombre;
}
echo 'personas: ' . count($idDe) . "\n";

// ── La categoria y los foros, con los permisos del foro de ejemplo ──
$res = $db->sql_query('SELECT MAX(right_id) AS r FROM ' . FORUMS_TABLE); $izq = (int) $db->sql_fetchfield('r') + 1; $db->sql_freeresult($res);
$res = $db->sql_query('SELECT forum_id FROM ' . FORUMS_TABLE . ' WHERE forum_type = ' . FORUM_POST . ' ORDER BY forum_id'); $modelo = (int) $db->sql_fetchfield('forum_id'); $db->sql_freeresult($res);
$fila = function ($nombre, $desc, $tipo, $padre, $l, $r) {
	return ['forum_name' => $nombre, 'forum_desc' => $desc, 'forum_desc_uid' => '', 'forum_desc_bitfield' => '', 'forum_desc_options' => 7, 'forum_type' => $tipo,
		'parent_id' => $padre, 'left_id' => $l, 'right_id' => $r, 'forum_parents' => '', 'forum_rules' => '', 'forum_rules_link' => '', 'forum_rules_uid' => '',
		'forum_rules_bitfield' => '', 'forum_rules_options' => 7, 'forum_link' => '', 'forum_password' => '', 'forum_image' => '', 'forum_status' => ITEM_UNLOCKED,
		'forum_flags' => 48, 'display_on_index' => 1, 'enable_indexing' => 1, 'enable_icons' => 1, 'forum_last_post_subject' => '', 'forum_last_poster_name' => '',
		'forum_last_poster_colour' => ''];
};
$n = count($foros);
$db->sql_query('INSERT INTO ' . FORUMS_TABLE . ' ' . $db->sql_build_array('INSERT', $fila('Círculo Vicioso', 'El foro del club, desde CV Chat', FORUM_CAT, 0, $izq, $izq + 1 + 2 * $n)));
$categoria = (int) $db->sql_nextid();
$foroDe = [];
foreach ($foros as $i => $f) {
	$l = $izq + 1 + 2 * $i;
	$db->sql_query('INSERT INTO ' . FORUMS_TABLE . ' ' . $db->sql_build_array('INSERT', $fila(ncr($f['nombre']), ncr($f['descripcion']), FORUM_POST, $categoria, $l, $l + 1)));
	$foroDe[$f['id']] = (int) $db->sql_nextid();
}
foreach (array_merge([$categoria], array_values($foroDe)) as $fid) {
	$db->sql_query('INSERT INTO ' . ACL_GROUPS_TABLE . " (group_id, forum_id, auth_option_id, auth_role_id, auth_setting)
		SELECT group_id, $fid, auth_option_id, auth_role_id, auth_setting FROM " . ACL_GROUPS_TABLE . " WHERE forum_id = $modelo");
}
$auth->acl_clear_prefetch();
echo 'foros: ' . count($foroDe) . "\n";

// ── Los temas y sus mensajes ──
$porTema = [];
foreach ($mensajes as $m) $porTema[$m['tema']][] = $m;
$encuestaDe = [];
foreach ($encuestas as $e) $encuestaDe[$e['tema']] = $e;
$nTemas = 0; $nMensajes = 0; $nVotos = 0;
usort($temas, function ($a, $b) { return cuando($a['creado']) <=> cuando($b['creado']) ?: $a['id'] <=> $b['id']; });
foreach ($temas as $t) {
	$lista = $porTema[$t['id']] ?? [];
	if (!$lista) continue;
	usort($lista, function ($a, $b) { return cuando($a['creado']) <=> cuando($b['creado']) ?: $a['id'] <=> $b['id']; });
	$fid = $foroDe[$t['foro']];
	$autor = $idDe[$t['autor']] ?? ANONYMOUS;
	$titulo = truncate_string(ncr($t['titulo'] ?: 'Tema'), 120, 255, false);
	$db->sql_query('INSERT INTO ' . TOPICS_TABLE . ' ' . $db->sql_build_array('INSERT', [
		'forum_id' => $fid, 'icon_id' => 0, 'topic_title' => $titulo, 'topic_poster' => $autor, 'topic_time' => cuando($t['creado']),
		'topic_status' => $t['cerrado'] ? ITEM_LOCKED : ITEM_UNLOCKED, 'topic_type' => $t['fijado'] ? POST_STICKY : POST_NORMAL,
		'topic_first_poster_name' => $nombreDe[$t['autor']] ?? '', 'topic_first_poster_colour' => '', 'topic_last_poster_name' => '', 'topic_last_poster_colour' => '',
		'topic_last_post_subject' => '', 'topic_visibility' => ITEM_APPROVED, 'topic_delete_reason' => '', 'poll_title' => '',
	]));
	$tid = (int) $db->sql_nextid();
	$primero = 0; $ultimo = null;
	foreach ($lista as $i => $m) {
		$texto = ncr($m['bbcode']); $uid = $bitfield = ''; $flags = 0;
		generate_text_for_storage($texto, $uid, $bitfield, $flags, true, true, true);
		$quien = $idDe[$m['autor']] ?? ANONYMOUS;
		$editado = !empty($m['editado']) ? cuando($m['editado']) : 0;
		$db->sql_query('INSERT INTO ' . POSTS_TABLE . ' ' . $db->sql_build_array('INSERT', [
			'topic_id' => $tid, 'forum_id' => $fid, 'poster_id' => $quien, 'icon_id' => 0, 'poster_ip' => '127.0.0.1', 'post_time' => cuando($m['creado']),
			'enable_bbcode' => 1, 'enable_smilies' => 1, 'enable_magic_url' => 1, 'enable_sig' => 0, 'post_username' => '',
			'post_subject' => $i === 0 ? $titulo : 'Re: ' . $titulo, 'post_text' => $texto, 'post_checksum' => md5($texto), 'post_attachment' => 0,
			'bbcode_bitfield' => $bitfield, 'bbcode_uid' => $uid, 'post_postcount' => 1, 'post_edit_time' => $editado, 'post_edit_reason' => '',
			'post_edit_count' => $editado ? 1 : 0, 'post_visibility' => ITEM_APPROVED, 'post_delete_reason' => '',
		]));
		$pid = (int) $db->sql_nextid();
		if ($i === 0) $primero = $pid;
		$ultimo = ['id' => $pid, 'quien' => $quien, 'nombre' => $nombreDe[$m['autor']] ?? '', 'cuando' => cuando($m['creado']), 'asunto' => $i === 0 ? $titulo : 'Re: ' . $titulo];
		$nMensajes++;
	}
	$extra = [];
	if (isset($encuestaDe[$t['id']])) {
		$e = $encuestaDe[$t['id']];
		$extra = ['poll_title' => truncate_string(ncr($e['pregunta']) ?: $titulo, 255), 'poll_start' => cuando($t['creado']), 'poll_length' => 0,
			'poll_max_options' => $e['multiple'] ? max(1, count($e['opciones'])) : 1, 'poll_vote_change' => 1];
		foreach ($e['opciones'] as $i => $op) {
			$total = count(array_filter($e['votos'], function ($v) use ($i) { return (int) $v['opcion'] === $i; }));
			$db->sql_query('INSERT INTO ' . POLL_OPTIONS_TABLE . ' ' . $db->sql_build_array('INSERT', ['poll_option_id' => $i + 1, 'topic_id' => $tid, 'poll_option_text' => truncate_string(ncr($op), 255), 'poll_option_total' => $total]));
		}
		foreach ($e['votos'] as $v) {
			if (!isset($idDe[$v['persona']])) continue;
			$db->sql_query('INSERT INTO ' . POLL_VOTES_TABLE . ' ' . $db->sql_build_array('INSERT', ['topic_id' => $tid, 'poll_option_id' => (int) $v['opcion'] + 1, 'vote_user_id' => $idDe[$v['persona']], 'vote_user_ip' => '127.0.0.1']));
			$nVotos++;
		}
	}
	$db->sql_query('UPDATE ' . TOPICS_TABLE . ' SET ' . $db->sql_build_array('UPDATE', $extra + [
		'topic_first_post_id' => $primero, 'topic_last_post_id' => $ultimo['id'], 'topic_last_poster_id' => $ultimo['quien'], 'topic_last_poster_name' => $ultimo['nombre'],
		'topic_last_post_subject' => $ultimo['asunto'], 'topic_last_post_time' => $ultimo['cuando'], 'topic_last_view_time' => $ultimo['cuando'],
		'topic_posts_approved' => count($lista), 'topic_bumped' => 0,
	]) . " WHERE topic_id = $tid");
	$nTemas++;
}
echo "temas: $nTemas, mensajes: $nMensajes, votos: $nVotos\n";

// ── Los numeros: los de cada foro, los de cada persona y los del foro entero ──
sync('forum', 'forum_id', array_values($foroDe), false, true);
$db->sql_query('UPDATE ' . USERS_TABLE . ' u SET user_posts = (SELECT COUNT(*) FROM ' . POSTS_TABLE . ' p WHERE p.poster_id = u.user_id),
	user_lastpost_time = COALESCE((SELECT MAX(p.post_time) FROM ' . POSTS_TABLE . ' p WHERE p.poster_id = u.user_id), 0)');
foreach (['num_posts' => 'SELECT COUNT(*) AS n FROM ' . POSTS_TABLE . ' WHERE post_visibility = 1', 'num_topics' => 'SELECT COUNT(*) AS n FROM ' . TOPICS_TABLE . ' WHERE topic_visibility = 1',
	'num_users' => 'SELECT COUNT(*) AS n FROM ' . USERS_TABLE . ' WHERE user_type IN (' . USER_NORMAL . ', ' . USER_FOUNDER . ')'] as $k => $q) {
	$res = $db->sql_query($q); $config->set($k, (int) $db->sql_fetchfield('n'), false); $db->sql_freeresult($res);
}
update_last_username();
$cache->purge();
echo "listo\n";
