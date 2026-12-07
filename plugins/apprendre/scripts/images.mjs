#!/usr/bin/env node
// apprendre plugin, step 2: key frames of the video, packed into timestamped MOSAICS (no npm dependency).
//   images.mjs <working folder | manifeste.json> [--video F] [--seuil 0.08] [--max 36] [--grille 3x3] [--vignette 512]
//       [--doublon 2.5] [--trou 45] [--ecart 1] [--sans-horodatage] [--texte-max 1500]
// ffmpeg picks the frames where the picture changes (scene detection, threshold --seuil, ceiling --max), fills the long
// quiet stretches (one frame at least every --trou seconds, 0 = off), merges bursts (frames closer than --ecart seconds: only the last, settled one is kept), drops near-duplicates (--doublon = mean pixel
// difference below which two frames count as the same), then packs the frames into mosaics (3x3 by default): one image
// read costs about 1 500 tokens whatever it contains, so 9 frames per image divides the cost by about 9.
// Each thumbnail carries its timestamp burned in (drawtext) when ffmpeg and a font allow it; otherwise the file name and
// the JSON index carry it. The index lists, for every mosaic, the timestamps of its thumbnails and the spoken text
// (from the transcript) aligned on each thumbnail. Output: one JSON summary on stdout. Exit code: 0 ok, 1 failed, 2 bad args.
import fs from 'node:fs';
import path from 'node:path';
import {
  chargerSegments, choisirPolice, echapperChemin, echec, ecrireJSON, executer, exeFfmpeg, exeFfprobe, existe, finErreur, fusionnerRafales, horodatage, horodatageFichier, lireArgs,
  lireJSON, msg, outilPresent, repartir, tempsAjouter, texteEntre, validerFichier, EXTENSIONS_VIDEO,
} from './commun.mjs';

const SPEC = { video: 's', seuil: 'n', max: 'i', grille: 's', vignette: 'i', doublon: 'n', trou: 'i', ecart: 'n', 'sans-horodatage': 'b', 'texte-max': 'i' };
const BORNES = { seuil: [0.005, 0.9], max: [1, 300], vignette: [160, 960], doublon: [0, 100], trou: [0, 7200], ecart: [0, 60], 'texte-max': [100, 20000] };
const PLAFOND_CANDIDATES = 1200; // frames written by one scene-detection pass, at most
const COUT_IMAGE = 1500; // tokens for one image read (rough figure)

// ---------------------------------------------------------------- small helpers
async function parallele(items, n, fn) {
  const res = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; res[k] = await fn(items[k], k); }
  }));
  return res;
}
const pair = (n, w = 3) => String(n).padStart(w, '0');
const viderDossier = (d, regex) => { try { for (const n of fs.readdirSync(d)) if (regex.test(n)) fs.rmSync(path.join(d, n), { force: true }); } catch { /* ignore */ } };
const nettoyer = (d) => { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* ignore */ } };

