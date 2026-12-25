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
- Training matches that time out go to the mech with more HP left; otherwise a 15 s duel could easily end with no winner. Showdown timeouts are still draws.
- Drills (stages 1 and 2) have no cover blocks, so early learning is about moving and shooting.
- `Claude outputs/` is git-ignored: they are drafts, already represented in art/.
- Deploying a mech, changing doctrine or changing mode restarts the current generation at once, so you see the result immediately instead of up to 15 s later.
- In Showdown, FFA and Squad, mechs pass through each other (shots still hit). 32 solid mechs do not fit side by side in the spawn areas.
- Squad and FFA are capped at 16 per side, even with population 50.
- $/KILL = total money fielded so far divided by kills so far.
- A wreck (legs gone) cannot use its thrusters.
- Railgun shear multiplier is 1.1, not the spec's 1.8. At 1.8 a single hit always tore off the enemy weapon, so most duels were decided by the first rail shot.
- Mechs aim a little below the enemy's torso centre. Aiming at the centre hit the enemy's own gun every time.
- Brains mutate in much smaller steps than first built. Before that, training made duelling worse; now the default soldier reaches self-play in about 8 generations.
- In Showdown, FFA and Squad, overlapping mechs are nudged apart, so two teammates no longer look like one mech with two guns.
- VIPER-F1 ships weak: it learns the drills but loses most duels. Making it competitive means changing its missiles, which is your balance call.
