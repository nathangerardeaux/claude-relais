// Tests of learn2skills (skill delivered with the relais plugin): the gauge suggestion (once per session, only with
// the relay suggestion, switchable), the skill's scripts (compact extract, inventory, validated writing that never
// overwrites), installation by the skills-dir installer, version 2.5.0. Called by tester.mjs; also runnable alone.
// Everything happens in TEMPORARY folders (home and Claude config): never the real ~/.claude.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url));
const plugin = path.join(ici, '..');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'relais-l2s-test-'));
const CFG = path.join(HOME, 'config-claude');
const PROJET = path.join(HOME, 'mon-projet');
fs.mkdirSync(CFG, { recursive: true });
fs.mkdirSync(PROJET, { recursive: true });
const SKILL = path.join(plugin, 'skills', 'learn2skills');
const CLI = path.join(SKILL, 'scripts', 'learn2skills.mjs');

let ok = 0, ko = 0;
const verif = (nom, cond, detail = '') => { cond ? ok++ : ko++; console.log(`${cond ? 'OK  ' : 'FAIL'} ${nom}${detail ? ' — ' + detail : ''}`); };
const baseEnv = () => {
  const e = { ...process.env, USERPROFILE: HOME, HOME, CLAUDE_CONFIG_DIR: CFG, RELAIS_LANG: 'fr' };
  for (const v of ['RELAIS_DOSSIER', 'RELAIS_SEUIL_K', 'RELAIS_SEUIL_FORT_K', 'RELAIS_V2', 'RELAIS_AUTO', 'RELAIS_LEARN2SKILLS']) delete e[v];
  return e;
};
const lancer = (script, entree, plus = {}, args = []) => {
  const r = spawnSync(process.execPath, [script, ...args], { input: typeof entree === 'string' ? entree : JSON.stringify(entree ?? {}), env: { ...baseEnv(), ...plus }, encoding: 'utf8' });
  let json = null; try { json = r.stdout ? JSON.parse(r.stdout) : null; } catch { json = 'NOT-JSON'; }
  return { code: r.status, json, out: r.stdout, stderr: r.stderr };
};
const jauge = (sid, ctx, prompt = 'go', plus = {}, tr = null) => {
  const f = tr || path.join(HOME, `${sid}.jsonl`);
  if (!tr) fs.writeFileSync(f, JSON.stringify({ type: 'assistant', message: { usage: { input_tokens: 5, cache_read_input_tokens: ctx - 2005, cache_creation_input_tokens: 2000 } } }) + '\n');
  return lancer(path.join(ici, 'jauge.mjs'), { session_id: sid, transcript_path: f, cwd: PROJET, prompt }, plus);
};
const sm = (r) => r.json?.systemMessage || '';
const ac = (r) => r.json?.hookSpecificOutput?.additionalContext || '';
const FICHIER = path.join(CFG, 'relais', 'learn2skills.json');
const reglage = (o) => { fs.mkdirSync(path.dirname(FICHIER), { recursive: true }); if (o === null) fs.rmSync(FICHIER, { force: true }); else fs.writeFileSync(FICHIER, typeof o === 'string' ? o : JSON.stringify(o)); };

// ---- version, packaging, name to type ----
const pj = JSON.parse(fs.readFileSync(path.join(plugin, '.claude-plugin', 'plugin.json'), 'utf8'));
const mk = JSON.parse(fs.readFileSync(path.join(plugin, '..', '..', '.claude-plugin', 'marketplace.json'), 'utf8'));
verif('version: relais 2.5.0 in plugin.json and marketplace.json', pj.version === '2.5.0' && mk.plugins.find((p) => p.name === 'relais')?.version === '2.5.0', `${pj.version} / ${mk.plugins.find((p) => p.name === 'relais')?.version}`);
// CRLF on a fresh Windows clone (core.autocrlf): compare with \n line ends.
const skillMd = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
const fm = /^---\nname: ([\w-]+)\ndescription: (.+)\n---\n/.exec(skillMd);
verif('skill: its own folder in the relais plugin, SKILL.md with name learn2skills and a description with triggers', fm?.[1] === 'learn2skills' && /\/relais:learn2skills/.test(fm[2]) && fm[2].length > 80 && fm[2].length < 1024);
verif('skill: next to the existing ones (regles, relais), same layout', ['regles', 'relais', 'learn2skills'].every((n) => fs.existsSync(path.join(plugin, 'skills', n, 'SKILL.md'))));
const { COMMANDE_L2S, T } = await import(pathToFileURL(path.join(ici, 'commun.mjs')).href);
verif('name to type: /<plugin>:<skill> = /relais:learn2skills, the same for the marketplace and the skills-dir copy (the plugin is called relais in both)',
  COMMANDE_L2S === `/${pj.name}:${fm?.[1]}` && COMMANDE_L2S === '/relais:learn2skills');
