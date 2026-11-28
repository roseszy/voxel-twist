# UPHEAVAL — a sky that turns over

[![make.fun](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/c/make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/roseszy/voxel-twist/rank.svg)](https://make.fun/c/make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/roseszy/voxel-twist/reward.svg)](https://make.fun/c/make-minecraft-01)

A first-person voxel sandbox for the browser, entered in make.fun's
[Make Minecraft (with a twist!)](https://make.fun/bounty/make-minecraft-01) bounty. Two islands,
one above the other, and a sky that keeps deciding which way is down.

![The title screen, with the near island and the overturned island above it](screenshots/1-cover.jpg)

## What it is

One small cube of dusk holds everything. The near island is a broken plateau with a shrine in the
middle, boulders around the rim, a cavern under the stone and a shaft down to it. The far island
hangs overhead turned on its head: its flat underside is a perfectly good floor, if you happen to
be falling toward it. Between the two there is nothing but air, plus two small islets for the
reckless.

Twelve amber **sunshards** are scattered through all of it — on the terrace, buried a course or two
under the turf, in the cavern, on the islets, in pods hanging from the ceiling, set into the
ceiling itself. Each throws a thin column of light, so from almost anywhere on either island you
can see the next one calling you.

![The shrine terrace: a slate walkway, a fresh pit, cinder and bloom lamps](screenshots/2-shrine.jpg)

## The twist: the tide

Every forty seconds the tide turns and gravity turns over with it. Down becomes up, the ceiling
becomes the floor, and everything loose starts falling the other way. You are not teleported; you
fall, and you land where the new floor is. The HUD warns you six seconds before it happens, which
is just enough time to decide which island you want to be standing on.

You can also call the flip yourself with a **surge** — a charge you start with one of and earn more
of by bringing shards home (one per four). That turns the tide from weather into a tool: a way to
cross a gap of sky, to leave a dead end, to send a load of rubble somewhere else.

Building changes with it. A bridge is no longer simply a bridge; it is a bridge *for one direction
of gravity*. A floor of cinder is a floor only until the tide takes it, and a staircase placed
upside down is a staircase you will only ever use upside down. The best route through the sky is
usually built twice.

![Caught between the islands just after the tide turns, cinder falling upward](screenshots/3-turned.jpg)

## A run

You start with **three hearts** and a small kit: sixteen slate, eight cinder, no bloom. Carry all
twelve shards home to win. Step off either island into the void and it costs a heart; lose all
three and the run ends, with your shard count and score on the last screen.

Score counts the shards gathered, the hearts still beating, and how quickly you finished — the
clock stops paying after fifteen minutes. Your best run is kept between visits, and so is the mute
setting.

![Lost to the void between the islands, with the run's score](screenshots/4-void.jpg)

## The four blocks

| Block | What it is for |
| --- | --- |
| **Slate** | Load-bearing rock. It stays where you put it, whichever way the tide is pulling. |
| **Cinder** | Loose rubble. It falls with gravity in either direction, so a cinder stair is temporary by design — and a cinder ceiling is a trap. |
| **Bloom** | A mint crystal lamp. Walls light up around it; the dusk is dark enough to want one. |
| **Sunshard** | The goal. Amber, glowing, and the only block that cannot go back into the world. |

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | walk |
| mouse | look |
| `Space` | jump |
| `Shift` | run |
| left mouse | mine the block under the crosshair |
| right mouse | place the selected block |
| `1` `2` `3` | slate, cinder, bloom |
| `G` | turn the tide early — spends a surge |
| `M` | mute |
| `P` or `Esc` | pause |

## Running it

There is nothing to install and nothing fetched at run time: the page is plain static files in
`game/`, with the Three.js build vendored beside them.

```sh
node serve.ts
# open http://localhost:8080
```

Add `?seed=N` to replay a particular sky. The images above were staged with the game's own
`?shot=start|play|flip|end&seed=N` scenes; each raises `window.__shotReady` after it has really
painted, so no screenshot is edited or drawn by anything but the game. `shots.json` records the
four queries.

## Inside the source

| File | Responsibility |
| --- | --- |
| `game/index.html` | the page shell: canvas, HUD, menus, title screen, all of the CSS |
| `game/src/config.js` | data and tuning — blocks, grid size, run rules, body, palette |
| `game/src/random.js` | seeded generator, coordinate hash, value noise |
| `game/src/textures.js` | paints the block atlas pixel by pixel at load |
| `game/src/world.js` | the voxel grid: generation, digging, cinder physics, spawning, raycasting |
| `game/src/player.js` | the body: gravity-aware movement and collision |
| `game/src/input.js` | pointer lock, held keys, one-shot presses |
| `game/src/game.js` | the run: tide, surges, mining, building, hearts, score |
| `game/src/render.js` | Three.js scene, instanced voxels, shard beacons, dust, the held pick |
| `game/src/audio.js` | every sound, synthesised live with WebAudio |
| `game/src/ui.js` | HUD and screen state |
| `game/src/shots.js` | staging for the four screenshot scenes |
| `game/src/main.js` | boot, and the fixed-step loop |
| `game/vendor/three.module.min.js` | vendored Three.js |

The hand-in is `main.ts`: it copies `game/` and `screenshots/` into `/output` and writes the dossier
with `vendor/makefun-game.ts`.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT. Three.js is vendored under `game/vendor/` and is MIT as well. Everything else — every texture,
sound, block name and line of code — was made for this game.
