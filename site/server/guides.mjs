/* Guides at /<id> and /en/<id>: each answers one question people really type into a search, in full, whether or not the
   reader ever opens dotop. A page made only to catch a search is what search engines take sites out for, so a guide is
   worth adding when there is something of our own to say, and its facts have a source.

   Blocks: ['p' | 'h2', text], ['list' | 'steps', [text or [title, text]]], ['table', [head, …rows]],
   ['links', [[address, title]]], ['go', address, title], ['faq', [[question, answer]]]. */
const steamworks = page => `https://partner.steamgames.com/doc/${page}`;

export const guides = {
  'code-from-phone': {
    card: { ru: 'Делать игры и приложения с телефона', en: 'Build games and apps from a phone' },
    title: { ru: 'Как делать игры и приложения с ИИ прямо с телефона', en: 'How to build games and apps with AI from your phone' },
    lead: {
      ru: 'Телефона хватает, чтобы ставить задачи, проверять результат и выпускать обновления. Разберём, где при этом живёт код, что писать ИИ и чего с телефона делать не стоит.',
      en: 'A phone is enough to set tasks, check the result and ship updates. Here is where the code lives, what to write to the AI and what is better left to a computer.'
    },
    parts: [
      ['h2', { ru: 'Где живёт проект', en: 'Where the project lives' }],
      ['p', { ru: 'Телефон — это пульт. Файлы, сборка и команды работают в одном из четырёх мест:', en: 'The phone is the remote control. Files, builds and commands run in one of four places:' }],
      ['table', [
        [{ ru: 'Место', en: 'Place' }, { ru: 'Когда подходит', en: 'When it fits' }, { ru: 'Что нужно', en: 'What you need' }],
        [{ ru: 'Свой компьютер', en: 'Your own computer' }, { ru: 'Проект уже есть, нужны редактор движка и полная скорость', en: 'The project exists already and needs an engine editor and full speed' }, { ru: 'Компьютер включён и в сети', en: 'The computer is on and online' }],
        [{ ru: 'Облачный компьютер', en: 'A cloud computer' }, { ru: 'Своего компьютера нет или он выключен', en: 'You have no computer, or it is off' }, { ru: 'Оплата по часам', en: 'Paid by the hour' }],
        [{ ru: 'Android с Termux', en: 'Android with Termux' }, { ru: 'Сайты, боты, игры на Godot', en: 'Websites, bots, Godot games' }, { ru: 'Termux из F-Droid или GitHub', en: 'Termux from F-Droid or GitHub' }],
        [{ ru: 'Сам телефон, в том числе iPhone', en: 'The phone itself, an iPhone too' }, { ru: 'Небольшие веб-игры и страницы', en: 'Small web games and pages' }, { ru: 'Открытая вкладка браузера', en: 'An open browser tab' }]
      ]],
      ['h2', { ru: 'Как идёт работа', en: 'How the work goes' }],
      ['steps', [
        [{ ru: 'Выбери место и модель', en: 'Pick a place and a model' }, { ru: 'Claude, GPT, DeepSeek, Gemini или своя модель: по своей подписке, по своему ключу или через облако.', en: 'Claude, GPT, DeepSeek, Gemini or a model of your own: with your subscription, your key or a cloud.' }],
        [{ ru: 'Начни с режима «Анализ»', en: 'Start in analysis mode' }, { ru: 'В нём ИИ читает проект и отвечает, но ничего не меняет. Так видно, правильно ли он понял задачу.', en: 'There the AI reads the project and answers but changes nothing, so you see whether it understood the task.' }],
        [{ ru: 'Дай одну задачу', en: 'Give it one task' }, { ru: 'Маленькие изменения легко проверить с экрана телефона, большие — почти невозможно.', en: 'Small changes are easy to check on a phone screen, big ones are nearly impossible.' }],
        [{ ru: 'Посмотри, что изменилось', en: 'Look at what changed' }, { ru: 'Сначала список файлов, потом сам результат: открой игру или страницу и потрогай её.', en: 'The list of files first, then the result itself: open the game or the page and try it.' }],
        [{ ru: 'Покажи людям', en: 'Show it to people' }, { ru: 'Выложи сборку, собери отзывы и отправь их ИИ следующей задачей.', en: 'Post the build, collect feedback and send it to the AI as the next task.' }]
      ]],
      ['h2', { ru: 'Что писать в задаче', en: 'What to write in a task' }],
      ['list', [
        { ru: 'Что должно получиться, а не как это написать: «после третьего столкновения показывай экран конца игры с очками».', en: 'What should happen, not how to code it: “after the third crash show a game over screen with the score”.' },
        { ru: 'Как проверить: «открой игру, врежься три раза, экран должен появиться сразу».', en: 'How to check it: “open the game, crash three times, the screen should appear at once”.' },
        { ru: 'Чего не трогать: «управление и музыку не меняй».', en: 'What to leave alone: “do not touch the controls and the music”.' },
        { ru: 'Скриншот, если дело во внешнем виде. Обведённое место объясняет лучше абзаца текста.', en: 'A screenshot when it is about looks. A circled spot explains more than a paragraph.' }
      ]],
      ['h2', { ru: 'Чего с телефона делать не стоит', en: 'What a phone is bad for' }],
      ['p', { ru: 'Собирать большие 3D-сцены мышью, править анимацию по кадрам и настраивать проект в окне Unity или Unreal: для этого нужен большой экран. С телефона удобно остальное: код, тексты, баланс, исправления, обновления и ответы игрокам.', en: 'Arranging big 3D scenes by hand, editing animation frame by frame and setting up a project in the Unity or Unreal window: those want a big screen. The rest is comfortable from a phone: code, texts, balance, fixes, updates and answers to players.' }],
      ['go', '/#/ai', { ru: 'Открыть ИИ-мир', en: 'Open AI World' }],
      ['faq', [
        [{ ru: 'Можно ли программировать на iPhone без компьютера?', en: 'Can I code on an iPhone without a computer?' }, { ru: 'Да. Проект может лежать на облачном компьютере или прямо в браузере iPhone, а задачи выполняет ИИ-агент. Для небольших веб-игр этого достаточно.', en: 'Yes. The project can live on a cloud computer or right in the iPhone\'s browser, and an AI agent does the tasks. For small web games that is enough.' }],
        [{ ru: 'Нужно ли уметь программировать?', en: 'Do I need to know how to code?' }, { ru: 'Для первой версии нет. Но проверять результат всё равно тебе: чем точнее описано, что должно быть на экране, тем меньше переделок.', en: 'Not for a first version. Checking the result is still up to you: the more exactly you say what should be on the screen, the less gets redone.' }],
        [{ ru: 'Кому принадлежит код?', en: 'Who owns the code?' }, { ru: 'Файлы остаются там, где лежит проект. На сайт приходят шаги задачи, изменения и файлы, которые ты открываешь.', en: 'The files stay where the project lives. The site receives the steps of a task, the changes and the files you open.' }]
      ]]
    ]
  },
  'find-playtesters': {
    card: { ru: 'Найти тестеров для игры', en: 'Find playtesters for a game' },
    title: { ru: 'Где найти тестеров для инди-игры и что у них спрашивать', en: 'Where to find playtesters for an indie game and what to ask them' },
    lead: {
      ru: 'Друзья скажут, что игра классная. Чтобы узнать, где в ней скучно и непонятно, нужны незнакомые люди, короткое задание и правильные вопросы.',
      en: 'Friends will say the game is great. To learn where it is dull or unclear you need strangers, a short task and the right questions.'
    },
    parts: [
      ['h2', { ru: 'Что подготовить', en: 'What to prepare' }],
      ['list', [
        { ru: 'Сборку, которая открывается за минуту. Лучше всего версия для браузера: ничего не нужно скачивать и разрешать.', en: 'A build that opens within a minute. A browser version is best: nothing to download or allow.' },
        { ru: 'Один вопрос, на который ты ищешь ответ. «Понятно ли, куда идти?» полезнее, чем «как вам игра?».', en: 'One question you want answered. “Is it clear where to go?” is worth more than “what do you think?”.' },
        { ru: 'Список устройств, на которых ты сам игру не проверял.', en: 'A list of devices you have not tried the game on yourself.' }
      ]],
      ['h2', { ru: 'Где искать', en: 'Where to look' }],
      ['table', [
        [{ ru: 'Место', en: 'Place' }, { ru: 'Чем полезно', en: 'What it gives' }, { ru: 'О чём помнить', en: 'Keep in mind' }],
        [{ ru: 'Steam Playtest', en: 'Steam Playtest' }, { ru: 'Набор игроков прямо со страницы игры в Steam', en: 'Players sign up right on the game\'s Steam page' }, { ru: 'Игра уже должна быть заведена в Steamworks', en: 'The game must already be set up in Steamworks' }],
        [{ ru: 'itch.io', en: 'itch.io' }, { ru: 'Игроки, привыкшие к незаконченным играм', en: 'Players used to unfinished games' }, { ru: 'Без своего анонса страницу мало кто увидит', en: 'Few will see the page unless you announce it' }],
        [{ ru: 'Сообщества на Reddit и в Discord', en: 'Communities on Reddit and Discord' }, { ru: 'Подробные ответы от других разработчиков', en: 'Detailed answers from other developers' }, { ru: 'Сначала помоги другим: рекламу без участия удаляют', en: 'Help others first: plain adverts get removed' }],
        [{ ru: 'Тест-задания в dotop', en: 'Test tasks on dotop' }, { ru: 'Отчёт по шагам со скриншотами за награду в искрах', en: 'A report step by step with screenshots, for a reward in sparks' }, { ru: 'До 10 шагов в задании, отчёт принимаешь ты сам', en: 'Up to 10 steps in a task, and you accept the report yourself' }]
      ]],
      ['h2', { ru: 'Как написать задание', en: 'How to write the task' }],
      ['steps', [
        [{ ru: 'Скажи, с чего начать', en: 'Say where to start' }, { ru: 'Ссылка на сборку, устройство и сколько времени это займёт.', en: 'The link to the build, the device and how long it takes.' }],
        [{ ru: 'Дай цель, а не инструкцию', en: 'Give a goal, not directions' }, { ru: '«Дойди до второго уровня» покажет, где человек застрял. «Нажми сюда, потом сюда» не покажет ничего.', en: '“Reach the second level” shows where a person got stuck. “Press here, then here” shows nothing.' }],
        [{ ru: 'Попроси записать момент', en: 'Ask for the moment' }, { ru: 'Скриншот или видео места, где стало непонятно, и что человек ждал увидеть.', en: 'A screenshot or a video of the unclear spot, and what the person expected to see.' }],
        [{ ru: 'Закончи одним вопросом', en: 'End with one question' }, { ru: '«В какой момент ты бы закрыл игру?» Ответ на него честнее любой оценки.', en: '“At what point would you have quit?” The answer is more honest than any rating.' }]
      ]],
      ['h2', { ru: 'Что делать с ответами', en: 'What to do with the answers' }],
      ['p', { ru: 'Не исправляй всё подряд. Выпиши места, где застряли хотя бы двое, начни с самого раннего в игре: до следующих многие просто не дошли. Потом выпусти обновление и напиши тем, кто помог, что именно изменилось благодаря им. Такие люди приходят тестировать снова.', en: 'Do not fix everything at once. List the places where at least two people got stuck and start with the earliest one in the game: many never reached the later ones. Then ship an update and tell those who helped what changed because of them. Such people come back to test again.' }],
      ['go', '/#/earn', { ru: 'Открыть тест-задания', en: 'Open test tasks' }],
      ['faq', [
        [{ ru: 'Сколько тестеров нужно?', en: 'How many testers do I need?' }, { ru: 'Для понятности управления и обучения обычно хватает пяти-семи новых людей за раз. Для баланса и поиска ошибок на разных устройствах нужны десятки.', en: 'For clear controls and a clear tutorial five to seven new people at a time are usually enough. Balance and bugs on different devices need dozens.' }],
        [{ ru: 'Нужно ли платить тестерам?', en: 'Should testers be paid?' }, { ru: 'За свободную игру не обязательно. За отчёт по шагам честнее дать награду: деньги, ключ от игры или искры.', en: 'Not for simply playing. For a report step by step a reward is fair: money, a key to the game or sparks.' }],
        [{ ru: 'Когда начинать?', en: 'When should I start?' }, { ru: 'Как только в игре есть первые пять минут. Чем раньше найдено непонятное место, тем дешевле его исправить.', en: 'As soon as the game has its first five minutes. The earlier an unclear spot is found, the cheaper it is to fix.' }]
      ]]
    ]
  },
  'release-on-steam': {
    card: { ru: 'Выпустить игру в Steam: шаги и сроки', en: 'Release a game on Steam: steps and timing' },
    title: { ru: 'Как выпустить игру в Steam: шаги, сроки и расходы', en: 'How to release a game on Steam: steps, timing and costs' },
    lead: {
      ru: 'От регистрации до первого релиза обычно проходит месяц или больше, и почти всё это время занимают проверки и ожидание. Вот порядок, в котором ничего не придётся ждать дважды.',
      en: 'From signing up to a first release it usually takes a month or more, and most of it is reviews and waiting. This is the order in which you wait for nothing twice.'
    },
    parts: [
      ['h2', { ru: 'Порядок действий', en: 'The order of steps' }],
      ['steps', [
        [{ ru: 'Аккаунт Steamworks', en: 'A Steamworks account' }, { ru: 'Договор с Valve, данные банка, налоговая анкета и подтверждение личности. Имя в документах и в банке должно совпадать. Проверка налоговых данных может занять до 30 дней, поэтому начни с неё.', en: 'The agreement with Valve, bank details, the tax interview and proof of identity. The name in the papers and at the bank must match. Checking the tax details can take up to 30 days, so start with them.' }],
        [{ ru: 'Взнос за игру', en: 'The fee for the game' }, { ru: '$100 за каждую игру. Первые игры нельзя выпустить раньше чем через 21 день после оплаты.', en: '$100 for each game. Your first games cannot come out sooner than 21 days after it is paid.' }],
        [{ ru: 'Страница «Скоро выйдет»', en: 'The Coming Soon page' }, { ru: 'Отправь её на проверку хотя бы за 7 рабочих дней до нужной даты. До релиза она должна провисеть открытой не меньше двух недель, а лучше несколько месяцев: всё это время она собирает список желаемого.', en: 'Send it for review at least 7 business days before the date you need. It must stay public for at least two weeks before the release; several months is better, as it collects wishlists all that time.' }],
        [{ ru: 'Сборка', en: 'The build' }, { ru: 'Загрузи игру, проверь её через клиент Steam на чужом компьютере и отправь на проверку. Её принимают после страницы, обе проверки обычно занимают по нескольку рабочих дней.', en: 'Upload the game, try it through the Steam client on somebody else\'s computer and send it for review. It is taken after the page, and each review usually takes a few business days.' }],
        [{ ru: 'Релиз', en: 'The release' }, { ru: 'Одобренная игра сама не выйдет: кнопку нажимаешь ты.', en: 'An approved game does not come out by itself: you press the button.' }]
      ]],
      ['h2', { ru: 'Сколько это стоит', en: 'What it costs' }],
      ['table', [
        [{ ru: 'Расход', en: 'Cost' }, { ru: 'Сколько', en: 'How much' }, { ru: 'Когда', en: 'When' }],
        [{ ru: 'Взнос Steam Direct', en: 'The Steam Direct fee' }, { ru: '$100 за игру', en: '$100 per game' }, { ru: 'Сразу. Возвращается, когда доход игры достигнет $1000', en: 'At once. Comes back when the game has earned $1,000' }],
        [{ ru: 'Комиссия Steam', en: 'Steam\'s share' }, { ru: '30% с продаж до $10 млн', en: '30% of sales up to $10 million' }, { ru: 'С каждой продажи', en: 'From every sale' }],
        [{ ru: 'Налог и банк', en: 'Tax and the bank' }, { ru: 'Зависит от страны', en: 'Depends on the country' }, { ru: 'При каждой выплате', en: 'With every payout' }]
      ]],
      ['h2', { ru: 'Самому или с издателем', en: 'On your own or with a publisher' }],
      ['p', { ru: 'Самому стоит идти, если банк в твоей стране принимает выплаты Valve и ты готов разобраться с договором и налоговой анкетой. Издатель нужен, когда выплаты в страну не приходят, нет времени на документы или нужна помощь со страницей и сборкой. Прежде чем подписать договор, проверь три вещи: кому остаются права на игру, с какой суммы считается доля издателя и как договор закончить.', en: 'Go on your own if a bank in your country accepts payouts from Valve and you are ready to deal with the agreement and the tax interview. A publisher helps when payouts do not reach your country, when there is no time for papers or when the page and the build need work. Check three things before signing: who keeps the rights, which sum the publisher\'s share is counted from and how the contract ends.' }],
      ['go', '/steam', { ru: 'Условия издания в dotop: 2%', en: 'Publishing with dotop: 2%' }],
      ['faq', [
        [{ ru: 'За сколько дней можно выпустить игру в Steam?', en: 'How fast can a game be released on Steam?' }, { ru: 'Первую — не раньше чем через 21 день после оплаты взноса, и страница «Скоро выйдет» должна быть открыта хотя бы две недели. Проверки страницы и сборки лучше пройти внутри этого срока.', en: 'The first one no sooner than 21 days after the fee is paid, with the Coming Soon page public for at least two weeks. It is best to pass the reviews of the page and the build within that time.' }],
        [{ ru: 'Возвращает ли Steam $100?', en: 'Does Steam return the $100?' }, { ru: 'Да, когда доход игры достигнет $1000. Если игра столько не заработала, взнос не возвращается.', en: 'Yes, once the game has earned $1,000. If it earns less, the fee is not returned.' }],
        [{ ru: 'Нужна ли компания?', en: 'Do I need a company?' }, { ru: 'Нет, можно зарегистрироваться как частное лицо. Важно, чтобы имя совпадало с именем владельца банковского счёта.', en: 'No, you can sign up as an individual. What matters is that the name matches the holder of the bank account.' }]
      ]],
      ['h2', { ru: 'Правила Valve', en: 'Valve\'s own rules' }],
      ['links', [
        [steamworks('gettingstarted/onboarding'), { ru: 'Регистрация и сроки первых релизов', en: 'Onboarding and the timing of first releases' }],
        [steamworks('gettingstarted/appfee'), { ru: 'Взнос за игру', en: 'The app fee' }],
        [steamworks('store/coming_soon'), { ru: 'Страница «Скоро выйдет»', en: 'The Coming Soon page' }],
        [steamworks('store/releasing'), { ru: 'Выпуск игры', en: 'Releasing a product' }]
      ]]
    ]
  }
};
