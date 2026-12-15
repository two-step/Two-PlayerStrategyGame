// Shared Testing Library configuration for the site UI suites.
//
// Precondition: none; loaded by Vitest before every test file (vitest.config.ts).
// Postcondition: all `findBy*` queries wait long enough for React.lazy page
// chunks to resolve under a loaded CI/Windows worker pool (default is 1 s).
// Invariant: this only widens a wait window; it never changes assertions or
// hides a missing element — a genuinely absent node still fails after 10 s.
//
// The lazy page split (TO_DO 53) added a dynamic-import boundary between a nav
// click and the target page's first render. Measured in this repo: 1 s is
// enough when a single file runs, but not when all 54 files share the CPU.
import { configure } from '@testing-library/react'

configure({ asyncUtilTimeout: 10_000 })
