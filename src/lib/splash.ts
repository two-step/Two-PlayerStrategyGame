import { createContext, useContext } from 'react'

// ── Splash / busy context (Sergey, 2026-12-03) ────────────────────────────────
// The mobile app keeps its splash up while an event is being processed. The web
// site does the same: boot shows it until the session is known, and any async
// handler wrapped in runWithSplash() keeps it visible until it settles. The
// overlay is purely visual (pointer-events: none), so it never traps a click.
interface SplashCtx { busy: number; runWithSplash: <T>(task: () => Promise<T>) => Promise<T> }

/** Shared SplashContext used by the extracted pages. */
export const SplashContext = createContext<SplashCtx>({ busy: 0, runWithSplash: async task => await task() })

/** Shared useSplash used by the extracted pages. */
export function useSplash(): SplashCtx { return useContext(SplashContext) }
