// AdminNewsSection — NEWS LINE editor: localized titles + HTML bodies per item.
// Stateful news_items mock: load, edit a translation and save, delete, add with
// validation (at least one title) and the legacy `message` column kept in sync.
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { I18nProvider } from '../../src/lib/I18nContext'
import { AdminNewsSection } from '../../src/pages/AdminNewsSection'
import { translate } from '../../src/lib/i18n'

type Row = Record<string, unknown>

const NEWS_ROW: Row = {
  id: 'n1',
  message: 'Запуск сезона',
  title_be: 'Запуск сезона',
  title_ru: 'Старт сезона',
  title_en: 'Season launch',
  body_html_be: '<p>Беларускі змест</p>',
  body_html_ru: '<p>Русский текст</p>',
  body_html_en: '<p>English body</p>',
  is_active: true,
  sort_order: 0,
}

const state = {
  rows: [NEWS_ROW] as Row[],
  lastUpdate: null as { id: string; patch: Row } | null,
  lastInsert: null as Row | null,
  lastDelete: null as string | null,
}

function newsBuilder(): Record<string, unknown> {
  const b: Record<string, unknown> = {}
  b.select = () => b
  b.order = () => Promise.resolve({ data: state.rows, error: null })
  b.update = (patch: Row) => ({
    eq: (_column: string, id: string) => {
      state.lastUpdate = { id, patch }
      state.rows = state.rows.map(row => (row.id === id ? { ...row, ...patch } : row))
      return Promise.resolve({ error: null })
    },
  })
  b.delete = () => ({
    eq: (_column: string, id: string) => {
      state.lastDelete = id
      state.rows = state.rows.filter(row => row.id !== id)
      return Promise.resolve({ error: null })
    },
  })
  b.insert = (row: Row) => {
    state.lastInsert = row
    const created = { id: `new-${state.rows.length + 1}`, is_active: true, ...row }
    state.rows = [...state.rows, created]
    return { select: () => ({ single: () => Promise.resolve({ data: created, error: null }) }) }
  }
  return b
}

vi.mock('../../src/lib/supabaseClient', () => ({
  supabase: { from: () => newsBuilder() },
}))

const T = (key: string) => translate('BY', key)

async function renderSection() {
  window.localStorage.clear()
  window.localStorage.setItem('ps_lang', 'BY')
  window.localStorage.setItem('ps_geo_prompt', 'done')
  render(<I18nProvider><AdminNewsSection /></I18nProvider>)
  await screen.findByDisplayValue('Запуск сезона')
}

beforeEach(() => {
  state.rows = [{ ...NEWS_ROW }]
  state.lastUpdate = null
  state.lastInsert = null
  state.lastDelete = null
})

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe('AdminNewsSection — localized editing', () => {
  it('loads the item and shows the BY title and HTML body by default', async () => {
    await renderSection()
    expect(screen.getByDisplayValue('Запуск сезона')).toBeInTheDocument()
    expect(screen.getByDisplayValue('<p>Беларускі змест</p>')).toBeInTheDocument()
  })

  it('switching the language tab shows that language’s title and body', async () => {
    const user = userEvent.setup()
    await renderSection()
    await user.click(screen.getAllByRole('button', { name: /^RU/ })[0])
    expect(screen.getByDisplayValue('Старт сезона')).toBeInTheDocument()
    expect(screen.getByDisplayValue('<p>Русский текст</p>')).toBeInTheDocument()
  })

  it('saves an edited translation and keeps message in sync', async () => {
    const user = userEvent.setup()
    await renderSection()
    await user.click(screen.getAllByRole('button', { name: /^RU/ })[0])
    const title = screen.getByDisplayValue('Старт сезона')
    await user.clear(title)
    await user.type(title, 'Старт сезона 2')
    await user.click(screen.getByRole('button', { name: T('Save') }))
    await waitFor(() => expect(state.lastUpdate?.patch.title_ru).toBe('Старт сезона 2'))
    expect(state.lastUpdate?.patch.message).toBe('Запуск сезона')
    expect(state.lastUpdate?.patch.body_html_ru).toBe('<p>Русский текст</p>')
    expect(state.lastUpdate?.patch.updated_at).toBeTypeOf('string')
  })

  it('clearing a body stores null instead of an empty string', async () => {
    const user = userEvent.setup()
    await renderSection()
    await user.click(screen.getAllByRole('button', { name: /^EN/ })[0])
    await user.clear(screen.getByDisplayValue('<p>English body</p>'))
    await user.click(screen.getByRole('button', { name: T('Save') }))
    await waitFor(() => expect(state.lastUpdate?.patch.body_html_en).toBeNull())
  })

  it('Delete removes the item from the list and posts the delete', async () => {
    const user = userEvent.setup()
    await renderSection()
    await user.click(screen.getByRole('button', { name: T('Delete') }))
    await waitFor(() => expect(state.lastDelete).toBe('n1'))
    expect(screen.queryByDisplayValue('Запуск сезона')).toBeNull()
  })
})

describe('AdminNewsSection — adding an item', () => {
  it('rejects an item without any title', async () => {
    const user = userEvent.setup()
    await renderSection()
    await user.click(screen.getByRole('button', { name: T('Add') }))
    expect(await screen.findByText(T('At least one title is required'))).toBeInTheDocument()
    expect(state.lastInsert).toBeNull()
  })

  it('inserts the per-language title and HTML body, deriving message', async () => {
    const user = userEvent.setup()
    await renderSection()
    const titleInputs = screen.getAllByLabelText(T('News title'))
    const bodyInputs = screen.getAllByLabelText(T('News content (HTML)'))
    await user.type(titleInputs[titleInputs.length - 1], 'Fresh news')
    await user.type(bodyInputs[bodyInputs.length - 1], '<p>Body</p>')
    await user.click(screen.getByRole('button', { name: T('Add') }))
    await waitFor(() => expect(state.lastInsert?.title_be).toBe('Fresh news'))
    expect(state.lastInsert?.message).toBe('Fresh news')
    expect(state.lastInsert?.body_html_be).toBe('<p>Body</p>')
    expect(state.lastInsert?.sort_order).toBe(1)
    expect(await screen.findByDisplayValue('Fresh news')).toBeInTheDocument()
  })

  it('adds a translation to a specific language tab', async () => {
    const user = userEvent.setup()
    await renderSection()
    const enTabs = screen.getAllByRole('button', { name: /^EN/ })
    await user.click(enTabs[enTabs.length - 1])
    const titleInputs = screen.getAllByLabelText(T('News title'))
    await user.type(titleInputs[titleInputs.length - 1], 'English only')
    await user.click(screen.getByRole('button', { name: T('Add') }))
    await waitFor(() => expect(state.lastInsert?.title_en).toBe('English only'))
    expect(state.lastInsert?.title_be).toBeNull()
    expect(state.lastInsert?.message).toBe('English only')
  })
})
