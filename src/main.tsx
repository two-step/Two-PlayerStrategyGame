import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { MiniAppPvp } from './MiniAppPvp'
import { TelegramLoginPage, TelegramReturnPage } from './TelegramBridge'
import './index.css'

const path = window.location.pathname.replace(/\/+$/, '')

const root =
  path === '/tg-login' ? (
    <TelegramLoginPage />
  ) : path === '/tg-return' ? (
    <TelegramReturnPage />
  ) : path === '/tg-pvp' ? (
    <MiniAppPvp />
  ) : (
    <App />
  )

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode>{root}</React.StrictMode>)
