// ── Поле-виджет: состояние, запросы, HTML, текстовый фолбэк (фаза B1) ─────────
// Bot API 10.4. Код виджета фиксирован при отправке; меняется только chat_data.
// Правила игры остаются на сервере: виджет рисует состояние и шлёт запросы
// ≤64 Б; бот проверяет их через checkPlacement, а не доверяет клиенту.
// Ориентация КАНОН: строка r=0 — K (верх), r=rows-1 — A (низ), c=0..14 слева
// направо, вход A0. Никаких «удобных» переворотов.

import { COLS, cellKey, type FigureDef } from '../src/engine/rules.ts'
import type { BotSession } from './game.ts'
import { t, type Lang } from './i18n.ts'
import { renderCargoPanel, renderContainer } from './render.ts'

export interface WidgetState {
  v: 1
  rows: number
  /** Битовая карта your filled: r=0 (K) … r=rows-1 (A), c=0…14. */
  you: string
  /** Та же карта для контейнера бота — для счёта и будущего разбора. */
  opp: string
  /** FigureDef.id, которую игрок должен разместить; null в phase you_order. */
  figureId: number | null
  /** Индекс поворота 0..3; 90° по часовой, без зеркала. */
  q: number
  phase: BotSession['phase']
  /** Короткая ошибка последнего запроса; null = нет ошибки. */
  error: string | null
  /** Процент навеса бота, ждущего fair play; null = не ждём. */
  fairPlayPct: number | null
  score: [number, number]
  lang: Lang
}

export type WidgetRequest =
  | { kind: 'place'; r: number; c: number; q: number }
  | { kind: 'rotate'; q: number }
  | { kind: 'undo' }
  | { kind: 'pass' }
  | { kind: 'fair'; approve: boolean }
  | { kind: 'refresh' }

export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length
}

function bits(filled: Set<string>, rows: number): string {
  let out = ''
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < COLS; c++) out += filled.has(cellKey(r, c)) ? '1' : '0'
  }
  return out
}

function isBits(value: unknown, rows: number): value is string {
  return typeof value === 'string' && value.length === rows * COLS && /^[01]+$/.test(value)
}

/** Состояние партии → компактный JSON ≤1024 Б (Bot API 10.4). */
export function encodeWidgetState(state: WidgetState): string {
  const encoded = JSON.stringify({
    v: 1,
    r: state.rows,
    p: state.you,
    o: state.opp,
    f: state.figureId,
    q: state.q,
    ph: state.phase,
    e: (state.error ?? '').slice(0, 120),
    fp: state.fairPlayPct ?? 0,
    s: `${state.score[0]}:${state.score[1]}`,
    l: state.lang,
  })
  const size = utf8Bytes(encoded)
  if (size > 1024) throw new Error(`widget chat_data is ${size} B, limit is 1024 B`)
  return encoded
}

/** Жёсткая проверка: невалидное состояние не оживляем. */
export function decodeWidgetState(raw: string | null | undefined): WidgetState | null {
  if (!raw) return null
  let value: Record<string, unknown>
  try {
    value = JSON.parse(raw) as Record<string, unknown>
  } catch {
    return null
  }
  if (value?.v !== 1) return null
  const rows = value.r
  if (rows !== 10 && rows !== 11) return null
  if (!isBits(value.p, rows) || !isBits(value.o, rows)) return null
  const q = value.q
  if (typeof q !== 'number' || !Number.isInteger(q) || q < 0 || q > 3) return null
  const phase = value.ph
  if (phase !== 'you_order' && phase !== 'you_place' && phase !== 'you_fairplay' && phase !== 'over') {
    return null
  }
  const figureId = value.f === null || typeof value.f === 'number' ? value.f as number | null : null
  if (figureId != null && (!Number.isInteger(figureId) || figureId < 1 || figureId > 27)) return null
  const score = typeof value.s === 'string' ? value.s.split(':').map(Number) : []
  if (score.length !== 2 || !score.every((n) => Number.isInteger(n) && n >= 0)) return null
  const lang = value.l === 'ru' || value.l === 'be' || value.l === 'en' ? value.l : 'en'
  const fp = typeof value.fp === 'number' && value.fp > 0 ? Math.min(100, Math.round(value.fp)) : null
  return {
    v: 1,
    rows,
    you: value.p,
    opp: value.o,
    figureId,
    q,
    phase,
    error: typeof value.e === 'string' && value.e ? value.e.slice(0, 120) : null,
    fairPlayPct: fp,
    score: [score[0], score[1]],
    lang,
  }
}