verif('skill: the steps asked of Claude (script extract, inventory, 2 independent sonnet subagents, choice with destination, validated writing, never overwrite)',
  ['extraire', 'inventaire', 'ecrire', 'Agent', '"sonnet"', 'AskUserQuestion', 'second, independent', 'never overwrites', 'CLAUDE_CONFIG_DIR', '.claude/skills', 'global', 'projet'].every((m) => skillMd.includes(m)) && !/[\u2013\u2014]/.test(skillMd));

verif('skill: step 5 shows the cost of each skill (estimer, "≈", every session / when used), step 2 completes the inventory with the skills of the context and names the account source',
  ['estimer', '≈', 'every session', 'when it is used', 'compte', 'list of your own context', 'contexte'].every((m) => skillMd.includes(m)) && skillMd.length < 7000);

// ---- messages: both languages, same command, no dash ----
verif('messages: fr and en suggestion + notes, with the exact name to type, no em / en dash',
  ['fr', 'en'].every((l) => {
    process.env.RELAIS_LANG = l;
    const t = T();
    const textes = [t.proposeL2S(COMMANDE_L2S), t.noteL2S(COMMANDE_L2S, '/x/y.jsonl'), t.noteDemandeL2S('/x/y.jsonl')];
    return textes.every((x) => x.includes('/x/y.jsonl') || x.includes(COMMANDE_L2S)) && textes.every((x) => !/[\u2013\u2014]/.test(x)) && t.proposeL2S(COMMANDE_L2S).includes(COMMANDE_L2S);
  }));
process.env.RELAIS_LANG = 'fr';
verif('messages: the French suggestion is the sentence asked for',
  T().proposeL2S(COMMANDE_L2S) === 'Au vu de ta longue session, je te propose de décortiquer la conversation pour en tirer des skills qui te faciliteront la vie : tape /relais:learn2skills ou dis-moi de le faire.');

// ---- the gauge ----
reglage(null);
const g1 = jauge('s1', 160000);
verif('gauge: first relay suggestion also carries the learn2skills suggestion, in the SAME message', /Relais : cette conversation pèse 160k/.test(sm(g1)) && sm(g1).includes(T().proposeL2S(COMMANDE_L2S)), sm(g1));
verif('gauge: Claude is told it was offered (and must not run it alone), with the log of this conversation', /\[learn2skills\]/.test(ac(g1)) && /jamais de toi-même/.test(ac(g1)) && ac(g1).includes('s1.jsonl') && /jauge relais/.test(ac(g1)));
const g2 = jauge('s1', 170000);
verif('gauge: no other reminder, nothing repeated', g2.json === null);
const g3 = jauge('s1', 262000);
verif('gauge: a later reminder of the same session (250k) does NOT suggest it again, relay reminder unchanged', /262k/.test(sm(g3)) && !/learn2skills/.test(sm(g3)) && !/\[learn2skills\]/.test(ac(g3)), sm(g3));
const g4 = jauge('s2', 160000);
verif('gauge: another session gets its own single suggestion', sm(g4).includes(COMMANDE_L2S));
const g5 = jauge('s3', 100000);
verif('gauge: below the threshold: silent (no suggestion of its own)', g5.json === null);
const g6 = jauge('s4', 160000, 'go', { RELAIS_LANG: 'en' });
verif('gauge (en): English suggestion with the same command', /Given how long this session has run/.test(sm(g6)) && sm(g6).includes(COMMANDE_L2S) && /Relay/.test(sm(g6)), sm(g6));
const g7 = jauge('s5', 160000, 'fais le relais');
verif('gauge: an explicit "fais le relais" is not a relay SUGGESTION: no learn2skills suggestion', !/learn2skills/.test(sm(g7)) && !/\[learn2skills\]/.test(ac(g7)));
const g8 = jauge('s6', 160000, '/relais');
verif('gauge: /relais does not trigger it either', !/learn2skills/.test(sm(g8)) && !/\[learn2skills\]/.test(ac(g8)) && !/\/relais:learn2skills/.test(ac(g8)));
const g9 = jauge('s7', 165000, '/relais:learn2skills');
verif('gauge: typing /relais:learn2skills gives Claude the log to analyse, no reminder on screen, not taken for a relay request',
  !g9.json?.systemMessage && /\[learn2skills\] Journal de cette conversation à analyser/.test(ac(g9)) && ac(g9).includes('s7.jsonl') && !/auto_s7/.test(ac(g9)));
