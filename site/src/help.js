/* «Справка»: everything about dotop from A to Z, in sections and short articles. Pages keep only what is needed
   to act; how and why lives here, behind a «?» next to the thing it explains.

   An article is a title, one line of lead and blocks, drawn by helpArticleHtml() in app.js:
     ['steps', [[icon, title, text], …]]   numbered steps with icons
     ['tiles', [[icon, title, text], …]]   a grid of small cards
     ['flow', [[icon, title, text], …]]    a row of nodes with arrows between them
     ['table', header, rows]               a small table
     ['p', text] · ['tip', text] · ['code', text] · ['cta', href, label, icon] */

export const helpSections = [
  { id: 'start', icon: 'sparkle', title: 'Начало' },
  { id: 'feed', icon: 'home', title: 'Лента и посты' },
  { id: 'ai', icon: 'code', title: 'ИИ-мир' },
  { id: 'steam', icon: 'steam', title: 'Steam' },
  { id: 'plus', icon: 'crown', title: 'Плюс и оплата' },
  { id: 'safety', icon: 'shield', title: 'Безопасность' }
];

export const helpArticles = [
  {
    id: 'about', section: 'start', icon: 'sparkle', title: 'Что такое dotop',
    lead: 'Лента проектов, путь в Steam и ИИ в твоём проекте — в одном приложении.',
    blocks: [
      ['tiles', [
        ['home', 'Лента', 'Игры, приложения и инструменты. Демо прямо в посте, отзывы, поддержка'],
        ['steam', 'Steam', 'Готовность к релизу, заявка издателю и выплаты'],
        ['sparkle', 'ИИ-мир', 'Claude Code и Codex работают в твоём проекте, задачи — с телефона'],
        ['crown', 'Плюс', 'Без рекламы, облако dotop и облачный компьютер']
      ]],
      ['flow', [['comment', 'Отзыв в ленте', ''], ['sparkle', 'Задача ИИ', ''], ['refresh', 'Обновление поста', '']]],
      ['tip', 'Пост, папка в ИИ-мире и заявка в Steam — это один проект.']
    ]
  },
  {
    id: 'account', section: 'start', icon: 'user', title: 'Аккаунт и вход',
    lead: 'Один аккаунт для ленты, Steam и ИИ-мира.',
    blocks: [
      ['tiles', [
        ['send', 'Почта', 'Почта и пароль'],
        ['globe', 'Одной кнопкой', 'Google, Apple, Яндекс ID, GitHub'],
        ['gear', 'Настройки', 'Вход и почта, уведомления, приватность, тема']
      ]],
      ['cta', '#/settings', 'Настройки', 'gear']
    ]
  },

  {
    id: 'publish', section: 'feed', icon: 'plus', title: 'Публикация поста',
    lead: 'Кнопка «+» — пост за минуту, по ссылке ещё быстрее.',
    blocks: [
      ['steps', [
        ['wand', 'Ссылка', 'Steam, itch.io, GitHub, магазины или сайт — поля заполнятся сами'],
        ['image', 'Картинки и пара слов', 'Что это и для кого'],
        ['flag', 'Стадия, платформы, цена', 'Отметки на карточке и фильтры ленты'],
        ['doc', 'Страница поста', 'Текст, картинки, GIF и видео блоками'],
        ['play', 'Демо', 'Ссылка на веб-версию — кнопка «Играть» прямо в посте']
      ]]
    ]
  },
  {
    id: 'import', section: 'feed', icon: 'wand', title: 'Заполнить по ссылке',
    lead: 'Вставь ссылку — dotop заберёт всё, что найдёт.',
    blocks: [
      ['tiles', [
        ['steam', 'Steam', 'Описание с GIF, скриншоты, жанры, платформы, дата выхода и цена'],
        ['branch', 'GitHub', 'README и картинки из него'],
        ['globe', 'Сайт и магазины', 'Название, описание, картинка']
      ]],
      ['tip', 'Вышла игра или изменилась цена в Steam — пост обновится сам: проверка раз в 12 часов.']
    ]
  },
  {
    id: 'support', section: 'feed', icon: 'coins', title: 'Поддержка и искры',
    lead: '«Поддержать» в посте открывает панель подарков.',
    blocks: [
      ['tiles', [
        ['sparkle', 'Подарки искрами', 'Искра 5 · На багфикс 25 · Ночной билд 50 · Огонь 100 · На релиз 300'],
        ['coins', 'Деньгами', 'По ссылке автора (Boosty, Patreon) — напрямую ему'],
        ['briefcase', 'Финансирование', 'Заявка автору: инвестиции, спонсорство, издательство']
      ]],
      ['p', 'Искры дают за помощь авторам:'],
      ['tiles', [
        ['check', '+20', 'Автор принял отчёт'],
        ['code', '+10', 'Отзыв отдали ИИ'],
        ['refresh', '+15', 'Учли в обновлении'],
        ['pin', '+10', 'Закрепили комментарий']
      ]],
      ['tip', 'Искры тратятся на подарки, день продвижения (100) и неделю Плюса (300).']
    ]
  },
  {
    id: 'feedback', section: 'feed', icon: 'refresh', title: 'Отзывы, ИИ и обновления',
    lead: 'Отзыв игрока становится задачей ИИ, а готовая задача — обновлением.',
    blocks: [
      ['flow', [['play', 'Игрок оценил демо', ''], ['comment', 'Баг, идея, вопрос', ''], ['sparkle', 'Задача ИИ', ''], ['bell', 'Обновление', '']]],
      ['tip', 'Отзывы, учтённые в обновлении, получают метку, а их авторы — +15 искр.']
    ]
  },
  {
    id: 'tests', section: 'feed', icon: 'users', title: 'Тест-задания',
    lead: 'Дай игрокам задание — получи отчёт по шагам.',
    blocks: [
      ['steps', [
        ['flag', 'Задание', 'До 10 шагов, билд или демо, промпт'],
        ['users', 'Тестеры берут', '10 без Плюса, 50 в Плюсе'],
        ['check', 'Отчёт по шагам', 'Прошло или нет, скриншоты'],
        ['sparkle', 'Искры', 'Принятый отчёт — +20']
      ]]
    ]
  },
  {
    id: 'fork', section: 'feed', icon: 'branch', title: 'Своя версия проекта',
    lead: 'Проект с открытым кодом может продолжить любой.',
    blocks: [
      ['steps', [
        ['code', 'Открытый код', 'Пост со ссылкой на GitHub, GitLab или Codeberg'],
        ['branch', '«Своя версия в ИИ-мир»', 'Код скачается на твой компьютер'],
        ['sparkle', 'Меняешь с ИИ', 'Обычные задачи в новой папке'],
        ['bell', 'Первое обновление', 'Версия появляется в ленте']
      ]]
    ]
  },

  {
    id: 'ai-how', section: 'ai', icon: 'sparkle', title: 'Как устроен ИИ-мир',
    lead: 'Пишешь задачу с телефона — ИИ работает там, где лежит проект.',
    blocks: [
      ['flow', [['phone', 'Ты', 'пишешь задачу'], ['sparkle', 'dotop', 'передаёт шаги'], ['code', 'Агент', 'запускает ИИ в папке']]],
      ['p', 'Где работает агент:'],
      ['tiles', [
        ['code', 'Компьютер', 'Mac, Windows, Linux — лучший вариант'],
        ['phone', 'Android', 'Телефон сам — компьютер, через Termux'],
        ['cloud', 'Облачный ПК', 'Для iPhone и без своего компьютера, в Плюсе']
      ]],
      ['tip', 'Файлы остаются на устройстве. На сайт приходят шаги задачи, diff и файлы, которые ты открыл.']
    ]
  },
  {
    id: 'ai-computer', section: 'ai', icon: 'code', title: 'Подключить компьютер',
    lead: 'Mac, Windows или Linux: две команды в терминале.',
    blocks: [
      ['steps', [
        ['download', 'Движок', 'Claude Code или Codex'],
        ['shield', 'Доступ', 'Анализ, правки или полный'],
        ['monitor', 'Команда в папке проекта', 'Агент скачается и привяжется по коду'],
        ['check', 'Готово', 'Проект появится в ИИ-мире']
      ]],
      ['tip', 'Дальше хватит «node ~/prostim-agent.mjs». Ещё одна папка — «--dir путь».'],
      ['cta', '#/ai/connect/pc', 'Подключить компьютер', 'code']
    ]
  },
  {
    id: 'ai-android', section: 'ai', icon: 'phone', title: 'Android через Termux',
    lead: 'Android сам становится компьютером для ИИ. Нужны Termux и одна команда.',
    blocks: [
      ['steps', [
        ['download', 'Termux', 'Из F-Droid или GitHub — в Google Play старая версия'],
        ['doc', 'Одна команда', 'Ставит Node.js, git, Claude Code и Codex и подключает телефон'],
        ['check', 'Готово', 'В ИИ-мире появится «Телефон Android»']
      ]],
      ['tiles', [
        ['sun', 'Не спать', 'Пока агент работает, Android его не усыпит. Лучше на зарядке'],
        ['gamepad', 'Godot', 'Папка проекта там, где её откроет Godot Editor'],
        ['cloud', 'Модели', 'Claude и GPT через облако dotop — свой аккаунт не нужен']
      ]],
      ['tip', 'Почему не одна кнопка: сайт не может сам ставить программы на телефон. Termux — это и есть «программа-компьютер», команда делает остальное.'],
      ['cta', '#/ai/connect/phone', 'Подключить Android', 'phone']
    ]
  },
  {
    id: 'ai-cloud', section: 'ai', icon: 'cloud', title: 'Облачный ПК',
    lead: 'Свой Linux на сервере dotop — для iPhone и без своего ПК.',
    blocks: [
      ['table', ['Мощность', 'Для чего', 'Цена'], [
        ['Стандарт · 2 ядра, 4 ГБ', 'Сайты, боты, Godot, Python', '10 ч в Плюсе, дальше $0.15/ч'],
        ['Мощный · 4 ядра, 16 ГБ', 'Большие сборки, Blender', '$0.40/ч'],
        ['Студия · 8 ядер, 32 ГБ', 'Рендер Blender, Unity', '$0.80/ч']
      ]],
      ['tiles', [
        ['lock', 'Отдельная машина', 'Чужие файлы и процессы её не видят'],
        ['folder', 'Файлы сохраняются', 'До 3 ГБ между сессиями'],
        ['clock', 'Сам выключается', 'Через 20 минут без задач']
      ]],
      ['p', 'Свои аккаунты: на странице облачного ПК можно войти своим Claude или ChatGPT — тогда Claude Code и Codex внутри работают по твоей подписке, без расхода облака dotop. Ссылку открываешь на телефоне, код вставляешь на сайте.'],
      ['tip', 'dotop не хранит вход в твой аккаунт: после остановки облачного ПК войди снова.'],
      ['cta', '#/ai/connect/box', 'Облачный ПК', 'cloud']
    ]
  },
  {
    id: 'ai-godot', section: 'ai', icon: 'gamepad', title: 'Godot, Blender и Unity',
    lead: 'Игры и 3D: что работает на телефоне, а что — в облаке.',
    blocks: [
      ['p', 'Godot на Android:'],
      ['steps', [
        ['phone', 'Подключи Android с «Godot»', 'Папка Godot/моя-игра в памяти телефона'],
        ['sparkle', 'Задача в ИИ-мире', 'ИИ создаёт и правит сцены и скрипты'],
        ['gamepad', 'Godot Editor', 'Импорт → папка Godot/моя-игра → запуск']
      ]],
      ['tiles', [
        ['gamepad', 'Godot в облачном ПК', '«dotop-tools godot» — сборка для веба без окна'],
        ['box', 'Blender', '«Мощный» или «Студия»: рендер и сцены скриптами Python'],
        ['monitor', 'Unity', 'Сборки в пакетном режиме с твоей лицензией']
      ]],
      ['tip', 'Окно редактора Unity и Blender с телефона требует видеокарты — это следующий шаг. Пока есть Unity Build Automation, фермы рендера (SheepIt) и облачные ПК (Shadow, Paperspace).']
    ]
  },
  {
    id: 'ai-access', section: 'ai', icon: 'shield', title: 'Доступ: что разрешить',
    lead: 'Предел задаётся на устройстве — с сайта больше не попросить.',
    blocks: [
      ['tiles', [
        ['eye', 'Анализ', 'Читает файлы и предлагает план, ничего не меняет'],
        ['pen', 'Правки', 'Меняет файлы в папке проекта, команды не запускает'],
        ['flame', 'Полный доступ', 'Меняет файлы и запускает команды без подтверждений']
      ]]
    ]
  },
  {
    id: 'ai-engines', section: 'ai', icon: 'coins', title: 'Модели и оплата ИИ',
    lead: 'Свой аккаунт или облако dotop — выбираешь в задаче.',
    blocks: [
      ['tiles', [
        ['code', 'Claude Code', 'Своя подписка Claude или облако dotop'],
        ['sparkle', 'Codex', 'Своя подписка ChatGPT или облако dotop'],
        ['cloud', 'Облако dotop', 'Без своего аккаунта: в Плюсе включено каждый месяц, сверх — по балансу']
      ]],
      ['tip', 'Модель и силу рассуждений выбираешь второй кнопкой рядом с полем задачи — и для облака, и для Claude Code и Codex на своём аккаунте (агент 0.9.0 и новее). Цена облака — за миллион токенов, видна там же.']
    ]
  },
  {
    id: 'ai-devices', section: 'ai', icon: 'link', title: 'Устройства',
    lead: 'Компьютеры, телефоны и облако — в одном списке.',
    blocks: [
      ['tiles', [
        ['code', 'Мои компьютеры', 'На странице «Проекты»: статус и проекты'],
        ['close', 'Отвязать', '«⋯» в шапке проекта или кнопка в списке'],
        ['users', 'Сколько', 'Без Плюса 2 устройства, в Плюсе 6']
      ]]
    ]
  },

  {
    id: 'steam-path', section: 'steam', icon: 'steam', title: 'Путь в Steam',
    lead: 'От чек-листа до релиза — статус виден в посте.',
    blocks: [
      ['steps', [
        ['flag', 'Готовлюсь', 'Билд, трейлер, скриншоты, описание, капсулы, цена'],
        ['send', 'Заявка', 'Издателю dotop, в Плюсе — первой'],
        ['clock', 'Скоро', 'Дата выхода и «В желаемое Steam» в посте'],
        ['rocket', 'Вышла', 'Подписчики узнают, день продвижения бесплатно']
      ]],
      ['cta', '#/steam', 'Раздел Steam', 'steam']
    ]
  },
  {
    id: 'steam-publisher', section: 'steam', icon: 'briefcase', title: 'Издатель и выплаты',
    lead: 'Steam, договор и выплаты — на нас, игра — твоя.',
    blocks: [
      ['tiles', [
        ['percent', '2%', 'С выплаты Steam, после его 30%'],
        ['lock', 'Права у тебя', 'Игра остаётся твоей'],
        ['coins', 'Выплаты', 'Отчёт и деньги каждый период']
      ]]
    ]
  },

  {
    id: 'plus', section: 'plus', icon: 'crown', title: 'dotop Плюс',
    lead: '$2.99 в месяц, первый месяц $0.99.',
    blocks: [
      ['tiles', [
        ['eyeOff', 'Без рекламы', 'Лента без рекламных постов'],
        ['cloud', 'Облако dotop', 'ИИ без своего аккаунта каждый месяц'],
        ['monitor', 'Облачный ПК', '10 часов в месяц'],
        ['rocket', 'Продвижение', '−20% и день в подарок'],
        ['users', 'Тестеры', 'До 50 на задание'],
        ['palette', 'Профиль', '18 тем, украшения, эффекты имени']
      ]],
      ['cta', 'plus', 'Открыть Плюс', 'crown']
    ]
  },
  {
    id: 'balance', section: 'plus', icon: 'coins', title: 'Баланс облака',
    lead: 'Деньги на ИИ и облачный компьютер сверх Плюса.',
    blocks: [
      ['tiles', [
        ['sparkle', 'Задачи ИИ', 'Через облако dotop, сверх включённого'],
        ['cloud', 'Облачный ПК', 'После 10 часов «Стандарта», «Мощный» и «Студия»']
      ]],
      ['cta', 'cloud-usage', 'Баланс и пополнение', 'coins']
    ]
  },
  {
    id: 'boost', section: 'plus', icon: 'rocket', title: 'Продвижение поста',
    lead: 'Пост в ленте чаще — пакетом показов.',
    blocks: [
      ['table', ['Пакет', 'Показов', 'Цена'], [['1 день', 'до 300', '$1.99'], ['7 дней', 'до 3 000', '$7.99'], ['30 дней', 'до 15 000', '$24.99']]],
      ['tip', 'В Плюсе −20% и день в подарок каждый месяц. День продвижения можно взять за 100 искр.']
    ]
  },

  {
    id: 'privacy', section: 'safety', icon: 'lock', title: 'Приватность',
    lead: 'Кто тебе пишет и что видят другие.',
    blocks: [
      ['tiles', [
        ['comment', 'Сообщения', 'Все, мои подписки или никто'],
        ['ban', 'Блокировка', 'Человек не пишет и не комментирует'],
        ['folder', 'Проекты', 'Файлы остаются на твоём устройстве']
      ]],
      ['cta', '#/settings', 'Настройки', 'gear']
    ]
  }
];

export const helpById = id => helpArticles.find(article => article.id === id) || null;

// Text of an article for the search box.
export function helpText(article) {
  const parts = [article.title, article.lead];
  for (const block of article.blocks) {
    for (const item of block.slice(1)) {
      if (typeof item === 'string') parts.push(item);
      else if (Array.isArray(item)) parts.push(item.flat(2).filter(value => typeof value === 'string').join(' '));
    }
  }
  return parts.join(' ').toLowerCase();
}
