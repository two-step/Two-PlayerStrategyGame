# PuzzleStow — состояние проекта

**Mini App PvP: предпросмотр второй точки при наведении мышью (2026-12-23).** Игра на ноутбуке (десктоп Telegram) против соперника на телефоне выявила: при установке фигуры наведение курсора на вторую опорную точку не подсвечивало фигуру — клик «на угад». Причина: `MiniAppPvp.tsx` не передавал `onCellHover`/`onCellLeave` в `ContainerGrid` (на сайте `GameWorkbench`/`SandboxPage` это есть), а у телефона тап сразу давал `clickPoints.length === 2` и показывал `ghostCells`. Добавлен `hoverSel`/`hoverCell` (rev-keyed) и `hoverPreview` через `previewPlacement(placingFig, [p1, hoverCell], myFilled, rows)` по строгому канону порядка точек; `displayGhost = preview?.ghostCells ? preview : hoverPreview` подан в `ghostCells`/`ghostValid`, `onCellHover`/`onCellLeave` подключены. Новый тест в `miniapp-pvp.component.test.tsx` (15/15), tsc/lint/build чисто; живой `/assets/index-D1A61-mI.js` точечно пропатчен (`psHoverSel`/`psHoverPreview`/`psDisplayGhost`), `node --check` OK, HTTP 200.

**Mini App PvP: формы фигур в сетке заказа (2026-12-23).** По Snap124: при заказе
фигуры сопернику были показаны только кнопки с номерами 01–27, без изображений —
непонятно, что за фигура выбирается. В `src/MiniAppPvp.tsx` каждая кнопка сетки
`pvp-order` теперь рисует `<FigurePreview>` (клетки + опорные точки) над номером,
в `title` добавлено имя фигуры; неактивные остаются затемнёнными. Обновлён
`tests/unit/miniapp-pvp.component.test.tsx` (проверка svg + номера в кнопке);
набор 14/14, `tsc`, ESLint, `npm run build` — чисто. Живой бандл
`www.puzzlestow.com/assets/index-D1A61-mI.js` пропатчен точечно (паритет с
исходником, `node --check` OK).

**Бот: контейнер при ходе бота первым и формулировка вопроса (2026-12-23).**
По скриншоту из партии с ботом: когда бот запрашивает груз первым, контейнер
иногда не показывался. Причина найдена в логах `telegram-webhook`:
`image card failed containerPhotoId ... connection error: connection reset` —
разовый сброс IPv6-соединения к `api.telegram.org` на первом из трёх `sendPhoto`,
без повтора. В `bot/api.ts` добавлен `withRetry` (3 попытки, паузы 250/600 мс):
ретраятся только транспортные сбои, API-ошибки (`ok:false`) и `getUpdates` — нет.
Формулировка `yourCargo` исправлена: «Куда разместим?» → «Куда разместите?»
(RU), «Куда размесцім?» → «Куда размесціце?» (BY), «Where shall we place it?» →
«Where will you place it?» (EN). Регрессии: `tests/unit/bot.api.retry.test.ts`
(новый), обновлён `tests/unit/bot.moveCard.test.ts`; 8 бот-наборов 129/129,
`tsc`, ESLint — чисто. Требуется redeploy `telegram-webhook`.

**Первая реальная PvP-партия: канон Fair Play и 44a, выкладка (2026-12-22/23).**
Разбор партии `a13322e5-cdd1-4b63-9d9a-2e147436cced` (Snap127–130) и решения Сергея:
- **Fair Play:** «вопроса про fair play не должно быть вообще. 50% на опоре — ход
  принимается». `overhangRatio()` в `src/engine/rules.ts` и дословном порте
  `Mobile/packages/rules/src/rules.ts` переведён с подсчёта висячих *клеток* на
  подсчёт висячих *колонок* (ширина консоли): `F07@07H3I4` (квадрат 2×2, 1 колонка
  опоры + 1 висячая) = 50 % → легален, без запроса fair play; `F08@08B8A6` остаётся
  67 % (fair play).
- **Правило 44a:** «Выемка в сплошной ступени >3-х ячеек не считается опорой для
  преодоления всей ступени. Но здесь нет ступени». `hoversOverForbiddenNotch()` в обоих
  репо теперь пропускает выемку в `gapTop` (горизонтальный карман вплотную под фигурой)
  и запрещает только выемку в перекрываемом воздушном зазоре `rr > gapTop`.
  `F04@04I5I8..04I7I10`, `04I8I11`, `04I11I8` легальны; канонический `F25@25H1F3`
  по-прежнему отклоняется.
- Регрессии: `tests/unit/rules.delivery.test.ts` (+блок `first PvP game canon corrections`),
  обновлён фикстурой `tests/unit/tg-pvp-logic.test.ts` (20/20). Веб-наборы 127/127,
  Mobile rules 77/77, `tsc`, ESLint, `npm run build` — чисто.
- Выкладка: движок правил задеплоен в `tg-pvp` и `game-write` (Supabase Edge Functions);
  клиентский бандл `www.puzzlestow.com/assets/index-D1A61-mI.js` пропатчен по обеим
  функциям с проверкой паритета с каноном (F07/F04/F08/F25) — `previewPlacement()`
  в Mini App теперь совпадает с сервером.
- **Приглашение `?startapp=CODE`:** `getMe.has_main_web_app = false`,
  `getChatMenuButton = commands`, метода Bot API для установки Main Mini App нет.
  Прямое открытие Mini App по `https://t.me/puzzlestow_bot?startapp=SUKZ43` требует
  настройки **Main Mini App в @BotFather** на `https://www.puzzlestow.com/tg-pvp`
  (пользовательский шаг). Пока не настроено, `/start CODE` отвечает кнопкой `web_app`
  с `pvpAppUrl(lang, code)` (вебхук `telegram-webhook` версии 45, ошибок нет).

**Новости: заголовок + HTML-содержимое + поп-ап, перевод по языку (2026-12-22).**
Админская секция `NEWS LINE` теперь ведёт не одну строку `message`, а **заголовок и
HTML-содержимое для каждого языка (BY/RU/EN)**; публичная бегущая строка показывает
заголовок на языке посетителя, по клику открывается поп-ап с содержимым этого языка.
- Схема: миграция `supabase/migrations/20261222120000_add_news_item_content.sql` —
  `title_be/ru/en` + `body_html_be/ru/en`, существующие `message` бэкфилл в заголовки
  всех трёх языков; `message` остаётся NOT NULL и синхронизируется из первого
  непустого заголовка (`deriveNewsMessage`). **Применить на Supabase вручную.**
- Код: `src/lib/news.ts` (тип `NewsMessage`/`NewsItemRow`, выбор языка с фолбэком
  текущий → BY → RU → EN → `message`, `NEWS_*_SELECT_COLUMNS`, санитайзер);
  `src/components/NewsTicker.tsx` (вынесен из `AppChrome`; каждый заголовок — отдельная
  кликабельная единица, дубль дорожки `aria-hidden` и вне tab-порядка, поп-ап с Escape /
  крестиком / кликом по фону, блокировка прокрутки, фокус на крестике);
  `src/pages/AdminNewsSection.tsx` (вынесена из `AdminPage`; вкладки языков, точки
  заполненности, заголовок + textarea HTML, сортировка/активность, Add с валидацией
  «нужен хотя бы один заголовок»); `src/lib/siteContent.ts` — `useActiveNews` читает
  переводы и при отсутствии колонок (42703) деградирует к `id, message`.
- Безопасность: HTML из админки рендерится только через `sanitizeNewsHtml`
  (DOMPurify-allow-list: без script/iframe/form/style/class/id, событий и `javascript:`);
  `dompurify@^3.5.2` добавлен в зависимости. CSS поп-апа и пунктов ленты — `src/index.css`.
- i18n: новые ключи RU/BE для админки и поп-апа; сами новости переводятся данными из БД.
- Тесты: `tests/unit/news.localize.test.ts` (фолбэки, санитайзер, derive/missing-column),
  `tests/unit/newsTicker.test.tsx` (языки, поп-ап, санитайзинг, Escape/Close, title-only),
  `tests/unit/admin.news.test.tsx` (загрузка, правка перевода, null для пустого тела,
  удаление, валидация и вставка), плюс legacy-фолбэк в `lib.siteContent.test.ts`.
  `tsc --noEmit` 0, ESLint 0, новые наборы 30/30 (12 + 8 + 8 + 2), `npm run build`
  чистый. Полный прогон **473/473** (61 файл) через
  `node scripts/vitest.mjs run --maxWorkers=4`; дефолтный запуск на 61 воркере дал
  1–4 таймаута в UI-наборах (devtest.report, gameworkbench.flow), которые изолированно
  зелёные — известная перегрузка пула, не связанная с правкой.
  Коммита/пуша не было; `Mobile` не затронут (правила и палитра не менялись).

**Dev/Test: identity в панели счёта — TO_DO.docx 50 (2026-12-21).** В `GameWorkbench`
(`variant="dev"`) обе панели счёта показывают аватар, ник/имя и игровую статистику:
- `DevTestPage` получает `profile` из `PageSwitch`; `buildPlayerIdentity()` строит
  `ScorePanelIdentity` (аватар из `public.users.avatar` bytea→data URL, имя по правилу
  профиля `use_nickname ? nickname : name`, фолбэк `You`).
- Соперник-бот: аватар `/bot-avatar.jpg` (присланный Сергеем арт) и подпись
  `PuzzleStow Bot` (RU/BY ключ в `DEVTEST`). Панель `ScorePanel`.expandable: при
  `identity` ширина 126 px, аватар 44 px, ник 9 px, ниже `SCORE` / `x:y` / `NR · NC`.
- `ReviewView` тоже получает identity, так что разбор сохранённой партии показывает
  тех же игроков. Практика/рейтинг/Sandbox identity не передают — панели остаются
  компактными (изменения только в dev-слое).
- Тест `tests/unit/devtest.scorepanel.test.tsx` (3): bytea→data URL, `use_nickname`
  toggle, DOM панелей с аватарами и никами. `tsc --noEmit` 0, ESLint 0, изолированные
  проверки 22/22; полный `npm test` 442/443 (1 таймаут по перегрузке воркеров,
  проходит изолированно); сборка в свежий outDir успешна; визуально проверено в
  браузере (аватар и ник игрока, аватар и ник `PuzzleStow Bot`, счёт). Коммита/пуша не было.

**Бейдж «Новичок» записывается в профиль — TO_DO.docx 54 (2026-12-21).**
По завершении 10-шагового туториала Sandbox `awardNoviceBadge(userId)` пишет
`novice_badge = true` в `public.users` (новая миграция
`supabase/migrations/20261221000000_add_novice_badge.sql`: `boolean not null default false`,
идемпотентно; **применить на Supabase вручную**) и по-прежнему ставит локальный фолбэк
`ps_novice_badge:<userId>`.
- `PuzzleStowProfile` получил `novice_badge: boolean`; `AppShell` выводит доступ из
  `profile.novice_badge === true || hasNoviceBadge(userId)` и досинхронизирует старый/несохранённый
  локальный бейдж в профиль при загрузке строки (`novice_badge === false`).
- `ProfilePage` в read-only `PROFILE INFORMATION` показывает строку `NOVICE BADGE` (`YES`/`NO`;
  RU/BE ключи в `COMMON`); `Save Changes` колонку не трогает.
- Тесты: `tests/unit/noviceBadge.test.ts` (helpers + guard миграции), `rules.tutorial.test.tsx`
  (финиш туториала пишет `{novice_badge: true}`), `app.smoke.test.tsx` (профиль с бейджем без
  localStorage открывает Sandbox free; legacy-бейдж синхронизируется), `profile.flow.test.tsx`
  (зеркало YES/NO, сохранение бейджа при Save, синхронизация). `tsc --noEmit` 0, ESLint 0,
  `npm test` 57 файлов / 440 тестов зелёные, `npm run build` чистый; коммита/пуша не было.

**Dev/Test: Drag&Drop фигур — TO_DO.docx 64 (2026-12-20).** На тестовой странице
(`variant="dev"` в `GameWorkbench`) добавлен **опциональный** Drag&Drop, по умолчанию
**выключен**: перетаскивание — лишь будущий режим-подсказка, пока клики по клеткам и нотация
остаются основным способом довести правила загрузки до автоматизма. Практика/рейтинг/Sandbox
не затронуты.
- Переключатель `role="switch"` `devtest-dragdrop-toggle` в панели INCOMING CARGO (только dev),
  строка состояния и подсказки RU/BE/EN в `DEVTEST` (вырезается из продакшн-билда).
- Источник перетаскивания — карточка входящей фигуры (`devtest-drag-source`); красная точка dot1
  фигуры привязывается к клетке под указателем, живой ghost (cyan — можно, красный — нельзя) и
  плавающий `devtest-drag-ghost`. Для двухточечных фигур при включённом режиме доступны кнопки
  поворота. Отпускание вне доски / `pointercancel` / `Escape` отменяют перетаскивание.
- Брошенная фигура переводится в те же канонические `clickPoints` (dot1, затем dot2) через
  `placementFromDragAnchor`, поэтому ghost, fair play, SUBMIT, matchlog и PDF-отчёт идут без
  изменений; правила 44a–h не трогались.
- Геометрия доски (`CONTAINER_COLS`, `CONTAINER_ROW_GUTTER`, `CONTAINER_BOTTOM_GUTTER`,
  `pointerToBoardCell`) вынесена в `src/lib/boardLayout.ts` и переиспользована `ContainerGrid`.
- Тесты: `tests/unit/dragPlacement.test.ts` (5) и `tests/unit/devtest.dragdrop.test.tsx` (1
  сквозной сценарий: выключено по умолчанию, drag игнорируется при OFF, включение, полный
  pointer-цикл до SUBMIT).
  `tsc --noEmit` 0, ESLint 0; полный `npm test` — 53/56 файлов и 427/430 тестов с первого
  прогона, 3 падения по таймауту (app.smoke, devtest.matchlog, sandbox.fairplay) прошли при
  изолированном перезапуске (19/19) — перегрузка параллельного прогона, не связаны с правкой.
  `Mobile` не затронут; коммита/пуша не было (в дереве также лежат несвязанные правки PvP/бота).

**PvP: три дефекта запуска Mini App (2026-12-19).** По сообщению Сергея исправлено:
- Язык Mini App брался из Telegram `language_code`, а не из явного `/lang` бота. Бот теперь
  кладёт `?lang=ru|by|en` в URL `web_app` (меню, `/pvp` и приглашение), клиент читает его
  приоритетнее `language_code`. `readPvpLaunchParams()` в `src/lib/pvp.ts`.
- В экране ожидания не было выхода из уже созданной партии, поэтому повторное открытие
  PvP показывало тот же код. Добавлена кнопка **New PvP game** (`pvp-new-waiting`): чистит
  `ps_pvp_game` и возвращает в лобби; код меняется только при новой партии.
- `?startapp=CODE` у клиентов без Mini App доставляется боту как `/start CODE` и уводил
  гостя в меню игры с ботом. Бот разбирает такой код (`parsePvpInvite`) и отвечает кнопкой
  `web_app` с `?lang=...&startapp=CODE` (`pvpInviteKeyboard`, строка `pvpInvite` RU/BY/EN).
Проверки: `tsc --noEmit` 0, ESLint 0, затронутые наборы 101/101. Коммит `e543f68`.
**Выложено 2026-12-20:** после повторной жалобы на английский Mini App выяснено, что
production-бандл был предыдущей сборкой (`index-3g32ep6S.js`, без `readPvpLaunchParams`).
Чистая сборка из коммита (`index-DLNgZSBh.js`) залита по FTP с бэкапом
`index.html.bak-202612201236`; `telegram-webhook` передеплоен. `tg-pvp` не менялась.
**Регресс и восстановление (2026-12-20, 18:41):** отдельный worktree не содержал
gitignored `.env.local`, поэтому в бандл попали пустые `VITE_SUPABASE_*`; сайт отдавал HTML,
но React не монтировался. Пересборка из того же коммита с `.env.local` дала
`index-D1A61-mI.js` + `supabaseClient-BIT46l-V.js`; залито по FTP, бэкап
`index.html.bak-202612201841`. Проверено вживую: главная рендерится, `/tg-pvp` показывает
карточку входа в бота, Supabase URL в бандле присутствует.
**Правило выкладки:** перед `vite build` в чистом worktree копировать `.env.local` и сверять,
что `supabaseClient-*.js` содержит Supabase URL.

**Сессия 2026-12-16 (TO_DO 40 — переоткрыта для Print&Play, ветка `feature/todo40-printplay-complete-pack`):**
Адаптирован `PuzzleStow_PrintPlay_Kit.pdf` (Claude Design) к отдельным шаблонам приложения
(`src/pages/PrintPlayPage.tsx`) как **Print & Play — Complete Pack**. Выполнено:
- Новый `src/lib/printPlayPdf.ts` (все функции ≤30 строк, без классов) и сгенерированный
  `src/lib/printPlayFonts.ts`: встроенные Unicode-субсеты **Inter** + **JetBrains Mono**
  (OFL, ~185 КБ gzip в lazy-чанке), шрифт всего PDF как в Kit. jsPDF-рендер с кириллицей
  проверен извлечением текста на ru/be/en — мусорного текста (`0;8G85…`, `D83C@0E…`) нет;
  причина его появления — старый Helvetica, который не поддерживает кириллицу.
