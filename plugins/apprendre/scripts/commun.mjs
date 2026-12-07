// Shared helpers of the apprendre plugin: language and messages, strict validation of sources and paths,
// external tools (yt-dlp, ffmpeg) run WITHOUT a shell, subtitle parsing (VTT / SRT) and transcript helpers.
// Nothing here installs anything, reads a secret or talks to the network by itself.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// ---------------------------------------------------------------- language and messages
export function langue() {
  const forcee = String(process.env.APPRENDRE_LANG || process.env.RELAIS_LANG || '').toLowerCase();
  if (forcee === 'fr' || forcee === 'en') return forcee;
  let loc = '';
  try { loc = Intl.DateTimeFormat().resolvedOptions().locale || ''; } catch { /* ignore */ }
  loc = loc || process.env.LC_ALL || process.env.LANG || '';
  return /^fr/i.test(loc) ? 'fr' : 'en';
}

export const TEXTES = {
  fr: {
    'args': (t) => `Arguments invalides : ${t}`,
    'ytdlp-introuvable': () => "yt-dlp est introuvable. Installe-le (avec l'accord de l'utilisateur) : winget install yt-dlp.yt-dlp. Ce script ne l'installe jamais.",
    'ffmpeg-introuvable': () => "ffmpeg / ffprobe sont introuvables. Installe-les (avec l'accord de l'utilisateur) : winget install Gyan.FFmpeg. Ce script ne les installe jamais.",
    'url-invalide': (u) => `Adresse refusée : ${u}. Seules les adresses https://www.youtube.com/watch?v=... ou https://youtu.be/... sont acceptées.`,
    'url-http': () => 'Adresse refusée : seul https est accepté (pas http).',
    'url-domaine': (h) => `Adresse refusée : le domaine ${h} n'est pas YouTube (youtube.com ou youtu.be seulement).`,
    'url-sans-video': () => "Adresse refusée : aucune vidéo précise dans cette adresse (playlist ou chaîne). Donne l'adresse d'une seule vidéo.",
    'url-caracteres': () => "Adresse refusée : caractères non autorisés (espaces, guillemets, ;, |, `, $, etc.).",
    'fichier-introuvable': (f) => `Fichier introuvable : ${f}`,
    'fichier-type': (f, ext) => `Type de fichier refusé (${f}). Extensions acceptées : ${ext}.`,
    'chemin-invalide': (c) => `Chemin refusé : ${c}`,
    'dossier-invalide': (d) => `Dossier de travail refusé : ${d}. Donne un sous-dossier dédié (jamais la racine d'un disque ni le dossier personnel).`,
    'metadonnees': (t) => `yt-dlp n'a pas pu lire cette vidéo (privée, supprimée, limitée par l'âge ou blocage réseau ?). Détail : ${t}`,
    'video-echec': (t) => `Le téléchargement de la vidéo a échoué. Détail : ${t}`,
    'sans-soustitres': () => "Aucun sous-titre disponible pour cette vidéo. Il faut une transcription : fournis un fichier .vtt, .srt ou .txt avec --transcription. Whisper est une option (reconnaissance vocale locale) mais il ne faut JAMAIS l'installer sans l'accord de l'utilisateur, et ce script ne l'installe pas.",
    'sous-titres-traduits': (l, v) => `Les seuls sous-titres trouvés (${l}) sont une traduction automatique de la langue de la vidéo (${v}) : des erreurs de sens sont possibles.`,
    'transcription-vide': (f) => `Aucun texte exploitable dans ${f}.`,
    'transcription-sans-horodatage': () => 'La transcription fournie n\'a pas d\'horodatage ([mm:ss]) : tout le texte est rattaché au début de la vidéo.',
    'video-longue': (m) => `Vidéo longue (${m} min) : lire tout coûte cher en jetons. Envisage de ne garder que la partie utile.`,
    'sans-video-fichier': () => "Pas de fichier vidéo dans ce dossier de travail (il a peut-être été récupéré avec --sans-video).",
    'manifeste-introuvable': (f) => `Manifeste introuvable : ${f}. Lance d'abord recuperer.mjs.`,
    'ffmpeg-echec': (t) => `ffmpeg a échoué : ${t}`,
    'images-aucune': () => "Aucune image n'a pu être extraite de la vidéo.",
    'sans-incrustation': () => "Horodatage non incrusté dans les mosaïques (drawtext ou police indisponible) : l'horodatage est dans le nom du fichier et dans l'index JSON.",
    'index-sans-texte': () => "Pas de transcription : l'index ne contient aucun texte parlé.",
    'termine-recuperer': (n) => `Récupération terminée dans ${n}.`,
    'interne': (t) => `Erreur interne : ${t}`,
  },
  en: {
    'args': (t) => `Invalid arguments: ${t}`,
    'ytdlp-introuvable': () => 'yt-dlp was not found. Install it (with the user\'s agreement): winget install yt-dlp.yt-dlp. This script never installs it.',
    'ffmpeg-introuvable': () => 'ffmpeg / ffprobe were not found. Install them (with the user\'s agreement): winget install Gyan.FFmpeg. This script never installs them.',
    'url-invalide': (u) => `Address refused: ${u}. Only https://www.youtube.com/watch?v=... or https://youtu.be/... addresses are accepted.`,
    'url-http': () => 'Address refused: only https is accepted (not http).',
    'url-domaine': (h) => `Address refused: the domain ${h} is not YouTube (youtube.com or youtu.be only).`,
    'url-sans-video': () => 'Address refused: no single video in this address (playlist or channel). Give the address of one video.',
    'url-caracteres': () => 'Address refused: characters not allowed (spaces, quotes, ;, |, `, $, etc.).',
    'fichier-introuvable': (f) => `File not found: ${f}`,
    'fichier-type': (f, ext) => `File type refused (${f}). Accepted extensions: ${ext}.`,
    'chemin-invalide': (c) => `Path refused: ${c}`,
    'dossier-invalide': (d) => `Working folder refused: ${d}. Give a dedicated sub-folder (never a drive root or the home folder).`,
    'metadonnees': (t) => `yt-dlp could not read this video (private, removed, age-restricted or network block?). Detail: ${t}`,
    'video-echec': (t) => `The video download failed. Detail: ${t}`,
    'sans-soustitres': () => 'No subtitles available for this video. A transcript is needed: provide a .vtt, .srt or .txt file with --transcription. Whisper is an option (local speech recognition) but it must NEVER be installed without the user\'s agreement, and this script does not install it.',
    'sous-titres-traduits': (l, v) => `The only subtitles found (${l}) are an automatic translation of the video language (${v}): meaning errors are possible.`,
    'transcription-vide': (f) => `No usable text in ${f}.`,
    'transcription-sans-horodatage': () => 'The transcript provided has no timestamps ([mm:ss]): all the text is attached to the start of the video.',
    'video-longue': (m) => `Long video (${m} min): reading all of it costs a lot of tokens. Consider keeping only the useful part.`,
    'sans-video-fichier': () => 'No video file in this working folder (it may have been fetched with --sans-video).',
    'manifeste-introuvable': (f) => `Manifest not found: ${f}. Run recuperer.mjs first.`,
    'ffmpeg-echec': (t) => `ffmpeg failed: ${t}`,
    'images-aucune': () => 'No image could be extracted from the video.',
    'sans-incrustation': () => 'Timestamps are not burned into the mosaics (drawtext or font unavailable): the timestamp is in the file name and in the JSON index.',
    'index-sans-texte': () => 'No transcript: the index has no spoken text.',
    'termine-recuperer': (n) => `Fetch finished in ${n}.`,
    'interne': (t) => `Internal error: ${t}`,
  },
};
export const msg = (code, ...a) => TEXTES[langue()][code](...a);
export const echec = (code, ...a) => ({ ok: false, code, message: msg(code, ...a) });

