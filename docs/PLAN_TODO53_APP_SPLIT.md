# План TO_DO #53 — разбиение `src/App.tsx` на страницы

Дата плана: 2026-12-15. Ветка: `refactor/todo-53-app-pages` (уже создана, `main` не трогать).
Ориентация контейнера (канон 44a): строка **A внизу**, K наверху, вход A0, колонки 0–14 слева направо — рефакторинг не меняет геометрию и правила.

## Итог выполнения (2026-12-15)

Шаги 1–3 (аудит, починка тестов, lint/tsc) — **закрыты**. Шаг 4 (стиль ≤30 строк) —
закрыт частично по согласованию с Сергеем: образцом служит `RulesPage`, тяжёлые
канонические функции перенесены в отложенную волну с документированным исключением.
Шаг 5 — **закрыт**: `src/App.tsx` = 97 строк; вынесены `AppChrome.tsx`, `PageSwitch.tsx`
(с отдельными гейтами) и `useAppSession.ts`; DEV-гейт в проде проверен.
Шаг 6 — **закрыт частично**: мемоизация и стабильные колбэки внедрены, PDF-чанки
остаются динамическими, но критерий initial JS ≤163 КБ gzip **не достигнут**
(205 104 Б / 200,3 КБ; см. `PUZZLESTOW_STATE.md`). Перевод Supabase/i18n в lazy-чанки
меняет семантику старта и требует отдельного согласия — не выполнялся.
По решению Сергея 2026-12-15 расширение объёма не разрешено: критерий остаётся
недостигнутым и зафиксированным в `PUZZLESTOW_STATE.md`.
Шаг 7 — **закрыт с оговоркой**: `npm test` 416/416 (4 зелёных прогона), lint 0/0,
tsc 0, coverage 82,4 % строк, `test:perf` зелёный, `test:legacy` — 1 предсуществующий
провал, побайтно совпадающий с `main` (движок не тронут). Сверка `Mobile` — без расхождений.
Шаг 8 — коммит в ветку; push/PR только по явному разрешению.

## 0. Фактическая точка старта (прочитать до работы)

Задача в TO_DO.docx сформулирована как «App.tsx около 4.7 тыс. строк. Разбить на страницы. Для нового кода — правила стиля из AGENTS.md (функции до 30 строк, без классов, Result<T, E>)». Реальность на 2026-12-15:

- На `main` `src/App.tsx` = **6471 строка**; в рабочем дереве ветки — **504 строки**. Механическое разбиение уже выполнено: 12 файлов в `src/pages/`, 6 в `src/components/`, 9 новых модулей в `src/lib/`, lazy-импорты + `Suspense`.
- Разбиение **не доведено до состояния «готово»**:
  - `npm test` — 17–18 падений в 8–9 файлах (число плавает прогон от прогона): `admin.flow`, `app.smoke`, `fairplay.flow`, `gameworkbench.flow`, `practice.review`, `profile.flow`, `sandbox.fairplay`, `sandbox.session`. Все — `TestingLibraryElementError: Unable to find an element`, то есть контент страницы не появляется после перехода.
  - `npm run lint` — **19 errors / 5 warnings**: 4 неиспользуемых импорта в `App.tsx`; 15 `react-hooks/set-state-in-effect` (AdminPage ×3, AuthPage ×1, GameWorkbench ×4, ProfilePage ×2, SandboxPage ×2); 3 `Cannot create components during render` в `AuthPage` (435/459/464 через `PasswordField` в 343); 5 `react-refresh/only-export-components` в `RuleHighlights`.
  - `npx tsc --noEmit` — чисто; `npm run build` — чисто; code-splitting уже работает (jspdf/html2canvas/canvg вынесены в отдельные чanks).
