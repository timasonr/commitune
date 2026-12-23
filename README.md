# Commitune

Turns your GitHub contribution graph into music.

![Commitune playing a contribution graph](docs/demo.gif)

**[Live demo](https://timasonr.github.io/commitune/)**

## How the graph becomes sound

- Each week column is one step, played as an eighth note (120 BPM by default).
- The seven days are seven notes of the C major pentatonic, Sunday on top: D5 C5 A4 G4 E4 D4 C4.
- A day's contribution level sets its volume. Empty days stay silent.
- Every four weeks a bass note (A2, F2, C3, G2) sounds, as loud as those weeks were busy.

Pick Keys, Chip or Bells, change the tempo while it plays, click a day to hear it,
or click above a column to jump there. Space plays and stops.
Share a link like `?user=torvalds&bpm=120&sound=keys`.

## Run locally

No build step or dependencies. Serve the folder over HTTP (ES modules don't load from `file://`):

```sh
python -m http.server
```

Then open http://localhost:8000.

## Thanks

Contribution data comes from [grubersjoe/github-contributions-api](https://github.com/grubersjoe/github-contributions-api).
Example profiles are bundled in `data/` so the demo works even when the service is down.

## License

[MIT](LICENSE)
