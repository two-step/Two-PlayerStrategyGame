// i18n — TO_DO item 28 (номер сверен по TO_DO.docx): локализовать сайт, добавить
// белорусский язык и стартовать с него, определять страну локации и спрашивать,
// изменить ли язык просмотра.
//
// Purpose: site localization infrastructure. Belarusian is the DEFAULT starting
// language; IP-geolocation drives a one-time "switch language?" question rendered
// by App.tsx (LanguageGateModal) via I18nContext.
//
// Design invariants:
// - Dictionary keys are the ENGLISH SOURCE STRINGS as they appear in App.tsx
//   (matching apostrophes/quotes exactly). EN needs no dictionary: translate()
//   falls back to the key itself. A missing RU/BY entry degrades to the English
//   key — never throws, never blanks the UI.
// - rules.ts (regression-gated engine file) is NOT touched: engine messages are
//   translated at display time by looking them up in the same dictionary.
// - Style: functions only, no classes, no default exports, no enum (AGENTS.md §5).

/** Available viewing languages, display names in their own language. */
export const LANGS = { EN: "English", RU: "Русский", BY: "Беларуская" } as const

/** Union of supported language codes. */
export type Lang = keyof typeof LANGS

/** TO_DO 28: the site starts in Belarusian regardless of the browser locale. */
export const DEFAULT_LANG: Lang = "BY"

/** localStorage key for the visitor's chosen viewing language. */
export const LANG_STORAGE_KEY = "ps_lang"

/** localStorage key marking that the "change language?" question was answered. */
export const GEO_PROMPT_STORAGE_KEY = "ps_geo_prompt"

/**
 * IP-geolocation endpoint returning `country_code` (e.g. "BY", "RU").
 * Preconditions: free, CORS-open JSON endpoint; overridable via VITE_GEO_URL.
 * Postconditions: a single GET; failures never propagate (see detectCountryCode).
 */
export const GEO_URL: string = import.meta.env.VITE_GEO_URL ?? "https://ipapi.co/json/"

/** Abort budget for the geolocation request, ms. */
export const GEO_TIMEOUT_MS = 5000

/** Country code → suggested viewing language. Anything unmapped suggests EN. */
export const COUNTRY_TO_LANG: Record<string, Lang> = { BY: "BY", RU: "RU" }

// ── Dictionary ───────────────────────────────────────────────────────────────

type Dict = Record<string, { ru: string; be: string }>

/** Core UI: nav, footer, buttons, shared words, engine-reason display strings. */
const COMMON: Dict = {
  "Play": { ru: "Играть", be: "Гуляць" },
  "Loading PuzzleStow…": { ru: "Загружаем PuzzleStow…", be: "Загружаем PuzzleStow…" },
  "Sign in for rated play": { ru: "Войдите для рейтинговой игры", be: "Увайдзіце для рэйтынгавай гульні" },
  "Sign in required": { ru: "Требуется вход", be: "Патрэбны ўваход" },
  "RATED PLAY": { ru: "РЕЙТИНГОВАЯ ИГРА", be: "РЭЙТЫНГАВАЯ ГУЛЬНЯ" },
  "Rated matches are scheduled by a real opponent and the server. This page shows the frozen workbench while there is no game to join.":
    { ru: "Рейтинговые матчи назначаются реальным соперником и сервером. Пока играть не с кем, на странице показан замороженный рабочий стол.", be: "Рэйтынгавыя матчы прызначаюцца рэальным сапернікам і серверам. Пакуль гуляць няма з кім, на старонцы паказаны замарожаны працоўны стол." },
  "Accepted": { ru: "Принято", be: "Прынята" },
  "Viewing the frozen workbench.": { ru: "Просмотр замороженного рабочего стола.", be: "Прагляд замарожанага працоўнага стала." },
  "Figures": { ru: "Фигуры", be: "Фігуры" },
  "Rules": { ru: "Правила", be: "Правілы" },
  "Lore": { ru: "Легенда", be: "Легенда" },
  "Print & Play": { ru: "Печать и игра", be: "Друк і гра" },
  "Profile": { ru: "Профиль", be: "Профіль" },
  "Admin": { ru: "Админ", be: "Адмін" },
  "Sign In": { ru: "Вход", be: "Уваход" },
  "Sign In / Sign Up": { ru: "Вход / Регистрация", be: "Уваход / Рэгістрацыя" },
  "Feedback": { ru: "Обратная связь", be: "Зваротная сувязь" },
  "Send us feedback": { ru: "Написать нам", be: "Напісаць нам" },
  "PuzzleStow feedback": { ru: "Отзыв о PuzzleStow", be: "Водгук пра PuzzleStow" },
  "Sign out": { ru: "Выйти", be: "Выйсці" },
  "Music on": { ru: "Музыка включена", be: "Музыка ўключана" },
  "Music off": { ru: "Музыка выключена", be: "Музыка выключана" },
  "News": { ru: "Новости", be: "Навіны" },
  "MUSIC TRACKS": { ru: "МУЗЫКАЛЬНЫЕ ТРЕКИ", be: "МУЗЫЧНЫЯ ТРЭКІ" },
  "Click a page to pick its track in a popup. Pages without a choice play the bundled PuzzleStow theme. Read live by the public player.": { ru: "Кликните на страницу — в попапе выберете её трек. Страницы без выбора играют встроенную тему PuzzleStow. Читается публичным плеером напрямую.", be: "Націсніце на старонку — у папапе абярыце яе трэк. Старонкі без выбару граюць убудаваную тэму PuzzleStow. Чытаецца публічным плэерам непасрэдна." },
  "TRACK LIBRARY": { ru: "БИБЛИОТЕКА ТРЕКОВ", be: "БІБЛІЯТЭКА ТРЭКАЎ" },
  "plays on": { ru: "играет на", be: "грае на" },
  "no URL — track cannot play": { ru: "нет URL — трек не может играть", be: "няма URL — трэк не можа граць" },
  "No tracks yet — the bundled themes play.": { ru: "Треков пока нет — играют встроенные темы.", be: "Трэкаў пакуль няма — граюць убудаваныя тэмы." },
  "PuzzleStow (bundled)": { ru: "PuzzleStow (встроенная)", be: "PuzzleStow (убудаваная)" },
  "audio URL (https://… or /music/file.mp3 served from /public)": { ru: "аудио URL (https://… или /music/file.mp3 из /public)", be: "аўдыё URL (https://… або /music/file.mp3 з /public)" },
  "TRACK FOR": { ru: "ТРЕК ДЛЯ", be: "ТРЭК ДЛЯ" },
  "ENV VARIABLES": { ru: "ENV-ПЕРЕМЕННЫЕ", be: "ENV-ЗМЕННЫЯ" },
  "Stored in .env.local (gitignored), documented in .env.example, inlined by Vite at build time. Secrets must stay out of the database; admin-tunable runtime values belong to CONFIG VARIABLES above.": { ru: "Хранятся в .env.local (в gitignore), задокументированы в .env.example, вшиваются Vite при сборке. Секреты не должны попадать в базу;-admin-настраиваемые значения — в CONFIG VARIABLES выше.", be: "Захоўваюцца ў .env.local (у gitignore), задакументаваны ў .env.example, упісваюцца Vite пры зборцы. Сакрэты не павінны трапляць у базу; admin-наладжвальныя значэнні — у CONFIG VARIABLES вышэй." },
  "required": { ru: "обязательная", be: "абавязковая" },
  "optional": { ru: "опциональная", be: "неабавязковая" },
  "custom": { ru: "своя", be: "свая" },
  "configured ✓": { ru: "задана ✓", be: "задана ✓" },
  "NOT SET": { ru: "НЕ ЗАДАНА", be: "НЕ ЗАДАНА" },
  ...(import.meta.env.DEV ? { "Dev/test environment (TO_DO item 6)": { ru: "Дев/тестовая среда (пункт TO_DO 6)", be: "Дэв/тэставае асяроддзе (пункт TO_DO 6)" } } : {}),
  "row": { ru: "ряд", be: "радок" },
  "column": { ru: "столбец", be: "калонка" },
  "cell": { ru: "клетка", be: "клетка" },
  "cells": { ru: "клеток", be: "клетак" },
  "TRAINING VIEW": { ru: "ТРЕНИРОВОЧНЫЙ ВИД", be: "ТРЭНІРОВАНЧЫ ВЫГЛЯД" },
  "Email confirmed — you are now signed in.": { ru: "Почта подтверждена — вы уже вошли.", be: "Пошта пацверджана — вы ўжо ўвайшлі." },
  "Email address confirmed.": { ru: "Адрес почты подтверждён.", be: "Адрас пошты пацверджаны." },
  // Engine (rules.ts) reason strings — translated at display time only.
  "Placement goes outside the container": { ru: "Установка выходит за пределы контейнера", be: "Устаноўка выходзіць за межы кантэйнера" },
  "Cell already occupied": { ru: "Клетка уже занята", be: "Клетка ўжо занята" },
  "Notation does not match this figure’s reference dots": { ru: "Нотация не совпадает с опорными точками этой фигуры", be: "Натацыя не супадае з апорнымі кропкамі гэтай фігуры" },
  "No support — this placement doesn’t rest on the floor or on any existing piece anywhere": { ru: "Нет опоры — установка не опирается ни на пол, ни на какую-либо установленную фигуру", be: "Няма опоры — устаноўка не абапіраецца ні на падлогу, ні на якую-небудзь усталяваную фігуру" },
  "Cargo can’t reach this spot — a step taller than 3 cells blocks the path from the entrance (build an intermediate step first)": { ru: "Груз не может добраться до этого места — ступень выше 3 клеток перекрывает путь от входа (сначала нарастите промежуточную ступень)", be: "Груз не можа дабрацца да гэтага месца — прыступка вышэй за 3 клеткі перакрывае шлях ад уваходу (спачатку нарасціце прамежкавую прыступку)" },
  "Point {point} is outside the {rows}-row container": { ru: "Точка {point} вне контейнера из {rows} рядов", be: "Кропка {point} па-за кантэйнерам з {rows} радкоў" },
}

/** Home page (hero, sections, FAQ, footer) + TIERS descriptions. */
const HOME: Dict = {
  "TWO-PLAYER STRATEGY · PERFECT INFORMATION": { ru: "СТРАТЕГИЯ НА ДВОИХ · ПОЛНАЯ ИНФОРМАЦИЯ", be: "СТРАТЭГІЯ НА ДВОИХ · ПОЎНАЯ ІНФАРМАЦЫЯ" },
  "You don't choose": { ru: "Вы не выбираете", be: "Вы не выбіраеце" },
  "your cargo.": { ru: "свой груз.", be: "свой груз." },
  "Your opponent does.": { ru: "Это делает ваш соперник.", be: "Гэта робіць ваш сапернік." },
  "PuzzleStow is a strategy game of perfect information. 27 fixed figures, sizes 1 to 7 cells. A 15×10 container. Your opponent selects which piece you must place next.":
    { ru: "PuzzleStow — стратегия с полной информацией. 27 фиксированных фигур размером от 1 до 7 клеток. Контейнер 15×10. Соперник выбирает, какую фигуру вам предстоит установить следующей.", be: "PuzzleStow — стратэгія з поўнай інфармацыяй. 27 фіксаваных фігур памерам ад 1 да 7 клетак. Кантэйнер 15×10. Сапернік выбірае, якую фігуру вам трэба ўсталяваць наступнай." },
  "Play Rated": { ru: "Рейтинговая игра", be: "Рэйтынгавая гульня" },
  "Practice": { ru: "Тренировка", be: "Трэніроўка" },
  "Sandbox": { ru: "Песочница", be: "Пясочніца" },
  "SAMPLE MOVE NOTATION": { ru: "ПРИМЕР НОТАЦИИ ХОДА", be: "ПРЫКЛАД НАТАЦЫІ ХОДУ" },
  "figure 7, placed B9→C10": { ru: "фигура 7, установлена B9→C10", be: "фігура 7, усталявана B9→C10" },
  "CONTAINER 15×11 — TRAINING VIEW": { ru: "КОНТЕЙНЕР 15×11 — ТРЕНИРОВОЧНЫЙ ВИД", be: "КАНТЭЙНЕР 15×11 — ТРЭНІРОВАНЧЫ ВЫГЛЯД" },
  "Row A closed": { ru: "Ряд A закрыт", be: "Радок A зачынены" },
  "Placed": { ru: "Установлено", be: "Усталявана" },
  "Entry A0": { ru: "Вход A0", be: "Уваход A0" },
  "This extra row is yours while you're learning to stack. Once you've got it, you'll play on 15×10 like everyone else — and this line becomes the ceiling.":
    { ru: "Этот дополнительный ряд — ваш, пока вы учитесь укладке. Освоите — перейдёте на 15×10, как все, и эта линия станет потолком.", be: "Гэты дадатковы радок — ваш, пакуль вучыцеся ўкладцы. Асвоіце — пераідзеце на 15×10, як усе, і гэтая лінія стане столлю." },
  "INCOMING": { ru: "ВХОДЯЩИЙ", be: "УВАХОДНЫ" },
  "F14 — chosen by opponent": { ru: "F14 — выбрана соперником", be: "F14 — выбрана сапернікам" },
  "WHAT MAKES IT DIFFERENT": { ru: "ЧЕМ ЭТО ОТЛИЧАЕТСЯ", be: "ЧЫМ ГЭТА АДРОЗНІВАЕЦЦА" },
  "Strategy. Geometry. Honest play.": { ru: "Стратегия. Геометрия. Честная игра.", be: "Стратэгія. Геаметрыя. Шчырая гульня." },
  "Most games let you choose your own moves. PuzzleStow inverts this — your opponent selects the piece that enters your container, and you must place it legally. Perfect information means both players see everything. No fog of war. No luck. Only geometry and foresight.":
    { ru: "В большинстве игр вы выбираете свои ходы сами. PuzzleStow переворачивает это — соперник выбирает фигуру, которая входит в ваш контейнер, а установить её по правилам должны вы. Полная информация: оба игрока видят всё. Ни тумана войны, ни удачи. Только геометрия и предвидение.", be: "У большасці гульняў вы выбіраеце свае хады самі. PuzzleStow перагортвае гэта — сапернік выбірае фігуру, якая ўваходзіць у ваш кантэйнер, а ўсталяваць яе па правілах павінны вы. Поўная інфармацыя: абодва гульцы бачаць усё. Ні туману вайны, ні ўдачы. Толькі геаметрыя і прадбачанне." },
  "HOW IT WORKS": { ru: "КАК ЭТО РАБОТАЕТ", be: "ЯК ГЭТА ПРАЦУЕ" },
  "Four rules govern every move": { ru: "Каждый ход определяют четыре правила", be: "Кожны ход вызначаюць чатыры правілы" },
  "Support": { ru: "Опора", be: "Апора" },
  "Steps": { ru: "Ступени", be: "Прыступкі" },
  "Overhang": { ru: "Навес", be: "Навес" },
  "Return Path": { ru: "Путь назад", be: "Шлях назад" },
  "No piece may float. It must rest on base row A or on an already-placed piece.": { ru: "Ни одна фигура не может висеть в воздухе. Она должна опираться на нижний ряд A или на уже установленную фигуру.", be: "Ні адна фігура не можа вісець у паветры. Яна павінна абапірацца на ніжні радок A або на ўжо ўсталяваную фігуру." },
  "Height difference between adjacent columns must not exceed 3 cells.": { ru: "Разница высот соседних столбцов не должна превышать 3 клеток.", be: "Розніца вышынь суседніх калонак не павінна перавышаць 3 клетак." },
  "More than half of a piece's contact footprint may not hang unsupported after placement. Each side of the support is judged separately — equal overhangs on opposite sides are legal. Beyond the threshold the bilateral fair-play exception is required.": { ru: "По умолчанию более половины опорного контура фигуры не может висеть без опоры после установки. Каждая сторона опоры считается отдельно — равные навесы с разных сторон легитимны. Превышение порога требует двустороннего согласия — fair play.", be: "Па змаўчанні больш за палову апорнага контуру фігуры не можа вісець без апоры пасля ўстаноўкі. Кожны бок апоры лічыцца асобна — роўныя навесы з розных бакоў легітымныя. Перавышэнне парога патрабуе двухбаковай згоды — fair play." },
  "After placing a piece, a passable path back to exit A0 must remain open.": { ru: "После установки фигуры проходимый путь обратно к выходу A0 должен оставаться открытым.", be: "Пасля ўстаноўкі фігуры праходны шлях назад да выхаду A0 павінен заставацца адкрытым." },
  "FIGURE CATALOG": { ru: "КАТАЛОГ ФИГУР", be: "КАТАЛОГ ФІГУР" },
  "27 distinct figures": { ru: "27 разных фигур", be: "27 розных фігур" },
  "Sizes 1 to 7 cells — each with up to 4 orientations.": { ru: "Размеры от 1 до 7 клеток — до 4 ориентаций у каждой.", be: "Памеры ад 1 да 7 клетак — да 4 арыентацый у кожнай." },
  "View all 27 →": { ru: "Все 27 →", be: "Усе 27 →" },
  "QUALIFICATION": { ru: "КВАЛИФИКАЦИЯ", be: "КВАЛІФІКАЦЫЯ" },
  "The Lodar Path": { ru: "Путь Лодара", be: "Шлях Лодара" },
  "Seven tiers of verified ability, earned through rated play alone. No shortcuts, no purchases, no hint engines.": { ru: "Сем ступеней подтверждённого мастерства, которые зарабатываются только рейтинговыми партиями. Без обходных путей, без покупок, без подсказок от движков.", be: "Сем прыступак пацверджанага майстэрства, якія зарабляюцца толькі рэйтынгавымі партыямі. Без абыходных шляхоў, без пакупак, без падказак ад рухавікоў." },
  "Entry level. Learning the rules and all 27 figures.": { ru: "Начальный уровень. Изучение правил и всех 27 фигур.", be: "Пачатковы ўзровень. Вывучэнне правіл і ўсіх 27 фігур." },
  "Understands basic placement and support rules.": { ru: "Понимает базовые правила установки и опоры.", be: "Разумее базавыя правілы ўстаноўкі і опоры." },
  "Applies overhang and step rules. May create leagues.": { ru: "Применяет правила навеса и ступеней. Может создавать лиги.", be: "Прымяняе правілы навеса і прыступак. Можа ствараць лігі." },
  "Reads opponent strategy. Consistent path management.": { ru: "Читает стратегию соперника. Постоянный контроль проходимости.", be: "Чытае стратэгію саперніка. Пастаянны кантроль праходнасці." },
  "Exploits row-closure combinations. Tournament-ready.": { ru: "Использует комбинации закрытия рядов. Готов к турнирам.", be: "Выкарыстоўвае камбінацыі зачынення радкоў. Гатовы да турніраў." },
  "Top 5% of rated players.": { ru: "Топ-5% рейтинговых игроков.", be: "Топ-5% рэйтынгавых гульцоў." },
  "Highest tier. Consulting and Judge roles on PairSec.": { ru: "Высшая ступень. Роли консультанта и Judge на PairSec.", be: "Найвышэйшая прыступка. Ролі кансультанта і Judge на PairSec." },
  "Qualification is your real level of thinking —": { ru: "Квалификация — это ваш реальный уровень мышления —", be: "Кваліфікацыя — гэта ваш рэальны ўзровень мыслення —" },
  "not access to a hint.": { ru: "а не доступ к подсказке.", be: "а не доступ да падказкі." },
  "There is no AI move-advisor in rated play. Not free. Not premium. Not ever. Practice and Sandbox modes offer a built-in algorithmic engine opponent for unrated training only, and are clearly separated from the rated experience at all times.":
    { ru: "В рейтинговых партиях нет ИИ-советника по ходам. Ни бесплатно, ни за деньги. Никогда. Тренировка и Песочница дают встроенного алгоритмического соперника только для нерейтингового обучения и всегда чётко отделены от рейтингового опыта.", be: "У рэйтынгавых партыях няма ІІ-саветніка па ходах. Ні бясплатна, ні за грошы. Ніколі. Трэніроўка і Пясочніца даюць убудаванага алгарытмічнага саперніка толькі для нерэйтынгавага навучання і заўсёды выразна аддзелены ад рэйтынгавага досведу." },
  "If you come from chess or Go and are tired of engine-assisted ratings, PuzzleStow is built for you.": { ru: "Если вы пришли из шахмат или го и устали от рейтингов с движковыми подсказками — PuzzleStow создан для вас.", be: "Калі вы прыйшлі з шахмат ці го і стаміліся ад рэйтынгаў з рухавіковымі падказкамі — PuzzleStow створаны для вас." },
  "GAME MODES": { ru: "РЕЖИМЫ ИГРЫ", be: "РЭЖЫМЫ ГУЛЬНІ" },
  "Three ways to play": { ru: "Три способа играть", be: "Тры спосабы гуляць" },
  "Rated Play": { ru: "Рейтинговая игра", be: "Рэйтынгавая гульня" },
  "TOURNAMENT": { ru: "ТУРНИРНЫЙ", be: "ТУРНІРНЫ" },
  "Affects rating": { ru: "Влияет на рейтинг", be: "Уплывае на рэйтынг" },
  "Two players on a 15×10 container (rows A–J). Your opponent picks your piece. Server-confirmed rules. Results affect your Lodar qualification.": { ru: "Два игрока на контейнере 15×10 (ряды A–J). Соперник выбирает ваши фигуры. Правила подтверждает сервер. Результаты влияют на вашу квалификацию Лодара.", be: "Два гульцы на кантэйнеры 15×10 (рады A–J). Сапернік выбірае вашы фігуры. Правілы пацвярджае сервер. Вынікі ўплываюць на вашу кваліфікацыю Лодара." },
  "ENGINE MATCH — UNRATED — built-in opponent on the local rules engine; server matches arrive with the multiplayer milestone.": { ru: "ПАРТИЯ ПРОТИВ ДВИЖКА — БЕЗ РЕЙТИНГА — встроенный соперник на локальном движке правил; серверные партии появятся на этапе мультиплеера.", be: "ПАРТЫЯ ПРОТЫ РУХАВИКА — БЕЗ РЭЙТЫНГУ — убудаваны сапернік на лакальным рухавіку правіл; серверныя партыі з'явяцца на этапе мультыплэера." },
  "RATED MATCHES — played against real people; matches are scheduled by the server and affect your Lodar qualification.": { ru: "РЕЙТИНГОВЫЕ ПАРТИИ — против реальных людей; матчи назначает сервер, результаты влияют на квалификацию Лодара.", be: "РЭЙТЫНГАВЫЯ ПАРТЫІ — супраць жывых людзей; матчы прызначае сервер, вынікі ўплываюць на кваліфікацыю Лодара." },
  "You have no scheduled games.": { ru: "У вас нет запланированных игр.", be: "У вас няма запланаваных гульняў." },
  "Sign in to play rated matches": { ru: "Войдите, чтобы играть рейтинговые партии", be: "Увайдзіце, каб гуляць рэйтынгавыя партыі" },
  "Rated matches are played against real people and scheduled by the server — sign in to get on the ladder.": { ru: "Рейтинговые партии — против реальных людей, по расписанию сервера. Войдите, чтобы попасть на лестницу квалификаций.", be: "Рэйтынгавыя партыі — супраць жывых людзей, па раскладзе сервера. Увайдзіце, каб трапіць на лесвіцу кваліфікацый." },
  "Real opponents: every rated match affects your Lodar qualification": { ru: "Реальные соперники: каждая рейтинговая партия влияет на вашу квалификацию Лодара", be: "Жывыя сапернікі: кожная рэйтынгавая партыя ўплывае на вашу кваліфікацыю Лодара" },
  "Matches are scheduled by the server; your record and rating are kept": { ru: "Матчи назначает сервер; история партий и рейтинг сохраняются", be: "Матчы прызначае сервер; гісторыя партый і рэйтынг захоўваюцца" },
  "Fixed for this mode.": { ru: "Зафиксировано для этого режима.", be: "Зафіксавана для гэтага рэжыму." },
  "Fixed for this mode — qualification plays out on the server in rated matches.": { ru: "Зафиксировано для этого режима — квалификация играет на сервере в рейтинговых партиях.", be: "Зафіксавана для гэтага рэжыму — кваліфікацыя гуляецца на сервере ў рэйтынгавых партыях." },
  "UNRATED": { ru: "НЕРЕЙТИНГОВЫЙ", be: "НЕРЭЙТЫНГАВЫ" },
  "No rating effect": { ru: "Не влияет на рейтинг", be: "Не ўплывае на рэйтынг" },
  "Play against the built-in engine opponent on a 15×10 container, mirroring the real game mechanic. Unrated — results do not affect qualification.": { ru: "Самостоятельная тренировка: сам себе выбираешь фигуры и укладываешь их по полным правилам. Без соперника и рейтинга.", be: "Самастойная трэніроўка: сам сабе выбіраеш фігуры і ўкладваеш іх па поўных правілах. Без саперніка і рэйтынгу." },
  "FREE": { ru: "СВОБОДНЫЙ", be: "ВОЛЬНЫ" },
  "Free placement on the 15×11 training container (rows A–K). Toggle rule highlights independently. The bold J/K line marks the competitive ceiling.": { ru: "Свободная установка на тренировочном контейнере 15×11 (ряды A–K). Подсветка каждого правила включается отдельно. Жирная линия J/K отмечает потолок соревновательной игры.", be: "Вольная ўстаноўка на трэніровачным кантэйнеры 15×11 (рады A–K). Падсветка кожнага правілы ўключаецца асобна. Тлустая лінія J/K пазначае столю спаборніцкай гульні." },
  "15×11 + J/K line": { ru: "15×11 + линия J/K", be: "15×11 + лінія J/K" },
  "Enter →": { ru: "Войти →", be: "Увайсці →" },
  "FROM THE GAME TO REAL WORK": { ru: "ОТ ИГРЫ К РЕАЛЬНОЙ РАБОТЕ", be: "АД ГУЛЬНІ ДА РЭАЛЬНАЙ ПРАЦЫ" },
  "Your loader persona connects to PairSec": { ru: "Ваш образ грузчика связан с PairSec", be: "Ваш вобраз грузчыка звязаны з PairSec" },
  "The in-game “loader / грузчик” identity ties directly to the “Грузанём!” service on PairSec. MidLod qualification and above converts into verified performer status on the platform.":
    { ru: "Игровой образ «loader / грузчик» напрямую связан с сервисом «Грузанём!» на PairSec. Квалификация MidLod и выше конвертируется в статус подтверждённого исполнителя на платформе.", be: "Гульнявы вобраз «loader / грузчык» напростую звязаны з сэрвісам «Грузанём!» на PairSec. Кваліфікацыя MidLod і вышэй канвертуецца ў статус пацверджанага выканаўцы на платформе." },
  "What is PairSec → pair-sec.com": { ru: "Что такое PairSec → pair-sec.com", be: "Што такое PairSec → pair-sec.com" },
  "QUALIFICATION BRIDGE": { ru: "МОСТ КВАЛИФИКАЦИИ", be: "МОСТ КВАЛІФІКАЦЫІ" },
  "PairSec observer": { ru: "Наблюдатель PairSec", be: "Назіральнік PairSec" },
  "“Грузанём!” performer listing": { ru: "Список исполнителей «Грузанём!»", be: "Спіс выканаўцаў «Грузанём!»" },
  "Verified specialist badge": { ru: "Значок подтверждённого специалиста", be: "Значак пацверджанага спецыяліста" },
  "Judge / Consultant bookings": { ru: "Заказы Judge / консультанта", be: "Заказы Judge / кансультанта" },
  "FAQ": { ru: "ВОПРОСЫ И ОТВЕТЫ", be: "ПЫТАННІ І АДКАЗЫ" },
  "Common questions": { ru: "Частые вопросы", be: "Частыя пытанні" },
  "Is PuzzleStow the same as Tetris?": { ru: "PuzzleStow — это тот же «Тетрис»?", be: "Ці PuzzleStow — гэта той жа «Тэтрыс»?" },
  "No. The only similarity is a rectangular container. PuzzleStow has 27 fixed figures (not 7), rows close in both horizontal and vertical directions, and — most importantly — your opponent chooses which figure you must place. At UnderLodar and Lodar tier there is no time pressure; from MidLod upward, timers and request limits apply (T=7/5/3 min, Li=1/2/3 requests per match).":
    { ru: "Нет. Единственное сходство — прямоугольный контейнер. В PuzzleStow 27 фиксированных фигур (а не 7), ряды закрываются и по горизонтали, и по вертикали, и — главное — соперник выбирает, какую фигуру вам ставить. На уровнях UnderLodar и Lodar нет ограничения времени; с MidLod и выше действуют таймеры и лимиты запросов (T=7/5/3 мин, Li=1/2/3 запроса за матч).", be: "Не. Адзінае падабенства — прастакутны кантэйнер. У PuzzleStow 27 фіксаваных фігур (а не 7), рады зачыняюцца і па гарызанталі, і па вертыкалі, і — галоўнае — сапернік выбірае, якую фігуру вам ставіць. На ўзроўнях UnderLodar і Lodar няма абмежавання часу; з MidLod і вышэй дзейнічаюць таймеры і ліміты запытаў (T=7/5/3 хв, Li=1/2/3 запытаў за матч)." },
  "Can I use AI hints during a rated match?": { ru: "Можно ли пользоваться ИИ-подсказками в рейтинговой партии?", be: "Ці можна карыстацца ІІ-падказкамі ў рэйтынгавай партыі?" },
  "Never. There is no AI move-advisor in rated play — not free, not as a premium feature. Your Lodar qualification reflects your actual thinking, not tool access. Practice and Sandbox modes offer an automated algorithmic engine opponent for unrated training only, and are visually distinct from rated play.":
    { ru: "Никогда. В рейтинговых партиях нет ИИ-советника по ходам — ни бесплатно, ни как премиум-функция. Ваша квалификация Лодара отражает ваше реальное мышление, а не доступ к инструментам. Тренировка и Песочница дают автоматического алгоритмического соперника только для нерейтингового обучения и визуально отделены от рейтинговых партий.", be: "Ніколі. У рэйтынгавых партыях няма ІІ-саветніка па ходах — ні бясплатна, ні як прэміум-функцыя. Ваша кваліфікацыя Лодара адлюстроўвае ваша рэальнае мысленне, а не доступ да інструментаў. Трэніроўка і Пясочніца даюць аўтаматычнага алгарытмічнага саперніка толькі для нерэйтынгавага навучання і візуальна аддзелены ад рэйтынгавых партый." },
  "What is a Lodar qualification?": { ru: "Что такое квалификация Лодара?", be: "Што такое кваліфікацыя Лодара?" },
  "Lodar levels (UnderLodar through ProfiLod) are earned through rated matches. They are a verifiable measure of strategic ability — not a reflection of playtime, purchases, or AI assistance. ProfiLod players are eligible for paid Judge and Consulting roles on PairSec.":
    { ru: "Уровни Лодаров (от UnderLodar до ProfiLod) зарабатываются рейтинговыми партиями. Это проверяемая мера стратегического мастерства — а не отражение времени в игре, покупок или ИИ-помощи. Игроки ProfiLod могут претендовать на платные роли Judge и консультанта на PairSec.", be: "Узроўні Лодараў (ад UnderLodar да ProfiLod) зарабляюцца рэйтынгавымі партыямі. Гэта правяраемая мера стратэгічнага майстэрства — а не адлюстраванне часу ў гульні, пакупак ці ІІ-дапамогі. Гульцы ProfiLod могуць прэтэндаваць на платныя ролі Judge і кансультанта на PairSec." },
  "How do I play without the app?": { ru: "Как играть без приложения?", be: "Як гуляць без прыкладання?" },
  "Print two 15×10 container grids (labelled A–J / 0–14), keep the figure reference table nearby, and record moves in notation. The Print & Play page provides both the 15×10 and 15×11 PDF templates. All you need is a sheet of grid paper and a pen.":
    { ru: "Распечатайте две сетки контейнеров 15×10 (разметка A–J / 0–14), держите таблицу фигур рядом и записывайте ходы нотацией. Страница «Печать и игра» даёт PDF-шаблоны и 15×10, и 15×11. Всё, что нужно, — лист бумаги в клетку и ручка.", be: "Аддрукуйце дзве сеткі кантэйнераў 15×10 (разметка A–J / 0–14), трымайце табліцу фігур побач і запісвайце ходы натацыяй. Старонка «Друк і гра» дае PDF-шаблоны і 15×10, і 15×11. Усё, што трэба, — ліст паперы ў клетку і ручка." },
  "What is PairSec and how does it connect?": { ru: "Что такое PairSec и как он связан с игрой?", be: "Што такое PairSec і як ён звязаны з гульнёй?" },
  "PairSec is a platform for skilled workers. Your in-game loader persona ties directly to the \"Грузанём!\" service there. MidLod and above can convert qualification into performer status. Visit pair-sec.com for details.":
    { ru: "PairSec — платформа для квалифицированных работников. Ваш игровой образ грузчика напрямую связан с сервисом «Грузанём!» там. Квалификация MidLod и выше конвертируется в статус исполнителя. Подробности — на pair-sec.com.", be: "PairSec — платформа для кваліфікаваных работнікаў. Ваш гульнявы вобраз грузчыка напростую звязаны з сэрвісам «Грузанём!» там. Кваліфікацыя MidLod і вышэй канвертуецца ў статус выканаўцы. Падрабязнасці — на pair-sec.com." },
  "How does the fair-play overhang exception work?": { ru: "Как работает fair-play-исключение для навеса?", be: "Як працуе fair-play-выключэнне для навесу?" },
  "By default, more than half of a piece's contact footprint may hang in the air. The footprint is the cells resting directly on the floor or on cargo below, plus the cells hanging beside them — cells stacked on the piece itself are not support points. Each side of the support is judged separately: the same overhang on the left and on the right is two loads pushing from different sides, so it stays legal. When one side exceeds the threshold, both players must explicitly confirm via an in-game bilateral modal before the exception is applied. It is never automatic, never one-sided.":
    { ru: "По умолчанию более половины опорного контура фигуры не может висеть в воздухе. Контур — это клетки, лежащие прямо на полу или на грузе под ними, плюс свисающие рядом с ними; клетки, поставленные на саму фигуру, точками опоры не считаются. Каждая сторона опоры считается отдельно: одинаковый навес слева и справа — это две нагрузки, приложенные с разных сторон, и он остаётся легитимным. Когда порог превышает одна сторона, оба игрока должны явно подтвердить через игровое двустороннее окно, прежде чем исключение применится. Никогда автоматически, никогда в одностороннем порядке.", be: "Па змаўчанні больш за палову апорнага контуру фігуры не можа вісець у паветры. Контур — гэта клеткі, што ляжаць прама на падлозе або на грузе пад імі, плюс тыя, што вісяць побач; клеткі, пастаўленыя на самую фігуру, пунктамі апоры не лічацца. Кожны бок апоры лічыцца асобна: аднолькавы навес злева і справа — гэта дзве нагрузкі, прыкладзеныя з розных бакоў, і ён застаецца легітымным. Калі парог перавышае адзін бок, абодва гульцы павінны відавочна пацвердзіць праз гульнявое двухбаковае акно, перш чым выключэнне прыменіцца. Ніколі аўтаматычна, ніколі ў аднабаковым парадку." },
  "Digital version of “Отгрузка” (Shipload). A strategy game for people who think.": { ru: "Цифровая версия «Отгрузки» (Shipload). Стратегическая игра для думающих людей.", be: "Лічбавая версія «Адгрузкі» (Shipload). Стратэгічная гульня для думаючых людзей." },
  "NAVIGATE": { ru: "НАВИГАЦИЯ", be: "НАВІГАЦЫЯ" },
  "ACCOUNT": { ru: "АККАУНТ", be: "АКАЎНТ" },
}

