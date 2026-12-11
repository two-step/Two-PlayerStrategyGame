// ── Языковая предпочтения чата ─────────────────────────────────────────────
// Назначение: хранить явный выбор /lang отдельно от партии. Сессия удаляется
// на финале, а язык должен жить дальше; Telegram language_code — только
// начальное значение, а не источник истины после нажатия кнопки.
// Инварианты: load/save не бросают — сбой хранилища не должен ронять апдейт.

import { isLang, type Lang } from './i18n.ts'

export interface BotLangStore {
  load(chatId: number): Promise<Lang | null>
  save(chatId: number, lang: Lang): Promise<void>
}

/** Локальный polling и тесты: предпочтение живёт в памяти процесса. */
export class MemoryLangStore implements BotLangStore {
  private readonly values = new Map<number, Lang>()

  async load(chatId: number): Promise<Lang | null> {
    return this.values.get(chatId) ?? null
  }

  async save(chatId: number, lang: Lang): Promise<void> {
    this.values.set(chatId, lang)
  }
}

/** Защита от битых/старых строк БД: неизвестное значение = нет предпочтения. */
export function langFromStored(value: unknown): Lang | null {
  return isLang(value) ? value : null
}
