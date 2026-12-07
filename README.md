# Neon Drift

An original neon arcade game for phones and computers, built for **YouTube Playables**.

You steer a glowing ship through a rain of neon blocks and spinning saws. Collect orbs to build combos, skim close past obstacles for bonus points, and grab power-ups. The game speeds up the longer you survive.

## Controls
| Action | Touch | Keyboard / Mouse |
|---|---|---|
| Steer | Drag anywhere (relative drag, so your thumb never covers the ship) | ← → / A D / move the mouse |
| Start / Retry | Tap | Space / Enter / click |
| Pause | — | P / Esc |
| Mute (outside YouTube only) | — | M |

## Power-ups
- **S – Shield**: protects you from one hit
- **T – Slow-mo**: slows everything down for 4 seconds
- **M – Magnet**: pulls orbs toward you for 6 seconds

## Files
- `index.html`: the page, which loads the YouTube Playables SDK
- `game.js`: the whole game (canvas rendering and synthesized sound, no asset files)

## YouTube Playables integration
- Loads the SDK `https://www.youtube.com/game_api/v1` before the game code
- `ytgame.game.firstFrameReady()` after the first frame is drawn, then `ytgame.game.gameReady()`
- Saves the best score in the cloud with `ytgame.game.saveData` and `loadData`
- Sends the score on game over with `ytgame.engagement.sendScore`
- Responds to `ytgame.system.onPause` and `onResume`, and to `isAudioEnabled` and `onAudioEnabledChange`
- Makes no other network requests and loads no external assets
- Outside YouTube, the SDK calls are skipped and the best score is saved in `localStorage`

## Run locally
Open `index.html` in a browser, or serve the folder:
```
python -m http.server 8000
```
Then visit http://localhost:8000

## Host on GitHub Pages
```
git init
git add .
git commit -m "Neon Drift"
git branch -M main
git remote add origin https://github.com/<your-username>/neon-drift.git
git push -u origin main
```
Then on GitHub, open **Settings → Pages**, choose **Deploy from a branch**, select `main` and `/ (root)`, and save.
Your game will be at `https://<your-username>.github.io/neon-drift/`.
