// Mobile bridge: the widget must hand the signed payload to an ordinary HTTPS
// return page. Android Chrome does not open `mobile://` from a JS navigation.
// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { TelegramLoginPage } from '../../src/TelegramBridge'
import { androidIntent } from '../../src/lib/telegramReturn'

afterEach(() => cleanup())

describe('Telegram mobile bridge', () => {
  it('navigates the widget to the HTTPS return page, not a programmatic app scheme', () => {
    window.history.replaceState(
      {},
      '',
      '/tg-login?bot=puzzlestow_bot&app=mobile&return_to=' +
        encodeURIComponent('exp://192.168.100.171:8081/--/auth/telegram'),
    )
    render(<TelegramLoginPage />)

    const script = document.querySelector('script[data-telegram-login]')
    expect(script?.getAttribute('data-telegram-login')).toBe('puzzlestow_bot')
    expect(script?.getAttribute('data-auth-url')).toContain('/tg-return?app=mobile')
    expect(script?.getAttribute('data-auth-url')).toContain(
      encodeURIComponent('exp://192.168.100.171:8081/--/auth/telegram'),
    )
    expect(script?.hasAttribute('data-onauth')).toBe(false)
  })

  it('uses an Android intent link for Expo Go callbacks', () => {
    expect(androidIntent('exp://192.168.100.171:8081/--/auth/telegram?id=42&hash=abc'))
      .toBe('intent://192.168.100.171:8081/--/auth/telegram?id=42&hash=abc#Intent;scheme=exp;package=host.exp.exponent;end')
    expect(androidIntent('mobile://auth/telegram?id=42')).toBe('mobile://auth/telegram?id=42')
  })
})