/** Figures page. */
const FIGURES: Dict = {
  "All 27 Figures": { ru: "Все 27 фигур", be: "Усе 27 фігур" },
  "Sizes 1 to 7 cells. Figure #25 is the only 7-cell piece (Heptomino-H). Click any figure to see all valid orientations.":
    { ru: "Размеры от 1 до 7 клеток. Фигура #25 — единственная 7-клеточная (Heptomino-H). Нажмите на фигуру, чтобы увидеть все допустимые ориентации.", be: "Памеры ад 1 да 7 клетак. Фігура #25 — адзіная 7-клетачная (Heptomino-H). Націсніце на фігуру, каб убачыць усе дапушчальныя арыентацыі." },
  "ORIENTATIONS ({n} unique)": { ru: "ОРИЕНТАЦИИ ({n} уникальных)", be: "АРЫЕНТАЦЫІ ({n} унікальных)" },
  "BOUNDING BOX ({n}°)": { ru: "ГАБАРИТЫ ({n}°)", be: "ПАМЕРЫ ({n}°)" },
}

/** Rules page. */
const RULES: Dict = {
  "RULES": { ru: "ПРАВИЛА", be: "ПРАВІЛЫ" },
  "Complete Rule Set": { ru: "Полный свод правил", be: "Поўны звод правіл" },
  "All rules are authoritative server-side. The client displays server-confirmed state only — no client-side rules engine. This preserves anti-cheat integrity for all rated play.":
    { ru: "Все правила авторитетны на сервере. Клиент показывает только подтверждённое сервером состояние — никакого клиентского проверщика правил. Это сохраняет античит-целостность всех рейтинговых партий.", be: "Усе правілы аўтарытэтныя на серверы. Кліент паказвае толькі пацверджанае серверам стан — ніякага кліенцкага праверыльніка правіл. Гэта захоўвае антычыт-цэласнасць усіх рэйтынгавых партый." },
  "RULE {n}": { ru: "ПРАВИЛО {n}", be: "ПРАВІЛА {n}" },
  "No piece may float. Every cell must rest on base row A or be supported by a previously placed cell below it.":
    { ru: "Ни одна фигура не может висеть. Каждая клетка должна опираться на нижний ряд A или на клетку ранее установленной фигуры под ней.", be: "Ні адна фігура не можа вісець. Кожная клетка павінна абапірацца на ніжні радок A або на клетку раней усталяванай фігуры пад ёй." },
  "After placement, the server checks each occupied column. Any cell without support — from row A or another piece directly below — is a violation.":
    { ru: "После установки сервер проверяет каждую занятую колонку. Любая клетка без опоры — из ряда A или другой фигуры строго под ней — это нарушение.", be: "Пасля ўстаноўкі сервер правярае кожную занятую калонку. Люба-якая клетка без апоры — з радка A ці іншай фігуры строга пад ёй — гэта парушэнне." },
  "Steps (≤ 3)": { ru: "Ступени (≤ 3)", be: "Прыступкі (≤ 3)" },
  "Steps ≤ 3 are passable. Steps > 3 form a wall that blocks the return path.": { ru: "Ступени ≤ 3 проходимы. Ступени > 3 образуют стену, перекрывающую путь назад.", be: "Прыступкі ≤ 3 праходныя. Прыступкі > 3 утвараюць сцяну, якая перакрывае шлях назад." },
  "More than half of a piece's contact footprint may not hang unsupported after placement — overhangs on opposite sides are measured separately.":
    { ru: "По умолчанию более половины опорного контура фигуры не может висеть без опоры после установки — навесы с разных сторон считаются отдельно.", be: "Па змаўчанні больш за палову апорнага контуру фігуры не можа вісець без апоры пасля ўстаноўкі — навесы з розных бакоў лічацца асобна." },
  "When a placement would exceed the 50% unsupported threshold, the game shows a bilateral confirmation modal. Both players must actively accept before the move registers. It is never automatic or one-sided.":
    { ru: "Когда установка превышает порог в 50% свеса, игра показывает двустороннее окно подтверждения. Оба игрока должны активно согласиться, прежде чем ход будет принят. Никогда автоматически и никогда в одностороннем порядке.", be: "Калі ўстаноўка перавышае парог у 50% звесу, гульня паказвае двухбаковае акно пацвярджэння. Абодва гульцы павінны актыўна пагадзіцца, перш чым ход будзе прыняты. Ніколі аўтаматычна і ніколі ў аднабаковым парадку." },
  "FAIR-PLAY EXCEPTION": { ru: "ИСКЛЮЧЕНИЕ FAIR PLAY", be: "ВЫКЛЮЧЭННЕ FAIR PLAY" },
  "Both players must confirm via bilateral modal before the exception is applied. Never automatic. Never one-sided. Move logged in match history.":
    { ru: "Оба игрока должны подтвердить через двустороннее окно, прежде чем исключение применится. Никогда автоматически. Никогда в одностороннем порядке. Ход фиксируется в истории матча.", be: "Абодва гульцы павінны пацвердзіць праз двухбаковае акно, перш чым выключэнне прыменіцца. Ніколі аўтаматычна. Ніколі ў аднабаковым парадку. Ход фіксуецца ў гісторыі матча." },
  "Transit (Delivery)": { ru: "Пронос (доставка)", be: "Пранос (дастаўка)" },
  "A figure cannot be placed if it cannot physically be carried to the spot — a narrow passage or no room to turn is a refusal, even when the final footprint fits.":
    { ru: "Фигуру нельзя установить, если её нельзя физически доставить к месту: узкий проход или отсутствие места для разворота — отказ, даже если итоговый контур подходит.", be: "Фігуру нельга ўстанавіць, калі яе нельга фізічна даставіць да месца: вузкі праход або адсутнасць месца для развароту — адмова, нават калі выніковы контур падыходзіць." },
  "The cargo is fragile. It may be lowered from beside a step, but never dropped or thrown, and never turned inside a passage narrower than the figure itself.":
    { ru: "Груз хрупкий. Его можно опустить, перегнувшись со ступени, но нельзя ронять или бросать и нельзя разворачивать в проходе уже самой фигуры.", be: "Груз крохкі. Яго можна апусціць, перагнуўшыся з прыступкі, але нельга кідаць ці шпурляць і нельга разварочваць у праходзе вузей за саму фігуру." },
  "Placement by Dimensions": { ru: "Расположение по габаритам", be: "Размяшчэнне па габарытах" },
  "A figure may be installed only if it passes to the installation spot within its own bounding dimensions.":
    { ru: "Фигура может быть установлена только если она проходит по своим габаритам к месту установки.", be: "Фігуру можна ўстанавіць толькі калі яна праходзіць па сваіх габарытах да месца ўстаноўкі." },
  "The narrowest cross-section across all rotations decides the minimum corridor width. A 2-cell-wide figure cannot pass a 1-cell gap and then become 3 cells high.":
    { ru: "Минимальное поперечное сечение среди всех поворотов задаёт ширину прохода. Фигура шириной 2 клетки не может пройти в щель 1 клетку, а затем развернуться на высоту 3.", be: "Мінімальнае папярочнае сячэнне сярод усіх паваротаў задаёць шырыню праходу. Фігура шырынёй 2 клеткі не можа прайсці ў шчыліну 1 клетку, а потым развярнуцца на вышыню 3." },
  "No Immediate Repeat": { ru: "Запрет повтора хода", be: "Забарона паўтору ходу" },
  "A player may not request the same figure the opponent has just requested. The same figure becomes available again after the next request.":
    { ru: "Игрок не может запросить ту же фигуру, которую только что запросил соперник. Та же фигура снова доступна после следующего запроса.", be: "Гулец не можа запытаць тую ж фігуру, якую толькі што запытаў сапернік. Тая ж фігура зноў даступная пасля наступнага запыту." },
  "Anti-fool protection applies to the request, not to the placement. The engine follows the same rule.":
    { ru: "Защита от дурака касается запроса, а не установки. Движок соблюдает то же правило.", be: "Абарона ад дурня датычыцца запыту, а не ўстаноўкі. Рухавік падпарадкоўваецца таму ж правілу." },
  "After placing the cargo, the loader must be able to walk back over the stacked figures to exit A0 from the spot where he stood.":
    { ru: "После установки груза грузчик должен иметь возможность вернуться к выходу A0 от места, где он стоял, — по верху уложенных фигур.", be: "Пасля ўстаноўкі груза грузчык павінен мець магчымасць вярнуцца да выхаду A0 ад месца, дзе ён стаяў, — па версе ўкладзеных фігур." },
  "The walk uses the same ≤3-step rule, up and down — the loader climbs over the tops of the placed figures. The cargo stays where it was put; nothing travels by itself. If every standing spot beside the cargo is sealed, the loader loses.":
    { ru: "Возврат идёт по тому же правилу ступеней ≤3, вверх и вниз — грузчик перебирается по верху установленных фигур. Груз остаётся там, где его поставили; сам по себе он не перемещается. Если все места для стояния рядом с грузом заперты, грузчик проигрывает.", be: "Вяртанне ідзе па тым жа правіле прыступкаў ≤3, уверх і ўніз — грузчык перабіраецца па версе ўстаноўленых фігур. Груз застаецца там, дзе яго паставілі; сам па сабе ён не перамяшчаецца. Калі ўсе месцы для стаяння побач з грузам зачыненыя, грузчык прайгравае." },
  "After every placement, a passable path must exist back to exit point A0.":
    { ru: "После каждой установки должен существовать проходимый путь обратно к точке выхода A0.", be: "Пасля кожнай ўстаноўкі павінен існаваць праходны шлях назад да кропкі выхаду A0." },
  "Evaluated server-side after each move. If all routes to A0 are blocked, the move is illegal.":
    { ru: "Проверяется сервером после каждого хода. Если все маршруты к A0 перекрыты — ход недопустим.", be: "Правяраецца серверам пасля кожнага ходу. Калі ўсе маршруты да A0 перакрытыя — ход недапушчальны." },
  "Row Closure": { ru: "Закрытие рядов", be: "Зачыненне радкоў" },
  "Win by closing 5 full rows (horizontal and/or vertical), or forcing the opponent into an impossible placement.":
    { ru: "Победа — закрыть 5 полных рядов (горизонтальных и/или вертикальных) либо загнать соперника в положение, где установки нет.", be: "Перамога — зачыніць 5 поўных радкоў (гарызантальных і/ці вертыкальных) або загнаць саперніка ў становішча, дзе ўстаноўкі няма." },
  "A full horizontal row (all 15 columns occupied) or a full vertical column (all rows in a column occupied) counts as one closure.":
    { ru: "Полный горизонтальный ряд (заняты все 15 колонок) или полный вертикальный столбец (заняты все ряды столбца) считается одним закрытием.", be: "Поўны гарызантальны радок (занятыя ўсе 15 калонак) або поўны вертыкальны слуп (занятыя ўсе рады слупа) лічыцца адным зачыненнем." },
  "CONTAINER SPECIFICATION": { ru: "СПЕЦИФИКАЦИЯ КОНТЕЙНЕРА", be: "СПЕЦЫФІКАЦЫЯ КАНТЭЙНЕРА" },
  "Rated Play / Practice": { ru: "Рейтинговая игра / Тренировка", be: "Рэйтынгавая гульня / Трэніроўка" },
  "A–J (10 rows)": { ru: "A–J (10 рядов)", be: "A–J (10 радкоў)" },
  "Standard competitive container. All rated matches and practice sessions.": { ru: "Стандартный соревновательный контейнер. Все рейтинговые партии и тренировки.", be: "Стандартны спаборніцкі кантэйнер. Усе рэйтынгавыя партыі і трэніроўкі." },
  "A–K (11 rows)": { ru: "A–K (11 рядов)", be: "A–K (11 радкоў)" },
  "Training container with bold J/K separator — permanent feature, not a placeholder.": { ru: "Тренировочный контейнер с жирной линией-разделителем J/K — постоянный элемент, не заглушка.", be: "Трэніровачны кантэйнер з тлустай лініяй-раздзяляльнікам J/K — пастаянны элемент, не заглушка." },
  "Width": { ru: "Ширина", be: "Шырыня" },
  "15 columns": { ru: "15 колонок", be: "15 калонак" },
  "labeled 0–14": { ru: "пронумерованы 0–14", be: "занумараваны 0–14" },
  "Entry / Exit": { ru: "Вход / выход", be: "Уваход / выхад" },
  "Rows {rows}": { ru: "Ряды {rows}", be: "Рады {rows}" },
  "bottom-left corner": { ru: "нижний левый угол", be: "ніжні левы вугал" },
  "Axis": { ru: "Оси", be: "Восі" },
  "A = floor": { ru: "A = пол", be: "A = падлога" },
  "K = training ceiling": { ru: "K = тренировочный потолок", be: "K = трэніровачны стол" },
  "27 fixed": { ru: "27 фиксированных", be: "27 фіксаваных" },
  "sizes 1–7 cells": { ru: "размеры 1–7 клеток", be: "памеры 1–7 клетак" },
}

