// Telegram dialog (web): the widget can only run on the bot's own domain, so the
// dialog's contract is what matters here — it injects Telegram's script with the
// signed-callback hook, and routes the callback to sign-in or linking.
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

const completeTelegramAuth = vi.fn()

vi.mock('../../src/lib/telegramAuth', () => ({
  TELEGRAM_BOT: 'puzzlestow_bot',
  TELEGRAM_BOT_URL: 'https://t.me/puzzlestow_bot',
  TELEGRAM_WIDGET_HOST: 'www.puzzlestow.com',
  completeTelegramAuth: (...args: unknown[]) => completeTelegramAuth(...args),
}))

const { TelegramAuth } = await import('../../src/components/TelegramAuth')

const USER = { id: '42', first_name: 'Sergey', auth_date: '1800000000', hash: 'a'.repeat(64) }

beforeEach(() => {
  completeTelegramAuth.mockReset()
})

afterEach(() => {
  cleanup()
  delete window.onTelegramAuth
})

describe('TelegramAuth dialog', () => {
  it('injects the widget with the bot name and a named callback', () => {
    render(<TelegramAuth mode="signin" onClose={() => undefined} />)
    const script = document.querySelector('script[data-telegram-login]')
    expect(script).not.toBeNull()
    expect(script?.getAttribute('data-telegram-login')).toBe('puzzlestow_bot')
    expect(script?.getAttribute('data-onauth')).toBe('onTelegramAuth(user)')
    expect(typeof window.onTelegramAuth).toBe('function')
  })

  it('links through the callback and closes on success', async () => {
    completeTelegramAuth.mockResolvedValue({ ok: true, linked: true })
    const onClose = vi.fn()
    const onLinked = vi.fn()
    render(<TelegramAuth mode="link" onClose={onClose} onLinked={onLinked} />)

    window.onTelegramAuth?.(USER)

    await waitFor(() => expect(onLinked).toHaveBeenCalledTimes(1))
    expect(completeTelegramAuth).toHaveBeenCalledWith(USER, 'link')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows the failure reason and keeps the dialog open', async () => {
    completeTelegramAuth.mockResolvedValue({ ok: false, error: 'Telegram login expired' })
    const onClose = vi.fn()
    render(<TelegramAuth mode="signin" onClose={onClose} />)

    window.onTelegramAuth?.(USER)

    expect(await screen.findByText('Telegram login expired')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })
})
