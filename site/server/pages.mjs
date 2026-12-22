/* The pages of dotop that are read without the app: by a person who came from a search, by search engines and by AI
   assistants. The app itself lives at one address (/#/…): what stands after the # never reaches a server, so to a
   crawler that runs no scripts the whole site was one page with a grey outline.

     /project/<id>                       every public post, with the text its author wrote
     /projects /about /ai /steam /help   what dotop is; the same under /en/
     /code-from-phone …                  guides (guides.mjs); the same under /en/
     /en  /en/project/<id>               the home page and the posts for those who do not read Russian: the words around
                                         a post are translated, the post stays in the language of its author
     /robots.txt /sitemap.xml /llms.txt  the map of the site for machines
     the page at /                       a few lines and links before the app draws itself (shell)

   Everybody gets the same page: nothing here looks at who asks, nothing is written for machines only, and there is no
   text a person cannot see. Hidden words and orders to an AI are what search engines take sites out for.

   The words of these pages stand here in both languages ({ ru, en }), not in src/i18n-en.js: the app never shows them.
   What comes from the app's own texts (Справка, Steam) is translated with its dictionary. */
import { createHash } from 'node:crypto';
import { payoutFacts, publisherPerks, publisherServices, steamFaq, steamSteps, studio, studioGames } from '../src/data.js';
import { helpArticles, helpSections } from '../src/help.js';
import { logoRelief, logoReliefFilter } from '../src/icons.js';
import { translateFor } from '../src/i18n.js';
import { linkKind, postPlatforms, postPricing, postStages, richText } from '../src/page.js';
import { demoRating } from '../src/social.js';
import { escapeHtml, safeUrl } from '../src/state.js';
import { guides } from './guides.mjs';

// The codes Google, Yandex and Bing give to prove whose site it is. They are public: anyone sees them in the page.
export const SITE_CODES = { 'google-site-verification': '', 'yandex-verification': '4b357ad1c934ebd2', 'msvalidate.01': '' };

// The pages dotop itself keeps elsewhere (a channel, a profile, a listing). Search engines tell it by them from the other
// companies and goods of the same name.
export const SITE_PROFILES = [];

const PROJECT_PATH = /^(\/en)?\/project\/([\w-]{1,80})$/;
const HOME_PROJECTS = 12;
const kinds = {
  games: { ru: 'игра', en: 'game', many: { ru: 'Игры', en: 'Games' }, type: 'VideoGame' },
  apps: { ru: 'приложение', en: 'app', many: { ru: 'Приложения', en: 'Apps' }, type: 'SoftwareApplication' },
  tools: { ru: 'инструмент', en: 'tool', many: { ru: 'Инструменты', en: 'Tools' }, type: 'SoftwareApplication' }
};
const kindOf = project => kinds[project.category] || kinds.apps;

const words = {
  title: { ru: 'dotop — игры, приложения и инструменты от их авторов', en: 'dotop — games, apps and tools from the people who make them' },
  about: {
    ru: 'dotop — лента игр, приложений и инструментов от независимых авторов. Здесь играют в демо прямо в посте, помогают отзывами, выпускают игры в Steam и делают свои проекты с ИИ, даже с телефона.',
    en: 'dotop is a feed of games, apps and tools by independent makers. Play demos right in a post, help with feedback, release a game on Steam and build your own project with AI, even from a phone.'
  },
  open: { ru: 'Открыть dotop', en: 'Open dotop' },
  guides: { ru: 'Полезное', en: 'Guides' },
  nav: { projects: { ru: 'Проекты', en: 'Projects' }, ai: { ru: 'ИИ-мир', en: 'AI World' }, steam: { ru: 'Steam', en: 'Steam' }, help: { ru: 'Справка', en: 'Help' }, about: { ru: 'О dotop', en: 'About' } },
  fresh: { ru: 'Новые проекты', en: 'New projects' }
};

