# Relais : arrêtez de payer Claude Code pour relire toute la conversation

*[English version](README.md)*

Sur les longues sessions Claude Code, **environ 97 % des tokens servent à relire l'historique de la
conversation**, pas à produire du travail. Relais passe la main à une session neuve et légère au bon
moment, avec un court résumé écrit : Claude continue sans traîner des centaines de milliers de tokens.
Sur les cinq plus grosses conversations réelles de l'auteur, c'est **-75 % de tokens** (simulation,
détails plus bas).

Pour tous ceux qui utilisent Claude Code sur de longues sessions, avec un forfait Pro/Max (vous
atteignez les limites plus tard) ou avec l'API (vous payez moins).

https://github.com/user-attachments/assets/10456c8c-69d7-4cb5-b3ef-fd7815e6c9b3

*Vidéo d'une minute : le problème, le relais, les économies. [La télécharger](docs/relais.mp4).*

https://github.com/user-attachments/assets/9057d2d0-0b03-4a59-b9e1-e00b9e9c2815

*Le reste de la boîte à outils en une minute : l'appli, le registre de règles, l'avocat du diable, les skills et les images. [La télécharger](docs/outils.mp4).*

---

## Installation

Choisissez **une** des deux façons. Les deux installent les mêmes plugins ; l'appli ajoute un tableau
de bord.

### Prérequis

