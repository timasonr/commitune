<h1 align="center">Commitune</h1>

<p align="center">
  <b>Turns your GitHub contribution graph into music.</b><br>
  Type a username, press Enter, and your year plays like a step sequencer.
</p>

<p align="center">
  <a href="https://timasonr.github.io/commitune/"><b>Live demo</b></a>
  &nbsp;·&nbsp;
  <a href="https://timasonr.github.io/commitune/?user=torvalds&bpm=120&sound=keys">torvalds</a>
  &nbsp;·&nbsp;
  <a href="https://timasonr.github.io/commitune/?user=sindresorhus&bpm=140&sound=chip">sindresorhus</a>
  &nbsp;·&nbsp;
  <a href="https://timasonr.github.io/commitune/?user=gaearon&bpm=100&sound=bells">gaearon</a>
</p>

![Commitune playing a contribution graph](docs/demo.gif)

**[Open the demo →](https://timasonr.github.io/commitune/)**

---

## Contents

- [What it does](#what-it-does)
- [How the graph becomes sound](#how-the-graph-becomes-sound)
- [Controls](#controls)
- [Share links](#share-links)
- [Screenshots](#screenshots)
- [How it works inside](#how-it-works-inside)
- [Run locally](#run-locally)
- [Deploy your own](#deploy-your-own)
- [Project structure](#project-structure)
- [Browser support and accessibility](#browser-support-and-accessibility)
- [Thanks](#thanks)
- [License](#license)

## What it does

Your GitHub profile already has a 7 × 53 grid of green squares. Commitune reads it as a score:

- **Columns are time.** The playhead walks left to right, one week per step.
- **Rows are pitch.** Each day of the week has its own note.
- **Color is volume.** Busier days ring louder, empty days stay silent.

No sign-in, no tokens, no backend. It is a single static page that runs entirely in your browser.

## How the graph becomes sound

![How rows, columns and colors map to sound](docs/mapping.png)

| Grid | Sound |
| --- | --- |
| 7 rows, Sunday to Saturday | C major pentatonic, top to bottom: **D5 C5 A4 G4 E4 D4 C4** |
| 1 column (one week) | 1 eighth note: 0.25 s at the default 120 BPM |
| Level 0 / 1 / 2 / 3 / 4 | Volume 0 (silent) / 0.25 / 0.45 / 0.7 / 1.0 |
| Every 4 columns | A bass note cycling **A2 → F2 → C3 → G2**, as loud as those four weeks were busy. Quiet stretches have no bass. |

The pentatonic scale has no clashing intervals, so any mix of days sounds consonant. A busy week plays a full chord and a quiet one a single note.

### Sounds

| Sound | Character |
| --- | --- |
| **Keys** | Soft triangle wave with a touch of octave, like a mellow electric piano |
| **Chip** | Filtered square wave, short and plucky, 8-bit style |
| **Bells** | Sine with inharmonic overtones and a long ring |

Every note has a short attack and a smooth release, so nothing clicks. All voices go through a compressor, so a column with all seven days at full volume stays clean.

## Controls

| Action | How |
| --- | --- |
| Load a profile and play | Type a username, press **Enter** (or click **Play**) |
| Play / Stop | **Play/Stop** button or **Space** (when focus is not in a field or on a button) |
| Jump to a week | Click the thin bar **above a column** |
| Hear a single day | Click a square. The tooltip shows the date and contribution count. |
| Loop | **Loop** toggle (on by default) |
| Tempo | Slider, 80 to 160 BPM. Changes apply on the next step while playing. |
| Sound | **Keys**, **Chip** or **Bells**. Switches while playing. |
| Keyboard on the grid | **Arrow keys** move between days, **Enter** plays the focused day, **Home/End** jump to the first or last week |

Loading a new username stops the current tune.

## Share links

**Copy link** copies a URL with the current profile and settings:

```
https://timasonr.github.io/commitune/?user=torvalds&bpm=120&sound=keys
```

| Parameter | Values | Default |
| --- | --- | --- |
| `user` | GitHub username | none |
| `bpm` | 80 to 160 | 120 |
| `sound` | `keys`, `chip`, `bells` | `keys` |

Opening a link loads the grid right away and waits for you to press Play. Browsers don't allow sound before a click.

## Screenshots

<table>
  <tr>
    <td width="70%"><img src="docs/screenshot-desktop.png" alt="Desktop view while playing"></td>
    <td width="30%"><img src="docs/screenshot-mobile.png" alt="Mobile view at 390 px"></td>
  </tr>
  <tr>
    <td align="center">Desktop, playing. The current column is highlighted and sounding days flash white.</td>
    <td align="center">Phone, 390 px wide. Works down to 360 px without horizontal scrolling.</td>
  </tr>
</table>

### When things go wrong

<table>
  <tr>
    <td width="33%"><img src="docs/state-not-found.png" alt="No such user"></td>
    <td width="33%"><img src="docs/state-quiet.png" alt="A quiet year"></td>
    <td width="33%"><img src="docs/state-unavailable.png" alt="Service unavailable"></td>
  </tr>
  <tr>
    <td align="center">Unknown username</td>
    <td align="center">No contributions this year</td>
    <td align="center">Data service down. The bundled examples still play.</td>
  </tr>
</table>

## How it works inside

**Data.** The page calls the public [github-contributions-api](https://github.com/grubersjoe/github-contributions-api):

```
GET https://github-contributions-api.jogruber.de/v4/{user}?y=last
```

It returns about 368 days with a `count` and a `level` from 0 to 4. Commitune sorts the days, splits them into Sunday-first weeks in UTC so days never shift across time zones, and pads the first and last week with blanks. The username is validated before any request (letters, digits and single hyphens, up to 39 characters). Responses are cached in `sessionStorage` for the session, and storage errors are ignored.

**Offline examples.** The three example profiles live in [`data/`](data/) as saved API responses. They load at startup, so they keep playing when the service or your connection is down.

**Timing.** Notes are not fired with `setTimeout`. A look-ahead scheduler wakes every 25 ms and books the next ~120 ms of notes directly on the `AudioContext` clock. The highlight reads the same clock (adjusted for output latency) on every animation frame, so sound and light stay locked together loop after loop. On stop, a seek or a new profile, the notes already booked are faded out over a few milliseconds instead of being cut.

**Sound chain.** Each note is one or more oscillators → envelope → low-pass filter → sequencer bus → master gain → `DynamicsCompressor` → speakers. There are no samples, so the whole synth is about 250 lines of Web Audio.

## Run locally

There is no build step and nothing to install. ES modules don't load from `file://`, so serve the folder over HTTP:

```sh
git clone https://github.com/timasonr/commitune.git
cd commitune
python -m http.server
```

Then open <http://localhost:8000>. Any static server works, for example `npx serve`.

## Deploy your own

1. Fork the repository.
2. **Settings → Pages → Build and deployment**: Source *Deploy from a branch*, branch `main`, folder `/ (root)`.
3. After a minute the site is live at `https://<you>.github.io/commitune/`.

All paths are relative, so it also works from a subfolder or any static host.

To change the example profiles, save a fresh response to `data/<name>.json` and update `EXAMPLES` in [`js/data.js`](js/data.js):

```sh
curl -o data/<name>.json "https://github-contributions-api.jogruber.de/v4/<name>?y=last"
```

## Project structure

```
commitune/
├── index.html      page markup
├── style.css       layout and GitHub-style colors
├── js/
│   ├── app.js      interface: controls, links, states, keyboard
│   ├── data.js     validation, fetch, cache, week shaping
│   ├── audio.js    voices, compressor, look-ahead sequencer
│   └── grid.js     grid rendering, playhead, flashes, tooltips
├── data/           bundled example profiles
└── docs/           images for this README
```

Plain HTML, CSS and JavaScript modules. No frameworks, no bundler, no npm dependencies, no web fonts, no CDNs, no analytics.

## Browser support and accessibility

- Current Chrome, Edge, Firefox and Safari, desktop and mobile. Needs Web Audio and ES modules.
- Sound starts only after a click or key press. Nothing autoplays.
- Every control works from the keyboard and focus is always visible.
- The grid is a single tab stop with arrow-key navigation. Each day has a label such as *"7 contributions on Sun, Dec 21, 2025"*.
- `prefers-reduced-motion` turns off the loading pulse and the fading flashes. Days still light up, but without animation.

## Thanks

Contribution data comes from [grubersjoe/github-contributions-api](https://github.com/grubersjoe/github-contributions-api). Thank you for keeping it free and CORS-friendly.

## License

[MIT](LICENSE) © 2026 timasonr