const aboutPage = {
  title: { ru: 'Что такое dotop', en: 'What is dotop' },
  head: { ru: 'Что такое dotop: лента игр и приложений, ИИ и путь в Steam', en: 'What is dotop: a feed of games and apps, AI and a way to Steam' },
  lead: words.about,
  parts: [
    ['h2', { ru: 'Что здесь можно делать', en: 'What you can do here' }],
    ['cards', [
      [{ ru: 'Смотреть ленту', en: 'Browse the feed' }, { ru: 'Игры, приложения и инструменты в вертикальной ленте. Во многие можно сыграть сразу, без установки.', en: 'Games, apps and tools in a vertical feed. Many can be played at once, with nothing to install.' }, 'projects'],
      [{ ru: 'Делать проект с ИИ', en: 'Build with AI' }, { ru: 'Опиши задачу словами с телефона: ИИ-агент меняет файлы проекта, запускает его и показывает результат.', en: 'Describe a task from your phone: an AI agent edits the files of the project, runs it and shows the result.' }, 'ai'],
      [{ ru: 'Выпустить игру в Steam', en: 'Release a game on Steam' }, { ru: 'Издатель берёт на себя договор, страницу, проверки и расчёты. Доля издателя — 2% от выплаты Steam.', en: 'The publisher handles the contract, the store page, the reviews and the payouts. Its share is 2% of what Steam pays.' }, 'steam'],
      [{ ru: 'Показать своё и получить отзывы', en: 'Show your work and get feedback' }, { ru: 'Пост собирается по ссылке на Steam, itch.io, GitHub или сайт. Игроки оценивают демо, пишут о багах и берут тест-задания.', en: 'A post fills itself in from a link to Steam, itch.io, GitHub or a website. Players rate the demo, report bugs and take test tasks.' }, 'help']
    ]],
    ['h2', { ru: 'Кому подходит', en: 'Who it is for' }],
    ['list', [
      { ru: 'Инди-разработчикам, которым нужны первые игроки, тестеры и издатель', en: 'Indie developers who need first players, testers and a publisher' },
      { ru: 'Тем, кто делает приложения и игры с ИИ и хочет работать с телефона', en: 'People who build apps and games with AI and want to do it from a phone' },
      { ru: 'Игрокам, которым интересны новые проекты до релиза', en: 'Players who like to try new projects before release' }
    ]],
    ['h2', { ru: 'Вопросы и ответы', en: 'Questions and answers' }],
    ['faq', [
      [{ ru: 'Как читается название и какой адрес у сайта?', en: 'How is the name written and what is the address?' }, { ru: 'dotop читается «дотоп», адрес сайта — dotop.app. С производителями техники и магазинами с похожим названием он не связан.', en: 'One word in small letters: dotop. The address is dotop.app. It has nothing to do with makers of appliances and shops of a similar name.' }],
      [{ ru: 'Сколько стоит dotop?', en: 'How much does dotop cost?' }, { ru: 'Лента, публикация проектов и заявка в Steam бесплатны. Подписка «Плюс» убирает рекламу и даёт облачный компьютер и облако ИИ.', en: 'The feed, posting projects and applying to the Steam publisher are free. The Plus subscription removes ads and adds a cloud computer and cloud AI.' }],
      [{ ru: 'Нужно ли что-то устанавливать?', en: 'Do I need to install anything?' }, { ru: 'Нет. dotop работает в браузере на телефоне и компьютере, его можно добавить на экран «Домой».', en: 'No. dotop works in the browser on a phone and a computer, and can be added to the home screen.' }],
      [{ ru: 'Какие модели ИИ работают в dotop?', en: 'Which AI models work in dotop?' }, { ru: 'Claude, GPT, DeepSeek, Gemini и свои модели: через свою подписку, свой ключ или облако dotop.', en: 'Claude, GPT, DeepSeek, Gemini and models of your own: with your subscription, your key or the dotop cloud.' }],
      [{ ru: 'Можно ли писать код с iPhone?', en: 'Can I code from an iPhone?' }, { ru: 'Да. Проект лежит на компьютере, в облачном ПК или прямо в телефоне, а задачи ИИ ты отправляешь из браузера.', en: 'Yes. The project lives on a computer, on a cloud PC or on the phone itself, and you send tasks to the AI from the browser.' }],
      [{ ru: 'Кто издаёт игры?', en: 'Who publishes the games?' }, { ru: `Студия ${studio.name}, Молдова. Она уже выпустила в Steam ${studioGames.map(game => game.title).join(' и ')}.`, en: `The studio ${studio.name}, Moldova. It has already released ${studioGames.map(game => game.title).join(' and ')} on Steam.` }]
    ]]
  ]
};

const aiPage = {
  title: { ru: 'ИИ-мир: делай игры и приложения с ИИ, даже с телефона', en: 'AI World: build games and apps with AI, even from a phone' },
  lead: { ru: 'Пишешь задачу словами, а ИИ-агент работает в папке твоего проекта: меняет файлы, запускает команды и показывает результат.', en: 'You write a task in plain words and an AI agent works in the folder of your project: it edits files, runs commands and shows the result.' }
};
const steamPage = {
  title: { ru: 'Издание инди-игр в Steam за 2%', en: 'Publishing indie games on Steam for 2%' },
  lead: { ru: 'Права остаются у автора, заявка бесплатная, своя компания за границей не нужна. Договор, страница в Steam, проверки Valve и выплаты — на издателе.', en: 'The author keeps the rights, applying is free, and no company abroad is needed. The contract, the Steam page, Valve\'s reviews and the payouts are on the publisher.' }
};
const helpPage = {
  title: { ru: 'Справка dotop', en: 'dotop help' },
  lead: { ru: 'Лента и посты, отзывы и награды, Плюс, баланс и приватность.', en: 'The feed and posts, feedback and rewards, Plus, the balance and privacy.' }
};
const projectsPage = {
  title: { ru: 'Проекты на dotop: игры, приложения и инструменты', en: 'Projects on dotop: games, apps and tools' },
  lead: { ru: 'Всё, что авторы показывают в ленте. Открой проект, чтобы сыграть, посмотреть обновления и написать отзыв.', en: 'Everything the authors show in the feed. Open a project to play it, see its updates and leave feedback.' }
};

