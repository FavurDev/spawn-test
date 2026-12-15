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
