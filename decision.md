# Decisions (for Josef)

## 2026-12-25, spec v2
- Training is isolated 1v1 matches, drawn overlaid, so you still watch the whole population.
- One rigid body per mech; parts detach by damage, not physics joints.
- Simulation runs in Web Workers.
- FFA, Squad and Showdown are exhibitions: brains do not evolve there.
- Thrust, jump, Viper power, flight heat and catwalk height were retuned. These are untested starting values.
- Full scope kept.

## 2026-12-25, last check before launch
- Build starts immediately; no approval step.
- Lead plus 3 parallel builders (NEAT, renderer, editor/HUD), then verifier and art judge. Five spawns in total.
- Interfaces between builders are frozen first, so none waits on another.
- Art style: pending your pick (A to D).

## 2026-12-25, art and animation (v3)
- Game is flat 2D. Mech parts are pre-rendered once into sprites (you approved the in-game frame).
- Slimmer mechs; legs animate from code, so no hand-drawn walk frames.
- NEAT only picks move, jump, aim and fire. It never learns to walk joint by joint.
- Camera follows the duel; wheel zooms, drag pans, F re-follows.
- Added one builder (art) for six sub-agent spawns: slightly more usage.

## 2026-12-25, build pass 1
- Training matches that time out go to the mech with more HP left; without this, 15 s duels rarely had a winner. Showdown timeouts are still draws.
- Drills (stages 1 and 2) have no cover blocks, so early learning is about moving and shooting.
- `Claude outputs/` is git-ignored: they are drafts, already represented in art/.