// ---------------------------------------------------------------- small file helpers
export const existe = (p) => { try { return !!p && fs.existsSync(p); } catch { return false; } };
export const lireJSON = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
export const ecrireJSON = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v, null, 2)); };
export const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- arguments
// Every flag is declared in a spec ({ name: 's' string | 'i' integer | 'n' number | 'b' boolean }): an unknown flag,
// a missing value or an out-of-range number is refused (exit code 2). `positionnels` = how many bare arguments.
export function lireArgs(spec, bornes, argv, positionnels = 0) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-z0-9-]+)(?:=([\s\S]*))?$/.exec(argv[i]);
    if (!m) {
      if (o._.length < positionnels && !argv[i].startsWith('-')) { o._.push(argv[i]); continue; }
      return { erreur: `"${argv[i]}"` };
    }
    const cle = m[1];
    if (!(cle in spec)) return { erreur: `--${cle}` };
    if (spec[cle] === 'b') {
      if (m[2] !== undefined) return { erreur: `--${cle} (sans valeur / no value)` };
      o[cle] = true; continue;
    }
    let v = m[2];
    if (v === undefined) {
      if (i + 1 >= argv.length) return { erreur: `--${cle} (valeur manquante / missing value)` };
      v = argv[++i];
    }
    if (spec[cle] === 's') {
      if (!String(v).trim()) return { erreur: `--${cle} (vide / empty)` };
      o[cle] = String(v);
    } else {
      const n = Number(v);
      const [min, max] = bornes[cle] || [-Infinity, Infinity];
      if (v === '' || !Number.isFinite(n) || (spec[cle] === 'i' && !Number.isInteger(n)) || n < min || n > max) return { erreur: `--${cle} ${v} (${min}..${max})` };
      o[cle] = n;
    }
  }
  return { o };
}