- `docs/PUZZLESTOW_STATE.md` (шапка, 2026-12-14) прямо фиксирует: «16 падений полного `npm test` относятся к незавершённому рефакторингу `src/App.tsx` … намеренно не тронуты».
- Важное уточнение для шага 2: тест `nav reaches Figures, Rules, Lore and Print&Play` **проходит в одиночном прогоне** и падает в полном. Значит причина не только в lazy-загрузке, но и в утечке состояния между тестами/порядке файлов. Лечить надо оба фактора.
- `Result<T, E>` в репозитории пока нет: движок использует `{ ok: false, reason }`. Новый тип вводится как **дополнительный** слой для нового кода, без изменения публичного контракта `src/engine/rules.ts`.

Вывод: план — не «разбить с нуля», а **завершить, починить и принять уже начатый рефакторинг**. Ни один шаг не меняет правила 44a–h, канон 30a–g, палитру или нотацию; поэтому проверка `Mobile` пока только сверочная (шаг 8).

## 0.1. Аудит работы GPT 6.2 Sol (4 часа, остановлено Сергеем 2026-12-15)

Цель аудита — отделить полезный результат от потенциального мусора и понять причину зацикливания, чтобы не повторить её.

**Что найдено (факты):**
- `git reflog`:**ни одного коммита** от GPT. HEAD ветки = `990aba8` от 2026-12-14 23:54 (предыдущая сессия PvP). Весь результат живёт только в рабочем дереве.
- Все вынесенные файлы имеют mtime **2026-12-14 22:30**; `output/todo-53-build/index.html` — 22:32. То есть за 4 часа GPT сделал механический move-рефакторинг и сборку, но **не зафиксировал** её и не довёл до зелёных ворот.
- Изменено 4 отслеживаемых файла (`App.tsx`, `MiniAppPvp.tsx`, `tests/unit/i18n.test.ts`, `tests/unit/notation.test.ts`); создано 27 новых файлов в `src/`; плюс неотслеживаемый `output/todo-53-build/`.
- Ветка `pushsplit` — **старая** (коммиты 2026-11-19 и раньше, `App.tsx` 4735 строк, `src/pages/` нет). К работе GPT отношения не имеет; не использовать как основу.
- `git diff --check` — чисто (битых пробелов нет). `output/6bb5f162-…/working/*` — следы другой задачи (docx-бисект), к #53 не относятся.

**Что сохранить (полезный результат):** всю декомпозицию из §1 — она сохраняет поведение и уже собирается; правки в `MiniAppPvp.tsx`, `i18n.test.ts`, `notation.test.ts` (они корректно перенаправляют импорты/поиск текста на новые модули); сам факт code-splitting'а.

**Что переделывать:** тесты (§2 шаг 2), lint (шаги 1 и 3), стиль ≤30 строк (шаг 4). Ни одно из этих трёх направлений GPT не закрыл, а именно они являются критериями готовности.

**Гипотеза зацикливания (подтверждена косвенно):** GPT, скорее всего, пытался починить падающие тесты переписыванием lazy-импортов/`Suspense`, не заметив, что тот же тест проходит одиночно. Итог — 4 часа без коммита при 17–18 падениях и 24 lint-проблемах. Управленческое правило для исполнителя: **не начинать шаг 2 до тех пор, пока не воспроизведён одиночный и полный прогон одного и того же теста и не зафиксирована разница**; любой шаг, который не уменьшает число красных тестов/ошибок линтера, прервать и вернуться к плану.

**Ловушки повтора (добавить в чек-лист исполнителя):**
1. Не запускать `npm test` из Git Bash в этой среде: sandbox-guard падает на очистке кэша Vitest до старта тестов. Рабочий вариант — PowerShell с `$env:VITEST_CACHE_DIR = <путь внутри репо>`; это зафиксировано в `output/todo-53-build/`.
2. Не «улучшать» движок, чтобы подогнать `Result<T,E>`: оставить `{ ok, reason }` в `src/engine/rules.ts` нетронутым.
3. Не удалять комментарий про «legacy tooling» как основание оставить мёртвые импорты: потребителей этих именованных экспортов из `App.tsx` нет (проверено: `main.tsx` и 15 тестов импортируют только default `App`), удалять безопасно.
4. Не запускать `npm run format` — `oxfmt` сломан (AGENTS.md §8).
5. Не коммитить `output/`, `.vitest-cache-local/`, `cov*.txt`, `dbg*.txt`.