verif('gauge: the learn2skills prompt does not use up the session\'s single suggestion', sm(jauge('s7', 165000)).includes(COMMANDE_L2S));

reglage({ actif: false, depuis: '2026-12-07T10:00:00.000Z', vue: true });
const d1 = jauge('d1', 160000);
verif('switched off: the gauge still proposes the relay but no longer learn2skills (message and note)', /160k/.test(sm(d1)) && !/learn2skills/.test(sm(d1)) && !/\[learn2skills\]/.test(ac(d1)) && /jauge relais/.test(ac(d1)), sm(d1));
const d2 = jauge('d1', 262000);
reglage({ actif: true, vue: true });
const d3 = jauge('d1', 380000);
verif('switched off then on: the suggestion was not used up while off, it comes at the next reminder', !/learn2skills/.test(sm(d2)) && sm(d3).includes(COMMANDE_L2S), sm(d3));
verif('switched off: the skill stays usable by hand (the prompt still gets its log note)', (reglage({ actif: false }), /\[learn2skills\] Journal/.test(ac(jauge('d9', 160000, '/relais:learn2skills')))));
for (const [nom, contenu] of [['absent', null], ['corrupt', '{ pas du json'], ['no key', {}], ['actif true', { actif: true }], ['actif not boolean', { actif: 'non' }]]) {
  reglage(contenu);
  verif(`setting ${nom}: on (only an explicit actif:false turns it off)`, sm(jauge(`e-${nom.replace(/\W/g, '')}`, 160000)).includes(COMMANDE_L2S));
}
const autre = path.join(HOME, 'autre-reglage.json');
fs.writeFileSync(autre, JSON.stringify({ actif: false }));
reglage(null);
verif('setting: RELAIS_LEARN2SKILLS points to another file (tests, like RELAIS_ROUTAGE)', !/learn2skills/.test(sm(jauge('f1', 160000, 'go', { RELAIS_LEARN2SKILLS: autre }))));
reglage(null);
const m1 = jauge('m1', 160000, 'go', { RELAIS_AUTO: '0' });
verif('gauge, manual mode (RELAIS_AUTO=0): suggestion added to the "think of /relais" message', /Pense à \/relais/.test(sm(m1)) && sm(m1).includes(COMMANDE_L2S) && /\[learn2skills\]/.test(ac(m1)), sm(m1));
const m2 = jauge('m2', 270000, 'go', { RELAIS_AUTO: '0' });
verif('gauge, manual mode, strong reminder (250k): same, once', /Tape \/relais|tape \/relais/.test(sm(m2)) && sm(m2).includes(COMMANDE_L2S));
const m3 = jauge('m3', 160000, 'go', { RELAIS_V2: '0' });
verif('gauge, v1 (RELAIS_V2=0): suggestion added too', sm(m3).includes(COMMANDE_L2S) && /\[learn2skills\]/.test(ac(m3)) && /relais v1/.test(ac(m3)));
const verrou = path.join(HOME, 'verrou');
fs.writeFileSync(verrou, 'pas un dossier');
const m4 = jauge('m4', 160000, 'go', { RELAIS_DOSSIER: path.join(verrou, 'x') });
verif('gauge: unwritable relais folder, still no error', m4.code === 0 && !m4.stderr);
const sourceJauge = fs.readFileSync(path.join(ici, 'jauge.mjs'), 'utf8');
verif('gauge: no hook added (the suggestion rides on the existing UserPromptSubmit hook)', JSON.parse(fs.readFileSync(path.join(plugin, 'hooks', 'hooks.json'), 'utf8')).hooks.UserPromptSubmit.length === 1 && /learn2skillsActif/.test(sourceJauge));

