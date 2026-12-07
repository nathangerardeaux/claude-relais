// Tests for the apprendre plugin, in a TEMPORARY folder, WITHOUT any network access: a synthetic video made by ffmpeg
// (lavfi) with scene changes, synthetic subtitles (clean ones and YouTube-automatic ones with repeated lines), and a FAKE
// yt-dlp (a node script standing in for yt-dlp.exe) that records every call it receives.
// Usage: node tester.mjs        (needs ffmpeg and ffprobe in the PATH)
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  construireSegments, echapperChemin, formaterTranscription, fusionnerRafales, horodatage, lireCues, lireTexteHorodate, nomSur, repartir, tempsAjouter,
  validerChemin, validerDossier, validerFichier, validerSource, validerURL,
} from './commun.mjs';

const ici = path.dirname(fileURLToPath(import.meta.url));
const RECUPERER = path.join(ici, 'recuperer.mjs');
const IMAGES = path.join(ici, 'images.mjs');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'apprendre-test-'));
const ENTRAINEMENT = path.join(TMP, 'entrainement');
const JOURNAL = path.join(TMP, 'yt-dlp-appels.jsonl');
const FAUX_YTDLP = path.join(TMP, 'faux-yt-dlp.mjs');
const envBase = { ...process.env, APPRENDRE_LANG: 'fr', APPRENDRE_ENTRAINEMENT: ENTRAINEMENT };
delete envBase.APPRENDRE_YTDLP; delete envBase.APPRENDRE_POLICE;

let ok = 0, ko = 0;
const verif = (nom, cond, detail = '') => { cond ? ok++ : ko++; console.log(`${cond ? 'OK  ' : 'FAIL'} ${nom}${!cond && detail ? ' : ' + String(detail).slice(0, 400) : ''}`); };