- Контейнеры по **канону приложения** (исправлено после замечаний Сергея): колонки 0–14
  **снизу** под сеткой с явным отступом от нижней линии (`cell × 0.32`, шрифт подписей
  уменьшен до `cell × 0.24`), ряды A–J/K **только справа**, вход A0 внизу слева,
  трекер закрытых рядов/колонок, сетка 16 мм, J/K-разделитель только для 15×11.
  Поле 15×11 поднято до 43 pt, чтобы подписи не задевали футер; канон A внизу / K вверху сохранён.
- Четыре шаблона печати: контейнер 15×11 Beginner, контейнер 15×10 Standard,
  вырезаемые фигуры (один комплект) и Complete Pack для одного игрока.
- Complete Pack (12 стр.) повторяет структуру страниц 1–5 `PuzzleStow_PrintPlay_Kit.pdf`:
  обложка с линейкой 50 мм, три страницы полных правил, «Состав набора» и карточка игрока
  (стр. 4), отдельная карточка игрока (стр. 5), затем контейнер 15×11 (стр. 6),
  контейнер 15×10 (стр. 7), справочник 27 фигур с точками/номерами (стр. 8) и один
  комплект Cut-Out Figures (стр. 9–12). «Состав набора» переписан под одного игрока
  и содержит актуальные номера страниц. Комплекты A/B удалены.
- Над каждым контейнером (в отдельном шаблоне и в Complete Pack) теперь стоит каноническое
  имя `PUZZLESTOW — 15×11 Beginner` или `PUZZLESTOW — 15×10 Standard`.
- Все экспорты открывают системный **Save As** (`showSaveFilePicker`) с именем по умолчанию;
  в браузерах без File System Access API остаётся обычная загрузка с тем же именем.
- `npm test` — **417/417** (54 файла; 4 PDF-теста проверяют позиции подписей, заголовки
  контейнеров, структуру страниц кита, один комплект вырезок, Save As и отсутствие мусорного текста),
  `npm run lint` — 0, `npx tsc --noEmit` — 0, сборка проверена в свежий outDir
  (lazy-чанок PrintPlayPage ~195 КБ gzip из-за встроенных шрифтов и полных правил).
- Образцы PDF для визуальной проверки — `output/todo40-printplay/{BY,RU,EN}/` (в коммит не идут).
  Перегенерированы; визуально проверены стр. 1–7 Complete Pack: правила, «Состав набора»,
  карточка игрока, заголовки контейнеров, отступ подписей и отсутствие перекрытий.

**Сессия 2026-12-15 (TO_DO 53 — завершение рефакторинга `src/App.tsx`, ветка `refactor/todo-53-app-pages`):**
План — `docs/PLAN_TODO53_APP_SPLIT.md`. Сессия GPT 6.2 Sol (4 ч, остановлена) оставила
механическое разбиение **незакоммиченным** (HEAD `990aba8` от 2026-12-14), с 17–18
падавшими тестами и 24 lint-проблемами. Итог работы:
- `src/App.tsx`: 6471 (main) → 504 (GPT) → **97 строк** (лимит плана ≤150). Вынесены
  `src/components/AppChrome.tsx` (260), `src/components/PageSwitch.tsx` (86, `memo` +
  отдельные `PlayGate`/`PracticeGate`/`SandboxGate`) и `src/lib/useAppSession.ts` (100).
  Сессия/профиль/новости вынесены без изменения контракта; колбэки стабилизированы
  через `useCallback`, чтобы смена музыки/новостей не ре-рендерила дерево страниц.
- `npm test` — **416/416**, четыре зелёных полных прогона подряд после стабилизации.
  Причина падений: lazy-страницы + RTL-таймаут 1 с (усилен до 10 с в
  `tests/unit/setup.ts`), синхронные `getBy*` после навигации (заменены на `findBy*`),
  AdminPage-тест ожидал загрузку `app_config`. Дополнительно в `gameworkbench.flow`:
  клик по role=tab и ожидание маркера `SANDBOX` перед входом в Practice.
- `npm run lint` — 0/0; `npx tsc --noEmit` — 0. `npm run test:coverage:site` —
  **82,4 % строк** (новый `PageSwitch` — 100 %); `npm run test:perf` — зелёный.
- `npm run test:legacy` — **1 предсуществующий провал** `regress31_delivery.ts`
  («easy game: all 9/10 replayable moves stay LEGAL»). `src/engine/**` и
  `tests/regressions/**` побайтно равны `main`; это не регрессия рефакторинга и не
  каноническое изменение — править только отдельной задачей по 44a–h.
- `npm run build` — успешно; строка `● TEST` в production-бандле отсутствует (DEV-гейт цел).
- **Критерий ≤80 % initial JS НЕ ДОСТИГНУТ:** 205 104 Б gzip (200,3 КБ) против
  204 931 Б (200,1 КБ) базы и цели 163 КБ. Состав: React ~54,3 КБ + Supabase ~56,9 КБ
  + entry ~93,6 КБ (основу entry даёт `src/lib/i18n.ts` ~197 КБ исходников).
  Разрешённые планом меры (мемоизация, разделение контекстов) влияют на ре-рендеры,
  но не на размер загрузки. Перевод Supabase/i18n в lazy-чанки меняет семантику
  старта и требует отдельного согласия Сергея — без него не делалось.
  **Решение Сергея 2026-12-15:** расширение объёма не разрешено; критерий остаётся
  зафиксированным как недостигнутый, семантику старта и канон не трогаем.
- Введен `src/lib/result.ts` (`Result<T,E>`, `ok`, `err`, `isOk`) — только для нового кода;
  контракт движка `{ ok, reason }` не менялся. `RulesPage` разбит на функции ≤30 строк.
- Сверка с `D:\4work\vc\PuzzleStow\Mobile`: 27 экспортируемых фигур deep-equal,
  палитра (graphite/stow-blue/lodar-cyan/green-stow/fairplay) совпадает. Канон 44a–h,
  30a–g, нотация, ориентация A0 — без изменений.
- Коммит рефакторинга в `refactor/todo-53-app-pages`: `628288d390bd7a0609af0a5a703b06f719a90d50`.
  push/PR не выполнялись (нужно явное разрешение Сергея).
- **По разрешению Сергея 2026-12-15 ветка влита в `main` fast-forward.** `main` = `e159beb`
  (990aba8, 628288d, 76281f5, c68a78a, e159beb). Временная ветка
  `refactor/todo-53-app-pages` удалена после мержа. Затем по прямому разрешению Сергея
  выполнен `git push origin main`: `origin/main` синхронизирован.

**Релиз v1.2.1 (2026-12-15, по «сделай релиз»):** версия в `package.json` поднята workflow,
тег `v1.2.1` запушен; workflow_dispatch `49501591287` завершён `success`, GitHub Release
https://github.com/two-step/Two-PlayerStrategyGame/releases/tag/v1.2.1 опубликован с
артефактом `puzzlestow-v1.2.1-dist.zip` (8,8 МБ); тело релиза дополнено человеческими
нотесами из `docs/WHATS_NEW.md`. Локальный `main` подтянул бамп-коммит `71e17a4`.
**Выкладка на FTP НЕ выполнена:** сервер принимает `STOR`, но передача данных обрывается
(~14 КБ из 21 КБ) с `Timeout (control socket)` во всех трёх схемах — basic-ftp plain,
basic-ftp FTPS и curl (plain/FTPS). Листинг корневого каталога доступен; временные файлы удалены;
`index.html` и старые ассеты на сервере **не менялись** (бэкап `index.html` сохранён
в `output/todo-53-build/ftp-backup-v1.2.1/`, ноут в `output/` не коммитится). Продакшн
продолжает работать на предыдущей сборке. **Решение Сергея 2026-12-15:** FTP не критичен
(у него тоже не проходит, хотя раньше работало); выкладку v1.2.1 он выполнит через
панель управления хостинга. Сборка для загрузки — `output/todo-53-build/release-v1.2.1/`
(в репозиторий не входит).
**Подтверждено Сергеем 2026-12-15:** v1.2.1 выложен на production и работает стабильно.
Независимая проверка: `https://www.puzzlestow.com/` → 200, `/index.html` побайтово совпадает
со сборкой `release-v1.2.1/index.html`, `/assets/index-3g32ep6S.js` → 200, 315 669 Б.
**Отложенная волна (по согласованию с Сергеем):** полный порог «0 функций >30 строк»
для `GameWorkbench` (1366), `SandboxPage` (1018), `AuthPage`, `HomePage`, `ProfilePage`
и `ContainerGrid`. Их тела — каноническая игровая логика 44a–h; слепой рефакторинг
запрещён AGENTS.md §2 («ничего не придумываем», «локальные правки без всей системы
правил — источник прошлых багов»). Для этих файлов в `eslint.config.js` сохранено
документированное исключение `react-hooks/set-state-in-effect`, как и для исходного `App.tsx`
и вынесенного `src/lib/useAppSession.ts`; оно снимается по завершении волны.
Проверка `Mobile` — сверочная, канон не менялся.

**Сессия 2026-12-14 (Telegram Mini App PvP: два игрока + зрители):**
Сергей: «Делай Mini App PvP. Скрипты те, что ранее были выполнены в Supabase —
`supabase/migrations`». Схема БД расширена новой миграцией
`supabase/migrations/20261214120000_create_tg_pvp.sql` (применять вручную в Supabase SQL
Editor, не `db push` — история миграций в Supabase расходится с файлами): `games_mode_check`
допускает `tg_pvp`, в `games` добавлены `invite_code` (уникальный частичный индекс),
`turn_side`, `pending_side`, `pending_figure_id`, `pending_fair_play_move_id`,
`last_given_figure_id`, `winner_reason`; новая таблица `tg_pvp_spectators` (RLS включён,
политик нет — только service role). Новая Edge Function `supabase/functions/tg-pvp`
(`verify_jwt = false` в `supabase/config.toml`): `logic.ts` — чистый слой (проверка
`Telegram.WebApp.initData` HMAC-SHA256 с `BOT_TOKEN` и срока `auth_date`, инвайт-коды из
алфавита без похожих символов, `deriveState`, планы `planOrder` / `planPlacement` /
`planFairPlay` / `planPass`, `buildSnapshot`), `index.ts` — действия `create`, `join` (второй
игрок или зритель по коду), `state`, `order`, `place`, `pass`, `respond_fair_play`; аккаунт
ищется/создаётся по `users.telegram_id` без Supabase-сессии; ход защищён оптимистично по
`turn_side` / `pending_figure_id` (гонка → 409 «Turn already changed — refresh the board»,
вставленный ход откатывается). Правила — общий движок `src/engine/rules.ts` (канон 44a–h:
заказ → размещение, антиповтор, навес >50 % → fair play с судьёй-соперником и вето только при
наличии чистого альтернативного размещения, 44d `sealed_exit_loss`, 5 закрытых линий, пас,
исчерпание груза). Клиент: `src/lib/pvp.ts` (загрузка Telegram WebApp, `pvpInvoke`,
`previewPlacement` на общем движке, `?startapp=CODE`, локализация ошибок), `src/MiniAppPvp.tsx`
(лобби, код и приглашение, два `ContainerGrid`, заказ фигуры, размещение кликами по точкам с
призраком и fair play, пас с подтверждением, судейство навеса, лог ходов, финал, зритель только
для чтения, опрос `state` раз в 2 с), роут `/tg-pvp` в `src/main.tsx`, секция `PVP` в
`src/lib/i18n.ts` (RU/BE/EN), экспорт `C` / `FIGURES` / `FigurePreview` / `ContainerGrid` /
`ScorePanel` из `src/App.tsx`. Бот: `InlineButton.web_app`, `PVP_APP_URL`, `pvpKeyboard`,
кнопка «🤝 PvP с игроком» в `menuKeyboard`, команда `/pvp`, строки RU/BE/EN (`btnPvp`,
`pvpIntro`, `/pvp` в `help`). Тесты: `tests/unit/tg-pvp-logic.test.ts` (19),
`tests/unit/pvp.lib.test.ts` (8), `tests/unit/miniapp-pvp.component.test.tsx` (11), обновлён
`tests/unit/bot.test.ts`. Проверки: `npm test` 410/410, `npm run lint` 0, `npx tsc --noEmit` ✓,
`npm run build` ✓. Деплой: SQL вручную, `npx --yes supabase functions deploy tg-pvp`, выгрузка
`dist/` по FTP, redeploy `telegram-webhook`. Подробности — §5.2
`docs/telegram/PUZZLESTOW_BOT_INTERFACE.md` и `supabase/functions/tg-pvp/README.md`.

**Проверка полной партии Mini App PvP и UC-PR-09 (2026-12-14).** По просьбе «Проверяй,
закрывай, что сможешь» добавлена симуляция полной партии в
`tests/unit/tg-pvp-logic.test.ts`: 20 тестов, включая непрерывный цикл заказ → размещение →
fair play → финал (в тесте 20/20, все PvP-наборы вместе 114/114; ESLint изменённых файлов — 0).
Аудит `tg-pvp/index.ts` нашёл два реальных дефекта: (1) при одновременном входе двух игроков
проигравший гонку получал state без строки зрителя и на следующем poll'е ловил 403 — теперь
результат guarded-апдейта проверяется, и проигравший попадает в `tg_pvp_spectators`;
(2) строка `fair_play_confirmations` создавалась после перевода игры в fair_play, поэтому
при ошибке оставался «висячий» вердикт — теперь confirmation пишется до апдейта игры и
откатывается вместе с ходом при проигрыше гонки. Функция передеплоена в production.
Закрыт посильный пункт UC-PR-09: `bot/reminder.ts` выбирает сессии с `awaitingSince` в
окне 48–72 ч (одно сообщение на серию ожидания), `tools/telegram/return_reminder.ts`
делает dry-run по умолчанию и отправляет `--send`, строки RU/BE/EN добавлены в `bot/i18n.ts`,
тесты `tests/unit/bot.reminder.test.ts` (4) зелёные. Для боевого напоминания остаётся
задать `SUPABASE_SERVICE_ROLE_KEY` в среде и запланировать запуск скрипта. 16 падений
полного `npm test` относятся к незавершённому рефакторингу `src/App.tsx` в рабочем дереве
и намеренно не тронуты.

**Исправление подписи Mini App (2026-12-14, сразу после деплоя):** при нажатии «Create PvP
Game» сервер отвечал «Telegram signature mismatch». Причина: `initDataCheckString` исключал
из `data_check_string` не только `hash`, но и `signature`; Telegram же включает `signature`
в HMAC-подпись `hash` (исключаются оба поля только в Ed25519-проверке для третьих лиц —
сверено с `@telegram-apps/init-data-node`). Настоящие клиенты Telegram всегда присылают
`signature`, поэтому любая реальная партия отклонялась; тесты генератором подписи с тем же
исключением были тавтологией. Исправлено: исключаем только `hash`; в
`tests/unit/tg-pvp-logic.test.ts` добавлен регрессионный тест (подпись с `signature`
принимается, без неё — отклоняется). Проверено на боевом `tg-pvp`: initData с `signature` →
404 «Game not found» (подпись верна), старый вариант → 401. Функция передеплоена;
перевыкладка сайта/бота не требуется.

**Сессия 2026-12-14 (Telegram: «Разбор» в финале → файл партии на сайт, вариант A):**
Кнопка «📖 Разбор» в финальной карточке бота (`CB.review`, `finalKeyboard`: [Разбор][Реванш] /
[Канал]). По нажатию `sendReview` в `bot/handlers.ts` собирает `puzzlestow-match-bundle`
(`bot/review.ts`: `buildReviewBundle`, `reviewDocumentText`, `reviewFileName`, `reviewDate`) из
двух канонических записей `session.matches` и отправляет JSON-документ через новый
`sendDocument` (`bot/api.ts`, multipart) в тему «Разборы» (архив), а в текущей теме — подсказку
с кнопкой перехода (`reviewTopicKeyboard`); без тем документ уходит в текущий чат. К файлу —
кнопка на сайт `https://www.puzzlestow.com` (`SITE_URL`, `reviewKeyboard`): Practice →
«Загрузить партию для разбора…». Завершённая сессия больше не удаляется в `announceEnd` — живёт
в store с `phase: 'over'` до новой `/play` или `/stop`, иначе кнопка после финала не смогла бы
собрать файл; устаревшая кнопка отвечает `reviewStale`, партия без ходов — `reviewUnavailable`.
Строки RU/BE/EN в `bot/i18n.ts`, обновлён `topicReviewIntro`. Тесты: новый
`tests/unit/bot.review.test.ts` (9: bundle, клавиатура, отправка в тему/без тем, stale, пустая
партия, сохранение over-сессии), обновлены `tests/unit/bot.test.ts` (`finalKeyboard`, метки,
`store.load(123)` теперь `phase: 'over'`). Проверки: `npm test` 371/371, `npm run lint` 0,
`npx tsc --noEmit` ✓, `npm run build` ✓. Сайт не менялся — для бота нужен redeploy
`telegram-webhook`.

