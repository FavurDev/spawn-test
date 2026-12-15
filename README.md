# Project Unwritten

An original TypeScript game for Spawn. Start with one interaction that feels good enough to repeat. Watch what players try next, then change a rule and see whether it opens up a choice they didn’t have before.

The genre, setting and final title will emerge through play. The [game design brief](unwritten_spawn_typescript.md) sets out how to choose experiments, compare playable builds and decide which ideas belong in the game.

## Connect to the development world

Use the [Spawn access guide](spawn_auth.md) to check the saved login and select the world. From the root of this repository, run the [connection check](prepare_unwritten.py).

```powershell
python -I -B .\prepare_unwritten.py
```

Add `--prepare` to create or verify the separate Spawn checkout. The check leaves the hosted world unchanged.

## First playable build

1. Try two small interactions. Have a fresh player test both and choose the one worth exploring.
2. Build the game logic in TypeScript under `src/`. Keep the rules independently testable and the Spawn integration in `src/spawn/`.
3. Once the project is scaffolded, run `npm ci`, `npm run typecheck`, `npm run build` and `npm test`. Inspect the generated runtime files before transferring them.
4. Play the accepted build on `@dev`. Record the first visible consequence of a player’s action and the next question to test in the local `WORKBENCH.md`.

## Where changes go

| Repository | What belongs there | When to push |
|---|---|---|
| [Game source on GitHub](https://github.com/FavurDev/spawn-test) | Reviewed TypeScript, tests, original assets and public documentation | After first light, at least every two accepted experiments, at milestones and before pausing |
| Spawn world checkout | Tested runtime files, assets and required world configuration | After each accepted playable change |

GitHub is public. Keep login material, world settings, private test captures and player information out of its history. A push to the Spawn world’s `main` branch updates the development copy. Public release is a separate decision.

## Build and verify

The project is strict TypeScript built with `tsc` and tested with Vitest; Node 24 and npm are required.

- `npm ci` — install the locked dependencies
- `npm run typecheck` — strict type check, no emit
- `npm run lint` — type-aware lint, determinism and import-direction rules
- `npm run build` — emit ESM runtime files to `dist/`
- `npm test` — headless Vitest run
- `npm run format` — Prettier over the project files
- `npm run check` — typecheck, lint, build and test in one headless pass

The source-to-world mapping (which `src/` path emits to which `dist/` file and which world-checkout destination) is the Build Pipeline table in `docs/phase-1-architecture.md`; only `dist/**` and `assets/**` cross into the world checkout.