/** Чистое отображение игровой сессии в состояние виджета. */
export function stateFromSession(session: BotSession, error: string | null = null): WidgetState {
  return {
    v: 1,
    rows: session.rows,
    you: bits(session.you.filled, session.rows),
    opp: bits(session.opp.filled, session.rows),
    figureId: session.pendingForYou?.id ?? null,
    q: 0,
    phase: session.phase,
    error,
    fairPlayPct: session.pendingBotFairPlay
      ? Math.round(session.pendingBotFairPlay.ratio * 100)
      : null,
    score: [session.you.score, session.opp.score],
    lang: session.lang,
  }
}

/** Запрос виджета → строка 1…64 Б. */
export function encodeWidgetRequest(req: WidgetRequest): string {
  switch (req.kind) {
    case 'place':
      return `p:${req.r}:${req.c}:${req.q}`
    case 'rotate':
      return `r:${req.q}`
    case 'undo':
      return 'u'
    case 'pass':
      return 'x'
    case 'fair':
      return req.approve ? 'y' : 'n'
    case 'refresh':
      return 'f'
  }
}

/** Разбор запроса без доверия к клиенту: невалидный → null. */
export function decodeWidgetRequest(raw: string): WidgetRequest | null {
  if (utf8Bytes(raw) > 64) return null
  if (raw === 'u') return { kind: 'undo' }
  if (raw === 'x') return { kind: 'pass' }
  if (raw === 'y') return { kind: 'fair', approve: true }
  if (raw === 'n') return { kind: 'fair', approve: false }
  if (raw === 'f') return { kind: 'refresh' }
  const place = raw.match(/^p:(\d{1,2}):(\d{1,2}):([0-3])$/)
  if (place) {
    const r = Number(place[1])
    const c = Number(place[2])
    if (r >= 0 && r <= 10 && c >= 0 && c < COLS) {
      return { kind: 'place', r, c, q: Number(place[3]) }
    }
    return null
  }
  const rotate = raw.match(/^r:([0-3])$/)
  if (rotate) return { kind: 'rotate', q: Number(rotate[1]) }
  return null
}

const WIDGET_TEXT: Record<Lang, Record<string, string>> = {
  ru: {
    place: t('ru', 'widgetPlace'),
    order: t('ru', 'widgetOrder'),
    fair: t('ru', 'widgetFairPlay'),
    rotate: t('ru', 'widgetRotate'),
    pass: t('ru', 'widgetPass'),
    undo: t('ru', 'widgetUndo'),
    score: t('ru', 'widgetScore'),
    hint: t('ru', 'widgetHint'),
    yes: t('ru', 'widgetYes'),
    no: t('ru', 'widgetNo'),
    passHint: t('ru', 'widgetPassHint'),
  },
  be: {
    place: t('be', 'widgetPlace'),
    order: t('be', 'widgetOrder'),
    fair: t('be', 'widgetFairPlay'),
    rotate: t('be', 'widgetRotate'),
    pass: t('be', 'widgetPass'),
    undo: t('be', 'widgetUndo'),
    score: t('be', 'widgetScore'),
    hint: t('be', 'widgetHint'),
    yes: t('be', 'widgetYes'),
    no: t('be', 'widgetNo'),
    passHint: t('be', 'widgetPassHint'),
  },
  en: {
    place: t('en', 'widgetPlace'),
    order: t('en', 'widgetOrder'),
    fair: t('en', 'widgetFairPlay'),
    rotate: t('en', 'widgetRotate'),
    pass: t('en', 'widgetPass'),
    undo: t('en', 'widgetUndo'),
    score: t('en', 'widgetScore'),
    hint: t('en', 'widgetHint'),
    yes: t('en', 'widgetYes'),
    no: t('en', 'widgetNo'),
    passHint: t('en', 'widgetPassHint'),
  },
}