**Сессия 2026-12-14 («Разборы» на сайте: Sandbox и Practice):**
Сергей: «Делай Разборы. Формат записи партии есть, подгрузка партии реализована на сайте, но
вроде только в песочнице, доделаем функционал». Добавлен чистый модуль
`src/lib/matchlog/review.ts` (`parseReviewGameText`, `prepareSandboxRecord`,
`preparePracticeRecords`, `buildReviewTimeline`, `reviewFrameState`, `reviewCanContinue`,
`truncateRecord`, `pieceFromMove`) и `loadTextFromFile` в `fileio.ts`; экспортированы из
`src/lib/matchlog/index.ts`. **Sandbox:** `free-load` принимает и одиночную запись, и
`puzzlestow-match-bundle` — берёт только свои ходы (`self`), чужие ходы отклоняются
сообщением «Разбор в песочнице показывает только ваши ходы»; история/ветвление — как раньше
через «Играть ходами». **Practice:** канонический matchlog теперь пишется и в Practice
(`matchlogEnabled = (isDev || variant === 'practice') && DEV_ROWS === 11`); в панели лога
кнопки «Сохранить партию в файл…» (`practice-save-session`, bundle self+opponent) и
«Загрузить партию для разбора…» (`practice-load-session`). Загруженная партия открывается в
read-only `ReviewView` (`review-view`): два контейнера, счёт, счётчик ходов, слайдер/шаги
`review-start/prev/next/end`, список ходов с выбором `review-move-N`, подсказка «кто делает
следующий запрос». «Продолжить с этого хода» (`review-continue`) обрезает обе записи до
выбранного префикса (`truncateRecord`), восстанавливает доски, использованные фигуры,
последние запросы и очередь (`requester`), после чего движок отвечает заново; закрытие
разбора не трогает текущую партию. `pieceFromMove` исправляет сопоставление `dots` с
отсортированными `cells` (Sandbox, Dev/Test load, Review). Формат v1 по-прежнему только
15×11: на 15×10 кнопки записи/загрузки честно отключены. Локализация RU/BY — новая секция
`REVIEW` в `src/lib/i18n.ts`; документация — `docs/matchlog/API_TS.md` §7, `README.md`.
Проверки: `npm test` 362/362 (новые `tests/unit/matchlog.review.test.ts`,
`tests/unit/practice.review.test.tsx`, +2 в `sandbox.session.test.tsx`), `npm run lint` 0,
`npx tsc --noEmit` ✓, `npm run build` ✓.

**Сессия 2026-12-14 (мобильный борд и тема):**
Сергей: «Номер фигуры располагается в одной ячейке, как на сайте. Сделать переключение между
тёмной и светлой темами моб. апп.» В мобильном борде номер печатается один раз на фигуру:
добавлен `components/board/labelCell.ts` — дословный порт веб `pickLabelCellIdx` (клетка
ближе к центру bbox, без reference dot), `Board.tsx` рисует одну подпись и кегль по web-правилу.
Тема: `components/theme.tsx` хранит ручной `dark`/`light` (`expo-secure-store`, ключ `ps_theme`;
на web — `localStorage`) и переопределяет системную схему; `app/_layout.tsx` и `Themed.tsx`
читают тему из `useTheme()`. Переключатель `DARK / LIGHT` добавлен в `PROFILE → SETTINGS`,
переключатель доступен и гостю на экране Profile без входа; подписи локализованы. Проверки: mobile 168/168, `typecheck` ✓, `lint` 0. Изменения в Mobile
не закоммичены — коммит/пуш только по слову Сергея.

**Подготовка релиза v1.2.0 (по explicit «Комить, пушь, делай релиз»):** версия в
`package.json` / `package-lock.json` поднята до `1.2.0`, `docs/WHATS_NEW.md` обновлён;
исправлен typecheck в `tests/unit/edge-function-telegram-auth.test.ts` (raw-token тест
теперь строит check-строку через `telegramCheckString`). Web quality gates: 350/350,
`tsc` ✓, lint ✓, `vite build` ✓.

**Релиз v1.2.0 выполнен:** web `main` → `22f4222` запушен; тег `v1.2.0` запушен, workflow
`49183418909` завершён `success`, GitHub Release опубликован с артефактом
`puzzlestow-v1.2.0-dist.zip`: https://github.com/two-step/Two-PlayerStrategyGame/releases/tag/v1.2.0.
Тело релиза дополнено человеческими нотесами. Mobile `main` → `0a30f92` запушен (EAS/сторы не
трогались). FTP в бинарном режиме: production `/index.html` побайтово совпадает с локальным
`dist/index.html`, все семь ассетов совпадают по именам и размерам, live-ассет отдаёт 200 —
повторной выгрузки не потребовалось. `server.js`/`package.json` на сервере не тронуты.

**Сессия 2026-12-14 (локализация мобильного приложения):**
Сергей: «локализуй мобильное приложение». В `Mobile/apps/mobile` добавлен `LangProvider`
(`lib/i18n/provider.tsx`) с сохранением выбора в `expo-secure-store` (`ps_lang`), EN по умолчанию;
переключатель EN/RU/BE — в `PROFILE → SETTINGS`. Все видимые строки обёрнуты в `t(...)`,
включая канонические тексты 10-шагового туториала и `RULE_PANELS` (EN-источник остаётся в
`components/tutorial/scenario.ts`). Словарь `@puzzlestow/i18n` расширен до 478 ключей; RU/BE для
совпадающих формулировок перенесены из веб-канона `src/lib/i18n.ts`, остальные переведены напрямую.
Проверки: mobile 164/164, `typecheck` ✓, `lint` 0. Изменения в мобильном репо не закоммичены —
коммит/пуш по отдельному слову. Веб-файлы в этой сессии не менялись.

**Сессия 2026-12-14 (сокращённый список загрузок под контейнерами):**
Сергей: «Под контейнерами перечислены через запятую загруженные грузы в сокращённой форме —
номера, как в телеграм-боте после текстового поля "Загрузки:"; логи должны скролироваться;
перечисление применить и на тестовой странице сайта». Формат канонический из
`bot/art.ts:buildListLines`: id фигур в порядке загрузки через запятую, без ведущих нулей
(`6`, не `06`). Чистая функция `formatLoadList()` добавлена в оба репозитория
(`src/lib/loadList.ts`, `apps/mobile/lib/loads.ts`). В вебе `LoadLine` под обоими контейнерами
Dev/Test (`devtest-your-loads`, `devtest-opponent-loads`), подпись `Loads:` локализована
RU/BY (`Загрузки:` / `Загрузкі:`). В мобильном `LoadList` под контейнерами Practice (своим и
соперника), Sandbox и Rated; пустой контейнер строку не печатает (как бот). Журнал Practice
вынесен из вложенного `ScrollView` в отдельную область фиксированной высоты — на Android он
теперь скроллится независимо от страницы. Нумерация самих фигур на доске тогда оставалась
печатать id в каждой клетке; позже в тот же день приведена к веб-правилу «одна метка на фигуру».
Web 350/350, mobile 163/163, lint 0, typecheck ✓, build ✓.

**Сессия 2026-12-13 (Telegram: серверный handoff вместо deep link — рабочий путь):**
Android Chrome не открывает приложение ни по `mobile://`, ни по `exp://`, ни по `intent://`.
Добавлен надёжный путь: приложение генерирует `Crypto.randomUUID()` и передаёт `handoff` в
`/tg-login`; страница `/tg-return` пишет подписанные поля в новую таблицу
`public.telegram_handoffs` через Edge Function `telegram-handoff` (`op: put`), после чего
приложение после закрытия вкладки опрашивает код (`op: take`, строчка удаляется при чтении,
TTL 15 мин) и меняет payload на сессию через `telegram-auth`. Deep-link ссылки оставлены как
бонус. Таблица применена прямым SQL (`supabase db push` упёрся в рассинхрон истории миграций),
функция задеплоена; живой тест put→take→404 ✓. Web 347/347, mobile 161/161, lint/typecheck/build ✓.
Новый бандл `index-an8LCnV5.js` требует выгрузки; мобильный JS нужно обновить в Expo Go.

**Сессия 2026-12-13 (Expo Go: кнопка возврата не нажимается — Android `intent:`):**
даже корректный `exp://host:8081/--/auth/telegram` Chrome Custom Tab не открывает по тапу.
Добавлен `src/lib/telegramReturn.ts:androidIntent()` — основная кнопка ведёт на
`intent://host:8081/--/auth/telegram?…#Intent;scheme=exp;package=host.exp.exponent;end`,
запасные ссылки — обычный `exp://` и `mobile://` для standalone. Web 346/346, lint 0, build ✓.
Требуется выкладка нового `dist`.

**Сессия 2026-12-13 (Expo Go: «Открыть через Expo Go» не реагирует — уточнение):**
`exp+puzzlestow://` — неверный scheme. По исходникам `expo-linking`, Expo Go возвращает
`exp://<dev-server-host>:8081/--/auth/telegram` (для HTTPS-дев-сервера `exps://…`). Веб-мост
теперь принимает такой `return_to` дословно (валидатор CHECK `^exp(?:s)?://[^?#]+/--/auth/telegram$`),
а запасная ссылка — `mobile://` для standalone. В мобильном репо `isTelegramCallback()`
распознаёт оба вида. Ранее написанное про `exp+puzzlestow://` в архиве сессии недействительно.
Web 345/345, mobile 160/160, lint 0, typecheck ✓, build ✓; оба бандла требуют выкладки/перезапуска.

**Сессия 2026-12-13 (Android: «Log in as Siarhei» не возвращает в приложение — мост переделан):**
виджет на `/tg-login` доходил до OAuth-сессии `oauth.telegram.org`, но после тапа по кнопке
ничего не происходило; вызовов `telegram-auth` из Android в логах нет. Причина: `data-onauth`
получал подпись, после чего код делал `location.replace('mobile://auth/telegram?…')`, а Android
Chrome не открывает приложение программным переходом по кастомной схеме.Теперь виджет
(`src/TelegramBridge.tsx`) использует `data-auth-url=https://www.puzzlestow.com/tg-return?app=mobile`:
подпись приходит обычным HTTPS-переходом на `TelegramReturnPage`, где есть настоящая ссылка
`<a href="mobile://auth/telegram?…">` — тап по ней открывает приложение. +1 тест моста;
бандл собран, но на прод не выгружен.

**Сессия 2026-12-13 (Telegram: `This endpoint requires a valid Bearer token` — не серверный баг):**
после исправления HMAC живой вызов `telegram-auth` из браузера вернул `200` + сессию (лог
`16:05:24 UTC`, `x-client-info: supabase-js/2.120.0`), но сразу следующий
`GET /auth/v1/user` из того же браузера — `401 no_authorization` с `referer:
https://www.puzzlestow.com` и подставным `X-Forwarded-For: 208.54.104.184`. `setSession()`
проверяет токен через `/user`, поэтому AdGuard (HTTPS-фильтрация + Stealth) снова срезал
`Authorization`. Лечение на стороне браузера: белый список для `puzzlestow.com` и
`*.supabase.co` либо отключение HTTPS-фильтрации/Stealth для этих хостов. В коде добавлено
преобразование этой raw-401 в уже существующее локализованное сообщение о непереданном токене
(`telegramAuth.ts`, `TelegramAuth.tsx`, +1 тест); бандл собран, но на прод не выгружен.

**Сессия 2026-12-13 (Telegram: `Telegram signature mismatch` — исправлено):** живой вход через
виджет доходил до Telegram-подтверждения, но функция отклоняла подпись. Причина: Telegram
подписывает `HMAC_SHA256(data_check_string, SHA256(bot_token))`, а код использовал как ключ
**сырой token**. Перенесено в `verifyTelegramSignature()` (`logic.ts`), проверка использует
все подписанные поля в исходном виде; `index.ts` больше не считает HMAC сам. Добавлены 4 теста
(в т.ч. регресс на сырой token). Задеплоено в продакшен; живой вызов с корректной подписью →
`200 + access_token`, со старой подписью → `401`. QA-аккаунт удалён. Web 343/343, lint 0, build ✓.

**Сессия 2026-12-13 (вход через Telegram на сайте — реализован):** кнопка «Продолжить с
Telegram» была мёртвой вёрсткой (`onClick` отсутствовал). Теперь это рабочий вход и привязка.

- **Бэкенд.** `telegram-auth` (Edge Function, `verify_jwt=false`) — единственный рабочий путь:
  OIDC-провайдер `custom:telegram`, на который рассчитывает мобильное приложение, в проекте
  **не включён** (`/auth/v1/authorize?provider=custom:telegram` → `400 validation_failed`),
  поэтому мобильное приложение переведено на тот же мост (см. ниже). Функция проверяет HMAC виджета
  ключом `SHA256(bot_token)`, затем: анонимный вызов — находит/создаёт аккаунт и выдаёт сессию; вызов с
  `Authorization: Bearer <JWT>` — привязывает `telegram_id` к текущему аккаунту.
- **Найден и исправлен блокер прода:** сессия не выдавалась (`502 Could not create a Supabase
  session`), потому что функция меняла `hashed_token` на `/auth/v1/token?grant_type=magiclink`,
  а GoTrue такого grant type не знает (`400 unsupported_grant_type`). Правильный обмен —
  `POST /auth/v1/verify` с `{type:'magiclink', token_hash}`. Задеплоено (версия 4), проверено
  живым вызовом: `200` + `access_token/refresh_token`.
- **Клиент.** `src/lib/telegramAuth.ts` (payload → функция → `setSession`),
  `src/components/TelegramAuth.tsx` (диалог с виджетом, `data-onauth`, без popup-навигации).
  Кнопка на `AuthPage` открывает диалог в режиме входа; в `ProfilePage` появилась карточка
  `TELEGRAM` с кнопкой «Привязать Telegram» либо строкой «Привязан Telegram ID …».
- **Домен виджета.** Проверено зондом `oauth.telegram.org/embed`: `origin=https://www.puzzlestow.com`
  отдаёт виджет, `https://puzzlestow.com` — «Bot domain invalid». То есть у @puzzlestow_bot
  домен = **www.puzzlestow.com**; на localhost и на apex виджет не отрисуется (диалог об этом
  предупреждает текстом, а не молчит).
- **Конфликты.** Привязка чужого `telegram_id` не перехватывается: `resolveTelegramLink` отдаёт
  `conflict` → `409`; повторная привязка того же аккаунта — `already` (no-op).
- **Мобильное приложение (проверено и исправлено).** Кнопка «Continue with Telegram» в
  `signin.tsx`/`signup.tsx` вела в несуществующий OIDC-провайдер — написано «вроде реализовано»,
  но `/auth/v1/authorize` отвечает `Unsupported provider: custom provider custom:telegram not found`.
  Теперь приложение открывает `https://www.puzzlestow.com/tg-login?bot=puzzlestow_bot&app=mobile`
  через `expo-web-browser`; виджет на этой странице вызывает `onTelegramAuth` (без popup) и
  уводит вкладку на `mobile://auth/telegram?<подписанные поля>`; `lib/auth-links.ts` меняет их
  на сессию через `telegram-auth`. Сессионный токен в deep link не попадает — только
  HMAC-подписанные поля с `auth_date` (максимум 15 минут).
- **Тесты:** `telegram.web.test.ts`, `telegram.auth.component.test.tsx`,
  `edge-function-telegram-auth.test.ts` (+3 кейса привязки); mobile — `apps/mobile/test/telegram-auth.test.ts`
  (+5 кейсов моста). Web 339/339, mobile 159/159, lint 0, build ✓.
- **Осталось (не код):** выгрузить `dist` на прод, чтобы кнопка на сайте и новый `/tg-login`
  заработали (старый бандл всё ещё использует `data-auth-url`). Живой прогон виджета возможен
  только на `www.puzzlestow.com`.

**Сессия 2026-12-13 (PGRST116 — подтверждено: AdGuard):** Сергей проверил по шагам и подтвердил: заголовок `Authorization` срезает **AdGuard for Windows** (HTTPS-фильтрация + Stealth-режим: он же подменяет `Referer` на хост назначения и добавляет `X-Forwarded-For`). Приложение исправно: тот же бандл в Electron-браузере отправляет JWT (14/14 запросов), а Chrome/Opera через AdGuard — 0/128. Лечение на стороне пользователя: AdGuard → Белый список → добавить `puzzlestow.com` и `supabase.co` (либо отключить Stealth-режим / HTTPS-фильтрацию для этих хостов); точное правило видно в Журнале фильтрации AdGuard по запросу к `*.supabase.co/rest/v1/*`. Код не менялся: диагностика в `6b00344` уже называет этот класс причины.