/** Lore page. */
const LORE: Dict = {
  "— THE LEGEND OF THE LODARS —": { ru: "— ЛЕГЕНДА О ЛОДАРАХ —", be: "— ЛЕГЕНДА ПРА ЛОДАРАЎ —" },
  "The Legend": { ru: "Легенда", be: "Легенда" },
  "of the Lodars": { ru: "Лодаров", be: "Лодараў" },
  "Long before the first shipping container was forged, the Lodars moved cargo across the great plateaus by a discipline that demanded both geometry and foresight. Each Lodar carried a table of 27 figures — memorized, not written — and a container drawn in chalk on stone.":
    { ru: "Задолго до того, как был выкован первый грузовой контейнер, Лодары переносили грузы через великие плато, следуя дисциплине, требовавшей и геометрии, и предвидения. Каждый Лодар носил таблицу из 27 фигур — выученную наизусть, не записанную — и контейнер, начерченный мелом на камне.", be: "Даўно да таго, як быў выкаваны першы грузавы кантэйнер, Лодары пераносілі грузы праз вялікія пласкагор'і, трымаючыся дысцыпліны, якая патрабавала і геаметрыі, і прадбачання. Кожны Лодар насіў табліцу з 27 фігур — заўчаную на памяць, не запісаную — і кантэйнер, начарчоны мелам на камені." },
  "The opponent's right was the opponent's gift: to choose which shape entered your space. The wisdom of the Lodars was not in avoiding bad pieces — it was in finding the placement that left every path open, every row one step closer to closure.":
    { ru: "Право соперника было подарком соперника: выбирать, какая фигура войдёт в ваше пространство. Мудрость Лодаров была не в том, чтобы избегать плохих фигур, — а в том, чтобы находить установку, оставляющую открытым каждый путь и каждый ряд на шаг ближе к закрытию.", be: "Права саперніка была падарункам саперніка: выбіраць, якая фігура ўвойдзе ў вашу прастору. Мудрасць Лодараў была не ў тым, каб пазбягаць дрэнных фігур, — а ў тым, каб знаходзіць ўстаноўку, якая пакідае адкрытым кожны шлях і кожны радок на крок бліжэй да зачынення." },
  "There were seven ranks among them. An UnderLodar learned the names. A ProfiLod saw the container before the piece was called.":
    { ru: "Среди них было семь рангов. UnderLodar выучивал имена. ProfiLod видел контейнер раньше, чем называли фигуру.", be: "Сярод іх было сем рангаў. UnderLodar вывучаў імёны. ProfiLod бачыў кантэйнер раней, чым называлі фігуру." },
  "“Qualification is your real level of thinking. Not access to a hint.”": { ru: "«Квалификация — это ваш реальный уровень мышления. Не доступ к подсказке.»", be: "«Кваліфікацыя — гэта ваш рэальны ўзровень мыслення. Не доступ да падказкі.»" },
  "— attributed to the first MasterLod": { ru: "— приписывается первому MasterLod", be: "— прыпісваецца першаму MasterLod" },
  "ПРАЛОГ": { ru: "ПРОЛОГ", be: "ПРАЛОГ" },
  "− згарнуць": { ru: "− свернуть", be: "− згарнуць" },
  "+ разгарнуць": { ru: "+ развернуть", be: "+ разгарнуць" },
  "Пасланне ад старажытных Лодараў:": { ru: "Послание от древних Лодаров:", be: "Пасланне ад старажытных Лодараў:" },
  "«Мы спадзяемся, што вам хопіць тысячагоддзя, можа быць, два, каб атрымаць першапачатковыя веды, якія ў канчатковым выніку прывядуць вас да ўсіх сакрэтаў складання рэчаў. Гэтыя 27 прадметаў прадстаўлены вам у выглядзе гульні, у якой удзельнічаюць два гульцы: адзін угадвае і кажа, што трэба пакласці, іншы, ламае галаву над тым, як гэта пакласці, і наадварот. Такі падвойны мазгавы штурм дасць вам вынік хутчэй, чым складанне за ўсё ў адну галаву. Не забывайце пра час, які праходзіць паміж ітэрацыямі складання рэчаў. Дзесьці паскорце працэс, дзесьці прытармазіце ці стабілізуйце.»":
    { ru: "«Мы надеемся, что вам хватит тысячелетия, может быть, двух, чтобы получить первоначальные знания, которые в конечном итоге приведут вас ко всем секретам укладки вещей. Эти 27 предметов представлены вам в виде игры, в которой участвуют два игрока: один угадывает и говорит, что нужно положить, другой ломает голову над тем, как это положить, и наоборот. Такой двойной мозговой штурм даст вам результат быстрее, чем укладка всего в одну голову. Не забывайте о времени, которое проходит между итерациями укладки вещей. Где-то ускорьте процесс, где-то притормозите или стабилизируйте.»", be: "«Мы спадзяемся, што вам хопіць тысячагоддзя, можа быць, два, каб атрымаць першапачатковыя веды, якія ў канчатковым выніку прывядуць вас да ўсіх сакрэтаў складання рэчаў. Гэтыя 27 прадметаў прадстаўлены вам у выглядзе гульні, у якой удзельнічаюць два гульцы: адзін угадвае і кажа, што трэба пакласці, іншы, ламае галаву над тым, як гэта пакласці, і наадварот. Такі падвойны мазгавы штурм дасць вам вынік хутчэй, чым складанне за ўсё ў адну галаву. Не забывайце пра час, які праходзіць паміж ітэрацыямі складання рэчаў. Дзесьці паскорце працэс, дзесьці прытармазіце ці стабілізуйце.»" },
  "The full Legend of the Lodars is an ongoing narrative developed alongside the game's community. Follow the Telegram channel for new chapters.":
    { ru: "Полная Легенда Лодаров — развивающееся повествование, создающееся вместе с сообществом игры. Следите за Telegram-каналом ради новых глав.", be: "Поўная Легенда Лодараў — развіваючаеся апавяданне, якое ствараецца разам з супольнасцю гульні. Сачыце за Telegram-каналам дзеля новых раздзелаў." },
}

/** Play / Practice page. */
const PLAY: Dict = {
  "TRAINING SESSION": { ru: "ТРЕНИРОВОЧНАЯ СЕССИЯ", be: "ТРЭНІРОВАНЧАЯ СЕСІЯ" },
  "YOUR TURN": { ru: "ВАШ ХОД", be: "ВАШ ХОД" },
  "RATED": { ru: "РЕЙТИНГ", be: "РЭЙТЫНГ" },
  "PRACTICE": { ru: "ТРЕНИРОВКА", be: "ТРЭНІРОЎКА" },
  "Move {n}": { ru: "Ход {n}", be: "Ход {n}" },
  "vs": { ru: "против", be: "супраць" },
  "engine": { ru: "движок", be: "рухавік" },
  "YOUR CONTAINER": { ru: "ВАШ КОНТЕЙНЕР", be: "ВАШ КАНТЭЙНЕР" },
  "Row closed": { ru: "Ряд закрыт", be: "Радок зачынены" },
  "read-only": { ru: "только просмотр", be: "толькі прагляд" },
  "OPPONENT — {name}": { ru: "СОПЕРНИК — {name}", be: "САПЕРНІК — {name}" },
  "YOUR REMAINING CARGO — figures the opponent can still assign you":
    { ru: "ВАШ ОСТАВШИЙСЯ ГРУЗ — фигуры, которые соперник ещё может назначить вам", be: "ВАШ ЗАСТАВШЫСЯ ГРУЗ — фігуры, якія сапернік яшчэ можа прызначыць вам" },
  "INCOMING CARGO": { ru: "ВХОДЯЩИЙ ГРУЗ", be: "УВАХОДНЫ ГРУЗ" },
  "Drag onto your container, or type notation:": { ru: "Перетащите в контейнер или введите нотацию:", be: "Перацягніце ў кантэйнер або ўвядзіце натацыю:" },
  "e.g. B9C10": { ru: "напр. B9C10", be: "напр. B9C10" },
  "REQUEST — OPPONENT'S REMAINING POOL": { ru: "ЗАПРОС — ОСТАВШИЙСЯ НАБОР СОПЕРНИКА", be: "ЗАПЫТ — ЗАСТАВШЫ НАБОР САПЕРНІКА" },
  "Choose a figure to assign to your opponent. Greyed out = repeat-request restricted.":
    { ru: "Выберите фигуру, которую назначите сопернику. Серое = повторный запрос запрещён.", be: "Выберыце фігуру, якую прызначыце саперніку. Серая = паўторны запыт забаронены." },
  "MOVE HISTORY": { ru: "ИСТОРИЯ ХОДОВ", be: "ГІСТОРЫЯ ХОДАЎ" },
  "You": { ru: "Вы", be: "Вы" },
  "Opp": { ru: "Соп", be: "Сап" },
  "PLAYER TIMER": { ru: "ТАЙМЕР ИГРОКА", be: "ТАЙМЕР ГУЛЬЦА" },
  "ON": { ru: "ВКЛ", be: "УКЛ" },
  "OFF": { ru: "ВЫКЛ", be: "ВЫКЛ" },
  "Off by default. Turn on before the coin flip. Turns itself off after 10 minutes on one move.":
    { ru: "По умолчанию выключен. Включите до броска монеты. Сам выключается, если один ход занял больше 10 минут.", be: "Па змаўчанні выключаны. Уключыце да кідання манеты. Сам выключаецца, калі адзін ход заняў больш за 10 хвілін." },
  "Timer switched off — more than 10 minutes spent on one move.":
    { ru: "Таймер выключен — на один ход потрачено больше 10 минут.", be: "Таймер выключаны — на адзін ход патрачана больш за 10 хвілін." },
}

/** Sandbox page + tutorial. */
const SANDBOX: Dict = {
  "SANDBOX": { ru: "ПЕСОЧНИЦА", be: "ПЯСОЧНІЦА" },
  "UNRATED · FREE PLACEMENT · 15×{rows}": { ru: "БЕЗ РЕЙТИНГА · СВОБОДНАЯ УСТАНОВКА · 15×{rows}", be: "БЕЗ РЭЙТЫНГУ · ВОЛЬНАЯ УСТАНОЎКА · 15×{rows}" },
  "TUTORIAL · STEP {step} OF {total}": { ru: "ОБУЧЕНИЕ · ШАГ {step} ИЗ {total}", be: "НАВУЧАННЕ · КРОК {step} З {total}" },
  "Restart tutorial": { ru: "Перезапустить обучение", be: "Перазапусціць навучанне" },
  "← Back": { ru: "← Назад", be: "← Назад" },
  "Skip to free sandbox": { ru: "Пропустить к свободной песочнице", be: "Прапусціць да вольнай пясочніцы" },
  "Clear container": { ru: "Очистить контейнер", be: "Ачысціць кантэйнер" },
  "Reset demo": { ru: "Сбросить демо", be: "Скінуць дэма" },
  "RULE HIGHLIGHTS:": { ru: "ПОДСВЕТКА ПРАВИЛ:", be: "ПАДСВЕТКА ПРАВІЛ:" },
  "HIGHLIGHT LEGEND": { ru: "ЧТО ОЗНАЧАЕТ ПОДСВЕТКА", be: "ШТО АЗНАЧАЕ ПАДСВЕТКА" },
  "Red dot = first point (left in the original figure)": { ru: "Красная точка — первая точка (левая в исходной фигуре)", be: "Чырвоная кропка — першая кропка (левая ў зыходнай фігуры)" },
  "Red dot = first point": { ru: "Красная точка — первая", be: "Чырвоная кропка — першая" },
  "green — support below · red — hanging": { ru: "зелёный — опора снизу · красный — висит", be: "зялёны — апора знізу · чырвоны — вісіць" },
  "red — step over 3 cells (a wall)": { ru: "красный — перепад >3 (стена)", be: "чырвоны — перапад >3 (сцяна)" },
  "amber — empty cell under the piece": { ru: "янтарный — пусто под клеткой", be: "янтарны — пуста пад клеткай" },
  "cyan — column shelf · red — wall": { ru: "бирюзовый — полка · красный — стена", be: "бірюзовы — палка · чырвоны — сцяна" },
  "Highlights are a guide, not a verdict; steps appear only when the height difference is 4 or more.":
    { ru: "Подсветка — подсказка, не приговор; ступени появляются только при перепаде 4 и более клеток.", be: "Падсветка — падказка, не прыгавор; прыступкі з'яўляюцца толькі пры перападзе 4 і больш клетаках." },
  "Click grid to place selected figure.": { ru: "Нажимайте на поле, чтобы установить выбранную фигуру.", be: "Націскайце на поле, каб усталяваць выбраную фігуру." },
  "TRAINING CONTAINER": { ru: "ТРЕНИРОВОЧНЫЙ КОНТЕЙНЕР", be: "ТРЭНІРОВАНЧЫ КАНТЭЙНЕР" },
  "This extra row is yours while you're learning to stack. Once you've got it, you'll play on 15×10 — and this line becomes the ceiling.":
    { ru: "Этот дополнительный ряд — ваш, пока вы учитесь укладке. Освоите — перейдёте на 15×10, и эта линия станет потолком.", be: "Гэты дадатковы радок — ваш, пакуль вучыцеся ўкладцы. Асвоіце — пераідзеце на 15×10, і гэтая лінія стане столлю." },
  "FIGURE PICKER": { ru: "ВЫБОР ФИГУРЫ", be: "ВЫБАР ФІГУРЫ" },
  "Clear all": { ru: "Очистить всё", be: "Ачысціць усё" },
  "Pick a figure from the bank first.": { ru: "Сначала выберите фигуру из набора.", be: "Спачатку выберыце фігуру з набору." },
  "Click the container to mark the reference point(s) first.": { ru: "Сначала отметьте на контейнере опорные точки.", be: "Спачатку пазначце на кантэйнеры апорныя кропкі." },
  "Invalid: {reason}": { ru: "Недопустимо: {reason}", be: "Недапушчальна: {reason}" },
  "{pct}% unsupported — needs fair-play confirmation from both players":
    { ru: "{pct}% фигуры без опоры — нужно подтверждение fair play от обоих игроков", be: "{pct}% фігуры без апоры — патрэбна пацвярджэнне fair play ад абодвух гульцоў" },
  "Opponent asks for fair play — {pct}% of the contact footprint hangs.":
    { ru: "Соперник просит fair play — {pct}% опорного контура висит.", be: "Сапернік просіць fair play — {pct}% апорнага контуру вісіць." },
  "{reason}. In a real match this needs the opponent's fair-play OK — click Place again to confirm you'd still place it here.":
    { ru: "{reason}. В настоящем матче для этого нужно согласие соперника через fair play — нажмите «Установить» ещё раз, чтобы подтвердить, что вы всё равно ставите её сюда.", be: "{reason}. У сапраўдным матчы для гэтага патрэбна згода саперніка праз fair play — націсніце «Усталяваць» яшчэ раз, каб пацвердзіць, што вы ўсё роўна ставіце яе сюды." },
  "Place": { ru: "Установить", be: "Усталяваць" },
  "That notation is for figure {id}, not {label}.": { ru: "Эта нотация для фигуры {id}, а не {label}.", be: "Гэтая натацыя для фігуры {id}, а не {label}." },
  "{label} needs {n} reference point(s) — got {m}.": { ru: "Фигуре {label} нужны {n} опорные точки — а получено {m}.", be: "Фігуры {label} патрэбны {n} апорныя кропкі — а атрымана {m}." },
  "Reset": { ru: "Сброс", be: "Скінуць" },
  "Next →": { ru: "Далее →", be: "Далей →" },
  "STEP 1 OF 10 — THE GOAL": { ru: "ШАГ 1 ИЗ 10 — ЦЕЛЬ", be: "КРОК 1 З 10 — МЭТА" },
  "Stow cargo, close rows and columns": { ru: "Укладывайте груз, закрывайте ряды и столбцы", be: "Укладвайце груз, зачыняйце рады і калонкі" },
  "In a real match your opponent chooses which cargo figure you receive next, and you place it in your container. Fill every cell of a row or a column and it closes — closing 5 rows and/or columns first wins the game. This sandbox skips the opponent: pick any figure, any time, and see how placement really works before you play for real.":
    { ru: "В настоящем матче соперник выбирает, какую фигуру груза вы получите следующей, а вы устанавливаете её в свой контейнер. Заполните каждую клетку ряда или столбца — и он закрывается; кто первым закроет 5 рядов и/или столбцов, тот и выигрывает. Песочница пропускает соперника: выбирайте любую фигуру когда угодно и посмотрите, как установка работает по-настоящему, прежде чем играть всерьёз.", be: "У сапраўдным матчы сапернік выбірае, якую фігуру груза вы атрымаеце наступнай, а вы ўсталёўваеце яе ў свой кантэйнер. Запоўніце кожную клетку радка ці калонкі — і ён зачыняецца; хто першым зачыніць 5 радоў і/ці калонак, той і выйграе. Пясочніца прапускае саперніка: выбірайце любую фігуру калі заўгодна і паглядзіце, як ўстаноўка працуе па-сапраўднаму, перш чым гуляць сур'ёзна." },
  "Start →": { ru: "Начать →", be: "Пачаць →" },
  "STEP 2 OF 10 — ENTRANCE & FIRST PLACEMENT": { ru: "ШАГ 2 ИЗ 10 — ВХОД И ПЕРВАЯ УСТАНОВКА", be: "КРОК 2 З 10 — УВАХОД І ПЕРШАЯ ЎСТАНОЎКА" },
  "The turquoise cell is": { ru: "Бирюзовая клетка", be: "Бірузовая клетка" },
  "— the entrance. Every piece of cargo must be reachable from here. You've been handed figure":
    { ru: "— вход. Каждая фигура груза должна быть достижима отсюда. Вам выдали фигуру", be: "— уваход. Кожная фігура груза павінна быць дасяжнай адсюль. Вам выдалі фігуру" },
  "a single cell — the simplest placement there is.": { ru: "— одна клетка, самая простая установка из возможных.", be: "— адна клетка, найпрасцейшая ўстаноўка з магчымых." },
  "Click any cell on the bottom row to place it.": { ru: "Нажмите на любую клетку нижнего ряда, чтобы установить её.", be: "Націсніце на любую клетку ніжняга радка, каб усталяваць яе." },
  "STEP 3 OF 10 — NOTATION": { ru: "ШАГ 3 ИЗ 10 — НОТАЦИЯ", be: "КРОК 3 З 10 — НАТАЦЫЯ" },
  "You just recorded your first move": { ru: "Вы только что записали свой первый ход", be: "Вы толькі што запісалі свой першы ход" },
  "That's the figure's number followed by the cell(s) its reference dots landed on — the same notation you'll report to your opponent (or the server records) in a real match. Every figure has 1 or 2 reference dots; a wider figure needs two cells to pin down its rotation. A single-cell figure like this one, and F16, are symmetric in every plane — one dot is enough for them.":
    { ru: "Это номер фигуры, за которым следуют клетки, на которые легли её опорные точки, — та же нотация, которую вы будете сообщать сопернику (или которую запишет сервер) в настоящем матче. У каждой фигуры 1 или 2 опорные точки; более широкой фигуре нужны две клетки, чтобы закрепить поворот. Одноклеточная, как эта, и F16 симметричны по всем плоскостям — им достаточно одной точки.", be: "Гэта нумар фігуры, за якім ідуць клеткі, на якія леглі яе апорныя кропкі, — тая ж натацыя, якую вы паведамляцьме саперніку (ці якую запіша сервер) у сапраўдным матчы. У кожнай фігуры 1 ці 2 апорныя кропкі; шырэйшай фігуры патрэбны дзве клеткі, каб замацаваць паварот. Аднаклетачная, як гэтая, і F16 сіметрычны па ўсіх плоскасцях — ім хопіць адной кропкі." },
  "STEP 4 OF 10 — CORE RULES ({cur}/4 — {title})": { ru: "ШАГ 4 ИЗ 10 — ОСНОВНЫЕ ПРАВИЛА ({cur}/4 — {title})", be: "КРОК 4 З 10 — АСНОЎНЫЯ ПРАВІЛЫ ({cur}/4 — {title})" },
  "← Prev rule": { ru: "← Предыдущее правило", be: "← Папярэдняе правіла" },
  "Next rule →": { ru: "Следующее правило →", be: "Наступнае правіла →" },
  "Next step →": { ru: "Следующий шаг →", be: "Наступны крок →" },
  "STEP 5 OF 10 — MEET F15: PLACE BY POINTS": { ru: "ШАГ 5 ИЗ 10 — ЗНАКОМЬТЕСЬ, F15: УСТАНОВКА ПО ТОЧКАМ", be: "КРОК 5 З 10 — ЗНАЁМСТВА З F15: УСТАНОЎКА ПА КРОПКАМ" },
  "needs": { ru: "нужны", be: "патрэбны" },
  "two": { ru: "две", be: "дзве" },
  "reference points, not one — a single point can't pin down both where and which way an asymmetric shape sits. The first click and the second aren't interchangeable: swap their order and you get a different orientation.":
    { ru: "опорные точки, а не одна — одной точкой нельзя закрепить одновременно и где, и какой стороной лежит несимметричная фигура. Первый и второй клик не взаимозаменяемы: поменяете их местами — получите другую ориентацию.", be: "апорныя кропкі, а не адна — адной кропкай нельга замацаваць адначасова і дзе, і якой стараной ляжыць несіметрычная фігура. Першы і другі клік не ўзаемазамяняльныя: памяняеце іх месцамі — атрымаеце іншую арыентацыю." },
  "Click two cells in the container, in order. Try to place it without walling off any cell — you'll find out right after whether you did.":
    { ru: "Нажмите две клетки в контейнере по порядку. Попробуйте установить фигуру, не замуровав ни одной клетки — сразу после установки узнаете, получилось ли.", be: "Націсніце дзве клеткі ў кантэйнеры па парадку. Паспрабуйце ўсталяваць фігуру, не замураваўшы ніводнай клеткі — адразу пасля ўстаноўкі даведаецеся, ці атрымалася." },
  "This placement walled off {n} cell(s) — they can never receive cargo now. Try Reset for a cleaner spot.":
    { ru: "Эта установка замуровала {n} клетку(и) — груз туда теперь не доставить никогда. Попробуйте «Сброс» и более чистое место.", be: "Гэтая ўстаноўка замуравала {n} клетку(ы) — груз туды цяпер не дастаць ніколі. Паспрабуйце «Скінуць» і больш чыстае месца." },
  "Clean placement — no cells were walled off.": { ru: "Чистая установка — ни одна клетка не замурована.", be: "Чыстая ўстаноўка — ніводна клетка не замуравана." },
  "STEP 6 OF 10 — PLACE BY NOTATION": { ru: "ШАГ 6 ИЗ 10 — УСТАНОВКА ПО НОТАЦИИ", be: "КРОК 6 З 10 — УСТАНОЎКА ПА НАТАЦЫІ" },
  "Same figure, same two reference dots — this time write where they land instead of clicking them. Format: figure id, then each point as a row letter and column number, e.g. {ex}.":
    { ru: "Та же фигура, те же две опорные точки — но теперь запишите, куда они легли, вместо кликов. Формат: номер фигуры, затем каждая точка как буква ряда и номер колонки, напр. {ex}.", be: "Тая ж фігура, тыя ж дзве апорныя кропкі — але цяпер запішыце, куды яны леглі, замест клікаў. Фармат: нумар фігуры, потым кожная кропка як літара радка і нумар калонкі, напр. {ex}." },
  "STEP 7 OF 10 — {phase}": { ru: "ШАГ 7 ИЗ 10 — {phase}", be: "КРОК 7 З 10 — {phase}" },
  "SHIPMENT {n} OF {m}": { ru: "ОТГРУЗКА {n} ИЗ {m}", be: "АДГРУЗКА {n} З {m}" },
  "BONUS {n} OF {m}": { ru: "БОНУС {n} ИЗ {m}", be: "БОНУС {n} З {m}" },
  "ALL SHIPMENTS DONE": { ru: "ВСЕ ОТГРУЗКИ ЗАВЕРШЕНЫ", be: "УСЕ АДГРУЗКІ ЗАВЕРШАНЫ" },
  "A dead cell is an empty cell that can no longer receive cargo — the loader has no passable route to it. Every new dead cell is a cell lost for the rest of the game, and with it the chance to close the column and row that contain it.":
    { ru: "Мёртвая клетка — это пустая клетка, куда груз уже нельзя доставить: у грузчика не осталось проходимого маршрута. Каждая новая мёртвая клетка — потеря на всю игру, а с ней и невозможность закрыть колонку и ряд, в которых она находится.", be: "Мёртва клетка — гэта пустая клетка, куды груз ужо нельга даставіць: у грузчыка не засталося праходнага маршруту. Кожная новая мёртва клетка — страта на ўсю гульню, а з ёй і немагчымасць закрыць калонку і рад, у якіх яна знаходзіцца." },
  "Five figures, fed one at a time — just like a real opponent handing you cargo. Place each one, by clicking or by notation, and try to finish all five with {zero} dead cells. Two harder bonus figures follow if you want more practice.":
    { ru: "Пять фигур, по одной за раз — как в настоящем матче, когда соперник передаёт вам груз. Установите каждую — кликами или нотацией — и постарайтесь пройти все пять с {zero} мёртвыми клетками. Дальше — две фигуры посложнее в качестве бонуса, если захотите продолжить.", be: "Пяць фігур, па адной за раз — як у сапраўдным матчы, калі сапернік перадае вам груз. Усталюйце кожную — клікамі ці натацыяй — і паспрабуйце прайсці ўсе пяць з {zero} мёртвымі клеткамі. Далей — дзве фігуры складанейшыя ў якасці бонусу, калі захочаце працягнуць." },
  "zero": { ru: "нулевым числом", be: "нулявым лікам" },
  "Place (click points)": { ru: "Установить (кликами)", be: "Усталяваць (клікамі)" },
  "or type notation, e.g. {ex}": { ru: "или введите нотацию, напр. {ex}", be: "ці ўвядзіце натацыю, напр. {ex}" },
  "Place (from notation)": { ru: "Установить (по нотации)", be: "Усталяваць (па натацыі)" },
  "Dead cells so far: {n}": { ru: "Мёртвых клеток пока: {n}", be: "Мёртвых клетак пакуль: {n}" },
  "Reset last": { ru: "Сбросить последнюю", be: "Скінуць апошнюю" },
  "Reset all": { ru: "Сбросить всё", be: "Скінуць усё" },
  "That one walled off {n} cell(s).": { ru: "Эта установка замуровала {n} клетку(и).", be: "Гэтая ўстаноўка замуравала {n} клетку(ы)." },
  "Clean — no cells walled off.": { ru: "Чисто — ни одна клетка не замурована.", be: "Чыста — ніводна клетка не замуравана." },
  "That placement walled off {n} cell(s). Reset and try another spot for a clean one.":
    { ru: "Эта установка замуровала {n} клетку(и). Сделайте сброс и попробуйте другое место — чистое.", be: "Гэтая ўстаноўка замуравала {n} клетку(ы). Зрабіце скід і паспрабуйце іншае месца — чыстае." },
  "Clean — 0 new dead cells.": { ru: "Чисто — 0 новых мёртвых клеток.", be: "Чыста — 0 новых мёртвых клетак." },
  "STEP 8 OF 10 — CLIMBING (AND CAREFULLY DESCENDING) A TALL STEP": { ru: "ШАГ 8 ИЗ 10 — ПОДЪЁМ (И ОСТОРОЖНЫЙ СПУСК) ПО ВЫСОКОЙ СТУПЕНИ", be: "КРОК 8 З 10 — УЗДЫМ (І АСЯРОДЖНЫ СПУСК) ПА ВЫСОКАЙ ПРЫСТУПЦЫ" },
  "Move 1 of 2 — F4 stands vertically in column 7, a 4-cell wall from A7 to D7. Put any figure on A6, the floor cell directly left of the wall: that opens the ascent on the left. Pick F01–F03, click A6, then Place.":
    { ru: "Ход 1 из 2 — F4 стоит вертикально в колонке 7, стена из 4 клеток A7–D7. Поставьте любую фигуру на A6 — клетку пола сразу слева от стены: так откроется подъём слева. Выберите F01–F03, кликните A6 и нажмите «Установить».", be: "Ход 1 з 2 — F4 стаіць вертыкальна ў калонцы 7, сцяна з 4 клетак A7–D7. Пастаўце любую фігуру на A6 — клетку падлогі адразу злева ад сцяны: так адчыніцца ўздым злева. Выберыце F01–F03, клікніце A6 і націсніце «Усталяваць»." },
  "Move 2 of 2 — the ascent is open. Now put F01 (Mono) on A8, the floor cell directly RIGHT of the wall. That leaves a 3-cell descent from the wall top. Only F01 shortens the step: F05 would raise the step instead. Click A8, then Place — Next unlocks after both checked moves.":
    { ru: "Ход 2 из 2 — подъём открыт. Теперь поставьте F01 (Mono) на A8, клетку пола прямо СПРАВА от стены. Так спуск со стены станет трёхклеточным. Ступень укорачивает только F01: F05, наоборот, увеличит её. Кликните A8, «Установить» — «Далее» откроется после обоих проверенных ходов.", be: "Ход 2 з 2 — уздым адчынены. Цяпер пастаўце F01 (Mono) на A8, клетку падлогі проста СПРАВА ад сцяны. Так спуск са сцяны стане трохклеткавым. Прыступку скарачае толькі F01: F05, наадварот, павялічыць яе. Клікніце A8, «Усталяваць» — «Далей» адчыніцца пасля абодвух правераных хадоў." },
  "Only F01 (Mono) works for the descent step here — F05 raises the step instead of lowering it.":
    { ru: "Для ступени спуска здесь подходит только F01 (Mono) — F05 не уменьшает, а увеличивает высоту ступени.", be: "Для прыступкі спуску тут падыходзіць толькі F01 (Mono) — F05 не памяншае, а павялічвае вышыню прыступкі." },
  "One move left: F01 on A8 (right of the wall).": { ru: "Остался один ход: F01 на A8 (справа от стены).", be: "Застаўся адзін ход: F01 на A8 (справа ад сцяны)." },
  "Two checked moves: left figure for the ascent, then F01 on the right for the descent.":
    { ru: "Два проверенных хода: фигура слева для подъёма, затем F01 справа для спуска.", be: "Два правераныя хады: фігура злева для ўздыму, потым F01 справа для спуску." },
  "— The last request may not be repeated: the figure your opponent just asked you to place cannot be the one you ask them for next.":
    { ru: "— Последний запрос нельзя повторять: фигуру, которую соперник только что попросил вас установить, нельзя запросить у него в ответ.", be: "— Апошні запыт нельга паўтараць: фігуру, якую сапернік толькі што папрасіў вас усталяваць, нельга запытаць у яго ў адказ." },
  "The figure your opponent just requested from you is greyed out here: the last request may not be repeated.":
    { ru: "Фигура, которую соперник только что запросил у вас, здесь погашена: последний запрос не повторяется.", be: "Фігура, якую сапернік толькі што запытаў у вас, тут пагашаная: апошні запыт не паўтараецца." },
  "STEP 9 OF 10 — FAIR PLAY, BOTH WAYS": { ru: "ШАГ 9 ИЗ 10 — FAIR PLAY, В ОБЕ СТОРОНЫ", be: "КРОК 9 З 10 — FAIR PLAY, У АБОДВА БАКІ" },
  "Your opponent can say yes — or no": { ru: "Соперник может согласиться — или отказать", be: "Сапернік можа згодзіцца — або адмовіць" },
  "The red ghost is the same overhang from the rules overview: one cell rests on the ledge, three hang over open air ({pct}% of the contact footprint). Your opponent may say yes or no — here you see both answers, not just the happy path.":
    { ru: "Красный контур — тот же навес из обзора правил: одна клетка опирается на уступ, три висят над пустотой ({pct}% опорного контура). Соперник может сказать «да» или «нет» — здесь показаны оба ответа, а не только удачный.", be: "Чырвоны контур — той жа навес з агляду правілаў: адна клетка абапіраецца на прыступку, тры вісяць над пустатой ({pct}% апорнага контуру). Сапернік можа сказаць «так» ці «не» — тут паказаны абодва адказы, а не толькі ўдалы." },
  "✓ Opponent confirms": { ru: "✓ Соперник соглашается", be: "✓ Сапернік згодзіцца" },
  "✗ Opponent declines": { ru: "✗ Соперник отказывает", be: "✗ Сапернік адмаўляе" },
  "Placed — both players confirmed it.": { ru: "Установлено — оба игрока подтвердили.", be: "Усталявана — абодва гульцы пацвердзілі." },
  "Placement allowed — but the return path is sealed: 44d loss.": { ru: "Ход разрешён — но путь в контейнер отрезан: поражение по 44d.", be: "Ход дазволены — але шлях у кантэйнер адрэзаны: паражэнне па 44d." },
  "Placement allowed.": { ru: "Ход разрешён.", be: "Ход дазволены." },
  "In a real match, your opponent explicitly agrees to this exact placement before it's allowed — never automatic, never one-sided.":
    { ru: "В настоящем матче соперник явно соглашается именно на эту установку, прежде чем она будет разрешена, — никогда автоматически, никогда в одностороннем порядке.", be: "У сапраўдным матчы сапернік відавочна згаджаецца менавіта на гэтую ўстаноўку, перш чым яна будзе дазволена, — ніколі аўтаматычна, ніколі ў аднабаковым парадку." },
  "See the decline instead →": { ru: "Посмотреть отказ →", be: "Паглядзець адмову →" },
  "Declined — nothing was placed.": { ru: "Отказано — ничего не установлено.", be: "Адмоўлена — нічога не ўсталявана." },
  "Your opponent can also say no. Nothing is placed — you keep the figure and try somewhere else.":
    { ru: "Соперник может и отказать. Ничего не установлено — фигура остаётся у вас, пробуйте другое место.", be: "Сапернік можа і адмовіць. Нічога не ўсталявана — фігура застаецца ў вас, паспрабуйце іншае месца." },
  "See the confirm instead →": { ru: "Посмотреть согласие →", be: "Паглядзець згоду →" },
  "STEP 10 OF 10 — HOW TO ACTUALLY WIN": { ru: "ШАГ 10 ИЗ 10 — КАК В САМОМ ДЕЛЕ ВЫИГРЫВАТЬ", be: "КРОК 10 З 10 — ЯК У САМЫМ ДЗЕЛЕ ВЫЙГРАВАЦЬ" },
  "A few things worth watching for": { ru: "Немного о том, на что стоит обращать внимание", be: "Немнога пра тое, на што варта звяртаць увагу" },
  "— Keep rows in play as long as possible — avoid creating dead cells.": { ru: "— Держите ряды «в игре» как можно дольше — не создавайте мёртвых клеток.", be: "— Трымайце рады «у гульні» як мага даўжэй — не стварайце мёртвых клетак." },
  "— Hand your opponent the more awkward figure when you get to choose.": { ru: "— При выборе передавайте сопернику самую неудобную фигуру.", be: "— Пры выбары перадавайце саперніку самую нязручную фігуру." },
  "— Avoid building tall steps that cost you extra moves to fix later.": { ru: "— Не наращивайте высокие ступени, за которые потом придётся платить лишними ходами.", be: "— Не нарашчайце высокія прыступкі, за якія потым прыйдзецца заплаціць лішнімі ходамі." },
  "— Keep an eye on passability across the whole container.": { ru: "— Следите за проходимостью всего контейнера.", be: "— Сачыце за праходнасцю ўсяго кантэйнера." },
  "— Don't leave narrow bottlenecks.": { ru: "— Не оставляйте узких «бутылочных горлышек».", be: "— Не пакідайце вузкіх «бутэлечных гарлавін»." },
  "Finish tutorial →": { ru: "Завершить обучение →", be: "Завершыць навучанне →" },
  "Your adventure at PuzzleStow has begun": { ru: "Ваше приключение в PuzzleStow началось", be: "Ваша прыгода ў PuzzleStow пачалася" },
  "A long but exciting and interesting road ahead. But the nearest goal is already in sight. Don't stop and go forward. Win ten times first, successfully pass the exam, and advance to the Lodar 15X10 level. Good luck in your promotion on the Lodar staircase!":
    { ru: "Впереди долгая, но увлекательная и интересная дорога. А ближайшая цель уже видна. Не останавливайтесь и идите вперёд. Сначала выиграйте десять раз, успешно сдайте экзамен и переходите на уровень Lodar 15×10. Удачи на лестнице Лодара!", be: "Паперадзе доўгая, але захапляльная і цікавая дарога. А бліжэйшая мэта ўжо відна. Не спыняйцеся і ідзіце наперад. Спачатку выйграйце дзесяць разоў, паспяхова складзеце экзамен і пераходзіце на ўзровень Lodar 15×10. Поспеху на лесвіцы Лодара!" },
  "«Новичок» badge earned — Practice is now unlocked.":
    { ru: "Значок «Новичок» получен — Практика открыта.", be: "Значак «Новічак» атрыманы — Трэніроўка адчынена." },
  "Continue to free sandbox →": { ru: "Продолжить в свободной песочнице →", be: "Працягнуць у вольнай пясочніцы →" },
  "SELECTED — {label}": { ru: "ВЫБРАНО — {label}", be: "ВЫБРАНА — {label}" },
  "Click {what} on the container.": { ru: "Нажмите {what} в контейнере.", be: "Націсніце {what} у кантэйнеры." },
  "the red dot first, then the second dot": { ru: "сначала красную точку, затем вторую", be: "спачатку чырвоную кропку, потым другую" },
  "a cell": { ru: "клетку", be: "клетку" },
  "Reset points": { ru: "Сбросить точки", be: "Скінуць кропкі" },
  "Pick a figure in the list above to start placing.": { ru: "Выберите фигуру в списке выше, чтобы начать установку.", be: "Выберыце фігуру ў спісе вышэй, каб пачаць ўстаноўку." },
  "Pick a figure in the list to the left to start placing.": { ru: "Выберите фигуру в списке слева, чтобы начать установку.", be: "Выберыце фігуру ў спісе злева, каб пачаць ўстаноўку." },
  "MY FIGURES — ONE SET OF 27": { ru: "МОИ ФИГУРЫ — ОДИН НАБОР ИЗ 27", be: "МАЕ ФІГУРЫ — АДЗІН НАБОР З 27" },
  "ONE SET OF 27 FIGURES": { ru: "ОДИН НАБОР ИЗ 27 ФИГУР", be: "АДЗІН НАБОР З 27 ФІГУР" },
  "{n} of 27 left": { ru: "Осталось {n} из 27", be: "Засталося {n} з 27" },
  "The set is complete — all 27 figures are placed.": { ru: "Набор исчерпан — все 27 фигур установлены.", be: "Набор вычарпаны — усе 27 фігур устаноўлены." },
  "Undo": { ru: "Отменить", be: "Скасаваць" },
  "Redo": { ru: "Повторить", be: "Паўтарыць" },
  "Reset session": { ru: "Сбросить сессию", be: "Скінуць сесію" },
  "Save to file…": { ru: "Сохранить в файл…", be: "Захаваць у файл…" },
  "Load from file…": { ru: "Загрузить из файла…", be: "Загрузіць з файла…" },
  "HISTORY": { ru: "ИСТОРИЯ ХОДОВ", be: "ГІСТОРЫЯ ХАДОЎ" },
  "Start": { ru: "Начало", be: "Пачатак" },
  "Move {seq}: {notation}": { ru: "Ход {seq}: {notation}", be: "Ход {seq}: {notation}" },
  "{current} of {total}": { ru: "{current} из {total}", be: "{current} з {total}" },
  "No moves yet — pick a figure and place it.": { ru: "Ходов ещё нет — выберите фигуру и установите её.", be: "Хадоў яшчэ няма — выберыце фігуру і ўстанавіце яе." },
  "Last move: {label} — {notation}": { ru: "Последний ход: {label} — {notation}", be: "Апошні ход: {label} — {notation}" },
  "Figure {id} already used in this session.": { ru: "Фигура {id} уже использована в этой сессии.", be: "Фігура {id} ужо выкарыстана ў гэтай сесіі." },
  "(already placed in this session)": { ru: "(уже установлена в контейнере)", be: "(ужо ўстаноўлена ў кантэйнеры)" },
  "Session saved to {file}.": { ru: "Сессия сохранена в файл {file}.", be: "Сесія захавана ў файл {file}." },
  "Session loaded from {file}.": { ru: "Сессия загружена из файла {file}.", be: "Сесія загружана з файла {file}." },
  "Failed to save the session to a file.": { ru: "Не удалось сохранить сессию в файл.", be: "Не ўдалося захаваць сесію ў файл." },
  "That file is not a valid puzzlestow-match record.": { ru: "Этот файл не является корректной записью puzzlestow-match.", be: "Гэты файл не з'яўляецца карэктным запісам puzzlestow-match." },
}