/**
 * HTML виждета: 32 КБ исходника / 4 КБ после zlib-9. Никаких сетевых API,
 * внешних шрифтов и картинок — только inline CSS/JS и CSS-переменные чата.
 */
export function widgetHtml(figures: readonly FigureDef[]): string {
  const figureData = JSON.stringify(figures.map((f) => ({ i: f.id, c: f.cells })))
  const text = JSON.stringify(WIDGET_TEXT)
  return `<style>:root{color-scheme:light dark}body{margin:0;font-family:system-ui,sans-serif;--fg:var(--tg-theme-text-color);--mut:var(--tg-theme-hint-color);--line:var(--tg-theme-section-separator-color);--btn:var(--tg-theme-button-color);--btnt:var(--tg-theme-button-text-color);--bad:var(--tg-theme-destructive-text-color);--acc:var(--tg-theme-accent-text-color)}
#top{display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px}#hint{color:var(--mut)}#msg{font-size:12px;min-height:16px;color:var(--mut)}
#board{display:grid;grid-template-columns:repeat(15,1fr);gap:1px;width:100%}
.c{aspect-ratio:1;border:1px solid var(--line);border-radius:2px;background:transparent;touch-action:none;padding:0;color:transparent}
.c.f{background:var(--acc);opacity:.85}.c.p{background:var(--btn);opacity:.5}.c.e{background:var(--bad);opacity:.7}
#bar{display:flex;gap:6px;align-items:center;margin-top:6px}button.a{min-height:28px;padding:2px 8px;border:0;border-radius:8px;background:var(--btn);color:var(--btnt)}
#yes,#no{display:none}#shape{font:10px ui-monospace,monospace;white-space:pre;color:var(--acc)}</style>
<div id="top"><span id="score"></span><span id="hint"></span></div><div id="msg"></div><div id="board"></div>
<div id="bar"><button class="a" id="rot"></button><button class="a" id="pass"></button><button class="a" id="undo"></button><button class="a" id="yes"></button><button class="a" id="no"></button><span id="shape"></span></div>
<script>(function(){var W=window.TelegramWidget,S=null,Q=0,L='ru';var T=${text};var F=${figureData};
function read(raw){try{var s=JSON.parse(raw||'null');return s&&s.v===1?s:null}catch(e){return null}}
function rot(c){var m=0,o=[],i,mr=99,mc=99;for(i=0;i<c.length;i++)m=Math.max(m,c[i][0]);for(i=0;i<c.length;i++)o.push([c[i][1],m-c[i][0]]);for(i=0;i<o.length;i++){mr=Math.min(mr,o[i][0]);mc=Math.min(mc,o[i][1])}for(i=0;i<o.length;i++)o[i]=[o[i][0]-mr,o[i][1]-mc];return o}
function shape(f,q){var c=f.c,i;for(i=0;i<q;i++)c=rot(c);var h=0,w=0,map={};for(i=0;i<c.length;i++){h=Math.max(h,c[i][0]);w=Math.max(w,c[i][1]);map[c[i][0]+','+c[i][1]]=1}var out='';for(var r=0;r<=h;r++){for(var j=0;j<=w;j++)out+=map[r+','+j]?'#':'.';out+='\n'}return out}
function ask(data,ok){W.request(data).then(function(a){if(ok)ok(a)},function(e){S.e=e&&e.code||'FAILED';render()})}
function render(){if(!S)return;var M=T[L]||T.ru,b='',i,j,k,cls;for(i=0;i<S.r;i++)for(j=0;j<15;j++){k=i*15+j;cls='c';if(S.p.charAt(k)==='1')cls+=' f';b+='<button class="'+cls+'" data-r="'+i+'" data-c="'+j+'"></button>'}document.getElementById('board').innerHTML=b;
var sc=S.s.split(':');document.getElementById('score').textContent=M.score.replace('{you}',sc[0]).replace('{opp}',sc[1]);document.getElementById('hint').textContent=M.hint;
var msg=S.e?S.e:(S.fp?M.fair.replace('{pct}',S.fp):(S.f?M.place.replace('{id}',S.f):(S.ph==='you_order'?M.order:'')));document.getElementById('msg').textContent=msg;
document.getElementById('rot').textContent=M.rotate;document.getElementById('pass').textContent=M.pass;document.getElementById('undo').textContent=M.undo;
var yes=document.getElementById('yes'),no=document.getElementById('no'),fp=S.ph==='you_fairplay',ids=['rot','pass','undo'],h;yes.textContent=M.yes;no.textContent=M.no;
yes.style.display=fp?'':'none';no.style.display=fp?'':'none';for(h=0;h<ids.length;h++)document.getElementById(ids[h]).style.display=fp?'none':'';
var f=F[S.f];document.getElementById('shape').textContent=f?shape(f,Q):''}
S=read(W.chatData);if(S){Q=S.q||0;L=S.l||'ru'}W.onEvent('chatDataChanged',function(){S=read(W.chatData);if(S){Q=S.q||0;L=S.l||'ru';render()}});
document.getElementById('board').addEventListener('click',function(e){var t=e.target,r,c;if(!t||t.getAttribute('data-r')===null)return;r=+t.getAttribute('data-r');c=+t.getAttribute('data-c');if(!S||!S.f||S.ph!=='you_place')return;ask('p:'+r+':'+c+':'+Q)});
document.getElementById('rot').addEventListener('click',function(){Q=(Q+1)%4;render();ask('r:'+Q)});
document.getElementById('pass').addEventListener('click',function(){ask('x')});
document.getElementById('undo').addEventListener('click',function(){ask('u')});
document.getElementById('yes').addEventListener('click',function(){ask('y')});
document.getElementById('no').addEventListener('click',function(){ask('n')});
render();W.ready()})();</script>`
}

