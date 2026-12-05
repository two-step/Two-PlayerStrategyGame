// Persistent bot sessions: JSONB round-trip, memory adapter, fixture parity.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FIGURE_FIXTURE } from '../../bot/figures.fixture.ts'
import { loadFigures } from '../../bot/figures.ts'
import { acceptPlayerOrder, createSession } from '../../bot/game.ts'
import { deserializeSession, MemorySessionStore, serializeSession } from '../../bot/sessionStore.ts'

describe('bot session store', () => {
  const figures = loadFigures()

  it('round-trips a live session through JSONB-compatible data', () => {
    const session = createSession(101, 'ru', figures, 'hard', true)
    const fig = figures.find((f) => f.id === 2)!
    session.opp.available.set(fig.id, fig)
    acceptPlayerOrder(session, fig)
    session.cargoPanelMessageId = 4242
    session.awaitingSince = '2026-12-05T12:34:56.789Z'
    session.pendingBotFairPlay = { cells: [[8, 2], [9, 1], [10, 0]], ratio: 2 / 3 }

    const json = JSON.parse(JSON.stringify(serializeSession(session)))
    const restored = deserializeSession(json)

    expect(restored).toEqual(session)
  })

  it('drops a corrupt or outdated document instead of crashing', () => {
    expect(deserializeSession(null)).toBeNull()
    expect(deserializeSession({ version: 99 })).toBeNull()
    expect(deserializeSession({ ...serializeSession(createSession(1, 'en', figures, 'easy', true)), you: null })).toBeNull()
  })

  it('MemorySessionStore follows the same load/save/remove contract', async () => {
    const store = new MemorySessionStore()
    const session = createSession(7, 'be', figures, 'medium', false)
    expect(await store.load(7)).toBeNull()

    await store.save(session)
    expect(await store.load(7)).toEqual(session)

    await store.remove(7)
    expect(await store.load(7)).toBeNull()
  })
})

describe('generated Deno figures fixture', () => {
  it('stays byte-equivalent to the canonical JSON fixture', () => {
    const source = JSON.parse(readFileSync(resolve('tests/fixtures/otgruzka_figures.json'), 'utf8'))
    expect(JSON.stringify(FIGURE_FIXTURE)).toBe(JSON.stringify(source))
  })
})
