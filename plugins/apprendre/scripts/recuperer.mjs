#!/usr/bin/env node
// apprendre plugin, step 1: fetch a video and its transcript into a working folder (no npm dependency).
//   recuperer.mjs <https youtube address | local video file>
//       [--dossier D] [--nom N] [--langue xx] [--hauteur 480] [--sans-video] [--transcription F.vtt|.srt|.txt] [--delai S]
// YouTube: yt-dlp (spawn, no shell) reads the metadata, downloads the subtitles (language of the video, then fr, then en;
// manual before automatic; vtt) and the video in low definition (480p at most). Local file: the .vtt / .srt next to it is used.
// Subtitles become a clean timestamped transcript (repeated lines of automatic subtitles removed). Without subtitles the
// script says so and asks for a transcript: it NEVER installs Whisper or anything else.
// Output: one JSON on stdout (the manifest + ok/message). Exit code: 0 ok, 1 failed, 2 bad arguments.
import fs from 'node:fs';
import path from 'node:path';
import {
  baseEntrainement, dormir, echec, ecrireJSON, EXTENSIONS_TRANSCRIPTION, EXTENSIONS_VIDEO, executer, exeFfmpeg, exeFfprobe, exeYtdlp,
  finErreur, formaterTranscription, lireArgs, lireFichierTranscription, msg, nomSur, outilPresent, validerDossier, validerFichier, validerSource,
} from './commun.mjs';

const SPEC = { dossier: 's', nom: 's', langue: 's', hauteur: 'i', 'sans-video': 'b', transcription: 's', delai: 'i' };
const BORNES = { hauteur: [144, 480], delai: [10, 7200] };
const REGEX_LANGUE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;
const LANGUES_3_VERS_2 = { eng: 'en', fre: 'fr', fra: 'fr', spa: 'es', deu: 'de', ger: 'de', ita: 'it', por: 'pt', nld: 'nl', dut: 'nl', rus: 'ru', jpn: 'ja', kor: 'ko', zho: 'zh', chi: 'zh' };
const base = (l) => String(l || '').toLowerCase().split('-')[0];
const unique = (t) => [...new Set(t)];
const nettoyerTitre = (t) => String(t ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);

const trouverFichier = (dossier, prefixe, extensions) => {
  let noms = [];
  try { noms = fs.readdirSync(dossier); } catch { return ''; }
  const n = noms.find((x) => x.toLowerCase().startsWith(`${prefixe}.`) && extensions.includes(path.extname(x).toLowerCase()));
  return n ? path.join(dossier, n) : '';
};

// ---------------------------------------------------------------- subtitle choice
// Order: language asked, language of the video, fr, en. For each one: manual subtitles, then automatic ones (the
// "-orig" track is the real speech recognition; the others are machine translations, flagged `traduit`).
function candidatsSousTitres(info, demandee) {
  const manuels = Object.keys(info.subtitles || {}).filter((k) => /^[A-Za-z0-9-]{2,24}$/.test(k));
  const autos = Object.keys(info.automatic_captions || {}).filter((k) => /^[A-Za-z0-9-]{2,24}$/.test(k));
  const orig = autos.find((k) => /-orig$/i.test(k));
  const langueVideo = base(info.language || (orig ? orig.replace(/-orig$/i, '') : ''));
  const ordre = unique([demandee && base(demandee), langueVideo, 'fr', 'en'].filter(Boolean));
  const res = [];
  for (const l of ordre) {
    const exact = (k) => k.toLowerCase() === l;
    for (const k of [...manuels.filter(exact), ...manuels.filter((k) => !exact(k) && base(k) === l)]) res.push({ cle: k, type: 'manuel', langue: l, traduit: false });
    const aut = [...autos.filter(exact), ...autos.filter((k) => k.toLowerCase() === `${l}-orig`), ...autos.filter((k) => base(k) === l)];
    for (const k of unique(aut)) res.push({ cle: k, type: 'auto', langue: l, traduit: !!langueVideo && l !== langueVideo });
  }
  const vus = new Set();
  return { langueVideo, candidats: res.filter((c) => { const id = `${c.type}:${c.cle}`; if (vus.has(id)) return false; vus.add(id); return true; }) };
}

