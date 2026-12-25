# Log (for agents)
Phase: 3 done, PR open. Spec v3 is the contract. Branch: pass-1.
Done: sim, workers, host, trainer, atlas, renderer, HUD, hangar, pretrained genomes, tests, art fix round.

Calibration (run seed 20261225, pop 32, seeded with the shipped genomes, up to 40 generations)
- SOLDIER vs HEAVY: stage 2 at gen 4, stage 3 at gen 6, stage 4 at gen 8.
- HEAVY vs SOLDIER: stage 2 at gen 4, stage 3 at gen 6, stage 4 at gen 11.
- VIPER vs SOLDIER: stage 3 at gen 7, then stuck (best 6/10, never twice in a row). VIPER vs HEAVY: stuck (best 3/10).
Shipped champions, held-out duels won of 24 vs scripts: soldier 13, heavy 17, viper 2. Drill 10/10 each.

Open
- VIPER is too weak: slow unguided missiles, and even the script never kills with it in 15 s.
- Mean fitness on the fixed drill+duel suite does not rise over 30 generations (soldier 74 to 72, heavy 90 to 80); drill mean does.
- WebGPU path never ran (no headless adapter); WebGL did.
- Ghosts blur together when 32 learners overlap.

Notes
- NEAT start weights and mutation steps are deliberately small (src/neat/genome.ts). Bigger steps wreck the already good base aim.
- LEG_RIGS in src/shared/atlas.ts is the single source of leg geometry.
- Vite 8 allows one dev server per project. A second one needs --bypass-lock and its own cacheDir.
- For browser checks pass --use-angle=gl --enable-gpu --ignore-gpu-blocklist, or SwiftShader makes the sim look slow.
- Hit tests use our own oriented-box rays (world.ts), not Rapier queries.
- src/ui/hud.ts focusPair and tests/ are now Lead-owned.