// ---- the skill's scripts ----
const L = (o) => JSON.stringify(o) + '\n';
const ts = (m) => new Date(Date.UTC(2026, 11, 7, 10, m)).toISOString();
const SID = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
const dProj = path.join(CFG, 'projects', PROJET.replace(/[^a-zA-Z0-9]/g, '-'));
fs.mkdirSync(dProj, { recursive: true });
const journal = path.join(dProj, `${SID}.jsonl`);
const homeFr = HOME;
fs.writeFileSync(journal, [
  L({ type: 'user', isMeta: true, message: { role: 'user', content: 'Caveat injecté' }, timestamp: ts(0), sessionId: SID }),
  L({ type: 'user', message: { role: 'user', content: '<system-reminder>à ne pas garder</system-reminder>Déploie avec npm run build, mon mail est jean.dupont@exemple.fr, token=ghp_' + 'b'.repeat(36) + `, fichier ${homeFr}/notes.txt` }, timestamp: ts(1), sessionId: SID }),
  L({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'secret de réflexion' }, { type: 'text', text: 'Je lance le build.' }, { type: 'tool_use', name: 'Bash', input: { command: 'npm run build && rsync -av dist/ srv:/www' } }, { type: 'tool_use', name: 'Edit', input: { file_path: '/p/a.js', old_string: 'x'.repeat(3000) } }] }, sessionId: SID }),
  L({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', is_error: true, content: 'rsync: connexion refusée' }, { type: 'tool_result', tool_use_id: 'b', content: 'GROSRESULTAT'.repeat(800) }] }, sessionId: SID }),
  L({ type: 'user', isSidechain: true, message: { role: 'user', content: 'message de sous-agent' }, sessionId: SID }),
  L({ type: 'assistant', message: { content: [{ type: 'text', text: 'Il fallait ouvrir le port 22.' }] }, sessionId: SID }),
  '{ ligne cassée\n',
].join(''));
const ex = lancer(CLI, '', {}, ['extraire', '--cwd', PROJET]);
const texte = ex.json?.fichier ? fs.readFileSync(ex.json.fichier, 'utf8') : '';
verif('extract: finds the newest log of the project folder, says it guessed, writes a compact file', ex.code === 0 && ex.json?.methode === 'dossier' && !!ex.json.avertissement && ex.json.messages >= 5 && texte.includes('U: ') && texte.includes('A: Je lance le build.'), JSON.stringify(ex.json).slice(0, 200));
verif('extract: tool calls with command or file, errors kept short, big results / thinking / sub-agent / meta / reminders left out',
  texte.includes('T: Bash: npm run build && rsync -av dist/ srv:/www') && texte.includes('T: Edit: /p/a.js') && texte.includes('E: rsync: connexion refusée') && !texte.includes('GROSRESULTAT') && !texte.includes('secret de réflexion')
  && !texte.includes('message de sous-agent') && !texte.includes('Caveat') && !texte.includes('à ne pas garder') && !texte.includes('xxxxxxxxxx'));
