# Changelog

All notable changes to spawnTest are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added — Phase 1, Sprint 1 (2026-12-15)

- Spawn preflight and recoverable baseline record (`discovery/preflight.md`) plus the `WORKBENCH.md` starting record (date, verified editor and target, draft status, starting world revision, first question to test).
- Strict TypeScript scaffold: `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts`, `eslint.config.js` (determinism restrictions and import-direction boundary rules), and `.prettierrc`.
- Deterministic headless core (`src/core`: determinism, state, rules, log, config, index) whose rules never read ambient time or randomness.
- Replay harness (`src/core/replay.ts`) reproducing normalized logical outcomes from a seed and ordered input trace, with `divergedAtTick` reporting for changed inputs.
- Ordered system pipeline (`src/systems/index.ts`) and presentation contract (`src/presentation/cues.ts`, `src/presentation/scene-port.ts`).
- Probe-verified Spawn adapter (`src/spawn`: entry module, input translator, session state, scene port) with synthetic-event tests.
- Delivery boundary script (`scripts/deliver.mjs`, `scripts/deliver.d.mts`): allowlisted copy of `dist/**` and `assets/**` into the world checkout, dry-run by default, refusing out-of-allowlist paths before writing.
- Hosted round-trip verification: one real W input reached the Spawn development world through the TypeScript-built adapter, producing a visible HUD count change (0 → 1) that matches the headless replay outcome.

### Changed

- Engine convention probe findings recorded in `WORKBENCH.md` (engine version, module shape, input authority, tick timing, session isolation, rendering, and resolved configuration values).

### Notes

- Milestone 1 (Verified connection and strict TypeScript seed) and Milestone 2 (Verified Spawn adapter round-trip) are COMPLETE.
- 155 tests pass; typecheck, lint, and build exit 0.
- Technical debt TD-001..TD-016 recorded in `registry://technical-debt.md` (TD-009 resolved).

### Added — Phase 1, Sprint 2 (2026-12-15)

- Candidate interaction brief and blind comparison protocol (`registry://docs/phase-1-candidate-brief.md`): two materially different tiny candidate interactions over the shared core, the shared starting condition, the shared objective and input guide, and the blind protocol.
- Discovery cycle record and systems dependency map (`discovery/cycles.jsonl`, `discovery/systems.md`): an append-only opening `CycleRecord` line and the module dependency map with open questions.
- Candidate A and Candidate B pure system module sets (`src/systems/candidate-a/`, `src/systems/candidate-b/`) with recorded replay fixtures (`discovery/replays/candidate-a-001.json`, `discovery/replays/candidate-b-001.json`) and unit/replay tests.
- Blind-comparison tooling and artifacts (`scripts/seal-labels.mjs`, `scripts/reveal-key.mjs`, `scripts/build-blind-packets.mjs`): the sealed key, blind packets, locked ruling and revealed key in `discovery/reviews/`.
- Headless candidate showcase via `npm run demo` (`scripts/showcase.mjs`), replaying both candidates' recorded traces from the same starting condition and printing each trace, normalized outcome and predicted visible outcome.
- Seed selection: the active pipeline wired to candidate-a (`src/systems/index.ts`) with the losing candidate removed from the active pipeline, and the seed replay fixture (`discovery/replays/seed-001.json`).
- Cycle resolution in `discovery/cycles.jsonl` and the `WORKBENCH.md` seed-decision note.

### Notes — Phase 1, Sprint 2 (2026-12-15)

- Milestone 3 (Two candidate interactions and the independent comparison) is COMPLETE.
- 257 tests pass; typecheck, lint, and build exit 0.
- Technical debt: TD-017, TD-019, and TD-020 resolved; TD-018 remains an OPEN recorded limitation (the blind-comparison reviewer was not independent); TD-021 recorded.