// ---------------------------------------------------------------- probe, extraction, fingerprints
async function sonder(video) {
  const r = await executer(exeFfprobe(), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', video], { delai: 60 });
  let j = null; try { j = JSON.parse(r.stdout); } catch { /* handled by caller */ }
  const s = j?.streams?.[0];
  if (r.code !== 0 || !s?.width || !s?.height) return null;
  return { largeur: s.width, hauteur: s.height, duree: Number(j.format?.duration) || 0 };
}

// Runs ffmpeg; if this build refuses -fps_mode (ffmpeg < 5.1) retries with the old -vsync flag.
async function ffmpeg(args, opts = {}) {
  const base = ['-hide_banner', '-nostats', '-y'];
  let r = await executer(exeFfmpeg(), [...base, ...args], opts);
  if (r.code !== 0 && /Unrecognized option 'fps_mode'/.test(r.stderr)) {
    const i = args.indexOf('-fps_mode');
    const ancien = [...args]; ancien.splice(i, 2, '-vsync', 'passthrough');
    r = await executer(exeFfmpeg(), [...base, ...ancien], opts);
  }
  return r;
}

// Frames at scene changes (the first frame always included): [{ temps, fichier }] sorted by time.
async function imagesDeScenes(video, seuil, dossier, largeur) {
  nettoyer(dossier); fs.mkdirSync(dossier, { recursive: true });
  const r = await ffmpeg([
    '-loglevel', 'info', '-i', video, '-an', '-sn',
    '-vf', `select='eq(n,0)+gt(scene,${seuil})',showinfo,scale='min(${largeur},iw)':-2`,
    '-fps_mode', 'passthrough', '-q:v', '3', '-frames:v', String(PLAFOND_CANDIDATES), path.join(dossier, 'c%04d.jpg'),
  ], { delai: 1800, max: 64 * 1024 * 1024 });
  const temps = [...r.stderr.matchAll(/pts_time:\s*(-?[0-9.]+)/g)].map((m) => Math.max(0, Number(m[1])));
  const fichiers = fs.readdirSync(dossier).filter((n) => /^c\d+\.jpg$/.test(n)).sort();
  if (r.code !== 0 && !fichiers.length) return { erreur: finErreur(r.stderr) };
  const n = Math.min(temps.length, fichiers.length);
  return { frames: Array.from({ length: n }, (_, i) => ({ temps: temps[i], fichier: path.join(dossier, fichiers[i]) })) };
}

async function imageA(video, t, fichier, largeur) {
  const r = await ffmpeg(['-loglevel', 'error', '-ss', String(t), '-i', video, '-an', '-sn', '-frames:v', '1', '-vf', `scale='min(${largeur},iw)':-2`, '-q:v', '3', '-update', '1', fichier], { delai: 120 });
  return r.code === 0 && existe(fichier);
}

// 64x36 grey thumbnail as raw bytes: cheap fingerprint of a frame.
async function empreinte(fichier) {
  const r = await ffmpeg(['-loglevel', 'error', '-i', fichier, '-vf', 'scale=64:36:flags=area,format=gray', '-frames:v', '1', '-f', 'rawvideo', '-'], { delai: 60, binaire: true });
  return r.code === 0 && r.buffer.length === 64 * 36 ? r.buffer : null;
}
const difference = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

// ---------------------------------------------------------------- mosaics
async function drawtextDisponible() {
  const r = await executer(exeFfmpeg(), ['-hide_banner', '-filters'], { delai: 30, max: 2 * 1024 * 1024 });
  return /\bdrawtext\b/.test(r.stdout);
}

function filtreMosaique(lot, o) {
  const f = [`scale=${o.largeur}:${o.hauteur}`];
  if (o.incruster) {
    const taille = Math.max(14, Math.round(o.hauteur / 11));
    const police = o.police ? `fontfile='${echapperChemin(o.police)}':` : '';
    lot.forEach((im, i) => {
      f.push(`drawtext=${police}text='${im.n}  ${horodatage(im.temps).replace(/:/g, '\\:')}':fontsize=${taille}:fontcolor=yellow:x=8:y=8:box=1:boxcolor=black@0.65:boxborderw=5:enable='eq(n,${i})'`);
    });
  }
  f.push(`tile=${o.colonnes}x${o.lignes}:padding=4:margin=2:color=black`);
  return f.join(',');
}

async function fabriquerMosaique(lot, sortie, o, tmp) {
  nettoyer(tmp); fs.mkdirSync(tmp, { recursive: true });
  lot.forEach((im, i) => fs.copyFileSync(im.chemin, path.join(tmp, `${pair(i + 1)}.jpg`)));
  const lancer = (incruster) => ffmpeg(['-loglevel', 'error', '-framerate', '1', '-i', path.join(tmp, '%03d.jpg'), '-vf', filtreMosaique(lot, { ...o, incruster }), '-frames:v', '1', '-q:v', '3', '-update', '1', sortie], { delai: 300 });
  let incruste = o.incruster;
  let r = await lancer(incruste);
  if (r.code !== 0 && incruste) { incruste = false; r = await lancer(false); } // drawtext or font refused: plain mosaic
  nettoyer(tmp);
  if (r.code !== 0 || !existe(sortie)) return { erreur: finErreur(r.stderr) };
  return { incruste };
}

// ---------------------------------------------------------------- main
async function cmdImages(o) {
  if (o._.length !== 1) return { sortie: { ok: false, code: 'args', message: msg('args', '<working folder | manifeste.json>') }, code: 2 };
  const m = /^(\d{1,2})x(\d{1,2})$/.exec(o.grille || '3x3');
  const colonnes = m ? Number(m[1]) : 0; const lignes = m ? Number(m[2]) : 0;
  if (!m || colonnes < 1 || lignes < 1 || colonnes > 6 || lignes > 6) return { sortie: { ok: false, code: 'args', message: msg('args', `--grille ${o.grille} (1x1 .. 6x6)`) }, code: 2 };

  if (!(await outilPresent(exeFfmpeg(), '-version')) || !(await outilPresent(exeFfprobe(), '-version'))) return { sortie: echec('ffmpeg-introuvable'), code: 1 };

  // Working folder, manifest, video and transcript.
  let cible = path.resolve(o._[0]);
  if (/\.json$/i.test(cible)) cible = path.dirname(cible);
  const fichierManifeste = path.join(cible, 'manifeste.json');
  const manifeste = lireJSON(fichierManifeste);
  if (!manifeste && !o.video) return { sortie: echec('manifeste-introuvable', fichierManifeste), code: 1 };
  const dossier = cible;
  const absolu = (p) => (p ? (path.isAbsolute(p) ? p : path.join(dossier, p)) : '');
  const brutVideo = o.video || absolu(manifeste?.fichiers?.video);
  if (!brutVideo) return { sortie: echec('sans-video-fichier'), code: 1 };
  const v = validerFichier(brutVideo, EXTENSIONS_VIDEO);
  if (!v.ok) return { sortie: v, code: 1 };
  const video = v.chemin;
  const segments = chargerSegments(absolu(manifeste?.fichiers?.transcriptionJson) || path.join(dossier, 'transcription.json'));

  const sonde = await sonder(video);
  if (!sonde) return { sortie: echec('ffmpeg-echec', 'ffprobe'), code: 1 };
  const duree = sonde.duree || Number(manifeste?.duree) || 0;

  const max = o.max ?? colonnes * lignes * 4;
  const doublon = o.doublon ?? 2.5;
  const trou = o.trou ?? 45;
  const ecart = o.ecart ?? 1;
  const largeurVignette = Math.round((o.vignette ?? 512) / 2) * 2;
  const hauteurVignette = Math.max(2, Math.round((largeurVignette * sonde.hauteur) / sonde.largeur / 2) * 2);
  const largeurImage = Math.min(sonde.largeur, 1280);
  const tmpImages = path.join(dossier, '.tmp-images');
  const dirImages = path.join(dossier, 'images');
  const dirMosaiques = path.join(dossier, 'mosaiques');
  const avertissements = [];

  try {
    // 1. scene changes, with a threshold that rises by itself when far too many frames come out
    let seuil = o.seuil ?? 0.08;
    let candidates = [];
    for (let essai = 0; essai < 5; essai++) {
      const r = await imagesDeScenes(video, seuil, tmpImages, largeurImage);
      if (r.erreur !== undefined) return { sortie: echec('ffmpeg-echec', r.erreur), code: 1 };
      candidates = r.frames;
      if (candidates.length <= 4 * max || seuil >= 0.9) break;
      seuil = Math.min(0.9, Math.round(seuil * 1.7 * 1000) / 1000);
    }
    const nbScenes = candidates.length;
    // 2. fill the long quiet stretches
    const ajouts = tempsAjouter(candidates.map((c) => c.temps), duree, trou);
    const supplementaires = await parallele(ajouts, 4, async (t, i) => {
      const f = path.join(tmpImages, `g${pair(i, 4)}.jpg`);
      return (await imageA(video, t, f, largeurImage)) ? { temps: t, fichier: f } : null;
    });
    const tous = [...candidates, ...supplementaires.filter(Boolean)].sort((a, b) => a.temps - b.temps);
    if (!tous.length) return { sortie: echec('images-aucune'), code: 1 };

    // 3. bursts, then near-duplicates: a frame is dropped when it differs too little from the last frame kept
    const rafales = fusionnerRafales(tous, ecart);
    const empreintes = await parallele(rafales, 4, (f) => empreinte(f.fichier));
    const gardes = [];
    let derniere = null;
    rafales.forEach((f, i) => {
      const e = empreintes[i];
      if (!gardes.length || !e || !derniere || difference(e, derniere) >= doublon) { gardes.push(f); derniere = e; }
    });
    // 4. ceiling
    const retenues = repartir(gardes.length, max).map((i) => gardes[i]);

    // 5. final files, numbered in time order
    fs.mkdirSync(dirImages, { recursive: true }); fs.mkdirSync(dirMosaiques, { recursive: true });
    viderDossier(dirImages, /^f\d+_.*\.jpg$/); viderDossier(dirMosaiques, /^mosaique-.*\.jpg$/);
    const images = retenues.map((f, i) => {
      const n = i + 1;
      const chemin = path.join(dirImages, `f${pair(n)}_${horodatageFichier(f.temps)}.jpg`);
      fs.copyFileSync(f.fichier, chemin);
      return { n, temps: Math.round(f.temps * 10) / 10, horodatage: horodatage(f.temps, duree >= 3600), chemin };
    });

    // 6. mosaics
    const parLot = colonnes * lignes;
    let incruster = !o['sans-horodatage'] && (await drawtextDisponible());
    const police = choisirPolice();
    const mosaiques = [];
    for (let k = 0; k * parLot < images.length; k++) {
      const lot = images.slice(k * parLot, (k + 1) * parLot);
      const nom = `mosaique-${pair(k + 1, 2)}_${horodatageFichier(lot[0].temps)}-${horodatageFichier(lot[lot.length - 1].temps)}.jpg`;
      const sortie = path.join(dirMosaiques, nom);
      const r = await fabriquerMosaique(lot, sortie, { colonnes, lignes, largeur: largeurVignette, hauteur: hauteurVignette, incruster, police }, path.join(dossier, '.tmp-lot'));
      if (r.erreur !== undefined) return { sortie: echec('ffmpeg-echec', r.erreur), code: 1 };
      if (incruster && !r.incruste) incruster = false;
      mosaiques.push({ numero: k + 1, fichier: sortie, debut: lot[0].temps, fin: lot[lot.length - 1].temps, lot });
    }
    if (!incruster) avertissements.push(msg('sans-incrustation'));

    // 7. index: thumbnails of each mosaic + spoken text aligned on each thumbnail
    const texteMax = o['texte-max'] ?? 1500;
    const debuts = images.map((im) => im.temps);
    const vignetteDe = (im, pos) => {
      const a = im.n === 1 ? -Infinity : im.temps;
      const b = im.n === images.length ? Infinity : debuts[im.n];
      let texte = texteEntre(segments, a, b);
      const tronque = texte.length > texteMax;
      if (tronque) texte = `${texte.slice(0, texteMax)} [...]`;
      return {
        n: im.n, temps: im.temps, horodatage: im.horodatage, fichier: im.chemin, ligne: Math.floor(pos / colonnes) + 1, colonne: (pos % colonnes) + 1,
        parle: { de: Number.isFinite(a) ? a : 0, jusqua: Number.isFinite(b) ? b : duree }, texte, ...(tronque && { texteTronque: true }),
      };
    };
    const index = {
      version: 1,
      creeLe: new Date().toISOString(),
      video, duree,
      parametres: { seuil, max, grille: { colonnes, lignes }, vignette: { largeur: largeurVignette, hauteur: hauteurVignette }, doublon, trou, ecart },
      horodatageIncruste: incruster,
      transcription: segments.length > 0,
      stats: {
        imagesDeScenes: nbScenes, imagesAjoutees: supplementaires.filter(Boolean).length, apresRafales: rafales.length, apresDoublons: gardes.length, retenues: images.length,
        mosaiques: mosaiques.length, jetonsLectureEstimes: mosaiques.length * COUT_IMAGE, jetonsSiImagesSeules: images.length * COUT_IMAGE,
      },
      mosaiques: mosaiques.map((mo) => ({
        numero: mo.numero, fichier: mo.fichier, debut: mo.debut, fin: mo.fin, vignettes: mo.lot.map((im, pos) => vignetteDe(im, pos)),
      })),
    };
    const fichierIndex = path.join(dossier, 'index-images.json');
    ecrireJSON(fichierIndex, index);
    if (!segments.length) avertissements.push(msg('index-sans-texte'));
    return {
      sortie: {
        ok: true, index: fichierIndex, dossierMosaiques: dirMosaiques, dossierImages: dirImages, horodatageIncruste: incruster, stats: index.stats,
        mosaiques: index.mosaiques.map((mo) => ({ fichier: mo.fichier, debut: horodatage(mo.debut), fin: horodatage(mo.fin), vignettes: mo.vignettes.length })),
        avertissements,
      },
      code: 0,
    };
  } finally {
    nettoyer(tmpImages); nettoyer(path.join(dossier, '.tmp-lot'));
  }
}

async function main() {
  const { o, erreur } = lireArgs(SPEC, BORNES, process.argv.slice(2), 1);
  if (erreur) { console.log(JSON.stringify({ ok: false, code: 'args', message: msg('args', erreur) })); return 2; }
  let r;
  try { r = await cmdImages(o); } catch (e) {
    r = { sortie: { ok: false, code: 'interne', message: msg('interne', String(e?.message || e).slice(0, 300)) }, code: 1 };
  }
  console.log(JSON.stringify(r.sortie, null, 2));
  return r.code;
}

process.exitCode = await main();