verif('extract: secret, e-mail and the home folder masked in the extract', !texte.includes('jean.dupont@exemple.fr') && !texte.includes('ghp_bbbb') && !texte.includes(homeFr) && texte.includes('[e-mail]') && texte.includes('[secret masqué]') && texte.includes('~'), texte.slice(0, 300));
const ex2 = lancer(CLI, '', {}, ['extraire', '--transcript', journal]);
const ex3 = lancer(CLI, '', {}, ['extraire', '--session', SID]);
verif('extract: explicit --transcript or --session find it without guessing', ex2.json?.methode === 'transcript' && !ex2.json.avertissement && ex3.json?.methode === 'session');
const ex4 = lancer(CLI, '', {}, ['extraire', '--transcript', path.join(HOME, 'nulle-part.txt')]);
verif('extract: a path that is not a .jsonl log, or missing: clear error, exit 1', ex4.code === 1 && /introuvable/.test(ex4.json?.erreur || ''));
const gros = path.join(dProj, 'gros.jsonl');
fs.writeFileSync(gros, Array.from({ length: 6000 }, (_, i) => L({ type: 'user', message: { role: 'user', content: `Message numéro ${i} ${'mot '.repeat(40)}` } })).join(''));
const ex5 = lancer(CLI, '', {}, ['extraire', '--transcript', gros]);
const t5 = fs.readFileSync(ex5.json.fichier, 'utf8');
verif('extract: a huge conversation is cut to the budget (start and mostly end kept, the cut announced)', ex5.json.tronque === true && t5.length < 245000 && t5.includes('Message numéro 0 ') && t5.includes('Message numéro 5999 ') && /lignes omises/.test(t5), `${t5.length} car.`);

// inventory: user skill, plugin copy (skills-dir), project (cwd and git root), installed plugin, marketplace
const mkSkill = (dir, nom, desc) => { fs.mkdirSync(path.join(dir, nom), { recursive: true }); fs.writeFileSync(path.join(dir, nom, 'SKILL.md'), `---\nname: ${nom}\ndescription: ${desc}\n---\nCorps\n`); };
mkSkill(path.join(CFG, 'skills'), 'perso-global', 'Skill global.');
fs.mkdirSync(path.join(CFG, 'skills', 'monplugin', '.claude-plugin'), { recursive: true });
fs.writeFileSync(path.join(CFG, 'skills', 'monplugin', '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'monplugin' }));
mkSkill(path.join(CFG, 'skills', 'monplugin', 'skills'), 'dans-copie', 'Dans une copie skills-dir.');
fs.mkdirSync(path.join(PROJET, '.git'), { recursive: true });
const sous = path.join(PROJET, 'sous-dossier');
fs.mkdirSync(sous);
mkSkill(path.join(PROJET, '.claude', 'skills'), 'du-projet', 'Skill du projet.');
const inst = path.join(HOME, 'cache-plugin');
mkSkill(path.join(inst, 'skills'), 'installe', 'Dans un plugin installé.');
fs.mkdirSync(path.join(CFG, 'plugins'), { recursive: true });
fs.writeFileSync(path.join(CFG, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'p@m': [{ installPath: inst }] } }));
mkSkill(path.join(CFG, 'plugins', 'marketplaces', 'm1', 'plugins', 'p1', 'skills'), 'du-marche', 'Dans une marketplace.');
fs.mkdirSync(path.join(CFG, 'skills', 'sans-skill-md'), { recursive: true });
const inv = lancer(CLI, '', {}, ['inventaire', '--cwd', sous]).json;
const par = (n) => (Array.isArray(inv) ? inv.find((x) => x.nom === n) : null);
verif('inventory: user, skills-dir plugin copy, project (found from a sub-folder through the git root), installed plugin, marketplace; each with name, description, location, source',
  Array.isArray(inv) && par('perso-global')?.source === 'global' && par('dans-copie')?.source === 'plugin:monplugin@skills-dir' && par('du-projet')?.source === 'projet' && par('installe')?.source === 'plugin:p@m'
  && par('du-marche')?.source === 'marketplace:m1/p1' && par('du-projet').description === 'Skill du projet.' && par('du-projet').emplacement.endsWith('SKILL.md') && !par('sans-skill-md'), JSON.stringify(inv).slice(0, 200));
const invSansProjet = lancer(CLI, '', {}, ['inventaire', '--cwd', HOME]).json;
verif('inventory: project skills only for the project asked', !invSansProjet.some((x) => x.nom === 'du-projet') && invSansProjet.some((x) => x.nom === 'perso-global'));

