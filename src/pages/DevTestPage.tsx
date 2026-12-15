import { GameWorkbench } from './GameWorkbench'

// TO_DO 31: the DevTest page keeps the full control set (qualification, difficulty,
// timers, engine internals) in the dev environment — the same single GameWorkbench.
/** Render the local developer workbench with its full controls. */
export function DevTestPage() {
  return <GameWorkbench variant="dev" timersEnabled={true} initialTierId={1} initialDifficulty="medium" />
}
