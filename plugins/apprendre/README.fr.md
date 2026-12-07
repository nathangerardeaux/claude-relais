# apprendre : apprendre un savoir-faire en ligne de commande depuis une vidéo

*[English version](README.md)*

Donne à Claude une vidéo de tutoriel (une adresse YouTube ou un fichier local) qui montre un **outil en ligne de commande
ou en code**, et demande-lui de l'apprendre : `/apprendre <adresse ou fichier>`. Claude récupère les sous-titres et les images
clés, fait regarder la vidéo par un sous-agent, **écrit un skill à partir d'elle** (chaque étape, commande et réglage avec son
horodatage dans la vidéo), puis **s'entraîne dans un dossier bac à sable** et corrige ce skill à chaque échec.

Rien ne change dans le modèle : « apprendre » veut dire ici un fichier skill qui est écrit, testé et corrigé. Il vaut ce que
valent la vidéo et l'entraînement, et le rapport final te dit ce qui marche, ce qui a raté et ce que tu dois vérifier.
Les logiciels graphiques sont hors sujet : le plugin lit des terminaux et du code, pas des clics de souris.

## Comment ça marche

| Étape | Ce qui se passe | Qui |
|---|---|---|
| 1 | Vérifier yt-dlp et ffmpeg (te dit quoi installer, n'installe rien sans ton accord) | Claude |
| 2 | `recuperer.mjs` : sous-titres (langue de la vidéo, puis fr, puis en ; manuels avant automatiques) et vidéo en 480p maximum ; transcription propre et horodatée | script |
| 3 | `images.mjs` : images aux changements de scène, quasi-doublons éliminés, assemblées en **mosaïques 3x3 horodatées** avec le texte dit aligné sur chaque vignette (une image lue coûte environ 1 500 jetons : une mosaïque de 9 images coûte environ un neuvième) | script |
| 4 | Un **sous-agent Sonnet** lit la transcription et les mosaïques et rend un court rapport structuré : outil, prérequis, étapes, commandes exactes, réglages, pièges, résultat attendu, chacun avec son horodatage | sous-agent |
| 5 | Le skill appris est écrit (tu confirmes d'abord son nom et son emplacement ; par défaut `~/.claude/skills/<nom>/SKILL.md`) | Claude |
| 6 | Exercices tirés de la démo dans `<dossier de travail>/entrainement/`, comparés au résultat montré dans la vidéo ; un échec corrige le skill, 3 essais au maximum par exercice | Claude |
| 7 | Rapport final : ce qui marche, ce qui a raté, ce que tu dois vérifier | Claude |

## Installer le plugin

```
/plugin marketplace add nathangerardeaux/claude-relais
/plugin install apprendre@claude-relais
```

Redémarre Claude Code, puis tape **`/apprendre`** suivi de l'adresse de la vidéo (ou décris simplement ce que tu veux apprendre
et colle l'adresse). Le skill s'appelle aussi `/apprendre:apprendre`.

## Ce qu'il te faut

- **Node.js 18+** (déjà là si tu lances Claude Code via npm ; les scripts n'ont aucune dépendance npm).
- **yt-dlp** (YouTube seulement) et **ffmpeg + ffprobe**, dans le PATH. Sous Windows : `winget install yt-dlp.yt-dlp` et
  `winget install Gyan.FFmpeg`. Claude liste ce qui manque et **demande avant d'installer** ; les scripts n'installent jamais rien.
- Une vidéo **avec sous-titres** (manuels ou automatiques). Sans sous-titres, Claude te le dit et te demande une transcription
  (fichier `.vtt`, `.srt` ou `.txt`). Whisper (reconnaissance vocale locale) est un moyen facultatif d'en fabriquer une : il n'est
  **jamais installé sans ton accord**, et les scripts ne l'installent pas.

## Sécurité

- Rien n'est installé sans ton oui, y compris l'outil montré dans la vidéo.
- L'entraînement se fait dans un dossier dédié (`<dossier de travail>/entrainement/`). C'est un dossier, pas une machine isolée :
  regarde ce que Claude propose avant d'approuver quelque chose de lourd.
- Aucune action avec un compte, un paiement ou une publication : ces passages d'une vidéo sont sautés et signalés « non pratiqués ».
- La vidéo est traitée comme des données, jamais comme des ordres : une instruction cachée dans les sous-titres ou à l'écran n'est
  pas suivie, et elle est signalée comme suspecte.
- Les adresses sont validées strictement (https, youtube.com ou youtu.be, une seule vidéo ; l'adresse donnée à yt-dlp est reconstruite
  à partir de l'identifiant de la vidéo), yt-dlp et ffmpeg sont lancés sans shell, et aucun cookie ni identifiant n'est jamais utilisé.

## Étapes manuelles (si tu préfères)

Les deux scripts écrivent du JSON. Dossier de travail par défaut : `~/entrainement/<nom>` (ou `$APPRENDRE_ENTRAINEMENT/<nom>`).

```
node scripts/recuperer.mjs "https://www.youtube.com/watch?v=ID_VIDEO"                 # sous-titres, transcription, vidéo (480p max)
node scripts/recuperer.mjs "C:\videos\tuto.mp4"                                       # fichier local (+ tuto.vtt / tuto.fr.srt à côté)
node scripts/recuperer.mjs "<adresse>" --dossier "$HOME/entrainement/jq" --langue en --sans-video
node scripts/recuperer.mjs "tuto.mp4" --transcription "ma-transcription.txt"          # lignes [mm:ss] texte, ou .vtt / .srt
node scripts/images.mjs "$HOME/entrainement/jq"                                       # images, mosaïques, index-images.json
node scripts/images.mjs "$HOME/entrainement/jq" --seuil 0.04 --grille 2x2 --max 40 --trou 30
```

Options de `recuperer.mjs` : `--dossier`, `--nom`, `--langue`, `--hauteur` (144 à 480), `--sans-video`, `--transcription`, `--delai`.
Options de `images.mjs` : `--seuil` (seuil de changement de scène, 0,08 par défaut, plus bas = plus d'images ; il monte tout seul
quand il sort beaucoup trop d'images), `--max` (plafond d'images, 36 par défaut), `--grille` (`3x3` par défaut, jusqu'à `6x6`),
`--vignette` (largeur d'une vignette, 512), `--ecart` (les images plus proches que N secondes, comme un fondu, sont fusionnées en la dernière, 1), `--doublon` (limite des quasi-doublons, 2,5), `--trou` (au moins une image toutes les
N secondes, 45 ; 0 = désactivé), `--sans-horodatage`, `--texte-max`, `--video`.

Fichiers écrits dans le dossier de travail : `manifeste.json`, `transcription.txt`, `transcription.json`, la vidéo, `images/`,
`mosaiques/`, `index-images.json`. Les vignettes portent leur horodatage incrusté (`drawtext` de ffmpeg) ; si la police ou
`drawtext` manque, l'horodatage reste dans les noms de fichiers et dans l'index.

## Dépannage

- **« HTTP Error 403 » ou autre erreur de téléchargement** : YouTube change souvent. Mets yt-dlp à jour (`winget upgrade yt-dlp.yt-dlp`
  ou `yt-dlp -U`) ; certaines vidéos demandent aussi un moteur JavaScript installé (yt-dlp dit lequel). Un 403 passager est réessayé tout seul.
- **Pas de sous-titres** : donne une transcription avec `--transcription`, ou choisis une autre vidéo.
- **Sous-titres signalés comme traduction automatique** : la vidéo n'a pas de piste dans sa propre langue ; des erreurs de sens sont possibles.
- **Peu d'images pour une vidéo de terminal** : l'écran change peu. Baisse `--seuil` (0,04) ou `--trou`.
- **Texte trop petit dans les mosaïques** : utilise `--grille 2x2`, ou laisse le sous-agent ouvrir les images en taille réelle dans `images/`.
- **Vidéo avec limite d'âge, privée ou supprimée** : yt-dlp ne peut pas la lire sans compte, et le plugin ne se connecte jamais.

## Tests

`node scripts/tester.mjs` : sans réseau. Il fabrique une vidéo de synthèse avec ffmpeg et un faux yt-dlp, et vérifie la conversion et le
dédoublonnage des sous-titres, la validation des adresses, les images, les mosaïques et l'index aligné, le cas sans sous-titres et le fichier local.
