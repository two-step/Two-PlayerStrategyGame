import { lazy, memo, Suspense } from 'react'
import { type Session } from '@supabase/supabase-js'
import { useLang } from '../lib/I18nContext'
import { type Page } from '../lib/page'
import { type PuzzleStowProfile } from '../lib/supabaseClient'
import { HomePage } from '../pages/HomePage'
import { GatedPreview, NoviceGate } from './GameGates'
import { SplashOverlay } from './AppChrome'

// TO_DO 53 (step 5): lazy page chunks and the page/gate switch moved out of
// App.tsx verbatim. DEV-only DevTestPage still compiles away in production.
const FiguresPage = lazy(() => import('../pages/FiguresPage').then(m => ({ default: m.FiguresPage })))
const RulesPage = lazy(() => import('../pages/RulesPage').then(m => ({ default: m.RulesPage })))
const LorePage = lazy(() => import('../pages/LorePage').then(m => ({ default: m.LorePage })))
const PlayPage = lazy(() => import('../pages/MatchPages').then(m => ({ default: m.PlayPage })))
const PracticePage = lazy(() => import('../pages/MatchPages').then(m => ({ default: m.PracticePage })))
const SandboxPage = lazy(() => import('../pages/SandboxPage').then(m => ({ default: m.SandboxPage })))
const PrintPlayPage = lazy(() => import('../pages/PrintPlayPage').then(m => ({ default: m.PrintPlayPage })))
const ProfilePage = lazy(() => import('../pages/ProfilePage').then(m => ({ default: m.ProfilePage })))
const DevTestPage = import.meta.env.DEV ? lazy(() => import('../pages/DevTestPage').then(m => ({ default: m.DevTestPage }))) : null
const AdminPage = lazy(() => import('../pages/AdminPage').then(m => ({ default: m.AdminPage })))

export type PageSwitchProps = {
  page: Page
  session: Session | null
  profile: PuzzleStowProfile | null
  profileLoading: boolean
  profileError: string | null
  noviceBadge: boolean
  setPage: (p: Page) => void
  onProfileUpdated: (p: PuzzleStowProfile | null) => void
  onRetryProfile: () => void
  onLeaveProfile: (saved: boolean) => void
  onBadgeEarned: () => void
}

type GateProps = { loggedIn: boolean; noviceBadge: boolean; setPage: (p: Page) => void }
type SandboxGateProps = GateProps & { userId?: string | null; onBadgeEarned: () => void }

/** Rated play: guests get a dead preview, untrained members the Novice gate. */
function PlayGate({ loggedIn, noviceBadge, setPage }: GateProps) {
  const { t } = useLang()
  if (!loggedIn) return <GatedPreview title={t('Sign in to play rated matches')} blurb={t('Rated matches are played against real people and scheduled by the server — sign in to get on the ladder.')}
    features={[t('Real opponents: every rated match affects your Lodar qualification'), t('Matches are scheduled by the server; your record and rating are kept')]}
    setPage={setPage}><PlayPage showQueueNotice={false} /></GatedPreview>
  return noviceBadge ? <PlayPage /> : <NoviceGate setPage={setPage} mode="play" />
}

/** Practice: the built-in engine is only unlocked after the Sandbox tutorial. */
function PracticeGate({ loggedIn, noviceBadge, setPage }: GateProps) {
  const { t } = useLang()
  if (!loggedIn) return <GatedPreview title={t('Sign in to play Practice')} blurb={t('Practice runs against the built-in algorithmic engine — unrated, for training. Sign in to unlock it.')}
    features={[t('An unrated match against the algorithmic engine, at your chosen difficulty'), t('The same rules and validation as a real match, with nothing at stake'), t('A live log of every move, with PDF export when the match ends')]}
    setPage={setPage}><PracticePage /></GatedPreview>
  return noviceBadge ? <PracticePage /> : <NoviceGate setPage={setPage} />
}

/** Sandbox: free placement after the tutorial; beginners still see it fully. */
function SandboxGate({ loggedIn, noviceBadge, setPage, userId, onBadgeEarned }: SandboxGateProps) {
  const { t } = useLang()
  if (!loggedIn) return <GatedPreview title={t('Sign in to use the Sandbox')} blurb={t('Free placement, rule highlights, and a step-by-step tutorial — sign in to start experimenting.')}
    features={[t('A 10-step guided tutorial: your first placement, notation, the step-height rule, fair play and strategy explained live'), t('Free placement of all 27 figures afterward, with no limits or scoring'), t('Toggleable highlights for every placement rule (support, steps, overhang, return path)')]}
    setPage={setPage}><SandboxPage userId={null} setPage={setPage} hasBadge={false} /></GatedPreview>
  return <SandboxPage userId={userId} setPage={setPage} hasBadge={noviceBadge} onBadgeEarned={onBadgeEarned} />
}

/** Memoized so music/news changes in the shell do not re-render the page tree. */
export const PageSwitch = memo(function PageSwitch(props: PageSwitchProps) {
  const { page, session, noviceBadge, setPage } = props
  const isLoggedIn = !!session
  return (
    <Suspense fallback={<SplashOverlay show />}>
      {page === 'home' && <HomePage setPage={setPage} isLoggedIn={isLoggedIn} hasBadge={noviceBadge} />}
      {page === 'figures' && <FiguresPage />}
      {page === 'rules' && <RulesPage />}
      {page === 'lore' && <LorePage />}
      {page === 'play' && <PlayGate loggedIn={isLoggedIn} noviceBadge={noviceBadge} setPage={setPage} />}
      {page === 'practice' && <PracticeGate loggedIn={isLoggedIn} noviceBadge={noviceBadge} setPage={setPage} />}
      {page === 'sandbox' && <SandboxGate loggedIn={isLoggedIn} noviceBadge={noviceBadge} setPage={setPage} userId={session?.user?.id} onBadgeEarned={props.onBadgeEarned} />}
      {page === 'printplay' && <PrintPlayPage />}
      {page === 'profile' && <ProfilePage session={session} profile={props.profile} onProfileUpdated={props.onProfileUpdated} profileLoading={props.profileLoading} profileError={props.profileError} onRetryProfile={props.onRetryProfile} onLeave={props.onLeaveProfile} />}
      {import.meta.env.DEV && page === 'devtest' && DevTestPage && <DevTestPage profile={props.profile} />}
      {page === 'admin' && <AdminPage session={session} profile={props.profile} />}
    </Suspense>
  )
})
