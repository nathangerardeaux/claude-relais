// Core of learn2skills: pure functions, Node 18+, node: imports only, no network.
//   - extraire(): compact version of one or more conversation logs (no big tool results), secrets masked;
//   - inventaire(): the skills already available (user, claude.ai account, project, plugins, marketplaces);
//   - estimerTokens() / coutSkill(): rough token cost of a skill (in the skills list, and when it is used);
//   - ecrireSkills(): validated creation of SKILL.md files, NEVER overwriting an existing skill.
// This file is the single source: tableau/coeur-skills.mjs is a copy (the dashboard cannot import plugin
// code, it is data), and tableau/tester.mjs checks that both are identical. Edit here, then copy.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

export const dossierClaude = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

export const LIMITES = { corps: 20000, description: 1024, skills: 12, extrait: 240000 };
export const NOM_VALIDE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// ------------------------------------------------------------------ secrets and personal data
const SECRETS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bAKIA[0-9A-Z]{16}\b/, /\bgh[pousr]_[A-Za-z0-9]{36,}\b/, /\bgithub_pat_[A-Za-z0-9_]{22,}/,
  /\bsk-[A-Za-z0-9_-]{20,}/, /\bxox[abprs]-[A-Za-z0-9-]{10,}/, /\bAIza[0-9A-Za-z_-]{35}\b/, /\bBearer\s+[A-Za-z0-9._~+/-]{20,}/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  /\b(?:password|passwd|pwd|mot de passe|secret|token|api[_-]?key)\s*[:=]\s*["']?[^\s"']{6,}/i,
];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const EMAIL_NEUTRE = /@(?:example\.(?:com|org|net)|users\.noreply\.github\.com)$/i;
const CHEMIN_PERSO = [/[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"']+/i, /\/home\/[a-z_][\w.-]*\//, /\/Users\/[^/\s"']+\//];
const HOME = () => os.homedir();

export const contientSecret = (s) => SECRETS.some((re) => re.test(String(s || '')));
export function donneeSensible(s) {
  const t = String(s || '');
  if (contientSecret(t)) return 'secret';
  if ((t.match(EMAIL) || []).some((m) => !EMAIL_NEUTRE.test(m))) return 'email';
  const h = HOME();
  if (h && h.length > 4 && (t.includes(h) || t.includes(h.replace(/\\/g, '/')))) return 'chemin';
  if (CHEMIN_PERSO.some((re) => re.test(t))) return 'chemin';
  return null;
}
// Text sent to a model or written in a file of excerpts: secrets, e-mails and the home folder masked.
export function masquer(texte) {
  let t = String(texte ?? '');
  for (const re of SECRETS) t = t.replace(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`), '[secret masqué]');
  t = t.replace(EMAIL, (m) => (EMAIL_NEUTRE.test(m) ? m : '[e-mail]'));
  const h = HOME();
  if (h && h.length > 4) t = t.split(h).join('~').split(h.replace(/\\/g, '/')).join('~');
  return t;
}

// ------------------------------------------------------------------ small helpers
const lireTexte = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const lireJSON = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const sousDossiers = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((x) => x.isDirectory() || x.isSymbolicLink()).map((x) => x.name); } catch { return []; } };
const unePhrase = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

export function racineGit(dir) {
  let d = path.resolve(String(dir || ''));
  for (let i = 0; i < 64; i++) {
    try { if (fs.existsSync(path.join(d, '.git'))) return d; } catch { return null; }
    const p = path.dirname(d);
    if (p === d) return null;
    d = p;
  }
  return null;
}
const estDossier = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

// name / description of a SKILL.md (simple YAML: `key: value`, quotes, and `>` / `|` block scalars).
export function lireFrontmatter(texte) {
  const m = /^﻿?---\r?\n([\s\S]*?)\r?\n---/.exec(String(texte || ''));
  const r = {};
  if (!m) return r;
  const lignes = m[1].split(/\r?\n/);
  for (let i = 0; i < lignes.length; i++) {
    const k = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(lignes[i]);
    if (!k) continue;
    let v = k[2].trim();
    if (/^[>|][+-]?$/.test(v)) {
      const bloc = [];
      while (i + 1 < lignes.length && (/^\s+/.test(lignes[i + 1]) || lignes[i + 1] === '')) bloc.push(lignes[++i].trim());
      v = bloc.join(' ');
    } else if (/^".*"$/.test(v)) { try { v = JSON.parse(v); } catch { v = v.slice(1, -1); } } // written by scalaireYaml
    else if (/^'.*'$/.test(v)) v = v.slice(1, -1);
    r[k[1]] = unePhrase(v);
  }
  return r;
}

// ------------------------------------------------------------------ inventory of existing skills
function skillsDans(dossier, source, extra = {}) {
  const res = [];
  for (const n of sousDossiers(dossier)) {
    const f = path.join(dossier, n, 'SKILL.md');
    const txt = lireTexte(f);
    if (txt === null) continue;
    const fm = lireFrontmatter(txt);
    res.push({ nom: fm.name || n, description: (fm.description || '').slice(0, 400), emplacement: f, source, ...extra });
  }
  return res;
}

// [{ nom, description, emplacement, source }], source = "global" | "compte" | "projet" | "plugin:<id>" | "marketplace:<name>".
// "compte" = the skills of the claude.ai account, synced to <config>/skills/synced/<bucket>/ (local files, no network):
// same rule as the dashboard's Commands tab (tableau/commandes.mjs): the bucket whose manifest.json has the newest lastUpdated.
export function inventaire({ cwd, config } = {}) {
  const cfg = config || dossierClaude();
  const res = [];
  // User skills, and plugin copies made by the relais installer (<config>/skills/<plugin>/skills/*).
  const racineUser = path.join(cfg, 'skills');
  res.push(...skillsDans(racineUser, 'global'));
  for (const n of sousDossiers(racineUser)) {
    const man = lireJSON(path.join(racineUser, n, '.claude-plugin', 'plugin.json'));
    if (man) res.push(...skillsDans(path.join(racineUser, n, 'skills'), `plugin:${man.name || n}@skills-dir`));
  }
  const synced = path.join(racineUser, 'synced');
  const seau = sousDossiers(synced).map((d) => ({ d, t: Number(lireJSON(path.join(synced, d, 'manifest.json'))?.lastUpdated) || 0 }))
    .filter((x) => x.t).sort((a, b) => b.t - a.t)[0];
  if (seau) res.push(...skillsDans(path.join(synced, seau.d), 'compte'));
  // Project skills: the working folder and the git root.
  if (cwd && estDossier(cwd)) {
    const vus = new Set();
    for (const base of [cwd, racineGit(cwd)].filter(Boolean)) {
      const d = path.join(path.resolve(base), '.claude', 'skills');
      if (vus.has(d.toLowerCase())) continue;
      vus.add(d.toLowerCase());
      res.push(...skillsDans(d, 'projet'));
    }
  }
  // Installed plugins.
  const inst = lireJSON(path.join(cfg, 'plugins', 'installed_plugins.json'));
  for (const [id, liste] of Object.entries(inst?.plugins || {})) {
    for (const e of Array.isArray(liste) ? liste : []) {
      if (typeof e?.installPath === 'string') res.push(...skillsDans(path.join(e.installPath, 'skills'), `plugin:${id}`));
    }
  }
  // Marketplaces (not necessarily installed, but known: avoids proposing what one click already gives).
  const mk = path.join(cfg, 'plugins', 'marketplaces');
  for (const m of sousDossiers(mk)) {
    res.push(...skillsDans(path.join(mk, m, 'skills'), `marketplace:${m}`));
    for (const sous of ['plugins', 'external_plugins']) {
      for (const p of sousDossiers(path.join(mk, m, sous))) res.push(...skillsDans(path.join(mk, m, sous, p, 'skills'), `marketplace:${m}/${p}`));
    }
  }
  const vus = new Set();
  return res.filter((s) => { const c = path.resolve(s.emplacement).toLowerCase(); if (vus.has(c)) return false; vus.add(c); return true; });
}

// ------------------------------------------------------------------ which conversation
// { fichier, methode } or null. transcript = explicit path; session = id; else the newest log of the folder.
export function trouverTranscript({ transcript, session, cwd, config } = {}) {
  const cfg = config || dossierClaude();
  const projets = path.join(cfg, 'projects');
  if (transcript) {
    const f = path.resolve(String(transcript));
    return /\.jsonl$/i.test(f) && fs.existsSync(f) ? { fichier: f, methode: 'transcript' } : null;
  }
  const sid = String(session || process.env.CLAUDE_SESSION_ID || '').replace(/[^\w-]/g, '');
  if (sid) {
    for (const d of sousDossiers(projets)) {
      const f = path.join(projets, d, `${sid}.jsonl`);
      if (fs.existsSync(f)) return { fichier: f, methode: 'session' };
    }
  }
  if (cwd) {
    const slug = String(cwd).replace(/[^a-zA-Z0-9]/g, '-');
    const d = sousDossiers(projets).find((n) => n.toLowerCase() === slug.toLowerCase());
    if (d) {
      let meilleur = null;
      for (const n of fs.readdirSync(path.join(projets, d))) {
        if (!n.endsWith('.jsonl')) continue;
        const f = path.join(projets, d, n);
        const m = fs.statSync(f).mtimeMs;
        if (!meilleur || m > meilleur.m) meilleur = { f, m };
      }
      if (meilleur) return { fichier: meilleur.f, methode: 'dossier' };
    }
  }
  return null;
}

// ------------------------------------------------------------------ compact extract of a conversation
const coupe = (s, n) => (s.length > n ? `${s.slice(0, n)} [...]` : s);
const ligneUnique = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
function texteResultat(c) {
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((b) => (typeof b === 'string' ? b : b?.text || '')).join(' ');
  return '';
}
function detailOutil(b) {
  const i = b.input || {};
  const nom = String(b.name || 'outil');
  const v = i.command ?? i.file_path ?? i.path ?? i.pattern ?? i.description ?? i.skill ?? i.url ?? i.query ?? '';
  return `${nom}${v ? `: ${coupe(ligneUnique(v), 300)}` : ''}`;
}
function nettoyerUtilisateur(t) {
  return String(t).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').replace(/<local-command-(?:stdout|stderr|caveat)>[\s\S]*?<\/local-command-(?:stdout|stderr|caveat)>/g, '').trim();
}

// Lines of one conversation log. Large results of tools are dropped; only errors keep a short excerpt.
export async function lignesConversation(fichier) {
  const sorties = [];
  let session = '';
  const rl = readline.createInterface({ input: fs.createReadStream(fichier, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const l of rl) {
    if (!l || l[0] !== '{') continue;
    let o; try { o = JSON.parse(l); } catch { continue; }
    if (o.isSidechain || o.isMeta || (o.type !== 'user' && o.type !== 'assistant')) continue;
    if (!session && o.sessionId) session = String(o.sessionId);
    const c = o.message?.content;
    const blocs = typeof c === 'string' ? [{ type: 'text', text: c }] : Array.isArray(c) ? c : [];
    for (const b of blocs) {
      if (o.type === 'user') {
        if (b.type === 'text') { const t = nettoyerUtilisateur(b.text); if (t) sorties.push(`U: ${coupe(ligneUnique(t), 2000)}`); }
        else if (b.type === 'tool_result' && b.is_error) sorties.push(`E: ${coupe(ligneUnique(texteResultat(b.content)), 300)}`);
      } else if (b.type === 'text') {
        const t = ligneUnique(b.text);
        if (t) sorties.push(`A: ${coupe(t, 1200)}`);
      } else if (b.type === 'tool_use') sorties.push(`T: ${detailOutil(b)}`);
    }
  }
  return { lignes: sorties, session };
}

// Writes the extract (masked, at most `budget` characters: the start and mostly the end are kept) into
// `sortie` (default: a new file in a new temporary folder). -> { fichier, messages, caracteres, tronque, sessions }
export async function extraire(fichiers, { sortie, budget = LIMITES.extrait } = {}) {
  const liste = (Array.isArray(fichiers) ? fichiers : [fichiers]).filter(Boolean);
  const parties = [];
  const sessions = [];
  let messages = 0;
  for (const f of liste) {
    const { lignes, session } = await lignesConversation(f);
    messages += lignes.length;
    sessions.push(session || path.basename(f, '.jsonl'));
    parties.push({ lignes: lignes.map(masquer), session });
  }
  // Same share of the budget for every conversation; inside one, 15 % of the start and the end.
  const part = Math.floor(budget / Math.max(1, parties.length));
  let tronque = false;
  const textes = parties.map((p, i) => {
    let lignes = p.lignes;
    const taille = lignes.reduce((n, x) => n + x.length + 1, 0);
    if (taille > part) {
      tronque = true;
      const debut = []; const fin = [];
      let a = 0; let b = 0;
      const maxDebut = Math.floor(part * 0.15); const maxFin = Math.floor(part * 0.85);
      for (let j = 0; j < lignes.length && a + lignes[j].length < maxDebut; j++) { debut.push(lignes[j]); a += lignes[j].length + 1; }
      for (let j = lignes.length - 1; j >= debut.length && b + lignes[j].length < maxFin; j--) { fin.unshift(lignes[j]); b += lignes[j].length + 1; }
      lignes = [...debut, `[... ${lignes.length - debut.length - fin.length} lignes omises ...]`, ...fin];
    }
    return `=== conversation ${i + 1} ===\n${lignes.join('\n')}`;
  });
  const dossier = sortie ? path.dirname(sortie) : fs.mkdtempSync(path.join(os.tmpdir(), 'relais-learn2skills-'));
  fs.mkdirSync(dossier, { recursive: true });
  const fichier = sortie || path.join(dossier, 'extrait.txt');
  const contenu = `# U: user message, A: assistant text, T: tool call (name: command or file), E: tool error. Tool results are left out.\n${textes.join('\n\n')}\n`;
  fs.writeFileSync(fichier, contenu);
  return { fichier, messages, caracteres: contenu.length, tronque, sessions };
}

// ------------------------------------------------------------------ writing skills
const RAISONS = {
  nom: { fr: 'Nom invalide (minuscules, chiffres et tirets, 2 à 64 caractères, ex. verifier-sauvegarde).', en: 'Invalid name (lowercase letters, digits and hyphens, 2 to 64 characters, e.g. check-backup).' },
  description: { fr: 'Description absente ou trop courte (10 caractères au moins, 1 024 au plus).', en: 'Description missing or too short (10 characters at least, 1,024 at most).' },
  corps: { fr: 'Contenu du skill vide, trop long (20 000 caractères au plus) ou déjà doté d\'un en-tête.', en: 'Skill content empty, too long (20,000 characters at most) or already carrying a header.' },
  secret: { fr: 'Un secret possible (mot de passe, jeton, clé) a été détecté : rien n\'est écrit.', en: 'A possible secret (password, token, key) was detected: nothing was written.' },
  email: { fr: 'Une adresse e-mail a été détectée : rien n\'est écrit.', en: 'An e-mail address was detected: nothing was written.' },
  chemin: { fr: 'Un chemin personnel (dossier utilisateur) a été détecté : rien n\'est écrit.', en: 'A personal path (user folder) was detected: nothing was written.' },
  destination: { fr: 'Destination inconnue (« global » ou « projet » seulement).', en: 'Unknown destination (only "global" or "projet").' },
  dossier: { fr: 'Dossier du projet introuvable : impossible d\'écrire un skill de projet.', en: 'Project folder not found: cannot write a project skill.' },
  existe: { fr: 'Un skill de ce nom existe déjà à cet endroit : il n\'est jamais écrasé. Choisis un autre nom, ou fusionne à la main.', en: 'A skill with this name already exists there: it is never overwritten. Pick another name, or merge by hand.' },
  trop: { fr: 'Trop de skills d\'un coup (12 au plus).', en: 'Too many skills at once (12 at most).' },
  ecriture: { fr: 'Écriture impossible à cet endroit.', en: 'Cannot write there.' },
};
export const raison = (code, lang = 'fr') => RAISONS[code]?.[lang === 'fr' ? 'fr' : 'en'] || code;

const YAML_SIMPLE = /^[^\s\-?:,[\]{}#&*!|>'"%@`][^\n]*$/;
export function scalaireYaml(s) {
  const t = unePhrase(s);
  return YAML_SIMPLE.test(t) && !/: |\s#/.test(t) && !t.endsWith(':') ? t : JSON.stringify(t);
}
export const contenuSkill = ({ nom, description, corps }) => `---\nname: ${nom}\ndescription: ${scalaireYaml(description)}\n---\n\n${String(corps).replace(/\r\n/g, '\n').trim()}\n`;

// ------------------------------------------------------------------ token cost of a skill (estimate)
// Rule of thumb, no tokenizer: about 1 token for 3.5 characters (rounded). Real counts vary with the language
// and the content (code and French cost a little more), so every figure shown to the user is "≈".
export const CARACTERES_PAR_TOKEN = 3.5;
export const estimerTokens = (texte) => Math.round(String(texte ?? '').length / CARACTERES_PAR_TOKEN);
// { liste, complet }: liste = permanent cost, name + description which Claude Code puts in the skills list of EVERY
// session; complet = cost when the skill is used (the whole SKILL.md as contenuSkill writes it: header + body).
export const coutSkill = ({ nom, description, corps }) => ({
  liste: estimerTokens(`${nom}: ${unePhrase(description)}`),
  complet: estimerTokens(contenuSkill({ nom, description, corps })),
});

// Checks one proposed skill (name, description, body). -> null if fine, else a code of RAISONS.
export function verifierSkill(s) {
  if (!s || typeof s !== 'object') return 'nom';
  if (typeof s.nom !== 'string' || s.nom.length < 2 || s.nom.length > 64 || !NOM_VALIDE.test(s.nom)) return 'nom';
  const d = unePhrase(s.description);
  if (typeof s.description !== 'string' || d.length < 10 || d.length > LIMITES.description) return 'description';
  const c = typeof s.corps === 'string' ? s.corps.trim() : '';
  if (c.length < 30 || c.length > LIMITES.corps || /^﻿?---\s*\r?\n/.test(c)) return 'corps';
  return donneeSensible(`${s.nom}\n${d}\n${c}`);
}

export function dossierDestination(destination, { cwd, config } = {}) {
  if (destination === 'global') return { base: path.join(config || dossierClaude(), 'skills') };
  if (destination === 'projet') {
    if (!cwd || !path.isAbsolute(String(cwd)) || !estDossier(cwd)) return { erreur: 'dossier' };
    return { base: path.join(racineGit(cwd) || path.resolve(cwd), '.claude', 'skills') };
  }
  return { erreur: 'destination' };
}

// liste: [{ nom, description, corps, destination: "global" | "projet" }]. Never overwrites: a folder that
// already exists (with or without SKILL.md) is refused. -> { crees: [{ nom, destination, chemin, tokens, homonymes }],
// refuses: [{ nom, code, raison }] }; each created one also carries tokens: { liste, complet } (see coutSkill).
export function ecrireSkills(liste, { cwd, config, lang = 'fr' } = {}) {
  const crees = []; const refuses = [];
  const refus = (nom, code) => refuses.push({ nom: typeof nom === 'string' ? nom.slice(0, 80) : '', code, raison: raison(code, lang) });
  const items = Array.isArray(liste) ? liste : [];
  if (items.length > LIMITES.skills) { refus('', 'trop'); return { crees, refuses }; }
  const connus = inventaire({ cwd, config });
  for (const s of items) {
    const pb = verifierSkill(s);
    if (pb) { refus(s?.nom, pb); continue; }
    const dest = dossierDestination(s.destination, { cwd, config });
    if (dest.erreur) { refus(s.nom, dest.erreur); continue; }
    const dossier = path.join(dest.base, s.nom);
    if (path.dirname(path.resolve(dossier)) !== path.resolve(dest.base)) { refus(s.nom, 'nom'); continue; }
    try {
      fs.mkdirSync(dest.base, { recursive: true });
      fs.mkdirSync(dossier); // fails if it exists: nothing is ever overwritten
    } catch (e) { refus(s.nom, e.code === 'EEXIST' ? 'existe' : 'ecriture'); continue; }
    const chemin = path.join(dossier, 'SKILL.md');
    try { fs.writeFileSync(chemin, contenuSkill(s), { flag: 'wx' }); } catch { refus(s.nom, 'ecriture'); continue; }
    crees.push({ nom: s.nom, destination: s.destination, chemin, tokens: coutSkill(s), homonymes: connus.filter((x) => x.nom === s.nom).map((x) => x.source) });
  }
  return { crees, refuses };
}