**Сессия 2026-12-13 (профиль: PGRST116 — причина найдена в браузере, не в коде):** после
логина Profile падал с «Cannot coerce the result to a single JSON object» и на
localhost:8443, и на puzzlestow.com, при этом в другом браузере работал. Проверено:

- В БД (`ioogpxkyckukduzzvjot`) у всех четырёх auth-пользователей есть строка в
  `public.users`; RLS-политика `auth.uid() = id` отдаёт строку при симуляции
  `authenticated` с его `sub` — то есть данные и политики в порядке.
- Логи Supabase (`edge_logs`): запрос `GET /rest/v1/users?select=*&id=eq.<его id>`
  приходит **без JWT** (`request.sb.jwt.authorization.*` пусты), поэтому PostgREST
  выполняет его как `anon`, RLS отдаёт 0 строк, `.single()` → 406 `PGRST116`.
- За час: 34 запроса из его Chrome — **0 с JWT**; 47 запросов из WorkBuddy-браузера на
  той же машине — 40 с JWT. Публичные таблицы (`news_items`, `music_tracks`) из Chrome
  отвечают 200, потому что им токен не нужен.
- У запросов из Chrome подменён `Referer` на `https://<project>.supabase.co/` и добавлен
  `X-Forwarded-For: 208.54.104.184` (T-Mobile US), хотя системного прокси нет
  (`ProxyEnable=0`) и TCP-пир — Beltelecom Минск. Значит заголовки переписывает
  расширение браузера. Единственное расширение с правом `proxy` — **Windscribe VPN**
  (`hnmpcagpplmpfojmgmnngilcnanddlhb`, `proxy`+`webRequest`, `<all_urls>`); второй
  кандидат с фильтрацией запросов — IObit Surfing Protection.
- Вывод: приложение исправно; токен не доезжает до сервера из-за прокси-расширения.
  Проверка — отключить Windscribe/IObit для сайта и нажать Retry.
- Код: на `PGRST116` загрузчик профиля теперь спрашивает `auth.getUser()`; если сервер
  не узнаёт токен, вместо сырой ошибки показывается «Сервер не получил ваш токен входа.
  Обычная причина — расширение VPN или прокси…» (RU/BE/EN). Если сервер вернул другого
  пользователя, строка запрашивается по его id. Тесты: 29/29 (profile, smoke, auth).

**Сессия 2026-12-13 (сброс пароля, диагностика «Ссылка устарела»):** разобрана жалоба
«после Forgot password ссылка открывает „Идёт проверка и сброс…“, затем „Ссылка устарела“»
(claude@ и qa@puzzlestow.com). Проверено по фактам, а не по догадкам:

- Реальное письмо от 13.12 09:58 UTC вскрыто из почты: ссылка
  `https://<ref>.supabase.co/auth/v1/verify?token=…&type=recovery&redirect_to=http://localhost:8443`,
  т.е. письмо сгенерировано **dev-сборкой** (в `DEV` `AUTH_EMAIL_ORIGIN = window.location.origin`).
- Тот же токен при проверке в 10:11 UTC отдаёт
  `#error=access_denied&error_code=otp_expired` — он был уже погашен первым переходом.
- Зонд `/auth/v1/verify` с заведомо невалидным токеном показал конфигурацию проекта:
  `redirect_to=https://www.puzzlestow.com` и `redirect_to=https://example.com` **молча
  подменяются** на `https://puzzlestow.com`. Значит **Site URL = apex**, а
  `https://www.puzzlestow.com` **отсутствует в Redirect URLs**. Приложение же в проде
  просит именно www, поэтому все письма уходят на apex (301 → www, query теряется,
  fragment по RFC сохраняется).
- Клиент: `AuthPage` больше не полагается на «повезёт/не повезёт» из `detectSessionInUrl`.
  `readAuthCallbackParams()` читает hash+query синхронно до того, как supabase-js вычистит
  hash; при `error_code` экран сразу показывает реальную причину; при `code` выполняется
  `exchangeCodeForSession`, при `access_token`+`refresh_token` — `setSession`, и любая
  ошибка выводится текстом вместо 10-секундного таймаута. Мёртвая ссылка без `type`
  (`isRecoveryLanding()`) теперь тоже ведёт на экран восстановления, а не на Home.
  Тест: `tests/unit/auth.flow.test.tsx` — «otp_expired callback shows Link expired + reason».
- **Требуется действие в Supabase → Authentication → URL Configuration:** Site URL =
  `https://www.puzzlestow.com`, Redirect URLs += `https://www.puzzlestow.com/**`,
  `https://puzzlestow.com/**`, `http://localhost:8443/**`. Без этого прод-письма всегда
  будут указывать на apex.
- Осталось: живая проверка полного цикла после сброса лимита писем (Supabase отдаёт
  `over_email_send_rate_limit` на оба адреса).

**Сессия 2026-12-12 (Telegram-бот, номер вместо нотации):** на ходе игрок вводил `11`
вместо ожидаемой фигуры `10` и получал общее «не понял». `bot/handlers.ts` теперь перехватывает
голое число на фазе `you_place`: `figureWrong` называет ожидаемую фигуру и введённый номер,
`figureNumberOnly` напоминает, что нужна нотация; оба добавляют `placementHint`. Ключи добавлены
в RU/BE/EN, `unknown` разбит переводом строки перед `/help`. Тест в `bot.test.ts` проверяет
ответы для `11` и `10`. Обновлены `docs/telegram/PUZZLESTOW_BOT_INTERFACE.md`.
Требуется redeploy `telegram-webhook`.

**Сессия 2026-12-12 (Telegram-бот, локализация причин отказов):** после русской нотации
игрок видел англоязычную причину «No support — this placement doesn’t rest on the floor…».
`bot/i18n.ts` получил `localizeReason()` с таблицей всех причин `checkPlacement` (нотация,
выход за поле, занятая клетка, 44a, нет опоры, недоступность из-за ступеньки >3) и локализованным
fallback; `bot/handlers.ts` применяет его и к transient-сообщению, и к ошибке в виджете.
Добавлены ключи `reason*` в RU/BE/EN и тесты `bot.lang.test.ts`. Обновлены
`docs/telegram/PUZZLESTOW_BOT_INTERFACE.md`. Требуется redeploy `telegram-webhook`.

**Сессия 2026-12-12 (Telegram-бот, проверка заказа и тон общения):** номер заказа теперь
проверяется целиком (`^0?\d{1,2}$`) и по диапазону 1–27; `orderFigure` различает `orderBad`
(87, 28, 0, «16abc») и `orderUsed` — раньше любой отказ давал «Фигура 87 уже отгружена».
Все диалоговые строки RU/BE переведены на уважительное «Вы/Вам/Ваш» (включая подписи PNG
`cardYou` → «ВАШ КОНТЕЙНЕР», `cardOrderHint` → «ВВЕДИТЕ НОМЕР»), убраны разговорные
«пришли», «попробуй»,«партия твоя», неоднозначное описание темы заменено прямым. EN также
согласован по тону. Обновлены `bot/handlers.ts`, `bot/i18n.ts`, тесты (`bot.test.ts`,
`bot.moveCard.test.ts`, `bot.widget.test.ts`) и `docs/telegram/PUZZLESTOW_BOT_INTERFACE.md`.
Требуется redeploy `telegram-webhook`.

**Сессия 2026-12-12 (Telegram-бот, мёртвые клетки):** по Snap111 в PNG-контейнерах не
отмечались замурованные пустые клетки. `bot/art.ts` теперь считает `computeDeadCells(filled, rows)`
и рисует их как web `ContainerGrid`: красная заливка 8% / контур 56% и жирный «X» JetBrains Mono
700 (новый стиль `mono15Bold` в `bot/font-atlas.ts`, собирается из JBM 700). Маркер не попадает
на груз и на живую колонку входа A0. Тест проверяет красные пиксели в мёртвой клетке и их
отсутствие в живой. Обновлены `bot/art.ts`, `bot/tools/build-font-atlas.py`,
`bot/font-atlas.ts`, `bot.moveCard.test.ts`, `docs/telegram/PUZZLESTOW_BOT_INTERFACE.md`.
Требуется redeploy `telegram-webhook`.

**Сессия 2026-12-12 (Telegram-бот, шрифты и локализация виджетов):** по Snap110 пиксельный
3×5 шрифт внутри PNG-карточек заменён на сглаженные глифы **Inter** (шапки, подписи, «Загрузки:»)
и **JetBrains Mono** (координаты, номера figure, «1–27») — как в веб-версии по дизайн-системе.
`bot/tools/build-font-atlas.py` (Pillow, OFL-шрифты кешируются вне репо) собирает
`bot/font-atlas.ts` — атлас альфа-масок; `bot/art.ts` кладёт глифы альфа-смешением, без новых
рантайм-зависимостей. Все подписи виджетов вынесены в `bot/i18n.ts` (`cardYou`, `cardOpp`,
`cardIncoming`, `cardOrder`, `cardOrderHint`, `cardNoCargo`, `cardDots`, `cardAvailable`,
`cardEmpty`, `cardLoads` — RU/BE/EN), `LOADS_LABEL` и `GLYPH_ALIAS` удалены. Кегль номера в
клетке подбирается по её размеру (`mono13`/`mono10`), размер figure на карточке груза считается
и по ширине бокса. Обновлены `bot/art.ts`, `bot/i18n.ts`, `bot/font-atlas.ts`, тесты
`bot.moveCard.test.ts` (301/301), `docs/telegram/PUZZLESTOW_BOT_INTERFACE.md`.
Требуется redeploy `telegram-webhook`.

**Сессия 2026-12-12 (Telegram-бот, заказ без кнопок):** фаза `you_order` больше не присылает
сетку кнопок 1–27 — до заказа игрок не видел, что это за фигуры. Теперь на заказе показываются
те же три PNG, что и на ходу (контейнеры, карточка «ORDER 1–27», панель figure с грузом бота),
а номер фигуры вводится текстом (`youOrder` в caption под карточкой заказа). В контейнерах номер
фигуры ставится в клетку, свободную от других обозначений (`pickLabelIndex` с `blocked`:
точки 1/2 у груза, вход A0 у контейнера). Под каждым контейнером перед перечислением номеров
печатается локализованная подпись `cardLoads` (`Загрузки:` / `Загрузкі:` / `Loads:`).
Кнопочный `orderKeyboard` и `session.orderMessageId` оставлены только для доживающих сеток
прошлых версий. Обновлены `bot/art.ts`, `bot/handlers.ts`, `bot/i18n.ts`, тесты
(`bot.moveCard.test.ts`, `bot.test.ts`, `bot.lang.test.ts`) и
`docs/telegram/PUZZLESTOW_BOT_INTERFACE.md`. Требуется redeploy `telegram-webhook`.

**Сессия 2026-12-12 (Telegram-бот, карточки-двойники web):** по Snap108 контейнеры увеличены
(клетка 30 px), фигуры в них рисуются поклеточно с номером в клетке, у 15×11 — пунктир J/K,
буквы рядов по центру строки; под каждым контейнером — краткий список загруженных номеров через
запятую в порядке погрузки (`15, 6, 27`, без ведущих нулей). Добавлено `Side.pieces`
(сериализуется в `sessionStore`). Нотация: номер фигуры — 1 или 2 цифры (`1` = `01`), буквы
рядов регистронезависимы (`b14` = `B14`) — правка в `parseNotation`. Лента чистится:
транзиентные сообщения апдейта (`session.ephemeral`: монетка, `placed`/`botPlaced`, ошибки)
удаляются на следующем апдейте (`flushEphemeral`), сетка заказа (`session.orderMessageId`)
живёт до выбора фигуры. Обновлены `bot/art.ts`, `bot/game.ts`, `bot/handlers.ts`,
`bot/sessionStore.ts`, `bot/i18n.ts`, `src/engine/rules.ts`, `src/lib/i18n.ts`, тесты и доки.
Требуется redeploy `telegram-webhook`.

**Сессия 2026-12-11 (Telegram-бот, PNG-карточка хода):** после замечаний Сергея по Snap103–105
rich/HTML-таблицы заменены на три изображения в стиле web view: оба контейнера (15×11/15×10,
A…K справа снизу вверх, 0…14 под полем, груз с жирным синим контуром), выбранная figure с
жирным бирюзовым контуром и пронумерованными точками 1/2, и панель доступных figure. PNG
генерируются внутри бота без зависимостей (`bot/png.ts`, `bot/art.ts`), отправляются
multipart через `sendPhotoBytes()` и обновляются через `editMessageMedia()`; три `message_id`
сохраняются в сессии. Старые rich/text-карточки и даже доживающие widget-сообщения удаляются,
чтобы убрать дублирование вопроса: он задаётся ровно один раз — caption под картинкой груза.
Ход остаётся только строгой нотацией `24B14A11`, inline-координаты B4 не возвращены.
Обновлены `bot/api.ts`, `bot/game.ts`, `bot/handlers.ts`, `bot/sessionStore.ts`,
`bot/moveCard.ts`, `bot/art.ts`, `bot/png.ts`, `tests/unit/bot.moveCard.test.ts`,
`tests/unit/bot.test.ts`, документация и webhook README. После Snap106/Snap107 найдена
рантайм-причина тихого отказа: `CompressionStream` в Deno 2.x блокировался на записи без
заранее запущенного чтения, поэтому вебхук отвечал 200, но PNG не достигали Telegram.
`bot/png.ts` переведён на синхронный stored-DEFLATE + zlib + Adler-32 (проверен и в Node,
и в Deno); `renderCardImages()` стала синхронной. Один вопрос заказа теперь идёт только
из `youOrder`, а `coinYou` сообщает лишь результат монетки. Требуется redeploy
`telegram-webhook`.

**Сессия 2026-12-11 (Telegram-бот, язык):** добавлены `/lang` и кнопка «🌐 Язык» в меню —
RU/BY/EN переключаются без рестарта партии. Явный выбор хранится отдельно от сессии в
`tg_bot_langs` (миграция `20261211150000_create_tg_bot_langs.sql`) и перекрывает Telegram
`language_code`; active-сессия продолжается с того же хода, таймер не обнуляется, темы
переименовываются. Обновлены i18n, клавиатуры, handlers, webhook store, команды профиля,
документация и тесты (`bot.lang.test.ts`, 4/4). Требуется применить миграцию, redeploy
`telegram-webhook` и повторно запустить `set_bot_profile.ps1` для видимости `/lang`.

**Сессия 2026-12-09 (Telegram-бот, прод-интерфейс):** по решению Сергея виджеты и inline-фолбэк B4
отключены: бот принимает только строгую нотацию `24B14A11` (01/16 — одна точка), в каждом запросе
груза печатается подсказка формата, добавлена кнопка «Notation». Разговорный ввод убран — он молча
подставлял поворот 0° вместо второй точки. Обновлены `bot/parse.ts`, `bot/handlers.ts`,
`bot/i18n.ts`, `bot/keyboards.ts`, вебхук (`widgets: false`), тесты и документация бота.
Фокус-тесты 77/77, tsc/lint чистые. Требуется redeploy `telegram-webhook`.

**Сессия 2026-12-06 (веб + мобильные доработки по QA):** во все пять password-полей веба добавлен тумблер Show/Hide (`PasswordField` в `src/App.tsx`, RU/BY-строки в i18n); email-ссылки Supabase (signup + recovery) теперь явно ведут на канонический `https://www.puzzlestow.com` (`AUTH_EMAIL_ORIGIN`) — не-www адрес давал 301 и терял PKCE-верификатор, из-за чего свежий reset показывал «Link expired». По логам Supabase разбираемый случай QA: «expired» был от повторного клика по уже использованной ссылке подтверждения, а не от свежего письма для сброса пароля. Исправлен давний lint-error в `TelegramReturnPage` (initial state из URL вместо setState в эффекте). `npm run build`, `npm run lint`, `npm test` (268/268) — зелёные. В мобильном репо: профиль полностью из БД, кнопки Edit profile/Sign out на первом экране, Show/Hide во всех паролях, точка 1 красная во всех отрисовках фигур; подробности — `Mobile/docs/CURRENT_STATE.md`.

**Сессия 2026-12-06 (Complete Rule Set — восемь правил):** по замечанию Сергея список правил на сайте дополнен до канонических восьми: 01 Опора, 02 Ступени, 03 Навес и fair play, **04 Пронос (доставка)**, **05 Установка по габаритам**, **06 Запрет повтора хода соперника**, 07 Возврат, 08 Закрытие ряда. Новые иконки — `TransitIcon` (фигура шириной 2 проходит коридор, но не разворачивается в высоту 3), `DimensionsIcon` (bbox 2×2 против просвета 1), `RepeatIcon` (F07 дважды, второй перечёркнут). `PathIcon` перерисован: груз остаётся на месте, **грузчик** стоит в свободной клетке рядом и идёт обратно пунктиром по правилу ≤3 до A0 в нижнем левом углу — правило 44d про грузчика, а не про летящую ячейку. Тексты RU/BE добавлены в `src/lib/i18n.ts`; маркетинговый блок «Four rules» на главной оставлен из четырёх — это анонс, полный список в правилах. В мобильном приложении `apps/mobile/app/(tabs)/rules.tsx` переписан на те же восемь правил с собственными диаграммами (в «Возврате» A0 перенесён в левый конец, а не в правый). Проверки: web build/lint/268 тестов, Mobile typecheck/lint — зелёные.