// inventory: skills of the claude.ai account (<config>/skills/synced/<bucket>/, newest manifest wins, like the Commands tab), and a project without .git
const syncedDir = path.join(CFG, 'skills', 'synced');
fs.mkdirSync(path.join(syncedDir, 'a_vieux'), { recursive: true });
fs.writeFileSync(path.join(syncedDir, 'a_vieux', 'manifest.json'), JSON.stringify({ lastUpdated: 1 }));
mkSkill(path.join(syncedDir, 'a_vieux'), 'ancien-compte', 'Ancien du compte.');
fs.mkdirSync(path.join(syncedDir, 'b_neuf'), { recursive: true });
fs.writeFileSync(path.join(syncedDir, 'b_neuf', 'manifest.json'), JSON.stringify({ lastUpdated: 2 }));
mkSkill(path.join(syncedDir, 'b_neuf'), 'publier-public-test', 'Skill du compte claude.ai.');
mkSkill(path.join(syncedDir, 'c_sans_manifeste'), 'sans-manifeste', 'Pas de manifeste.');
const invCompte = lancer(CLI, '', {}, ['inventaire', '--cwd', sous]).json;
const parC = (n) => invCompte.find((x) => x.nom === n);
verif('inventory: skills of the claude.ai account (synced bucket with the newest manifest) listed with source "compte", same rule as the Commands tab; older bucket and bucket without manifest left out',
  parC('publier-public-test')?.source === 'compte' && parC('publier-public-test').description === 'Skill du compte claude.ai.' && parC('publier-public-test').emplacement.endsWith('SKILL.md') && !parC('ancien-compte') && !parC('sans-manifeste')
  && parC('perso-global')?.source === 'global' && !invCompte.some((x) => x.nom === 'synced'), JSON.stringify(invCompte.filter((x) => x.source === 'compte')));
const PROJET2 = path.join(HOME, 'projet-sans-git');
mkSkill(path.join(PROJET2, '.claude', 'skills'), 'seul-ici', 'Skill sans git.');
const invP2 = lancer(CLI, '', {}, ['inventaire', '--cwd', PROJET2]).json;
verif('inventory: <project>/.claude/skills of a folder without .git is listed as "projet" (and not the skills of another project)', invP2.find((x) => x.nom === 'seul-ici')?.source === 'projet' && !invP2.some((x) => x.nom === 'du-projet'));
verif('inventory: no account skills = no error (config without synced folder)', Array.isArray(lancer(CLI, '', { CLAUDE_CONFIG_DIR: path.join(HOME, 'config-vide') }, ['inventaire', '--cwd', HOME]).json));

// token estimate: pure functions, the estimer command, and the figures given when writing
const K = await import(pathToFileURL(path.join(SKILL, 'scripts', 'coeur.mjs')).href);
verif('tokens: estimerTokens = about 1 token per 3.5 characters, rounded; empty or missing text = 0',
  K.estimerTokens('') === 0 && K.estimerTokens(undefined) === 0 && K.estimerTokens('a'.repeat(35)) === 10 && K.estimerTokens('a'.repeat(5)) === 1 && K.estimerTokens('a'.repeat(6)) === 2 && K.CARACTERES_PAR_TOKEN === 3.5);
const ex1 = { nom: 'abc', description: 'x'.repeat(32), corps: 'c'.repeat(35) };
verif('tokens: coutSkill = { liste: name + description, complet: the SKILL.md as written (header + body) }, expected values',
  JSON.stringify(K.coutSkill(ex1)) === '{"liste":11,"complet":29}' && K.coutSkill(ex1).complet === K.estimerTokens(K.contenuSkill(ex1)) && K.coutSkill({ ...ex1, corps: 'c'.repeat(3500) }).liste === 11 && K.coutSkill({ ...ex1, corps: 'c'.repeat(3500) }).complet > 1000, JSON.stringify(K.coutSkill(ex1)));
const exDeux = { nom: 'deux', description: 'Déploie le site, à utiliser pour publier.', corps: `# Déployer

1. Lance npm run build.
2. Copie dist avec rsync.` };
const es = lancer(CLI, JSON.stringify([{ ...ex1, destination: 'global' }, exDeux]), {}, ['estimer']);
verif('estimer: reads the list on stdin like ecrire, returns { nom, tokens: { liste, complet } } per skill, writes nothing',
  es.code === 0 && es.json.length === 2 && es.json[0].nom === 'abc' && es.json[0].tokens.liste === 11 && es.json[0].tokens.complet === 29 && JSON.stringify(es.json[1].tokens) === JSON.stringify(K.coutSkill(exDeux)) && !fs.existsSync(path.join(CFG, 'skills', 'abc')));
