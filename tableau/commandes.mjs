// "Commands" tab: every slash command you can type in Claude Code, with what it does, so none is forgotten.
// Sources, all READ only (nothing found in them is run, links are not followed):
//   - Claude Code's own commands: a fixed list below (the CLI has no command that prints them);
//   - installed plugins (<config>/plugins/installed_plugins.json): skills/<x>/SKILL.md -> /<plugin>:<x>,
//     commands/<x>.md -> /<plugin>:<x>;
//   - plugins copied by this app (<config>/skills/<name>/.claude-plugin), loaded as <name>@skills-dir;
//   - your own skills and commands: <config>/skills/<x>/SKILL.md -> /<x>, <config>/commands/<x>.md -> /<x>;
//   - skills of your claude.ai account (<config>/skills/synced/<bucket>/) -> /anthropic-skills:<x>;
//   - with a project: <project>/.claude/skills and <project>/.claude/commands.
// On/off state of a plugin: enabledPlugins of <config>/settings.json, then the project's
// .claude/settings.json and .claude/settings.local.json (the last one that says wins); not listed = on.
import fs from 'node:fs';
import path from 'node:path';
import { dossierClaude } from './analyse.mjs';
import { lireDebut, lireFrontmatter, propre, validerProjet } from './gestion.mjs';
import { tr } from './langue.mjs';

export const releveIntegrees = '2026-10-13'; // Claude Code 2.1.x
const MAX_PAR_GROUPE = 300;
const MAX_DESCRIPTION = 600;
const NOM = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