| | Sert à |
|---|---|
| [Claude Code](https://docs.claude.com/fr/docs/claude-code), version récente, connecté (testé avec la 2.1.291) | tout |
| **Node.js 18 ou plus récent** dans le PATH (`node --version`) | les plugins : leurs hooks sont de petits scripts Node |
| Windows 10/11 x64, ou macOS 12 ou plus récent (Intel ou Apple Silicon) | l'appli Relais |
| Windows 10/11 x64 | l'installation guidée du plugin `images` |
| Carte graphique NVIDIA (6 Go de VRAM conseillés), environ 15 Go libres | seulement le moteur gratuit d'`images` (sinon : Codex avec un forfait ChatGPT Plus ou Pro payant) |

Les plugins `relais` et `avocat` ont aussi du code pour macOS et Linux, mais leurs hooks n'ont été testés
à la main que sous Windows pour l'instant. L'appli Mac est construite et testée automatiquement sur macOS
(GitHub Actions), mais pas encore à la main sur un vrai Mac. Les retours sont bienvenus.

> [!WARNING]
> **Sans Node.js 18+, les plugins s'installent mais ne font rien**, sans aucun message d'erreur : leurs
> hooks sont des scripts Node. Vérifiez avec `node --version` dans un terminal ; s'il est absent ou trop
> ancien, installez la version LTS depuis [nodejs.org](https://nodejs.org), puis rouvrez le terminal et
> Claude Code.

### A. L'appli Relais (Windows ou Mac) : tableau de bord + plugins en un clic

**Sous Windows**

1. Téléchargez **`Relais-Setup-<version>.exe`** dans la [dernière release](https://github.com/nathangerardeaux/claude-relais/releases/latest).
2. Lancez-le. L'appli n'est pas encore signée : Windows SmartScreen peut afficher un avertissement,
   cliquez sur **Informations complémentaires**, puis **Exécuter quand même**. L'installateur demande
   un dossier et propose un raccourci dans le menu Démarrer, un raccourci sur le Bureau et le
   lancement avec Windows (décoché par défaut).
3. Ouvrez **Relais**. Si Claude Code n'est pas connecté sur ce PC, l'appli vous demande d'abord
   `claude auth login`.
4. Dans l'onglet **Skills**, cliquez sur **Installer** pour `relais` (et pour `avocat`, `images` ou
   `apprendre` si vous les voulez).
5. **Fermez et rouvrez Claude Code** (toutes les fenêtres ou sessions de terminal ouvertes). Les
   plugins n'agissent que dans les sessions ouvertes après l'installation. Pour avocat, tapez ensuite
   `/avocat on` ; pour images, tapez `/images:configurer` ; pour apprendre, tapez
   `/apprendre <adresse ou fichier vidéo>`.

Sous Windows, l'appli vérifie les mises à jour sur GitHub (10 s après le démarrage, puis toutes les
6 heures) et **demande** avant de télécharger ou d'installer quoi que ce soit.

**Sous Mac** (macOS 12 ou plus récent)

1. Téléchargez **`Relais-<version>-mac.dmg`** dans la [dernière release](https://github.com/nathangerardeaux/claude-relais/releases/latest)
   (un seul fichier universel : Intel et Apple Silicon), ouvrez-le et glissez **Relais** dans Applications.
2. L'appli n'est pas signée par Apple (pas de compte développeur payant) : macOS bloque donc le premier
   lancement. Jusqu'à macOS 14, clic droit sur l'appli, puis **Ouvrir**. **Sur macOS 15 et plus, cela ne
   suffit plus** : essayez d'ouvrir l'appli une fois, puis allez dans **Réglages Système > Confidentialité
   et sécurité**, descendez et cliquez sur **Ouvrir quand même**. Ou, dans le Terminal :
   `xattr -cr /Applications/Relais.app`, puis rouvrez-la.
3. Claude Code (`claude`) et Node.js 18+ doivent être installés (l'appli lit le PATH de votre shell pour
   les trouver). Si Claude Code n'est pas connecté, lancez d'abord `claude auth login`.
4. Faites ensuite les étapes 4 et 5 ci-dessus (onglet **Skills**, puis fermez et rouvrez Claude Code).
5. **Pas de mise à jour automatique sur Mac** : l'appli regarde la dernière release et, s'il y en a une plus
   récente, vous prévient et ouvre la page de la release. Téléchargez-y le nouveau `.dmg` et remplacez l'appli.

*La version Mac est construite et testée automatiquement sur macOS (CI GitHub Actions), mais pas encore
testée à la main sur un vrai Mac : les retours sont bienvenus.*

### B. Les plugins seuls (dans Claude Code, tout système)

Dans Claude Code :

```
/plugin marketplace add nathangerardeaux/claude-relais
/plugin install relais@claude-relais
```

En option, depuis le même marketplace : `/plugin install avocat@claude-relais`,
`/plugin install images@claude-relais` et `/plugin install apprendre@claude-relais`. Ensuite **fermez et rouvrez Claude Code** (les plugins
n'agissent que dans les sessions ouvertes après l'installation) et vérifiez avec `claude plugin list`.

Les mêmes commandes marchent dans un terminal : `claude plugin marketplace add nathangerardeaux/claude-relais`,
puis `claude plugin install relais@claude-relais`.

> **N'installez chaque plugin qu'une fois.** Le bouton Installer de l'appli copie le plugin dans
> `~/.claude/skills/` (il apparaît comme `relais@skills-dir`) ; le marketplace l'installe comme
> `relais@claude-relais`. Avec les deux, les hooks tournent deux fois.

**Disque externe ou réseau :** Claude Code refuse d'installer un marketplace depuis un emplacement
qu'il juge « network-shaped ». Utilisez l'appli, ou clonez le dépôt et lancez
`node plugins/relais/scripts/installer.mjs` (`--update` pour mettre à jour).

**Désinstaller :** `/plugin uninstall relais@claude-relais` (installation par le marketplace), ou
supprimez `~/.claude/skills/relais/` (installation par l'appli). L'onglet **Gestion des skills** peut
aussi désactiver un plugin. L'appli se désinstalle depuis les paramètres de Windows (sous Mac, glissez Relais à la corbeille). Vos relais restent
dans `~/.claude/relais/`.

---

## Ce que vous obtenez

| | Ce que ça fait |
|---|---|
| Plugin **relais** | Mesure la taille de la conversation à chaque message. Au-delà de 150k tokens, Claude écrit un court relais (résumé) du travail ; vous tapez `/clear` et la nouvelle session repart de là. |
| **Registre de règles** (dans relais) | Claude note les pièges et les règles qu'il apprend (par projet ou global). Ils sont rechargés au début de chaque session : la même erreur n'est pas payée deux fois. `/regles` ouvre une conversation pour les revoir. |
| **Note de délégation** (dans relais) | Rappelle à Claude, une fois par session, de confier les longues tâches autonomes à un sous-agent moins cher (Sonnet ou Haiku) qui rend un résultat court. |
| **Modèle selon la tâche** (facultatif, désactivé par défaut) | S'active dans les paramètres du tableau : la note de délégation devient une règle mesurée (Haiku pour les gros relevés, Sonnet pour le code en volume, les petites tâches faites directement, jamais Haiku pour juger ou écrire), plus le profil du projet sur 30 jours. Mesures : [docs/routage.md](docs/routage.md). |
| **learn2skills** (dans relais, activé par défaut) | Quand une session devient longue, la jauge ajoute UNE suggestion de plus à la proposition de relais : décortiquer la conversation pour en tirer des skills. `/relais:learn2skills` (ou dire oui) extrait une version compacte de la conversation, liste les skills que vous avez déjà, fait proposer puis vérifier des candidats par deux sous-agents indépendants, et vous laisse choisir chaque skill et sa destination (`~/.claude/skills`, ou `.claude/skills` du projet). Jamais d'écrasement. La suggestion se désactive dans les paramètres du tableau ; le skill reste utilisable à la main. |
| **Appli Relais** (Windows, Mac) | Un tableau de bord de votre vraie consommation de tokens, conversation par conversation, et la gestion des plugins et skills en un clic. |
| Plugin **avocat** | Un interrupteur « avocat du diable » : tant qu'il est allumé, un agent indépendant en lecture seule essaie de réfuter chaque réponse avant que Claude conclue. |
| Plugin **images** | Génération d'images depuis Claude Code : gratuite avec un Stable Diffusion local (carte NVIDIA), ou Codex avec un forfait ChatGPT payant. Claude écrit le prompt, regarde le résultat et recommence si besoin. |
| Plugin **apprendre** | Apprendre un savoir-faire en ligne de commande ou en code à partir d'une vidéo : Claude récupère les sous-titres et les images clés d'une vidéo YouTube (ou d'un fichier local), en écrit un skill, puis s'entraîne dans un dossier dédié et corrige le skill après chaque échec. Utilise yt-dlp et ffmpeg (rien n'est installé sans votre accord). |

*« Relais » comme dans une course de relais : une session passe le témoin à la suivante.*

---

## Pourquoi Claude Code coûte si cher

Claude Code ne « se souvient » pas de la conversation : **à chaque action** (lire un fichier, lancer
une commande, modifier du code), il renvoie **toute** la conversation au modèle. Le cache rend cette
relecture moins chère, mais elle est comptée, des centaines de fois par jour.

| Taille de la conversation | Actions dans la journée | Tokens relus |
|---|---|---|
| 50k | 300 | 15 millions |
| 500k | 300 | **150 millions** |

Même travail, dix fois plus de tokens. Mesuré sur l'historique réel de l'auteur (3 semaines,
103 sessions) : **97 %** des tokens étaient des relectures d'historique, moins de 1 % du texte écrit
par le modèle, et la plus grosse conversation relisait en moyenne **508k tokens par action**, sur
10 016 actions.

---

## Comment marche relais

```mermaid
graph LR
  A[Vous envoyez un message] --> B{Jauge : taille de la conversation}
  B -->|sous 150k| C[Silence]
  B -->|150k, 250k, puis tous les +100k| D[Claude finit votre demande<br/>puis écrit le relais]
  D --> E[Vous tapez /clear quand ça vous arrange]
  E --> F[La session neuve recharge le relais<br/>et continue]
```

1. **La jauge** (à chaque message envoyé) lit la fin du journal local de la conversation et mesure ce
   que la dernière réponse a dû relire. Sous 150k : rien.
2. **Le relais.** À chaque seuil, Claude termine votre demande en cours, puis écrit (ou rafraîchit) un
   fichier de relais pour cette conversation : objectif, où on en est, décisions, prochaine étape
   exacte, pièges, 60 lignes au plus.
3. **Vous tapez `/clear`** quand vous voulez. Claude ne le fait jamais à votre place.
4. **Reprise automatique.** La nouvelle session recharge le relais toute seule (du code le vérifie
   d'abord : est-il frais, quels fichiers ont changé depuis, un chemin a-t-il disparu) et affiche une
   fois combien de tokens par action ont été libérés :

   > Bilan relais : avant 182k tokens relus à chaque action, maintenant 31k. Libérés : 151k par action (-83 %).

Vous préférez décider vous-même ? `RELAIS_AUTO=0` transforme le relais automatique en simples rappels,
et vous tapez `/relais` quand vous le voulez.

### Combien ça économise

Simulation sur les 5 plus grosses conversations réelles de l'auteur, avec un relais dès que la
conversation dépassait 150k (session neuve mesurée : environ 41k) :

| Conversation | Actions | Relu par action (moyenne) | Tokens relus : réel → avec relais | Économie |
|---|---|---|---|---|
| 1 | 28 308 | 521k | 14 756 M → 3 307 M | **-78 %** |
| 2 | 10 016 | 508k | 5 086 M → 1 066 M | **-79 %** |
| 3 | 4 667 | 507k | 2 367 M → 1 170 M | -51 % |
| 4 | 1 035 | 408k | 423 M → 107 M | -75 % |
| 5 | 724 | 556k | 402 M → 73 M | -82 % |
| **Total** | | | **23 034 M → 5 723 M** | **-75 %** |

La conversation 3 économise moins : de longues phases de travail autonome sans message de
l'utilisateur, et la jauge n'agit que quand vous écrivez. Mesurez vos propres chiffres (lecture seule) :

```
node plugins/relais/scripts/simuler-economie.mjs --top 5
```

Tous les détails (format du relais, règles de reprise, registre de règles, réglages) :
[plugins/relais/README.fr.md](plugins/relais/README.fr.md).

---

## L'appli Relais

Un tableau de bord local (appli Windows ou Mac, ou `node tableau/serveur.mjs` / `lancer-tableau.cmd` dans un
navigateur, sur tout système avec Node) qui lit vos journaux Claude Code **sans jamais les modifier**.

| Onglet | Ce qu'on y voit et y fait |
|---|---|
| **Vue d'ensemble** | Tokens aujourd'hui / 7 jours / 30 jours, par jour et par projet, où ils partent (relus, écrits, générés), vos conversations les plus gourmandes, et des conseils calculés sur vos propres chiffres. |
| **Conversations** | Recherchez et ouvrez n'importe quelle conversation : courbe du contexte avec les seuils 150k / 250k, tokens ajoutés par chaque outil, sous-agents, modèles, et un tableau message par message. Un clic sur un message montre chaque appel au modèle qu'il a provoqué. Les chiffres sont en tokens, pas en argent. |
| **Skills** | Installez ou mettez à jour les plugins de ce dépôt en un clic, plus quelques skills externes choisis (Remotion avec une démo vidéo, skills de design et d'outils en ligne de commande), installés seulement après votre confirmation. |
| **Commandes** | Toutes les commandes « / » que vous pouvez taper : celles de Claude Code, de chaque plugin installé, de vos skills, de votre compte claude.ai et du projet choisi, avec ce que fait chacune, une recherche et un bouton Copier. Lecture seule. |
| **Gestion des skills** | Chaque plugin installé avec son coût permanent en contexte. Activez-le ou désactivez-le partout ou **dans un seul projet**, et lancez Claude avec un profil choisi. |
| **Mémoire** | Le registre de règles : filtrer, ajouter, modifier, désactiver, supprimer. Voyez quels fichiers d'instructions Claude Code a vraiment chargés. Un chat « règles » (sans outil, sans accès aux fichiers) propose des modifications sous forme de cartes appliquées en un clic. |
| **Analyse de skills** | Choisissez une conversation passée (ou jusqu'à trois du même projet) et laissez Relais en tirer des skills : une première exécution de Claude propose des candidats, une seconde, indépendante, les vérifie (valeur, doublons, données sensibles). Aucun outil n'est donné à l'une ni à l'autre, et l'analyse consomme du quota de votre abonnement Claude. Vous cochez les skills, choisissez la destination de chacun et les créez ; rien n'est jamais écrasé. Disponible même quand la suggestion learn2skills est désactivée. Avant de lancer, l'onglet affiche une estimation (conversations, tokens de l'extrait envoyé, 2 appels) et ce que coûtent déjà vos skills installés à chaque session ; après, les tokens réellement consommés. Voir [ce que Claude reçoit](#confidentialité-et-réseau). |
| **Avocat du diable** | L'interrupteur de l'avocat. |
| **Paramètres** | L'interrupteur learn2skills (appli et navigateur), plus, dans l'appli, lancement avec Windows, version, mises à jour. Une fenêtre annonce learn2skills une fois. |

Il ne s'ouvre que si Claude Code est connecté sur la machine (`claude auth status`), et affiche le nom
du compte et le forfait. En français ou en anglais, selon la langue du système.

---

## Confidentialité et réseau

| Partie | Réseau | Lit | Écrit |
|---|---|---|---|
| relais, avocat (scripts) | **aucun** (seulement des appels `git` locaux) | la fin de votre journal Claude Code | `~/.claude/relais/`, `~/.claude/avocat/` (sous `$CLAUDE_CONFIG_DIR` s'il est défini) |
| avocat (l'agent vérificateur) | peut faire des recherches web, comme tout agent Claude | vos fichiers, en lecture seule | rien |
| Tableau / appli | écoute sur **127.0.0.1 seulement** ; sorties seulement pour les mises à jour de l'appli (GitHub), les boutons que vous cliquez (installations, un fichier de design) et, seulement si vous avez accepté, les statistiques anonymes ci-dessous | vos journaux, en lecture seule ; **jamais un jeton de connexion** | un index local (`tableau/.cache/`, avec de courts extraits de messages), le registre, les réglages |
| Chat « règles » | envoie le registre à Claude via `claude -p`, sans outil | le registre | seulement les cartes que vous appliquez |
| Analyse de skills (onglet de l'appli) | envoie à Claude un extrait du texte des conversations choisies, via `claude -p` (2 appels, sans outil) | les conversations choisies, en lecture seule | seulement les skills que vous cochez, sans jamais en écraser un |
| images | téléchargements à l'installation (GitHub, Hugging Face, pip) ; Stable Diffusion tourne sur 127.0.0.1 ; **le moteur Codex envoie votre prompt à OpenAI** | | les images dans votre projet |
| apprendre | yt-dlp télécharge les sous-titres et une copie en 480p depuis YouTube (sans cookie ni compte) ; un fichier local reste local | la vidéo et ses sous-titres | un dossier de travail (`~/entrainement/<nom>` par défaut) et le skill écrit |

- **Analyse de skills et learn2skills : ce que Claude reçoit.** L'analyse (l'onglet **Analyse de skills** de
  l'appli, via `claude -p`, comme Claude Code lui-même parle à Claude) envoie à Claude un **extrait du texte
  des conversations que vous avez choisies** : vos messages, ses réponses, les commandes lancées et les
  erreurs ; les gros résultats d'outils sont laissés de côté. Les secrets (clés, jetons, mots de passe),
  les adresses e-mail et les chemins personnels sont masqués par une détection automatique, **qui peut en
  rater** : relisez chaque skill avant de le créer, et évitez une conversation qui contient quelque chose de
  sensible. Elle consomme du quota de votre forfait (2 appels : un pour proposer, un pour vérifier). Avant
  de lancer, l'onglet affiche une estimation de ce qui sera envoyé ; après, les tokens réellement consommés.
  `/relais:learn2skills` fait le même travail dans votre session Claude Code, avec ses propres sous-agents.
  Aucun skill n'est écrit sans votre coche, ni par-dessus un skill existant.
- **Statistiques d'usage anonymes (appli de bureau seulement, désactivées tant que vous n'avez pas dit
  oui).** À la première ouverture, l'appli pose la question une fois. Si vous acceptez, elle envoie un
  petit résumé quotidien à `api.nybo.fr` : temps avec la fenêtre au premier plan, nombre d'ouvertures de
  chaque onglet, plugins relais / avocat / images installés ou non (version, relais écrits sur 7 jours,
  avocat du diable activé ou non), versions de l'appli, de Windows, de Claude Code et de Node.js, et la
  langue, sous un identifiant aléatoire. Jamais d'e-mail, de nom, de chemin, de nom de projet ni de
  contenu de conversation. Vous pouvez la couper, voir le JSON exact ou supprimer vos données du serveur
  dans **Paramètres**. Les plugins eux-mêmes n'envoient rien. Format exact :
  [docs/statistiques.md](docs/statistiques.md).
- Un relais contient des informations sur votre projet (chemins, décisions). Il reste sur votre disque.
  Claude a pour consigne de n'y mettre **aucun secret**, et la reprise signale ce qui y ressemble ;
  relisez-le si votre projet est sensible.
- En cas d'erreur, les hooks se taisent : ils ne bloquent **jamais** un message ni une session.

---

## Réglages

Variables d'environnement facultatives, par exemple dans le bloc `env` de `~/.claude/settings.json` :

| Variable | Défaut | Rôle |
|---|---|---|
| `RELAIS_SEUIL_K` | `150` | Premier seuil, en milliers de tokens |
| `RELAIS_SEUIL_FORT_K` | `250` | Seuil insistant |
| `RELAIS_AUTO` | actif | `0` = simples rappels, vous tapez `/relais` vous-même |
| `RELAIS_MEMOIRE` | actif | `0` = ne pas recharger le registre de règles au début des sessions |
| `RELAIS_DELEGUER` | actif | `0` = pas de note de délégation |
| `RELAIS_LANG` | système | `en` ou `fr` |
| `AVOCAT_MIN_CAR` | `200` | avocat : les réponses plus courtes et sans action ne sont pas vérifiées |

**Quel seuil ?** Sur les conversations mesurées : 100k = -83 %, 150k = -79 %, 250k = -71 %. Plus bas
économise plus, mais passe la main plus souvent.

---

## Dépannage

- **Aucun rappel ne s'affiche.** Vérifiez `claude plugin list` et que la session a été ouverte après
  l'installation. Sous 150k, le silence est normal. Certaines extensions d'éditeur n'affichent pas les
  messages des hooks : Claude reçoit quand même la note.
- **`node` introuvable.** Installez Node.js 18+ et ouvrez un nouveau terminal.
- **Rappels ou relais en double.** Le plugin est installé deux fois (appli + marketplace) : gardez-en
  un.
- **Le relais n'est pas rechargé après `/clear`.** Il n'est rechargé que si Claude l'a écrit ou
  rafraîchi peu avant ; sinon il est seulement annoncé. Dites « reprends le relais » pour le charger.
- **Erreur « network-shaped ».** Voir la note sur les disques externes dans [Installation](#installation).
- **Déboguer les hooks :** `claude --debug`, ou `/debug` pendant une session.

## Limites

- relais ne vide jamais la conversation à votre place : l'économie dépend de votre `/clear` quand le
  relais est prêt.
- Pendant une longue phase autonome sans message de votre part, la jauge ne se déclenche pas.
- Le résumé est écrit par le modèle : relisez le relais pour les tâches critiques.
- Les économies ci-dessus sont des simulations sur un historique réel, pas une garantie.

---

## Tests et licence

Chaque suite tourne dans un dossier temporaire, jamais dans votre vrai `~/.claude` :

```
node plugins/relais/scripts/tester.mjs                 # 238 tests
node plugins/avocat/scripts/tester.mjs                 # 17 tests
node plugins/images/scripts/tester.mjs                 # 74 tests
node plugins/images/scripts/tester-installation.mjs    # 106 tests
node plugins/apprendre/scripts/tester.mjs              # 99 tests
node tableau/tester.mjs                                # 431 tests
```

Les vidéos sont faites avec Remotion : source dans [video/](video/).

Licence : GPL-3.0 ou version ultérieure (voir [LICENSE](LICENSE)). Copyright (C) 2026 nathangerardeaux.
Les versions publiées avant ce changement (relais 2.1.0 et antérieures) restent disponibles sous
licence MIT.
