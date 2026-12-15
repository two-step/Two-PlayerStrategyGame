import { defineConfig } from 'vitest/config'

// TO_DO item 45: unit/integration test harness for the PuzzleStow engine.
// Scope: the engine modules (src/engine/**) — the server-authoritative rule logic.
// App.tsx is recognized tech debt (46e: gradual migration); UI coverage is not gated here.
// Orientation canon (44a): row A at the BOTTOM (r = ROWS-1), row K on top, entrance A0,
// columns 0–14 left-to-right. Every fixture and assertion below follows it.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    // TO_DO 53: lazy page chunks need a wider async window than RTL's 1 s default
    // when several UI suites share a worker pool. See tests/unit/setup.ts.
    setupFiles: ['./tests/unit/setup.ts'],
    // Engine decisions may cold-start with memo warmup (~1–2 s first call).
    // The hard handover test makes 12 full planning calls on an empty board;
    // measured ~32 s total on Windows, just over the old 30 s per-test limit.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    coverage: {
      provider: 'v8',
      include: ['src/engine/**/*.ts'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
      reporter: ['text', 'html'],
    },
  },
})