/** Rule-overview panels (Sandbox tutorial step 3): per-language structured content. */
export const RULE_OVERVIEW_PANELS: Record<Lang, { title: string; headline: string; body: string; note: string }[]> = {
  EN: [
    { title: "SUPPORT", headline: "Every piece needs something to rest on",
      body: "Nothing in the container may float — every figure must touch the floor, or an already-placed piece, somewhere. Watch what happens when we try to drop a piece straight into empty air:",
      note: "Hard rule — unlike the overhang that will be shown further on, there's no fair-play exception for it." },
    { title: "STEPS", headline: "Cargo can't cross a step taller than 3 cells",
      body: "F05 stands 5 cells high inside the container — the entrance itself stays open. It is a wall, not a pit: no build-up on the near side lets cargo cross it. Here a Mono on the far side is rejected, even though its target cell is empty and on the floor:",
      note: "A step of 2 or 3 cells is passable. A 5-high wall at the entrance is a 44d loss; placed further in, it still blocks both directions until a landing step is prepared on the far side BEFORE the wall goes up. Adding cargo afterwards cannot reduce that height." },
    { title: "OVERHANG & FAIR PLAY", headline: "Most of a piece can hang over empty space — up to a point",
      body: "A figure doesn’t need every cell supported, only enough of it does. Here, one corner of this figure rests on a small ledge; the rest hangs over open air:",
      note: "Over 50% unsupported needs the opponent’s explicit fair-play OK — you’ll walk through exactly how that works, both ways, later in this tutorial." },
    { title: "RETURN PATH", headline: "You may trap yourself — the system will not refuse the move",
      body: "Rule 44d: after setting cargo down the loader must still be able to pass — at the entrance that means walking in from A0 and out again under the same ≤3-step rule. The engine allows the placement and only reports the consequence — it does not rescue you. Here a 4-cell figure is placed right at the entrance and cuts the path into the container:",
      note: "A 3-cell stack at the entrance is still passable. Four cells cut the route forward: the placement is legal, but it is a 44d loss. It is about the loader getting through to the next spot, not about the figure's shape." },
  ],
  RU: [
    { title: "ОПОРА", headline: "Каждой фигуре нужно, на что опереться",
      body: "В контейнере ничто не может висеть — каждая фигура где-то обязана касаться пола или уже установленной фигуры. Посмотрите, что происходит, когда мы пытаемся опустить фигуру прямо в пустоту:",
      note: "Жёсткое правило — в отличие от навеса, который будет показан дальше, fair-play-исключения для него нет." },
    { title: "СТУПЕНИ", headline: "Груз не может пересечь ступень выше 3 клеток",
      body: "Здесь F05 стоит вертикально внутри контейнера на высоту 5 клеток — сам вход остаётся открытым. Это стена, а не обрыв: наращиванием со своей стороны её не преодолеть. Попытка поставить фигуру по ту сторону отклоняется, хотя целевая клетка пуста и лежит на полу:",
      note: "Ступень в 2 или 3 клетки проходима. Стенка в 5 клеток у самого входа — поражение по 44d; поставленная правее, она всё равно запирает проход в обе стороны, если заранее не подготовлена ступень для спуска справа. Догрузкой после стены высоту уже не уменьшить." },
    { title: "НАВЕС И FAIR PLAY", headline: "Большая часть фигуры может висеть над пустотой — но лишь до предела",
      body: "Фигуре не обязана иметь опору под каждой клеткой — достаточно достаточной её части. Здесь один угол этой фигуры опирается на небольшой уступ; остальное висит над пустотой:",
      note: "Свес более 50% требует явного fair-play-согласия соперника — чуть позже в этом обучении вы пройдёте, как это работает, в обе стороны." },
    { title: "ПУТЬ НАЗАД", headline: "Замуровать себя можно — система не запретит ход",
      body: "Правило 44d: после установки груза грузчик должен сохранить проход — у входа это означает войти со стороны A0 и выйти обратно по тому же правилу ступеней ≤ 3. Движок разрешает установку и лишь показывает последствие — он не спасает игрока. Здесь у самого входа поставлена фигура высотой 4 клетки, и путь в контейнер отрезан:",
      note: "Стопка в 3 клетки у входа ещё проходима. Стопка в 4 клетки отрезает путь вперёд: ход законный, но это поражение по 44d. Дело о проходе грузчика к следующему месту, а не о форме фигуры." },
  ],
  BY: [
    { title: "АПОРА", headline: "Кожнай фігуры патрэбна апора",
      body: "У кантэйнеры нішто не можа вісець — кожная фігура дзе-небудзь абавязана дакранацца падлогі ці ўжо ўсталяванай фігуры. Паглядзіце, што адбываецца, калі мы спрабуем апусціць фігуру проста ў пустату:",
      note: "Жорсткае правіла — у адрозненне ад навесу, які будзе паказаны далей, fair-play-выключэння для яго няма." },
    { title: "ПРЫСТУПКІ", headline: "Груз не можа перасекчы прыступку вышэйшай за 3 клеткі",
      body: "Тут F05 стаіць вертыкальна ўсярэдзіне кантэйнера на вышыню 5 клетак — сам уваход застаецца адкрытым. Гэта сцяна, а не абрыў: нарошчваннем з бліжэйшага боку яе не пераадолець. Спроба паставіць фігуру на другі бок адхіляецца, хоць мэтавая клетка пустая і ляжыць на падлозе:",
      note: "Прыступка ў 2 ці 3 клеткі праходная. Сцяна ў 5 клетак ля самага ўваходу — паражэнне па 44d; пастаўленая далей, яна ўсё роўна замыкае праход у абодва бакі, калі загадзя не падрыхтавана прыступка для спуску справа. Дагрузкай пасля сцяны вышыню ўжо не зменшыць." },
    { title: "НАВЕС І FAIR PLAY", headline: "Большая частка фігуры можа вісець над пустатай — але толькі да мяжы",
      body: "Фігуры не абавязкова мець апору пад кожнай клеткай — хопіць дастатковай яе часткі. Тут адзін вугал гэтай фігуры абапіраецца на невялікую прыступку; астатняе висіць над пустатай:",
      note: "Звіс больш за 50% патрабуе відавочнай fair-play-згоды саперніка — крыху пазней у гэтым навучанні вы пройдзеце, як гэта працуе, у абодва бакі." },
    { title: "ШЛЯХ НАЗАД", headline: "Замуравацца можна — сістэма не забароніць ход",
      body: "Правіла 44d: пасля ўстаноўкі груза грузчык павінен захаваць праход — ля ўваходу гэта значыць увайсці з боку A0 і выйсці назад па тым жа правіле прыступак ≤ 3. Рухавік дазваляе ўстаноўку і толькі паказвае наступствы — ён не ратуе гульца. Тут каля самага ўваходу пастаўлена фігура вышынёй 4 клеткі, і шлях у кантэйнер адрэзаны:",
      note: "Стопка ў 3 клеткі ля ўваходу яшчэ праходная. Стопка ў 4 клеткі адразае шлях наперад: ход законны, але гэта паражэнне па 44d. Справа пра праход грузчыка да наступнага месца, а не пра форму фігуры." },
  ],
}

/** Gated preview (signed-out pages). */
const GATED: Dict = {
  "Sign in to play Practice": { ru: "Войдите, чтобы играть в Тренировку", be: "Увайдзіце, каб гуляць у Трэніроўку" },
  "Practice runs against the built-in algorithmic engine — unrated, for training. Sign in to unlock it.":
    { ru: "Тренировка проходит против встроенного алгоритмического движка — без рейтинга, для обучения. Войдите, чтобы открыть.", be: "Трэніроўка ідзе супраць убудаванага алгарытмічнага рухавіка — без рэйтынгу, для навучання. Увайдзіце, каб адчыніць." },
  "An unrated match against the algorithmic engine, at your chosen difficulty": { ru: "Нерейтинговый матч против алгоритмического движка, на выбранной вами сложности", be: "Нерэйтынгавы матч супраць алгарытмічнага рухавіка, на выбранай вамі складанасці" },
  "The same rules and validation as a real match, with nothing at stake": { ru: "Те же правила и проверки, что в настоящем матче, но без ставок", be: "Тыя ж правілы і праверкі, што ў сапраўдным матчы, але без стаўак" },
  "A live log of every move, with PDF export when the match ends": { ru: "Живая история каждого хода, с экспортом в PDF по окончании матча", be: "Жывая гісторыя кожнага ходу, з экспартам у PDF па заканчэнні матча" },
  "Finish the Sandbox tutorial first": { ru: "Сначала пройдите обучение в Песочнице", be: "Спачатку прайдзіце навучанне ў Пясочніцы" },
  "Practice unlocks with the «Новичок» badge, awarded when you complete the 10-step tutorial.":
    { ru: "Практика открывается со значком «Новичок» — он выдаётся после прохождения 10-шагового обучения.", be: "Трэніроўка адчыняецца са значкам «Новічак» — ён выдаецца пасля праходжання 10-крокавага навучання." },
  "Rated Play unlocks with the «Новичок» badge, awarded when you complete the 10-step tutorial.":
    { ru: "Рейтинговая игра открывается со значком «Новичок» — он выдаётся после прохождения 10-шагового обучения.", be: "Рэйтынгавая гульня адчыняецца са значкам «Новічак» — ён выдаецца пасля праходжання 10-крокавага навучання." },
  "Go to Sandbox tutorial": { ru: "Перейти к обучению в Песочнице", be: "Перайсці да навучання ў Пясочніцы" },
  "After Sandbox tutorial": { ru: "После обучения в Песочнице", be: "Пасля навучання ў Пясочніцы" },
  "Practice →": { ru: "Тренировка →", be: "Трэніроўка →" },
  "Sign in to use the Sandbox": { ru: "Войдите, чтобы открыть Песочницу", be: "Увайдзіце, каб адчыніць Пясочніцу" },
  "Free placement, rule highlights, and a step-by-step tutorial — sign in to start experimenting.":
    { ru: "Свободная установка, подсветка правил и пошаговое обучение — войдите, чтобы начать эксперименты.", be: "Вольная ўстаноўка, падсветка правіл і пакрокавае навучанне — увайдзіце, каб пачаць эксперыменты." },
  "A 10-step guided tutorial: your first placement, notation, the step-height rule, fair play and strategy explained live": { ru: "Обучающий тур из 10 шагов: первая установка, нотация, правила высоты ступеней и навеса, честная игра и стратегия с живыми примерами", be: "Навучальны тур з 10 крокаў: першая ўстаноўка, натацыя, правілы вышыні прыступак і навесу, сумленная гульня і стратэгія з жывымі прыкладамі" },
  "Free placement of all 27 figures afterward, with no limits or scoring": { ru: "После обучения — свободная установка всех 27 фигур, без ограничений и подсчёта очков", be: "Пасля навучання — вольная ўстаноўка ўсіх 27 фігур, без абмежаванняў і падліку ачкоў" },
  "Toggleable highlights for every placement rule (support, steps, overhang, return path)": { ru: "Включаемые подсветки для каждого правила установки (опора, ступени, навес, путь назад)", be: "Уключальныя падсветкі для кожнага правілы ўстаноўкі (апора, прыступкі, навес, шлях назад)" },
}