## 0.2. Разрешённые конфликты (Code Review Expert; решение Сергея 2026-12-15)

| Конфликт | Разрешение |
|---|---|
| AGENTS.md §5: стиль — стандарт для нового/изменяемого кода, «не повод для большого рефакторинга» ↔ #53: «функции до 30 строк для нового кода». Перенесённые дословно функции оказались в новых файлах. | **Утверждено:** шаг 4 — отдельная волна с измеримым порогом 0 функций >30 строк в файлах ветки, не смешивать с починкой тестов. Если объём окажется избыточным — зафиксировать исключение в `PUZZLESTOW_STATE.md`, а не «тихо» его игнорировать. |
| `docs/PUZZLESTOW_STATE.md`: «16 падений … намеренно не тронуты» ↔ criterion «npm test зелёный» в #53. | Заметка в state doc — диагностика момента остановки GPT, а не запрет. Падения являются частью техдолга #53 и подлежат устранению на шаге 2; после этого заметку обновить (шаг 7). |
| Требование `Result<T,E>` ↔ в репозитории такого типа нет, движок использует `{ ok, reason }`. | Ввести `src/lib/result.ts` для нового кода; контракт движка и канон 44a–h не трогать (см. ловушку 2). |
| AGENTS.md §5 «без default-экспортов» ↔ `export default function App()` + 16 потребителей (`main.tsx` и 15 тестов). | `App` остаётся default-экспортом как признанное исключение для совместимости; все **новые** модули — только именованные экспорты. Изменение сигнатуры `App` выходит за рамки #53. |
| TO_DO нумерация «отпущена» ↔ обращение к пункту #53. | #53 используется как историческая метка; статус фиксируется в `PUZZLESTOW_STATE.md` и этом плане (согласно AGENTS.md §2). |

## 1. Целевая декомпозиция (исходные номера строк — от `main:src/App.tsx`)

| Файл | Что вынесено (Диапазон/функции в исходнике) | Статус |
|---|---|---|
| `src/pages/HomePage.tsx` (416) | `FAQ`, `buildHeroCells`, `HomePage` (264–292, 994–1016, 1257–1621) | готово |
| `src/pages/FiguresPage.tsx` (77) | `FiguresPage` (1622–1691) | готово |
| `src/pages/RulesPage.tsx` (99) | `RulesPage` (1692–1786) | готово |
| `src/pages/LorePage.tsx` (46) | `LorePage` (1787–1836) | готово |
| `src/pages/MatchPages.tsx` (58) | `PlayPage`, `PracticePage` (1837–1911) | готово |
| `src/pages/SandboxPage.tsx` (1112) | `stepClimbInitialFilled`, `emptyFreeFrame`, `framesFromMatchRecord`, `SandboxPage` (1912–2976) | готово, **нужна декомпозиция ≤30 строк** |
| `src/pages/AuthPage.tsx` (477) | `PasswordField`, `AuthPage`, `TelegramAuth` (2977–3457) | готово, **3 lint-error** |
| `src/pages/PrintPlayPage.tsx` (387) | PDF-хелперы + `PrintPlayPage` (3458–3818) | готово |
| `src/pages/ProfilePage.tsx` (307) | `ProfilePage` (3819–4122) | готово, **2 lint-error** |
| `src/pages/AdminPage.tsx` (547) | `AdminPage` + 5 секций + `MusicAssignPopup` (4123–4665) | готово, **3 lint-error** |
| `src/pages/GameWorkbench.tsx` (1614) | `TimerStrip`, `ReviewView`, `GameWorkbench` (4666–6216) | готово, **тело 1366 строк** |
| `src/pages/DevTestPage.tsx` (8) | `DevTestPage` (6217–6229) | готово |
| `src/components/GameBoard.tsx` (353) | `FirstDotHint`, `FigurePreview`, `BoardMessage`, `LoadLine`, `ContainerGrid`, `ScorePanel`, `FigureBankPanel` (336–431, 614–672) | готово |
| `src/components/GameGates.tsx` (70) | `NoviceGate`, `GatedPreview` (1199–1256) | готово |
| `src/components/RuleHighlights.tsx` (115) | `colHeights`, `supportHL`, `stepsHL`, `overhangHL`, `returnPathHL`, `RuleHighlightsLegend` (673–779) | готово, 5 warnings |
| `src/components/SiteIcons.tsx` (225) | 14 SVG-иконок (780–993) | готово |
| `src/lib/palette.ts`, `tiers.ts`, `figures.ts`, `figureGeometry.ts`, `noviceBadge.ts`, `authCallback.ts`, `splash.ts`, `page.ts` | `C`, `TIERS`, `FIGURES`, `rotateCW/getOrientations/pickLabelCellIdx`, `hasNoviceBadge/awardNoviceBadge`, `getAuthRedirectType/isRecoveryLanding`, `SplashContext`, `Page` | готово |
| **`src/components/AppChrome.tsx`** (новый) | `SplashOverlay`, `FeedbackButton`, `NewsTicker`, `Nav`, `LanguageGateModal` (32–68, 1016–1198, 6230–6254) | **осталось** |
| **`src/lib/result.ts`** (новый) | `type Result<T,E>`, `ok()`, `err()`, `isOk()`; JSDoc на всех экспортах | **осталось** |
| `src/App.tsx` (504 → цель ≤150) | только `App`, `AppShell`, `authNoticeText`, таблица маршрутов; провайдеры, состояние сессии/профиля, музыка/новости, гейты, баннеры | **осталось ужать** |

