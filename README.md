# COLD START

One planet. One shovel. No pressure.

Earth's core has stopped and the planet is freezing. The Bureau of Planetary Maintenance has issued
you a shovel and a 7 m wide lease. Dig to the centre of the Earth and restart it.

The whole dig is playable, in three phases. **Phase One** is the upper crust, from the surface camp
to the thing at 120 m that is not rock. **Phase Two** is the deep crust under it: through the service
hatch, into rock too hot to stand in without coolant relays, down to the valve at 230 m. **Phase
Three** is the mantle: down the manway that opens with the valve, round pockets of melt that run
wherever room is made for them, to the core at 298 m, which wants replacing and then starting.

## Play

- **Phone:** drag anywhere to dig in that direction. `Hoist` takes you to the surface camp.
- **Desktop:** arrow keys or WASD to dig, `Space` to hoist, `E` to place a blasting charge, `R` to place a coolant relay, `Esc` for the menu.

Digging without a break builds a **run**: each block quickens the next, and from the eighth it is
overtime and ore pays half again. Keep the tool pointing down as you drop into a hole and you **plunge**
straight through the floor. Clear every last piece of a **vein** and it pays twice. When a lease is done,
or done with, the next is one of three **lots**, each with its core sample and its own terms.

The dig saves itself in the browser as you go.

## Run it

```sh
npm ci
npm start        # http://127.0.0.1:5173
npm test         # simulation, world generation, saves from every release, and a bot that plays to the cold start
npm run test:e2e # the real page in Chromium, phone and desktop (BASE_URL=… to test a deployment)
GPU=hardware npm run test:e2e # the same, in a real window on this machine's GPU (adds the frame-rate test)
```

There is no build step. The page is plain ES modules; three.js and the fonts are pinned in
`package.json` and copied into `vendor/` and `assets/fonts/` by `npm run vendor`.

## How it is put together

| Where | What |
| --- | --- |
| `src/game/` | The simulation, with no DOM and no rendering: world generation, digging, hazards, machines, economy, climate, story, saves. `sim.update(dt, input)` returns the events that happened. `story.js` is what the radio says and `radio.js` is when. |
| `src/render/` | three.js view of the simulation. `strata.js` draws the whole cut of rock as one surface: a baked field of what is solid, ore and liquid, a light grid, and one shader. Around it, the digger, the surface camp that freezes as the planet cools, effects. `harbour.js` is the town the camp looks out on: its lights, its ferry, its ice and its people, drawn from `src/game/town.js`, which works out how they are getting on from the lease as it stands. `glow.js` spreads light round what burns (melt, seams, the lance, sparks) from a quarter-size picture of only those things, so lit rock, the camp and notices stay crisp and a view with nothing alight pays nothing. |
| `src/ui/`, `styles/` | Title, HUD, the requisitions sheet, reports. Reads the simulation; changes go through actions in `src/main.js`. |
| `src/input/`, `src/audio/` | One-thumb stick and keyboard; WebAudio mix and synthesised strikes. |
| `tools/playthrough.mjs` | A bot that plays the lease to the cold start through the real simulation: `node tools/playthrough.mjs [--tap \| --valve] [seed …]`. Used for tuning and by the tests. |

Every tunable number is in `src/game/config.js`.

`tests/fixtures/saves/` holds saves written by each earlier release, made by playing that release
with its own bot. The tests load every one, check the ground the player dug is untouched, and play it
on to the end. A change that breaks an old dig fails there.

## Credits

three.js (MIT), Barlow Condensed and IBM Plex Mono (SIL OFL). Licences are beside the files.
Sound, textures and scenery were generated for this project; each has a `.license.json` beside it.
