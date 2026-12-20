# COLD START

One planet. One shovel. No pressure.

Earth's core has stopped and the planet is freezing. The Bureau of Planetary Maintenance has issued
you a shovel and a 7 m wide lease. Dig to the centre of the Earth and restart it.

This is the first playable milestone, **Phase One**: the upper crust, from the surface camp to the
thing at 120 m that is not rock.

## Play

- **Phone:** drag anywhere to dig in that direction. `Hoist` takes you to the surface camp.
- **Desktop:** arrow keys or WASD to dig, `Space` to hoist, `E` to place a blasting charge, `Esc` for the menu.

The dig saves itself in the browser as you go.

## Run it

```sh
npm ci
npm start        # http://127.0.0.1:5173
npm test         # simulation, world generation, saves, and a bot that plays Phase One to the end
npm run test:e2e # the real page in Chromium, phone and desktop (BASE_URL=… to test a deployment)
```

There is no build step. The page is plain ES modules; three.js and the fonts are pinned in
`package.json` and copied into `vendor/` and `assets/fonts/` by `npm run vendor`.

## How it is put together

| Where | What |
| --- | --- |
| `src/game/` | The simulation, with no DOM and no rendering: world generation, digging, hazards, machines, economy, climate, story, saves. `sim.update(dt, input)` returns the events that happened. |
| `src/render/` | three.js view of the simulation: instanced rock, the digger, the surface camp that freezes as the planet cools, effects. |
| `src/ui/`, `styles/` | Title, HUD, the requisitions sheet, reports. Reads the simulation; changes go through actions in `src/main.js`. |
| `src/input/`, `src/audio/` | One-thumb stick and keyboard; WebAudio mix and synthesised strikes. |
| `tools/playthrough.mjs` | A bot that finishes Phase One through the real simulation: `node tools/playthrough.mjs [seed …]`. Used for tuning and by the tests. |

Every tunable number is in `src/game/config.js`.

## Credits

three.js (MIT), Barlow Condensed and IBM Plex Mono (SIL OFL). Licences are beside the files.
Sound, textures and scenery were generated for this project; each has a `.license.json` beside it.
