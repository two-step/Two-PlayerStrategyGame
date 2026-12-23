// NewsTicker — public news bar under the nav + the popup it opens.
//
// Purpose: the admin-entered news_items rows become a seamless marquee; each
// title is localized for the visitor's language, and clicking a title opens a
// popup with that language's HTML body (sanitized by src/lib/news.ts).
//
// Preconditions:
// - `items` comes from useActiveNews (public SELECT, is_active, ordered).
// - The visitor has a viewing language (useLang; EN fallback outside a provider).
//
// Postconditions:
// - Renders nothing when there are no usable items (no stubs in the MVP).
// - Items without a body render as plain text (nothing to open).
// - The popup closes on Escape, on the close button and on an overlay click.
//
// Invariants:
// - The second track copy exists only for the seamless CSS loop: it is
//   aria-hidden and its buttons are removed from the tab order.
// - Admin HTML is never rendered before sanitizeNewsHtml; no other call site
//   uses dangerouslySetInnerHTML for news.

import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { useLang } from '../lib/I18nContext'
import { C } from '../lib/palette'
import { localizeNews, sanitizeNewsHtml, type LocalizedNews, type NewsMessage } from '../lib/news'

/** Height of the fixed news bar; AppShell pads the page by this when it shows. */
export const TICKER_HEIGHT = 28

/** NewsTicker — fixed bar under the nav, marquee of admin-entered news_items. */
export function NewsTicker({ items }: { items: NewsMessage[] }) {
  const { lang, t } = useLang()
  const [openId, setOpenId] = useState<string | null>(null)
  const close = useCallback((): void => setOpenId(null), [])
  const localized = items.map(item => localizeNews(item, lang)).filter(item => item.title !== '')
  if (localized.length === 0) return null
  const open = localized.find(item => item.id === openId) ?? null
  // Speed follows content length so the loop reads at a constant pace.
  const content = localized.map(item => item.title).join('   ◆   ')
  const durationSec = Math.max(30, Math.round(content.length * 0.14))
  return (
    <>
      <div className="ps-ticker" style={tickerStyle} aria-label={t('News')}>
        <div className="ps-ticker-track" style={{ '--ps-ticker-duration': `${durationSec}s` } as React.CSSProperties}>
          <TickerRun items={localized} onOpen={setOpenId} />
          <TickerRun items={localized} onOpen={setOpenId} duplicate />
        </div>
      </div>
      {open !== null && <NewsPopup news={open} onClose={close} />}
    </>
  )
}

const tickerStyle: React.CSSProperties = {
  position: 'fixed', top: 56, left: 0, right: 0, height: TICKER_HEIGHT,
  background: C.graphite2, borderBottom: `1px solid ${C.cyan}22`, zIndex: 40,
  overflow: 'hidden', display: 'flex', alignItems: 'center',
}

/** One copy of the marquee content; the second copy is aria-hidden. */
function TickerRun({ items, onOpen, duplicate = false }: {
  items: LocalizedNews[]; onOpen: (id: string) => void; duplicate?: boolean
}) {
  return (
    <span className="ps-ticker-run" aria-hidden={duplicate || undefined}>
      {items.map(item => (
        <Fragment key={item.id}>
          <TickerEntry item={item} onOpen={onOpen} duplicate={duplicate} />
          <span className="ps-ticker-sep" aria-hidden="true">◆</span>
        </Fragment>
      ))}
    </span>
  )
}

/** A single ticker title: a button when the item has content, plain text otherwise. */
function TickerEntry({ item, onOpen, duplicate }: {
  item: LocalizedNews; onOpen: (id: string) => void; duplicate: boolean
}) {
  const { t } = useLang()
  if (item.bodyHtml.trim() === '') return <span className="ps-ticker-item">{item.title}</span>
  return (
    <button type="button" className="ps-ticker-item ps-ticker-link"
      tabIndex={duplicate ? -1 : undefined} title={t('Open the news item')}
      onClick={() => onOpen(item.id)}>{item.title}</button>
  )
}

/** NewsPopup — modal with the localized, sanitized news HTML. */
function NewsPopup({ news, onClose }: { news: LocalizedNews; onClose: () => void }) {
  const { t } = useLang()
  const closeRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    closeRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [onClose])
  const html = sanitizeNewsHtml(news.bodyHtml)
  return (
    <div className="ps-news-overlay" onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-label={news.title} className="ps-news-dialog" data-testid="news-popup">
        <div className="ps-news-head">
          <h2 className="ps-news-title">{news.title}</h2>
          <button ref={closeRef} type="button" className="ps-news-close" onClick={onClose} aria-label={t('Close')}>×</button>
        </div>
        {html === ''
          ? <p className="ps-news-empty">{t('No content for this news item.')}</p>
          : <div className="ps-news-body" dangerouslySetInnerHTML={{ __html: html }} />}
      </div>
    </div>
  )
}
