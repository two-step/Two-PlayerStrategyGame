// ── Строки бота: RU / BY / EN ────────────────────────────────────────────────
// Назначение: весь разговорный слой текстового MVP-бота в одном месте.
// Тон — по концепту (ред. 2) и ревью v0.2 §7: мужской род («грузчик»),
// разговорно, без сарказма и панибратства; отказ = формулировка ПРАВИЛА,
// никогда «ты ошибся». Язык выбирается по Telegram language_code (авто:
// be → BY, ru → RU, остальное → EN — решение зафиксировано 2026-11-21).

export type Lang = 'ru' | 'be' | 'en'

/** Автоопределение языка по language_code из апдейта Telegram. */
export function pickLang(code?: string): Lang {
  if (!code) return 'en'
  if (code.startsWith('be')) return 'be'
  if (code.startsWith('ru')) return 'ru'
  return 'en'
}

type Dict = Record<string, string>

const RU: Dict = {
  welcome:
    'Привет, {name}! Я бот-грузчик PuzzleStow — расслабленный соперник по «Отгрузке».\n/play — начать партию · /rules — правила · /notation — как писать ход.\nБез рейтинга — просто играем.',
  help:
    'Команды:\n/play — новая партия (можно «/play hard»)\n/cargo — остаток твоего груза\n/status — счёт и чей ход\n/notation — как писать ход\n/rules — краткие правила\n/stop — закончить партию',
  rules:
    'Кратко (UnderLodar, контейнер 15×11): ты и я грузим СВОИ контейнеры. Я заказываю тебе фигуру — ты размещаешь её; потом ты заказываешь мне. Опора обязательна. Навес считается по сторонам: висящие клетки / (точки опоры + висящие на этой стороне); противоположные консоли не складываются. Больше 50% на сторону — fair play по согласию обеих сторон. Ряд/столбец закрыт целиком = очко. Кто первым закроет 5 рядов — победил. Вращение только на 90/180/270 — зеркалить нельзя.',
  notation:
    'Формат хода: «10 в B2 поворот 90» или строгой нотацией «10B2C4».\nB2 — клетка ТОЧКИ 1 (первая/левая точка фигуры), вращение — вокруг неё.\nРяды: A внизу … K наверху, вход — левый нижний угол A0. Фигуры 01 и 16 — одна точка: «01 в A0».',
  cargoNoGame: 'Панель груза живёт в партии. Начни: /play',
  noSession: 'Партия не идёт. /play — начать.',
  playOver: 'Партия уже закончена. /play — новая.',
  playActive: 'Партия идёт — {phase}\nПродолжаем или начнём заново?',
  btnResume: 'Продолжить',
  btnRestart: 'Заново',
  coinYou: 'Монетка: первым входишь ты. Закажи мне фигуру — номер 1–27.',
  coinBot: 'Монетка: первым вхожу я.',
  youOrder: 'Заказывай мне груз: номер фигуры 1–27.',
  orderBad: 'Не понял. Пришли номер фигуры 1–27, например «16».',
  orderUsed: 'Фигура {fig} уже отгружена у меня. Выбери другую.',
  botPlaced: '{fig} пристроил как {notation}\n{score}\n\n{board}',
  botPass: 'Куда ставить {fig} — мест нет. Признаю: партия твоя.',
  botSealed: 'Мой груз запечатал мне выход (44d) — груз не возвращается к A0. Партия за тобой.',
  yourCargo: 'Твой груз — {fig} ({size} кл.). Куда кладём?',
  placed: 'Принято — {notation}.\n{score}\n\n{board}',
  rejected: 'Этот ход нарушает правило: {reason}\nПопробуй другое место или поворот 📦',
  fairPlayApproved: 'Fair play: согласен на {pct}% звесу — приняло как {notation}.',
  fairPlayDeclined: 'Fair play: {pct}% звесу — отклоняю. Переставь.',
  botFairPlayAsk: 'Мой груз {fig} висит на {pct}% — fair play? Ответь «да» или «нет».',
  botFairPlayRejected: 'Ты отклонил fair play на {pct}%. Ищу другое место или закажи иную фигуру.',
  botFairPlayOverridden: 'Чистого места нет — вето не может сделать фигуру неставимой. Ставлю с {pct}% и помечаю исключение.',
  playerFairPlayOverridden: 'Чистого места нет — вето снято: принимаю {pct}% с записью исключения.',
  fairPlayAnswerBad: 'Ответь «да» или «нет».',
  exitSealedYou: 'Ход запечатал выход (44d) — груз не вернётся к A0. Партия проиграна.',
  playerPass: 'Пас принят — партия за мной. Груз {fig} так и не лёг.',
  gameEnd: '🏁 Партия окончена — {result}\nСчёт: ты {ys} : {os} бот.\nГруз: у тебя {yRem}, у меня {oRem}.',
  resultYouWin: 'победа твоя',
  resultYouLose: 'моя победа',
  resultDraw: 'ничья',
  // ── rich-карточка финала (Bot API 10.1) ────────────────────────────────────
  finalHead: '🏁 {result} · {ys}:{os}',
  finalCaption: 'Тренировка · без рейтинга',
  finalMetric: 'Показатель',
  finalYou: 'Ты',
  finalBot: 'Бот',
  finalRows: 'Закрыто рядов',
  finalStowed: 'Фигур в контейнере',
  finalMoves: 'Ходов',
  finalAvg: 'Средний ответ',
  finalNoAvg: '—',
  finalSeconds: '{value} с',
  finalMs: '{value} мс',
  finalFallbackAvg: 'Средний ответ: {value}.',
  cargoPanel: '📦 Твой груз (27) — осталось {left}:\n{list}\nЦифра — номер фигуры, ▪ — её клетки.',
  statusLine: 'Счёт: ты {ys} : {os} бот. {phase}',
  phaseYouOrder: 'Ход твой: заказываешь мне фигуру.',
  phaseYouPlace: 'Ход твой: размещаешь {fig}.',
  phaseYouFairPlay: 'Ход твой: решаешь, разрешить навес бота.',
  stopped: 'Партия сброшена. /play — новая.',
  unknown: 'Не понял. /help — список команд.',
  errorRetry: 'Сбой с моей стороны — попробуй ещё раз.',
  // ── inline-кнопки (фаза A) ────────────────────────────────────────────────
  btnPlay: '▶ Играть',
  btnHow: 'Как играть',
  btnChannel: '📣 Канал',
  btnCargo: '📦 Груз',
  btnRules: 'Правила',
  btnAgain: 'Реванш',
  btnAllow: 'Разрешаю',
  btnVeto: 'Вето',
  staleButton: 'Кнопка устарела. /status — где мы сейчас.',
  // ── темы приватного чата (фаза A3) ────────────────────────────────────────
  topicGame: '🎮 Партия',
  topicDaily: '🎯 Задача дня',
  topicReview: '📖 Разборы',
  topicGameIntro: 'Здесь идёт игра: /play, заказ груза и ходы.',
  topicDailyIntro: 'Задача дня приходит из канала @puzzlestow.',
  topicReviewIntro: 'После партии здесь будет разбор: где было лучшее место.',
  topicGameOnly: 'Игра живёт в теме «Партия». Открой её, чтобы продолжить.',
  btnOpenTopic: 'Открыть тему',
  // ── канал и deep links (фаза A4) ───────────────────────────────────────────
  channelOpenBot: 'Открыть в боте',
  channelDiscuss: 'Обсудить в чате',
  channelDaily: 'Задача дня #{day}\nСколько клеток у фигуры {id}?\n{shape}\nОтвет — кнопкой ниже.',
  dailyAnswer: 'У фигуры {id} — {size} {cells}.',
  channelReview: 'Разбор #{id}\n\n{rule}\n\nПравила целиком: /rules',
  reviewAnswer: 'Напоминаю правило: {rule}',
  reviewSupport: 'Опора обязательна: фигура стоит на полу или на уже уложенном грузе.',
  reviewOverhang: 'Навес считается по сторонам: висящие клетки против опор на этой же стороне.',
  reviewFairPlay: 'Больше 50% навеса на сторону — fair play по согласию обеих сторон.',
  reviewScore: 'Закрытый целиком ряд или столбец даёт одно очко. Пять очков — победа.',
  reviewExit: '44d: запечатать себе выход — законный ход, но партия проиграна.',
  channelFigure: 'Фигура недели F{id}\n{shape}\nКлеток: {size}. Точек: {dots}. Поворотов: {orientations}.',
  figureAnswer: 'F{id}: {size} клеток, {dots} точки. Поворачивай, но не зеркаль.',
  sourceNote: 'Пришёл из канала — {source}. Играть: /play',
}