// ---------------------------------------------------------------- strict validation of sources and paths
export const HOTES_YOUTUBE = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'];
export const REGEX_ID_YOUTUBE = /^[A-Za-z0-9_-]{11}$/;
// Allow-list of characters: nothing that a shell, a quote or a URL parser could misread gets through.
const CARACTERES_URL = /^[A-Za-z0-9\-._~:/?#@&=%+,]+$/;
export const EXTENSIONS_VIDEO = ['.mp4', '.mkv', '.webm', '.mov', '.avi', '.m4v', '.flv', '.ts', '.wmv'];
export const EXTENSIONS_TRANSCRIPTION = ['.vtt', '.srt', '.txt'];

// Returns { ok: true, id, url } (url = canonical https://www.youtube.com/watch?v=ID, the only form ever handed to yt-dlp)
// or { ok: false, code, message }.
export function validerURL(brut) {
  const s = String(brut ?? '').trim();
  if (!s || s.length > 300) return echec('url-invalide', s.slice(0, 80));
  if (!CARACTERES_URL.test(s)) return echec('url-caracteres');
  if (/^http:\/\//i.test(s)) return echec('url-http');
  if (!/^https:\/\//i.test(s)) return echec('url-invalide', s.slice(0, 80));
  let u;
  try { u = new URL(s); } catch { return echec('url-invalide', s.slice(0, 80)); }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return echec('url-invalide', s.slice(0, 80));
  const hote = u.hostname.toLowerCase();
  if (!HOTES_YOUTUBE.includes(hote)) return echec('url-domaine', hote.slice(0, 80));
  let id = '';
  if (hote === 'youtu.be') id = u.pathname.split('/')[1] || '';
  else if (u.pathname === '/watch') id = u.searchParams.get('v') || '';
  else {
    const m = /^\/(?:shorts|embed|live|v)\/([^/]+)/.exec(u.pathname);
    id = m ? m[1] : '';
  }
  if (!REGEX_ID_YOUTUBE.test(id)) return echec('url-sans-video');
  return { ok: true, id, url: `https://www.youtube.com/watch?v=${id}` };
}

// A path is refused when it has a NUL byte, looks like a URL / ffmpeg protocol ("concat:", "file:", "http:"),
// is a network (UNC) or device path. A relative path is resolved against the current folder.
export function validerChemin(brut) {
  const s = String(brut ?? '').trim();
  if (!s || s.length > 1000 || /[\u0000-\u001f]/.test(s)) return echec('chemin-invalide', s.slice(0, 80).replace(/[\u0000-\u001f]/g, '?'));
  if (/^[A-Za-z][A-Za-z0-9+.-]+:/.test(s)) return echec('chemin-invalide', s.slice(0, 80));
  if (/^(\\\\|\/\/)/.test(s)) return echec('chemin-invalide', s.slice(0, 80));
  return { ok: true, chemin: path.resolve(s) };
}

export function validerFichier(brut, extensions) {
  const c = validerChemin(brut);
  if (!c.ok) return c;
  let st;
  try { st = fs.statSync(c.chemin); } catch { return echec('fichier-introuvable', c.chemin); }
  if (!st.isFile()) return echec('fichier-introuvable', c.chemin);
  if (!extensions.includes(path.extname(c.chemin).toLowerCase())) return echec('fichier-type', path.basename(c.chemin), extensions.join(' '));
  return c;
}

// A source is either a YouTube address (https only) or a local video file.
export function validerSource(brut) {
  const s = String(brut ?? '').trim();
  if (/^[A-Za-z][A-Za-z0-9+.-]+:\/\//.test(s)) { const r = validerURL(s); return r.ok ? { ...r, type: 'youtube' } : r; }
  if (/^(www\.)?(youtube\.com|youtu\.be)\b/i.test(s)) return echec('url-invalide', s.slice(0, 80));
  const f = validerFichier(s, EXTENSIONS_VIDEO);
  return f.ok ? { ...f, type: 'local' } : f;
}

export const baseEntrainement = () => {
  if (process.env.APPRENDRE_ENTRAINEMENT) return path.resolve(process.env.APPRENDRE_ENTRAINEMENT);
  return path.join(os.homedir(), 'entrainement');
};

export const nomSur = (t, repli = 'video') => {
  const s = String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/g, '');
  return s || repli;
};

// Working folder given by the user: absolute, never a drive root or the home folder, no URL-like or network path.
export function validerDossier(brut) {
  const c = validerChemin(brut);
  if (!c.ok) return echec('dossier-invalide', String(brut).slice(0, 80));
  const racine = path.parse(c.chemin).root;
  const maison = path.resolve(os.homedir());
  const systeme = path.dirname(c.chemin) === racine && /^(windows|users|program files.*|programdata)$/i.test(path.basename(c.chemin));
  if (c.chemin === racine || c.chemin === maison || systeme) {
    return echec('dossier-invalide', c.chemin);
  }
  return c;
}

// ---------------------------------------------------------------- external tools (no shell)
// A .js/.mjs/.cjs path is run with node (test stand-in); anything else is spawned directly.
export function commande(exe, args) {
  return /\.(m?js|cjs)$/i.test(exe) ? { cmd: process.execPath, args: [exe, ...args] } : { cmd: exe, args };
}
export const exeYtdlp = () => process.env.APPRENDRE_YTDLP || 'yt-dlp';
export const exeFfmpeg = () => process.env.APPRENDRE_FFMPEG || 'ffmpeg';
export const exeFfprobe = () => process.env.APPRENDRE_FFPROBE || 'ffprobe';

// Runs an external command (spawn, shell: false) and waits. Returns { code, stdout, stderr, buffer, coupe, absent }.
// `binaire`: keep stdout as a Buffer only (raw pixels). Output is capped (`max` bytes per stream).
export function executer(exe, args, o = {}) {
  const { cmd, args: a } = commande(exe, args);
  return new Promise((resolve) => {
    const max = o.max || 20 * 1024 * 1024;
    const sortie = []; const erreurs = []; let tailleSortie = 0; let tailleErreur = 0; let coupe = false; let fini = false;
    const terminer = (r) => {
      if (fini) return; fini = true; clearTimeout(minuteur);
      const buffer = Buffer.concat(sortie);
      resolve({ stdout: o.binaire ? '' : buffer.toString('utf8'), stderr: Buffer.concat(erreurs).toString('utf8'), buffer, coupe, absent: false, ...r });
    };
    let enfant;
    try {
      enfant = spawn(cmd, a, { cwd: o.cwd, env: o.env || process.env, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { resolve({ code: 1, stdout: '', stderr: String(e.message), buffer: Buffer.alloc(0), coupe: false, absent: e.code === 'ENOENT' }); return; }
    const minuteur = o.delai ? setTimeout(() => { coupe = true; enfant.kill(); }, o.delai * 1000) : null;
    enfant.stdout.on('data', (d) => { if (tailleSortie < max) { sortie.push(d); tailleSortie += d.length; } });
    enfant.stderr.on('data', (d) => { if (tailleErreur < max) { erreurs.push(d); tailleErreur += d.length; } });
    enfant.on('error', (e) => terminer({ code: 1, stderr: String(e.message), absent: e.code === 'ENOENT' }));
    enfant.on('close', (code) => terminer({ code: code ?? 1 }));
  });
}

// True when the tool answers to its version flag (so it is installed and runnable).
export async function outilPresent(exe, drapeau = '--version') {
  const r = await executer(exe, [drapeau], { delai: 20, max: 200000 });
  return !r.absent && r.code === 0;
}

// Last useful lines of an error output, short enough to be shown to the user.
export const finErreur = (txt, n = 300) => String(txt || '').trim().split(/\r?\n/).filter((l) => l.trim()).slice(-3).join(' | ').slice(-n);

// ---------------------------------------------------------------- time
export function horodatage(sec, long = false) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const r = s % 60;
  const p = (x) => String(x).padStart(2, '0');
  return h > 0 || long ? `${p(h)}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`;
}
// File-name friendly form: 02m15s, or 1h02m15s.
export function horodatageFichier(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const r = s % 60;
  const p = (x) => String(x).padStart(2, '0');
  return h > 0 ? `${h}h${p(m)}m${p(r)}s` : `${p(m)}m${p(r)}s`;
}

// ---------------------------------------------------------------- subtitles (VTT / SRT) and transcript
const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', lrm: '', rlm: '' };
export function nettoyerLigne(l) {
  return String(l)
    .replace(/<[^>]*>/g, '') // <c>, <00:00:01.200>, <i>, <font ...>
    .replace(/\{\\[^}]*\}/g, '') // {\an8}
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
      return e.toLowerCase() in ENTITES ? ENTITES[e.toLowerCase()] : m;
    })
    .replace(/[\u00a0\u200b\u200e\u200f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const REGEX_TEMPS = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
const enSecondes = (h, m, s, ms) => (Number(h || 0) * 3600) + (Number(m) * 60) + Number(s) + Number(String(ms).padEnd(3, '0')) / 1000;

// Cues of a VTT or SRT text: [{ debut, fin, lignes: [clean non-empty lines] }].
export function lireCues(texte) {
  const lignes = String(texte).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const cues = []; let cur = null; let ignorer = false;
  const fermer = () => { if (cur) cues.push(cur); cur = null; };
  for (const l of lignes) {
    const m = REGEX_TEMPS.exec(l);
    if (m && !ignorer) {
      // SRT: the numeric index line before the timing line was glued to the previous cue: drop it.
      if (cur && cur.brutes.length && /^\d+$/.test(cur.brutes[cur.brutes.length - 1].trim())) cur.brutes.pop();
      fermer();
      cur = { debut: enSecondes(m[1], m[2], m[3], m[4]), fin: enSecondes(m[5], m[6], m[7], m[8]), brutes: [] };
      continue;
    }
    if (l === '') { fermer(); ignorer = false; continue; } // a truly empty line ends the block (a lone space does not)
    if (!cur && /^(NOTE|STYLE|REGION)\b/.test(l)) { ignorer = true; continue; }
    if (cur) cur.brutes.push(l);
  }
  fermer();
  return cues.map((c) => ({ debut: c.debut, fin: c.fin, lignes: c.brutes.map(nettoyerLigne).filter(Boolean) })).sort((a, b) => a.debut - b.debut);
}

// Transcript segments [{ debut, texte }]. YouTube automatic subtitles repeat every line in 2 or 3 consecutive cues
// (rolling display): a line already emitted among the last few ones is dropped, the first appearance keeps its time.
export function construireSegments(cues, fenetre = 6) {
  const segments = []; const recents = [];
  for (const c of cues) {
    for (const ligne of c.lignes) {
      if (recents.includes(ligne)) continue;
      segments.push({ debut: Math.round(c.debut * 10) / 10, texte: ligne });
      recents.push(ligne);
      if (recents.length > fenetre) recents.shift();
    }
  }
  return segments;
}

// Groups short lines so that a timestamp appears about every `minSec` seconds (readable transcript, fewer tokens).
export function regrouper(segments, minSec = 8, maxCar = 240) {
  const groupes = [];
  for (const s of segments) {
    const g = groupes[groupes.length - 1];
    if (g && s.debut - g.debut < minSec && g.texte.length + s.texte.length < maxCar) g.texte += ` ${s.texte}`;
    else groupes.push({ debut: s.debut, texte: s.texte });
  }
  return groupes;
}

export function formaterTranscription(segments, duree = 0) {
  const long = Math.max(duree, ...segments.map((s) => s.debut), 0) >= 3600;
  return regrouper(segments).map((g) => `[${horodatage(g.debut, long)}] ${g.texte}`).join('\n') + (segments.length ? '\n' : '');
}

// A plain-text transcript supplied by the user: "[mm:ss] text" lines (or [h:mm:ss]); lines without a stamp are glued
// to the previous segment. Returns { segments, horodate }.
export function lireTexteHorodate(texte) {
  const segments = []; let horodate = false;
  for (const brute of String(texte).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')) {
    const l = brute.trim();
    if (!l) continue;
    const m = /^\[(?:(\d+):)?(\d{1,2}):(\d{2})\]\s*(.*)$/.exec(l);
    if (m) { horodate = true; if (m[4]) segments.push({ debut: enSecondes(m[1], m[2], m[3], 0), texte: m[4] }); }
    else if (segments.length) segments[segments.length - 1].texte += ` ${l}`;
    else segments.push({ debut: 0, texte: l });
  }
  return { segments, horodate };
}

// Reads a subtitle / transcript file (.vtt, .srt, .txt) into { segments, horodate }.
export function lireFichierTranscription(fichier) {
  const brut = fs.readFileSync(fichier, 'utf8');
  if (/\.txt$/i.test(fichier)) return lireTexteHorodate(brut);
  return { segments: construireSegments(lireCues(brut)), horodate: true };
}

// Spoken text of [a, b[ (seconds) from segments.
export function texteEntre(segments, a, b) {
  return segments.filter((s) => s.debut >= a && s.debut < b).map((s) => s.texte).join(' ');
}

export function chargerSegments(fichierJson) {
  const j = lireJSON(fichierJson);
  return Array.isArray(j?.segments) ? j.segments.filter((s) => s && Number.isFinite(s.debut) && typeof s.texte === 'string') : [];
}

// ---------------------------------------------------------------- frames and mosaics (pure helpers)
// Font for drawtext. The path is turned into the form ffmpeg filters expect: forward slashes, "\:" for the colon
// ("C\:/Windows/Fonts/arial.ttf"), the whole value in single quotes.
export function choisirPolice() {
  const candidats = [
    process.env.APPRENDRE_POLICE,
    process.platform === 'win32' ? `${process.env.WINDIR || 'C:\\Windows'}\\Fonts\\arial.ttf` : '',
    '/System/Library/Fonts/Supplemental/Arial.ttf', '/Library/Fonts/Arial.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/dejavu/DejaVuSans.ttf', '/usr/share/fonts/TTF/DejaVuSans.ttf',
  ];
  return candidats.find((p) => p && existe(p)) || '';
}
export const echapperChemin = (p) => String(p).replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, '');

// Times to add so that no stretch between two frames lasts more than `trou` seconds.
export function tempsAjouter(temps, duree, trou) {
  if (!trou || !(duree > 0)) return [];
  const t = [...temps].sort((a, b) => a - b);
  const fin = Math.max(0, duree - 0.5);
  const ajouts = [];
  for (let i = 0; i < t.length; i++) {
    const a = t[i]; const b = i + 1 < t.length ? t[i + 1] : fin;
    const n = Math.floor((b - a) / trou);
    for (let k = 1; k <= n; k++) { const x = a + (k * (b - a)) / (n + 1); if (x < fin) ajouts.push(Math.round(x * 100) / 100); }
  }
  return ajouts;
}

// `max` indexes spread evenly over [0, n-1] (first and last kept).
export function repartir(n, max) {
  if (n <= max) return Array.from({ length: n }, (_, i) => i);
  if (max === 1) return [0];
  return Array.from({ length: max }, (_, i) => Math.round((i * (n - 1)) / (max - 1)));
}

// Frames closer than `ecart` seconds form a burst (a fade, a scroll): only the LAST one of the burst is kept, it is the
// settled picture. The very first frame of the video is never replaced.
export function fusionnerRafales(frames, ecart) {
  if (!ecart) return frames;
  const res = []; let debut = 0;
  frames.forEach((f, i) => {
    if (i === 0) { res.push(f); return; }
    if (res.length > 1 && f.temps - debut < ecart) res[res.length - 1] = f;
    else { res.push(f); debut = f.temps; }
  });
  return res;
}
