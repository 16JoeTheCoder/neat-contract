# Log (for agents)
Phase: 1, builders running. Spec v3 is the contract. Branch: pass-1.
Done: Phase 0 (scaffold, src/shared/** frozen, stubs at every entry point; dev, tsc and build pass).
Next: Lead sim; N trainer; A atlas; R renderer; U UI. Then gate, workers, main.ts, verify, judge.
Open: none.

Seam notes
- Stage tests are EvalJobs of kind 'test' appended by ask().
- Covers exist only outside TARGET_DRILL and DODGE_DRILL.
- LEG_RIGS in src/shared/atlas.ts is the single source of leg geometry.