const BE: Dict = {
  welcome:
    'Прывітанне, {name}! Я бот-грузчык PuzzleStow — спакойны сапернік па «Адгрузцы».\n/play — пачаць партыю · /rules — правілы · /notation — як пісаць ход.\nБез рэйтынгу — проста гуляем.',
  help:
    'Каманды:\n/play — новая партыя (можна «/play hard»)\n/cargo — рэшткі твайго грузу\n/status — рахунак і чэй ход\n/notation — як пісаць ход\n/rules — кароткія правілы\n/stop — скончыць партыю',
  rules:
    'Каротка (UnderLodar, кантэйнер 15×11): ты і я грузім СВАІ кантэйнеры. Я заказваю табе фігуру — ты размяшчаеш яе; потым ты заказваеш мне. Апора абавязковая. Навіс лічыцца па баках: вісячыя клеткі / (кропкі апоры + вісячыя на гэтым баку); супрацьлеглыя консолі не складаюцца. Больш за 50% на бок — fair play са згоды абодвух бакоў. Рад/слуп закрыты цалкам = бал. Хто першы закрые 5 радоў — перамог. Кручэнне толькі на 90/180/270 — люстэрка нельга.',
  notation:
    'Фармат ходу: «10 у B2 паварот 90» ці строгай натацыяй «10B2C4».\nB2 — клетка ТОЧКІ 1 (першая/левая кропка фігуры), кручэнне — вакол яе.\nРады: A ўнізе … K ўверх, уваход — левы ніжні вугал A0. Фігуры 01 і 16 — адна кропка: «01 у A0».',
  cargoNoGame: 'Панэль грузу жыве ў партыі. Пачні: /play',
  noSession: 'Партыя не ідзе. /play — пачаць.',
  playOver: 'Партыя ўжо скончана. /play — новая.',
  playActive: 'Партыя ідзе — {phase}\nПрацягваем ці пачнём спачатку?',
  btnResume: 'Працягнуць',
  btnRestart: 'Спачатку',
  coinYou: 'Манетка: першым уваходзіш ты. Закажы мне фігуру — нумар 1–27.',
  coinBot: 'Манетка: першым уваходжу я.',
  youOrder: 'Заказвай мне груз: нумар фігуры 1–27.',
  orderBad: 'Не зразумеў. Дашлі нумар фігуры 1–27, напрыклад «16».',
  orderUsed: 'Фігура {fig} ўжо адгрузжана ў мяне. Выберы іншую.',
  botPlaced: '{fig} прытуляў як {notation}\n{score}\n\n{board}',
  botPass: 'Куда ставіць {fig} — месцаў няма. Прызнаю: партыя твая.',
  botSealed: 'Мой груз запячатаў мне выхад (44d) — груз не вяртаецца да A0. Партыя за табой.',
  yourCargo: 'Твой груз — {fig} ({size} кл.). Куда кладзем?',
  placed: 'Прынята — {notation}.\n{score}\n\n{board}',
  rejected: 'Гэты ход парушае правіла: {reason}\nПаспрабуй іншае месца ці паварот 📦',
  fairPlayApproved: 'Fair play: згодзен на {pct}% звесу — прыняло як {notation}.',
  fairPlayDeclined: 'Fair play: {pct}% звесу — адхіляю. Перастаў.',
  botFairPlayAsk: 'Мой груз {fig} вісіць на {pct}% — fair play? Адкажы «так» ці «не».',
  botFairPlayRejected: 'Ты адхіліў fair play на {pct}%. Шукаю іншае месца або закажы іншую фігуру.',
  botFairPlayOverridden: 'Чистага месца няма — вета не можа зрабіць фігуру непастаўленай. Стаўлю з {pct}% і пазначаю выключэнне.',
  playerFairPlayOverridden: 'Чистага месца няма — вета знята: прымаю {pct}% з запісам выключэння.',
  fairPlayAnswerBad: 'Адкажы «так» ці «не».',
  exitSealedYou: 'Ход запячатаў выхад (44d) — груз не вернецца да A0. Партыя прайграна.',
  playerPass: 'Пас прыняты — партыя за мной. Груз {fig} так і не лёг.',
  gameEnd: '🏁 Партыя скончана — {result}\nРахунак: ты {ys} : {os} бот.\nГруз: у цябе {yRem}, у мяне {oRem}.',
  resultYouWin: 'перамога твоя',
  resultYouLose: 'моя перамога',
  resultDraw: 'нічыя',
  finalHead: '🏁 {result} · {ys}:{os}',
  finalCaption: 'Трэніроўка · без рэйтынгу',
  finalMetric: 'Паказчык',
  finalYou: 'Ты',
  finalBot: 'Бот',
  finalRows: 'Закрыта радоў',
  finalStowed: 'Фігур у кантэйнеры',
  finalMoves: 'Хадоў',
  finalAvg: 'Сярэдні адказ',
  finalNoAvg: '—',
  finalSeconds: '{value} с',
  finalMs: '{value} мс',
  finalFallbackAvg: 'Сярэдні адказ: {value}.',
  cargoPanel: '📦 Твой груз (27) — засталося {left}:\n{list}\nЛічба — нумар фігуры, ▪ — яе клеткі.',
  statusLine: 'Рахунак: ты {ys} : {os} бот. {phase}',
  phaseYouOrder: 'Ход твой: заказваеш мне фігуру.',
  phaseYouPlace: 'Ход твой: размяшчаеш {fig}.',
  phaseYouFairPlay: 'Ход твой: вырашаеш, дазволіць навіс бота.',
  stopped: 'Партыя скінута. /play — новая.',
  unknown: 'Не зразумеў. /help — спіс каманд.',
  errorRetry: 'Збой з маімі бокам — паспрабуй яшчэ раз.',
  btnPlay: '▶ Гуляць',
  btnHow: 'Як гуляць',
  btnChannel: '📣 Канал',
  btnCargo: '📦 Груз',
  btnRules: 'Правілы',
  btnAgain: 'Рэванш',
  btnAllow: 'Дазваляю',
  btnVeto: 'Вета',
  staleButton: 'Кнопка састарэла. /status — дзе мы цяпер.',
  topicGame: '🎮 Партыя',
  topicDaily: '🎯 Задача дня',
  topicReview: '📖 Разборы',
  topicGameIntro: 'Тут ідзе гульня: /play, заказ грузу і хады.',
  topicDailyIntro: 'Задача дня прыходзіць з канала @puzzlestow.',
  topicReviewIntro: 'Пасля партыі тут будзе разбор: дзе было лепшае месца.',
  topicGameOnly: 'Гульня жыве ў тэме «Партыя». Адчыні яе, каб працягнуць.',
  btnOpenTopic: 'Адчыніць тэму',
  // ── канал і deep links (фаза A4) ───────────────────────────────────────────
  channelOpenBot: 'Адчыніць у боце',
  channelDiscuss: 'Абмеркаваць у чаце',
  channelDaily: 'Задача дня #{day}\nКолькі клетак у фігуры {id}?\n{shape}\nАдказ — кнопкай ніжэй.',
  dailyAnswer: 'У фігуры {id} — {size} {cells}.',
  channelReview: 'Разбор #{id}\n\n{rule}\n\nПравілы цалкам: /rules',
  reviewAnswer: 'Нагадваю правіла: {rule}',
  reviewSupport: 'Апора абавязковая: фігура стаіць на падлозе або на ўжо ўкладзеным грузе.',
  reviewOverhang: 'Навіс лічыцца па баках: вісячыя клеткі супраць апор на гэтым жа баку.',
  reviewFairPlay: 'Больш за 50% навісу на бок — fair play са згоды абодвух бакоў.',
  reviewScore: 'Закрыты цалкам рад або слуп дае адзін бал. Пяць балаў — перамога.',
  reviewExit: '44d: запячатаць сабе выхад — законны ход, але партыя прайграна.',
  channelFigure: 'Фігура тыдня F{id}\n{shape}\nКлетак: {size}. Кропак: {dots}. Паваротаў: {orientations}.',
  figureAnswer: 'F{id}: {size} клетак, {dots} кропкі. Паварочвай, але не люстэр.',
  sourceNote: 'Прыйшоў з канала — {source}. Гуляць: /play',
}