// Claude Code's own commands. [command, argument hint, { fr, en }]
export const INTEGREES = [
  ['/help', '', { fr: "Liste les commandes et l'aide de Claude Code.", en: 'Lists commands and Claude Code help.' }],
  ['/clear', '', { fr: 'Vide la conversation et repart de zéro (avec Relais : reprise automatique du relais).', en: 'Clears the conversation and starts over (with Relais: the handoff is resumed automatically).' }],
  ['/compact', '[consignes]', { fr: 'Résume la conversation pour libérer du contexte ; les consignes disent quoi garder.', en: 'Summarises the conversation to free context; instructions say what to keep.' }],
  ['/context', '', { fr: 'Montre ce qui remplit le contexte (outils, mémoire, messages) sous forme de jauge.', en: 'Shows what fills the context (tools, memory, messages) as a gauge.' }],
  ['/cost', '', { fr: 'Coût et durée de la session en cours.', en: 'Cost and duration of the current session.' }],
  ['/usage', '', { fr: "Consommation de ton forfait (limites de la session et de la semaine).", en: 'Plan usage (session and weekly limits).' }],
  ['/model', '[modèle]', { fr: 'Change de modèle (Opus, Sonnet, Haiku...).', en: 'Switches model (Opus, Sonnet, Haiku...).' }],
  ['/fast', '', { fr: 'Active ou coupe le mode rapide (même modèle, réponses plus rapides).', en: 'Turns fast mode on or off (same model, faster output).' }],
  ['/config', '', { fr: 'Ouvre les réglages (thème, modèle par défaut, notifications...).', en: 'Opens settings (theme, default model, notifications...).' }],
  ['/status', '', { fr: 'Version, compte, modèle et connexions en cours.', en: 'Version, account, model and connections.' }],
  ['/memory', '', { fr: 'Ouvre les fichiers de mémoire (CLAUDE.md) pour les modifier.', en: 'Opens memory files (CLAUDE.md) to edit them.' }],
  ['/init', '', { fr: 'Crée un CLAUDE.md qui décrit le projet du dossier.', en: "Creates a CLAUDE.md describing the folder's project." }],
  ['/resume', '[conversation]', { fr: 'Reprend une ancienne conversation.', en: 'Resumes a past conversation.' }],
  ['/rewind', '', { fr: 'Revient à un message précédent (conversation et/ou fichiers modifiés).', en: 'Goes back to an earlier message (conversation and/or edited files).' }],
  ['/export', '[fichier]', { fr: 'Exporte la conversation en texte (fichier ou presse-papiers).', en: 'Exports the conversation as text (file or clipboard).' }],
  ['/add-dir', '<dossier>', { fr: 'Donne accès à un dossier de plus pendant la session.', en: 'Gives access to one more folder for the session.' }],
  ['/permissions', '', { fr: 'Voit et modifie ce que Claude a le droit de faire sans demander.', en: 'Views and edits what Claude may do without asking.' }],
  ['/agents', '', { fr: 'Gère les sous-agents (créer, modifier, lister).', en: 'Manages subagents (create, edit, list).' }],
  ['/hooks', '', { fr: 'Voit les hooks (actions automatiques avant/après les outils).', en: 'Views hooks (automatic actions before/after tools).' }],
  ['/mcp', '', { fr: 'État des serveurs MCP, connexion et authentification.', en: 'MCP server status, connection and authentication.' }],
  ['/plugin', '', { fr: 'Installe, active ou retire des plugins et des marketplaces.', en: 'Installs, enables or removes plugins and marketplaces.' }],
  ['/code-review', '[low|medium|high|max|ultra]', { fr: 'Relit les changements en cours pour trouver des bugs (ultra : revue lancée dans le cloud, payante).', en: 'Reviews pending changes for bugs (ultra: cloud review, billed).' }],
  ['/security-review', '', { fr: 'Revue de sécurité des changements de la branche.', en: 'Security review of the branch changes.' }],
  ['/simplify', '', { fr: 'Nettoie le code modifié (réutilisation, simplicité) et applique les corrections.', en: 'Cleans up changed code (reuse, simplicity) and applies the fixes.' }],
  ['/loop', '[intervalle] <consigne>', { fr: 'Relance une consigne ou une commande à intervalle régulier.', en: 'Runs a prompt or command again on an interval.' }],
  ['/schedule', '', { fr: 'Programme des agents dans le cloud (tâches planifiées).', en: 'Schedules cloud agents (recurring tasks).' }],
  ['/fewer-permission-prompts', '', { fr: 'Ajoute les commandes sans risque que tu valides souvent à la liste autorisée.', en: 'Allowlists the safe commands you often approve.' }],
  ['/statusline', '', { fr: "Configure la ligne d'état sous la zone de saisie.", en: 'Configures the status line under the prompt.' }],
  ['/terminal-setup', '', { fr: 'Règle Maj+Entrée pour les retours à la ligne dans ton terminal.', en: 'Sets up Shift+Enter for new lines in your terminal.' }],
  ['/ide', '', { fr: 'Connecte Claude Code à ton éditeur (VS Code, JetBrains).', en: 'Connects Claude Code to your editor (VS Code, JetBrains).' }],
  ['/vim', '', { fr: 'Active ou coupe le mode Vim dans la zone de saisie.', en: 'Turns Vim mode on or off in the prompt.' }],
  ['/doctor', '', { fr: "Vérifie l'installation de Claude Code et signale les problèmes.", en: 'Checks the Claude Code install and reports problems.' }],
  ['/login', '', { fr: 'Se connecter ou changer de compte.', en: 'Signs in or switches account.' }],
  ['/logout', '', { fr: 'Se déconnecter.', en: 'Signs out.' }],
  ['/exit', '', { fr: 'Quitte Claude Code.', en: 'Quits Claude Code.' }],
];

const lireJSON = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const dossiers = (p) => { try { return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.isSymbolicLink()).map((d) => d.name).sort(); } catch { return []; } };
const fichiersMd = (p) => { try { return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isFile() && /\.md$/i.test(d.name)).map((d) => d.name).sort(); } catch { return []; } };

// First sentence of a description (the full text stays available as `detail`).
export function resume(texte) {
  const t = propre(texte || '', MAX_DESCRIPTION);
  const m = /^(.{20,}?[.!?])(\s|$)/.exec(t);
  return m && m[1].length < t.length ? m[1] : t;
}

