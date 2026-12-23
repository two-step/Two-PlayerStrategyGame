// news helpers (localized titles/bodies + HTML sanitizer) — pure unit tests.
// Failure canon: a missing translation falls back along BY → RU → EN → message,
// and admin HTML is rendered only after DOMPurify strips scripts/handlers/styles.
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  deriveNewsMessage, isMissingNewsColumn, localizeNews, newsBody, newsBodyPatch, newsLangSuffix,
  newsTitle, newsTitlePatch, sanitizeNewsHtml, type NewsMessage,
} from '../../src/lib/news'

const ITEM: NewsMessage = {
  id: 'n1',
  message: 'legacy message',
  title_be: 'Загаловак',
  title_ru: 'Заголовок',
  title_en: 'Headline',
  body_html_be: '<p>Беларускі змест</p>',
  body_html_ru: '<p>Русский текст</p>',
  body_html_en: '<p>English body</p>',
}

describe('localizeNews', () => {
  it('picks the title and body of the requested language', () => {
    expect(localizeNews(ITEM, 'BY')).toEqual({ id: 'n1', title: 'Загаловак', bodyHtml: '<p>Беларускі змест</p>' })
    expect(localizeNews(ITEM, 'RU')).toEqual({ id: 'n1', title: 'Заголовок', bodyHtml: '<p>Русский текст</p>' })
    expect(localizeNews(ITEM, 'EN')).toEqual({ id: 'n1', title: 'Headline', bodyHtml: '<p>English body</p>' })
  })

  it('falls back BY → RU → EN and then to the legacy message', () => {
    const onlyRu: NewsMessage = { id: 'n2', message: 'legacy', title_ru: 'Только русский' }
    expect(localizeNews(onlyRu, 'EN').title).toBe('Только русский')
    expect(localizeNews({ id: 'n3', message: 'legacy only' }, 'EN')).toEqual({
      id: 'n3', title: 'legacy only', bodyHtml: '',
    })
  })

  it('resolves title and body independently (no cross-language mixing)', () => {
    const mixed: NewsMessage = { id: 'n4', message: 'm', title_en: 'EN title', body_html_ru: '<p>RU body</p>' }
    expect(localizeNews(mixed, 'EN')).toEqual({ id: 'n4', title: 'EN title', bodyHtml: '<p>RU body</p>' })
  })

  it('ignores blank translations', () => {
    const blank: NewsMessage = { id: 'n5', message: 'm', title_en: '   ', body_html_en: '   ', title_ru: 'RU' }
    expect(localizeNews(blank, 'EN')).toEqual({ id: 'n5', title: 'RU', bodyHtml: '' })
  })
})

describe('language column helpers', () => {
  it('maps viewing languages to column suffixes', () => {
    expect(newsLangSuffix('BY')).toBe('be')
    expect(newsLangSuffix('RU')).toBe('ru')
    expect(newsLangSuffix('EN')).toBe('en')
  })

  it('reads one language and patches type-safely', () => {
    expect(newsTitle(ITEM, 'be')).toBe('Загаловак')
    expect(newsBody(ITEM, 'ru')).toBe('<p>Русский текст</p>')
    expect(newsTitlePatch('ru', 'x')).toEqual({ title_ru: 'x' })
    expect(newsBodyPatch('en', '<p>y</p>')).toEqual({ body_html_en: '<p>y</p>' })
  })
})

describe('sanitizeNewsHtml', () => {
  it('keeps formatting tags and links', () => {
    const clean = sanitizeNewsHtml('<p>Hello <strong>world</strong> <a href="https://x.y">link</a></p>')
    expect(clean).toBe('<p>Hello <strong>world</strong> <a href="https://x.y">link</a></p>')
  })

  it('removes scripts, event handlers, javascript: URLs and inline styles', () => {
    const clean = sanitizeNewsHtml(
      '<p onclick="steal()">Hi</p><script>alert(1)</script><a href="javascript:alert(1)">x</a><span style="position:fixed">s</span>',
    )
    expect(clean).not.toContain('script')
    expect(clean).not.toContain('onclick')
    expect(clean).not.toContain('javascript:')
    expect(clean).not.toContain('style=')
    expect(clean).toContain('<p>Hi</p>')
  })

  it('drops forms, frames and embeds', () => {
    const clean = sanitizeNewsHtml('<iframe src="https://x"></iframe><form><input></form><p>ok</p>')
    expect(clean).toBe('<p>ok</p>')
  })

  it('empty input yields an empty string', () => {
    expect(sanitizeNewsHtml('')).toBe('')
    expect(sanitizeNewsHtml('   ')).toBe('')
  })
})

describe('deriveNewsMessage / isMissingNewsColumn', () => {
  it('keeps the legacy message column in sync (BY → RU → EN → message)', () => {
    expect(deriveNewsMessage({ message: 'legacy', title_be: '', title_ru: 'RU', title_en: 'EN' })).toBe('RU')
    expect(deriveNewsMessage({ message: 'legacy', title_be: '', title_ru: '', title_en: 'EN' })).toBe('EN')
    expect(deriveNewsMessage({ message: 'legacy', title_be: '', title_ru: '', title_en: '' })).toBe('legacy')
    expect(deriveNewsMessage({ message: '', title_be: '', title_ru: '', title_en: '' })).toBe('')
  })

  it('recognises the "column does not exist" PostgREST error', () => {
    expect(isMissingNewsColumn(null)).toBe(false)
    expect(isMissingNewsColumn({ code: '42703', message: 'boom' })).toBe(true)
    expect(isMissingNewsColumn({ message: 'column news_items.title_ru does not exist' })).toBe(true)
    expect(isMissingNewsColumn({ code: '42501', message: 'permission denied' })).toBe(false)
  })
})