const css = `:root{--bg:#0c0e0d;--card:#161918;--line:rgba(236,244,230,.1);--ink:#f2f4ee;--dim:#a3aaa0;--hot:#5fcdbc;color-scheme:dark}
@media(prefers-color-scheme:light){:root{--bg:#f5f7f6;--card:#fff;--line:rgba(24,70,60,.12);--ink:#25332f;--dim:#596762;--hot:#297468;color-scheme:light}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%;overflow-wrap:anywhere}
a{color:inherit}.wrap{max-width:920px;margin:0 auto;padding:0 20px}
header .wrap{display:flex;align-items:center;gap:6px 18px;min-height:68px;flex-wrap:wrap;padding-top:12px;padding-bottom:12px}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:19px;text-decoration:none;margin-right:auto}
.brand i{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;color:#fff;background:linear-gradient(135deg,#58c0ab,#5fcdbc 50%,#72dacd)}.brand svg{width:34px;height:34px}
nav{display:flex;flex-wrap:wrap;gap:2px 16px;color:var(--dim)}nav a{text-decoration:none;padding:7px 0}nav a:hover,nav a[aria-current]{color:var(--ink)}
.go{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 20px;border-radius:14px;background:var(--ink);color:var(--bg);font-weight:700;text-decoration:none}.go.alt{background:none;color:var(--ink);box-shadow:inset 0 0 0 1px var(--line)}
main{padding:20px 0 56px}h1{font-size:clamp(28px,5.4vw,44px);line-height:1.12;letter-spacing:-.02em;margin:14px 0 14px}h2{font-size:24px;line-height:1.25;margin:44px 0 14px;letter-spacing:-.01em}h3{font-size:18px;line-height:1.35;margin:26px 0 8px}
p{margin:0 0 14px}.lead{font-size:19px;line-height:1.5;color:var(--dim);max-width:44em}.meta{color:var(--dim);margin:0 0 14px}.row{display:flex;flex-wrap:wrap;gap:10px;margin:22px 0}
ul,ol{padding-left:22px;margin:0 0 16px}li{margin:5px 0}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px;padding:0;margin:18px 0;list-style:none}
.card{display:block;height:100%;padding:18px;border-radius:18px;background:var(--card);border:1px solid var(--line);text-decoration:none}.grid>li{margin:0}.card b{display:block;font-size:17px;line-height:1.3;margin-bottom:5px}.card span{color:var(--dim);display:block;font-size:15px;line-height:1.5}
.card img{display:block;width:calc(100% + 36px);margin:-18px -18px 14px;aspect-ratio:16/10;object-fit:cover;border-radius:17px 17px 0 0;background:var(--line)}
.grid.two{grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))}.shots{display:grid;grid-template-columns:repeat(var(--n),1fr);gap:10px;margin:22px 0}.shots img,.shots video{display:block;width:100%;height:260px;object-fit:cover;border-radius:14px;background:var(--card)}.shots>:first-child:last-child{height:auto;max-height:70vh;object-fit:contain}
.wide{overflow-x:auto;overflow-wrap:break-word}table{border-collapse:collapse;width:100%;margin:0 0 18px}td,th{text-align:left;vertical-align:top;padding:10px 12px 10px 0;border-bottom:1px solid var(--line)}th{color:var(--dim);font-weight:500}.facts th{width:34%}
blockquote{margin:0 0 16px;padding:14px 18px;border-radius:14px;background:var(--card)}hr{border:0;border-top:1px solid var(--line);margin:26px 0}pre{padding:14px;border-radius:12px;background:var(--card);overflow:auto}
footer{border-top:1px solid var(--line);color:var(--dim);font-size:15px}footer .wrap{padding-top:22px;padding-bottom:34px;display:flex;flex-wrap:wrap;gap:8px 18px}
@media(max-width:600px){header .go{min-height:40px;padding:0 16px;border-radius:12px;font-size:15px}header nav{order:3;width:100%;flex-wrap:nowrap;justify-content:space-between;gap:10px;font-size:clamp(13px,3.9vw,15px);white-space:nowrap}.shots{grid-template-columns:1fr 1fr}.shots>:first-child:nth-last-child(odd){grid-column:1/-1}.shots img,.shots video{height:210px}}`;

// A link given to a friend (…?open) goes on to the post inside the app: a messenger has read the picture and the
// words from this page, a person sees the app at once. The address without ?open stays a page to read.
const openScript = "if(/[?&]open\\b/.test(location.search))location.replace('/#'+location.pathname)";
export const OPEN_HASH = `'sha256-${createHash('sha256').update(openScript).digest('base64')}'`;

