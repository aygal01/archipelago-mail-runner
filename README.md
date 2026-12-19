# archipelago-mail-runner

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/aygal01/archipelago-mail-runner/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/aygal01/archipelago-mail-runner/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Archipelago Mail Runner is a complete flight game: pilot a mail plane across twelve named islands in chase, cockpit or orbit view, with a lit instrument panel (airspeed, artificial horizon, altimeter, heading dial with destination bug, vertical speed, fuel, throttle, hull), speed and altitude tapes, a compass ribbon and a chart minimap. Fly 30 named missions — deliveries, ring courses, cargo drops, photo runs, rescues and timed expresses — in dawn calm, trade winds, golden hour, squalls, a full storm, moonlit night and fog banks, with wind drift, turbulence, stalls, cargo weight, fuel burn, flaps, gear, brakes, ground effect and S/A/B/C landing grades. Earn stamps to unlock six aircraft from the Petrel biplane to the Comet night express, chase 16 achievements and the local leaderboard, and listen to a fully synthesised WebAudio soundscape (engine, slipstream, rain, ring chimes, stall horn, delivery stamp). Progress saves in localStorage; the game is static files with no build step and no network.

Controls: W/S throttle, arrow keys or mouse drag for pitch and bank, Q/E rudder, F flaps, G gear, B brakes, Space drops cargo, C camera, P pause, M mute, H help.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Hand-in check (writes `out/game`, `out/screenshots` and `out/dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=28h0926y&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
