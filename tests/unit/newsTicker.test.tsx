// NewsTicker — localized marquee + popup with sanitized HTML.
// Preconditions under test: rows come from useActiveNews; the visitor language
// selects the title/body; a click opens the popup, Escape closes it.
// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { I18nProvider } from '../../src/lib/I18nContext'
import { NewsTicker } from '../../src/components/NewsTicker'
import type { Lang } from '../../src/lib/i18n'
import type { NewsMessage } from '../../src/lib/news'

const ITEM: NewsMessage = {
  id: 'n1',
  message: 'legacy',
  title_be: 'Беларуская навіна',
  title_ru: 'Русская новость',
  title_en: 'English news',
  body_html_be: '<p>Беларускі змест</p>',
  body_html_ru: '<p>Русский текст</p>',
  body_html_en: '<p>English <strong>body</strong></p><script>alert(1)</script>',
}

function renderTicker(items: NewsMessage[], lang: Lang) {
  window.localStorage.clear()
  window.localStorage.setItem('ps_lang', lang)
  window.localStorage.setItem('ps_geo_prompt', 'done')
  return render(<I18nProvider><NewsTicker items={items} /></I18nProvider>)
}

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe('NewsTicker localization', () => {
  it('shows the title for the visitor language (EN)', () => {
    renderTicker([ITEM], 'EN')
    expect(screen.getAllByRole('button', { name: 'English news' })).toHaveLength(1)
    expect(screen.queryByText('Русская новость')).toBeNull()
  })

  it('shows the title for the visitor language (RU)', () => {
    renderTicker([ITEM], 'RU')
    expect(screen.getAllByRole('button', { name: 'Русская новость' })).toHaveLength(1)
  })

  it('falls back to another language when the requested one is empty', () => {
    renderTicker([{ id: 'n2', message: 'legacy', title_ru: 'Только по-русски' }], 'EN')
    expect(screen.getAllByText('Только по-русски').length).toBeGreaterThan(0)
  })
})

describe('NewsTicker popup', () => {
  it('opens on click with the sanitized HTML body of the current language', async () => {
    const user = userEvent.setup()
    renderTicker([ITEM], 'EN')
    await user.click(screen.getAllByRole('button', { name: 'English news' })[0])
    const popup = screen.getByTestId('news-popup')
    expect(popup).toBeInTheDocument()
    expect(popup.textContent).toContain('English body')
    expect(popup.querySelector('script')).toBeNull()
    expect(popup.textContent).not.toContain('alert(1)')
  })

  it('shows the Russian body for a Russian visitor', async () => {
    const user = userEvent.setup()
    renderTicker([ITEM], 'RU')
    await user.click(screen.getAllByRole('button', { name: 'Русская новость' })[0])
    expect(screen.getByTestId('news-popup').textContent).toContain('Русский текст')
  })

  it('closes on Escape and on the close button', async () => {
    const user = userEvent.setup()
    renderTicker([ITEM], 'EN')
    await user.click(screen.getAllByRole('button', { name: 'English news' })[0])
    expect(screen.getByTestId('news-popup')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('news-popup')).toBeNull()

    await user.click(screen.getAllByRole('button', { name: 'English news' })[0])
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByTestId('news-popup')).toBeNull()
  })
})

describe('NewsTicker without content', () => {
  it('renders a title-only item as plain text (nothing to open)', () => {
    renderTicker([{ id: 'n3', message: 'Just a headline' }], 'EN')
    expect(screen.getAllByText('Just a headline').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Just a headline' })).toBeNull()
  })

  it('renders nothing when there are no items', () => {
    const { container } = renderTicker([], 'EN')
    expect(container.querySelector('.ps-ticker')).toBeNull()
  })
})