const EN: Dict = {
  welcome:
    'Hi {name}! I am the PuzzleStow loader bot — your relaxed stowage opponent.\n/play to start a game · /rules for the rules · /notation for the move format.\nUnrated — we just play.',
  help:
    'Commands:\n/play — new game (optionally “/play hard”)\n/cargo — your remaining cargo\n/status — score and whose turn\n/notation — how to write a move\n/rules — quick rules\n/stop — end the game',
  rules:
    'In short (UnderLodar, 15×11 container): you and I load OUR OWN containers. I name a figure for you — you place it; then you name one for me. Support is mandatory. Overhang is judged per side: hanging cells / (support points + hanging cells on that side); opposite cantilevers do not add up. Over 50% on a side needs two-sided fair play. A fully closed row/column scores a point. First to close 5 rows wins. Rotations 90/180/270 only — no mirroring.',
  notation:
    'Move format: “10 в B2 поворот 90” style — “10 at B2 turn 90” — or strict notation “10B2C4”.\nB2 is the cell of POINT 1 (the first/left dot of the figure); rotation is around it.\nRows: A at the bottom … K on top; entrance at the bottom-left corner A0. Figures 01 and 16 have one dot: “01 at A0”.',
  cargoNoGame: 'The cargo panel lives inside a game. Start with /play',
  noSession: 'No game in progress. /play to start.',
  playOver: 'The game is already over. /play for a new one.',
  playActive: 'A game is in progress — {phase}\nContinue it or start over?',
  btnResume: 'Continue',
  btnRestart: 'Start over',
  coinYou: 'Coin: you enter first. Name a figure for me — number 1–27.',
  coinBot: 'Coin: I enter first.',
  youOrder: 'Order my cargo: figure number 1–27.',
  orderBad: 'Didn’t get it. Send a figure number 1–27, e.g. “16”.',
  orderUsed: 'Figure {fig} is already stowed on my side. Pick another.',
  botPlaced: 'Stowed {fig} as {notation}\n{score}\n\n{board}',
  botPass: 'Nowhere to put {fig}. I concede — the game is yours.',
  botSealed: 'My load sealed my own exit (44d) — no way back to A0. The game is yours.',
  yourCargo: 'Your cargo is {fig} ({size} cells). Where do we put it?',
  placed: 'Accepted — {notation}.\n{score}\n\n{board}',
  rejected: 'This move breaks a rule: {reason}\nTry another spot or rotation 📦',
  fairPlayApproved: 'Fair play: I agree to the {pct}% overhang — accepted as {notation}.',
  fairPlayDeclined: 'Fair play: {pct}% overhang — declined. Place it elsewhere.',
  botFairPlayAsk: 'My load {fig} hangs {pct}% — fair play? Reply "yes" or "no".',
  botFairPlayRejected: 'You declined fair play at {pct}%. I will look for another spot, or order a different figure.',
  botFairPlayOverridden: 'No clean spot exists — a veto cannot make the figure unplaceable. Placing at {pct}% and logging the exception.',
  playerFairPlayOverridden: 'No clean spot exists — veto overridden: accepting {pct}% with the exception logged.',
  fairPlayAnswerBad: 'Reply "yes" or "no".',
  exitSealedYou: 'The move sealed the exit (44d) — the load can’t return to A0. You lose the game.',
  playerPass: 'Pass accepted — the game is mine. Figure {fig} never landed.',
  gameEnd: '🏁 Game over — {result}\nScore: you {ys} : {os} bot.\nCargo left: you {yRem}, me {oRem}.',
  resultYouWin: 'your win',
  resultYouLose: 'my win',
  resultDraw: 'a draw',
  finalHead: '🏁 {result} · {ys}:{os}',
  finalCaption: 'Practice · unrated',
  finalMetric: 'Metric',
  finalYou: 'You',
  finalBot: 'Bot',
  finalRows: 'Rows closed',
  finalStowed: 'Figures stowed',
  finalMoves: 'Moves',
  finalAvg: 'Average reply',
  finalNoAvg: '—',
  finalSeconds: '{value} s',
  finalMs: '{value} ms',
  finalFallbackAvg: 'Average reply: {value}.',
  cargoPanel: '📦 Your cargo (27) — {left} left:\n{list}\nNumber = figure id, ▪ = its cells.',
  statusLine: 'Score: you {ys} : {os} bot. {phase}',
  phaseYouOrder: 'Your turn: name a figure for me.',
  phaseYouPlace: 'Your turn: place {fig}.',
  phaseYouFairPlay: 'Your turn: judge the bot\'s overhang.',
  stopped: 'Game reset. /play for a new one.',
  unknown: 'Didn’t get that. /help for the command list.',
  errorRetry: 'A failure on my side — please try again.',
  btnPlay: '▶ Play',
  btnHow: 'How to play',
  btnChannel: '📣 Channel',
  btnCargo: '📦 Cargo',
  btnRules: 'Rules',
  btnAgain: 'Rematch',
  btnAllow: 'Allow',
  btnVeto: 'Veto',
  staleButton: 'That button is stale. /status shows where we are.',
  topicGame: '🎮 Game',
  topicDaily: '🎯 Daily puzzle',
  topicReview: '📖 Reviews',
  topicGameIntro: 'The game lives here: /play, cargo orders and moves.',
  topicDailyIntro: 'The daily puzzle comes from the @puzzlestow channel.',
  topicReviewIntro: 'After a game, the review shows where the best spot was.',
  topicGameOnly: 'The game lives in the Game topic. Open it to continue.',
  btnOpenTopic: 'Open topic',
  // ── channel and deep links (phase A4) ──────────────────────────────────────
  channelOpenBot: 'Open in bot',
  channelDiscuss: 'Discuss in chat',
  channelDaily: 'Daily puzzle #{day}\nHow many cells does figure {id} have?\n{shape}\nAnswer with the button below.',
  dailyAnswer: 'Figure {id} has {size} {cells}.',
  channelReview: 'Review #{id}\n\n{rule}\n\nFull rules: /rules',
  reviewAnswer: 'Rule reminder: {rule}',
  reviewSupport: 'Support is mandatory: a figure rests on the floor or on cargo already stowed.',
  reviewOverhang: 'Overhang is judged per side: hanging cells against supports on that same side.',
  reviewFairPlay: 'Over 50% on a side needs fair play — both sides must agree.',
  reviewScore: 'A fully closed row or column scores one point. Five points win.',
  reviewExit: '44d: sealing your own exit is legal, but you lose the game.',
  channelFigure: 'Figure of the week F{id}\n{shape}\nCells: {size}. Dots: {dots}. Rotations: {orientations}.',
  figureAnswer: 'F{id}: {size} cells, {dots} dots. Rotate it, never mirror it.',
  sourceNote: 'You came from the channel — {source}. Play: /play',
}

const DICTS: Record<Lang, Dict> = { ru: RU, be: BE, en: EN }

/**
 * Перевод с подстановкой {параметров}.
 * Предусловия: ключ может отсутствовать в BY — тогда фолбэк EN, затем сам ключ.
 * Постусловия: никогда не бросает; незаполненный параметр остаётся «{key}».
 */
export function t(lang: Lang, key: string, params: Record<string, string | number> = {}): string {
  const raw = DICTS[lang][key] ?? DICTS.en[key] ?? key
  return raw.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m))
}

/** Склонение «клетка/клетки/клеток» для чисел в постах канала. */
export function cellsWord(lang: Lang, count: number): string {
  if (lang === 'en') return count === 1 ? 'cell' : 'cells'
  const last = count % 10
  const lastTwo = count % 100
  if (last === 1 && lastTwo !== 11) return 'клетка'
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return lang === 'be' ? 'клеткі' : 'клетки'
  return lang === 'be' ? 'клетак' : 'клеток'
}