/** Auth page. */
const AUTH: Dict = {
  "Password updated": { ru: "Пароль обновлён", be: "Пароль абноўлены" },
  "Your new password is set. You're already signed in with it.": { ru: "Новый пароль установлен. Вы уже вошли с ним.", be: "Новы пароль усталяваны. Вы ўжо ўвайшлі з ім." },
  "Continue": { ru: "Продолжить", be: "Працягнуць" },
  "Link expired": { ru: "Ссылка устарела", be: "Спасылка састарэла" },
  "This password reset link has expired or was already used. Request a new one from the sign-in page.":
    { ru: "Ссылка сброса пароля устарела или уже была использована. Запросите новую на странице входа.", be: "Спасылка скіду пароля састарэла ці ўжо была выкарыстана. Запытайце новую на старонцы ўваходу." },
  "Back to sign in": { ru: "Вернуться ко входу", be: "Вярнуцца да ўваходу" },
  "Preparing password reset…": { ru: "Подготавливаем сброс пароля…", be: "Рыхтуем скід пароля…" },
  "Verifying your reset link, one moment…": { ru: "Проверяем ссылку сброса, минуту…", be: "Правяраем спасылку скіду, хвіліну…" },
  "Set a new password": { ru: "Задайте новый пароль", be: "Задайце новы пароль" },
  "Choose a new password for your account.": { ru: "Выберите новый пароль для своего аккаунта.", be: "Выберыце новы пароль для свайго акаўнта." },
  "New password": { ru: "Новый пароль", be: "Новы пароль" },
  "Confirm new password": { ru: "Подтвердите новый пароль", be: "Пацвердзіце новы пароль" },
  "Minimum 8 characters": { ru: "Минимум 8 символов", be: "Мінімум 8 сімвалаў" },
  "Passwords do not match": { ru: "Пароли не совпадают", be: "Паралі не супадаюць" },
  "Saving…": { ru: "Сохраняем…", be: "Захоўваем…" },
  "Save new password": { ru: "Сохранить новый пароль", be: "Захаваць новы пароль" },
  "Check your email": { ru: "Проверьте почту", be: "Праверце пошту" },
  "We sent a password reset link to {email}. Follow it to choose a new password.":
    { ru: "Мы отправили ссылку сброса пароля на {email}. Перейдите по ней, чтобы задать новый пароль.", be: "Мы адправілі спасылку скіду пароля на {email}. Перайдзіце па ёй, каб задатаць новы пароль." },
  "Reset your password": { ru: "Сброс пароля", be: "Скінуць пароль" },
  "Enter your email and we'll send you a reset link.": { ru: "Введите почту, и мы отправим вам ссылку сброса.", be: "Увядзіце пошту, і мы адправім вам спасылку скіду." },
  "Email": { ru: "Почта", be: "Пошта" },
  "Sending…": { ru: "Отправляем…", be: "Адпраўляем…" },
  "Send reset link": { ru: "Отправить ссылку сброса", be: "Адправіць спасылку скіду" },
  "Enter a valid email address": { ru: "Введите корректный адрес почты", be: "Увядзіце карэктны адрас пошты" },
  "We sent a confirmation link to {email}. Follow it to activate your account.":
    { ru: "Мы отправили ссылку подтверждения на {email}. Перейдите по ней, чтобы активировать аккаунт.", be: "Мы адправілі спасылку пацверджання на {email}. Перайдзіце па ёй, каб актываваць акаўнт." },
  "Resend (available after 60s)": { ru: "Отправить снова (доступно через 60 с)", be: "Адправіць зноў (даступна праз 60 с)" },
  "Required": { ru: "Обязательное поле", be: "Абавязковае поле" },
  "You must agree to the rules to continue": { ru: "Чтобы продолжить, нужно согласиться с правилами", be: "Каб працягнуць, трэба згодзіцца з правіламі" },
  "This email is already used": { ru: "Эта почта уже занята", be: "Гэтая пошта ўжо занята" },
  "Incorrect email or password": { ru: "Неверная почта или пароль", be: "Няправільная пошта ці пароль" },
  "Sign in": { ru: "Войти", be: "Увайсці" },
  "Signing in…": { ru: "Входим…", be: "Уваходзім…" },
  "New here?": { ru: "Впервые здесь?", be: "Упершыню тут?" },
  "Create an account": { ru: "Создать аккаунт", be: "Стварыць акаўнт" },
  "Password": { ru: "Пароль", be: "Пароль" },
  "Show": { ru: "Показать", be: "Паказаць" },
  "Hide": { ru: "Скрыть", be: "Схаваць" },
  "Forgot password?": { ru: "Забыли пароль?", be: "Забылі пароль?" },
  "Continue with Telegram": { ru: "Продолжить с Telegram", be: "Працягнуць з Telegram" },
  "(optional)": { ru: "(необязательно)", be: "(неабавязкова)" },
  "Create Account": { ru: "Создать аккаунт", be: "Стварыць акаўнт" },
  "Creating account…": { ru: "Создаём аккаунт…", be: "Ствараем акаўнт…" },
  "Already registered?": { ru: "Уже зарегистрированы?", be: "Ужо зарэгістраваны?" },
  "First Name": { ru: "Имя", be: "Імя" },
  "Last Name": { ru: "Фамилия", be: "Прозвішча" },
  "Address": { ru: "Адрес", be: "Адрас" },
  "Birth date": { ru: "Дата рождения", be: "Дата нараджэння" },
  "Nickname": { ru: "Ник", be: "Мянушка" },
  "Optional": { ru: "Необязательно", be: "Неабавязкова" },
  "Use nickname on PuzzleStow": { ru: "Использовать ник на PuzzleStow", be: "Выкарыстоўваць мянушку на PuzzleStow" },
  "Your nickname replaces your display name on leaderboards, match history, and badges — in PuzzleStow only, not on PairSec service bookings.":
    { ru: "Ник заменяет ваше отображаемое имя в таблицах лидеров, истории матчей и значках — только на PuzzleStow, не в заказах услуг PairSec.", be: "Мянушка замяняе адлюстраванае імя ў табліцах лідараў, гісторыі матчаў і значках — толькі на PuzzleStow, не ў заказах паслуг PairSec." },
  "Confirm Password": { ru: "Подтвердите пароль", be: "Пацвердзіце пароль" },
  "I have read and agree to the game rules and terms of use": { ru: "Я прочитал(а) и согласен(на) с правилами игры и условиями использования", be: "Я прачытаў(ла) і згодзен(на) з правіламі гульні і ўмовамі карыстання" },
  "Send me news and updates about PuzzleStow": { ru: "Присылать мне новости и обновления PuzzleStow", be: "Дасылаць мне навіны і абнаўленні PuzzleStow" },
  "Telegram signs you in, or attaches to the account you are already using. Email stays available either way.":
    { ru: "Telegram входит в аккаунт или привязывается к тому, которым вы уже пользуетесь. Почта остаётся доступной в любом случае.", be: "Telegram уваходзіць у акаўнт або прывязваецца да таго, якім вы ўжо карыстаецеся. Пошта застаецца даступнай у любым выпадку." },
  "Confirm your Telegram account to sign in or create a PuzzleStow account.":
    { ru: "Подтвердите аккаунт Telegram, чтобы войти или создать аккаунт PuzzleStow.", be: "Пацвердзіце акаўнт Telegram, каб увайсці або стварыць акаўнт PuzzleStow." },
  "Confirm your Telegram account to attach it to this profile. The bot and the site will then share one player.":
    { ru: "Подтвердите аккаунт Telegram, чтобы привязать его к этому профилю. Бот и сайт будут видеть одного игрока.", be: "Пацвердзіце акаўнт Telegram, каб прывязаць яго да гэтага профілю. Бот і сайт будуць бачыць аднаго гульца." },
  "Telegram did not confirm the sign-in. Try again.":
    { ru: "Telegram не подтвердил вход. Попробуйте ещё раз.", be: "Telegram не пацвердзіў уваход. Паспрабуйце яшчэ раз." },
  "The Telegram widget could not load. Check your connection and try again.":
    { ru: "Не удалось загрузить виджет Telegram. Проверьте соединение и повторите.", be: "Не ўдалося загрузіць віджэт Telegram. Праверце злучэнне і паўтарыце." },
  "The Telegram widget only works on {host}. Open that address to sign in with Telegram.":
    { ru: "Виджет Telegram работает только на {host}. Откройте этот адрес, чтобы войти через Telegram.", be: "Віджэт Telegram працуе толькі на {host}. Адкрыйце гэты адрас, каб увайсці праз Telegram." },
  "Link Telegram": { ru: "Привязать Telegram", be: "Прывязаць Telegram" },
  "Link your Telegram account so the bot and the site share one player.":
    { ru: "Привяжите аккаунт Telegram, чтобы бот и сайт видели одного игрока.", be: "Прывявіце акаўнт Telegram, каб бот і сайт бачылі аднаго гульца." },
  "Linked to Telegram ID {id}.": { ru: "Привязан Telegram ID {id}.", be: "Прывязаны Telegram ID {id}." },
  "TELEGRAM": { ru: "TELEGRAM", be: "TELEGRAM" },
  "Close": { ru: "Закрыть", be: "Закрыць" },
}

/** Profile page. */
const PROFILE: Dict = {
  "Loading your profile…": { ru: "Загружаем ваш профиль…", be: "Загружаем ваш профіль…" },
  "Couldn't load your profile: {err}": { ru: "Не удалось загрузить профиль: {err}", be: "Не ўдалося загрузіць профіль: {err}" },
  "The server did not receive your sign-in token. A VPN or proxy browser extension is the usual reason — switch it off for this site and retry.": {
    ru: "Сервер не получил ваш токен входа. Обычная причина — расширение VPN или прокси в браузере: отключите его для этого сайта и повторите.",
    be: "Сервер не атрымаў ваш токен уваходу. Звычайная прычына — пашырэнне VPN або проксі ў браўзеры: адключыце яго для гэтага сайта і паўтарыце.",
  },
  "Retry": { ru: "Повторить", be: "Паўтарыць" },
  "PROFILE": { ru: "ПРОФИЛЬ", be: "ПРОФІЛЬ" },
  "Account Settings": { ru: "Настройки аккаунта", be: "Налады акаўнта" },
  "IDENTITY": { ru: "ЛИЧНОСТЬ", be: "АСОБА" },
  "Avatar": { ru: "Аватар", be: "Аватар" },
  "Uploading…": { ru: "Загружаем…", be: "Загружаем…" },
  "Change avatar": { ru: "Сменить аватар", be: "Змяніць аватар" },
  "DISPLAY NAME": { ru: "ОТОБРАЖАЕМОЕ ИМЯ", be: "АДЛЮСТРАВАНАЕ ІМЯ" },
  "ADDRESS": { ru: "АДРЕС", be: "АДРАС" },
  "BIRTH DATE": { ru: "ДАТА РОЖДЕНИЯ", be: "ДАТА НАРАДЖЭННЯ" },
  "Address is required": { ru: "Укажите адрес", be: "Укажыце адрас" },
  "NICKNAME": { ru: "НИК", be: "МЯНУШКА" },
  "Use nickname": { ru: "Использовать ник", be: "Выкарыстоўваць мянушку" },
  "When checked, your nickname replaces your display name on PuzzleStow leaderboards, match history, profile cards, and Lodar Path badges.":
    { ru: "Если включено, ник заменяет отображаемое имя в таблицах лидеров PuzzleStow, истории матчей, карточках профиля и значках Пути Лодара.", be: "Калі ўключана, мянушка замяняе адлюстраванае імя ў табліцах лідараў PuzzleStow, гісторыі матчаў, картках профілю і значках Шляху Лодара." },
  "SHOWN AS IN PUZZLESTOW": { ru: "КАК ОТОБРАЖАЕТСЯ В PUZZLESTOW", be: "ЯК АДЛЮСТРОЎВАЕЦЦА Ў PUZZLESTOW" },
  "PAIRSEC SCOPE NOTE": { ru: "ПРИМЕЧАНИЕ О ГРАНИЦАХ В PAIRSEC", be: "ЗАЎВАГА ПРА МЕЖЫ Ў PAIRSEC" },
  "This nickname toggle applies to PuzzleStow display only. It does not affect how your identity is shown for PairSec service bookings — PairSec's trust model relies on transparent identity for in-person services.":
    { ru: "Переключатель ника действует только на отображение в PuzzleStow. Он не влияет на то, как ваша личность показывается в заказах услуг PairSec — модель доверия PairSec опирается на прозрачную личность при очных услугах.", be: "Пераключальнік мянушкі дзейнічае толькі на адлюстраванне ў PuzzleStow. Ён не ўплывае на тое, як ваша асоба паказваецца ў заказах паслуг PairSec — мадэль даверу PairSec абапіраецца на празрыстую асобу пры вочных паслугах." },
  "Send me news and updates": { ru: "Присылать новости и обновления", be: "Дасылаць навіны і абнаўленні" },
  "Same subscription set at Sign Up — toggle it on or off any time, then Save Changes.":
    { ru: "Та же подписка, что и при регистрации — переключайте в любое время, затем «Сохранить изменения».", be: "Тая ж падпіска, што і пры рэгістрацыі — пераключайце калі заўгодна, потым «Захаваць змены»." },
  "Save Changes": { ru: "Сохранить изменения", be: "Захаваць змены" },
  "Cancel": { ru: "Отмена", be: "Скасаванне" },
  "Your changes have been saved.": { ru: "Изменения сохранены.", be: "Змены захаваны." },
  "UNSAVED CHANGES": { ru: "НЕСОХРАНЁННЫЕ ИЗМЕНЕНИЯ", be: "НЕЗАХАВАНЫЯ ЗМЕНЫ" },
  "You have unsaved changes. If you leave now, they will be lost.":
    { ru: "У вас есть несохранённые изменения. Если вы уйдёте сейчас, они будут утеряны.", be: "У вас ёсць незахаваныя змены. Калі вы сыдзеце зараз, яны будуць страчаны." },
  "Stay on page": { ru: "Остаться на странице", be: "Застацца на старонцы" },
  "Discard changes": { ru: "Отбросить изменения", be: "Адкінуць змены" },
  "Tier {n} of {m}": { ru: "Ступень {n} из {m}", be: "Прыступка {n} з {m}" },
  "Could not update avatar": { ru: "Не удалось обновить аватар", be: "Не ўдалося абнавіць аватар" },
  "PROFILE INFORMATION": { ru: "ИНФОРМАЦИЯ О ПРОФИЛЕ", be: "ІНФАРМАЦЫЯ ПРА ПРОФІЛЬ" },
  "FIRST NAME": { ru: "ИМЯ", be: "ІМЯ" },
  "LAST NAME": { ru: "ФАМИЛИЯ", be: "ПРОЗВІШЧА" },
  "EMAIL": { ru: "EMAIL", be: "EMAIL" },
  "USE NICKNAME": { ru: "ИСПОЛЬЗОВАТЬ НИК", be: "ВЫКАРЫСТОЎВАЦЬ МЯНУШКУ" },
  "LONGITUDE": { ru: "ДОЛГОТА", be: "ДАЎГАТА" },
  "LATITUDE": { ru: "ШИРОТА", be: "ШЫРАТА" },
  "TELEGRAM ID": { ru: "TELEGRAM ID", be: "TELEGRAM ID" },
  "NEWS SUBSCRIPTION": { ru: "ПОДПИСКА НА НОВОСТИ", be: "ПАДПІСКА НА НАВІНЫ" },
  "NOVICE BADGE": { ru: "БЕЙДЖ «НОВИЧОК»", be: "БЭЙДЖ «НАВІЧОК»" },
  "TERMS AGREED": { ru: "УСЛОВИЯ ПРИНЯТЫ", be: "УМОВЫ ПРЫНЯТЫЯ" },
  "MEMBER SINCE": { ru: "НА САЙТЕ С", be: "НА САЙТЕ З" },
  "ACCOUNT ID": { ru: "ID АККАУНТА", be: "ID АКАЎНТА" },
  "YES": { ru: "ДА", be: "ТАК" },
  "NO": { ru: "НЕТ", be: "НЕ" },
}

/** Admin page. */
const ADMIN: Dict = {
  "Sign in required.": { ru: "Требуется вход.", be: "Патрабуецца ўваход." },
  "This page is restricted to Administrators.": { ru: "Эта страница доступна только Администраторам.", be: "Гэтая старонка даступная толькі Адміністратарам." },
  "ADMIN": { ru: "АДМИН", be: "АДМІН" },
  "Site Content": { ru: "Содержимое сайта", be: "Змесціва сайта" },
  // TO_DO.docx 55 / UC-17 — user moderation.
  "USER MODERATION": { ru: "МОДЕРАЦИЯ ПОЛЬЗОВАТЕЛЕЙ", be: "МАДЭРАЦЫЯ КАРЫСТАЧОЎ" },
  "Registered accounts and their status (UC-17). Only Administrators can change it.":
    { ru: "Зарегистрированные аккаунты и их статус (UC-17). Изменять статус может только Администратор.", be: "Зарэгістраваныя акаўнты і іх статус (UC-17). Змяняць статус можа толькі Адміністратар." },
  "USER": { ru: "ПОЛЬЗОВАТЕЛЬ", be: "КАРЫСТАЧ" },
  "ROLE": { ru: "РОЛЬ", be: "РОЛЯ" },
  "STATUS": { ru: "СТАТУС", be: "СТАТУС" },
  "ACTION": { ru: "ДЕЙСТВИЕ", be: "ДЗЕЯННЕ" },
  "ACTIVE": { ru: "АКТИВЕН", be: "АКТЫЎНЫ" },
  "DEACTIVATED": { ru: "ДЕАКТИВИРОВАН", be: "ДЭАКТЫВАВАНЫ" },
  "Deactivate": { ru: "Деактивировать", be: "Дэактываваць" },
  "Activate": { ru: "Активировать", be: "Актываваць" },
  "No users yet.": { ru: "Пользователей пока нет.", be: "Карыстачоў пакуль няма." },
  "CONFIG VARIABLES": { ru: "ПЕРЕМЕННЫЕ КОНФИГУРАЦИИ", be: "ЗМЕННЫЯ КАНФІГУРАЦЫІ" },
  "Free-form key/value pairs for whatever needs parking without a schema change. Not yet read by any page.":
    { ru: "Свободные пары ключ/значение для всего, что нужно припарковать без изменения схемы. Пока не читается ни одной страницей.", be: "Вольныя пары ключ/значэнне для ўсяго, што трэба спаркаваць без змены схемы. Пакуль не чытаецца ніводнай старонкай." },
  "Loading…": { ru: "Загрузка…", be: "Загрузка…" },
  "Save": { ru: "Сохранить", be: "Захаваць" },
  "Delete": { ru: "Удалить", be: "Выдаліць" },
  "No config variables yet.": { ru: "Переменных конфигурации пока нет.", be: "Зменных канфігурацыі пакуль няма." },
  "value": { ru: "значение", be: "значэнне" },
  "description": { ru: "описание", be: "апісанне" },
  "key": { ru: "ключ", be: "ключ" },
  "Key is required": { ru: "Ключ обязателен", be: "Ключ абавязковы" },
  "Key already exists": { ru: "Такой ключ уже есть", be: "Такі ключ ужо ёсць" },
  "Add": { ru: "Добавить", be: "Дадаць" },
  "MUSIC TRACKS": { ru: "МУЗЫКАЛЬНЫЕ ТРЕКИ", be: "МУЗЫЧНЫЯ ТРЭКІ" },
  "Which track is assigned to which page, and which one is current. Not yet wired to a real player.":
    { ru: "Какой трек назначен какой странице и какой сейчас текущий. Пока не подключено к настоящему плееру.", be: "Які трэк прызначаны якой старонцы і які цяпер бягучы. Пакуль не падключана да сапраўднага плеера." },
  "title": { ru: "название", be: "назва" },
  "audio URL": { ru: "URL аудио", be: "URL аўдыя" },
  "page": { ru: "страница", be: "старонка" },
  "No tracks yet.": { ru: "Треков пока нет.", be: "Трэкаў пакуль няма." },
  "Title is required": { ru: "Название обязательно", be: "Назва абавязковая" },
  "page (optional)": { ru: "страница (необязательно)", be: "старонка (неабавязкова)" },
  "Add track": { ru: "Добавить трек", be: "Дадаць трэк" },
  "NEWS LINE": { ru: "НОВОСТНАЯ ЛЕНТА", be: "НАВІННАЯ ЛЕНТА" },
  "Items for the news-line ticker. Not yet displayed on any public page.":
    { ru: "Элементы бегущей новостной ленты. Пока не показываются ни на одной публичной странице.", be: "Элементы навіннай стужкі. Пакуль не паказваюцца ні на адной публічнай старонцы." },
  "No news items yet.": { ru: "Новостей пока нет.", be: "Навін пакуль няма." },
  "Each language has its own title and HTML content. The ticker shows the title for the visitor’s language; clicking it opens the content in a popup.":
    { ru: "У каждого языка свой заголовок и HTML-содержимое. В бегущей строке показывается заголовок на языке посетителя; по нажатию содержимое открывается во всплывающем окне.", be: "У кожнай мове свой загаловак і HTML-змест. У бягучай страцэ паказваецца загаловак на мове наведвальніка; па націску змест адкрываецца ва ўсплывальным акне." },
  "Add news item": { ru: "Добавить новость", be: "Дадаць навіну" },
  "News title": { ru: "Заголовок новости", be: "Загаловак навіны" },
  "news title": { ru: "заголовок новости", be: "загаловак навіны" },
  "News content (HTML)": { ru: "Содержимое новости (HTML)", be: "Змест навіны (HTML)" },
  "news content (HTML)": { ru: "содержимое новости (HTML)", be: "змест навіны (HTML)" },
  "HTML is allowed in the content. It is sanitized before it reaches visitors.":
    { ru: "В содержимом разрешён HTML. Перед показом посетителям он очищается.", be: "У змесце дазволены HTML. Перад паказам наведвальнікам ён ачышчаецца." },
  "At least one title is required": { ru: "Нужен хотя бы один заголовок", be: "Патрэбны хаця б адзін загаловак" },
  "Sort order": { ru: "Порядок", be: "Парадак" },
  "Active": { ru: "Активна", be: "Актыўная" },
  "Open the news item": { ru: "Открыть новость", be: "Адкрыць навіну" },
  "No content for this news item.": { ru: "У этой новости нет содержимого.", be: "У гэтай навіны няма змесціва." },
}