/** Лимиты Bot API 10.4: 32 КБ HTML, 4 КБ после zlib-9, 1024 Б chat_data. */
export function widgetLimits(html: string, state: string): { htmlBytes: number; stateBytes: number } {
  const htmlBytes = utf8Bytes(html)
  const stateBytes = utf8Bytes(state)
  if (htmlBytes > 32_768) throw new Error(`widget HTML is ${htmlBytes} B, limit is 32768 B`)
  if (stateBytes > 1024) throw new Error(`widget chat_data is ${stateBytes} B, limit is 1024 B`)
  return { htmlBytes, stateBytes }
}

function phaseKey(session: BotSession): string {
  if (session.phase === 'you_order') return 'phaseYouOrder'
  if (session.phase === 'you_fairplay') return 'phaseYouFairPlay'
  if (session.phase === 'you_place') {
    // Между ходом бота и выдачей следующей фигуры номер ещё неизвестен.
    return session.pendingForYou ? 'phaseYouPlace' : 'yourTurn'
  }
  return 'gameEnd'
}

/**
 * Клиенты без виджетов видят обычный текст: полный контейнер, груз, счёт.
 * Нотация из /notation продолжает работать — это тот же канал хода.
 */
export function widgetCaption(session: BotSession): string {
  const lang = session.lang
  const usedIds = new Set<number>()
  for (let id = 1; id <= 27; id++) {
    if (!session.you.available.has(id)) usedIds.add(id)
  }
  const cargo = t(lang, 'cargoPanel', {
    left: session.you.available.size,
    list: renderCargoPanel(27, usedIds, [...session.you.available.values()].sort((a, b) => a.id - b.id)),
  })
  const board = renderContainer(session.you.filled, session.rows)
  if (session.phase === 'over') {
    const result = t(lang, session.winner === 'you' ? 'resultYouWin' : session.winner === 'opp' ? 'resultYouLose' : 'resultDraw')
    return t(lang, 'gameEnd', {
      result,
      ys: session.you.score,
      os: session.opp.score,
      yRem: session.you.available.size,
      oRem: session.opp.available.size,
    }) + `\n\n${board}\n\n${cargo}`
  }
  const phase = t(lang, phaseKey(session), { fig: session.pendingForYou?.label ?? '' })
  const status = t(lang, 'statusLine', { ys: session.you.score, os: session.opp.score, phase })
  const hint = session.pendingForYou ? `\n\n${t(lang, 'moveCardNotation')}` : ''
  return `${status}\n\n${board}\n\n${cargo}${hint}`
}