**Последнее обновление: 2026-12-04** (сессия 2026-12-02: установлен favicon из скриншота
(`public/favicon.ico` + PNG, ссылки в `index.html`); Profile — Save Changes сохраняет,
показывает «Изменения сохранены» и возвращает на предыдущую страницу (home как фолбэк),
Cancel при изменённых полях предупреждает о потере данных с выбором «остаться / отбросить»,
при неизменённых — сразу возвращает; контраст и hover-подсветка кнопок сайта — `C.steelDim`
поднят до `#6b7280` (как CSS-токен), глобальные hover/focus правила в `index.css`,
бейдж и кнопки шапки Sandbox посветлели; справа от тренировочного контейнера добавлена легенда подсветки правил (в т.ч. явная оговорка: ступени подсвечиваются только при перепаде ≥4); точка 1 (левая в исходной фигуре) теперь красная во всех отрисовках фигур — FigurePreview, hover на доске, Pdf Print&Play и отчёт, плюс подписи-разъяснения; гостевой превью Sandbox теперь обещает 10 шагов обучения (было 4); в Практике убран таймер движка, таймер игрока по умолчанию выключен и включается рубильником ON/OFF до начала партии, а при ходе дольше 10 минут сам выключается с записью в лог; зафиксирован канон времени респонса для будущих рангов с MidLod: это одно окно от полученного запроса фигуры до отправки своего ответного запроса (обдумывание установки + обдумывание ответного запроса), а не логовое `spent`; Практика открывается только после значка «Новичок» (прохождение 10-шагового туториала), лишние подписи над контейнером и под квалификацией удалены, в Практике сжаты отступы/клетки и оба контейнера видны без скрола, рубильник таймера перенесён к самому таймеру в блок игрока. Сессия 2026-12-03: в Практику теперь только из Песочницы (прямые кнопки на главной убраны, вход добавлен в шапку Sandbox и на экран завершения), сообщение о прохождении обучения — полупрозрачная карточка; тексты туториала выровнены по левому краю; 4-е правило переписано по канону 44d (замуровать выход — законный ход с поражением, демо заменено на 4-клеточную стопку у входа); 8-й шаг больше не блокируется — всегда есть «Пропустить упражнение», инструкция называет конкретные клетки A6 и E7; на 9-м шаге красный контур навеса показывается сразу (раньше был один Mono), а в Практике лог ужат до 64 px, чтобы не выгонять страницу в скролл. `npm test` 119/119, lint и build чистые).
**Сессия 2026-12-03 (вечер, фиксация перед библиотеками):** сплэш на загрузке и на асинхронных событиях; гостевые вкладки главной `Rated Play / Practice / Sandbox` всегда видны и подписаны одинаково, доступ объясняется внутри страницы; убраны игровые ссылки из верхней навигации; Rated Play и Practice для залогиненных без бэджа «Новичок» показывают обязательное обучение; tutorial-тексты шагов 2–9 переписаны по канону (бирюзовая клетка, симметрия F01/F16, проход вперёд, мёртвые клетки, ровно два хода на шаге 8, правило «последний запрос не повторяется»); в свободной песочнице панели стоят одним рядом `CONTAINER → HIGHLIGHT LEGEND → ALL 27 FIGURES — FREE PLACEMENT → SELECTED`, одинаковой высоты по CONTAINER, содержимое выровнено по верху, CONTAINER увеличен до `cellSize=36` без горизонтального скролла. Зафиксирован план работ #38–#44 по воспроизводимой сессии Sandbox и библиотеке matchlog (канонический JSON `puzzlestow-match` v1 с `scope=full/self/opponent/segment`, TS + Python, документация, интеграция в Practice/Rated Play), файлы плана — `D:\4work\puzzlestow\lib\PuzzleStow_Matchlog_Plan.md` и `.docx`. `npm test` 123/123, lint и build чистые. Перед созданием библиотек всё закоммичено и запушено по разрешению Сергея.
**Сессия 2026-12-03 (вечер, задача #39):** утверждён канонический формат записи партии `puzzlestow-match` v1: JSON Schema Draft 2020-12, спецификация PS-CJ (сортировка ключей, UTF-8, только целые числа), правила `checksum` / `digest`, канон времени респонса как суммы двух интервалов и четыре скоупа `full/self/opponent/segment`. Эталонные примеры лежат в `docs/matchlog/examples/`, генератор — `scripts/matchlog-fixtures.mjs`, conformance-тест — `tests/unit/matchlog.format.test.ts`. `npm test` 130/130 (20 файлов), lint и build чистые. Следующий шаг — задача #40 (TS-библиотека).

**Сессия 2026-12-03 (вечер, задача #40):** реализована TS-библиотека `src/lib/matchlog/`: `createMatch`, `appendMove`, `parse`/`serialize`, `replay` через движок `checkPlacement`, `slice` для четырёх скоупов, `verify` (хэши, канон времени, figureSet hash, полный реплей), `takeSnapshot`/`applySnapshot`, `exportTo` (JSON/CSV/Markdown/HTML/PGN-like) и `migrate`. Внутри — собственный синхронный SHA-256 и PS-CJ без внешних зависимостей, поэтому код одинаково работает в браузере и Node. Тест `tests/unit/matchlog.library.test.ts` — 9 тестов; вместе с conformance-тестом формата 15/15. `npm test` 139/139 (21 файл), lint и build чистые. План и DOCX перенесены в `D:\4work\puzzlestow\lib\`. #39 закоммичен локально (`9522129`), #40 готов к коммиту.

**Сессия 2026-12-03 (вечер, вторая):** по запросу Сергея на тестовой странице игры (только вариант `dev` `GameWorkbench`) реализован пункт TO_DO.docx **52 — сдача партии**: кнопка «Concede defeat» активна в ходе партии (после монеты), открывает модальное подтверждение; по подтверждению партия завершается поражением по канону 44h (соперник получает 5 закрытых рядов/столбцов, игрок сохраняет свои), событие попадает в лог и PDF-отчёт как отдельная структурированная строка, таймеры закрываются, «New game» всё сбрасывает. Practice и Rated Play не тронуты; RU/BY-строки — в `DEVTEST`-словаре (в проде вырезается). Тест — `tests/unit/devtest.report.test.tsx`. `npm test` 130/130 (20 файлов), lint и build чистые. Закоммичено локально как `a007be4` (без пуша).

**Сессия 2026-12-03 (вечер, третья):** по запросу Сергея реализован пункт TO_DO.docx **55 — модерация пользователей в админке (UC-17)**: в `AdminPage` добавлен раздел `USER MODERATION` — список всех аккаунтов с ролью, квалификацией и статусом, кнопки «Deactivate» / «Activate». Статус хранится в `public.users.is_active`; новая миграция `supabase/migrations/20261203220000_add_user_moderation.sql` добавляет колонку, admin-политики SELECT/UPDATE и триггер-запрет на смену статуса кем-либо, кроме Администратора или service_role (RLS определяет строку, триггер — колонку). Клиент меняет локальный ряд только после успешного ответа сервера. RU/BY-строки — в `ADMIN`-словаре. Тесты: 4 новых сценария в `tests/unit/admin.flow.test.tsx` (список, деактивация, активация, отказ сервера). Попутно исправлен давний `tsc --noEmit`-провал в `ProfilePage.handleSave` (await на PostgREST-билдере). `npm test` 143/143 (21 файл), lint, `tsc --noEmit` и build чистые. **Миграцию нужно применить на Supabase вручную** (SERGEY); блокировка входа деактивированных аккаунтов в эту задачу не входит (потребует service_role/Edge Function). При первом запуске SQL-редактор выдал `42883: function public.is_admin(uuid) does not exist`: миграция `20260911121800` намеренно удалила эту сигнатуру и оставила только `is_admin()` без аргументов. Миграция 55 исправлена на `public.is_admin()`, сделана идемпотентной (`if not exists` / `drop ... if exists`) и защищена статическим тестом `tests/unit/user_moderation_migration.test.ts`; повторный запуск безопасен. Сергей сообщил, что скрипт применён (22:40), **но проверка через Supabase MCP (22:51) показала, что миграция 55 не попала ни в один из двух проектов**: в `PuzzleStow` (`ioogpxkyckukduzzvjot`) 2 строки в `public.users` и 1 Administrator, но колонки `is_active`, триггера и политик нет; в проекте `admin@puzzlestow.com` (`cvpdcuxeadsexietxxux`) 0 пользователей и тоже нет колонки. Вероятно, скрипт выполнялся в другой (локальной/третьей) базе. **После явного подтверждения Сергея миграция применена через Supabase MCP к проекту `PuzzleStow` (`ioogpxkyckukduzzvjot`, тот же проект, что в `VITE_SUPABASE_URL`)**: проверено — `is_active` есть, триггер `users_guard_active_status` и обе admin-политики созданы, 2 пользователя, 0 деактивированных. Раздел `USER MODERATION` готов к работе.

**Сессия 2026-12-04 (день, база данных):** по просьбе Сергея в рабочий проект Supabase `PuzzleStow` (`ioogpxkyckukduzzvjot`, eu-central-1 — тот, на который приложение смотрит через `VITE_SUPABASE_URL`) применены три скрипта полной схемы MVP, которые ранее были выполнены в другой базе. Перед применением сверено: из перечисленных объектов в целевом проекте была только `public.users`, поэтому конфликтов имён нет. Порядок выбран по зависимостям, а не по порядку файлов в запросе: `20261122120000_create_puzzlestow_game_tables.sql` → `20261122121000_create_tg_bot_sessions.sql` → `20261125170000_align_users_with_schema_v2.sql` (`tg_bot_sessions` ссылается на `games`). Миграции накатывались через Supabase MCP, версии `20261204105224`, `20261204105235`, `20261204105242`. После применения проверено: таблицы `figures`, `games`, `moves`, `fair_play_confirmations`, `tg_bot_sessions` существуют и имеют RLS; 5 SELECT-политик на месте; `figures` содержит ровно 27 канонических строк; FK `moves→games/figures`, `fair_play_confirmations→moves`, `tg_bot_sessions→users/games` и `unique (game_id, sequence_no)` сохранены; `users.agreed_to_terms_at` стал nullable; данные пользователей не тронуты (2 строки, 1 Administrator, 0 деактивированных); без аргументов `public.is_admin()`, триггер модерации и 2 admin-политики из миграции 55 целы. Проект `admin@puzzlestow.com` (`cvpdcuxeadsexietxxux`) не изменялся. Код приложения и коммиты не тронуты.

**Сессия 2026-12-04 (день, Dev/Test session):** по просьбе Сергея на тестовой странице игры добавлены сохранение и загрузка полной сессии в файл. Кнопки `Save session to file…` / `Load session from file…` работают через системный диалог File System Access API с фолбэком на скачивание/`<input type=file>`. Сохраняется уже существующий конверт `puzzlestow-match-bundle` с обоими каноническими `MatchRecord` (self + opponent); при загрузке файл проверяется как bundle, обе записи проходят `parse()`/`verify()`, затем `replay({structuralOnly:true})` восстанавливает занятые клетки, использованные фигуры, размещённые фигуры и структурированный лог ходов. В `src/lib/matchlog/fileio.ts` добавлены общие `saveJsonToFile` / `loadJsonFromFile` без второго формата; новые English-подписи намеренно не требуют правки `i18n.ts`, который в этот момент ведёт параллельная сессия. Тесты: `tests/unit/devtest.fileio.test.tsx` (3 сценария: save, load с восстановлением F01@A0, отказ чужого JSON). Полный `npm test` — 187/187.

**Сессия 2026-12-04 (день, Edge Function):** по явному выбору Сергея реализован серверный шлюз записи `supabase/functions/game-write` (не серверный арбитр правил). `supabase/config.toml` включает `verify_jwt = true`; функция дополнительно проверяет токен через `auth.getUser()`, статус `users.is_active`, роль `Administrator` или участие в партии, затем структурную валидацию payload и пишет в `games` / `moves` / `fair_play_confirmations` через `service_role`. Поддержаны `create_game`, `submit_move`, `finish_game`, `respond_fair_play`; `state_snapshot` от клиента не принимается — выводится из журнала `moves`. Чётко зафиксирована граница: правила 44a–h, fair play >50 % и таймеры **не** перенесены на сервер, потому что `src/engine/rules.ts` прямо помечен как клиентская аппроксимация и объявлять его источником истины без отдельного решения нельзя. Чистая логика в `logic.ts`, обвязка Deno в `index.ts`, контракт и деплой — в `supabase/functions/game-write/README.md`. Тесты: `tests/unit/edge-function-game-write.test.ts` (9 сценариев). Функция ещё не задеплоена в Supabase.

**Сессия 2026-12-03 (вечер, задача #38):** свободная песочница стала воспроизводимой сессией на базе библиотеки #40: каждая фигура доступна один раз, добавлены undo/redo, нижний блок `HISTORY` с переходом по кадрам, полный reset и сохранение/загрузка состояния в `localStorage`. Кадр хранит полный `MatchRecord`; возврат к раннему кадру отсекает хвост лога, следующий ход пишется поверх. Новый тест `tests/unit/sandbox.session.test.tsx` (2 теста). `npm test` 145/145 (22 файла), lint, `tsc --noEmit` и build чистые.

**Сессия 2026-12-03 (вечер, задача #42):** опубликована документация matchlog — `docs/matchlog/README.md` (обзор и быстрый старт на TS/Python), `API_TS.md` (публичные функции, опции, типы, ошибки), `API_PYTHON.md` (API, установка, CLI), `MIGRATION.md` (версионирование и процедура перехода). Спецификация `MATCH_FORMAT_V1.md` связана с новыми документами, добавлен тест `tests/unit/matchlog.docs.test.ts` (5 тестов) на наличие docs и полноту API-описаний. `npm test -- --run tests/unit/matchlog.docs.test.ts` 5/5; итоговая батарея `npm test` 166/166 (27 файлов), lint, `tsc --noEmit`, build и Python `unittest` 13/13 чистые.

**Сессия 2026-12-03 (вечер, задача #43):** Dev/Test ведёт два канонических `MatchRecord` — по одному на контейнер: ваши ходы `side: self`, ходы движка `side: opponent`. Ход замыкается в запись, когда та же сторона отправляет следующий запрос, поэтому `responseMs` = обдумывание установки + обдумывание ответного запроса; при завершении без следующего запроса ход помечается не-квалификационным. В LOG-панели Dev/Test — статус проверки, просмотр JSON и экспорт bundle; PDF-отчёт получил обе контрольные суммы. Rated Play остаётся без matchlog-UI и подсказок. Формат v1 фиксирует `board.rows: 11`, поэтому для тира 15×10 запись отключается с явным сообщением. Тест `tests/unit/devtest.matchlog.test.tsx` — 2/2; итоговая батарея `npm test` 166/166 (27 файлов), lint, `tsc --noEmit`, build и Python `unittest` 13/13 чистые.

**Сессия 2026-12-04 (задача #44):** расширенные возможности завершают план matchlog. В TS и Python добавлены `redact()` (self-вырезка без чужих ходов и детерминистический UUID v4 вместо `id`), `psm1.`-коды и `psg1.`-ссылки с gzip, `metrics()`, `diff()` и `merge()` со стратегиями `error|left|right`; CLI Python дополнен командами `redact`, `share`, `metrics`, `merge`. Общая фикстура `tests/fixtures/matchlog/extended.json`, тесты `tests/unit/matchlog.extended.test.ts` и `packages/matchlog-py/tests/test_extended.py`, документация `docs/matchlog/EXTENDED.md` со ссылками из README и API-документов. План #38–#44 закрыт.

**Сессия 2026-12-04 (песочница — один набор фигур):** по замечанию Сергея «фигуры в Sandbox дублировать нельзя, как в игре набор один» банк песочницы приведён к игровой семантике: заголовок «МОИ ФИГУРЫ — ОДИН НАБОР ИЗ 27» вместо «ВСЕ 27 ФИГУР — СВОБОДНАЯ УСТАНОВКА», под банком счётчик «Осталось N из 27», по исчерпании — «Набор исчерпан — все 27 фигур установлены»; бейдж шапки в free-режиме — «UNRATED · ОДИН НАБОР ИЗ 27 ФИГУР · 15×11». Одиночное использование уже обеспечивалось канонической записью #38 (`usedFreeFigures` из `currentRecord.moves`); добавлен второй барьер в `selectFigure()` — уже установленную фигуру нельзя выбрать даже устаревшим кликом. Тесты `tests/unit/sandbox.session.test.tsx` расширены проверками счётчика и отсутствия второй копии фигуры в банке, `tests/unit/app.smoke.test.tsx` обновлён под новый заголовок.

**Сессия 2026-12-04 (песочница — файлы и раскладка):** три правки по замечаниям Сергея. (1) Убрана верхняя кнопка `Undo` рядом с `Reset session` — она дублировала `Undo` в блоке `HISTORY` (обе вызывали `gotoFreeFrame(freeIndex - 1)`); осталась одна кнопка, `data-testid="free-undo"` переехал в HISTORY. (2) Длинные сообщения движка (fair-play, нарушения правил) больше не растягивают панель контейнера на длину текста: новый компонент `BoardMessage` ограничивает их шириной доски (`15 × cellSize + 26`) и переносит по словам — горизонтальный скролл и сломанная картинка ушли. (3) Сохранение/загрузка состояния — работа с файлами: `src/lib/matchlog/fileio.ts` (`saveRecordToFile`, `loadRecordFromFile`, `suggestedFileName`) пишет канонический `puzzlestow-match` JSON через системный диалог Save As (имя `puzzlestow-match-<дата>-<id>.json`, папка на выбор) и читает файл с диска со строгой проверкой v1; localStorage больше не используется, отмена диалога не считается ошибкой. Тесты: `tests/unit/matchlog.fileio.test.ts` (6) и обновлённый `tests/unit/sandbox.session.test.tsx` (3, включая отказ невалидному файлу).

**Сессия 2026-12-04 (fair play в песочнице — аудит):** по вопросу «F08 08B8A6 ставится без ошибки и fair play» проверен весь протокол. Кейс: F08 по этой нотации даёт клетки B6, B7, B8 и A6; опора — A6 (пол) и B6 (на A6), висят B7 и B8 → ровно 2 из 4 = 50 %. Канон (`rules.ts`, `oh > 0.5`) требует fair play только при нависании **больше** 50 %, поэтому подсказки нет — движок соответствует канону. При этом найдены и исправлены три дефекта: (1) подтверждение не попадало в каноническую запись — `appendMove()` пересчитывал ход без одобрения и бросал `illegal placement: 80% unsupported…`, поэтому любой ход >50 % после подтверждения падал; теперь в `appendMove` передаётся полный вердикт с `fairPlay: true`; (2) одобрение переживало undo и могло быть переиспользовано — `pendingFairPlay` сбрасывается при переходе по истории и сбросе сессии; (3) причина «N% unsupported — needs fair-play confirmation…» была английской в RU/BE-тексте — добавлен `ENGINE_PATTERNS` с `{pct}` и перевод, `place()` использует `translateEngineText`. Тест `tests/unit/sandbox.fairplay.test.tsx` (2): F05 B0→B4 поверх F01 A0 = 80 %, первый Place только спрашивает, второй устанавливает, в файле `result.fairPlay: true` и `overhangPermille: 800`; после undo те же клетки спрашивают заново.

**Сессия 2026-12-04 (канон навеса — точки опоры, по сторонам):** Сергей уточнил метрику дважды. Сначала: «рассматривать надо количество точек опоры, а не количество ячеек, опирающихся на неё». Затем — главное уточнение: «F16 как фигура стоящая на одной опоре с одной стороны имеет навес 50% и с другой стороны такой же навес 50%. эти навесы рассматриваются отдельно — силы приложены с разных сторон. Всё легитимно». `overhangRatio` переписана: считаются **точки опоры** (клетки, лежащие ПРЯМО на полу или на существующем грузе) и **висящие** клетки (нигде не опирающиеся, в т.ч. транзитивно); клетки, стоящие на собственных опорных клетках фигуры, исключены из обоих слагаемых. Навес считается **по сторонам**: каждая висящая клетка приписывается стороне ближайшей опоры, и `ratio(side) = висящие(side) / (точки опоры + висящие(side))`, возвращается худшая сторона. Противоположные консоли не суммируются. Итог: F08 @ 08B8A6 — 2 висящих в одну сторону против 1 опоры A6 = 67 % → fair play (раньше 2/4 = ровно 50 % и проходило); F16 на пустом полу — по 1 клетке влево и вправо от единственной опоры = 50 % на сторону → **легитимно без fair play** (промежуточная «суммарная» версия давала 67 % и ошибочно требовала подтверждения); F24 @ 24D8E10 в эталонной партии — D8+D9 свисают влево от единственной опоры C10 на чужой F16 = 67 % → требует fair play. Правка синхронно в `src/engine/rules.ts` и `packages/matchlog-py/puzzlestow_matchlog/rules.py`; правило 03 в `i18n.ts` (EN/RU/BE), FAQ и сводка правил в PDF переписаны на «опорный контур + каждая сторона отдельно», демо-строка шага 9 считает процент из движка (было статичное «80 %», реально 75 %). Следствия по движку: (1) `decidePlacement` не сдаёт пас, когда чистых мест нет — возвращает `{kind:'place', fairPlay:true}` и спрашивает fair play (`PHRASES.fairPlayRequest`), `EngineDecision.fairPlay` пишется в запись; (2) `handoverValue`/`strandedHumanThreat` через `humanPlacements()` считают «фигура не ставится» только при полном отсутствии честных мест (`enumerateAllLegal`, ранний выход), иначе фигура без чистых мест получала `LOCK_BONUS` и движок открывал каждую партию одним и тем же запросом; (3) в Dev/Test отказ в fair play не может запереть игрока: если чистых альтернатив нет, вето соперника снимается с записью в лог. Тесты: `engine.decisions` (открытие F16 = `fairPlay` отсутствует, ratio ровно 0.5), `rules.delivery` (`legalEitherWay` — набор охраняет модель доставки, навес допускается одобрением), `sandbox.fairplay` (регрессия по кейсу Сергея: F08 @ 08B8A6 спрашивает «67 %»), `perf.smoke`. `npm test` 188/188 (31 файл), lint, `tsc --noEmit`, build и Python `unittest` 13/13 чистые.

Предыдущая сессия 2026-12-01: настроен FTP-коннектор `ftp-server`
для выкладки билда вместе с релизом GitHub — пароль зашифрован, ключ в Windows Credential
Manager, конфиг в WorkBuddy / Claude Code / Cursor; соединение проверено логином и вызовом
`list-directory`. Код сайта не менялся). Предыдущая сессия 2026-11-30: аудит адаптации сайта
под телефоны и три минимальные правки в `src/App.tsx`; устранён отказ Vitest при запуске из Git
Bash — `scripts/vitest.mjs`, таймаут 60 с; `npm test` — 113/113 зелёных, lint чистый).

Handoff-документ без даты в имени: файл один и тот же, меняется только дата на этой
строке. Цель прежняя — любой новый чат стартует за минуту. Заменяет
`PUZZLESTOW_STATE_2026-11-21.md` (перенесён целиком, ничего не потеряно; файл оставлен
как история, `PUZZLESTOW_STATE_2026-11-19.md` удалён ранее).

**Два репозитория одного проекта.** Сайт — этот репо; приложение — `D:\4work\vc\PuzzleStow\Mobile`
(Экспо, свой git, свой `AGENTS.md` / `TO_DO.md` / `docs/CURRENT_STATE.md` / `docs/memory/`).
Канон правил, палитры и нотации — здесь; мобильная память держит только дайджест.

---

## 1. Пути

| Что | Где |
|---|---|
| Репозиторий сайта | `D:\4work\vc\PuzzleStow\Two-PlayerStrategyGame` (GitHub `two-step/Two-PlayerStrategyGame`, ветка `main`) |
| **Репозиторий приложения** | `D:\4work\vc\PuzzleStow\Mobile` (GitHub `two-step/puzzlestow-mobile`) — pnpm-монорепо: `packages/rules`, `packages/ui`, `apps/mobile` |
| Артефакты, спеки, концепты | `D:\4work\puzzlestow\artifacts` |
| Telegram-бот (код) | репо, каталог `bot/` — long polling, `npm run bot` |
| Telegram-бот (документы) | концепт `artifacts\PuzzleStow_Telegram_Casual_Bot_Concept_last.docx`; ревью `D:\4work\puzzlestow\telegram\...Review_v0.2.docx`; скрипт профиля `tools/telegram/set_bot_profile.ps1` |
| Память проекта (md, для агентов) | в репо `docs/memory/`; копии — `D:\4work\puzzlestow\artifacts\Memory` |
| Как открыть новую сессию | `docs/SESSION_START.md` — промпты для DeepAI Code / Claude Code и для десктоп-приложения Claude |
| **Как устроена память проекта между сессиями** | `docs/CONTEXT_HANDOFF.md` — слои памяти (канон / состояние / хроника), порядок чтения и записи, что считается «сохранённым контекстом» |
| **Хроника прошлых шагов** | `docs/memory/project-state.md` — датированные записи с номерами подпунктов и ловушками (последняя — аудит мобильной адаптации сайта и починка Vitest, 2026-11-30) |
| Вселенная / YouTube / Комиксы | `D:\4work\puzzlestow\Universe` / `...\YouTube` / `...\КОМИКСЫ` |
| **FTP-выкладка билда (продакшн)** | `docs/memory/reference-ftp-deployment.md` — коннектор `ftp-server`, секреты, нюансы корня; связь с релизом — `docs/RELEASE_AUTOMATION.md` |
| PairSec — отдельный проект | `D:\4work\PairSec` (папка OSM/карт — `D:\4work\puzzlestow\PairSec`) |
| Геометрия фигур (единственный источник) | `otgruzka_figures.json`: каноническая копия в artifacts; **копия в репо — `tests/fixtures/otgruzka_figures.json`** (приложение фигуры держит инлайн в App.tsx, от файла не зависит) |

## 2. Канон (не менять; подробно — `docs/memory/project-rules-canonical.md`)

- Ориентация: **A низ / K верх, вход A0 (левый нижний), колонки 0–14 слева направо**. Проговаривать в каждом промпте.
- Контейнер: UnderLodar (rated) 15×11; старшие ранги 15×10; Sandbox/Home hero 15×11.
- Палитра — код источник истины (graphite #1C1F26, stow-blue #1F4F82, lodar-cyan #1FA7A3, green-stow #3BB273, fairplay #D6456F, steel #A3A9B5, light-deck #F5F7FA). Оранжевого нет. Inter + JetBrains Mono.
- Нотация `[id 2 цифры][точка1][точка2]`, фигуры 1 и 16 — одна точка. Фигуры — только контур. Порядок точек: **dot1 = ЛЕВАЯ точка исходной фигуры**, первый клик = dot1, вращение вокруг dot1 до dot2; зеркальную подстановку никогда не подставлять.
- Правила: **44a–h**; движок соперника — **30a–g**. «Ничего не придумываем»;
  тон «называй правило, не человека»; server-authoritative; никакого AI-советника в rated.

## 3. Статус работ

**Нумерация пунктов TO_DO больше не поддерживается** — Sergey отпустил `TO_DO.docx`
2026-11-21 («TO_DO я отпустил»). Работы фиксируются здесь и в `docs/memory/project-state.md`
(там же — имена пунктов и ловушки коммитов прошлых этапов).

**Закрыто:** правила 44a–h, движок 30a–g, таймеры, одна страница игры (варианты rated /
practice / dev), локальзация (ru / be / en), музыка, admin, PrintPlay Kit (выкройка фигур —
частично, доработка в плане), MCP-инфраструктура (DeepAI Code работает), релиз-автоматизация
(v1.0.1), тестовые ворота ≥80 % (сайт 80.7 %, 115 тестов на 2026-12-02), **визуальный слой Telegram-бота и
профиль бота**, **текстовый MVP-бот в репозитории (`bot/`, 2026-11-22)**,
**аудит адаптации сайта под телефоны и три минимальные правки (2026-11-30)**,
**починка запуска Vitest из Git Bash (2026-11-30)**,
**FTP-коннектор к продакшн-серверу для выкладки билда вместе с релизом (2026-12-01)**,
**favicon, сценарий Save/Cancel на Profile и контраст/hover-подсветка кнопок сайта (2026-12-02)**,
**сплэш загрузки/событий, стабильные hero-табы режимов, канонические тексты туториала, гейт «Новичок» для Practice и Rated Play, однорядовая песочница с равными панелями (2026-12-03)**, **сдача партии на тестовой странице — TO_DO.docx 52 (2026-12-03)**, **канонический формат `puzzlestow-match` v1 — задача #39 (2026-12-03)**, **TS-библиотека `matchlog` — задача #40 (2026-12-03)**, **модерация пользователей в админке (список/деактивация/активация) — TO_DO.docx 55 / UC-17 (2026-12-03)**, **воспроизводимая free-сессия Sandbox — задача #38 (2026-12-03)**, **Python-библиотека `matchlog` + CLI с TS⇄Python parity — задача #41 (2026-12-03)**, **документация формата и библиотек matchlog — задача #42 (2026-12-03)**, **интеграция matchlog в Dev/Test — задача #43 (2026-12-03)**, **расширенные возможности matchlog — задача #44 (2026-12-04)**, **один набор из 27 фигур в Sandbox, как в игре (2026-12-04)**, **P0 Telegram-бота (2026-12-04): токен вынесен из репозитория, 44d объявляет поражение стороне, замуровавшей свой выход, отказ fair play не списывает заказанный груз, RU/BY/EN `/rules` приведены к канону навеса по сторонам, двусторонний fair play работает по модели сайта**, **P1 Telegram-бота (2026-12-04/05): вебхук Supabase Edge Function с дедупликацией `update_id` и сохранением сессии в `tg_bot_sessions.state`, серверная проверка правил в `game-write` с пересчётом производных полей, канонический matchlog `puzzlestow-match` для тренировок бота (две полные записи `self`/`opponent`; лимит `cells` поднят до 7 для фигур на 6–7 клеток), концепт бота обновлён до редакции 3**, **бейдж «Новичок» записывается в профиль — TO_DO.docx 54 (2026-12-21)**.

**Открыто:** сценарий партии на сервере (turn-taking, таймеры, завершение); интерфейс бота по
`docs/telegram/PUZZLESTOW_BOT_INTERFACE.md` — фаза A (кнопки, rich-финал, темы, канал A4)
реализована, дальше фаза B (поле-виджет в сообщении) и C (разбор в Mini App); мобильное
приложение (`Mobile`: этапы 0–3 закрыты, активна подготовка
этапа 4 — онлайн); OSM/карты (PairSec); полная схема Supabase; автоматизация FTP-шага прямо
в `release.yml` (сейчас выкладку делает агент через MCP, секреты GitHub Actions не настроены);
**matchlog #38–#44 закрыт** — канонический формат, TS/Python-библиотеки, воспроизводимая
песочница, документация, Dev/Test-интеграция и расширенные возможности (redaction,
share-ссылки, метрики, diff/merge). План — в lib `PuzzleStow_Matchlog_Plan.md` / `.docx`;
дальнейшие работы — по указанию Сергея. В Rated Play matchlog-интерфейс не показывается.

**До коммита 2026-12-03 в дереве было не закоммичено:** `bot/`, `tests/unit/bot.test.ts`,
`docs/PUZZLESTOW_STATE.md`, `docs/SESSION_START.md`, `docs/CONTEXT_HANDOFF.md`, правки
`AGENTS.md`, `docs/memory/*`, `src/App.tsx`, `src/engine/opponentEngine.ts`, `package.json`,
`tsconfig.json`, `vitest.config.ts`, `scripts/vitest.mjs`, `public/`, `supabase/migrations/*`
и вся сессия 2026-12-02/03. По разрешению Сергея всё закоммичено и запушено в `main`
(коммит «docs+ui: … matchlog handoff»); `main` больше не отстаёт от рабочего дерева.
В `Mobile` `main` = `3a0038a` (2026-11-21), сессия 2026-11-23/25 отдельно не закоммичена.

## 4. Состояние кода (main, 2026-11-22)

- **Страница «Рейтинговая игра»:** один `GameWorkbench` (variant `dev` / `practice` / `rated`) — DRY:
  - **«Рейтинговая игра»** — очередь рейтинговых партий: тот же layout, всё задизэйблено,
    монета заблокирована, баннер «Рейтинговые партии — против реальных людей», надпись
    «У вас нет запланированных игр.»; без логина — гейт-попап к регистрации (GatedPreview).
  - **«Тренировка»** — партия против движка (easy/medium/hard, выбор до старта, заморозка
    в игре), unrated; сольный self-режим убран 2026-11-21.
  - **Dev/Test** — полный контроль (квалификация, сложность, таймеры, internals);
    опциональный Drag&Drop (TO_DO.docx 64, 2026-12-20) — переключатель в INCOMING CARGO,
    по умолчанию OFF, брошенная фигура идёт через те же `clickPoints` (`src/lib/dragPlacement.ts`,
    `src/lib/boardLayout.ts`), клики/нотация остаются основным способом.
  - Флаги из `app_config` (`game.timers_enabled` / `game.tier_id` / `game.difficulty`),
    `useGameFlags()` в `siteContent.ts`; миграция `supabase/migrations/20261120110000_public_read_game_flags.sql` применена.
  - i18n: «Рейтинговая игра» / «Рэйтынгавая гульня» (пользователь — регион BY).
- **Бейдж «Новичок» (TO_DO.docx 54, 2026-12-21):** завершение туториала пишет
  `novice_badge = true` в `public.users` через `awardNoviceBadge(userId)` (`src/lib/noviceBadge.ts`);
  локальный `ps_novice_badge:<userId>` остаётся фолбэком и синхронизируется в профиль при загрузке,
  если колонка ещё false. Миграция `20261221000000_add_novice_badge.sql` — применить на Supabase
  вручную; `ProfilePage` показывает строку `NOVICE BADGE` в `PROFILE INFORMATION`.
- **Таймеры:** `startLoadTimer` сам инкрементирует `setTimersTick`; 1s-тик активен пока
  `requester !== null && !gameOver`.
- **Тесты:** vitest `^5.1.1` в `package.json` + coverage-v8 + ESLint 10 (ноль предупреждений).
  **site coverage 80.7 %** (97 тестов на момент прохождения ворот; auth, profile, fair-play UX,
  i18n/siteContent, Admin config, Print&Play PDF, Sandbox tutorial walk). Счётчик —
  `npm run test:coverage:site`. С 2026-11-30 `npm test` = **19 файлов / 113 тестов зелёных**
  (проверено из Git Bash); все test-скрипты идут через `scripts/vitest.mjs`, `testTimeout`
  и `hookTimeout` = 60 с. Локально в `node_modules` может лежать 5.1.2 — версия в манифесте
  и lockfile не менялась.
- **Мобильная адаптация сайта (аудит 2026-11-30):** viewport meta, брейкпоинты, мобильное меню
  и скролл-обёртки досок уже были; на 360/390 px горизонтального переполнения нет. Три
  правки в `src/App.tsx`: `GatedPreview` — оверлей `fixed` + `overflowY:auto` + `margin:auto`
  (карточка была за экраном на y=932 при 390×844); 320 px — `min-w-0` в hero-grid,
  `max-w-full` у карточки доски, `grid-cols-1` + `flex-wrap` в PairSec-мосту, `minWidth:0` у
  поля нотации и `flexShrink:0` у SUBMIT; тап по клетке доски теперь показывает точки
  установленной фигуры (раньше только `onMouseEnter`). `npm run build` и `npm run lint` чистые.
- **Релиз-автоматизация:** workflow_dispatch + tag-push release workflow; v1.0.1 выпущена;
  lockfile на все платформы (npm/cli#4828). Выкладка на FTP — через MCP-коннектор `ftp-server`
  в сессии (не в workflow); детали — `docs/memory/reference-ftp-deployment.md`.
- **FTP MCP (2026-12-01):** `mcp-server-ftp` v1.4.1 установлен в
  `C:/Users/two-s/.mcp-servers/mcp-server-ftp`; пароль `enc:…`, ключ в Windows Credential
  Manager; конфиг в `~/.workbuddy-ai/mcp.json`, `~/.claude.json`, `~/.cursor/mcp.json`.
  Логин и `list-directory` на продакшн проверены.
- **Dev/Test исключён из продакшн-билда (2026-12-01):** в `src/App.tsx` и `src/lib/i18n.ts`
  навигация, рендер страницы, список dev-страницы в админке и DEVTEST-словарь обёрнуты в
  `import.meta.env.DEV`. В `vite dev`/Vitest всё работает, в `vite build` строк `devtest`
  и `● TEST` в `dist/` нет. `npm run build` зелёный; 113/113 тестов проходят при разбиении
  на батчи (полный прогон в 19 воркеров даёт таймауты тяжёлых engine-тестов).
- **Выкладка билда 2026-12-01 — незавершена:** новый `index.html` и оба mp3 залиты, но
  пять JS/CSS-ассетов на сервере урезаны из-за таймаутов FTP-передачи. Сайт временно
  открывается с битыми ассетами; старые ассеты на сервере сохранены. Детали —
  `docs/memory/reference-ftp-deployment.md` §4
  и `.workbuddy-ai/memory/2026-12-01.md`.
- **MCP в DeepAI Code работает** — supabase/composio/context7; конфиг в
  `<PI_CODING_AGENT_DIR>\mcp.json`, `exposure: "deferred"`, BOM-ловушка; см.
  `docs/memory/reference-mcp-deepai.md`.
- **Supabase:** миграции music/news (публичное чтение) и game-флагов применены; keys `game.*` в `app_config`.
- **Заглушки:** Leagues, Tournaments, Judge, Community.

## 5. Telegram-бот @puzzlestow_bot

- Бот создан у BotFather; коннектор Composio активен (toolkit `telegram`).
- **Настроено и подтверждено:** имя PuzzleStow (getMe), команды `play/cargo/status/notation/
  rules/stop/help` в четырёх локалях (default/en/ru/be); описания профиля ru/be/en + about —
  скриптом `tools/telegram/set_bot_profile.ps1`; аватар A.
- **Код MVP (2026-11-22, коммит — см. git):** `bot/` — `api.ts` (Bot API), `bot.ts` (long polling
  `getUpdates`), `handlers.ts` (маршрутизация), `game.ts` (сессия партии поверх движка),
  `parse.ts` (разговорный парсер хода), `render.ts` (контейнер и панель груза), `i18n.ts`,
  `figures.ts`; тесты — `tests/unit/bot.test.ts`. Логи — pino. Токен только из `.env.local`.
- **Ключевые решения:** Bot API 10.4; `sendChecklist` недоступен обычному боту →
  остаток груза = одно редактируемое сообщение-панель (отметки — зеркало сервера);
  реакции/эффекты — post-MVP; голос бота — мужской («грузчик»); язык — авто по `language_code`.
  Меню-кнопка не имеет своего текста — «📦 Груз» делать постоянной reply-клавиатурой в начале партии.
- **Production (2026-12-05):** webhook на Supabase Edge Function, long polling остановлен.
  Интерфейс фазы A: A1 inline-кнопки, A2 rich-карточка финала, A3 темы лички, A4 канал
  `@puzzlestow` / `@puzzlestow_game` / группа `@puzzlestow_chat`. A4 — генератор
  `bot/channel.ts` (задача дня / разбор / фигура недели), deep links `daily_/review_/fig_`,
  источник в `BotSession.startSource`; публикация скриптом
  `tools/telegram/publish_channel.ts` (dry run по умолчанию, `--send` — явная отправка).
- **B1 (2026-12-08):** `bot/widget.ts` — чистые кодеры состояния/запросов, HTML-виджет 10.4
  (5.9 КБ / 2.4 КБ zlib-9), caption-фолбэк; API-методы `sendWidget`,
  `editMessageWidgetData`, `answerWidgetQuery` в `bot/api.ts`. Публикатор канала проверяет
  права `getMe`/`getChatMember` до `--send`.
- **B2 (2026-12-08):** `widget_query` идёт через общий `routeUpdate`: тап → `anchorPlacement` →
  `playerPlaces` → `applyPlacementOutcome`; `y`/`n` → `applyFairPlay`; поворот/undo → только
  `chat_data`; пас — текстом. `widgetMessageId` хранится в сессии, caption-фолбэк правится
  через `editMessageCaption`. `setWebhook` должен включать `widget_query` в `allowed_updates`.
- **B4 (2026-12-09):** прод SetWidget отклоняет даже минимальный HTML —
  `INPUT_MEDIA_WIDGET_NOT_ALLOWED`. Добавлен inline-фолбэк: ряд A–K → колонка 0–14, поворот
  `0/90/180/270°`, `editMessageReplyMarkup`; состояние выбора (`fallbackRow`, `fallbackQ`) в
  сессии. `/start` без `message_thread_id` теперь отвечает в General кнопкой «Перейти в тему
  «Партия»» и подсказкой «Играть можно прямо здесь» (игра работает и в General, тема — лишь
  отдельная лента партии),
  `setMyCommands` задаёт `/start`.
- **Прод-решение 2026-12-09 (Сергей): только нотация.** B4 отключён: двухшаговая клавиатура
  подменяла вторую точку поворотом 0°. Парсер принимает только строгую нотацию; разговорный ввод
  «2 в B2 поворот 90» убран. Запрос груза печатает подсказку `24B14A11` и кнопки «Cargo /
  Notation / Rules». Код B4 сохранён неактивным запасом.
- **Карточка хода (2026-12-11).** Webhook снова передаёт `widgets: true`; при
  `INPUT_MEDIA_WIDGET_NOT_ALLOWED` бот переключается на rich-карточку `bot/moveCard.ts`.
  Разметка — `rich_message.html`: таблицы для двух полей (игрок и соперник) и фигуры, A…K
  справа снизу вверх, номера 0…14 под полем от первой колонки, A0 = `◄`, контур фигуры и
  точки 1/2 жирным; `pre`/`copy` и схематичные cargo-панели убраны.
  `moveCardMessageId` и `moveCardPlain` хранятся в сессии; карточка правится одним сообщением
  через `editMessageText(rich_message)` или текстом. Виджет и rich-карточка — только визуализация
  состояния; ход вводится нотацией. Затронуто: `bot/api.ts`, `bot/game.ts`, `bot/handlers.ts`,
  `bot/i18n.ts`, `bot/moveCard.ts`, `bot/sessionStore.ts`, `bot/widget.ts`, webhook, тесты и документы.
- **Канал картинками (2026-12-13).** `bot/channelArt.ts` — PNG 760×520 на пост (задача дня,
  разбор, фигура недели) в стиле карточек бота; геометрия убрана из caption. Публикатор
  `tools/telegram/publish_channel.ts` шлёт `sendPhoto`, ведёт реестр `.channel-posts.json`
  и умеет `--replace` (удалить старое сообщение) / `--delete <id|ссылка>` (заместить старые
  текстовые посты). Dry run по умолчанию. Старые посты не могут быть превращены в фото через
  edit — только удаление и новая публикация. Реакции и ветка обсуждения при этом теряются.
- **Дальше:** вынос на сервер turn-taking, таймеров и завершения партии. B3 (виджет в группах)
  отложен до выхода виджетов из restricted-доступа и отдельного решения Сергея. Токен бота в
  чат не показывать. В работе — включение чата `@puzzlestow_chat` (валидация нотации, Rules).

## 6. Состояние второго репозитория (`Mobile`, синхронизировано 2026-11-23)

- Этапы 0–3 закрыты функционально: дословный порт движка + opponentEngine (43 теста, CI зелёный),
  Expo SDK 58, Board/Sandbox/Practice/подсветки/туториал, тема follow-system.
- Сводка и открытые шаги — `Mobile/docs/CURRENT_STATE.md`; детали — `Mobile/docs/memory/`.
- **Правило синхронизации:** правка канона (правила, палитра, нотация) здесь → перенос в
  `Mobile/packages/rules` дословно → обновить мобильный дайджест `project-rules-canonical.md`
  и `CURRENT_STATE.md`. Обратный поток — только через канон, не «улучшением».

## 7. Git

Пуш — только по явному разрешению: `git -c credential.helper=manager push origin main`
(голый `git push` в агентской оболочке не находит креды). `rules.ts` / `opponentEngine.ts` —
коммит только после регрессии на реальных партиях. Мусор в корне (`cov*.txt`, `dbg*.txt`) —
удалять, в коммит не тащить. `.tmp_read/`, `.codex/`, `.vscode/`, `tmp_engine/` — в `.gitignore`.

## 8. Известные ловушки

- `.docx` читать через `unzip` + парсинг `word/document.xml`; чтение artifacts может
  блокироваться sandbox'ом — тогда спрашивать контент у Sergey.
- PDF-отчёты партий: `node .tmp_read/pdf_text.mjs <путь к pdf>`.
- Dev-сервер: `npm run dev`, порт 8443 strictPort; Sergey запускает сам.
- Не печатать `.env.local` (включая `BOT_TOKEN`) и ключи; веб-fetch GitHub не работает.
- oxfmt (`npm run format`) сломан — не запускать до починки.
- **Vitest из Git Bash (2026-11-30):** `process.cwd()` даёт `d:\...`, а module runner
  резолвит внешние пакеты как `file:///D:/...`; `vitest` загружается дважды, состояние
  раннера теряется и все 19 файлов падают до первого теста с «Vitest failed to find
  the runner». Из PowerShell всё работает. Лечение — `scripts/vitest.mjs`: запуск с
  нормализованным `D:\...` cwd и **относительным** путём к CLI (абсолютный путь в
  нижнем регистре снова даёт два URL модуля). Все test-скрипты в `package.json` идут
  через обёртку; версию vitest менять бесполезно (проверено 5.1.2).
- **Таймаут теста жёсткого движка:** «hard requests are not ascending-id sequential»
  делает 12 планирований на пустой доске и занимает ~32 c — прежний `testTimeout`
  30 c его рвал. Поднят до 60 c в `vitest.config.ts`; семантику движка не трогали.
- Внешние записи вне репо (artifacts, telegram-папка) sandbox может запретить — класть
  копии в репо и просить Sergey перенести.
- **Правки через папку-мост (Cowork ↔ Windows):** в этой среде `git add` падает на
  `.git/index.lock: File exists` после первой же операции, причём lock не удаляется (EPERM).
  Гигиена: `unlink` `.git/index.lock` перед операцией; `git add` с явными путями;
  `hash-object -w` + `git update-index --cacheinfo` для LFS-файлов и «шумных» правок;
  `git status` запускать при отсутствующем lock.
- **LFS-мусор:** прогон `hash-object -w` по рабочей копии LFS-файла пишет в `.git/lfs/objects`
  **сырой файл** под именем его sha256 → следующий `git add` кладёт содержимое вместо
  указателя. Рабочая копия старых LFS-файлов (музыка, docx) уже побайтно равна объекту
  сервера — переразмещать их не нужно, в коммит идут нулевые изменения.

**Сессия 2026-12-04 (день, обратная связь — первый срез TO_DO.docx 119):** на сайте появилась обратная связь в виде `mailto:`: плавающая круглая иконка (диалоговый пузырь в кольце стрелок, cyan на graphite) в правом нижнем углу (доступна на всех страницах, включая Auth) и дублирующая текстовая ссылка в футере главной с адресом `support@puzzlestow.com`. Письмо создаётся в почтовом клиенте посетителя с подставленным темой из локализованного словаря (RU/BY); веб-форма по темам («Предложить идею», багрепорт) — отдельная будущая задача. Чистый хелпер `src/lib/feedback.ts` с опциональным `VITE_SUPPORT_EMAIL` (по умолчанию публичный адрес, задокументирован в `.env.example`), JSDoc на экспортах. Ссылка **не** спрятана за `import.meta.env.DEV` — проверено в `dist/`. Тест `tests/unit/feedback.link.test.tsx` (3). Батарея: `npm test` 191/191 (32 файла), lint, `tsc --noEmit`, build — чисто.

**Сессия 2026-12-07 (новые поля профиля, оба клиента):** в `public.users` добавлены `addr varchar(255)`, `longitude double precision`, `latitude double precision`, `birth date` (миграция `supabase/migrations/20261207120000_add_profile_address_birth.sql`, применена к проекту `ioogpxkyckukduzzvjot`); `handle_new_user()` теперь копирует их из auth metadata. Координаты пока не собираются — формы вводят только адрес, колонки остаются NULL (решение Сергея). Обязательные поля регистрации: First Name, Last Name, Address, Email, Password; дата рождения необязательна. В вебе добавлены поля в Sign Up и Profile, аватар по умолчанию — серый силуэт лица без подписи (вместо инициалов). В мобиле те же поля, загрузка аватара через `expo-image-picker` + `expo-image-manipulator` (256px JPEG, bytea hex как в вебе), конвертация в `apps/mobile/lib/avatar.ts`. Тестовые данные QA-пользователя заполнены. Проверки: web build/lint, `npm test` 268/268; mobile typecheck/lint (0 errors, 2 старых warning), `pnpm -r test` ✓.

**Сессия 2026-12-07 (профиль на чтение и навигация в мобиле):** ProfilePage в вебе и
PROFILE tab в мобиле показывают read-only блок «PROFILE INFORMATION» со всеми
читаемыми полями `public.users` (First/Last Name, email, ник и признак его использования,
адрес, координаты, дата рождения, квалификация, роль, telegram id, подписка на новости,
дата принятия условий, дата регистрации, ID аккаунта); пустые значения помечаются
NOT SET. В мобиле остался **один** селектор режимов — на Home; он ведёт сразу на
Rated (`/(tabs)/play`), Practice (`/practice`) или Sandbox (`/sandbox`). Вложенный
переключатель Rated/Sandbox с PLAY убран, PLAY показывает только Rated; Practice —
отдельный экран. Новый экран `app/sandbox.tsx` обязателен для генерации типов expo-router
(`pnpm exec expo export --platform web` обновляет `.expo/types/router.d.ts`, файл в git
не идёт). Переходы туториала «Skip to sandbox» и «Continue to free sandbox» теперь ведут
на `/sandbox`. Проверки: web build/lint/268 tests; mobile typecheck/lint (0 errors,
2 старых warning), `pnpm -r test` ✓.

**Сессия 2026-12-12 (общий движок, правила 04/05).** По паре Snap113/Snap114: до запроса
правый борт имел свободный колодец D14–H14 шириной 1; движок разворачивал F05 вертикально
и «ронял» её туда, хотя груз физически не может пройти в такую щель и развернуться в ней.
Сергей уточнил: это правило 04 «Пронос» (нельзя доставить — отказ, даже если контур подходит)
и правило 05 «Габариты» (минимальное поперечное сечение задаёт ширину прохода; фигура шириной
2 не проходит в щель 1 и не разворачивается там на высоту 3). В `src/engine/rules.ts` убран
старый обход в `deliveryReachableCore`: `minPassableWidth(cells) <= 1` больше не означает
«везде проходит» — транзит теперь проверяется в ФИНАЛЬНОЙ ориентации для любой нетривиальной
фигуры; добавочные каналы (`hasTurningPocketNear`, `loaderLoweringReachable`) остались.
В `loaderLoweringReachable` добавлен ворота «удержания над бортом»: опорная позиция грузчика
должна быть рядом с колонками посадки и иметь свободный вертикальный зазор на весь пролёт
фигуры — иначе это уже «бросание» через щель, а не контролируемый спуск. F04@04D13A13 и остальные
золотые случаи доставки сохранены. Правило общее для веба, мобильного клиента и Telegram:
все читают `src/engine/rules.ts`. Регрессия в `tests/unit/rules.delivery.test.ts` восстанавливает
доску Snap113 и требует отказа F05@D14-H14 по причине недосягаемости (`deliveryReachable` тоже
false). Временные отладочные файлы удалены. Проверки: tsc, lint, `npm test` 307/307, build —
чисто. Для Telegram нужен редеплой `telegram-webhook`; без явной просьбы не пушили.

**Сессия 2026-12-12 (Telegram-бот, перепутанные точки нотации):** игрок написал
`24f10e12` вместо `24e10f12` — точки поменялись буквами рядов, а бот ответил общим
«не понял». В `bot/parse.ts` добавлен `suggestNotationFix()`: для двуоточечной нотации,
которая не разбирается, проверяются три опечатки (точки целиком, только буквы рядов,
только колонки) и возвращается каноническая нотация, если она физически согласована.
`bot/handlers.ts` отвечает новым ключом `notationFix` (RU/BE/EN): показывает введённое
и ожидаемое (`24E10F12`) плюс `placementHint`. Исправление **не применяется** автоматически —
игрок отправляет его следующим сообщением. Тесты: прямой парсер и сквозной ответ бота,
проверка отсутствия плейсхолдеров во всех языках. Обновлён `PUZZLESTOW_BOT_INTERFACE.md`.
Требуется redeploy `telegram-webhook`.

**Сессия 2026-12-13 (Telegram-бот, точные причины отказов):** после исправления правил
04/05 игрок получил «Этот ход нарушает правило: Ход нарушает правило» вместо конкретной
причины: движок вернул динамическую строку «Cargo can’t reach this spot — this figure needs
a 2-cell-wide passage…», которой не было в точной таблице `REASON_KEYS`. `localizeReason()`
дополнен шаблонами для ширины прохода (`reasonNoReachWidth`, `{width}`) и процента навеса
для fair play (`reasonFairPlay`, `{pct}`); ключи переведены на RU/BE/EN. Воспроизведён ход
`26f11i12` со доски Snap115: бот теперь пишет «По правилу 05 фигуру нельзя развернуть на
месте установки: нужен свободный карман на ячейку больше её длинной стороны; проход шириной
2 кл. сюда не подходит…». Формулировка уточнена после замечания Сергея: отказ был верным,
расплывчатым был именно текст. Тесты локализации и сквозной ответ бота добавлены. Обновлён
`PUZZLESTOW_BOT_INTERFACE.md`. Требуется redeploy `telegram-webhook`.

**Сессия 2026-12-13 (Telegram-бот, финал по пасу).** По Snap116: бот не нашёл места
для заказанной F24, корректно сдался, но финал показал «🏁 моя победа · 0:0».
Причины: в `bot/handlers.ts:finishGameMessages()` дефолт победителя был `opp`,
а в `bot/game.ts` пас вообще не менял счёт. По канону сайта пас стороны отдаёт
сопернику 5 очков; добавлены `botPasses()` / обновлённый `playerPasses()`, пас бота
в `enginePlaces()` и страховка в handlers. Теперь финал — «Ваша победа · 5:0»
(для Snap116), а пас игрока симметрично даёт «Моя победа · <счёт>:5». Строки
`resultYouWin`/`resultYouLose` и `botPass` переведены в прямую форму («Ваша победа» /
«Моя победа», RU/BE/EN). Тесты: движковый пас, идемпотентность, симметрия паса игрока
и текст финальной карточки. Обновлён `PUZZLESTOW_BOT_INTERFACE.md`. Требуется redeploy
`telegram-webhook`.

**Фиксация версии 2026-12-13 (полная проверенная партия в Telegram).** Партия от Snap113
до Snap116 пройдена в `@puzzlestow_bot` целиком и принята Сергеем. В `main` зафиксирован
набор правок: общий движок правил 04/05 (`src/engine/rules.ts`, регрессия F05@D14-H14),
контекстные подсказки при неверном вводе номера и нотации, точные локализованные причины
отказов (включая правило 05 про разворот), «мёртвые» клетки и фирменные шрифты PNG-карточек,
строгая проверка заказа и уважительный тон, а также корректный финал по пасу с очками 5
(«Ваша победа · 5:0» в проверенной партии). Документация: `PUZZLESTOW_STATE.md`,
`docs/telegram/PUZZLESTOW_BOT_INTERFACE.md` (версия 1.1), `docs/WHATS_NEW.md`.
Проверки перед фиксацией: tsc, ESLint, `npm test` 314/314 (42 файла), production build.
Коммиты 0765e8e…8f6538b запушены в `origin/main` по явной просьбе. Оформлен релиз
**v1.1.1** (тег `v1.1.1`, артефакт `puzzlestow-v1.1.1-dist.zip`); выкладку на FTP Сергей
делает вручную. Для бота требуется деплой `telegram-webhook` с этой версией — код
в репозитории уже готов.

**Telegram: чистое начало партии и ход под контейнерами (2026-12-14).** `/play` во время
активной партии больше не спрашивает «продолжить или заново»: он удаляет весь визуал старой
партии (три PNG, виджет, rich/text-карточку, сетку заказа, панель груза, транзиентные
сообщения) и начинает новую. Продолжить начатую партию можно текстом `/resume` (добавлен
в `/help` и callbacks). Монетка формулируется прямо по делу: «Вы запрашиваете груз первым» /
«Я запрашиваю груз первым», без непонятного «входите». Ход бота (`F22 разместил как 22C10B12`)
и счёт теперь идут **в caption под контейнерами**, а не отдельным сообщением внизу чата —
скроллить не надо, картинка и текст меняются на месте. Счёт пишется без подписей «Вы/бот»
(`Счёт: 0 : 0.`), пустое «Ваш ход: разместите .» заменено на «Ваш ход.». Новое поле сессии
`lastMoveNote` переносится через JSONB store. Тесты обновлены: `/play` чистит старые фото,
`/resume` работает текстом, ход виден в caption, формулировки монетки и счёта. Проверки:
`tsc`, ESLint, `npm test` 351/351 (47 файлов), production build. Требуется redeploy
`telegram-webhook`; без пуша.

**Telegram: приоритет — PvP (2026-12-14).** По открытым вопросам `PUZZLESTOW_BOT_INTERFACE.md`
зафиксировано: (2) фишка и приоритет Telegram-направления — партия с другим пользователем
Telegram; недельный рейтинг среди друзей держим в уме, но он не приоритет; (4) текущий
визуал устраивает, заказ фирменных ассетов на паузе; (3) «Разбор» и (5) «Групповая партия /
Mini App» получили развёрнутое описание в §13 документа — решения по ним ещё не приняты.
Это только фиксация решений/контекста, код не менялся.

**Telegram: решения по разборам и Mini App PvP (2026-12-14).** Разборы делаем интеграцией
с сайтом: (1) Sandbox — разбираем только свои ходы, историю можно менять уже сейчас через
«Играть ходами» (`freeFrames`/`freeIndex`); (2) Practice — меняем историю партии с ботом с
определённого хода, менее гибко, чем в песочнице, но соперник может походить иначе (движок
пересчитывает ответы с выбранного хода), тогда как в песочнице порядок запросов фигур не
меняется. Mini App принят к реализации как игра между двумя пользователями Telegram +
возможные зрители (общее поле, ходы по очереди через серверный движок, зрители read-only).
Нужны серверные сессии/turn-taking, приглашение и канал наблюдателей. Код ещё не менялся;
решения зафиксированы в `docs/telegram/PUZZLESTOW_BOT_INTERFACE.md` §13 и дорожной карте.

**Промежуточная и конечная запись ходов для восстановления и разбора (2026-12-23).** По просьбе Сергея добавлена запись ходов для **обеих** партий (PvP Mini App и с ботом), выдаётся **и файлом, и автосохранением**. Новый канонический конвертер `src/lib/matchlog/pvpReview.ts` (`buildPvpReviewBundle`) переводит лог ходов `tg-pvp` в `puzzlestow-match-bundle` (self=A, opponent=B, только `valid`/`sealed_exit_loss`, без `pending_fair_play`/`rejected`), совместимый с загрузкой на сайте (Practice → «Загрузить партию для разбора…»: просмотр, продолжение, замена ходов). В `supabase/functions/tg-pvp/logic.ts` `buildSnapshot` теперь встраивает `review_bundle` в `games.state_snapshot`, в `index.ts` добавлен action `review` (для игроков и зрителей). В Mini App `src/MiniAppPvp.tsx` + `src/lib/pvp.ts` (`downloadPvpReview`) — кнопка «Скачать запись партии» и подсказка; в `src/lib/i18n.ts` добавлены RU/BY строки. Бот: `/review` работает и по ходу партии, и в финале, финальная карточка «Разбор» выдаёт тот же бандл (`bot/handlers.ts`, `bot/i18n.ts`). Регрессия: `tests/unit/pvp.review.test.ts` (3/3), обновлены `miniapp-pvp.component.test.tsx`, `bot.review.test.ts`, `rules.delivery.test.ts`, `tg-pvp-logic.test.ts`; проверки 5 наборов 128/128, `tsc`, ESLint, `npm run build` чисто. Задеплоены `tg-pvp` (v5, с ассетами matchlog) и `telegram-webhook` (v47). Живой клиент: точечный патч `/assets/index-D1A61-mI.js` (добавлены `psDownloadReview`, кнопка `pvp-download-review` и подсказка) и `/assets/palette-DiQxFY3x.js` (i18n); допущенная на первом проходе ошибка скобки (`SyntaxError: Unexpected token '}'`) исправлена одним символом, `node --check` и рендер сайта/Mini App проверены. Live `tg-pvp` action `review` проверен на реальной 49-ходовой партии `SUKZ43`: валидный бандл 24 self + 25 opponent ходов.

**Main Mini App включён (2026-12-23).** Сергей настроил в `@BotFather`: `/newapp` с short_name `puzzlestow_pvp` (прямая ссылка `t.me/puzzlestow_bot/puzzlestow_pvp`) и `/mybots → @puzzlestow_bot → Bot Settings → Configure Mini App → Enable Mini App` с URL `https://www.puzzlestow.com/tg-pvp`. Живой `getMe.has_main_web_app = true` (ранее `false`), что снимает блокер прямых приглашений: `https://t.me/puzzlestow_bot?startapp=SUKZ43` теперь открывает Mini App напрямую, передавая код в `start_param` / `tgWebAppStartParam`. Формат `pvpShareLink()` в `src/lib/pvp.ts` и разбор `start_param` в клиенте/сервере уже совпадают с каноном — правок кода не потребовалось. `getChatMenuButton` остаётся `commands` (меню-кнопка не обязательна: `/pvp` и инвайт-кнопка открывают Mini App через `web_app`).

**Подсветка установленной фигуры при наведении на строку истории ходов (2026-12-23).** По просьбе Сергея «при наведении в истории ходов (logs) подсвечивать установленную фигуру в контейнере. реализовать везде, где есть логи». `ContainerGrid` (`src/components/GameBoard.tsx`) получил внешний проп `highlightPiece?: { cells: Cells; dotIdx?: number[] }`: совпадение по отсортированному ключу отпечатка (`r,c|...`), подсвечиваемые ячейки рендерятся `<rect data-testid="piece-highlight">` cyan + точки опоры. Подключено во всех поверхностях с логами: `src/MiniAppPvp.tsx` (`pvp-moves`, `hoverLogSeq`/`hoverLogPiece` — без `useMemo` после ранних return, по правилу хуков), `src/pages/GameWorkbench.tsx` (`ReviewView` `review-moves` через `hoverMoveIndex`; основной `LOG` через `hoverLogId`, `pushLog` сохраняет `cells`/`side`, `logPlacement` передаёт метаданные), `src/pages/SandboxPage.tsx` (`HISTORY` — добавлен навесной список ходов `free-history-move-*` рядом с `<select>`, т.к. hover по `<option>` ненадёжен; `highlightPiece` берёт последнюю фигуру кадра). Регрессия: добавлены hover-проверки в `miniapp-pvp.component.test.tsx`, `practice.review.test.tsx`, `sandbox.session.test.tsx`, `gameworkbench.flow.test.tsx` — 5 наборов 29/29, `tsc`, ESLint, `npm run build` чисто. Живой клиент точечно пропатчен: `/assets/index-D1A61-mI.js` (ContainerGrid + MiniAppPvp), `/assets/MatchPages-gJp3Qc4b.js` (GameWorkbench), `/assets/SandboxPage-DTkVYQWf.js` (HISTORY); все три `node --check` и побайтовое совпадение с локальными patched-файлами, рендер сайта и `/tg-pvp?lang=ru` проверены.

**Аватар, ник, квалификация и PvP W/L в Mini App PvP и Dev/Test (2026-12-23).** По просьбе Сергея «надо аватары соперников добавить, nickname, квалификацию и статистику игр (выиграно, проиграно) как в тест дев»; область — **Mini App PvP + Dev/Test**, статистика W/L — **только решившиеся `tg_pvp`-партии**. `ScorePanelIdentity` (`src/lib/playerIdentity.ts`) расширен полями `qualification`, `wins`, `losses`; новый чистый Deno-совместимый хелпер `src/lib/pvpStats.ts` (`pvpRecordFromGames`) считает W/L по `winner_side` и месту игрока (`player_a_id`/`player_b_id`), игнорируя ничьи и `null`. `src/components/GameBoard.tsx`: `ScoreAvatar` + `ScoreIdentity` (аватар из `byteaHexToDataUrl` или силуэт, ник, бейдж квалификации из `TIERS` с `data-testid="identity-qualification-*"`, счёт `W x · L y` с `data-testid="identity-record-*"` и переведённым тултипом `Wins`/`Losses`); `ScorePanel` принимает `identity` и `compactIdentity` (104 px в Mini App, 126 px в Dev/Test). Сервер `supabase/functions/tg-pvp/index.ts`: `PlayerInfo` расширен, `loadPlayers` читает `users` (+ `avatar`, `game_qualification`) и считает W/L через `pvpRecordFromGames`; `PvpPlayerInfo` (`src/lib/pvp.ts`) и `renderBoard` (`src/MiniAppPvp.tsx`) передают `identity` + `compactIdentity`. Dev/Test `GameWorkbench.tsx`: `pvpRecord` подгружается двумя простыми `.eq()`-запросами (`player_a_id`, `player_b_id`), `youIdentity` получает квалификацию/W/L, бот — `PuzzleStow Bot` + `/bot-avatar.jpg`. i18n: добавлены `Wins`/`Losses` (RU/BY). Регрессия: `tests/unit/pvp.stats.test.ts` (2/2), обновлены `miniapp-pvp.component.test.tsx` (18/18) и `devtest.scorepanel.test.tsx` (3/3); полный прогон 64 файла 488/488, `tsc`, ESLint, `npm run build` чисто. Задеплоен `tg-pvp` v6. Живой клиент точечно пропатчен через `mcp__ftp-server__edit-file`: `/assets/index-D1A61-mI.js` (`gt`=ScorePanel с идентичностью, `be`→передача `identity` из `d.players[e]`), `/assets/MatchPages-gJp3Qc4b.js` (`_n`=GameWorkbench: загрузка профиля + PvP W/L, `psYouIdentity`/`psBotIdentity` для всех 4 панелей), `/assets/palette-DiQxFY3x.js` (`Wins`/`Losses`). Все три `node --check` OK, рендер `/` и `/tg-pvp?lang=ru` проверен.

*Обновлять при каждом существенном изменении состояния; менять дату в шапке, не имя файла.*
