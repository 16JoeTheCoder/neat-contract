# Log (for agents)
Phase: 1/2. Spec v3 is the contract. Branch: pass-1.
Done: Phase 0; sim (src/sim/**: world, senses, scripts, env, worker, arena, host); main.ts on the real sim; atlas baked (A).
Running: N (pretrain on the real env, calibration), R (renderer), U (HUD, editor).
Next: commit, V and J in parallel, fix loop, PR.
Open: none.

Notes
- Stage tests are EvalJobs of kind 'test' appended by ask(). Covers exist only outside TARGET_DRILL and DODGE_DRILL.
- LEG_RIGS in src/shared/atlas.ts is the single source of leg geometry.
- Vite 8 allows one dev server per project. A second one needs --bypass-lock and its own cacheDir.
- For browser checks pass --use-angle=gl --enable-gpu --ignore-gpu-blocklist, or SwiftShader makes the sim look slow.
- Hit tests use our own oriented-box rays (world.ts), not Rapier queries: faster and the aimed weapon box is exact.