const es2 = lancer(CLI, 'pas du json', {}, ['estimer']);
verif('estimer: invalid JSON on stdin = clear error, exit 1', es2.code === 1 && !!es2.json?.erreur);

// writing
const CORPS = '# Déployer\n\n1. Lance `npm run build`.\n2. Copie `dist/` avec rsync.\n\nPiège : ouvrir le port 22 avant.';
const D1 = 'Déploie le site (build puis rsync). À utiliser quand on demande de publier.';
const ecrire = (liste, cwd = PROJET) => lancer(CLI, JSON.stringify(liste), {}, ['ecrire', '--cwd', cwd]);
const w1 = ecrire([{ nom: 'deployer-le-site', description: D1, corps: CORPS, destination: 'global' }, { nom: 'deployer-le-projet', description: D1, corps: CORPS, destination: 'projet' }]);
const fG = path.join(CFG, 'skills', 'deployer-le-site', 'SKILL.md');
const fP = path.join(PROJET, '.claude', 'skills', 'deployer-le-projet', 'SKILL.md');
verif('write: global goes under <CLAUDE_CONFIG_DIR>/skills, project under <project>/.claude/skills, SKILL.md with name + description header, paths printed',
  w1.code === 0 && w1.json.crees.length === 2 && w1.json.refuses.length === 0 && fs.existsSync(fG) && fs.existsSync(fP) && fs.readFileSync(fG, 'utf8').startsWith(`---\nname: deployer-le-site\ndescription: ${D1}\n---\n\n# Déployer`)
  && w1.json.crees[0].chemin === fG && w1.json.crees[1].chemin === fP, JSON.stringify(w1.json).slice(0, 200));
verif('write: each created skill carries tokens { liste, complet } computed on the content really written',
  w1.json.crees.every((c) => c.tokens.liste === K.estimerTokens(`${c.nom}: ${D1}`) && c.tokens.complet === K.estimerTokens(fs.readFileSync(c.chemin, 'utf8')) && c.tokens.complet > c.tokens.liste), JSON.stringify(w1.json.crees.map((c) => c.tokens)));
const avant = fs.readFileSync(fG, 'utf8');
const w2 = ecrire([{ nom: 'deployer-le-site', description: 'Autre description pour un autre contenu.', corps: `${CORPS}\nAUTRE`, destination: 'global' }]);
verif('write: an existing skill is NEVER overwritten: refused with a reason, file untouched', w2.json.crees.length === 0 && w2.json.refuses[0]?.code === 'existe' && /jamais écrasé/.test(w2.json.refuses[0].raison) && fs.readFileSync(fG, 'utf8') === avant);
const w2en = lancer(CLI, JSON.stringify([{ nom: 'deployer-le-site', description: D1, corps: CORPS, destination: 'global' }]), { RELAIS_LANG: 'en' }, ['ecrire', '--cwd', PROJET]);
verif('write (en): reasons in English', /never overwritten/.test(w2en.json.refuses[0].raison));
const dejaLa = ecrire([{ nom: 'du-projet', description: D1, corps: CORPS, destination: 'projet' }]);
verif('write: a project skill that exists (hand-made) is not touched either', dejaLa.json.refuses[0]?.code === 'existe' && fs.readFileSync(path.join(PROJET, '.claude', 'skills', 'du-projet', 'SKILL.md'), 'utf8').includes('Corps'));
const homonyme = ecrire([{ nom: 'perso-global', description: D1, corps: CORPS, destination: 'projet' }]);
verif('write: same name as a skill of ANOTHER place is created but flagged (homonymes)', homonyme.json.crees[0]?.homonymes.includes('global'));
const w3 = ecrire([{ nom: '../evasion', description: D1, corps: CORPS, destination: 'global' }, { nom: 'ok-nom', description: D1, corps: `${CORPS}\npassword=azertyuiop123`, destination: 'global' },
  { nom: 'mail-dedans', description: D1, corps: `${CORPS}\nbob@vraie-societe.fr`, destination: 'global' }, { nom: 'chemin-perso', description: D1, corps: `${CORPS}\n${HOME}/x`, destination: 'global' }, { nom: 'ou-ca', description: D1, corps: CORPS, destination: 'C:/Windows' }]);
