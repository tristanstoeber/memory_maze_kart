# Memory Maze Kart

Fork of [memory_maze_browser](https://github.com/tristanstoeber/memory_maze_browser): the same
exported Memory Maze levels, now driven with an arcade kart (throttle, steer, drift-boost, nitro),
1–2 players split screen, four karts with different handling, and weather that freezes and thaws
the floor continuously.

```sh
./serve.sh        # http://localhost:8766/
node tools/physics_check.mjs   # kart behaviour on dry vs ice, drift boost, collisions
```

Deep link for testing: `?players=2&k1=pip&k2=yeti&size=9x9&maze=3&weather=cycle&period=60&start=1`
(`short=1`, `practice=1`, `auto=1` = autopilot, `wt=20` = start the weather clock at 20 s).

## Karts (`web/src/config.js`)

| kart | idea | grip dry → ice |
|---|---|---|
| Pip | light, quick acceleration, slick tyres | 1.05 → 0.10 |
| Brick | heavy, highest top speed, wins collisions | 1.10 → 0.22 |
| Yeti | studded tyres, slower, chatters on dry | 0.72 → 0.68 |
| Comet | loose and agile, biggest drift boosts | 0.82 → 0.13 |

## Weather (`web/src/weatherField.js`)

A global cold value g(t) follows the mode (cycle / unpredictable / dry / patchy / icy). Every floor
texel has its own freezing point from drifting value noise, so ice grows from cold spots and melts
back. The frost overlay you see is the same field the tyres sample, so what you see is what you get.
Effective grip = lerp(gripDry, gripIce, local ice), and tyre forces (drive + cornering) are capped by
a friction circle, so on ice the kart keeps going where it was going.

## Layout

```
web/src/kart.js         physics (pure JS, testable in node)
web/src/weatherField.js ice field (pure JS)
web/src/game.js         task rules per player, fixed-step loop, kart-kart collisions
web/src/kartModel.js    kart meshes from primitives
web/src/weatherView.js  frost layer, snow, fog tint
web/src/chaseCam.js     chase/far/cockpit camera with wall clipping
web/src/effects.js      particles (smoke, ice spray, drift sparks, nitro)
web/src/audio.js        synthesised engine, tyre noise, blips
```