// Skills of a folder: <dossier>/<x>/SKILL.md. `prefixe` '' for /<x>, 'plugin' for /plugin:<x>.
// A skill with `user-invocable: false` cannot be typed: it is left out.
export function skillsDe(dossier, prefixe = '') {
  const sortie = [];
  for (const nom of dossiers(dossier)) {
    if (sortie.length >= MAX_PAR_GROUPE) break;
    const texte = lireDebut(path.join(dossier, nom, 'SKILL.md'));
    if (texte === null) continue;
    const f = lireFrontmatter(texte);
    if (String(f['user-invocable'] || '').toLowerCase() === 'false') continue;
    // Plugin skills are typed by folder name (hookify's writing-rules/ is /hookify:writing-rules even
    // though its name: says otherwise); your own skills by their name:.
    const n = prefixe ? nom : propre(f.name || nom, 64);
    if (!NOM.test(n)) continue;
    sortie.push(ligne(prefixe ? `/${prefixe}:${n}` : `/${n}`, f, 'skill'));
  }
  return sortie;
}

// Commands of a folder: <dossier>/<x>.md (and one level of sub-folders, written /<sub>:<x>).
export function commandesDe(dossier, prefixe = '') {
  const sortie = [];
  const lire = (sous, fichier) => {
    const texte = lireDebut(path.join(dossier, sous, fichier));
    if (texte === null) return;
    const n = fichier.replace(/\.md$/i, '');
    if (!NOM.test(n)) return;
    const nomComplet = [prefixe, sous, n].filter(Boolean).join(':');
    sortie.push(ligne(`/${nomComplet}`, lireFrontmatter(texte), 'commande'));
  };
  for (const f of fichiersMd(dossier)) if (sortie.length < MAX_PAR_GROUPE) lire('', f);
  for (const sous of dossiers(dossier).filter((d) => NOM.test(d))) for (const f of fichiersMd(path.join(dossier, sous))) if (sortie.length < MAX_PAR_GROUPE) lire(sous, f);
  return sortie;
}

function ligne(commande, f, genre) {
  const description = propre(f.description || '', MAX_DESCRIPTION);
  return { commande, argument: propre(f['argument-hint'] || '', 80), resume: resume(description), detail: description, genre };
}

// Plugin folder -> its commands (skills/ and commands/), named after plugin.json's name.
function contenuPlugin(dossier, nomDefaut) {
  const manifeste = lireJSON(path.join(dossier, '.claude-plugin', 'plugin.json')) || {};
  const nom = NOM.test(String(manifeste.name || '')) ? manifeste.name : nomDefaut;
  return {
    nom, version: propre(manifeste.version || '', 30), description: resume(manifeste.description || ''),
    commandes: [...skillsDe(path.join(dossier, 'skills'), nom), ...commandesDe(path.join(dossier, 'commands'), nom)]
      .sort((a, b) => a.commande.localeCompare(b.commande)),
  };
}

// enabledPlugins merged: user settings, then the project's shared and local settings.
export function etatsPlugins(config, projet) {
  const fichiers = [path.join(config, 'settings.json')];
  if (projet) fichiers.push(path.join(projet, '.claude', 'settings.json'), path.join(projet, '.claude', 'settings.local.json'));
  const etats = new Map();
  for (const f of fichiers) {
    const e = lireJSON(f)?.enabledPlugins;
    if (e && typeof e === 'object') for (const [id, v] of Object.entries(e)) if (typeof v === 'boolean') etats.set(id, v);
  }
  return etats;
}

const meme = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