/** Print & Play page. */
// TO_DO 40: localized strings for the generated Print & Play PDF templates.
// English source keys are authoritative; RU/BY are the kit's translations.
const PRINT_PLAY_PDF: Dict = {
  "Playing field": { ru: "Игровое поле", be: "Гульнявое поле" },
  "Player": { ru: "Игрок", be: "Гулец" },
  "PRINT & PLAY — Complete Pack": { ru: "PRINT & PLAY — полный комплект", be: "PRINT & PLAY — поўны камплект" },
  "All you need is a sheet of grid paper and a pen.": { ru: "Всё, что нужно, — лист бумаги в клетку и ручка.", be: "Усё, што трэба, — ліст паперы ў клетку і ручка." },
  "What's in this pack": { ru: "Что в этом наборе", be: "Што ў гэтым наборе" },
  "- 2 playing fields (15×11 and 15×10) — one per player": { ru: "- 2 игровых поля (15×11 и 15×10) — по одному на игрока", be: "- 2 гульнявыя палі (15×11 і 15×10) — па аднаму на гульца" },
  "- 27 cargo figures × 2 full sets (A and B) — already prepared, print once": { ru: "- 27 фигур-грузов × 2 полных комплекта (A и B) — уже готовы, печатать один раз", be: "- 27 фігур-грузаў × 2 поўныя камплекты (A і B) — ужо гатовыя, друкуйце адзін раз" },
  "- 2 player cards with brief rules — one per player": { ru: "- 2 карты игрока с краткими правилами — по одной на игрока", be: "- 2 карты гульца з кароткімі правіламі — па адной на гульца" },
  "- Full rules (Beta, rev. 3)": { ru: "- Полные правила (Beta, ред. 3)", be: "- Поўныя правілы (Beta, рэд. 3)" },
  "- 2 container views (15×11 Beginner and 15×10 Standard) — one player set": { ru: "- 2 вида контейнера (15×11 начальный и 15×10 стандартный) — набор одного игрока", be: "- 2 віды кантэйнера (15×11 пачатковы і 15×10 стандартны) — набор аднаго гульца" },
  "- 27 cargo figures — drawing reference with dots and numbers": { ru: "- 27 фигур-грузов — справочник для отрисовки с точками и номерами", be: "- 27 фігур-грузаў — даведнік для малявання з кропкамі і нумарамі" },
  "- 1 player card with brief rules": { ru: "- 1 карта игрока с краткими правилами", be: "- 1 карта гульца з кароткімі правіламі" },
  "- Cut-Out Figures — one set to print and cut": { ru: "- Фигуры для вырезания — один комплект для печати и резки", be: "- Фігуры для выразання — адзін камплект для друку і рэзкі" },
  "Printing": { ru: "Печать", be: "Друк" },
  "- Scale 100%. Turn off “Fit to page” — otherwise figures will not match the field.": { ru: "- Масштаб 100%. Выключите «Подогнать по странице» — иначе фигуры не совпадут с полем.", be: "- Маштаб 100%. Адключыце «Падагнаць па старонцы» — інакш фігуры не супадуць з полем." },
  "- Paper. Rules and cards — plain A4. Fields and figures — cardstock 200–250 g/m² if available.": { ru: "- Бумага. Правила и карты — обычная A4. Поля и фигуры — плотная бумага 200–250 г/м², если есть.", be: "- Папера. Правілы і карты — звычайная A4. Палі і фігуры — шчыльная папера 200–250 г/м², калі ёсць." },
  "- Cutting. Cut exactly along the outer contour of each figure and each field frame.": { ru: "- Вырезание. Режьте точно по внешнему контуру каждой фигуры и по рамке поля.", be: "- Выразаньне. Рэжце дакладна па вонкавым контуры кожнай фігуры і па рамцы поля." },
  "Scale check": { ru: "Проверка масштаба", be: "Праверка маштабу" },
  "After printing, hold a ruler to this page: the segment below must be exactly 50 mm. If not, print the field and figure pages again without scaling.":
    { ru: "После печати приложите линейку: отрезок ниже должен быть ровно 50 мм. Если нет — перепечатайте поля и фигуры без масштабирования.", be: "Пасля друку прыкладзіце лінейку: адрэзак ніжэй павінен быць роўна 50 мм. Калі не — перадрукуйце палі і фігуры без маштабавання." },
  "50 mm": { ru: "50 мм", be: "50 мм" },
  "1 cell = 16 mm · print 100% — fit to page OFF": { ru: "1 клетка = 16 мм · печать 100% — без подгонки под страницу", be: "1 клетка = 16 мм · друк 100% — без падагнаньня пад старонку" },
  "CLOSED ROWS / COLUMNS": { ru: "ЗАКРЫТЫЕ РЯДЫ / КОЛОНКИ", be: "ЗАЧЫНЕНЫЯ РАДЫ / КАЛОНКІ" },
  "Rules Summary": { ru: "Краткие правила", be: "Кароткія правілы" },
  "Support": { ru: "Опора", be: "Апора" },
  "No figure may float — every cell rests on row A or on an already placed figure.": { ru: "Фигура не может висеть — каждая клетка опирается на ряд A или на уже установленную фигуру.", be: "Фігура не можа вісець — кожная клетка абапіраецца на рад A або на ўстаноўленую фігуру." },
  "Steps (max 3)": { ru: "Ступени (макс. 3)", be: "Прыступкі (макс. 3)" },
  "Height difference between adjacent columns must not exceed 3 cells.": { ru: "Разница высот соседних колонок не должна превышать 3 клетки.", be: "Розніца вышынь суседніх калонак не павінна перавышаць 3 клеткі." },
  "Overhang": { ru: "Навес", be: "Навіс" },
  "More than half of a figure's contact footprint may not hang unsupported on any one side — overhangs on opposite sides are measured separately. Beyond the threshold the bilateral fair-play OK is required.":
    { ru: "Более половины площади соприкосновения фигуры не может висеть без опоры с одной стороны — навесы с противоположных сторон считаются отдельно. Превышение требует обоюдного согласия fair play.", be: "Больш за палову плошчы судакранання фігуры не можа вісець без апоры з аднаго боку — навісы з процілеглых бакоў лічацца асобна. Перавышэнне патрабуе абодвухога згоды fair play." },
  "Return Path": { ru: "Обратный путь", be: "Зваротны шлях" },
  "After placing a figure, a passable path back to exit A0 must remain open.": { ru: "После установки фигуры должен остаться проходимый путь обратно к выходу A0.", be: "Пасля ўстаноўкі фігуры павінен застацца праходны шлях назад да выхаду A0." },
  "Row/Column Closure": { ru: "Закрытие рядов/колонок", be: "Зачыненне радоў/калонак" },
  "Win by closing 5 rows/columns combined, or by your opponent having no legal placement.": { ru: "Победа при закрытии 5 рядов/колонок в сумме или когда у соперника нет законного хода.", be: "Перамога пры зачыненні 5 радоў/калонак у суме або калі ў саперніка няма законнага ходу." },
  "No Immediate Repeat": { ru: "Запрет повтора запроса", be: "Забарона паўтору запыту" },
  "A player may not request the same figure the opponent has just requested.": { ru: "Игрок не может запросить ту же фигуру, которую только что запросил соперник.", be: "Гулец не можа запытаць тую ж фігуру, якую толькі што запытаў сапернік." },
  "Move notation: [figure number][row1][col1][row2][col2] — e.g. figure F10 to points A12 and C14 → 10A12C14 (01 = 1)":
    { ru: "Запись хода: [номер фигуры][ряд1][кол1][ряд2][кол2] — напр. фигура F10 в точки A12 и C14 → 10A12C14 (01 = 1)", be: "Запіс ходу: [нумар фігуры][рад1][кал1][рад2][кал2] — напр. фігура F10 у кропкі A12 і C14 → 10A12C14 (01 = 1)" },
  "Figure Reference — All 27 Figures": { ru: "Справочник фигур — все 27 фигур", be: "Даведнік фігур — усе 27 фігур" },
  "Every figure carries its number and reference dots. The red dot is dot 1 — the first point you place or click (left in the original figure). When drawing figures on paper, writing the figure number inside the shape is mandatory.":
    { ru: "Каждая фигура имеет номер и контрольные точки. Красная точка — точка 1, первая точка установки (левая в исходной фигуре). При отрисовке фигур на бумаге указание номера внутри контура обязательно.", be: "Кожная фігура мае нумар і кантрольныя кропкі. Чырвоная кропка — кропка 1, першая кропка ўстаноўкі (левая ў зыходнай фігуры). Пры маляванні фігур на паперы пазначэнне нумару ўнутры контуру абавязковае." },
  "Cut-Out Figures — Set A (Player 1)": { ru: "Фигуры для вырезания — комплект A (игрок 1)", be: "Фігуры для выразання — камплект A (гулец 1)" },
  "Cut-Out Figures — Set B (Player 2)": { ru: "Фигуры для вырезания — комплект B (игрок 2)", be: "Фігуры для выразання — камплект B (гулец 2)" },
  "Cut-Out Figures — Player Set": { ru: "Фигуры для вырезания — комплект игрока", be: "Фігуры для выразання — камплект гульца" },
  "Cut along the dashed lines. Every token carries its number and reference dots (red = dot 1). Tokens are printed at the container cell scale — place them straight into the printed grids.":
    { ru: "Режьте по пунктирным линиям. Каждая фигура имеет номер и контрольные точки (красная = точка 1). Фигуры напечатаны в масштабе клетки контейнера — сразу кладите их в напечатанные поля.", be: "Рэжце па пункцірных лініях. Кожная фігура мае нумар і кантрольныя кропкі (чырвоная = кропка 1). Фігуры надрукаваныя ў маштабе клеткі кантэйнера — адразу кладзіце іх у надрукаваныя палі." },
  "Наличие номера на фигурах при отрисовке обязательно.": { ru: "Наличие номера на фигурах при отрисовке обязательно.", be: "Наяўнасць нумара на фігурах пры маляванні абавязковая." },
  "Player Card": { ru: "Карта игрока", be: "Карта гульца" },
  "Turn order": { ru: "Порядок хода", be: "Парадак ходу" },
  "1. The opponent names a figure (1–27).": { ru: "1. Соперник называет номер фигуры (1–27).", be: "1. Сапернік называе нумар фігуры (1–27)." },
  "2. Place it in your container (support, overhang ≤50% without fair play, return path to A0).": { ru: "2. Установите её в контейнер (опора, навес ≤50% без fair play, обратный путь к A0).", be: "2. Устанавіце яе ў кантэйнер (апора, навіс ≤50% без fair play, зваротны шлях да A0)." },
  "3. Report the reference coordinates to the opponent.": { ru: "3. Сообщите координаты контрольных точек сопернику.", be: "3. Паведаміце каардынаты кантрольных кропак саперніку." },
  "4. Name any figure except the one the opponent just requested.": { ru: "4. Назовите любую фигуру, кроме той, что назвал соперник.", be: "4. Назавіце любую фігуру, акрамя той, што назваў сапернік." },
  "NOT ALLOWED": { ru: "НЕЛЬЗЯ", be: "НЕЛЬЗЯ" },
  "- Mirror a figure": { ru: "- Зеркалить фигуру", be: "- Люстраваць фігуру" },
  "- Move an already placed figure": { ru: "- Перемещать установленную фигуру", be: "- Перамяшчаць устаноўленую фігуру" },
  "- Repeat the opponent's last request": { ru: "- Повторять последний запрос соперника", be: "- Паўтараць апошні запыт саперніка" },
  "Scoring": { ru: "Счёт", be: "Лік" },
  "Closing 5+ rows/columns: your actual score (may exceed 5). Opponent stuck, surrendered or violated rules: you get 5, they keep their actual closures. Both out of figures: compare actual closures.":
    { ru: "Закрыли 5+ рядов/колонок — счёт фактический (может быть больше 5). У соперника нет хода, сдача или нарушение — вам 5, ему фактическое. У обоих кончились фигуры — сравнивают фактическое.", be: "Зачынілі 5+ радоў/калонак — лік фактычны (можа быць больш за 5). У саперніка няма ходу, здача ці парушэнне — вам 5, яму фактычны. У абодвух скончыліся фігуры — параўноўваюць фактычнае." },
  "Rules Beta, rev. 3 · geometry: otgruzka_figures.json": { ru: "Правила Beta, ред. 3 · геометрия: otgruzka_figures.json", be: "Правілы Beta, рэд. 3 · геаметрыя: otgruzka_figures.json" },
}

/** Print & Play Kit pages 1-5: full localized rules and player-card text. */
const PRINT_PLAY_KIT: Dict = {
  "PRINT & PLAY — print set": { ru: "PRINT & PLAY — набор для печати", be: "PRINT & PLAY — набор для друку" },
  "A strategy game about placing cargo in a container, where your opponent chooses the cargo for you. This print version lets you play on paper and cardboard — no website or app needed.":
    { ru: "Стратегическая игра про размещение грузов в контейнере, где груз для тебя выбирает соперник. Эта версия для печати позволяет играть на бумаге и картоне — без сайта и приложения.", be: "Стратэгічная гульня пра размяшчэнне грузаў у кантэйнеры, дзе груз для цябе выбірае сапернік. Гэта версія для друку дазваляе гуляць на паперы і картоне — без сайта і прыкладання." },
  "• 2 container views (15×11 Beginner and 15×10 Standard) — one-player set":
    { ru: "• 2 вида контейнера (15×11 начальный и 15×10 стандартный) — набор одного игрока", be: "• 2 віды кантэйнера (15×11 пачатковы і 15×10 стандартны) — набор аднаго гульца" },
  "• 27 cargo figures — drawing reference with dots and numbers":
    { ru: "• 27 фигур-грузов — справочник для отрисовки с точками и номерами", be: "• 27 фігур-грузаў — даведнік для малявання з кропкамі і нумарамі" },
  "• 1 player card with brief rules": { ru: "• 1 карта игрока с краткими правилами", be: "• 1 карта гульца з кароткімі правіламі" },
  "• Full rules (Beta, rev. 3)": { ru: "• Полные правила (Beta, ред. 3)", be: "• Поўныя правілы (Beta, рэд. 3)" },
  "• Cutting. Cut exactly along the outer contour of each figure and each field frame.":
    { ru: "• Вырезание. Режьте точно по внешнему контуру каждой фигуры и по рамке каждого поля.", be: "• Выразаньне. Рэжце дакладна па вонкавым контуры кожнай фігуры і па рамцы кожнага поля." },
  "• One figure set. The Cut-Out Figures section contains one complete set of 27 tokens. Print the reference sheet for drawing and the cut-out sheet for playing.":
    { ru: "• Один комплект фигур. Раздел «Фигуры для вырезания» содержит один полный комплект из 27 фигур. Распечатайте справочник для отрисовки и лист вырезок для игры.", be: "• Адзін камплект фігур. Раздзел «Фігуры для выразання» змяшчае адзін поўны камплект з 27 фігур. Аддрукуйце даведнік для малявання і ліст выразак для гульні." },
  "Rules of the Game": { ru: "Правила игры", be: "Правілы гульні" },
  "PuzzleStow — Beta, rev. 3 (print version)": { ru: "PuzzleStow — Beta, ред. 3 (версия для печати)", be: "PuzzleStow — Beta, рэд. 3 (версія для друку)" },
  "PuzzleStow is a strategy game about placing cargo in a container. Each turn your opponent chooses which cargo you must load. The goal is to close rows while keeping the container passable and blocking your opponent.":
    { ru: "PuzzleStow — стратегическая игра про размещение грузов в контейнере. Каждый ход соперник выбирает, какой груз ты должен загрузить. Цель — закрывать ряды и сохранять проходимость контейнера, одновременно мешая сопернику.", be: "PuzzleStow — стратэгічная гульня пра размяшчэнне грузаў у кантэйнеры. Кожны ход сапернік выбірае, які груз ты павінен загрузіць. Мэта — закрываць рады і захоўваць праходнасць кантэйнера, адначасова перашкаджаючы саперніку." },
  "Container and coordinates": { ru: "Контейнер и координаты", be: "Кантэйнер і каардынаты" },
  "• Container size: 15 columns × 11 rows.": { ru: "• Размер контейнера: 15 колонок × 11 рядов.", be: "• Памер кантэйнера: 15 калонак × 11 радоў." },
  "• Axes: horizontal 0–14 (left to right), vertical A–K (bottom to top, A is the bottom row, K is the top).":
    { ru: "• Оси: горизонталь — 0–14 (слева направо), вертикаль — A–K (снизу вверх, A — нижний ряд, K — верхний).", be: "• Восі: гарызанталь — 0–14 (злева направа), вертыкаль — A–K (знізу ўверх, A — ніжні рад, K — верхні)." },
  "• The container entry is on the left, cell A0 (bottom-left corner). All cargo enters through this cell.":
    { ru: "• Вход в контейнер — слева, клетка A0 (левый нижний угол). Все грузы заносятся через этот вход.", be: "• Уваход у кантэйнер — злева, клетка A0 (ніжні левы вугал). Усе грузы заносяцца праз гэты ўваход." },
  "Cargo figures": { ru: "Фигуры-грузы", be: "Фігуры-грузы" },
  "• 27 figures in total, each with a fixed shape and one or two reference dots.":
    { ru: "• Всего 27 фигур, каждая имеет фиксированную форму и одну-две контрольные точки.", be: "• Усяго 27 фігур, кожная мае фіксаваную форму і адну-две кантрольныя кропкі." },
  "• Rotations are allowed: 0°, 90°, 180°, 270°. Mirroring is forbidden.":
    { ru: "• Повороты разрешены: 0°, 90°, 180°, 270°. Зеркальное отражение запрещено.", be: "• Павароты дазволены: 0°, 90°, 180°, 270°. Люстраванне забаронена." },
  "How a turn works": { ru: "Как проходит ход", be: "Як адбываецца ход" },
  "• Your opponent names a figure number.": { ru: "• Соперник называет номер фигуры.", be: "• Сапернік называе нумар фігуры." },
  "• You place the figure in your container, respecting support and return-path rules.":
    { ru: "• Игрок размещает фигуру в своём контейнере, соблюдая правила опоры и проходимости.", be: "• Гулец размяшчае фігуру ў сваім кантэйнеры, захоўваючы правілы апоры і праходнасці." },
  "• You record the reference-dot coordinates and report them to your opponent.":
    { ru: "• Игрок записывает координаты контрольных точек и сообщает их сопернику.", be: "• Гулец запісвае каардынаты кантрольных кропак і паведамляе іх саперніку." },
  "Load notation": { ru: "Формат записи загрузки", be: "Фармат запісу загрузкі" },
  "[figure number][dot 1][dot 2] — a coordinate is a row letter (A–K) and a column number (0–14).":
    { ru: "[номер фигуры][координаты точки 1][координаты точки 2] — координата это буква ряда (A–K) и номер колонки (0–14).", be: "[нумар фігуры][каардынаты кропкі 1][каардынаты кропкі 2] — каардыната гэта літара рада (A–K) і нумар калонкі (0–14)." },
  "— figure #10, dots at A12 and C14.": { ru: "— фигура №10, точки в A12 и C14.", be: "— фігура №10, кропкі ў A12 і C14." },
  "— figure #16 (symmetric), centre at B11 — one dot is enough.":
    { ru: "— фигура №16 (симметричная), центр в B11 — достаточно одной точки.", be: "— фігура №16 (сіметрычная), цэнтр у B11 — дастаткова адной кропкі." },
  "Support and overhang": { ru: "Опора и нависание", be: "Апора і навісанне" },
  "• A figure must rest on the container floor or on already placed figures — it may not float.":
    { ru: "• Фигура должна опираться на пол контейнера или на уже размещённые фигуры — висеть в воздухе без опоры нельзя.", be: "• Фігура павінна абапірацца на пол кантэйнера або на ўжо размешчаныя фігуры — вісець у паветры без апоры нельга." },
  "• Overhang of more than 50% of a figure's footprint without extra support is not allowed.":
    { ru: "• Нависание фигуры более чем на 50% её площади без дополнительной опоры не допускается.", be: "• Навісанне фігуры больш чым на 50% яе плошчы без дадатковай апоры не дапускаецца." },
  "Fair play exception: if the opponent agrees that a specific overhang is harmless, the placement is fixed as is without applying the 50% rule. If no agreement is reached, the requesting player may insist on repositioning under the standard rule.":
    { ru: "Исключение — fair play: если соперник согласен, что конкретное нависание ничем не грозит, место размещения по обоюдному согласию фиксируется как есть, без применения правила 50%. Если согласие не достигнуто, запрашивающий вправе настоять на переразмещении фигуры по стандартному правилу.", be: "Выключэнне — fair play: калі сапернік згаджаецца, што пэўнае навісанне нічым не пагражае, месца размяшчэння па абодвух згодзе фіксуецца як ёсць, без прымянення правіла 50%. Калі згоды не дасягнута, той, хто запытаў, мае права настаяць на пераразмяшчэнні фігуры па стандартным правіле." },
  "Steps and passability": { ru: "Ступеньки и проходимость", be: "Прыступкі і праходнасць" },
  "• Steps up to 3 cells inclusive are passable without restrictions.":
    { ru: "• Ступеньки до 3 клеток включительно — проходимы без ограничений.", be: "• Прыступкі да 3 клетак уключна — праходзімыя без абмежаванняў." },
  "• Steps of 4 cells and higher are allowed — this is not a violation, but they temporarily block further cargo movement through them (cannot be stepped over or bypassed).":
    { ru: "• Ступеньки высотой 4 клетки и выше разрешены — это не нарушение, но они временно блокируют дальнейшее продвижение груза через них (перешагнуть или обойти нельзя).", be: "• Прыступкі вышынёй 4 клеткі і вышэй дазволены — гэта не парушэнне, але яны часова блакіруюць далейшае прасоўванне груза праз іх (пераступіць ці абыйсці нельга)." },
  "• The situation may change later: later figures can level the heights and restore passability.":
    { ru: "• Ситуация может измениться позже: последующие фигуры способны выровнять уровни и восстановить проходимость.", be: "• Сітуацыя можа змяніцца пазней: наступныя фігуры здольны выраўнаваць узроўні і аднавіць праходнасць." },
  "Return path and movement": { ru: "Обратный путь и перемещение", be: "Зваротны шлях і перамяшчэнне" },
  "• After placing a figure, a return path from the placement to exit A0 must exist — otherwise the move is illegal.":
    { ru: "• После размещения фигуры должен существовать обратный путь от места установки к выходу A0 — иначе ход нелегален.", be: "• Пасля размяшчэння фігуры павінен існаваць зваротны шлях ад месца ўстаноўкі да выхаду A0 — інакш ход нелегальны." },
  "• Already placed figures may not be moved or rearranged.":
    { ru: "• Перекладывать или перемещать уже размещённые фигуры нельзя.", be: "• Перакладаць або перамяшчаць ужо размешчаныя фігуры нельга." },
  "Rows, columns and score": { ru: "Ряды, колонки и счёт", be: "Рады, калонкі і лік" },
  "• A row or column counts as closed only when all its cells are filled with cargo without gaps.":
    { ru: "• Ряд или колонка считается закрытой, только когда все её клетки заполнены грузом без пробелов.", be: "• Рад або калонка лічыцца закрытай, толькі калі ўсе яе клеткі запоўнены грузам без праболаў." },
  "• Gaps caused by uneven loading that are permanently inaccessible do not count: they make closing that row or column impossible rather than the opposite. Such a row/column is not counted as closed even if all other cells are occupied.":
    { ru: "• Пустоты, возникшие из-за неравномерной загрузки и ставшие окончательно недоступными для дальнейшего заполнения, не в счёт: они делают закрытие ряда или колонки, где находятся, невозможным — а не наоборот. Такой ряд/колонку с пустотой закрытым не посчитать, даже если остальные его клетки заняты.", be: "• Пустоты, якія ўзніклі з-за нераўнамернай загрузкі і сталі канчаткова недаступнымі для далейшага запаўнення, не ў лік: яны робяць закрыцё рада або калонкі немагчымым, а не наадварот. Такі рад/калонку з пустотай закрытым не лічыць, нават калі астатнія яго клеткі занятыя." },
  "• Both rows and columns count towards the game score — any combination.":
    { ru: "• К счёту партии идут и ряды, и колонки — любое их сочетание.", be: "• Да ліку партыі ідуць і рады, і калонкі — любое іх спалучэнне." },
  "No immediate repeat": { ru: "Правило про повтор запроса", be: "Правіла пра паўтор запыту" },
  "A player may not request the same cargo the opponent requested last — protection against a dumb repeat move.":
    { ru: "Игрок не может запросить тот же груз, который соперник запросил последним — это защита от «тупого» повтора хода.", be: "Гулец не можа запытаць той жа груз, які сапернік запытаў апошнім — гэта абарона ад «тупога» паўтору ходу." },
  "What you can and cannot do": { ru: "Что можно и что нельзя", be: "Што можна і што нельга" },
  "CAN": { ru: "МОЖНО", be: "МОЖНА" },
  "CANNOT": { ru: "НЕЛЬЗЯ", be: "НЕЛЬЗЯ" },
  "Rotate figures 0°, 90°, 180°, 270°": { ru: "Поворачивать фигуры на 0°, 90°, 180°, 270°", be: "Паварочваць фігуры на 0°, 90°, 180°, 270°" },
  "Mirror (flip) figures": { ru: "Зеркалить фигуры (переворачивать)", be: "Люстраваць фігуры (пераварочваць)" },
  "Place a figure on the floor or on other figures": { ru: "Ставить фигуру на пол или на другие фигуры", be: "Ставіць фігуру на пол або на іншыя фігуры" },
  "Leave a figure unsupported (overhang >50% without fair play)":
    { ru: "Оставлять фигуру без опоры (нависание >50% без согласия fair play)", be: "Пакідаць фігуру без апоры (навісанне >50% без згоды fair play)" },
  "Create steps of any height, including 4+ cells": { ru: "Создавать ступеньки любой высоты, включая 4+ клетки", be: "Ствараць прыступкі любой вышыні, уключаючы 4+ клеткі" },
  "Move already placed figures": { ru: "Перемещать уже поставленные фигуры", be: "Перамяшчаць ужо пастаўленыя фігуры" },
  "Close rows and columns in any order": { ru: "Закрывать ряды и колонки в любом порядке", be: "Закрываць рады і калонкі ў любым парадку" },
  "Continue loading if the return path to A0 is blocked":
    { ru: "Продолжать отгрузку, если обратный путь к выходу перекрыт", be: "Працягваць адгрузку, калі зваротны шлях да выхаду перакрыты" },
  "Request any other available cargo from the set": { ru: "Запрашивать любой другой доступный груз из набора", be: "Запытваць любы іншы даступны груз з набора" },
  "Request the same cargo the opponent requested last": { ru: "Запрашивать тот же груз, что последним запросил соперник", be: "Запытваць той жа груз, што апошнім запытаў сапернік" },
  "End of the game": { ru: "Условия окончания партии", be: "Умовы заканчэння партыі" },
  "• A player closes at least 5 rows and/or columns in total on their move — the game ends immediately. The score is the actual number of closed rows/columns for each player at that moment; it need not be exactly 5:X — e.g. 8:1, 7:3, 5:2.":
    { ru: "• Игрок своим ходом закрыл в сумме минимум 5 рядов и/или колонок — партия заканчивается немедленно. Счёт — фактическое число закрытых рядов/колонок у каждого игрока на этот момент, и он не обязан быть ровно 5:X — например 8:1, 7:3, 5:2.", be: "• Гулец сваім ходам закрыў у суме мінімум 5 радоў і/або калонак — партыя заканчваецца неадкладна. Лік — фактычны лік закрытых радоў/калонак у кожнага гульца на гэты момант, і ён не абавязаны быць роўна 5:X — напрыклад 8:1, 7:3, 5:2." },
  "• A player cannot place a figure within the container boundaries — they lose. The loser keeps their actual closed rows/columns; the winner gets a fixed 5. The final score is always one of 5:0, 5:1, 5:2, 5:3, 5:4.":
    { ru: "• Игрок не может разместить фигуру, не выходя за габариты контейнера — он проигрывает. Проигравшему в счёт идут его реально закрытые на этот момент ряды/колонки, победителю — фиксированные 5. Итоговый счёт всегда один из: 5:0, 5:1, 5:2, 5:3, 5:4.", be: "• Гулец не можа размясціць фігуру, не выходзячы за габарыты кантэйнера — ён прайгравае. Прайграўшаму ў лік ідуць яго рэальна закрытыя на гэты момант рады/калонкі, пераможцу — фіксаваныя 5. Выніковы лік заўсёды адзін з: 5:0, 5:1, 5:2, 5:3, 5:4." },
  "• Both players have placed all 27 figures (cargo is exhausted for both) — compare actually closed rows/columns; more wins.":
    { ru: "• Оба игрока разместили все 27 фигур (груз закончился у обоих) — сравниваются реально закрытые ряды/колонки; больше — побеждает.", be: "• Абодва гульцы размясцілі ўсе 27 фігур (груз скончыўся ў абодвух) — параўноўваюцца рэальна закрытыя рады/калонкі; большая колькасць перамагае." },
  "• Voluntary surrender — the surrenderer keeps their actual closed rows/columns; the winner gets a fixed 5 (same principle as when unable to move).":
    { ru: "• Добровольная сдача — сдавшемуся в счёт идут его реально закрытые ряды/колонки, победителю — фиксированные 5 (тот же принцип, что и при невозможности продолжить ход).", be: "• Добраахвотная здача — здаўшамуся ў лік ідуць яго рэальна закрытыя рады/калонкі, пераможцу — фіксаваныя 5 (той жа прынцып, што і пры немагчымасці працягнуць ход)." },
  "• Refusal to play / other rule violations — technical defeat 0:5.":
    { ru: "• Отказ от игры / иные нарушения регламента — техническое поражение со счётом 0:5.", be: "• Адмова ад гульні / іншыя парушэнні рэгламенту — тэхнічнае паражэнне з лікам 0:5." },
  "Tips": { ru: "Советы", be: "Парады" },
  "Steps of 4+ cells are not a mistake but a strategic choice: they temporarily reduce the number of available placements and may cause a loss if passability is never restored. Track your opponent's last request and force them to narrow the passages towards the end of the game.":
    { ru: "Ступеньки высотой 4+ клетки — не ошибка, а стратегический выбор: они временно уменьшают число доступных вариантов размещения и могут привести к проигрышу, если проходимость так и не восстановится. Отслеживайте последний запрос соперника и вынуждайте его сужать проходы к концу партии.", be: "Прыступкі вышынёй 4+ клеткі — не памылка, а стратэгічны выбар: яны часова памяншаюць колькасць даступных варыянтаў размяшчэння і могуць прывесці да паражэння, калі праходнасць так і не адноўвацца. Адсочвайце апошні запыт саперніка і вымушайце яго звужаць праходы да канца партыі." },
  "Set contents": { ru: "Состав набора", be: "Склад набора" },
  "Qty": { ru: "Кол-во", be: "Кол-ва" },
  "Component": { ru: "Компонент", be: "Кампанент" },
  "Where": { ru: "Где", be: "Дзе" },
  "Playing field 15×11 Beginner": { ru: "Игровое поле 15×11 Beginner", be: "Гульнявое поле 15×11 Beginner" },
  "Playing field 15×10 Standard": { ru: "Игровое поле 15×10 Standard", be: "Гульнявое поле 15×10 Standard" },
  "Figure reference (27 figures, dots and numbers)": { ru: "Справочник фигур (27 фигур, точки и номера)", be: "Даведнік фігур (27 фігур, кропкі і нумары)" },
  "Cut-Out Figures (27 tokens)": { ru: "Фигуры для вырезания (27 фигур)", be: "Фігуры для выразання (27 фігур)" },
  "Player card (brief rules)": { ru: "Карта игрока (правила в кратком виде)", be: "Карта гульца (правілы ў кароткім выглядзе)" },
  "Full rules (Beta, rev. 3)": { ru: "Полные правила игры (Beta, ред. 3)", be: "Поўныя правілы гульні (Beta, рэд. 3)" },
  "pp. 9–12": { ru: "с. 9–12", be: "с. 9–12" },
  "pp. 2–4": { ru: "с. 2–4", be: "с. 2–4" },
  "p. 8": { ru: "с. 8", be: "с. 8" },
  "p. 7": { ru: "с. 7", be: "с. 7" },
  "p. 6": { ru: "с. 6", be: "с. 6" },
  "p. 5": { ru: "с. 5", be: "с. 5" },
  "Rule versions: Alpha (short, MVP) → Beta rev. 3 (this version) → Release Candidate → Final (official tournament and qualification rules)." :
    { ru: "Версии правил: Alpha (краткая, MVP) → Beta ред. 3 (эта версия) → Release Candidate → Final (официальные правила турниров и квалификаций).", be: "Версіі правіл: Alpha (кароткая, MVP) → Beta рэд. 3 (гэта версія) → Release Candidate → Final (афіцыйныя правілы турніраў і кваліфікацый)." },
  "Player card": { ru: "Карта игрока", be: "Карта гульца" },
  "Below is one player card to print on cardstock and cut out.":
    { ru: "Ниже — одна карта игрока для печати на плотной бумаге и вырезания.", be: "Ніжэй — адна карта гульца для друку на шчыльнай паперы і выразання." },
  "PUZZLESTOW — PLAYER CARD": { ru: "PUZZLESTOW — КАРТА ИГРОКА", be: "PUZZLESTOW — КАРТА ГУЛЬЦА" },
  "Notation format": { ru: "Формат записи", be: "Фармат запісу" },
  "[figure][dot1][dot2] → 10A12C14": { ru: "[фигура][точка1][точка2] → 10A12C14", be: "[фігура][кропка1][кропка2] → 10A12C14" },
  "Quick sheet": { ru: "Быстрая шпаргалка", be: "Хуткая шпаргалка" },
  "Rotate 0/90/180/270°": { ru: "Поворачивать 0/90/180/270°", be: "Паварочваць 0/90/180/270°" },
  "Create steps 4+ cells": { ru: "Ставить ступеньки 4+ клеток", be: "Ставіць прыступкі 4+ клетак" },
  "Request any other cargo": { ru: "Запрашивать любой другой груз", be: "Запытваць любы іншы груз" },
  "Mirror a figure": { ru: "Зеркалить фигуру", be: "Люстраваць фігуру" },
  "Move a placed figure": { ru: "Перемещать установленную фигуру", be: "Перамяшчаць устаноўленую фігуру" },
  "Repeat the opponent's request": { ru: "Повторять запрос соперника", be: "Паўтараць запыт саперніка" },
  "My closed rows/columns — mark as you play (may exceed 5 — draw more cells):":
    { ru: "Мои закрытые ряды/колонки — отмечай по ходу игры (бывает больше 5 — дорисуй клетки):", be: "Мае закрытыя рады/калонкі — адзначай па ходзе гульні (бывае больш за 5 — дамалюй клеткі):" },
}

