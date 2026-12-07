# Neon Drift: Technical Documentation

## Overview
| | |
|---|---|
| Genre | Endless arcade dodger, portrait, one input |
| Tech | Plain JavaScript and HTML5 Canvas 2D, Web Audio. No frameworks, no dependencies at runtime |
| Build size | `index.html` about 21 KB (one file; JavaScript minified from 37 KB to 21 KB) |
| Assets | None. All graphics are drawn in code and all sound is synthesized |
| Network requests | Only the YouTube Playables SDK (`https://www.youtube.com/game_api/v1`) |
| Orientation | Portrait first. In landscape, the play area is centered with side bars |
| Platforms | Phones, tablets and desktop; Chrome, Edge, Firefox and Safari |

## Architecture (`src/game.js`)
One self-contained function with these parts:
1. **SDK detection:** `YT` is set only when `ytgame.IN_PLAYABLES_ENV` is true. Every SDK call is guarded, so the same build runs on YouTube and on the web.
2. **Save system:** one small JSON object (under 1 KB) that holds the best score, XP, runs, orbs, achievements, ship, daily streak and settings. It is stored with `ytgame.game.saveData` / `loadData` inside Playables and in `localStorage` elsewhere. Old 1.0 saves are migrated.
3. **Progression:** level = `floor(sqrt(xp / 120)) + 1`; 6 ships unlock at levels 1, 2, 4, 6, 9 and 12; 12 achievements; a daily streak that grants a shield and 2x XP on the first run of each day.
4. **Simulation:** a fixed set of entity lists (hazards, orbs, power-ups, particles). The frame time is capped at 33 ms, so a slow frame cannot cause objects to pass through each other.
5. **Rendering:** a virtual play area 480 units wide whose height follows the screen's shape (640 to 1040), scaled to the screen with device pixel ratio up to 2.
6. **Input:** pointer events (touch uses relative drag, mouse uses absolute position) and the keyboard. Buttons are hit-tested in game coordinates.
7. **Audio:** short Web Audio tones and a cached noise buffer. The audio context is created on the first tap, as browsers require.

## YouTube Playables integration
| Requirement | Implementation |
|---|---|
| SDK loaded before game code | First `<script>` in `<head>` |
| `firstFrameReady()` | Called right after the first frame is drawn |
| `gameReady()` | Called once, after the cloud save has loaded (order is tested) |
| Cloud save | `saveData` after each run and on settings changes; `loadData` at startup |
| Score | `engagement.sendScore({value})` at each game over |
| Pause / resume | `system.onPause` freezes the game and suspends audio. On `onResume` during a run, the pause screen stays until the player taps |
| Audio | Respects `isAudioEnabled()` and `onAudioEnabledChange`, together with the in-game sound setting |
| No external links / ads / tracking | None in the game. Policy pages are separate website pages and are not linked from inside the game |

## Performance
- **One-file build:** the JavaScript is minified and placed inside `index.html`, so loading takes one request.
- **Pre-rendered sprites:** orbs, saws and power-ups are drawn once with their glow onto small offscreen canvases, then copied each frame. This avoids drawing blur effects every frame.
- **No blur on blocks:** the glow on blocks is drawn with layered fills instead.
- **Cached background gradients:** created when the window is resized, not every frame.
- **Particle cap:** at most 320 particles.
- **Adaptive quality:** if play averages under about 40 fps for 1.5 s, the game drops blur effects, renders at 1x resolution and shows fewer stars.
- **Error safety:** each frame runs inside a `try/catch`, so an unexpected error cannot freeze the game loop.
- **Browser caching:** GitHub Pages serves files with caching headers (ETag).

## Accessibility
- Large, high-contrast text (14 px or larger in game units). Tap targets are 44 px or larger.
- Hazards, orbs and power-ups differ in **shape** (rectangles, saws, circles, lettered hexagons), not only in color.
- Fully playable by keyboard alone (arrows/A-D, Enter/Space, P/Esc, M).
- Screen shake can be turned off and starts off when the device's "reduce motion" setting is on.
- The canvas has an ARIA label describing the controls.
- The game pauses when the tab is hidden or loses focus.

## Testing
### Automated logic tests (`npm test`)
The test runs the real `src/game.js` in Node with a simulated browser. It checks **40** things:
- every menu, button and keyboard shortcut; the pause menu; settings
- the first-session tutorial; that returning players don't see it again
- a 300-run stress test with a random bot, with zero runtime errors
- daily streak and bonus, achievements, saving and migrating old saves
- the Playables SDK: call order (firstFrameReady → loadData → gameReady), cloud save, sendScore, pause and resume, and that localStorage is not used inside YouTube

### Browser and device tests (Playwright, real browser engines)
| Device profile | Engine | Result |
|---|---|---|
| Pixel 7 (Android) | Chromium | Pass |
| iPhone 13 | WebKit (Safari) | Pass |
| iPad (7th gen) | WebKit (Safari) | Pass |
| Desktop 1366×768 | Chromium (Chrome/Edge) | Pass |
| Desktop 1366×768 | Firefox | Pass |
| Desktop 1440×900 | WebKit (Safari) | Pass |

On every profile the game loaded, showed its menu in **under 1 s** (served over HTTP, including the SDK), started, ran, ended, saved and restarted, with **zero console errors**.

Note: these are emulated device profiles running on a desktop computer, not physical phones.

## Content and privacy
- Abstract shapes only: no violence against characters, no text chat, no user-generated content, no purchases, no ads.
- No personal data is collected. See `privacy.html`.