const lancer = (script, args, env = {}) => new Promise((resolve) => {
  const p = spawn(process.execPath, [script, ...args], { env: { ...envBase, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  p.on('close', (code) => {
    let json = null; try { json = JSON.parse(out); } catch { json = 'NOT-JSON'; }
    resolve({ code, json, out, err });
  });
});
const recuperer = (args, env) => lancer(RECUPERER, args, env);
const images = (args, env) => lancer(IMAGES, args, env);
const journal = () => (fs.existsSync(JOURNAL) ? fs.readFileSync(JOURNAL, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const lireJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const estJPEG = (f) => { try { return fs.readFileSync(f).subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])); } catch { return false; } };

// ---------------------------------------------------------------- tools needed by the tests themselves
const sonde = (exe) => spawnSync(exe, ['-version'], { encoding: 'utf8', windowsHide: true });
if (sonde('ffmpeg').status !== 0 || sonde('ffprobe').status !== 0) {
  console.log('FAIL ffmpeg / ffprobe not found in the PATH: the tests need them (winget install Gyan.FFmpeg)');
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(1);
}
const ffmpegSync = (args) => spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8', windowsHide: true });

// ---------------------------------------------------------------- synthetic media
const SOURCES = path.join(TMP, 'sources');
fs.mkdirSync(SOURCES, { recursive: true });
const VIDEO = path.join(SOURCES, 'demo.mp4');
const scene = (c) => ['-f', 'lavfi', '-i', `color=c=${c}:s=320x180:d=4:r=10`];
let r = ffmpegSync([...scene('red'), ...scene('blue'), '-f', 'lavfi', '-i', 'testsrc=s=320x180:d=4:r=10', ...scene('green'), ...scene('white'),
  '-filter_complex', 'concat=n=5:v=1:a=0,format=yuv420p', '-c:v', 'libx264', VIDEO]);
verif('setup: synthetic video of 5 scenes (20 s) made by ffmpeg', r.status === 0 && fs.existsSync(VIDEO), r.stderr);
const VIDEO_CALME = path.join(SOURCES, 'calme.mp4'); // one static colour, 12 s
r = ffmpegSync(['-f', 'lavfi', '-i', 'color=c=0x336699:s=320x180:d=12:r=10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', VIDEO_CALME]);
const VIDEO_MOUVANT = path.join(SOURCES, 'mouvant.mp4'); // one scene that keeps moving, 20 s
r = ffmpegSync(['-f', 'lavfi', '-i', 'testsrc=s=320x180:d=20:r=10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', VIDEO_MOUVANT]);
verif('setup: static and moving synthetic videos', fs.existsSync(VIDEO_CALME) && fs.existsSync(VIDEO_MOUVANT), r.stderr);

const VTT_PROPRE = (mot) => `WEBVTT

00:00:00.500 --> 00:00:03.000
${mot} alpha &amp; omega

00:00:04.500 --> 00:00:07.000
bravo
second line of bravo

00:00:08.500 --> 00:00:11.000
charlie

00:00:12.500 --> 00:00:15.000
delta

00:00:16.500 --> 00:00:19.000
echo
`;
const VTT_AUTO = `WEBVTT
Kind: captions
Language: en

00:00:00.000 --> 00:00:02.000 align:start position:0%

alpha beta<00:00:01.000><c> gamma</c>

00:00:02.000 --> 00:00:02.010 align:start position:0%
alpha beta gamma


00:00:02.010 --> 00:00:05.000 align:start position:0%
alpha beta gamma
delta epsilon<00:00:03.000><c> zeta</c>

00:00:05.000 --> 00:00:05.010 align:start position:0%
delta epsilon zeta


00:00:05.010 --> 00:00:08.000 align:start position:0%
delta epsilon zeta
eta theta &gt;&gt; iota
`;
const SRT = `1
00:00:01,000 --> 00:00:02,500
First <i>line</i>

2
01:02:03,250 --> 01:02:05,000
Second line
`;

// ================================================================ transcript: VTT / SRT parsing
let seg = construireSegments(lireCues(VTT_PROPRE('uno')));
verif('vtt: clean subtitles give one segment per line with HTML entities decoded', seg.length === 5 + 1 && seg[0].texte === 'uno alpha & omega' && seg[0].debut === 0.5 && seg[1].texte === 'bravo' && seg[2].texte === 'second line of bravo', JSON.stringify(seg));
seg = construireSegments(lireCues(VTT_AUTO));
verif('vtt: YouTube automatic rolling subtitles are de-duplicated (3 lines, not 8)', seg.length === 3 && seg.map((s) => s.texte).join('|') === 'alpha beta gamma|delta epsilon zeta|eta theta >> iota', JSON.stringify(seg));
verif('vtt: inline <c> and <00:00:01.000> tags are removed, first appearance keeps its time', seg[1].debut === 2 && !seg.some((s) => /[<>]c|<\d/.test(s.texte)), JSON.stringify(seg));
seg = construireSegments(lireCues(SRT));
verif('srt: index lines dropped, comma times and hours understood, tags removed', seg.length === 2 && seg[0].texte === 'First line' && seg[0].debut === 1 && seg[1].debut === 3723.3 && seg[1].texte === 'Second line', JSON.stringify(seg));
verif('vtt: NOTE blocks, CRLF and BOM are tolerated', construireSegments(lireCues('\uFEFFWEBVTT\r\n\r\nNOTE a --> b\r\n\r\n00:01.000 --> 00:02.000\r\nhello\r\n')).map((s) => s.texte).join() === 'hello');
verif('vtt: an identical line far away (outside the window) is kept', construireSegments(lireCues(`WEBVTT\n\n${Array.from({ length: 9 }, (_, i) => `00:00:0${i}.000 --> 00:00:0${i}.900\n${i === 0 || i === 8 ? 'same' : 'x' + i}\n`).join('\n')}`)).filter((s) => s.texte === 'same').length === 2);
const txt = formaterTranscription([{ debut: 0, texte: 'a' }, { debut: 3, texte: 'b' }, { debut: 12, texte: 'c' }, { debut: 3700, texte: 'd' }]);
verif('transcript: lines grouped about every 8 s, [hh:mm:ss] when the video is over an hour', txt === '[00:00:00] a b\n[00:00:12] c\n[01:01:40] d\n', JSON.stringify(txt));
const th = lireTexteHorodate('[00:05] first\nsecond part\n[1:00:00] later');
verif('txt: "[mm:ss] text" parsed, a line without stamp is glued to the previous one', th.horodate && th.segments.length === 2 && th.segments[0].texte === 'first second part' && th.segments[1].debut === 3600, JSON.stringify(th));
verif('txt: no stamp at all is flagged', lireTexteHorodate('just words').horodate === false);
verif('time: horodatage mm:ss, h:mm:ss', horodatage(75) === '01:15' && horodatage(3725) === '01:02:05' && horodatage(5, true) === '00:00:05');

// ================================================================ validation of addresses and paths
const bonnes = ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&t=30s', 'https://youtu.be/dQw4w9WgXcQ?si=abc',
  'https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ', 'HTTPS://WWW.YOUTUBE.COM/watch?v=dQw4w9WgXcQ'];
verif('url: accepts youtube.com / youtu.be / shorts / embed, always rewritten to the canonical https form',
  bonnes.every((u) => { const v = validerURL(u); return v.ok && v.id === 'dQw4w9WgXcQ' && v.url === 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'; }), JSON.stringify(bonnes.map((u) => validerURL(u))));
verif('url: http is refused with its own message', validerURL('http://www.youtube.com/watch?v=dQw4w9WgXcQ').code === 'url-http');
const autres = ['https://vimeo.com/123456', 'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ', 'https://evilyoutube.com/watch?v=dQw4w9WgXcQ', 'https://notyoutu.be/dQw4w9WgXcQ',
  'https://youtube.com@evil.com/watch?v=dQw4w9WgXcQ', 'https://evil.com/?u=https://youtube.com/watch?v=dQw4w9WgXcQ', 'https://127.0.0.1/watch?v=dQw4w9WgXcQ'];
verif('url: other domains and look-alikes refused', autres.every((u) => !validerURL(u).ok), JSON.stringify(autres.map((u) => validerURL(u).code)));
const injections = ['https://www.youtube.com/watch?v=dQw4w9WgXcQ;calc', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ && calc', 'https://www.youtube.com/watch?v=$(calc)',
  'https://www.youtube.com/watch?v=`calc`', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ|calc', "https://www.youtube.com/watch?v=dQw4w9WgXcQ'", 'https://www.youtube.com/watch?v="x"',
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ\n--exec calc', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ --exec calc', '--exec', '-o', 'javascript:alert(1)',
  'file:///c:/windows/win.ini', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ%0a', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ\\..\\x'];
verif('url: shell / option injections refused (allow-list of characters)', injections.every((u) => !validerURL(u).ok), JSON.stringify(injections.map((u) => [u, validerURL(u).ok]).filter((x) => x[1])));
verif('url: not a single video (playlist, channel, bad id, odd port, empty) refused',
  ['https://www.youtube.com/playlist?list=PL12345', 'https://www.youtube.com/@somebody', 'https://www.youtube.com/watch?v=short', 'https://www.youtube.com:8443/watch?v=dQw4w9WgXcQ', '', '   '].every((u) => !validerURL(u).ok));
verif('source: a YouTube address and a local file are told apart', validerSource(bonnes[0]).type === 'youtube' && validerSource(VIDEO).type === 'local' && validerSource(VIDEO).chemin === VIDEO);
verif('source: missing file, wrong extension, directory refused', !validerSource(path.join(SOURCES, 'absent.mp4')).ok && !validerFichier(path.join(SOURCES, 'demo.mp4'), ['.txt']).ok && !validerSource(SOURCES).ok);
verif('path: ffmpeg protocols, UNC / network paths, NUL bytes, bare domains refused',
  ['concat:a.mp4|b.mp4', 'file:video.mp4', 'http://host/x.mp4', '\\\\server\\share\\x.mp4', '//server/share/x.mp4', 'video\u0000.mp4', 'youtube.com/watch?v=dQw4w9WgXcQ'].every((p) => !validerSource(p).ok && (p.includes('\u0000') || !validerChemin(p).ok || /^youtube/.test(p))));
verif('folder: a drive root, the home folder and system folders refused; a dedicated sub-folder accepted',
  !validerDossier(path.parse(TMP).root).ok && !validerDossier(os.homedir()).ok && !validerDossier('concat:x').ok && validerDossier(path.join(TMP, 'travail')).ok);
verif('name: titles become safe folder names', nomSur('Faux tutoriel: jq "demo" ; $(x)') === 'faux-tutoriel-jq-demo-x' && nomSur('\u00c9t\u00e9 \u00e0 la plage') === 'ete-a-la-plage' && nomSur('***', 'id123') === 'id123' && nomSur('a'.repeat(200)).length <= 48);

// ================================================================ pure helpers of the frame step
verif('frames: even spread keeps first and last', repartir(10, 4).join() === '0,3,6,9' && repartir(3, 5).join() === '0,1,2' && repartir(5, 1).join() === '0');
verif('frames: quiet stretches get extra frames so that no gap exceeds the limit', tempsAjouter([0, 50], 60, 20).join() === '16.67,33.33', JSON.stringify(tempsAjouter([0, 50], 60, 20)));
verif('frames: no extra frame when disabled or when the gaps are short', tempsAjouter([0, 10, 20], 25, 0).length === 0 && tempsAjouter([0, 10, 20], 25, 30).length === 0);
const fr = (l) => fusionnerRafales(l.map((temps) => ({ temps })), 1).map((f) => f.temps).join();
verif('frames: a burst (fade, scroll) keeps only its last frame; the first frame is never replaced; 0 disables', fr([0, 0.2, 0.4, 5, 5.3, 5.6, 5.9, 9]) === '0,0.4,5.9,9' && fr([0, 0.5]) === '0,0.5' && fusionnerRafales([{ temps: 0 }, { temps: 0.1 }], 0).length === 2, fr([0, 0.2, 0.4, 5, 5.3, 5.6, 5.9, 9]));
verif('drawtext: Windows font path escaped for an ffmpeg filter', echapperChemin('C:\\Windows\\Fonts\\arial.ttf') === 'C\\:/Windows/Fonts/arial.ttf', echapperChemin('C:\\Windows\\Fonts\\arial.ttf'));

// ================================================================ recuperer: local file
fs.copyFileSync(VIDEO, path.join(SOURCES, 'avec-st.mp4'));
fs.writeFileSync(path.join(SOURCES, 'avec-st.fr.vtt'), VTT_PROPRE('uno'));
fs.writeFileSync(path.join(SOURCES, 'avec-st.en.vtt'), VTT_PROPRE('WRONG'));
r = await recuperer([path.join(SOURCES, 'avec-st.mp4')]);
const dossierA = path.join(ENTRAINEMENT, 'avec-st');
verif('local: video + sidecar subtitles -> default folder <entrainement>/<name>, manifest, transcript', r.code === 0 && r.json?.ok === true && r.json.dossier === dossierA
  && fs.existsSync(path.join(dossierA, 'manifeste.json')) && r.json.transcription?.segments === 6 && r.json.duree === 20 && r.json.sansTranscription === false, r.out);
verif('local: fr subtitles preferred to en, transcript text and json written', /\[00:00\] uno alpha & omega/.test(fs.readFileSync(path.join(dossierA, 'transcription.txt'), 'utf8'))
  && !/WRONG/.test(fs.readFileSync(path.join(dossierA, 'transcription.txt'), 'utf8')) && lireJSON(path.join(dossierA, 'transcription.json')).segments.length === 6 && r.json.sousTitres.langue === 'fr', r.out);
verif('local: the video itself is not copied (manifest points to it)', r.json.fichiers.video === path.join(SOURCES, 'avec-st.mp4') && !fs.existsSync(path.join(dossierA, 'video.mp4')));
r = await recuperer([path.join(SOURCES, 'avec-st.mp4'), '--langue', 'en', '--dossier', path.join(TMP, 'w-en')]);
verif('local: --langue en and --dossier honoured', r.code === 0 && r.json.sousTitres?.langue === 'en' && r.json.dossier === path.join(TMP, 'w-en') && /WRONG/.test(fs.readFileSync(path.join(TMP, 'w-en', 'transcription.txt'), 'utf8')), r.out);

fs.copyFileSync(VIDEO, path.join(SOURCES, 'sans-st.mp4'));
r = await recuperer([path.join(SOURCES, 'sans-st.mp4'), '--dossier', path.join(TMP, 'w-sans')]);
verif('no subtitles: says so clearly, asks for a transcript, never installs Whisper, no transcript files', r.code === 0 && r.json.ok === true && r.json.sansTranscription === true && r.json.transcription === null
  && /transcription/i.test(r.json.avertissements.join(' ')) && /Whisper/.test(r.json.avertissements.join(' ')) && /JAMAIS/.test(r.json.avertissements.join(' ')) && !fs.existsSync(path.join(TMP, 'w-sans', 'transcription.txt')), r.out);
r = await recuperer([path.join(SOURCES, 'sans-st.mp4'), '--dossier', path.join(TMP, 'w-sans-en')], { APPRENDRE_LANG: 'en' });
verif('no subtitles: message in English', /No subtitles available/.test(r.json?.avertissements?.[0] || ''), r.out);
fs.writeFileSync(path.join(SOURCES, 'ma-transcription.txt'), '[00:01] hello from a file\n[00:09] second part\n');
r = await recuperer([path.join(SOURCES, 'sans-st.mp4'), '--dossier', path.join(TMP, 'w-fourni'), '--transcription', path.join(SOURCES, 'ma-transcription.txt')]);
verif('transcript supplied by the user (--transcription .txt) is used', r.code === 0 && r.json.sansTranscription === false && r.json.sousTitres.type === 'fourni' && r.json.transcription.segments === 2
  && /\[00:09\] second part/.test(fs.readFileSync(path.join(TMP, 'w-fourni', 'transcription.txt'), 'utf8')), r.out);
r = await recuperer([path.join(SOURCES, 'sans-st.mp4'), '--dossier', path.join(TMP, 'w-x'), '--transcription', path.join(SOURCES, 'demo.mp4')]);
verif('transcript supplied: wrong type refused', r.code === 1 && r.json?.code === 'fichier-type', r.out);

// ================================================================ recuperer: arguments and refusals (nothing reaches yt-dlp)
fs.writeFileSync(FAUX_YTDLP, `
import fs from 'node:fs';
import path from 'node:path';
const a = process.argv.slice(2);
const mode = process.env.FAKE_YTDLP_MODE || 'manuel';
fs.appendFileSync(${JSON.stringify(JOURNAL)}, JSON.stringify(a) + '\\n');
if (a[0] === '--version') { console.log('2099.01.01'); process.exit(0); }
const url = a[a.indexOf('--') + 1] || '';
const sortie = a[a.indexOf('-o') + 1] || '';
const dossier = sortie ? path.dirname(sortie) : '';
if (a.includes('--dump-single-json')) {
  if (mode === 'erreur') { console.error('ERROR: [youtube] dQw4w9WgXcQ: Video unavailable'); process.exit(1); }
  const info = { id: 'dQw4w9WgXcQ', title: 'Faux tutoriel: jq "demo" ; $(x)', duration: 20, language: 'en', subtitles: {}, automatic_captions: {} };
  if (mode === 'manuel' || mode === 'video403' || mode === 'video503') { info.subtitles = { en: [{}], fr: [{}], live_chat: [{}] }; info.automatic_captions = { en: [{}], 'en-orig': [{}], fr: [{}] }; }
  if (mode === 'auto') info.automatic_captions = { en: [{}], 'en-orig': [{}], fr: [{}] };
  if (mode === 'traduit') { info.language = 'de'; info.automatic_captions = { 'de-orig': [{}], fr: [{}] }; }
  console.log(JSON.stringify(info));
  process.exit(0);
}
if (a.includes('--skip-download')) {
  const lang = a[a.indexOf('--sub-langs') + 1];
  if (mode === 'traduit' && lang === 'de-orig') process.exit(0); // no file: this track cannot be fetched
  const contenu = a.includes('--write-auto-subs') ? ${JSON.stringify(VTT_AUTO)} : ${JSON.stringify(VTT_PROPRE('manuel'))};
  fs.writeFileSync(path.join(dossier, 'sous-titres.' + lang + '.vtt'), contenu);
  process.exit(0);
}
if (a.includes('-f')) {
  const compteur = path.join(dossier, '.essais');
  const n = (fs.existsSync(compteur) ? Number(fs.readFileSync(compteur, 'utf8')) : 0) + 1;
  fs.writeFileSync(compteur, String(n));
  if (mode === 'video403' && n === 1) { console.error('ERROR: unable to download video data: HTTP Error 403: Forbidden'); process.exit(1); }
  if (mode === 'video503' && n === 1) { console.error('ERROR: unable to download video data: HTTP Error 503: Service Unavailable'); process.exit(1); }
  fs.copyFileSync(process.env.FAKE_VIDEO, path.join(dossier, 'video.mp4'));
  fs.rmSync(compteur, { force: true });
  process.exit(0);
}
process.exit(1);
`);
const fauxEnv = (mode, extra = {}) => ({ APPRENDRE_YTDLP: FAUX_YTDLP, FAKE_YTDLP_MODE: mode, FAKE_VIDEO: VIDEO, ...extra });
fs.rmSync(JOURNAL, { force: true });
const refus = [['sans source', []], ['option inconnue', [VIDEO, '--bidule']], ['hauteur hors bornes', [VIDEO, '--hauteur', '9999']], ['langue piégée', [VIDEO, '--langue', 'xx;calc']],
  ['deux sources', [VIDEO, VIDEO]], ['valeur manquante', [VIDEO, '--dossier']]];
for (const [nom, args] of refus) {
  r = await recuperer(args, fauxEnv('manuel'));
  verif(`args: ${nom} refused (exit 2, JSON, nothing run)`, r.code === 2 && r.json?.ok === false && typeof r.json.message === 'string', r.out);
}
for (const u of ['http://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://vimeo.com/1', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ;calc', 'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/playlist?list=PLx']) {
  r = await recuperer([u], fauxEnv('manuel'));
  verif(`refused address ${u.slice(0, 55)}: exit 1, JSON message, yt-dlp never called`, r.code === 1 && r.json?.ok === false && /^url-/.test(r.json.code), r.out);
}
r = await recuperer(['https://www.youtube.com/watch?v=dQw4w9WgXcQ', '--dossier', os.homedir()], fauxEnv('manuel'));
verif('refused working folder (home) before any call', r.code === 1 && r.json?.code === 'dossier-invalide', r.out);
r = await recuperer(['http://www.youtube.com/watch?v=dQw4w9WgXcQ'], fauxEnv('manuel', { APPRENDRE_LANG: 'en' }));
verif('refusal explained in English', /only https/.test(r.json?.message || ''), r.out);
verif('refusals above never reached yt-dlp', journal().length === 0, JSON.stringify(journal()));
r = await recuperer(['https://www.youtube.com/watch?v=dQw4w9WgXcQ'], { APPRENDRE_YTDLP: path.join(TMP, 'absent-yt-dlp.exe') });
verif('yt-dlp missing: tells to install it (winget) and does not install anything', r.code === 1 && r.json?.code === 'ytdlp-introuvable' && /winget install yt-dlp/.test(r.json.message), r.out);

// ================================================================ recuperer: YouTube flow through the fake yt-dlp
r = await recuperer(['https://youtube.com/watch?v=dQw4w9WgXcQ&list=PL1&t=9s'], fauxEnv('manuel'));
const dossierY = path.join(ENTRAINEMENT, 'faux-tutoriel-jq-demo-x');
const appels = journal();
verif('youtube: manual subtitles in the video language chosen, video fetched, manifest complete', r.code === 0 && r.json.ok && r.json.sousTitres.type === 'manuel' && r.json.sousTitres.langue === 'en'
  && r.json.dossier === dossierY && fs.existsSync(path.join(dossierY, 'video.mp4')) && r.json.titre.includes('jq') && r.json.langue === 'en' && r.json.duree === 20, r.out);
verif('youtube: folder name made safe from the title ($, quotes, ; gone)', path.basename(r.json.dossier) === 'faux-tutoriel-jq-demo-x');
const tous = appels.flat();
verif('youtube: only the canonical URL is handed to yt-dlp, after "--" (no list=, no t=)', appels.filter((a) => a.includes('--')).every((a) => a[a.indexOf('--') + 1] === 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' && a.indexOf('--') === a.length - 2), JSON.stringify(appels[1]));
verif('youtube: --no-playlist always set, no cookies / account / exec option ever passed', appels.filter((a) => a.includes('--')).every((a) => a.includes('--no-playlist')) && !tous.some((x) => /cookies|username|password|netrc|exec|ap-/i.test(x)), JSON.stringify(tous));
const appelVideo = appels.find((a) => a.includes('-f'));
verif('youtube: video asked at 480p at most (and merged to mp4)', appelVideo && /height<=480/.test(appelVideo[appelVideo.indexOf('-f') + 1]) && appelVideo.includes('--merge-output-format'), JSON.stringify(appelVideo));
const appelST = appels.find((a) => a.includes('--skip-download') && a.includes('--sub-langs'));
verif('youtube: subtitles asked as vtt, manual track first (--write-subs, lang en)', appelST && appelST.includes('--write-subs') && appelST[appelST.indexOf('--sub-langs') + 1] === 'en' && appelST[appelST.indexOf('--sub-format') + 1] === 'vtt', JSON.stringify(appelST));
verif('youtube: live_chat track ignored, only one subtitle download needed', appels.filter((a) => a.includes('--sub-langs')).length === 1 && !tous.includes('live_chat'));

fs.rmSync(JOURNAL, { force: true });
r = await recuperer(['https://youtu.be/dQw4w9WgXcQ', '--dossier', path.join(TMP, 'w-auto'), '--sans-video'], fauxEnv('auto'));
verif('youtube: automatic subtitles used when there is no manual track, rolling lines de-duplicated, --sans-video skips the video', r.code === 0 && r.json.sousTitres.type === 'auto' && r.json.transcription.segments === 3
  && r.json.fichiers.video === null && !journal().some((a) => a.includes('-f')) && !fs.existsSync(path.join(TMP, 'w-auto', 'video.mp4')), r.out);
r = await recuperer(['https://youtu.be/dQw4w9WgXcQ', '--dossier', path.join(TMP, 'w-traduit'), '--sans-video'], fauxEnv('traduit'));
verif('youtube: a failing track falls back to the next one; a machine translation is flagged', r.code === 0 && r.json.sousTitres.langue === 'fr' && r.json.sousTitres.traduit === true && /traduction automatique/.test(r.json.avertissements.join(' ')), r.out);
r = await recuperer(['https://youtu.be/dQw4w9WgXcQ', '--dossier', path.join(TMP, 'w-ysans'), '--sans-video'], fauxEnv('sans'));
verif('youtube: no subtitles at all -> sansTranscription, Whisper never installed (no other call than metadata)', r.code === 0 && r.json.sansTranscription === true && /Whisper/.test(r.json.avertissements.join(' '))
  && !journal().slice(-3).some((a) => /whisper|pip|winget/i.test(a.join(' '))), r.out);
r = await recuperer(['https://youtu.be/dQw4w9WgXcQ', '--dossier', path.join(TMP, 'w-err'), '--sans-video'], fauxEnv('erreur'));
verif('youtube: unreadable video -> clear failure, exit 1, no manifest', r.code === 1 && r.json?.code === 'metadonnees' && /Video unavailable/.test(r.json.message) && !fs.existsSync(path.join(TMP, 'w-err', 'manifeste.json')), r.out);
r = await recuperer(['https://youtu.be/dQw4w9WgXcQ', '--dossier', path.join(TMP, 'w-403')], fauxEnv('video403'));
verif('youtube: a transient 403 on the video is retried once', r.code === 0 && fs.existsSync(path.join(TMP, 'w-403', 'video.mp4')), r.out);
r = await recuperer(['https://youtu.be/dQw4w9WgXcQ', '--dossier', path.join(TMP, 'w-503')], fauxEnv('video503'));
verif('youtube: a transient 5xx on the video is retried once', r.code === 0 && fs.existsSync(path.join(TMP, 'w-503', 'video.mp4')), r.out);

// ================================================================ images: frames, mosaics, aligned index
const dossierI = path.join(TMP, 'w-images');
r = await recuperer([VIDEO, '--dossier', dossierI, '--transcription', path.join(SOURCES, 'avec-st.fr.vtt')]);
verif('setup: working folder for the frame tests', r.code === 0, r.out);
r = await images([dossierI, '--trou', '0']);
const idx = fs.existsSync(path.join(dossierI, 'index-images.json')) ? lireJSON(path.join(dossierI, 'index-images.json')) : null;
verif('images: scene changes found, one mosaic, index written', r.code === 0 && r.json?.ok === true && idx && idx.stats.retenues >= 5 && idx.stats.mosaiques === 1 && idx.mosaiques[0].vignettes.length === idx.stats.retenues, r.out);
const toutes = idx ? idx.mosaiques.flatMap((m) => m.vignettes) : [];
verif('images: mosaic is a valid JPEG, individual frames exist and carry their time in the name', idx && estJPEG(idx.mosaiques[0].fichier) && /mosaique-01_00m00s-\d\dm\d\ds\.jpg$/.test(idx.mosaiques[0].fichier)
  && toutes.every((v) => estJPEG(v.fichier) && /f\d{3}_\d\dm\d\ds\.jpg$/.test(v.fichier)), JSON.stringify(idx?.mosaiques?.[0]?.fichier));
verif('images: scenes at 0, 4, 8, 12, 16 s are all seen', [0, 4, 8, 12, 16].every((t) => toutes.some((v) => Math.abs(v.temps - t) < 0.6)), JSON.stringify(toutes.map((v) => v.temps)));
verif('images: every thumbnail has its timestamp, position and spoken-text window', toutes.every((v) => /^\d\d:\d\d$/.test(v.horodatage) && v.ligne >= 1 && v.colonne >= 1 && v.colonne <= 3 && typeof v.texte === 'string' && v.parle.de <= v.parle.jusqua));
const avec = (mot) => toutes.find((v) => v.texte.includes(mot));
verif('images: spoken text is aligned on the right thumbnail (alpha at the start, charlie after 8 s, echo after 16 s)',
  avec('alpha')?.temps < 4 && avec('bravo')?.temps >= 3.9 && avec('charlie')?.temps >= 7.9 && avec('delta')?.temps >= 11.9 && avec('echo')?.temps >= 15.9 && !avec('alpha').texte.includes('bravo'), JSON.stringify(toutes.map((v) => [v.temps, v.texte])));
verif('images: drawtext timestamps burned in (font found), token estimate present', idx?.horodatageIncruste === true && idx.stats.jetonsLectureEstimes === 1500 && idx.stats.jetonsSiImagesSeules >= 5 * 1500, JSON.stringify(idx?.stats));

r = await images([dossierI, '--trou', '0', '--grille', '2x2']);
let idx2 = lireJSON(path.join(dossierI, 'index-images.json'));
verif('images: 2x2 grid gives several mosaics numbered in order, old mosaics replaced (not accumulated)', r.code === 0 && idx2.mosaiques.length === Math.ceil(idx2.stats.retenues / 4) && idx2.mosaiques.length >= 2
  && fs.readdirSync(path.join(dossierI, 'mosaiques')).length === idx2.mosaiques.length && fs.readdirSync(path.join(dossierI, 'images')).length === idx2.stats.retenues, r.out);
r = await images([dossierI, '--trou', '0', '--max', '2']);
idx2 = lireJSON(path.join(dossierI, 'index-images.json'));
verif('images: ceiling --max 2 keeps 2 frames spread over the video (first and last)', r.code === 0 && idx2.stats.retenues === 2 && idx2.mosaiques[0].vignettes[0].temps === 0 && idx2.mosaiques[0].vignettes[1].temps >= 15.9, r.out);
r = await images([dossierI, '--trou', '0', '--sans-horodatage']);
idx2 = lireJSON(path.join(dossierI, 'index-images.json'));
verif('images: without burned-in time, the file name and the JSON index carry it, with a warning', r.code === 0 && idx2.horodatageIncruste === false && /mosaique-01_00m00s/.test(idx2.mosaiques[0].fichier) && r.json.avertissements.length === 1, r.out);
// A FAKE ffmpeg (delegates to the real one) that refuses drawtext, to prove the fallback; FAKE_FFMPEG_SANS_FILTRE hides drawtext from the filter list.
const FAUX_FFMPEG = path.join(TMP, 'faux-ffmpeg.mjs');
const JOURNAL_FF = path.join(TMP, 'ffmpeg-drawtext.txt');
fs.writeFileSync(FAUX_FFMPEG, `
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const a = process.argv.slice(2);
if (a.some((x) => /drawtext=/.test(x))) { fs.appendFileSync(${JSON.stringify(JOURNAL_FF)}, 'x'); console.error('No such filter: drawtext'); process.exit(1); }
const r = spawnSync('ffmpeg', a, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 });
if (a.includes('-filters') && process.env.FAKE_FFMPEG_SANS_FILTRE) process.stdout.write(String(r.stdout).split('\\n').filter((l) => !/drawtext/.test(l)).join('\\n'));
else process.stdout.write(r.stdout);
process.stderr.write(r.stderr);
process.exit(r.status ?? 1);
`);
r = await images([dossierI, '--trou', '0'], { APPRENDRE_FFMPEG: FAUX_FFMPEG });
idx2 = lireJSON(path.join(dossierI, 'index-images.json'));
verif('images: if drawtext fails, the mosaic is still made without burned-in time (fallback), once, with a warning', r.code === 0 && idx2.horodatageIncruste === false && estJPEG(idx2.mosaiques[0].fichier)
  && r.json.avertissements.length === 1 && fs.readFileSync(JOURNAL_FF, 'utf8') === 'x', r.out);
fs.rmSync(JOURNAL_FF, { force: true });
r = await images([dossierI, '--trou', '0'], { APPRENDRE_FFMPEG: FAUX_FFMPEG, FAKE_FFMPEG_SANS_FILTRE: '1' });
idx2 = lireJSON(path.join(dossierI, 'index-images.json'));
verif('images: if this ffmpeg build has no drawtext filter at all, it is not even tried', r.code === 0 && idx2.horodatageIncruste === false && estJPEG(idx2.mosaiques[0].fichier) && !fs.existsSync(JOURNAL_FF), r.out);

// quiet stretches and near-duplicates
const w = (nom, video) => recuperer([video, '--dossier', path.join(TMP, nom)]).then(() => path.join(TMP, nom));
const dossierM = await w('w-mouvant', VIDEO_MOUVANT);
r = await images([dossierM, '--trou', '5', '--doublon', '0', '--seuil', '0.9']);
idx2 = lireJSON(path.join(dossierM, 'index-images.json'));
const tt = idx2.mosaiques.flatMap((m) => m.vignettes.map((v) => v.temps));
verif('images: a long stretch without scene change still gets a frame at least every --trou seconds', r.code === 0 && idx2.stats.imagesAjoutees >= 3 && tt.length >= 4 && tt.every((t, i) => i === 0 || t - tt[i - 1] <= 6), JSON.stringify(tt));
const dossierC = await w('w-calme', VIDEO_CALME);
r = await images([dossierC, '--trou', '3']);
idx2 = lireJSON(path.join(dossierC, 'index-images.json'));
verif('images: near-duplicates are dropped (static video: extra frames removed, 1 kept)', r.code === 0 && idx2.stats.imagesAjoutees >= 2 && idx2.stats.retenues === 1 && idx2.stats.apresDoublons === 1, r.out);
r = await images([dossierC, '--trou', '3', '--doublon', '0']);
idx2 = lireJSON(path.join(dossierC, 'index-images.json'));
verif('images: --doublon 0 keeps every frame', r.code === 0 && idx2.stats.retenues >= 3, r.out);

// no transcript, no video, bad arguments, bad inputs
r = await recuperer([VIDEO, '--dossier', path.join(TMP, 'w-sanstexte')]);
r = await images([path.join(TMP, 'w-sanstexte'), '--trou', '0']);
idx2 = lireJSON(path.join(TMP, 'w-sanstexte', 'index-images.json'));
verif('images: works without a transcript (empty text, warning)', r.code === 0 && idx2.transcription === false && idx2.mosaiques[0].vignettes.every((v) => v.texte === '') && r.json.avertissements.length >= 1, r.out);
r = await recuperer(['https://youtu.be/dQw4w9WgXcQ', '--dossier', path.join(TMP, 'w-pasvideo'), '--sans-video'], fauxEnv('manuel'));
r = await images([path.join(TMP, 'w-pasvideo')]);
verif('images: working folder without a video file explained', r.code === 1 && r.json?.code === 'sans-video-fichier', r.out);
r = await images([path.join(TMP, 'nexiste-pas')]);
verif('images: missing manifest explained', r.code === 1 && r.json?.code === 'manifeste-introuvable', r.out);
for (const [nom, args] of [['no folder', []], ['grid 7x7', [dossierI, '--grille', '7x7']], ['grid abc', [dossierI, '--grille', 'abc']], ['threshold out of range', [dossierI, '--seuil', '5']],
  ['unknown flag', [dossierI, '--bidule']], ['max 0', [dossierI, '--max', '0']], ['missing value', [dossierI, '--max']]]) {
  r = await images(args);
  verif(`images args: ${nom} refused (exit 2, JSON)`, r.code === 2 && r.json?.ok === false, r.out);
}
r = await images([dossierI, '--video', 'concat:a.mp4|b.mp4']);
verif('images: --video with an ffmpeg protocol refused', r.code === 1 && r.json?.code === 'chemin-invalide', r.out);
r = await images([dossierI], { APPRENDRE_FFMPEG: path.join(TMP, 'absent-ffmpeg.exe') });
verif('images: ffmpeg missing -> winget hint, nothing installed', r.code === 1 && r.json?.code === 'ffmpeg-introuvable' && /winget install Gyan.FFmpeg/.test(r.json.message), r.out);

// ================================================================ repo wiring and style
const plugin = lireJSON(path.join(ici, '..', '.claude-plugin', 'plugin.json'));
verif('repo: plugin.json has name apprendre, version 1.0.0, GPL license', plugin.name === 'apprendre' && plugin.version === '1.0.0' && /GPL/.test(plugin.license) && plugin.description.length > 40);
const skill = fs.readFileSync(path.join(ici, '..', 'skills', 'apprendre', 'SKILL.md'), 'utf8');
verif('repo: skill apprendre has a name and a description', /^---\r?\nname: apprendre\r?\ndescription: .{80,}/.test(skill));
verif('repo: skill description carries French and English triggers', /apprends|apprendre/i.test(skill.split('---')[1]) && /learn/i.test(skill.split('---')[1]));
verif('repo: skill points to both scripts, the sonnet sub-agent, the sandbox and the guard rails', ['recuperer.mjs', 'images.mjs', 'sonnet', 'sandbox', 'Whisper', 'winget'].every((m) => skill.includes(m)));
verif('repo: README in English and in French, LICENSE present', ['README.md', 'README.fr.md', 'LICENSE'].every((f) => fs.existsSync(path.join(ici, '..', f))));
const fichiers = [];
const lister = (d) => { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, x.name); x.isDirectory() ? lister(p) : fichiers.push(p); } };
lister(path.join(ici, '..'));
const lire = (f) => fs.readFileSync(f, 'utf8');
const tiret = fichiers.filter((f) => /[\u2013\u2014]/.test(lire(f)));
verif('style: no em dash or en dash anywhere in the plugin', tiret.length === 0, tiret.join(', '));
const emoji = fichiers.filter((f) => /\p{Extended_Pictographic}/u.test(lire(f)));
verif('style: no emoji anywhere in the plugin', emoji.length === 0, emoji.join(', '));
const perso = new RegExp(['ny' + 'bo', 'yn' + 'ov', 'na' + 'than(?!gerardeaux)', 'Users[\\/]+natha', 'projets_' + 'site_public'].join('|'), 'i');
const fuite = fichiers.filter((f) => perso.test(lire(f)));
verif('style: no personal name, school, project or PC name in the plugin (the public repo handle is allowed)', fuite.length === 0, fuite.join(', '));
verif('style: the scripts run on Node 18+ with no npm dependency (only node: imports)', fichiers.filter((f) => /\.mjs$/.test(f)).every((f) => [...lire(f).matchAll(/froms+'([^']+)'/g)].every((m) => m[1].startsWith('node:') || m[1].startsWith('./'))));

fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${ok} ok / ${ko} failures (temporary folder deleted)`);
process.exit(ko ? 1 : 0);
