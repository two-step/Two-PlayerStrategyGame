import { useState } from 'react'
import { useLang } from '../lib/I18nContext'
import { C } from '../lib/palette'

// ── Lore Page ─────────────────────────────────────────────────────────────────
/** Render the Lodar story and expandable prologue. */
export function LorePage() {
  const [bOpen, setBOpen] = useState(false)
  const { t } = useLang()
  return (
    <div style={{ background: '#161820', minHeight: '100vh', paddingTop: '3.5rem' }}>
      <div style={{ backgroundImage: `radial-gradient(circle at center,rgba(31,167,163,0.04) 1px,transparent 1.2px)`, backgroundSize: '20px 20px', minHeight: '100vh' }}>
        <div className="max-w-3xl mx-auto px-4 md:px-6 py-18">
          <p style={{ color: `${C.cyan}80`, fontFamily: "'JetBrains Mono',monospace", fontSize: 10, letterSpacing: '0.2em' }} className="mb-8 pt-6">{t('— THE LEGEND OF THE LODARS —')}</p>
          <h1 style={{ color: C.deck, lineHeight: 1.2, fontSize: 34, fontWeight: 700 }} className="mb-10">{t('The Legend')}<br /><span style={{ color: C.cyan }}>{t('of the Lodars')}</span></h1>
          <div style={{ borderLeft: `2px solid ${C.cyan}40`, paddingLeft: 22, marginBottom: 36 }}>
            <p style={{ color: `${C.deck}cc`, fontSize: 16, lineHeight: 1.9, marginBottom: 20 }}>{t('Long before the first shipping container was forged, the Lodars moved cargo across the great plateaus by a discipline that demanded both geometry and foresight. Each Lodar carried a table of 27 figures — memorized, not written — and a container drawn in chalk on stone.')}</p>
            <p style={{ color: `${C.deck}cc`, fontSize: 16, lineHeight: 1.9, marginBottom: 20 }}>{t("The opponent's right was the opponent's gift: to choose which shape entered your space. The wisdom of the Lodars was not in avoiding bad pieces — it was in finding the placement that left every path open, every row one step closer to closure.")}</p>
            <p style={{ color: `${C.deck}cc`, fontSize: 16, lineHeight: 1.9 }}>{t('There were seven ranks among them. An UnderLodar learned the names. A ProfiLod saw the container before the piece was called.')}</p>
          </div>
          <div style={{ borderLeft: `2px solid ${C.steelDim}`, paddingLeft: 22, marginBottom: 36 }}>
            <p style={{ color: C.steelDim, fontSize: 14, lineHeight: 1.8, fontStyle: 'italic' }}>{t('“Qualification is your real level of thinking. Not access to a hint.”')}</p>
            <p style={{ color: C.steelDim, fontSize: 12, marginTop: 8, fontFamily: "'JetBrains Mono',monospace" }}>{t('— attributed to the first MasterLod')}</p>
          </div>
          <div style={{ border: `1px solid ${C.steelDim}30`, background: `${C.graphite2}80`, padding: 22, marginBottom: 28 }}>
            <div className="flex items-center justify-between mb-3">
              <p style={{ color: C.steelDim, fontSize: 11, fontFamily: "'JetBrains Mono',monospace", letterSpacing: '0.12em' }}>{t('ПРАЛОГ')}</p>
              <button onClick={() => setBOpen(!bOpen)} style={{ color: C.cyan, fontSize: 11, fontFamily: "'JetBrains Mono',monospace" }}>
                {bOpen ? t('− згарнуць') : t('+ разгарнуць')}
              </button>
            </div>
            {bOpen && (
              <>
                <p style={{ color: `${C.deck}bb`, fontSize: 15, lineHeight: 1.9, marginBottom: 14 }}>{t('Пасланне ад старажытных Лодараў:')}</p>
                <p style={{ color: `${C.deck}bb`, fontSize: 15, lineHeight: 1.9, fontStyle: 'italic' }}>{t('«Мы спадзяемся, што вам хопіць тысячагоддзя, можа быць, два, каб атрымаць першапачатковыя веды, якія ў канчатковым выніку прывядуць вас да ўсіх сакрэтаў складання рэчаў. Гэтыя 27 прадметаў прадстаўлены вам у выглядзе гульні, у якой удзельнічаюць два гульцы: адзін угадвае і кажа, што трэба пакласці, іншы, ламае галаву над тым, як гэта пакласці, і наадварот. Такі падвойны мазгавы штурм дасць вам вынік хутчэй, чым складанне за ўсё ў адну галаву. Не забывайце пра час, які праходзіць паміж ітэрацыямі складання рэчаў. Дзесьці паскорце працэс, дзесьці прытармазіце ці стабілізуйце.»')}</p>
              </>
            )}
          </div>
          <div style={{ borderTop: `1px solid ${C.cyan}18`, paddingTop: 28 }}>
            <p style={{ color: C.steelDim, fontSize: 13 }}>{t("The full Legend of the Lodars is an ongoing narrative developed alongside the game's community. Follow the Telegram channel for new chapters.")}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
