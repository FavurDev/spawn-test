import tseslint from 'typescript-eslint';
import prettierConfig from 'eslint-config-prettier';

export default tseslint.config(
  // BLOCK 1 — IGNORES
  {
    ignores: ['dist/**', 'node_modules/**', 'coverage/**', 'discovery/**', 'visual-proof/**'],
  },

  // BLOCK 2 — STRICT TYPE-CHECKED RULES
  ...tseslint.configs.strictTypeChecked,

  // BLOCK 2b — JS CONFIG FILES AND DECLARATION FILES: type-aware rules need type
  // information, which eslint.config.js (plain .js), scripts/deliver.mjs and
  // scripts/deliver.d.mts (outside the tsconfig.json include) do not have.
  // Disable type-checked rules for these files.
  {
    files: ['**/*.js', '**/*.mjs', '**/*.d.mts'],
    ...tseslint.configs.disableTypeChecked,
  },

  // BLOCK 3 — TYPE-AWARE PARSER PROJECT
  {
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // BLOCK 4 — DETERMINISM RESTRICTIONS (src/core and src/systems only)
  {
    files: ['src/core/**/*.ts', 'src/systems/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'Date',
          message:
            'Ambient time is forbidden in core/systems; take time from DeterministicContext (ADR-002).',
        },
        {
          name: 'performance',
          message:
            'Ambient time is forbidden in core/systems; take time from DeterministicContext (ADR-002).',
        },
        {
          name: 'setTimeout',
          message:
            'Scheduling is forbidden in core/systems; advance logical time with the tick counter (ADR-002).',
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message:
            'Ambient randomness is forbidden in core/systems; use the seeded Rng from DeterministicContext (ADR-002).',
        },
        {
          object: 'Date',
          property: 'now',
          message:
            'Ambient time is forbidden in core/systems; take time from DeterministicContext (ADR-002).',
        },
        {
          object: 'performance',
          property: 'now',
          message:
            'Ambient time is forbidden in core/systems; take time from DeterministicContext (ADR-002).',
        },
      ],
    },
  },

  // BLOCK 5 — IMPORT DIRECTION: src/core
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'fs', message: 'core imports no Node API (architecture: Core Rules Engine).' },
            { name: 'fs/promises', message: 'core imports no Node API.' },
            { name: 'path', message: 'core imports no Node API.' },
            { name: 'os', message: 'core imports no Node API.' },
            {
              name: 'crypto',
              message: 'core imports no Node API; randomness comes from the seeded Rng.',
            },
            { name: 'child_process', message: 'core imports no Node API.' },
            { name: 'worker_threads', message: 'core imports no Node API.' },
            {
              name: 'perf_hooks',
              message: 'core imports no Node API; time comes from the tick counter.',
            },
            { name: 'timers', message: 'core imports no Node API.' },
            { name: 'timers/promises', message: 'core imports no Node API.' },
            { name: 'module', message: 'core imports no Node API.' },
          ],
          patterns: [
            { group: ['node:*'], message: 'core imports no Node API.' },
            {
              group: ['**/systems/**'],
              message:
                'Import direction is spawn -> presentation -> systems -> core; core imports no systems.',
            },
            {
              group: ['**/presentation/**'],
              message: 'Import direction violation: core imports no presentation.',
            },
            {
              group: ['**/spawn/**'],
              message: 'Import direction violation: core imports no spawn adapter.',
            },
            { group: ['**/tests/**'], message: 'Source modules import no test module.' },
            { group: ['**/discovery/**'], message: 'Source modules import no discovery module.' },
            { group: ['**/scripts/**'], message: 'Source modules import no script module.' },
          ],
        },
      ],
    },
  },

  // BLOCK 6 — IMPORT DIRECTION: src/systems
  {
    files: ['src/systems/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/presentation/**'],
              message:
                'Import direction is spawn -> presentation -> systems -> core; systems import no presentation.',
            },
            {
              group: ['**/spawn/**'],
              message: 'Import direction violation: systems import no spawn adapter.',
            },
            { group: ['**/tests/**'], message: 'Source modules import no test module.' },
            { group: ['**/discovery/**'], message: 'Source modules import no discovery module.' },
            { group: ['**/scripts/**'], message: 'Source modules import no script module.' },
          ],
        },
      ],
    },
  },

  // BLOCK 7 — IMPORT DIRECTION: src/presentation
  {
    files: ['src/presentation/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/spawn/**'],
              message:
                'Presentation imports no engine/adapter module; it calls a ScenePort the adapter implements.',
            },
            { group: ['**/tests/**'], message: 'Source modules import no test module.' },
            { group: ['**/discovery/**'], message: 'Source modules import no discovery module.' },
            { group: ['**/scripts/**'], message: 'Source modules import no script module.' },
          ],
        },
      ],
    },
  },

  // BLOCK 8 — IMPORT DIRECTION: src/spawn
  {
    files: ['src/spawn/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/tests/**'], message: 'Source modules import no test module.' },
            { group: ['**/discovery/**'], message: 'Source modules import no discovery module.' },
            { group: ['**/scripts/**'], message: 'Source modules import no script module.' },
          ],
        },
      ],
    },
  },

  // BLOCK 9 — PRETTIER COMPATIBILITY (MUST be last)
  prettierConfig,
);
