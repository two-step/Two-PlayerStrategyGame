import { describe, expect, it } from 'vitest'
import { formatLoadList } from '../../src/lib/loadList'

describe('formatLoadList — Telegram-bot style abbreviated loads', () => {
  it('prints ids in placement order, comma-separated, without leading zeros', () => {
    expect(formatLoadList([6, 1, 27])).toBe('6, 1, 27')
  })

  it('keeps an empty container empty', () => {
    expect(formatLoadList([])).toBe('')
  })

  it('accepts string ids from imported sessions unchanged', () => {
    expect(formatLoadList(['4', 12])).toBe('4, 12')
  })
})