verif('write: invalid name (path), secret, e-mail, personal path, unknown destination: each refused with its code, nothing written',
  w3.json.crees.length === 0 && w3.json.refuses.map((x) => x.code).join() === 'nom,secret,email,chemin,destination' && !fs.existsSync(path.join(CFG, 'evasion')) && !fs.existsSync(path.join(CFG, 'skills', 'ok-nom')));
const w4 = lancer(CLI, 'pas du json', {}, ['ecrire']);
verif('write: invalid JSON on stdin = clear error, exit 1', w4.code === 1 && !!w4.json?.erreur);
const w5 = lancer(CLI, '', {}, ['nimportequoi']);
verif('cli: unknown command = usage, exit 1', w5.code === 1 && /usage/.test(w5.out));
const wq = ecrire([{ nom: 'avec-deux-points', description: 'Fait ceci: puis cela # et "tout" ça, pour tester le YAML.', corps: CORPS, destination: 'global' }]);
const relu = lancer(CLI, '', {}, ['inventaire']).json.find((x) => x.nom === 'avec-deux-points');
verif('write: a description with ": ", "#" and quotes is quoted so that it reads back identical', wq.json.crees.length === 1 && relu?.description === 'Fait ceci: puis cela # et "tout" ça, pour tester le YAML.');

// ---- delivered by the skills-dir installer (and so by --update) ----
const CFG2 = path.join(HOME, 'config-installe');
const inst1 = lancer(path.join(ici, 'installer.mjs'), '', { CLAUDE_CONFIG_DIR: CFG2 }, ['--update']);
const copie = path.join(CFG2, 'skills', 'relais');
verif('installer --update: the skill and its scripts are copied with the plugin (skills-dir), manifest says relais 2.5.0',
  inst1.code === 0 && fs.existsSync(path.join(copie, 'skills', 'learn2skills', 'SKILL.md')) && fs.existsSync(path.join(copie, 'skills', 'learn2skills', 'scripts', 'learn2skills.mjs'))
  && fs.existsSync(path.join(copie, 'skills', 'learn2skills', 'scripts', 'coeur.mjs')) && JSON.parse(fs.readFileSync(path.join(copie, '.claude-plugin', 'plugin.json'), 'utf8')).version === '2.5.0', inst1.stderr);
verif('installer: the copy keeps the plugin name relais (so the name to type is the same as with the marketplace)', JSON.parse(fs.readFileSync(path.join(copie, '.claude-plugin', 'plugin.json'), 'utf8')).name === 'relais');
const depuisCopie = lancer(path.join(copie, 'skills', 'learn2skills', 'scripts', 'learn2skills.mjs'), '', { CLAUDE_CONFIG_DIR: CFG2 }, ['inventaire', '--cwd', HOME]);
verif('installer: the installed copy runs on its own (its scripts find the plugin helpers) and lists the skills of the copy',
  depuisCopie.code === 0 && Array.isArray(depuisCopie.json) && depuisCopie.json.some((x) => x.nom === 'learn2skills' && x.source === 'plugin:relais@skills-dir'), String(depuisCopie.stderr).slice(0, 200));

// ---- docs ----
const racine = path.join(plugin, '..', '..');
const docs = [path.join(plugin, 'README.md'), path.join(plugin, 'README.fr.md'), path.join(racine, 'README.md'), path.join(racine, 'README.fr.md')].map((f) => fs.readFileSync(f, 'utf8'));
verif('docs: both READMEs of the plugin and of the repo describe learn2skills and its switch', docs.every((d) => /learn2skills/.test(d) && /relais:learn2skills/.test(d)));

fs.rmSync(HOME, { recursive: true, force: true });
console.log(`learn2skills: ${ok} passed, ${ko} failed`);
process.exit(ko ? 1 : 0);
