// Command line of the learn2skills skill (Node 18+, no dependency, no network). Prints JSON.
//   node learn2skills.mjs extraire [--transcript <file.jsonl>] [--session <id>] [--cwd <folder>] [--sortie <file>]
//       compact extract of the conversation (user messages, assistant text, tool names and commands, errors;
//       no tool results), secrets masked, into a temporary file. -> { fichier, messages, caracteres, tronque, ... }
//   node learn2skills.mjs inventaire [--cwd <folder>]
//       skills already there (user, claude.ai account, project, plugins, marketplaces). -> [{ nom, description, emplacement, source }]
//   echo '[{"nom":"...","description":"...","corps":"...","destination":"global|projet"}]' | node learn2skills.mjs ecrire [--cwd <folder>]
//       validated creation, never overwrites. -> { crees: [{ nom, destination, chemin, tokens, homonymes }], refuses: [...] }
//   echo '[{"nom":"...","description":"...","corps":"..."}]' | node learn2skills.mjs estimer
//       estimated token cost of each skill (about 1 token per 3.5 characters).
//       -> [{ nom, tokens: { liste, complet } }]: liste = in every session (name + description), complet = when it is used.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { langue } from '../../../scripts/commun.mjs';
import { extraire, inventaire, trouverTranscript, ecrireSkills, coutSkill } from './coeur.mjs';

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (nom) => { const i = args.indexOf(nom); return i > 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : ''; };
const sortie = (o) => process.stdout.write(`${JSON.stringify(o, null, 2)}\n`);
const cwd = opt('--cwd') || process.cwd();
const FR = langue() === 'fr';

async function lireStdin() {
  let s = '';
  for await (const c of process.stdin) s += c;
  try { return JSON.parse(s); } catch { return null; }
}

try {
  if (cmd === 'extraire') {
    const t = trouverTranscript({ transcript: opt('--transcript'), session: opt('--session'), cwd });
    if (!t) {
      sortie({ erreur: FR ? 'Conversation introuvable : donne --transcript <fichier.jsonl> ou --session <id>.' : 'Conversation not found: pass --transcript <file.jsonl> or --session <id>.' });
      process.exitCode = 1;
    } else {
      const r = await extraire([t.fichier], { sortie: opt('--sortie') || undefined });
      sortie({ ...r, transcript: t.fichier, methode: t.methode,
        avertissement: t.methode === 'dossier' ? (FR ? 'Conversation devinée (la plus récente du dossier) : si plusieurs sessions sont ouvertes, vérifie avec l\'utilisateur.' : 'Conversation guessed (newest of the folder): if several sessions are open, check with the user.') : undefined });
    }
  } else if (cmd === 'inventaire') {
    sortie(inventaire({ cwd }));
  } else if (cmd === 'ecrire') {
    const b = await lireStdin();
    const liste = Array.isArray(b) ? b : b?.skills;
    if (!Array.isArray(liste)) { sortie({ erreur: FR ? 'JSON attendu sur l\'entrée : une liste de skills.' : 'JSON expected on stdin: a list of skills.' }); process.exitCode = 1; }
    else sortie(ecrireSkills(liste, { cwd, lang: FR ? 'fr' : 'en' }));
  } else if (cmd === 'estimer') {
    const b = await lireStdin();
    const liste = Array.isArray(b) ? b : b?.skills;
    if (!Array.isArray(liste)) { sortie({ erreur: FR ? 'JSON attendu sur l\'entrée : une liste de skills.' : 'JSON expected on stdin: a list of skills.' }); process.exitCode = 1; }
    else sortie(liste.map((s) => ({ nom: typeof s?.nom === 'string' ? s.nom : '', tokens: coutSkill({ nom: String(s?.nom ?? ''), description: String(s?.description ?? ''), corps: String(s?.corps ?? '') }) })));
  } else {
    console.log(`usage: node ${path.basename(fileURLToPath(import.meta.url))} extraire|inventaire|estimer|ecrire [--cwd <folder>] ...`);
    process.exitCode = 1;
  }
} catch (e) {
  sortie({ erreur: String(e.message || e) });
  process.exitCode = 1;
}