const clip = (text, max) => {
  const line = String(text || '').replace(/\*\*|__/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
  return line.length <= max ? line : `${line.slice(0, max - 1).replace(/[\s,.;:–—-]+\S*$/, '')}…`;
};
const jsonLd = data => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
const day = at => new Date(at || 0).toISOString().slice(0, 10);
const paragraphs = text => String(text || '').split(/\n{2,}/).map(part => part.trim()).filter(Boolean).map(part => `<p>${richText(part)}</p>`).join('');
const uploaded = url => (/^\/uploads\/[\w.-]+$/.test(url || '') ? url : '');
const label = (list, id, lang) => translateFor(lang, list.find(([key]) => key === id)?.[1] || '');

function blockHtml(block) {
  if (block.type === 'heading') return `<h3>${richText(block.text)}</h3>`;
  if (block.type === 'text') return paragraphs(block.text);
  if (block.type === 'list') return `<ul>${block.items.map(item => `<li>${richText(item)}</li>`).join('')}</ul>`;
  if (block.type === 'quote') return `<blockquote>${richText(block.text)}${block.author ? `<br><cite>${escapeHtml(block.author)}</cite>` : ''}</blockquote>`;
  if (block.type === 'image' && uploaded(block.url)) return `<p><img src="${uploaded(block.url)}" alt="${escapeHtml(block.caption || '')}" loading="lazy" style="max-width:100%;border-radius:14px"></p>`;
  if (block.type === 'button') return outLink(block.url, block.label);
  return block.type === 'divider' ? '<hr>' : '';
}

function outLink(value, text = '', className = '') {
  const url = safeUrl(value);
  if (!url) return '';
  const link = `<a href="${escapeHtml(url)}" rel="noopener noreferrer nofollow ugc"${className ? ` class="${className}"` : ''}>${escapeHtml(text || linkKind(url)?.label || new URL(url).hostname)}</a>`;
  return className ? link : `<p>${link}</p>`;
}

// An article of Справка in plain HTML (the shapes of its blocks are at the top of src/help.js).
function helpHtml(article, lang) {
  const t = text => escapeHtml(translateFor(lang, text));
  const pair = ([, title, text]) => `<b>${t(title)}</b>${text ? `: ${t(text)}` : ''}`;
  const body = article.blocks.map(([kind, first, ...rest]) => {
    if (kind === 'steps') return `<ol>${first.map(item => `<li>${pair(item)}</li>`).join('')}</ol>`;
    if (kind === 'tiles') return `<ul>${first.map(item => `<li>${pair(item)}</li>`).join('')}</ul>`;
    if (kind === 'flow') return `<p>${first.map(([, title, text]) => t(title) + (text ? ` ${t(text)}` : '')).join(' → ')}</p>`;
    if (kind === 'table') return `<table><tr>${first.map(cell => `<th>${t(cell)}</th>`).join('')}</tr>${rest[0].map(row => `<tr>${row.map(cell => `<td>${t(cell)}</td>`).join('')}</tr>`).join('')}</table>`;
    if (kind === 'p' || kind === 'tip') return `<p>${t(first)}</p>`;
    if (kind === 'brand') return `<p><b>${t(rest[0])}.</b> ${t(rest[1])}</p>`;
    return kind === 'code' ? `<pre>${escapeHtml(first)}</pre>` : '';
  }).join('');
  return `<section id="${escapeHtml(article.id)}"><h3>${t(article.title)}</h3><p>${t(article.lead)}</p>${body}</section>`;
}

export function createPages({ D, isPublic, offers = () => [] }) {
  const listed = () => D.projects.filter(project => isPublic(project) && !D.users[project.ownerId]?.demo).sort((left, right) => right.createdAt - left.createdAt);
  const changedAt = project => Math.max(project.createdAt || 0, project.updatedAt || 0, project.lastUpdateAt || 0);
  const projectUrl = project => `/project/${encodeURIComponent(project.id)}`;
  const coverOf = project => { const media = (project.media || (project.images || []).map(url => ({ type: 'image', url })))[0]; return uploaded(media?.type === 'video' ? media.poster || media.thumb : media?.url); };

  /* One page: the head for search engines and messengers, the bar, the text, the links */

  function layout({ origin, path, lang = 'ru', title, description, image, main, data = [], type = 'website', pair = '', script = '', noindex = false }) {
    const base = lang === 'en' ? '/en' : '';
    const full = title.includes('dotop') ? title : `${title} · dotop`;
    const home = base || '/';
    const nav = Object.entries(words.nav).map(([id, name]) => `<a href="${base}/${id}"${path === `${base}/${id}` ? ' aria-current="page"' : ''}>${name[lang]}</a>`).join('');
    const other = lang === 'en' ? 'ru' : 'en';
    return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${script ? `<script>${script}</script>\n` : ''}<title>${escapeHtml(full)}</title>
${headHtml({ origin, path, title: full, description, image, type, lang, noindex })}${pair ? `\n${pairHtml(origin, path, pair, lang)}` : ''}
<link rel="icon" href="/icon-192.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style>${css}</style>
${data.map(jsonLd).join('\n')}
</head>
<body>
<header><div class="wrap"><a class="brand" href="${home}"><i>${logoRelief.replace('<path ', `<defs>${logoReliefFilter}</defs><path `)}</i>dotop</a><nav>${nav}</nav><a class="go" href="/">${words.open[lang]}</a></div></header>
<main><div class="wrap">
${main}
</div></main>
<footer><div class="wrap"><a href="${home}">dotop.app</a><a href="${base}/projects">${words.nav.projects[lang]}</a><a href="${base}/about">${words.nav.about[lang]}</a>${Object.entries(guides).map(([id, guide]) => `<a href="${base}/${id}">${guide.card[lang]}</a>`).join('')}${pair ? `<a href="${pair}" hreflang="${other}">${other === 'en' ? 'English' : 'Русский'}</a>` : ''}</div></footer>
</body>
</html>
`;
  }

  // A page and its twin in the other language. Whoever reads neither Russian nor English is shown the English one.
  const pairHtml = (origin, path, pair, lang) => [[lang, path], [lang === 'en' ? 'ru' : 'en', pair], ['x-default', lang === 'en' ? path : pair]]
    .map(([code, address]) => `<link rel="alternate" hreflang="${code}" href="${escapeHtml(origin + address)}">`).join('\n');

  function headHtml({ origin, path, title, description, image, type = 'website', lang = 'ru', noindex = false }) {
    const picture = `${origin}${image || (lang === 'en' ? '/og-en.png' : '/og.png')}`;
    const codes = Object.entries(SITE_CODES).filter(([, code]) => code).map(([name, code]) => `<meta name="${name}" content="${escapeHtml(code)}">`);
    return [
      noindex ? '<meta name="robots" content="noindex">' : '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">',
      `<meta name="description" content="${escapeHtml(description)}">`,
      ...(noindex ? [] : [`<link rel="canonical" href="${escapeHtml(origin + path)}">`]),
      `<meta property="og:site_name" content="dotop">`,
      `<meta property="og:type" content="${type}">`,
      `<meta property="og:title" content="${escapeHtml(title)}">`,
      `<meta property="og:description" content="${escapeHtml(description)}">`,
      `<meta property="og:url" content="${escapeHtml(origin + path)}">`,
      `<meta property="og:image" content="${escapeHtml(picture)}">`,
      `<meta property="og:locale" content="${lang === 'en' ? 'en_US' : 'ru_RU'}">`,
      '<meta name="twitter:card" content="summary_large_image">',
      ...codes
    ].join('\n');
  }

  const siteData = (origin, lang = 'ru') => ({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': `${origin}/#organization`, name: 'dotop', alternateName: lang === 'en' ? 'dotop.app' : ['dotop.app', 'дотоп'], url: `${origin}/`, logo: `${origin}/icon-512.png`, description: words.about[lang], ...(SITE_PROFILES.length ? { sameAs: SITE_PROFILES } : {}) },
      { '@type': 'WebSite', '@id': `${origin}/#website`, name: 'dotop', alternateName: 'dotop.app', url: `${origin}/`, description: words.about[lang], inLanguage: ['ru', 'en'], publisher: { '@id': `${origin}/#organization` } },
      { '@type': 'WebApplication', name: 'dotop', url: `${origin}/`, applicationCategory: 'SocialNetworkingApplication', operatingSystem: 'Web, iOS, Android, Windows, macOS, Linux', description: words.about[lang], offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, publisher: { '@id': `${origin}/#organization` } }
    ]
  });

  const projectCard = (project, lang, cover = true) => {
    const image = cover ? coverOf(project) : '';
    return `<li><a class="card" href="${lang === 'en' ? '/en' : ''}${projectUrl(project)}">${image ? `<img src="${image}" alt="" loading="lazy">` : ''}<b>${escapeHtml(project.title)}</b><span>${escapeHtml(clip(project.summary || project.description, 140) || kindOf(project)[lang])}</span></a></li>`;
  };

  const guideCards = (lang, but = '') => `<ul class="grid">${Object.entries(guides).filter(([id]) => id !== but).map(([id, guide]) => `<li><a class="card" href="${lang === 'en' ? '/en' : ''}/${id}"><b>${escapeHtml(guide.card[lang])}</b><span>${escapeHtml(guide.lead[lang])}</span></a></li>`).join('')}</ul>`;

  /* A post */

  function projectPage(project, origin, lang) {
    const say = (ru, en) => (lang === 'en' ? en : ru);
    const base = say('', '/en');
    const kind = kindOf(project);
    const author = D.users[project.ownerId] || { name: say('Автор', 'The author'), handle: '' };
    const path = base + projectUrl(project);
    const platforms = (project.platforms || []).map(id => label(postPlatforms, id, lang)).filter(Boolean);
    const onSteam = project.steam?.status === 'released';
    const steamLink = (project.links || []).find(link => /^https:\/\/store\.steampowered\.com\//.test(link)) || '';
    const price = project.steam?.price?.text || label(postPricing, project.pricing, lang);
    const rating = demoRating((project.comments || []).filter(comment => !comment.hidden));
    const media = (project.media || (project.images || []).map(url => ({ type: 'image', url }))).slice(0, 6);
    const text = [project.summary, project.description, ...(project.page || []).map(block => block.text || (block.items || []).join(', '))].filter(Boolean).join(' ');
    const description = clip(text, 200) || `${project.title} — ${kind[lang]} ${say('на', 'on')} dotop`;
    const facts = [
      [say('Что это', 'What it is'), kind[lang][0].toUpperCase() + kind[lang].slice(1)], [say('Автор', 'Author'), `${author.name}${author.handle ? ` (@${author.handle})` : ''}`],
      [say('Стадия', 'Stage'), onSteam ? say('Вышла в Steam', 'Released on Steam') : label(postStages, project.stage, lang)], [say('Платформы', 'Platforms'), platforms.join(', ')], [say('Цена', 'Price'), price],
      [say('Жанры и темы', 'Genres and topics'), (project.tags || []).filter(tag => tag !== 'Новый проект').join(', ')], [say('Сделано с', 'Made with'), (project.madeWith || []).join(', ')],
      [say('Оценка демо', 'Demo rating'), rating.count ? say(`${String(rating.average).replace('.', ',')} из 5, оценок: ${rating.count}`, `${rating.average} out of 5, ratings: ${rating.count}`) : ''], [say('На dotop с', 'On dotop since'), day(project.createdAt)]
    ].filter(([, value]) => value);
    const updates = [...(project.updates || [])].sort((left, right) => (right.createdAt || 0) - (left.createdAt || 0)).slice(0, 10);
    const others = listed().filter(item => item.id !== project.id).sort((left, right) => Number(right.category === project.category) - Number(left.category === project.category)).slice(0, 6);
    const main = `<p class="meta"><a href="${base}/projects">${words.nav.projects[lang]}</a> · <a href="${base}/projects#${escapeHtml(project.category)}">${kind.many[lang]}</a></p>
<article>
<h1>${escapeHtml(project.title)}</h1>
${project.summary ? `<p class="lead">${richText(project.summary)}</p>` : ''}
<p class="row"><a class="go" href="/#${projectUrl(project)}">${say('Открыть в dotop', 'Open in dotop')}</a>${project.demo ? outLink(project.demo, say('Играть в браузере', 'Play in the browser'), 'go alt') : ''}${steamLink ? outLink(steamLink, say('Страница в Steam', 'Steam page'), 'go alt') : ''}</p>
${media.length ? `<div class="shots" style="--n:${media.length === 4 ? 4 : Math.min(3, media.length)}">${media.map((item, at) => (item.type === 'video'
    ? (uploaded(item.url) ? `<video src="${uploaded(item.url)}"${uploaded(item.poster) ? ` poster="${uploaded(item.poster)}"` : ''} controls playsinline preload="none"></video>` : '')
    : (uploaded(item.url) ? `<img src="${uploaded(item.url)}" alt="${escapeHtml(`${project.title} — ${at ? `${say('скриншот', 'screenshot')} ${at + 1}` : say('обложка', 'cover')}`)}"${at ? ' loading="lazy"' : ''}>` : ''))).join('')}</div>` : ''}
${paragraphs(project.description)}
${(project.page || []).map(blockHtml).join('\n')}
<h2>${say('Коротко о проекте', 'The project in short')}</h2>
<table class="facts">${facts.map(([name, value]) => `<tr><th>${name}</th><td>${escapeHtml(value)}</td></tr>`).join('')}</table>
${(project.links || []).map(link => outLink(link)).join('')}
${updates.length ? `<h2>${say('Обновления', 'Updates')}</h2>${updates.map(update => `<section><h3>${escapeHtml(update.title)}${update.version ? ` · ${escapeHtml(update.version)}` : ''}</h3>${update.createdAt ? `<p class="meta">${day(update.createdAt)}</p>` : ''}${update.blocks?.length ? update.blocks.map(blockHtml).join('') : paragraphs(update.text)}</section>`).join('')}` : ''}
</article>
${others.length ? `<h2>${say('Другие проекты', 'Other projects')}</h2><ul class="grid">${others.map(item => projectCard(item, lang)).join('')}</ul>` : ''}`;
    const amount = project.steam?.price?.currency === 'USD' ? (project.steam.price.amount / 100).toFixed(2) : project.pricing === 'free' ? '0' : '';
    const data = [{
      '@context': 'https://schema.org', '@type': kind.type, name: project.title, description, url: origin + path,
      ...(media.length ? { image: media.map(item => uploaded(item.type === 'video' ? item.poster : item.url)).filter(Boolean).map(url => origin + url) } : {}),
      applicationCategory: project.category === 'games' ? 'GameApplication' : 'UtilitiesApplication',
      ...(platforms.length ? { operatingSystem: platforms.join(', '), ...(kind.type === 'VideoGame' ? { gamePlatform: platforms } : {}) } : {}),
      author: { '@type': 'Person', name: author.name }, datePublished: day(project.createdAt), dateModified: day(changedAt(project)),
      ...(amount ? { offers: { '@type': 'Offer', price: amount, priceCurrency: 'USD' } } : {}),
      ...(rating.count ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: rating.average, bestRating: 5, ratingCount: rating.count } } : {})
    }, {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: [{ '@type': 'ListItem', position: 1, name: words.nav.projects[lang], item: `${origin}${base}/projects` }, { '@type': 'ListItem', position: 2, name: project.title, item: origin + path }]
    }];
    return layout({
      origin, path, lang, pair: say(`/en${path}`, projectUrl(project)), title: `${clip(project.title, 60)} — ${kind[lang]}${onSteam ? say(' в Steam', ' on Steam') : platforms.length ? ` (${platforms.slice(0, 3).join(', ')})` : ''} · dotop`,
      description, image: coverOf(project), type: 'article', main, data, script: lang === 'en' ? '' : openScript
    });
  }

  /* The pages about dotop */

  function partsHtml(parts, lang) {
    const base = lang === 'en' ? '/en' : '';
    const say = text => escapeHtml(text[lang]);
    const line = item => `<li>${Array.isArray(item) ? `<b>${say(item[0])}.</b> ${say(item[1])}` : say(item)}</li>`;
    return parts.map(([kind, value, more]) => {
      if (kind === 'h2' || kind === 'p') return `<${kind}>${say(value)}</${kind}>`;
      if (kind === 'list') return `<ul>${value.map(line).join('')}</ul>`;
      if (kind === 'steps') return `<ol>${value.map(line).join('')}</ol>`;
      if (kind === 'table') return `<div class="wide"><table>${value.map((row, at) => `<tr>${row.map(cell => (at ? `<td>${say(cell)}</td>` : `<th>${say(cell)}</th>`)).join('')}</tr>`).join('')}</table></div>`;
      if (kind === 'links') return `<ul>${value.map(([url, title]) => `<li><a href="${escapeHtml(url)}" rel="noopener">${say(title)}</a></li>`).join('')}</ul>`;
      if (kind === 'go') return `<p class="row"><a class="go" href="${value.startsWith('/#') ? value : base + value}">${say(more)}</a></p>`;
      if (kind === 'cards') return `<ul class="grid two">${value.map(([title, text, page]) => `<li><a class="card" href="${base}/${page}"><b>${escapeHtml(title[lang])}</b><span>${escapeHtml(text[lang])}</span></a></li>`).join('')}</ul>`;
      return value.map(([question, answer]) => `<h3>${say(question)}</h3><p>${say(answer)}</p>`).join('');
    }).join('\n');
  }

  const faqOf = (parts, lang) => faqData(lang, parts.find(([kind]) => kind === 'faq')[1].map(pair => pair.map(text => text[lang])));
  const faqData = (lang, list) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: lang, mainEntity: list.map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })) });

  function steamHtml(lang) {
    const t = text => escapeHtml(translateFor(lang, text));
    const list = items => `<ul class="grid">${items.map(item => `<li><div class="card"><b>${t(item.title)}</b><span>${t(item.text)}</span></div></li>`).join('')}</ul>`;
    const say = (ru, en) => (lang === 'en' ? en : ru);
    const services = offers();
    return `${list(publisherPerks)}
<h2>${say('Как проходит издание', 'How publishing works')}</h2><ol>${steamSteps.map(step => `<li><b>${t(step.title)}</b>: ${t(step.text)}</li>`).join('')}</ol>
<h2>${say('Что делает издатель', 'What the publisher does')}</h2>${list(publisherServices)}
<h2>${say('Деньги', 'The money')}</h2><table>${payoutFacts.map(([value, text]) => `<tr><th>${t(value)}</th><td>${t(text)}</td></tr>`).join('')}</table>
${services.length ? `<h2>${say('Услуги отдельно', 'Services on their own')}</h2><table>${services.map(item => `<tr><td><b>${t(item.title)}</b><br>${t(item.text)}</td><td>${item.price ? say(`от $${item.price}`, `from $${item.price}`) : say('по запросу', 'on request')}</td></tr>`).join('')}</table>` : ''}
<h2>${say('Вопросы и ответы', 'Questions and answers')}</h2>${steamFaq.map(([question, answer]) => `<h3>${t(question)}</h3><p>${t(answer)}</p>`).join('')}
<h2>${say('Игры студии', 'Games of the studio')} ${escapeHtml(studio.name)}</h2><ul>${studioGames.map(game => `<li><a href="https://store.steampowered.com/app/${game.appId}/" rel="noopener">${escapeHtml(game.title)}</a>: ${t(game.summary)}</li>`).join('')}</ul>
<p class="row"><a class="go" href="/#/steam">${say('Подать заявку', 'Apply')}</a></p>`;
  }

  function helpText(lang, sections) {
    const shown = helpSections.filter(section => sections(section.id)).map(section => [section, helpArticles.filter(article => article.section === section.id && article.id !== 'about')]).filter(([, articles]) => articles.length);
    return shown.map(([section, articles]) => `${shown.length > 1 ? `<h2>${escapeHtml(translateFor(lang, section.title))}</h2>` : ''}${articles.map(article => helpHtml(article, lang)).join('')}`).join('');
  }

  function projectsHtml(lang) {
    const all = listed();
    return Object.entries(kinds).map(([id, kind]) => [id, kind, all.filter(project => kindOf(project) === kind)]).filter(([, , list]) => list.length)
      .map(([id, kind, list]) => `<h2 id="${id}">${kind.many[lang]}</h2><ul class="grid">${list.slice(0, 200).map(project => projectCard(project, lang)).join('')}</ul>`).join('');
  }

  const sections = {
    about: { ...aboutPage, body: lang => `${partsHtml(aboutPage.parts, lang)}<h2>${words.guides[lang]}</h2>${guideCards(lang)}`, data: (lang, origin) => [siteData(origin, lang), faqOf(aboutPage.parts, lang)] },
    ai: { ...aiPage, body: lang => `<p class="row"><a class="go" href="/#/ai">${lang === 'en' ? 'Open AI World' : 'Открыть ИИ-мир'}</a></p>${helpText(lang, id => id === 'ai')}` },
    steam: { ...steamPage, body: steamHtml, data: lang => [faqData(lang, steamFaq.map(pair => pair.map(text => translateFor(lang, text))))] },
    help: { ...helpPage, body: lang => helpText(lang, id => id !== 'ai' && id !== 'steam') },
    projects: { ...projectsPage, body: projectsHtml },
    ...Object.fromEntries(Object.entries(guides).map(([id, guide]) => [id, {
      ...guide, body: lang => `${partsHtml(guide.parts, lang)}<h2>${words.guides[lang]}</h2>${guideCards(lang, id)}`, data: lang => [faqOf(guide.parts, lang)]
    }]))
  };

  // The home page in English. The one at / is the app itself, with its first words in Russian.
  function homePage(origin) {
    const fresh = listed().slice(0, HOME_PROJECTS);
    return layout({
      origin, path: '/en', lang: 'en', pair: '/', title: words.title.en, description: words.about.en, data: [siteData(origin, 'en')],
      main: `<h1>${words.title.en}</h1><p class="lead">${words.about.en}</p><p class="row"><a class="go" href="/">${words.open.en}</a><a class="go alt" href="/en/projects">${words.nav.projects.en}</a></p>
${partsHtml(aboutPage.parts.slice(0, 2), 'en')}
${fresh.length ? `<h2>${words.fresh.en}</h2><ul class="grid">${fresh.map(project => projectCard(project, 'en')).join('')}</ul>` : ''}
<h2>${words.guides.en}</h2>${guideCards('en')}`
    });
  }

  function sectionPage(id, lang, origin) {
    const section = sections[id];
    const path = `${lang === 'en' ? '/en' : ''}/${id}`;
    return layout({
      origin, path, lang, title: (section.head || section.title)[lang], description: section.lead[lang], pair: lang === 'en' ? `/${id}` : `/en/${id}`,
      data: section.data?.(lang, origin) || [], main: `<h1>${escapeHtml(section.title[lang])}</h1><p class="lead">${escapeHtml(section.lead[lang])}</p>${section.body(lang)}`
    });
  }

  /* The map of the site */

  const sectionPaths = () => Object.keys(sections).flatMap(id => [`/${id}`, `/en/${id}`]);

  function sitemap(origin) {
    const xml = value => escapeHtml(value).replace(/&#39;/g, '&apos;');
    const pages = ['/', '/en', ...sectionPaths()].map(path => `<url><loc>${origin}${path}</loc></url>`);
    const posts = listed().slice(0, 20000).flatMap(project => ['', '/en'].map(base => [project, base])).map(([project, base]) => {
      const cover = coverOf(project);
      return `<url><loc>${xml(origin + base + projectUrl(project))}</loc><lastmod>${new Date(changedAt(project)).toISOString()}</lastmod>${cover ? `<image:image><image:loc>${xml(origin + cover)}</image:loc></image:image>` : ''}</url>`;
    });
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${[...pages, ...posts].join('\n')}\n</urlset>\n`;
  }

  // The data the app draws itself from (/api/…) stays open to a crawler that runs the page; its answers carry
  // X-Robots-Tag instead, so they are not results of a search themselves.
  const robots = origin => `# Search engines and AI assistants are welcome: ${origin}/llms.txt\nUser-agent: *\nAllow: /\nDisallow: /llm/\nDisallow: /preview/\nDisallow: /lab/\nDisallow: /runner.html\nDisallow: /runner-isolated.html\n\nSitemap: ${origin}/sitemap.xml\n`;

  function llms(origin) {
    const line = project => `- [${project.title.replace(/[[\]\n]/g, ' ')}](${origin}${projectUrl(project)}): ${clip(project.summary || project.description, 160) || kindOf(project).en}`;
    return `# dotop\n\n> ${words.about.en}\n\n${words.about.ru}\n\n## Pages\n\n${Object.entries(sections).map(([id, section]) => `- [${section.title.en}](${origin}/en/${id}): ${section.lead.en}`).join('\n')}\n\n## На русском\n\n${Object.entries(sections).map(([id, section]) => `- [${section.title.ru}](${origin}/${id}): ${section.lead.ru}`).join('\n')}\n\n## Projects\n\n${listed().slice(0, 100).map(line).join('\n')}\n`;
  }

  /* The page at /: what stands in it before the app draws itself. People with scripts see the outline meanwhile
     (start.css), the ones without see this. */

  const shellHead = origin => `${headHtml({ origin, path: '/', title: words.title.ru, description: words.about.ru })}\n${pairHtml(origin, '/', '/en', 'ru')}\n${jsonLd(siteData(origin))}\n<noscript><style>.start{display:none}</style></noscript>`;
  const shellBody = () => `<div class="plain"><h1>${words.title.ru}</h1><p>${words.about.ru}</p><p>${Object.entries(words.nav).map(([id, name]) => `<a href="/${id}">${name.ru}</a>`).join(' · ')} · <a href="/en" hreflang="en">English</a></p><h2>${words.guides.ru}</h2><ul>${Object.entries(guides).map(([id, guide]) => `<li><a href="/${id}">${guide.card.ru}</a></li>`).join('')}</ul><h2>${words.fresh.ru}</h2><ul>${listed().slice(0, HOME_PROJECTS).map(project => `<li><a href="${projectUrl(project)}">${escapeHtml(project.title)}</a> — ${escapeHtml(clip(project.summary || project.description, 160) || kindOf(project).ru)}</li>`).join('')}</ul></div>`;
  const shell = (html, origin) => html.replace('<!-- pages: head -->', () => shellHead(origin)).replace('<!-- pages: body -->', () => shellBody());

  // What an address answers: { status, type, text, script } or null when it is not one of these pages.
  function page(pathname, origin) {
    if (pathname === '/robots.txt') return { status: 200, type: 'text/plain; charset=utf-8', text: robots(origin) };
    if (pathname === '/sitemap.xml') return { status: 200, type: 'application/xml; charset=utf-8', text: sitemap(origin) };
    if (pathname === '/llms.txt') return { status: 200, type: 'text/plain; charset=utf-8', text: llms(origin) };
    if (pathname === '/en/') return { status: 301, location: '/en' };
    if (pathname === '/en') return { status: 200, type: 'text/html; charset=utf-8', text: homePage(origin) };
    const [, english, id] = /^(\/en)?\/([a-z-]+)$/.exec(pathname) || [];
    if (id && Object.hasOwn(sections, id)) return { status: 200, type: 'text/html; charset=utf-8', text: sectionPage(id, english ? 'en' : 'ru', origin) };
    const post = PROJECT_PATH.exec(pathname);
    if (!post) return null;
    const lang = post[1] ? 'en' : 'ru';
    const project = D.projects.find(item => item.id === post[2]);
    if (project && isPublic(project)) return { status: 200, type: 'text/html; charset=utf-8', text: projectPage(project, origin, lang), ...(lang === 'ru' ? { script: OPEN_HASH } : {}) };
    if (lang === 'en') return { status: 404, type: 'text/html; charset=utf-8', text: layout({ origin, path: pathname, lang, title: 'No such project', description: 'The author took it down, or the link is wrong.', main: '<h1>No such project</h1><p class="lead">The author took it down, or the link is wrong.</p><p class="row"><a class="go" href="/en/projects">All projects</a></p>', noindex: true }) };
    return { status: 404, type: 'text/html; charset=utf-8', text: layout({ origin, path: pathname, title: 'Проекта здесь нет', description: 'Автор убрал проект, или в ссылке ошибка.', main: '<h1>Проекта здесь нет</h1><p class="lead">Автор убрал его, или в ссылке ошибка.</p><p class="row"><a class="go" href="/projects">Все проекты</a></p>', noindex: true }) };
  }

  // Every address with a mark that changes when its page does: what search engines are told about (indexnow.mjs).
  const marks = origin => Object.fromEntries([
    ...['/', '/en', ...sectionPaths().filter(path => !path.endsWith('/projects'))].map(path => [path, createHash('sha256').update({ '/': words.about.ru, '/en': words.about.en }[path] || page(path, origin).text).digest('hex').slice(0, 12)]),
    ...listed().slice(0, 5000).flatMap(project => ['', '/en'].map(base => [base + projectUrl(project), String(changedAt(project))]))
  ]);

  return { page, shell, marks };
}