Потребители `App`: `src/main.tsx` (default import) и 15 тестов (`import App from '../../src/App'`). Именованные экспорты `C`/`FIGURES`/`FigurePreview`/`ContainerGrid`/`ScorePanel` из `App.tsx` уже не используются — `MiniAppPvp.tsx` переведён на `lib/*` и `components/GameBoard`; 4 мёртвых импорта в `App.tsx` подлежат удалению.

## 2. Порядок шагов, файлы, критерии готовности

**Шаг 0. Базовая фиксация.** Подтвердить ветку (`git branch --show-current` = `refactor/todo-53-app-pages`), не коммитить в `main`. Сохранить базу: `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build` + gzip-размеры entry-чанков в `output/todo-53-build/baseline.md`. Критерий: 4 отчёта сохранены, цифры зафиксированы; никаких правок правил/палитры.

**Шаг 1. Снять блокирующий lint в `App.tsx`.** Удалить 4 неиспользуемых импорта (строки 19–20). Файлы: `src/App.tsx`. Критерий: `npm run lint` — 0 ошибок по `no-unused-vars`; `npx tsc --noEmit` чист; ни один импорт из `App` не сломан (проверено: только default).

**Шаг 2. Починить 17–18 падающих тестов (главный блокер).** ДваIndependent-фактора:
- асинхронный lazy-рендер: заменить синхронные `getBy*` после клика на `await screen.findBy*`/`waitFor` с явным timeout (в самих тестах уже есть образцы `findByText(..., { timeout: 10_000 })`);
- утечка состояния между файлами: в `beforeEach` тестов сбрасывать `localStorage`, `vi.restoreAllMocks()`, `window.history` и `authState`; вынести общую unix-helper в `tests/unit/uiHelpers.tsx` (новый файл, только functions, JSDoc).
Файлы: 8 перечисленных тестов + новый helper; при необходимости `src/App.tsx` (гарантировать, что `Suspense fallback` не перекрывает контент). Критерий: `npm test` — **416/416 зелёных три прогона подряд**, без `-t` и без пропусков; `admin.flow`/`app.smoke`/`fairplay`/`gameworkbench`/`practice.review`/`profile`/`sandbox.*` в зелёном.

