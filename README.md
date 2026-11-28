# UPHEAVAL

[![Make Minecraft entry](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/c/make-minecraft-01)
[![UPHEAVAL rank](https://make.fun/badge/make-minecraft-01/roseszy/voxel-twist/rank.svg)](https://make.fun/c/make-minecraft-01)
[![UPHEAVAL reward](https://make.fun/badge/make-minecraft-01/roseszy/voxel-twist/reward.svg)](https://make.fun/c/make-minecraft-01)

A first-person voxel game for the browser, entered in make.fun's
[Make Minecraft (with a twist!)](https://make.fun/c/make-minecraft-01) bounty. Dig, build, and try
not to fall into the dark — keeping in mind that "down" is only a temporary arrangement.

![The title screen, with the lower island and the overturned island above it](screenshots/1-cover.jpg)

## The world has two floors

The world is one small cube of air holding two islands. The lower one you can walk on: a broken
plateau with a shrine, a shaft down into a cavern, and twelve amber crystals buried in it. The upper
one is turned on its head, a ceiling of stone hanging over everything with a flat, lit underside.

Between them is nothing but sky and void. Step off either island and you fall; the void is not a
place you come back from.

## The twist: the tide

Every forty seconds the tide turns, and gravity turns with it. Down becomes up. You do not get
teleported — you fall, and the ceiling you were standing under a moment ago becomes the floor you
land on. The HUD starts blinking six seconds before each change so you have time to pick a side.

You can also force the flip early by spending a **surge**, a limited resource that starts with one
charge and refills as you gather shards (up to three). That turns the tide from something that
happens to you into a tool: a way to cross a shaft of sky, escape a dead end, or drop a load of loose
rubble onto (or away from) something.

The twist changes what building means. A bridge is no longer a bridge — it is a bridge *for one
direction of gravity*. Plan for the wrong side and it will not be there when you need it.

## Three blocks and a goal

| Block | What it is |
| --- | --- |
| **Slate** | The solid, load-bearing stone. Stack it when you want it to stay put, whichever way the tide is pulling. |
| **Cinder** | Loose rubble. It falls in whichever direction gravity currently points, so a cinder staircase is temporary by design. Handy for dropping things, dangerous to stand on. |
| **Bloom** | A mint-green crystal lamp. Place one and the walls of a tunnel light up around you. |
| **Sunshard** | The goal. Twelve of them, hidden in the ground island, down in the cavern and up on the inverted island. Each sends a thin pillar of light into the sky, so you can spot the next one from across the gap. |

![The shrine terrace: a slate walkway, a fresh pit, cinder and bloom lamps](screenshots/2-shrine.jpg)

## A run

You start with **three hearts** and a small kit of slate and cinder. Collect all twelve sunshards to
win. Every fall into the void costs a heart, and the third one ends the run.

The score is built from what you achieved and how you did it: shards recovered, hearts still beating,
and a time bonus that shrinks the longer the run takes. Your best score is kept between sessions, and
so is your mute setting.

![On the underside of the hanging island, with the lower island far below](screenshots/3-turned.jpg)

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | walk |
| mouse | look |
| `Space` | jump |
| `Shift` | run |
| left mouse | mine the block you are aiming at |
| right mouse | place the selected block |
| `1` `2` `3` | select slate, cinder, bloom |
| `G` | call the tide early — spends a surge |
| `M` | mute |
| `P` or `Esc` | pause |

## Running it

Nothing to install and nothing fetched at run time. The page is plain static files served from
`game/`, with the Three.js build vendored alongside them.

```sh
node serve.ts
# then open http://localhost:8080
```

Add `?seed=N` to replay a particular world. The four images above were taken by staging the game's
own scenes with `?shot=start|play|flip|end&seed=N`; each scene raises `window.__shotReady` once it has
painted, so every screenshot is a real render of the real game.

![Losing: the run's score, out in the void between the two islands](screenshots/4-void.jpg)

## Inside the source

The code is split by job, so each file has one thing to be good at:

| File | Responsibility |
| --- | --- |
| `game/index.html` | the page shell: canvas, HUD, title screen, menus, all of the CSS |
| `game/src/config.js` | data and tuning — blocks, field size, run rules, body physics, palette |
| `game/src/random.js` | seeded random numbers, value noise, coordinate hashing |
| `game/src/textures.js` | draws the block texture atlas by hand, pixel by pixel, at load |
| `game/src/world.js` | the voxel grid: generation, digging, cinder physics, raycasting |
| `game/src/player.js` | the body — gravity-aware movement and collision |
| `game/src/input.js` | pointer lock, held keys, one-shot key and mouse events |
| `game/src/game.js` | the run itself: tide, surges, mining, building, hearts, score |
| `game/src/render.js` | Three.js scene, instanced voxels, shard beams, particles, the held block |
| `game/src/audio.js` | every sound in the game, synthesised with WebAudio |
| `game/src/ui.js` | HUD and screen state |
| `game/src/shots.js` | staging for the screenshot scenes |
| `game/src/main.js` | boot, and the fixed-step loop |
| `game/vendor/three.module.min.js` | vendored Three.js |

The hand-in is `main.ts`: it copies `game/` and `screenshots/` into `/output` and writes the dossier
using `vendor/makefun-game.ts`.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT. Three.js is vendored under `game/vendor/` and is MIT too. Everything else — every texture,
sound, block name and line of code — was made for this game.
