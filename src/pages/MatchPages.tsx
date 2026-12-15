import { useGameFlags } from '../lib/siteContent'
import { useLang } from '../lib/I18nContext'
import { useState } from 'react'
import { GameWorkbench } from './GameWorkbench'
import { C } from '../lib/palette'

// TO_DO 31 (2026-11-20): the mock Play/Practice data (PLAY_CELLS, OPP_CELLS,
// SAMPLE_HISTORY, LOADED_IDS) is retired — the play page renders the real game.

// ── Play Page (TO_DO 31: rated — «Рейтинговую игру возвращаем») ─────────────────
// The play page is the RATED queue: same workbench layout, everything disabled, no
// engine — rated matches are played against real people and scheduled by the server
// (none yet: «У вас нет запланированных игр»). Logged-out visitors get the sign-in gate.
// The local-engine match lives on the Practice page; timers come from app_config
// 'game.timers_enabled' (Admin → CONFIG VARIABLES).
/** Render the frozen rated queue without enabling local play. */
export function PlayPage({ showQueueNotice = true }: { showQueueNotice?: boolean }) {
  const flags = useGameFlags()
  const { t } = useLang()
  // Sergey, 2026-12-03: the empty rated queue is the first thing a player sees —
  // not a small grey line buried in the workbench. The message sits over the real
  // (frozen) page; «Accepted» reveals that page as read-only.
  const [noticeAccepted, setNoticeAccepted] = useState(false)
  return (
    <div style={{ position: 'relative' }}>
      <div style={{ pointerEvents: noticeAccepted ? 'none' : 'auto', userSelect: noticeAccepted ? 'none' : 'auto', filter: noticeAccepted ? 'saturate(0.9)' : undefined }}>
        <GameWorkbench variant="rated" timersEnabled={flags.timersEnabled} initialTierId={flags.tierId} initialDifficulty={flags.difficulty} />
      </div>
      {showQueueNotice && !noticeAccepted ? (
        <div style={{ position: 'fixed', inset: 0, zIndex: 90, background: `${C.graphite}80`, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, overflowY: 'auto' }}>
          <div role="status" style={{ background: C.graphite2, border: `1px solid ${C.cyan}40`, padding: '28px 32px', maxWidth: 420, textAlign: 'center', boxShadow: `0 8px 32px ${C.graphite}c0`, margin: 'auto' }}>
            <div style={{ color: C.cyan, fontFamily: "'JetBrains Mono', monospace", fontSize: 11, letterSpacing: '0.12em', marginBottom: 12 }}>{t('RATED PLAY')}</div>
            <p style={{ color: C.deck, fontSize: 18, fontWeight: 600, marginBottom: 10 }}>{t('You have no scheduled games.')}</p>
            <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.6, marginBottom: 20 }}>
              {t('Rated matches are scheduled by a real opponent and the server. This page shows the frozen workbench while there is no game to join.')}
            </p>
            <button onClick={() => setNoticeAccepted(true)} style={{ background: C.cyan, color: C.graphite, fontWeight: 700, fontSize: 13, padding: '10px 24px', border: 'none', width: '100%' }}>
              {t('Accepted')}
            </button>
          </div>
        </div>
      ) : showQueueNotice ? (
        <div style={{ position: 'fixed', top: 64, left: '50%', transform: 'translateX(-50%)', zIndex: 80, background: `${C.graphite2}e6`, border: `1px solid ${C.cyan}40`, color: C.steel, fontSize: 12, padding: '8px 16px', textAlign: 'center' }}>
          {t('You have no scheduled games.')} {t('Viewing the frozen workbench.')}
        </div>
      ) : null}
    </div>
  )
}

// Practice is the solo self-training mode (Sergey, 2026-11-20: «смысл тренировки — это
// не игра… сам себе накидываешь»): the same workbench, no opponent, no coin — you pick
// figures for yourself and place them under the full rules. Same flag source as play.
/** Render the unrated practice workbench. */
export function PracticePage() {
  const flags = useGameFlags()
  return <GameWorkbench variant="practice" timersEnabled={flags.timersEnabled} initialTierId={flags.tierId} initialDifficulty={flags.difficulty} />
}
