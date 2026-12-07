# Sizobelle

Score keeper for three card games, built as a web app you install on your iPhone's Home Screen. No App Store, and nothing to rebuild. A public results page shows the Sizobelle team's record against everyone it plays.

- App: `https://louaii.github.io/Sizobelle/`
- Public results: `https://louaii.github.io/Sizobelle/results.html`

## Games

The lowest score wins. Hearts are 1 point each, the Queen ♠ is 13 and the Ten ♦ is 10. **Doublet** means one player takes the Queen, the Ten and all 13 hearts. That player scores the doublet value and everyone else scores 0. Doublet scoring can be turned off when you start a game.

| Game | How it's played | Ends at | Special |
|---|---|---|---|
| **Sizobelle** | 2 vs 2 matches (see below) | Team total 101 | Doublet 37 |
| **Leekha** | 4 players, each for themselves | 101 | Doublet 37 |
| **301** | 4 players, each for themselves | 301 | Opened Queen 26, opened Ten 20. Doublet 37 / 47 (Ten opened) / 50 (Queen opened) / 74 (both opened) |

### Sizobelle matches

- **Game:** partners' points add up. When a team reaches 101, the lower team wins the game.
- **Partie:** the first team to win 2 games wins the partie.
- **Match:** as many parties as you play against one pair of opponents (3, 5, ...). The final score is parties won, e.g. Sizobelle 3–2.
- Finished matches go to the **Sizobelle log** in the app. They can be published to `results.json`, which `results.html` shows publicly.
- Both the log and the public page have one tab per pair of opponents (e.g. "Green & Raefat"). Each match shows its date, the parties score (e.g. 2–1) and a green **W** or red **L**. Tap a match to see each partie's score.
- **Privacy:** the public log only says "Sizobelle". Our own players' names and individual game scores are never published. Only the opponents' names, dates and partie scores are public.

## Publishing setup (one time, on the phone)

1. On GitHub, create a fine-grained token: **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
   - Repository access: **Only select repositories → Sizobelle**
   - Permissions: **Contents → Read and write**
2. In the app, open **Sizobelle log → ⚙ Settings**. Enter your GitHub username, the repo name (`Sizobelle`) and the token, then tap **Test connection**.
3. After that, **Finish match** publishes the result automatically. If you were offline, tap **Publish** in the log later.

The token is stored only on that phone. It can only touch the Sizobelle repo.

## Files

- `index.html`, `styles.css`, `app.js`: the app
- `results.html`, `results.json`: public results page and its data (written by the app)
- `manifest.webmanifest`, `sw.js`: Home Screen install and offline support
- `icons/`: app icons (rebuild them with `powershell -File tools\make-icons.ps1`)
- `tools/serve.js`: local test server (`node tools/serve.js`, then open http://localhost:5173)

## Updating the app on the phone

After you change any app file, bump `VERSION` in `sw.js`. Then open the app on the phone while online, close it, and open it again.