**Шаг 3. Устранить React-lint ошибки (они же — источник лишних ре-рендеров).** `set-state-in-effect` → вычисляемые значения/`useMemo` либо перенос `setState` в обработчики; `PasswordField` вынести на уровень модуля/отдельный файл, чтобы не создавать компонент внутри рендера `AuthPage`. Файлы: `src/pages/{AdminPage,AuthPage,GameWorkbench,ProfilePage,SandboxPage}.tsx`, новый `src/components/PasswordField.tsx`. Критерий: `npm run lint` — **0/0**; `npm test` остаётся зелёным; `react-refresh`-warning в `RuleHighlights` устранён разделением чистых хелперов и компонента.

**Шаг 4. Привести новый код к стилю AGENTS.md §5.** Правила: функции ≤30 строк, без классов, без default-экспортов, без enum, `as const` вместо enum, JSDoc (назначение/предусловия/постусловия/инварианты) на экспортах, ошибки через `Result<T,E>`, а не `throw`. Приоритет по размеру тел: `GameWorkbench` (1366) → `SandboxPage` (1018) → `AuthPage` (446) → `HomePage` (363) → `AdminPage` (секции) → `ProfilePage` (295) → `AppShell` (196). Разбивать на дочерние компоненты и хуки (`useGameTimers`, `useSandboxSession`, `useProfileForm`, `useAdminNews` и т.п.), сохраняя поведение дословно. Ввести `src/lib/result.ts`; применять к новым хелперам (разбор auth-callback, загрузка профиля), **не меняя** `{ ok, reason }` движка. Критерий: отчёт скрипта/проверки — 0 функций >30 строк в файлах, созданных в этой ветке; `Result<T,E>` используется во всех новых функциях, которые могут закончиться ошибкой; `tsc`/lint/тесты зелёные.

> Конфликт стиля **разрешён Сергеем 2026-12-15**: шаг 4 — отдельная волна с измеримым порогом 0 функций >30 строк, не смешиваемая с исправлением тестов (см. §0.2). При избыточности объёма исключение фиксируется в `PUZZLESTOW_STATE.md`, а не игнорируется молча.

**Шаг 5. Дожать `App.tsx`.** Вынести `Nav`, `SplashOverlay`, `NewsTicker`, `FeedbackButton`, `LanguageGateModal` в `src/components/AppChrome.tsx`; таблицу маршрутов (`page === '...' && <Page/>`) разбить на `src/components/PageSwitch.tsx` с хелперами ≤30 строк (отдельно гейты для play/practice/sandbox). Файлы: `src/App.tsx`, новые `AppChrome.tsx`, `PageSwitch.tsx`, правки импортов. Критерий: `src/App.tsx` ≤150 строк; все функции ≤30; `npm test` зелёный; dev-страница по-прежнему выключена в проде (`import.meta.env.DEV`, проверка строки `devtest`/`● TEST` в `dist/`).

**Шаг 6. Производительность (цель — повышение).** Сохранить и усилить границы lazy-чанков: предзагрузка чанка при наведении на пункт навигации (`import('./pages/...')` в `onMouseEnter`, только если Сергей одобрит расширение), мемоизация тяжёлых чистых компонентов через `React.memo` (без классов), разделение контекстов (`SplashContext`, `I18nContext`, новый `SessionContext`), чтобы смена сессии/новостей не ре-рендерила весь роутинг. PDF-зависимости оставить динамическими. Измерить `npm run build` до/после, сравнить gzip entry + shared. Файлы: `src/components/AppChrome.tsx`, `src/App.tsx`, новые `src/lib/sessionContext.tsx` (опционально), `vite.config.ts` (только по согласованию). Критерий: initial JS (entry + обязательные shared-чанки) в gzip **≤80 % от базы шага 0**; `jspdf`/`html2canvas`/`canvg` отсутствуют в entry-чанке; `npm run test:perf` и `npm run test:legacy` зелёные (движок не тронут).

**Шаг 7. Регрессия и документация.** `npm run test:coverage:site` — покрытие сайта ≥80 % (канон TO_DO 45; после разбиения новые файлы должны получить тесты, а не выпасть из include); `npm test`, `lint`, `tsc`, `build` — зелёные. Обновить `docs/PUZZLESTOW_STATE.md` (шапка + §3/§4: снять пометку «16 падений») и строку синхронизации в `docs/memory/MEMORY.md`. Проверить `Mobile`: геометрия/палитра/нотация перенесены дословно (сверка `src/lib/figures.ts` с `tests/fixtures/otgruzka_figures.json` и `src/lib/palette.ts` с каноном); при расхождениях — порт в `Mobile` только по канону отсюда. Критерий: все проверки зелёные, документы обновлены, расхождений с `Mobile` нет (или зафиксирован отдельный task).

