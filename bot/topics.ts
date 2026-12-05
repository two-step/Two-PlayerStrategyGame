// ── Темы приватного чата с ботом ─────────────────────────────────────────────
// Назначение: хранить message_thread_id трёх тем одного пользователя между
// партиями. Сессия удаляется на финале, темы — нет: они создаются один раз.
// Предусловия: Bot API 9.4+ и включённый forum topic mode (см. setMySettings).
// Постусловия: при выключенных темах бот работает в обычном чате без тем.

import { t, type Lang } from './i18n.ts'

export interface BotTopics {
  game: number
  daily: number
  review: number
}

/** Три темы: одна игра, одна справка по задачи дня, одна разборы. */
export const TOPIC_KEYS = ['game', 'daily', 'review'] as const
export type TopicKey = (typeof TOPIC_KEYS)[number]

/** Цвета из разрешённого Bot API набора; оранжевого в палитре нет. */
export const TOPIC_ICONS: Record<TopicKey, number> = {
  game: 7322096, // stow-blue
  daily: 9367192, // green-stow
  review: 13338331 // steel accent
}

export function topicNames(lang: Lang): Record<TopicKey, string> {
  return {
    game: t(lang, 'topicGame'),
    daily: t(lang, 'topicDaily'),
    review: t(lang, 'topicReview'),
  }
}

export interface BotTopicStore {
  load(chatId: number): Promise<BotTopics | null>
  save(chatId: number, topics: BotTopics): Promise<void>
}

/** Локальный polling и тесты: темы живут в памяти процесса. */
export class MemoryTopicStore implements BotTopicStore {
  private readonly values = new Map<number, BotTopics>()

  async load(chatId: number): Promise<BotTopics | null> {
    return this.values.get(chatId) ?? null
  }

  async save(chatId: number, topics: BotTopics): Promise<void> {
    this.values.set(chatId, { ...topics })
  }
}