// -> { ok, projet, releve, groupes: [{ id, type, nom, source?, version?, description?, actif, commandes }] }
export function commandes(projet = '', config = dossierClaude()) {
  let dossierProjet = '';
  if (projet) { const v = validerProjet(projet); if (!v.ok) return { ok: false, message: v.raison }; dossierProjet = v.dossier; }
  const etats = etatsPlugins(config, dossierProjet);
  const groupes = [];

  groupes.push({
    id: 'claude-code', type: 'integre', nom: 'Claude Code', actif: true,
    commandes: INTEGREES.map(([commande, argument, texte]) => ({ commande, argument, resume: tr(texte), detail: '', genre: 'integree' })),
  });

  // Plugins installed from a marketplace.
  const installes = lireJSON(path.join(config, 'plugins', 'installed_plugins.json'))?.plugins || {};
  for (const id of Object.keys(installes).sort()) {
    const [nomId, source] = id.split('@');
    if (!NOM.test(nomId || '') || !source) continue;
    const entrees = Array.isArray(installes[id]) ? installes[id] : [];
    const e = entrees.find((x) => x.scope === 'user') || entrees.find((x) => dossierProjet && x.projectPath && meme(x.projectPath, dossierProjet));
    if (!e || typeof e.installPath !== 'string' || !fs.existsSync(e.installPath)) continue;
    const c = contenuPlugin(e.installPath, nomId);
    if (!c.commandes.length) continue;
    groupes.push({ id, type: 'plugin', nom: c.nom, source, version: c.version || propre(e.version || '', 30), description: c.description, actif: etats.get(id) !== false, commandes: c.commandes });
  }

  // <config>/skills: plugins copied by this app (a .claude-plugin folder) and your own skills.
  const dossierSkills = path.join(config, 'skills');
  const perso = [];
  for (const nom of dossiers(dossierSkills)) {
    if (nom === 'synced' || !NOM.test(nom)) continue;
    const dossier = path.join(dossierSkills, nom);
    if (fs.existsSync(path.join(dossier, '.claude-plugin', 'plugin.json'))) {
      const c = contenuPlugin(dossier, nom);
      if (c.commandes.length) groupes.push({ id: `${c.nom}@skills-dir`, type: 'plugin', nom: c.nom, source: 'skills-dir', version: c.version, description: c.description, actif: etats.get(`${c.nom}@skills-dir`) !== false, commandes: c.commandes });
    }
  }
  perso.push(...skillsDe(dossierSkills), ...commandesDe(path.join(config, 'commands')));
  if (perso.length) groupes.push({ id: 'perso', type: 'perso', nom: tr({ fr: 'Tes skills et commandes', en: 'Your skills and commands' }), actif: true, commandes: perso.sort((a, b) => a.commande.localeCompare(b.commande)) });

  // Skills of the claude.ai account: the most recently updated bucket.
  const synced = path.join(dossierSkills, 'synced');
  const seau = dossiers(synced).map((d) => ({ d, t: Number(lireJSON(path.join(synced, d, 'manifest.json'))?.lastUpdated) || 0 }))
    .filter((x) => x.t).sort((a, b) => b.t - a.t)[0];
  if (seau) {
    const liste = skillsDe(path.join(synced, seau.d), 'anthropic-skills');
    if (liste.length) groupes.push({ id: 'compte', type: 'compte', nom: tr({ fr: 'Skills de ton compte claude.ai', en: 'Skills of your claude.ai account' }), actif: true, commandes: liste });
  }

  if (dossierProjet) {
    const dossierClaudeProjet = path.join(dossierProjet, '.claude');
    // Same folder as <config> (project = home): already listed above.
    if (!meme(dossierClaudeProjet, config)) {
      const liste = [...skillsDe(path.join(dossierClaudeProjet, 'skills')), ...commandesDe(path.join(dossierClaudeProjet, 'commands'))];
      if (liste.length) groupes.push({ id: 'projet', type: 'projet', nom: tr({ fr: 'Ce projet', en: 'This project' }), source: dossierProjet, actif: true, commandes: liste.sort((a, b) => a.commande.localeCompare(b.commande)) });
    }
  }
  return { ok: true, projet: dossierProjet, releve: releveIntegrees, groupes };
}