**Шаг 8. Коммит и приёмка.** Коммит **только в `refactor/todo-53-app-pages`**, осмысленное сообщение, без мусора в корне (`cov*.txt`, `dbg*.txt`, `.vitest-cache-local/`, `output/` не добавлять). Push/PR — только по явному разрешению (`git -c credential.helper=manager push origin ...`). Критерий: `main` не изменён, hash коммита зафиксирован в state doc, ветка готова к ревью.

## 3. Влияние на производительность

Замерено на текущей сборке (`output/todo-53-build`, gzip): entry `index` 93 КБ, `supabaseClient` 57 КБ, shared react-чанок (имя `palette`) 54 КБ → **начальная загрузка ≈204 КБ gzip**. По запросу подгружаются: `jspdf` 129 КБ, MatchPages 25 КБ, Sandbox 11 КБ, Admin 4.8 КБ, PrintPlay 4.6 КБ, Profile 4 КБ, Rules 2.7 КБ, Lore 2 КБ, Figures 1.4 КБ; `html2canvas`/`canvg`/`dompurify` (~110 КБ gzip вместе) идут только с PrintPlay.

| Фактор | Было (main, монолит) | Стало / цель | Как проверить |
|---|---|---|---|
| Размер `App.tsx` | 6471 строка, всё в одном модуле | 504 → ≤150, страницы lazy | `wc -l src/App.tsx`, manifest сборки |
| Тяжёлые PDF-библиотеки | в начальном бандле | отдельные чанки, 0 КБ в entry | `grep jspdf dist/assets/index-*.js` |
| Начальный JS | цифры зафиксировать на шаге 0 | −20 % к шагу 0 | gzip-сравнение `dist/assets/index-*.js` + обязательных shared |
| Ре-рендеры | `setState` внутри эффектов, контекст на весь роутинг (19 lint-error) | 0 such errors, контексты разделены | `npm run lint` = 0/0; React Profiler при переключении страниц |
| Воспринимаемая задержка перехода | splash на каждый lazy-импорт | предзагрузка чанка по hover | ручной прогон в dev + запись в baseline.md |
| Движок | ~0.7 с/ход (исторический регресс memoization) | без изменений | `npm run test:perf`, `npm run test:legacy` |

Риск: разбиение на большее число мелких компонентов может увеличить число ре-рендеров, если передавать нестабильные props; поэтому шаги 3 и 6 идут до финальной приёмки и обязаны проходить через lint + Profiler.

## 4. Итоговый чек-лист «готово»

1. Ветка `refactor/todo-53-app-pages`, `main` не тронут; коммит и PR — по разрешению.
2. `npm test` — 416/416, три зелёных прогона подряд.
3. `npm run lint` — 0 errors / 0 warnings; `npx tsc --noEmit` — 0; `npm run build` — успешно.
4. `npm run test:coverage:site` — ≥80 % по сайту; `npm run test:legacy` + `npm run test:perf` — зелёные.
5. `src/App.tsx` ≤150 строк; все новые функции ≤30 строк, без классов, без default/enum, с JSDoc и `Result<T,E>` там, где возможна ошибка.
6. Entry-чанок ≤80 % от базы; jspdf/html2canvas/canvg вне entry.
7. `PUZZLESTOW_STATE.md` и `docs/memory/MEMORY.md` обновлены (в том числе снята заметка «16 падений намеренно не тронуты»); канон 44a–h / 30a–g, палитра, нотация, `Mobile` — без изменений.
8. Ловушки повтора из §0.1 соблюдены: тесты не запускались из Git Bash без обёртки, движок не «улучшался» под `Result`, `oxfmt` не запускался, мусор в коммит не попал.