const PRINTPLAY: Dict = {
  "PRINT & PLAY": { ru: "ПЕЧАТЬ И ИГРА", be: "ДРУК І ГРА" },
  "Play on Paper": { ru: "Игра на бумаге", be: "Гульня на паперы" },
  "“All you need is a sheet of grid paper and a pen.”": { ru: "«Всё, что нужно, — лист бумаги в клетку и ручка.»", be: "«Усё, што трэба, — ліст паперы ў клетку і ручка.»" },
  "PuzzleStow can be played entirely without the app. Print two container grids, keep the figure table nearby, and play face-to-face or by correspondence.":
    { ru: "В PuzzleStow можно играть полностью без приложения. Распечатайте две сетки контейнеров, держите таблицу фигур рядом и играйте лицом к лицу или по переписке.", be: "У PuzzleStow можна гуляць цалкам без прыкладання. Аддрукуйце дзве сеткі кантэйнераў, трымайце табліцу фігур побач і гуляйце вочы ці па перапісцы." },
  "Draw two containers": { ru: "Начертите два контейнера", be: "Начарчыце два кантэйнеры" },
  "Each player draws their 15×10 grid on squared paper, labeling columns 0–14 along the bottom and rows A–J on the right. Mark A0 (bottom-left) as the entry point.":
    { ru: "Каждый игрок чертит свою сетку 15×10 на бумаге в клетку, подписывая колонки 0–14 снизу и ряды A–J справа. Отметьте A0 (левый нижний угол) как точку входа.", be: "Кожны гулец чарціць сваю сетку 15×10 на паперы ў клетку, подпісваючы калонкі 0–14 знізу і рады A–J справа. Пазначце A0 (ніжні левы вугал) як кропку ўваходу." },
  "Mark coordinates": { ru: "Согласуйте координаты", be: "Сагадуйце каардынаты" },
  "Agree on a move notation format — e.g. [figureId][col1][row1][col2][row2]. Record every move in writing so both players can verify the game state at any time.":
    { ru: "Согласуйте формат нотации ходов — напр. [idФигуры][кол1][ряд1][кол2][ряд2]. Записывайте каждый ход письменно, чтобы оба игрока могли в любой момент проверить состояние партии.", be: "Сагадуйце фармат натацыі ходаў — напр. [idФігуры][кал1][рад1][кал2][рад2]. Запісвайце кожны ход пісьмова, каб абодва гульцы маглі ў любы момант праверыць стан партыі." },
  "Keep the figure table nearby": { ru: "Держите таблицу фигур рядом", be: "Трымайце табліцу фігур побач" },
  "Print the 27-figure reference sheet (included in the PDF). Your opponent names a figure ID; you find it in the table and place it in your container.":
    { ru: "Распечатайте справочник 27 фигур (входит в PDF). Соперник называет номер фигуры; вы находите её в таблице и устанавливаете в свой контейнер.", be: "Аддрукуйце даведнік 27 фігур (уваходзіць у PDF). Сапернік называе нумар фігуры; вы знаходзіце яе ў табліцы і ўсталёўваеце ў свой кантэйнер." },
  "Container Templates": { ru: "Шаблоны контейнеров", be: "Шаблоны кантэйнераў" },
  "COMPETITIVE": { ru: "СОРЕВНОВАТЕЛЬНЫЙ", be: "СПАБОРНІЦКІ" },
  "TRAINING": { ru: "ТРЕНИРОВОЧНЫЙ", be: "ТРЭНІРОВАНЧЫ" },
  "Used in all rated matches and practice sessions. Rows A–J (10 rows). The official container for qualification play.":
    { ru: "Используется во всех рейтинговых партиях и тренировках. Ряды A–J (10 рядов). Официальный контейнер квалификационной игры.", be: "Выкарыстоўваецца ва ўсіх рэйтынгавых партыях і трэніроўках. Рады A–J (10 радкоў). Афіцыйны кантэйнер кваліфікацыйнай гульні." },
  "Rated Play · Practice": { ru: "Рейтинговая игра · Тренировка", be: "Рэйтынгавая гульня · Трэніроўка" },
  "Sandbox · Learning": { ru: "Песочница · Обучение", be: "Пясочніца · Навучанне" },
  "Includes the extra row K with the bold J/K separator line. Recommended while learning to stack. The line marks the competitive ceiling.":
    { ru: "Включает дополнительный ряд K с жирной линией-разделителем J/K. Рекомендуется, пока учитесь укладке. Линия отмечает потолок соревновательной игры.", be: "Уключае дадатковы радок K з тлустай лініяй-раздзяляльнікам J/K. Рэкамендуецца, пакуль вучыцеся ўкладцы. Лінія пазначае столю спаборніцкай гульні." },
  "Download PDF — {name}": { ru: "Скачать PDF — {name}", be: "Спампаваць PDF — {name}" },
  "FIGURE REFERENCE": { ru: "СПРАВОЧНИК ФИГУР", be: "ДАВЕДНІК ФІГУР" },
  "All 27 Figures — Quick Reference Sheet": { ru: "Все 27 фигур — краткий справочный лист", be: "Усе 27 фігур — кароткі даведачны ліст" },
  "Download Complete Pack (Rules + Both Templates + Figures)": { ru: "Скачать полный комплект (Правила + оба шаблона + фигуры)", be: "Спампаваць поўны камплект (Правілы + абодва шаблоны + фігуры)" },
  "Download Complete Pack (one player)": { ru: "Скачать полный комплект (для одного игрока)", be: "Спампаваць поўны камплект (для аднаго гульца)" },
  "Note: after drawing a placed figure in the container, write its figure number inside the shape.":
    { ru: "Примечание: после отрисовки установленной фигуры в контейнере впишите её номер внутрь контура.", be: "Заўвага: калі намалявалі ўсталяваную фігуру ў кантэйнеры, упішыце яе нумар унутр контуру." },
  "15×10 Standard": { ru: "15×10 Стандартный", be: "15×10 Стандартны" },
  "15×11 Beginner": { ru: "15×11 Начальный", be: "15×11 Пачатковы" },
}

/** Dev/test page (TO_DO 6-8 harness): fully translated, PDF export stays EN (jsPDF built-in fonts cannot render Cyrillic). */
const DEVTEST: Dict = {
  "DEV / TEST ENVIRONMENT — local engine only, not the production server (TO_DO.docx items 6-8)":
    { ru: "ДЕВ / ТЕСТОВАЯ СРЕДА — только локальный движок, не продакшн-сервер (пункты 6-8 TO_DO.docx)", be: "ДЭВ / ТЭСТАВАЕ АСЯРОДДЗЕ — толькі лакальны рухавік, не прадакшн-сервер (пункты 6-8 TO_DO.docx)" },
  "waiting for a load request…": { ru: "ожидание запроса на загрузку…", be: "чаканне запыту на загрузку…" },
  "Qualification is frozen while a game is in progress.": { ru: "Квалификация заморожена, пока идёт партия.", be: "Кваліфікацыя замарожана, пакуль ідзе партыя." },
  "Difficulty is frozen while a game is in progress.": { ru: "Сложность заморожена, пока идёт партия.", be: "Складанасць замарожана, пакуль ідзе партыя." },
  "THIS LOAD": { ru: "ЭТА ЗАГРУЗКА", be: "ГЭТА ЗАГРУЗКА" },
  "TOTAL TIME": { ru: "ОБЩЕЕ ВРЕМЯ", be: "АГУЛЬНЫ ЧАС" },
  "YOU — LOAD TIMER": { ru: "ВЫ — ТАЙМЕР ЗАГРУЗКИ", be: "ВЫ — ТАЙМЕР ЗАГРУЗКІ" },
  "OPPONENT — LOAD TIMER": { ru: "СОПЕРНИК — ТАЙМЕР ЗАГРУЗКИ", be: "САПЕРНІК — ТАЙМЕР ЗАГРУЗКІ" },
  "request received — running until you send yours": { ru: "запрос получен — идёт до отсылки вашего", be: "запыт атрыманы — ідзе да адсылкі вашага" },
  "request received — running until they send theirs": { ru: "запрос получен — идёт до отсылки ихнего", be: "запыт атрыманы — ідзе да адсылкі іхняга" },
  "QUALIFICATION (TEST)": { ru: "КВАЛИФИКАЦИЯ (ТЕСТ)", be: "КВАЛІФІКАЦЫЯ (ТЭСТ)" },
  "15×11 (training)": { ru: "15×11 (тренировочный)", be: "15×11 (трэніровачны)" },
  "15×10 (competitive)": { ru: "15×10 (соревновательный)", be: "15×10 (спаборніцкі)" },
  "Container size follows qualification: UnderLodar plays 15×11 (row K exposed); Lodar and above play the standard 15×10. Changing this starts a new game.":
    { ru: "Размер контейнера следует квалификации: UnderLodar играет 15×11 (ряд K открыт); Lodar и выше — стандартные 15×10. Смена запускает новую партию.", be: "Памер кантэйнера ідзе за кваліфікацыяй: UnderLodar гуляе 15×11 (радок K адкрыты); Lodar і вышэй — стандартныя 15×10. Змена запускае новую партыю." },
  "OPPONENT DIFFICULTY": { ru: "СЛОЖНОСТЬ СОПЕРНИКА", be: "Складанасць САПЕРНІКА" },
  "Easy (~15% target win rate)": { ru: "Легко (~15% целевой вероятности победы)", be: "Лёгка (~15% мэтавай імавернасці перамогі)" },
  "Medium (~30% target win rate)": { ru: "Средне (~30% целевой вероятности победы)", be: "Сярэдне (~30% мэтавай імавернасці перамогі)" },
  "Hard (~55% target win rate)": { ru: "Сложно (~55% целевой вероятности победы)", be: "Цяжка (~55% мэтавай імавернасці перамогі)" },
  "Easy": { ru: "Легко", be: "Лёгка" },
  "Medium": { ru: "Средне", be: "Сярэдне" },
  "Hard": { ru: "Сложно", be: "Цяжка" },
  "WHO ENTERS FIRST": { ru: "КТО ЗАХОДИТ ПЕРВЫМ", be: "ХТО ЗАХОДЗІЦЬ ПЕРШЫ" },
  "Flipping… (5s)": { ru: "Бросаем… (5 с)", be: "Кідаем… (5 с)" },
  "Flipped": { ru: "Брошено", be: "Кінута" },
  "Flip the coin": { ru: "Бросить монету", be: "Кінуць манету" },
  // TO_DO.docx 52 — voluntary surrender (Dev/Test workbench only).
  "Concede defeat": { ru: "Признать поражение", be: "Прызнаць паражэнне" },
  "Ends the match as a loss; the opponent gets 5 closed rows/columns.":
    { ru: "Партия завершается поражением: соперник получает 5 закрытых рядов/столбцов.", be: "Партыя завяршаецца паражэннем: сапернік атрымлівае 5 зачыненых радкоў/калонак." },
  "CONCEDE MATCH": { ru: "СДАЧА ПАРТИИ", be: "ЗДАЧА ПАРТЫІ" },
  "Concede defeat? The opponent wins and the game ends.":
    { ru: "Признать поражение? Соперник побеждает, и партия завершается.", be: "Прызнаць паражэнне? Сапернік перамагае, і партыя завяршаецца." },
  "Keep playing": { ru: "Продолжить игру", be: "Працягнуць гульню" },
  "You conceded — opponent wins.": { ru: "Вы признали поражение — победил соперник.", be: "Вы прызналі паражэнне — перамог сапернік." },
  "conceded": { ru: "сдача партии", be: "здача партыі" },
  "Nothing requested yet.": { ru: "Запросов пока не было.", be: "Запытаў пакуль не было." },
  "Request notation, e.g. {ex}:": { ru: "Нотация запроса, напр. {ex}:", be: "Натацыя запыту, напр. {ex}:" },
  "figure id + point(s)": { ru: "номер фигуры + точка(и)", be: "нумар фігуры + кропка(ы)" },
  "Response:": { ru: "Ответ:", be: "Адказ:" },
  // TO_DO 64 — optional Drag&Drop on Dev/Test (off by default; click/notation stay primary).
  "DRAG & DROP": { ru: "ПЕРЕТАСКИВАНИЕ", be: "ПЕРАЦЯГВАННЕ" },
  "Optional placement shortcut; click-to-place and notation remain the primary way to learn the rules.":
    { ru: "Необязательный способ установки; клики по клеткам и нотация остаются основным способом выучить правила.", be: "Неабавязковы спосаб устаноўкі; клікі па клетках і натацыя застаюцца асноўным спосабам вывучыць правілы." },
  "Drag the figure into your container: its red dot lands on the cell under the pointer. Rotate with the buttons.":
    { ru: "Перетащите фигуру в свой контейнер: её красная точка встанет в клетку под указателем. Поворачивайте кнопками.", be: "Перацягніце фігуру ў свой кантэйнер: яе чырвоная кропка стане ў клетку пад паказальнікам. Паварочвайце кнопкамі." },
  "Optional future placement mode. Click-to-place and notation stay primary while learning the loading rules.":
    { ru: "Необязательный режим на будущее. Клики по клеткам и нотация остаются основными, пока вы учите правила загрузки.", be: "Неабавязковы рэжым на будучыню. Клікі па клетках і натацыя застаюцца асноўнымі, пакуль вы вучыце правілы загрузкі." },
  "Loads:": { ru: "Загрузки:", be: "Загрузкі:" },
  "LOG": { ru: "ЖУРНАЛ", be: "ЖУРНАЛ" },
  "Fair-play requests (TO_DO 44c): IN = received from the opponent, OUT = sent by you — approved/declined per the game protocol":
    { ru: "Fair-play-запросы (TO_DO 44c): IN = полученные от соперника, OUT = отправленные вами — одобрено/отклонено по протоколу игры", be: "Fair-play-запыты (TO_DO 44c): IN = атрыманыя ад саперніка, OUT = адпраўленыя вамі — ухвалена/адмоўлена па пратаколе гульні" },
  "FAIR PLAY — IN {a}✓/{b}✗ · OUT {c}✓/{d}✗": { ru: "FAIR PLAY — IN {a}✓/{b}✗ · OUT {c}✓/{d}✗", be: "FAIR PLAY — IN {a}✓/{b}✗ · OUT {c}✓/{d}✗" },
  "Export (PDF)": { ru: "Экспорт (PDF)", be: "Экспарт (PDF)" },
  "show engine internals": { ru: "показать внутренности движка", be: "паказаць нутрасьць рухавіка" },
  "hide engine internals": { ru: "скрыть внутренности движка", be: "схаваць нутрасьць рухавіка" },
  // Task #43 — canonical matchlog viewer on Dev/Test (unified self/opponent log).
  "MATCHLOG — self {a} · opponent {b} · {state}":
    { ru: "MATCHLOG — вы {a} · соперник {b} · {state}", be: "MATCHLOG — я {a} · сапернік {b} · {state}" },
  "show matchlog JSON": { ru: "показать JSON matchlog", be: "паказаць JSON matchlog" },
  "hide matchlog JSON": { ru: "скрыть JSON matchlog", be: "схаваць JSON matchlog" },
  "Export matchlog (JSON)": { ru: "Экспорт matchlog (JSON)", be: "Экспарт matchlog (JSON)" },
  "Matchlog disabled — format v1 supports 15×11 only.":
    { ru: "Matchlog отключён — формат v1 поддерживает только 15×11.", be: "Matchlog адключаны — фармат v1 падтрымлівае толькі 15×11." },
  "Matchlog rejected a move: {reason}":
    { ru: "Matchlog отклонил ход: {reason}", be: "Matchlog адхіліў ход: {reason}" },
  "New game": { ru: "Новая партия", be: "Новая партыя" },
  "YOUR CONTAINER — {rows} rows, {n} closed": { ru: "ВАШ КОНТЕЙНЕР — {rows} рядов, {n} закрыто", be: "ВАШ КАНТЭЙНЕР — {rows} радкоў, {n} зачынена" },
  "point 1, then point 2 — point 1 is the figure's own fixed dot and sets the rotation": { ru: "точку 1, затем точку 2 — точка 1 — собственная фиксированная точка фигуры, она задаёт поворот", be: "кропку 1, потым кропку 2 — кропка 1 — уласная фіксаваная кропка фігуры, яна задае паварот" },
  "a point": { ru: "точку", be: "кропку" },
  "Click {what} below to fill the request field ({click}/{need})": { ru: "Нажмите {what} ниже, чтобы заполнить поле запроса ({click}/{need})", be: "Націсніце {what} ніжэй, каб запоўніць поле запыту ({click}/{need})" },
  "clear": { ru: "очистить", be: "ачысціць" },
  "Win ten times first, successfully pass the exam, and advance to the Lodar 15X10 level":
    { ru: "Сначала выиграйте десять раз, успешно сдайте экзамен и переходите на уровень Lodar 15×10", be: "Спачатку выйграйце дзесяць разоў, паспяхова складзеце экзамен і пераходзіце на ўзровень Lodar 15×10" },
  "OPPONENT CONTAINER — {n} closed · {diff}": { ru: "КОНТЕЙНЕР СОПЕРНИКА — {n} закрыто · {diff}", be: "КАНТЭЙНЕР САПЕРНІКА — {n} зачынена · {diff}" },
  "PICKED BY OPPONENT — view only, your 27": { ru: "ВЫБРАНО СОПЕРНИКОМ — только просмотр, ваши 27", be: "ВЫБРАНА САПЕРНІКАМ — толькі прагляд, вашы 27" },
  "(already placed in your container)": { ru: "(уже установлена в вашем контейнере)", be: "(ужо ўсталявана ў вашым кантэйнеры)" },
  "(still available for the opponent to assign you)": { ru: "(ещё может быть назначена вам соперником)", be: "(яшчэ можа быць прызначана вам сапернікам)" },
  "PICKED BY YOU — your own 27": { ru: "ВЫБИРАЕТЕ ВЫ — ваш собственный 27", be: "ВЫБІРАЕЦЕ ВЫ — ваш уласны 27" },
  " — click one to choose": { ru: " — нажмите фигуру, чтобы выбрать", be: " — націсніце фігуру, каб выбраць" },
  "(already requested for the opponent)": { ru: "(уже запрошена для соперника)", be: "(ужо запытана для саперніка)" },
  "(repeat-request blocked)": { ru: "(повторный запрос запрещён)", be: "(паўторны запыт забаронены)" },
  "(not your turn to request)": { ru: "(сейчас не ваш ход запрашивать)", be: "(зараз не ваш ход запытваць)" },
  "Flip the coin to decide who requests first.": { ru: "Бросьте монету, чтобы решить, кто запрашивает первым.", be: "Кіньце манету, каб вырашыць, хто запытвае першым." },
  "Flipping…": { ru: "Бросаем…", be: "Кідаем…" },
  "Coin: you enter first — the opponent requests your first figure.": { ru: "Монета: вы заходите первым — соперник запрашивает вашу первую фигуру.", be: "Манета: вы заходзіце першым — сапернік запытвае вашу першую фігуру." },
  "Coin: opponent enters first — pick a figure to request for them.": { ru: "Монета: соперник заходит первым — выберите фигуру, которую запросите для него.", be: "Манета: сапернік заходзіць першым — выберыце фігуру, якую запытаеце для яго." },
  "Waiting for the opponent to request a figure from you…": { ru: "Ждём, пока соперник запросит фигуру у вас…", be: "Чакаем, пакуль сапернік запытае фігуру ў вас…" },
  "Placed. Choose a figure to request for the opponent.": { ru: "Установлено. Выберите фигуру, которую запросите для соперника.", be: "Усталявана. Выберыце фігуру, якую запытаеце для саперніка." },
  "You win — the opponent has no legal placement for that figure.": { ru: "Вы победили — у соперника нет легальной установки для этой фигуры.", be: "Вы перамаглі — у саперніка няма легальнай ўстаноўкі для гэтай фігуры." },
  "Opponent wins — 5 rows/columns closed.": { ru: "Победил соперник — закрыто 5 рядов/столбцов.", be: "Перамог сапернік — зачынена 5 радкоў/калонак." },
  "Opponent wins — you have no legal placement for the requested figure.": { ru: "Победил соперник — у вас нет легальной установки для запрошенной фигуры.", be: "Перамог сапернік — у вас няма легальнай ўстаноўкі для запытанай фігуры." },
  "Opponent wins — you have no figure left that you are allowed to request.": { ru: "Победил соперник — у вас не осталось фигур, которые вы вправе запросить.", be: "Перамог сапернік — у вас не засталося фігур, якія вы маеце права запытаць." },
  "You lose — this load sealed your way back to the container exit (rule: the loader must be able to return to A0).":
    { ru: "Вы проиграли — эта загрузка замуровала вам путь назад к выходу из контейнера (правило: грузчик должен иметь возможность вернуться к A0).", be: "Вы прайгралі — гэтая загрузка замуравала вам шлях назад да выхаду з кантэйнера (правіла: грузчык павінен мець магчымасць вярнуцца да A0)." },
  "You win — 5 rows/columns closed.": { ru: "Вы победили — закрыто 5 рядов/столбцов.", be: "Вы перамаглі — зачынена 5 радкоў/калонак." },
  "Draw — all 27 figures placed, equal rows/columns closed.": { ru: "Ничья — все 27 фигур установлены, рядов/столбцов закрыто поровну.", be: "Нічыя — усе 27 фігур усталяваны, радкоў/калонак зачынена пароўну." },
  "You win — more rows/columns closed when cargo ran out.": { ru: "Вы победили — к концу груза закрыто больше рядов/столбцов.", be: "Вы перамаглі — да канца грузу зачынена больш радкоў/калонак." },
  "Opponent wins — more rows/columns closed when cargo ran out.": { ru: "Победил соперник — к концу груза закрыто больше рядов/столбцов.", be: "Перамог сапернік — да канца грузу зачынена больш радкоў/калонак." },
  "no legal placement": { ru: "нет легальной установки", be: "няма легальнай ўстаноўкі" },
  "no figure left to request": { ru: "не осталось фигур для запроса", be: "не засталося фігур для запыту" },
  "You request {fig} for the opponent.": { ru: "Вы запрашиваете {fig} для соперника.", be: "Вы запытваеце {fig} для саперніка." },
  "Opponent requests {fig} from you.": { ru: "Соперник запрашивает {fig} у вас.", be: "Сапернік запытвае {fig} у вас." },
  "Opponent: {msg}": { ru: "Соперник: {msg}", be: "Сапернік: {msg}" },
  "Game started — {date} {time}": { ru: "Партия начата — {date} {time}", be: "Партыя пачата — {date} {time}" },
  "Coin flip: you go first.": { ru: "Монета: вы заходите первым.", be: "Манета: вы заходзіце першым." },
  "Coin flip: opponent goes first.": { ru: "Монета: соперник заходит первым.", be: "Манета: сапернік заходзіць першым." },
  "Game ended — {date} {time} — Final score {y}:{o} — {msg}": { ru: "Партия окончена — {date} {time} — Финальный счёт {y}:{o} — {msg}", be: "Партыя скончана — {date} {time} — Фінальны лік {y}:{o} — {msg}" },
  "Fair-play check ({pct}% unsupported): opponent says \"{msg}\"": { ru: "Fair-play-проверка ({pct}% свеса): соперник отвечает: «{msg}»", be: "Fair-play-праверка ({pct}% звесу): сапернік адказвае: «{msg}»" },
  "{pct}% unsupported": { ru: "{pct}% свеса", be: "{pct}% звесу" },
  "Order fair play": { ru: "Запросить fair play", be: "Запытаць fair play" },
  "order fair play to ask the opponent.": { ru: "запросите fair play, чтобы спросить соперника.", be: "запытайце fair play, каб спытаць саперніка." },
  "Opponent loses — its last load sealed the way back to the container exit (44d).":
    { ru: "Соперник проигрывает — его последняя загрузка замуровала путь назад к выходу из контейнера (44d).", be: "Сапернік прайгрывае — яго апошняя загрузка замуравала шлях назад да выхаду з кантэйнера (44d)." },
  "Download Cut-Out Figures (print, cut, play)":
    { ru: "Скачать фигуры для вырезания (печать, вырезание, игра)", be: "Спампаваць фігуры для выразання (друк, выразанне, гульня)" },
  "Free-form key/value pairs for whatever needs parking without a schema change.":
    { ru: "Свободные пары ключ/значение для всего, что нужно сохранить без изменения схемы.", be: "Вольныя пары ключ/значэнне для ўсяго, што трэба захаваць без змены схемы." },
  "Items for the news-line ticker. Shown live in the ticker bar under the nav on every page.":
    { ru: "Сообщения для новостной бегущей строки. Показываются вживую в строке под навигацией на каждой странице.", be: "Паведамленні для навінавай бегучай стракі. Паказваюцца ўжыўую у страку пад навігацыяй на кожнай старонцы." },
  "opponent agreed via fair play. Submit again to confirm.": { ru: "соперник согласился через fair play. Отправьте ещё раз для подтверждения.", be: "сапернік згодзіўся праз fair play. Адпраўце яшчэ раз для пацверджання." },
  "opponent declined fair play. Choose a different placement.": { ru: "соперник отклонил fair play. Выберите другую установку.", be: "сапернік адхіліў fair play. Выберыце іншую ўстаноўку." },
  "No fair-play-clean placement exists for {label} — the opponent cannot veto the only legal spot.": { ru: "Для {label} нет установки без навеса — соперник не может отклонить единственное законное место.", be: "Для {label} няма ўстаноўкі без навесу — сапернік не можа адхіліць адзінае законнае месца." },
  "{player} — {date} {time} — spent {dur} — placed {fig} at {notation}{closed} — Score {y}:{o}":
    { ru: "{player} — {date} {time} — потрачено {dur} — установлена {fig} на {notation}{closed} — Счёт {y}:{o}", be: "{player} — {date} {time} — патрачана {dur} — усталявана {fig} на {notation}{closed} — Лік {y}:{o}" },
  " — {closed}": { ru: " — {closed}", be: " — {closed}" },
  "Row {letter} closed": { ru: "Ряд {letter} закрыт", be: "Радок {letter} зачынены" },
  "Column {n} closed": { ru: "Столбец {n} закрыт", be: "Калонка {n} зачынена" },
  "notation is for figure {id}, but {label} was requested": { ru: "нотация для фигуры {id}, а запрошена {label}", be: "натацыя для фігуры {id}, а запытана {label}" },
  "Opponent": { ru: "Соперник", be: "Сапернік" },
  "SCORE": { ru: "СЧЁТ", be: "ЛІК" },
  "Wins": { ru: "Победы", be: "Перамогі" },
  "Losses": { ru: "Поражения", be: "Паражэнні" },
  // TO_DO 50: the built-in engine opponent's label under its score-panel avatar.
  "PuzzleStow Bot": { ru: "PuzzleStow Bot", be: "PuzzleStow Bot" },
  "View only": { ru: "Только просмотр", be: "Толькі прагляд" },
}

