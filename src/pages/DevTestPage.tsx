import { type PuzzleStowProfile } from '../lib/supabaseClient'
import { GameWorkbench } from './GameWorkbench'

// TO_DO 31: the DevTest page keeps the full control set (qualification, difficulty,
// timers, engine internals) in the dev environment — the same single GameWorkbench.
/**
 * Render the local developer workbench with its full controls.
 * Preconditions: `profile` is the signed-in public.users row, or null while signed out/loading.
 * Postconditions: score panels show the player's avatar/nickname and the built-in bot's identity.
 * Invariants: this page is compiled only in DEV builds.
 */
export function DevTestPage({ profile = null }: { profile?: PuzzleStowProfile | null }) {
  return <GameWorkbench variant="dev" timersEnabled={true} initialTierId={1} initialDifficulty="medium" profile={profile} />
}
