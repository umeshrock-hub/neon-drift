# Neon Drift

An original, one-thumb neon arcade game built for **YouTube Playables**.

**Play:** https://neon-drift-arcade.netlify.app (Netlify) · https://umeshrock-hub.github.io/neon-drift/ (GitHub Pages)
· [Privacy Policy](https://umeshrock-hub.github.io/neon-drift/privacy.html)
· [Terms of Service](https://umeshrock-hub.github.io/neon-drift/terms.html)
· [Support](https://umeshrock-hub.github.io/neon-drift/support.html)

You steer a glowing ship through falling neon blocks, spinning saws and narrow gates. Collect orbs to build combos, skim close past obstacles for bonus points, and grab power-ups. Every run earns XP, which levels you up and unlocks new ships.

## Features
- **Instant start:** one 21 KB file that is ready to play in under 1 second
- **Controls that fit one thumb:** drag anywhere to steer, or use the keyboard or mouse on a computer
- **First-play tutorial:** short hints appear as each new thing shows up, and the first orbs fall right next to your ship for an easy early win
- **Progression:** XP and levels, 6 unlockable ships, and 12 achievements
- **Daily reward:** play once a day to keep your streak; the first run each day starts with a shield and earns 2x XP
- **Saved progress:** saved to YouTube's cloud inside Playables, or in your browser on the website
- **Settings:** sound on/off and screen shake on/off. Screen shake starts off if your device's "reduce motion" setting is on
- **Pause:** an on-screen pause button, plus P / Esc; the game also pauses when you switch tabs or YouTube pauses it
- **Adapts to slow devices:** if a device can't keep about 40 fps, the game turns down its effects automatically

## Controls
| Action | Touch | Keyboard / Mouse |
|---|---|---|
| Steer | Drag anywhere | ← → / A D / mouse |
| Start / Retry | Tap | Space / Enter / click |
| Pause | Pause button (top-left) | P / Esc |
| Sound | SOUND button | M |

## Project layout
| Path | What it is |
|---|---|
| `src/game.js` | Game source code (edit this) |
| `src/index.html` | Page source that loads the Playables SDK |
| `index.html` | **Built** game: minified and in one file, served by GitHub Pages (don't edit) |
| `dist/index.html` | Same build, for the Playables upload |
| `privacy.html`, `terms.html`, `support.html`, `pages.css` | Policy and support pages |
| `build.mjs` | Build script (minify and inline) |
| `tests/sim.test.mjs` | Automated tests |
| `TECHNICAL.md` | Technical documentation |

## Develop
```
npm install       # once
npm test          # 40 automated checks
npm run build     # rebuilds index.html and dist/index.html from src/
```
Then commit and push. GitHub Pages updates within about a minute.

To update Netlify (the build puts the public files in `site/`):
```
npx netlify-cli deploy --prod --dir site
```

See [TECHNICAL.md](TECHNICAL.md) for the architecture, the Playables integration, performance and testing.