/** Closed set of engine/opponent phrases (opponentEngine.ts) and dynamic rules.ts
 *  errors, translated AT DISPLAY TIME — engine files are regression-gated (TO_DO 45). */
const ENGINE_TEXT: Record<string, { ru: string; be: string }> = {
  "Requesting {fig}.": { ru: "Запрашиваю {fig}.", be: "Запытваю {fig}." },
  "Send over {fig} next.": { ru: "Передайте мне следующим {fig}.", be: "Перадайце мне наступным {fig}." },
  "Load {fig}.": { ru: "Грузите {fig}.", be: "Грузіце {fig}." },
  "Agreed — leave it as is.": { ru: "Согласен — оставляем как есть.", be: "Згодны — пакідаем як ёсць." },
  "Fine by me, that's fair play.": { ru: "Меня устраивает — это честная игра.", be: "Мяне ўладжвае — гэта fair play." },
  "No — replace it under the 50% rule.": { ru: "Нет — поставьте в другом месте по правилу 50%.", be: "Не — паставьце ў іншым месцы па правіле 50%." },
  "I've got nowhere to put that. Your point.": { ru: "Мне некуда это поставить. Ваш ход.", be: "Мне няма куды гэта паставіць. Ваш ход." },
  "Placed.": { ru: "Установлено.", be: "Усталявана." },
  "Expected format [figure id][point][point?], e.g. 7B9C10 or 07B9C10":
    { ru: "Ожидается формат [номер фигуры][точка][точка?], напр. 7B9C10 или 07B9C10", be: "Чакаецца фармат [нумар фігуры][кропка][кропка?], напр. 7B9C10 або 07B9C10" },
}

/** Dynamic engine strings: regex captures re-inserted as t() params. */
const ENGINE_PATTERNS: { re: RegExp; key: string; params: string[] }[] = [
  { re: /^Point (.+) is outside the (\d+)-row container$/, key: "Point {point} is outside the {rows}-row container", params: ["point", "rows"] },
  { re: /^(\d+)% unsupported — needs fair-play confirmation from both players$/, key: "{pct}% unsupported — needs fair-play confirmation from both players", params: ["pct"] },
]

/**
 * Translates a closed-set engine message at display time (EN fallback = message itself).
 * Preconditions: msg comes from opponentEngine phrases or rules.ts errors (see above).
 * Postconditions: never throws; unknown messages pass through untranslated.
 */
export function translateEngineText(lang: Lang, msg: string): string {
  for (const p of ENGINE_PATTERNS) {
    const m = msg.match(p.re)
    if (m) {
      const params: Record<string, string> = {}
      p.params.forEach((name, idx) => { params[name] = m[idx + 1] })
      const out = translate(lang, p.key, params)
      if (out !== p.key) return out
    }
  }
  const direct = ENGINE_TEXT[msg]
  if (direct) return lang === "EN" ? msg : (direct[lang === "RU" ? "ru" : "be"] ?? msg)
  return msg
}

/** Language gate modal (geo-detection question). All texts render in the SUGGESTED language. */
const GATE: Dict = {
  "Language": { ru: "Язык", be: "Мова" },
  "Detected region: international. Switch viewing language to English?":
    { ru: "Определён регион: международный. Переключить язык просмотра на English?", be: "Вызначаны рэгіён: міжнародны. Пераключыць мову прагляду на English?" },
  "Detected region: Russia. Switch viewing language to Russian?":
    { ru: "Определён регион: Россия. Переключить язык просмотра на Русский?", be: "Вызначаны рэгіён: Расія. Пераключыць мову прагляду на Рускую?" },
  "Detected region: Belarus. Switch viewing language to Belarusian?":
    { ru: "Определён регион: Беларусь. Переключить язык просмотра на Беларускую?", be: "Вызначаны рэгіён: Беларусь. Пераключыць мову прагляду на Беларускую?" },
  "Yes, switch": { ru: "Да, переключить", be: "Так, пераключыць" },
  "Keep current language": { ru: "Оставить текущий язык", be: "Пакінуць бягучую мову" },
}

/** «Разборы» (Reviews): read-only replay and fork-from-move in Sandbox/Practice. */
const REVIEW: Dict = {
  "REVIEW": { ru: "РАЗБОР", be: "РАЗБОР" },
  "Move {n} of {total}": { ru: "Ход {n} из {total}", be: "Ход {n} з {total}" },
  "End": { ru: "Конец", be: "Канец" },
  "Start of the game.": { ru: "Начало партии.", be: "Пачатак партыі." },
  "Next: you request a figure for the opponent.": { ru: "Далее: вы запрашиваете фигуру для соперника.", be: "Далей: вы запытваеце фігуру для саперніка." },
  "Next: the opponent requests a figure for you.": { ru: "Далее: соперник запрашивает фигуру у вас.", be: "Далей: сапернік запытвае фігуру ў вас." },
  "Read-only replay. Pick any move to continue the game from that position — the opponent will answer anew.":
    { ru: "Просмотр без изменений. Выберите любой ход, чтобы продолжить партию с этой позиции — соперник ответит заново.", be: "Прагляд без змен. Выберыце любы ход, каб працягнуць партыю з гэтай пазіцыі — сапернік адкажа нанова." },
  "OPPONENT CONTAINER": { ru: "КОНТЕЙНЕР СОПЕРНИКА", be: "КАНТЭЙНЕР САПЕРНІКА" },
  "MOVES": { ru: "ХОДЫ", be: "ХАДЫ" },
  "Continue from this move": { ru: "Продолжить с этого хода", be: "Працягнуць з гэтага ходу" },
  "Close review": { ru: "Закрыть разбор", be: "Зачыніць разбор" },
  "The loaded game has no moves.": { ru: "В загруженной партии нет ходов.", be: "У загружанай партыі няма хадоў." },
  "The game already ended at this move.": { ru: "Партия уже завершена на этом ходу.", be: "Партыя ўжо завершана на гэтым ходзе." },
  "Sandbox review shows your own moves only.": { ru: "Разбор в песочнице показывает только ваши ходы.", be: "Разбор у пясочніцы паказвае толькі вашыя хады." },
  "Save session to file…": { ru: "Сохранить партию в файл…", be: "Захаваць партыю ў файл…" },
  "Load game for review…": { ru: "Загрузить партию для разбора…", be: "Загрузіць партыю для разбору…" },
  "Continuing from move {n}.": { ru: "Продолжаем с хода {n}.", be: "Працягваем з ходу {n}." },
  "Matchlog disabled — format v1 supports 15×11 only.":
    { ru: "Matchlog отключён — формат v1 поддерживает только 15×11.", be: "Matchlog адключаны — фармат v1 падтрымлівае толькі 15×11." },
}

/** Telegram Mini App PvP (`/tg-pvp`): two players + read-only spectators. */
const PVP: Dict = {
  "Telegram PvP": { ru: "PvP в Telegram", be: "PvP у Telegram" },
  "Open this page from the PuzzleStow bot in Telegram to play PvP.":
    { ru: "Откройте эту страницу из бота PuzzleStow в Telegram, чтобы играть в PvP.", be: "Адкрыйце гэтую старонку з бота PuzzleStow у Telegram, каб гуляць у PvP." },
  "Open the bot": { ru: "Открыть бота", be: "Адкрыць бота" },
  "Create PvP game": { ru: "Создать PvP-партию", be: "Стварыць PvP-партыю" },
  "Join by code": { ru: "Войти по коду", be: "Увайсці па кодзе" },
  "Game code": { ru: "Код партии", be: "Код партыі" },
  "Game code: {code}": { ru: "Код партии: {code}", be: "Код партыі: {code}" },
  "Enter the game code": { ru: "Введите код партии", be: "Увядзіце код партыі" },
  "Enter a valid game code.": { ru: "Введите корректный код партии.", be: "Увядзіце карэктны код партыі." },
  "Join": { ru: "Войти", be: "Увайсці" },
  "Invite a friend": { ru: "Пригласить друга", be: "Запрасіць сябра" },
  "Copy code": { ru: "Скопировать код", be: "Скапіяваць код" },
  "Copied": { ru: "Скопировано", be: "Скапіявана" },
  "Waiting for the second player…": { ru: "Ожидаем второго игрока…", be: "Чакаем другога гульца…" },
  "Share the code or the link with your opponent. Spectators can enter the same code and watch.":
    { ru: "Отправьте код или ссылку сопернику. Зрители могут войти по тому же коду и наблюдать.", be: "Дашліце код або спасылку саперніку. Гледачы могуць увайсці па тым жа кодзе і назіраць." },
  "Invite to PuzzleStow PvP — code {code}": { ru: "Приглашаю в PvP PuzzleStow — код {code}", be: "Запрашаю ў PvP PuzzleStow — код {code}" },
  "Spectator": { ru: "Наблюдатель", be: "Назіральнік" },
  "Spectator mode — read only": { ru: "Режим наблюдателя — только просмотр", be: "Рэжым назіральніка — толькі прагляд" },
  "Spectators: {n}": { ru: "Наблюдателей: {n}", be: "Назіральнікаў: {n}" },
  "Your container": { ru: "Ваш контейнер", be: "Ваш кантэйнер" },
  "Opponent's container": { ru: "Контейнер соперника", be: "Кантэйнер саперніка" },
  "Turn: {who}": { ru: "Ход: {who}", be: "Ход: {who}" },
  "{who} wins.": { ru: "{who} побеждает.", be: "{who} перамагае." },
  "Your turn: request a figure for the opponent.": { ru: "Ваш ход: закажите фигуру для соперника.", be: "Ваш ход: закажыце фігуру для саперніка." },
  "Your turn: place {fig} in your container.": { ru: "Ваш ход: разместите {fig} в своём контейнере.", be: "Ваш ход: размясціце {fig} у сваім кантэйнеры." },
  "Opponent's turn.": { ru: "Ход соперника.", be: "Ход саперніка." },
  "Waiting for the opponent's fair-play decision…": { ru: "Ожидаем решение соперника по fair play…", be: "Чакаем рашэнне саперніка па fair play…" },
  "Fair play: opponent asks to approve {fig} ({pct}% overhang).": { ru: "Fair play: соперник просит одобрить {fig} (навес {pct}%).", be: "Fair play: сапернік просіць ухваліць {fig} (навес {pct}%)." },
  "Approve": { ru: "Разрешить", be: "Дазволіць" },
  "Decline": { ru: "Запретить", be: "Забараніць" },
  "Request {fig} for the opponent?": { ru: "Заказать {fig} для соперника?", be: "Заказаць {fig} для саперніка?" },
  "Request": { ru: "Заказать", be: "Заказаць" },
  "This figure cannot be requested back immediately.": { ru: "Эту фигуру нельзя заказать сразу обратно.", be: "Гэтую фігуру нельга заказаць адразу назад." },
  "Available figures of the opponent": { ru: "Доступные фигуры соперника", be: "Даступныя фігуры саперніка" },
  "Place {fig}": { ru: "Поставить {fig}", be: "Паставіць {fig}" },
  "Tap the first reference dot of {fig} on your container, then the second.": { ru: "Нажмите первую опорную точку {fig} в своём контейнере, затем вторую.", be: "Націсніце першую апорную кропку {fig} у сваім кантэйнеры, затым другую." },
  "Tap the reference dot of {fig} on your container.": { ru: "Нажмите опорную точку {fig} в своём контейнере.", be: "Націсніце апорную кропку {fig} у сваім кантэйнеры." },
  "Reset points": { ru: "Сбросить точки", be: "Скінуць кропкі" },
  "Pass (cannot place)": { ru: "Пас (некуда поставить)", be: "Пас (няма куды паставіць)" },
  "Confirm pass?": { ru: "Точно сдать?", be: "Дакладна здаць?" },
  "Yes, pass": { ru: "Да, сдать", be: "Так, здаць" },
  "Fair play: {pct}% overhang. The opponent must approve.": { ru: "Fair play: навес {pct}%. Нужно согласие соперника.", be: "Fair play: навес {pct}%. Патрэбна згода саперніка." },
  "Ask for fair play": { ru: "Запросить fair play", be: "Запытаць fair play" },
  "You win!": { ru: "Вы победили!", be: "Вы перамаглі!" },
  "You lose.": { ru: "Вы проиграли.", be: "Вы прайгралі." },
  "Draw.": { ru: "Ничья.", be: "Нічыя." },
  "Five lines closed.": { ru: "Закрыто 5 линий.", be: "Закрыта 5 ліній." },
  "The exit was sealed (44d).": { ru: "Выход запечатан (44d).", be: "Выхад запячатаны (44d)." },
  "Pass — no legal placement.": { ru: "Пас — нет легальной установки.", be: "Пас — няма легальнай устаноўкі." },
  "Cargo exhausted — result by score.": { ru: "Груз исчерпан — результат по счёту.", be: "Груз вычарпаны — вынік па ліку." },
  "New PvP game": { ru: "Новая PvP-партия", be: "Новая PvP-партыя" },
  "Moves": { ru: "Ходы", be: "Хады" },
  "Download game record": { ru: "Скачать запись партии", be: "Спампаваць запіс партыі" },
  "Open the file on the site: Practice → «Load game for review…» to replay, continue or replace moves.":
    { ru: "Откройте файл на сайте: Тренировка → «Загрузить партию для разбора…» — просмотр, продолжение или замена ходов.", be: "Адкрыйце файл на сайце: Трэніроўка → «Загрузіць партыю для разбору…» — прагляд, працяг або замена хадоў." },
  "Waiting for the game to start…": { ru: "Ожидаем начало партии…", be: "Чакаем пачатак партыі…" },
  "Game not found.": { ru: "Партия не найдена.", be: "Партыя не знойдзена." },
  "Invalid code.": { ru: "Неверный код.", be: "Няправільны код." },
  "Connection error. Try again.": { ru: "Ошибка соединения. Попробуйте ещё раз.", be: "Памылка злучэння. Паспрабуйце яшчэ раз." },
  "Turn already changed — the board has been refreshed.": { ru: "Ход уже изменился — поле обновлено.", be: "Ход ужо змяніўся — поле абноўлена." },
  "This figure is no longer available.": { ru: "Эта фигура уже недоступна.", be: "Гэтая фігура ўжо недаступная." },
  "Only players can move.": { ru: "Ходить могут только игроки.", be: "Хадзіць могуць толькі гульцы." },
  "Not your turn.": { ru: "Сейчас не ваш ход.", be: "Зараз не ваш ход." },
  "Join the game first.": { ru: "Сначала войдите в партию.", be: "Спачатку ўвайдзіце ў партыю." },
  "The game is not active.": { ru: "Партия не активна.", be: "Партыя не актыўная." },
  "Fair-play decision is pending.": { ru: "Ожидается решение по fair play.", be: "Чакаецца рашэнне па fair play." },
  "No figure is waiting to be placed.": { ru: "Нет фигуры, ожидающей размещения.", be: "Няма фігуры, якая чакае размяшчэння." },
  "It is not the ordering stage.": { ru: "Сейчас не этап заказа фигуры.", be: "Зараз не этап заказу фігуры." },
  "No fair-play decision is pending.": { ru: "Нет ожидающего решения по fair play.", be: "Няма рашэння па fair play, якое чакаецца." },
}

/** Merged dictionary: EN key → { ru, be }. */
const ALL: Dict = {
  ...COMMON, ...HOME, ...FIGURES, ...RULES, ...LORE, ...PLAY, ...SANDBOX,
  ...GATED, ...AUTH, ...PROFILE, ...ADMIN, ...PRINTPLAY, ...PRINT_PLAY_PDF, ...PRINT_PLAY_KIT, ...(import.meta.env.DEV ? DEVTEST : {}), ...REVIEW, ...PVP, ...GATE,
}

/** Lookup per language; EN is empty (translate falls back to the key itself). */
export const DICT: Record<Lang, Record<string, string>> = {
  EN: {},
  RU: Object.fromEntries(Object.entries(ALL).map(([k, v]) => [k, v.ru])),
  BY: Object.fromEntries(Object.entries(ALL).map(([k, v]) => [k, v.be])),
}

/**
 * Translates an English source key into `lang`, interpolating `{name}` params.
 * Preconditions: key is the exact EN string used in App.tsx.
 * Postconditions: returns a non-empty string; unknown key/params degrade to EN.
 */
export function translate(lang: Lang, key: string, params?: Record<string, string | number>): string {
  const text = DICT[lang][key] ?? key
  if (!params) return text
  return Object.entries(params).reduce(
    (acc, [p, v]) => acc.split(`{${p}}`).join(String(v)),
    text,
  )
}

/**
 * Reads the stored viewing language from localStorage.
 * Postconditions: always returns a valid Lang; absent/invalid/corrupted → DEFAULT_LANG.
 */
export function loadStoredLang(): Lang {
  try {
    const v = window.localStorage.getItem(LANG_STORAGE_KEY)
    const stored = v === "BE" ? "BY" : v // migration: pre-rename code
    return stored != null && stored in LANGS ? (stored as Lang) : DEFAULT_LANG
  } catch {
    return DEFAULT_LANG
  }
}

/** Persists the chosen viewing language; failures (private mode) keep a session-only choice. */
export function saveStoredLang(lang: Lang): void {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang)
  } catch {
    // ignore: session-only choice
  }
}

/** True when the geo language question was already answered in this browser. */
export function geoPromptAnswered(): boolean {
  try {
    return window.localStorage.getItem(GEO_PROMPT_STORAGE_KEY) != null
  } catch {
    return true // cannot persist → do not nag repeatedly
  }
}

/** Marks the geo language question as answered. */
export function markGeoPromptAnswered(): void {
  try {
    window.localStorage.setItem(GEO_PROMPT_STORAGE_KEY, "done")
  } catch {
    // ignore
  }
}

/**
 * Fetches the visitor's country code by IP.
 * Preconditions: none; may run offline.
 * Postconditions: resolves an uppercase ISO-3166 alpha-2 code or null; NEVER rejects.
 */
export async function detectCountryCode(): Promise<string | null> {
  try {
    const ctrl = new AbortController()
    const timer = window.setTimeout(() => ctrl.abort(), GEO_TIMEOUT_MS)
    const res = await fetch(GEO_URL, { signal: ctrl.signal })
    window.clearTimeout(timer)
    if (!res.ok) return null
    const json = (await res.json()) as { country_code?: string; countryCode?: string }
    const code = json.country_code ?? json.countryCode ?? null
    return code != null ? code.toUpperCase() : null
  } catch {
    return null
  }
}

/**
 * Maps a country code to the suggested viewing language.
 * Postconditions: unknown/null → "EN" (never throws).
 */
export function langForCountry(code: string | null): Lang {
  if (code == null) return "EN"
  return COUNTRY_TO_LANG[code.toUpperCase()] ?? "EN"
}

/** BCP-47 tag for `<html lang>` (Belarusian is "be" per ISO 639-1, not the "BY" country code). */
export function htmlLangTag(lang: Lang): string {
  return lang === "BY" ? "be" : lang.toLowerCase()
}