// ---------------------------------------------------------------- transcript files
function ecrireTranscription(dossier, segments, meta, duree) {
  const txt = path.join(dossier, 'transcription.txt');
  const json = path.join(dossier, 'transcription.json');
  fs.writeFileSync(txt, formaterTranscription(segments, duree));
  ecrireJSON(json, { ...meta, segments });
  return { txt, json };
}

// ---------------------------------------------------------------- YouTube
async function depuisYouTube(src, o, dossierImpose) {
  const av = [];
  if (!(await outilPresent(exeYtdlp()))) return { echec: echec('ytdlp-introuvable'), code: 1 };
  if (!o['sans-video'] && !(await outilPresent(exeFfmpeg(), '-version'))) return { echec: echec('ffmpeg-introuvable'), code: 1 };
  const commun = ['--no-playlist', '--no-warnings', '--no-color'];
  const delai = o.delai || 900;

  const meta = await executer(exeYtdlp(), ['--dump-single-json', '--skip-download', ...commun, '--', src.url], { delai: Math.min(delai, 120) });
  if (meta.absent) return { echec: echec('ytdlp-introuvable'), code: 1 };
  let info = null;
  try { info = JSON.parse(meta.stdout); } catch { /* handled below */ }
  if (meta.code !== 0 || !info || typeof info !== 'object') return { echec: echec('metadonnees', finErreur(meta.stderr) || 'no answer'), code: 1 };

  const titre = nettoyerTitre(info.title) || src.id;
  const dossier = dossierImpose || path.join(baseEntrainement(), nomSur(o.nom || titre, src.id));
  fs.mkdirSync(dossier, { recursive: true });
  const duree = Number(info.duration) > 0 ? Math.round(Number(info.duration)) : 0;

  // Transcript: given by the user, otherwise the subtitles.
  let transcription = null;
  const { langueVideo, candidats } = candidatsSousTitres(info, o.langue);
  if (o.transcription) {
    const f = validerFichier(o.transcription, EXTENSIONS_TRANSCRIPTION);
    if (!f.ok) return { echec: f, code: 1 };
    transcription = { ...lireFichierTranscription(f.chemin), type: 'fourni', langue: langueVideo || base(o.langue) || '', fichier: f.chemin, traduit: false };
    if (!transcription.horodate) av.push(msg('transcription-sans-horodatage'));
  } else {
    const erreurs = [];
    for (const c of candidats) {
      const r = await executer(exeYtdlp(), [
        '--skip-download', c.type === 'manuel' ? '--write-subs' : '--write-auto-subs', '--sub-langs', c.cle, '--sub-format', 'vtt',
        ...commun, '-o', path.join(dossier, 'sous-titres.%(ext)s'), '--', src.url,
      ], { delai });
      const fichier = trouverFichier(dossier, `sous-titres.${c.cle.toLowerCase()}`, ['.vtt']);
      if (!fichier) { erreurs.push(finErreur(r.stderr, 120)); continue; }
      const lu = lireFichierTranscription(fichier);
      if (!lu.segments.length) { erreurs.push('empty'); continue; }
      transcription = { ...lu, type: c.type, langue: c.langue, fichier, traduit: c.traduit };
      if (c.traduit) av.push(msg('sous-titres-traduits', c.cle, langueVideo));
      break;
    }
  }

  // Video in low definition.
  let video = '';
  if (!o['sans-video']) {
    video = trouverFichier(dossier, 'video', EXTENSIONS_VIDEO);
    if (!video) {
      const h = o.hauteur || 480;
      const args = [
        '-f', `bv*[height<=${h}]+ba/b[height<=${h}]/worst`, '--merge-output-format', 'mp4', '--no-mtime',
        ...commun, '-o', path.join(dossier, 'video.%(ext)s'), '--', src.url,
      ];
      // YouTube sometimes answers a transient 403 / 5xx on the media: one more try before giving up.
      let r = await executer(exeYtdlp(), args, { delai });
      video = trouverFichier(dossier, 'video', EXTENSIONS_VIDEO);
      if (!video && /HTTP Error (403|5\d\d)\b/.test(r.stderr)) { await dormir(3000); r = await executer(exeYtdlp(), args, { delai }); video = trouverFichier(dossier, 'video', EXTENSIONS_VIDEO); }
      if (!video) return { echec: echec('video-echec', finErreur(r.stderr) || (r.coupe ? 'timeout' : `code ${r.code}`)), code: 1 };
    }
  }
  return {
    dossier, titre, duree, langue: langueVideo || base(o.langue) || '', transcription, video, avertissements: av,
    source: { type: 'youtube', url: src.url, id: src.id },
  };
}

