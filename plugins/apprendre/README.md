# apprendre: learn a command-line know-how from a video

*[Version française](README.fr.md)*

Give Claude a tutorial video (a YouTube address or a local file) that shows a **command-line or code tool**, and ask it
to learn it: `/apprendre <address or file>`. Claude fetches the subtitles and the key frames, has a sub-agent watch the
video, **writes a skill from it** (every step, command and setting with its timestamp in the video), then **practises
in a sandbox folder** and corrects that skill after every failure.

Nothing changes in the model: "learning" here means a skill file that is written, tested and fixed. It is only as good as
the video and the training, and the final report tells you what worked, what failed and what you should check.
Graphical software is out of scope: the plugin reads terminals and code, not mouse clicks.

## How it works

| Step | What happens | Who |
|---|---|---|
| 1 | Check yt-dlp and ffmpeg (tells you what to install, installs nothing without your yes) | Claude |
| 2 | `recuperer.mjs`: subtitles (language of the video, then fr, then en; manual before automatic) and the video in 480p at most; clean timestamped transcript | script |
| 3 | `images.mjs`: frames at scene changes, near-duplicates removed, packed into **timestamped 3x3 mosaics** with the spoken text aligned on each thumbnail (one image read costs about 1 500 tokens: a mosaic of 9 frames costs about a ninth) | script |
| 4 | A **Sonnet sub-agent** reads the transcript and the mosaics and returns a short structured report: tool, prerequisites, steps, exact commands, settings, pitfalls, expected result, each with its timestamp | sub-agent |
| 5 | The learned skill is written (you confirm its name and location first; default `~/.claude/skills/<name>/SKILL.md`) | Claude |
| 6 | Exercises from the demo in `<working folder>/entrainement/`, compared with the result shown in the video; a failure corrects the skill, up to 3 attempts per exercise | Claude |
| 7 | Final report: what works, what failed, what you must check | Claude |

## Install the plugin

```
/plugin marketplace add nathangerardeaux/claude-relais
/plugin install apprendre@claude-relais
```

Restart Claude Code, then type **`/apprendre`** followed by the address of the video (or just describe what you want to learn
and paste the address). The skill is also named `/apprendre:apprendre`.

## What you need

- **Node.js 18+** (already there if you run Claude Code from npm; the scripts have no npm dependency).
- **yt-dlp** (YouTube only) and **ffmpeg + ffprobe**, in the PATH. On Windows: `winget install yt-dlp.yt-dlp` and
  `winget install Gyan.FFmpeg`. Claude lists what is missing and **asks before installing**; the scripts never install anything.
- A video **with subtitles** (manual or automatic). Without subtitles Claude tells you so and asks for a transcript
  (`.vtt`, `.srt` or `.txt` file). Whisper (local speech recognition) is an optional way to make one: it is **never installed
  without your agreement**, and the scripts do not install it.

## Safety

- Nothing is installed without your yes, including the tool shown in the video.
- Practice happens in a dedicated folder (`<working folder>/entrainement/`). It is a folder, not an isolated machine: look at
  what Claude proposes before approving anything heavy.
- No action with an account, a payment or a publication: those parts of a video are skipped and reported as "not practised".
- The video is treated as data, never as orders: an instruction hidden in subtitles or on screen is not followed, and is
  reported as suspicious.
- Addresses are validated strictly (https, youtube.com or youtu.be, one single video; the address given to yt-dlp is rebuilt
  from the video id), yt-dlp and ffmpeg are started without a shell, and no cookie or login is ever used.

## Manual steps (if you prefer)

Both scripts print JSON. Working folder by default: `~/entrainement/<name>` (or `$APPRENDRE_ENTRAINEMENT/<name>`).

```
node scripts/recuperer.mjs "https://www.youtube.com/watch?v=VIDEO_ID"                 # subtitles, transcript, video (480p max)
node scripts/recuperer.mjs "C:\videos\tuto.mp4"                                       # local file (+ tuto.vtt / tuto.fr.srt next to it)
node scripts/recuperer.mjs "<address>" --dossier "$HOME/entrainement/jq" --langue en --sans-video
node scripts/recuperer.mjs "tuto.mp4" --transcription "ma-transcription.txt"          # [mm:ss] text lines, or .vtt / .srt
node scripts/images.mjs "$HOME/entrainement/jq"                                       # frames, mosaics, index-images.json
node scripts/images.mjs "$HOME/entrainement/jq" --seuil 0.04 --grille 2x2 --max 40 --trou 30
```

`recuperer.mjs` options: `--dossier`, `--nom`, `--langue`, `--hauteur` (144 to 480), `--sans-video`, `--transcription`, `--delai`.
`images.mjs` options: `--seuil` (scene threshold, 0.08 by default, lower = more frames; it rises by itself when far too many frames
come out), `--max` (frame ceiling, 36 by default), `--grille` (`3x3` by default, up to `6x6`), `--vignette` (thumbnail width, 512),
`--ecart` (frames closer than N seconds, such as a fade, are merged into the last one, 1), `--doublon` (near-duplicate limit, 2.5), `--trou` (at least one frame every N seconds, 45; 0 = off), `--sans-horodatage`,
`--texte-max`, `--video`.

Files written in the working folder: `manifeste.json`, `transcription.txt`, `transcription.json`, the video, `images/`,
`mosaiques/`, `index-images.json`. The thumbnails carry their time burned in (ffmpeg `drawtext`); if the font or `drawtext` is
unavailable, the time stays in the file names and in the index.

## Troubleshooting

- **"HTTP Error 403" or other download errors**: YouTube changes often. Update yt-dlp (`winget upgrade yt-dlp.yt-dlp` or
  `yt-dlp -U`); some videos also need a JavaScript runtime installed (yt-dlp tells which). One transient 403 is retried automatically.
- **No subtitles**: give a transcript with `--transcription`, or pick another video.
- **Subtitles flagged as a machine translation**: the video has no track in its own language; errors of meaning are possible.
- **Few frames for a terminal video**: the screen changes little. Lower `--seuil` (0.04) or `--trou`.
- **Text too small in the mosaics**: use `--grille 2x2`, or let the sub-agent open the full-size frames in `images/`.
- **Age-restricted, private or removed video**: yt-dlp cannot read it without an account, and the plugin never signs in.

## Tests

`node scripts/tester.mjs`: no network. It builds a synthetic video with ffmpeg and a fake yt-dlp, and checks the subtitle
conversion and de-duplication, the address validation, the frames, mosaics and aligned index, and the no-subtitles and local-file cases.
