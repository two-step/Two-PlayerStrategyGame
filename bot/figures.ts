// ── Геометрия фигур для локального Node-бота ────────────────────────────────
// Единственный источник — tests/fixtures/otgruzka_figures.json. Нормализация
// вынесена в figureGeometry.ts, чтобы тот же код работал в Deno Edge Function.

import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { figuresFromFixture, type Fixture } from './figureGeometry.ts'
import type { FigureDef } from '../src/engine/rules.ts'

export type { Fixture, FixtureFigure } from './figureGeometry.ts'
export { normalizeFigure } from './figureGeometry.ts'

/** Путь к канонической копии геометрии; ищем как regress-скрипты. */
export function figuresPath(): string {
  const candidates = [
    resolve('tests/fixtures/otgruzka_figures.json'),
    resolve('bot/tests/fixtures/otgruzka_figures.json'),
  ]
  const found = candidates.find((p) => existsSync(p))
  if (!found) throw new Error(`otgruzka_figures.json not found: tried ${candidates.join(', ')}`)
  return found
}

/** Загрузка всех 27 фигур из JSON-фикстуры. */
export function loadFigures(path?: string): FigureDef[] {
  const raw = JSON.parse(readFileSync(path ?? figuresPath(), 'utf8')) as Fixture
  return figuresFromFixture(raw)
}