// ---------------------------------------------------------------- local file
const LANGUES_PREFEREES = (l, v) => unique([l && base(l), v, 'fr', 'en'].filter(Boolean));

async function depuisFichier(src, o, dossierImpose) {
  const av = [];
  if (!(await outilPresent(exeFfprobe(), '-version'))) return { echec: echec('ffmpeg-introuvable'), code: 1 };
  const sonde = await executer(exeFfprobe(), ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', src.chemin], { delai: 60 });
  let j = null;
  try { j = JSON.parse(sonde.stdout); } catch { /* handled below */ }
  if (sonde.code !== 0 || !j) return { echec: echec('fichier-type', path.basename(src.chemin), EXTENSIONS_VIDEO.join(' ')), code: 1 };
  const duree = Number(j.format?.duration) > 0 ? Math.round(Number(j.format.duration)) : 0;
  const titre = nettoyerTitre(j.format?.tags?.title || j.format?.tags?.TITLE) || path.basename(src.chemin, path.extname(src.chemin));
  const l3 = String((j.streams || []).map((s) => s.tags?.language).find((l) => l && l !== 'und') || '').toLowerCase();
  const langueVideo = base(o.langue) || LANGUES_3_VERS_2[l3] || (l3.length === 2 ? l3 : '');
  const dossier = dossierImpose || path.join(baseEntrainement(), nomSur(o.nom || path.basename(src.chemin, path.extname(src.chemin))));
  fs.mkdirSync(dossier, { recursive: true });

  let transcription = null;
  if (o.transcription) {
    const f = validerFichier(o.transcription, EXTENSIONS_TRANSCRIPTION);
    if (!f.ok) return { echec: f, code: 1 };
    transcription = { ...lireFichierTranscription(f.chemin), type: 'fourni', langue: langueVideo, fichier: f.chemin, traduit: false };
    if (!transcription.horodate) av.push(msg('transcription-sans-horodatage'));
  } else {
    // <name>.vtt, <name>.fr.vtt, <name>.srt ... next to the video; the preferred language first, .vtt before .srt.
    const dir = path.dirname(src.chemin);
    const nomBase = path.basename(src.chemin, path.extname(src.chemin)).toLowerCase();
    let noms = [];
    try { noms = fs.readdirSync(dir); } catch { /* ignore */ }
    const trouves = [];
    for (const n of noms) {
      const m = /^(.*?)(?:\.([a-z]{2,3}(?:-[a-z0-9]{2,8})?))?\.(vtt|srt)$/i.exec(n);
      if (m && m[1].toLowerCase() === nomBase) trouves.push({ nom: n, langue: m[2] ? base(m[2]) : '', ext: m[3].toLowerCase() });
    }
    const ordre = LANGUES_PREFEREES(o.langue, langueVideo);
    const rang = (t) => (ordre.includes(t.langue) ? ordre.indexOf(t.langue) : t.langue === '' ? ordre.length : ordre.length + 1) * 2 + (t.ext === 'vtt' ? 0 : 1);
    trouves.sort((a, b) => rang(a) - rang(b));
    for (const t of trouves) {
      const copie = path.join(dossier, `sous-titres${t.langue ? `.${t.langue}` : ''}.${t.ext}`);
      fs.copyFileSync(path.join(dir, t.nom), copie);
      const lu = lireFichierTranscription(copie);
      if (!lu.segments.length) continue;
      transcription = { ...lu, type: 'local', langue: t.langue || langueVideo, fichier: copie, traduit: false };
      break;
    }
  }
  return { dossier, titre, duree, langue: langueVideo, transcription, video: src.chemin, avertissements: av, source: { type: 'local', chemin: src.chemin } };
}

// ---------------------------------------------------------------- main
async function cmdRecuperer(o) {
  if (o._.length !== 1) return { sortie: { ok: false, code: 'args', message: msg('args', '<youtube https address | video file>') }, code: 2 };
  if (o.langue && !REGEX_LANGUE.test(o.langue)) return { sortie: { ok: false, code: 'args', message: msg('args', `--langue ${o.langue}`) }, code: 2 };
  const src = validerSource(o._[0]);
  if (!src.ok) return { sortie: src, code: 1 };
  let dossierImpose = '';
  if (o.dossier) {
    const d = validerDossier(o.dossier);
    if (!d.ok) return { sortie: d, code: 1 };
    dossierImpose = d.chemin;
  }
  const r = src.type === 'youtube' ? await depuisYouTube(src, o, dossierImpose) : await depuisFichier(src, o, dossierImpose);
  if (r.echec) return { sortie: r.echec, code: r.code };

  const av = [...r.avertissements];
  const t = r.transcription;
  let fichiers = { video: r.video || null, sousTitres: t?.fichier || null, transcriptionTxt: null, transcriptionJson: null, manifeste: path.join(r.dossier, 'manifeste.json') };
  if (t) {
    const ecrits = ecrireTranscription(r.dossier, t.segments, { langue: t.langue, type: t.type, titre: r.titre }, r.duree);
    fichiers = { ...fichiers, transcriptionTxt: ecrits.txt, transcriptionJson: ecrits.json };
  } else {
    av.push(msg('sans-soustitres'));
  }
  if (r.duree > 1800) av.push(msg('video-longue', Math.round(r.duree / 60)));
  const manifeste = {
    version: 1,
    creeLe: new Date().toISOString(),
    source: r.source,
    titre: r.titre,
    duree: r.duree,
    langue: r.langue,
    dossier: r.dossier,
    fichiers,
    sousTitres: t ? { type: t.type, langue: t.langue, traduit: t.traduit, fichier: t.fichier } : null,
    transcription: t ? { segments: t.segments.length, caracteres: t.segments.reduce((n, s) => n + s.texte.length, 0), horodate: t.horodate } : null,
    sansTranscription: !t,
    avertissements: av,
  };
  ecrireJSON(fichiers.manifeste, manifeste);
  return { sortie: { ok: true, message: msg('termine-recuperer', r.dossier), ...manifeste }, code: 0 };
}

async function main() {
  const { o, erreur } = lireArgs(SPEC, BORNES, process.argv.slice(2), 1);
  if (erreur) { console.log(JSON.stringify({ ok: false, code: 'args', message: msg('args', erreur) })); return 2; }
  let r;
  try { r = await cmdRecuperer(o); } catch (e) {
    r = { sortie: { ok: false, code: 'interne', message: msg('interne', String(e?.message || e).slice(0, 300)) }, code: 1 };
  }
  console.log(JSON.stringify(r.sortie, null, 2));
  return r.code;
}

process.exitCode = await main();
