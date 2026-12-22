// The page's side of real money (server/money.mjs): what a person earned and how to take it out, the author's fund
// for paying people, shares in a game, and the admin's desk of requests. Sparks live apart, in app.js.
import { centsText, costOf, feeOf, MONEY_FEE, MONEY_OUT_MIN, moneyFunds, payoutOk, payoutWays, SHARES_MAX, sharesTaken, splitIncome } from './money.js';

const moneyKinds = {
  deposit: ['plus', 'Пополнение фонда'], task: ['check', 'Отчёт по заданию'], bug: ['bug', 'Найденный баг'], share: ['users', 'Доля в игре'],
  income: ['gamepad', 'Доход игры'], out: ['send', 'Вывод'], back: ['refresh', 'Вывод вернулся']
};
const outStates = { waiting: 'Ждёт отправки', paid: 'Отправлено', declined: 'Не прошёл', canceled: 'Отменён' };

export function createWallet(app) {
  const { icon, escapeHtml, ownText, openLayer, closeLayer, apiCall, replaceProject, projectById, isMine, toast, showDone, haptic, avatar, shortDate, askConfirm } = app;
  const now = () => app.account()?.money || { fund: 0, earned: 0, out: 0, reserved: 0, free: 0, canOut: 0, open: false };
  const any = () => { const mine = now(); return mine.open || mine.fund + mine.earned + mine.out > 0; };
  const head = title => `<div class="crop-head"><button type="button" class="icon-btn" data-action="layer-close" aria-label="Закрыть">${icon('close')}</button><b id="layer-title">${title}</b><span></span></div>`;
  const take = result => { app.applyBalance(result); if (result.project) replaceProject(result.project); };
  // The field is as wide as its number, so the sum stays in the middle.
  const fitSum = input => { input.style.width = `${Math.max(1, input.value.length) + .3}ch`; };
  const dollars = value => Math.round(Number(String(value).replace(',', '.')) * 100);

  /* What a person has */

  // One line for the pages where sparks are counted.
  function rowHtml() {
    const mine = now();
    if (!any()) return '';
    const facts = [mine.fund ? `в фонде ${centsText(mine.fund)}` : '', mine.out ? `выводится ${centsText(mine.out)}` : ''].filter(Boolean).join(' · ');
    return `<button class="cash-row" data-action="money-open"><span class="cash-mark">$</span><span class="help-text"><b>${centsText(mine.earned)}</b><small>${facts || 'Заработано на заданиях'}</small></span>${icon('chevronRight')}</button>`;
  }

  async function open() {
    const sheet = openLayer(`<div class="crop money-sheet">${head('Деньги')}<div class="money-body"><p class="fine">Загрузка…</p></div></div>`, 'money');
    const body = sheet.querySelector('.money-body');
    let data;
    const draw = () => {
      const mine = data.money;
      const short = mine.canOut < MONEY_OUT_MIN;
      const outs = data.outs.filter(item => item.state === 'waiting' || item.state === 'declined').slice(0, 3);
      body.innerHTML = `<div class="money-hero"><b>${centsText(mine.canOut)}</b><small>${short && mine.canOut ? `вывод — от ${centsText(MONEY_OUT_MIN)}` : 'можно вывести'}</small></div>
        <div class="money-keys"><button class="btn btn-primary" data-money="out" ${short ? 'disabled' : ''}>${icon('send')} Вывести</button>${mine.open ? `<button class="btn btn-ghost" data-money="fund">${icon('plus')} Пополнить фонд</button>` : ''}</div>
        ${mine.open || mine.fund ? `<p class="money-facts"><span>Фонд для наград<b>${centsText(mine.fund)}</b></span><span>В резерве<b>${centsText(mine.reserved)}</b></span></p>` : ''}
        ${outs.map(item => `<div class="money-line ${item.state}">${icon('clock')}<span><b>${centsText(item.cents)} · ${outStates[item.state]}</b><small>${escapeHtml(payoutWays.find(([id]) => id === item.way)?.[1] || '')} · …${escapeHtml(item.tail)}${item.note ? ` · ${escapeHtml(item.note)}` : ''}</small></span>${item.state === 'waiting' ? `<button class="btn btn-ghost btn-sm" data-out="${escapeHtml(item.id)}">Отменить</button>` : ''}</div>`).join('')}
        ${data.history.length ? `<h3 class="sheet-sub">История</h3><div class="money-log">${data.history.map(line => `<div class="money-line">${icon(moneyKinds[line.kind]?.[0] || 'coins')}<span><b>${moneyKinds[line.kind]?.[1] || ''}</b><small>${[line.title ? ownText(line.title) : '', line.handle ? `<span translate="no">@${escapeHtml(line.handle)}</span>` : '', shortDate(line.at)].filter(Boolean).join(' · ')}</small></span><em class="${line.cents > 0 ? 'plus' : ''}">${line.cents > 0 ? '+' : ''}${centsText(line.cents)}</em></div>`).join('')}</div>` : `<div class="money-empty">${app.flowHtml([['gamepad', 'Играй'], ['bug', 'Найди баг'], ['coins', 'Получи деньги']])}<a class="btn btn-ghost btn-block" href="#/earn" data-action="layer-close">Найти задание</a></div>`}`;
    };
    const load = async () => {
      try { data = await apiCall('GET', '/api/money'); take(data); if (body.isConnected) draw(); }
      catch (error) { if (body.isConnected) body.innerHTML = `<p class="form-error">${escapeHtml(error.message)}</p>`; }
    };
    body.addEventListener('click', async event => {
      const key = event.target.closest('[data-money]')?.dataset.money;
      const cancel = event.target.closest('[data-out]');
      if (key === 'out') openOut(data.money.canOut);
      else if (key === 'fund') openFund();
      else if (cancel) {
        cancel.disabled = true;
        try { data = await apiCall('DELETE', `/api/money/out/${encodeURIComponent(cancel.dataset.out)}`); take(data); draw(); haptic('success'); } catch (error) { cancel.disabled = false; toast(error.message, 'error'); }
      }
    });
    await load();
  }

  function openOut(most) {
    const sheet = openLayer(`<form class="crop money-sheet out-form">${head('Вывести')}<label class="money-sum"><span>$</span><input name="sum" inputmode="decimal" autocomplete="off" maxlength="9" value="${(most / 100).toFixed(2).replace(/\.00$/, '')}" aria-label="Сумма в долларах"></label><div class="money-ways" role="radiogroup" aria-label="Куда">${payoutWays.map(([id, label], index) => `<label><input type="radio" name="way" value="${id}" ${index ? '' : 'checked'}><span>${label}</span></label>`).join('')}</div><input class="field" name="to" maxlength="120" autocomplete="off" autocapitalize="none" spellcheck="false" required><p class="form-error" role="alert"></p><button class="btn btn-primary btn-block" type="submit">${icon('send')} Отправить заявку</button><p class="fine center">Каждый вывод проверяет и отправляет человек</p></form>`, 'money');
    const form = sheet.querySelector('form');
    const hint = () => { form.elements.to.placeholder = app.translateText(payoutWays.find(([id]) => id === form.elements.way.value)[2]); };
    form.addEventListener('change', hint);
    form.elements.sum.addEventListener('input', () => fitSum(form.elements.sum));
    fitSum(form.elements.sum);
    hint();
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const cents = dollars(form.elements.sum.value);
      const error = form.querySelector('.form-error');
      error.textContent = '';
      if (!(cents >= MONEY_OUT_MIN && cents <= most)) { error.textContent = `От ${centsText(MONEY_OUT_MIN)} до ${centsText(most)}`; return; }
      if (!payoutOk(form.elements.way.value, form.elements.to.value)) { error.textContent = 'Проверь адрес: он не подходит к этому способу'; return; }
      const send = form.querySelector('[type="submit"]');
      send.disabled = true;
      try {
        take(await apiCall('POST', '/api/money/out', { cents, way: form.elements.way.value, to: form.elements.to.value.trim() }));
        haptic('success');
        closeLayer();
        app.redraw();
        showDone('Заявка принята — ответ придёт в уведомления');
      } catch (failure) { send.disabled = false; error.textContent = failure.message; }
    });
  }

  // The author's fund: `need` cents are short for what they were about to pay.
  function openFund(need = 0) {
    const packs = moneyFunds;
    let amount = packs.find(value => value * 100 >= need) || packs.at(-1);
    const sheet = openLayer(`<div class="crop money-sheet">${head('Фонд для наград')}<div class="flow-row">${app.flowHtml([['coins', 'Пополни'], ['bug', 'Баги и тесты'], ['users', 'Плати людям']])}</div><div class="pot-picks fund-picks">${packs.map(value => `<button type="button" data-fund="${value}" aria-pressed="false">$${value}</button>`).join('')}</div><p class="pt-note">В фонде ${centsText(now().fund)} · комиссия dotop ${MONEY_FEE}%, до 50 центов её нет</p><button class="btn btn-grad btn-block" data-fund-go>${icon('plus')} <span></span></button></div>`, 'money');
    const draw = () => {
      sheet.querySelectorAll('[data-fund]').forEach(button => { const on = Number(button.dataset.fund) === amount; button.classList.toggle('on', on); button.setAttribute('aria-pressed', String(on)); });
      sheet.querySelector('[data-fund-go] span').textContent = app.translateText(`Пополнить на $${amount}`);
    };
    sheet.querySelector('.money-sheet').addEventListener('click', event => {
      const pick = event.target.closest('[data-fund]');
      if (pick) { amount = Number(pick.dataset.fund); haptic('select'); draw(); return; }
      const goOn = event.target.closest('[data-fund-go]');
      if (goOn) app.buy(goOn, '/api/money/fund', { amount }, { title: 'Фонд для наград', amount }).catch(error => toast(error.message, 'error'));
    });
    draw();
  }

  /* Shares in a game */

  const agreed = project => (project.shares || []).filter(share => !share.state || share.state === 'agreed');

  // In the author's panel: one row; it appears with the money switch, or once there are shares.
  function sharesRowHtml(project) {
    const shares = project.shares || [];
    if (!now().open && !shares.length) return '';
    const taken = sharesTaken(shares);
    return `<button class="pot-row shares-row" data-action="shares-open" data-id="${escapeHtml(project.id)}"><span class="help-ico">${icon('users')}</span><span class="help-text"><b>Доли в игре</b><small>${shares.length ? `${taken}% у ${shares.length} ${app.plural(shares.length, 'человека', 'человек', 'человек')}` : 'Часть дохода — за работу'}</small></span>${shares.length ? icon('chevronRight') : icon('plus')}</button>`;
  }

  // On the post: an offer to answer, or who works for a share.
  function sharesHtml(project) {
    const mine = (project.shares || []).find(share => share.mine);
    const pid = escapeHtml(project.id);
    if (mine?.state === 'offered') return `<section class="share-offer"><div class="share-ring" style="--p:${mine.percent}"><b>${mine.percent}%</b></div><div><b>Тебе предлагают долю</b><small><span translate="no">${escapeHtml(mine.role)}</span></small></div><p class="fine">Процент от дохода игры за эту работу. Это не права на игру. Выйти можно в любой момент.</p><div class="share-keys"><button class="btn btn-ghost" data-action="share-answer" data-id="${pid}" data-share="${escapeHtml(mine.id)}">Отказаться</button><button class="btn btn-grad" data-action="share-answer" data-id="${pid}" data-share="${escapeHtml(mine.id)}" data-yes="1">${icon('check')} Согласиться</button></div></section>`;
    const people = agreed(project);
    if (!people.length || isMine(project.handle)) return '';
    return `<button class="share-team" data-action="${mine ? 'shares-open' : 'share-people'}" data-id="${pid}"><span class="support-faces mini">${people.slice(0, 4).map((person, index) => `<span style="--i:${index}">${avatar(person, 'sm')}</span>`).join('')}</span><span class="help-text"><b>${mine ? `Твоя доля ${mine.percent}%` : 'Делают игру за долю'}</b><small translate="no">${people.slice(0, 3).map(person => escapeHtml(person.role)).join(' · ')}</small></span>${icon('chevronRight')}</button>`;
  }

  function openShares(projectId) {
    const project = projectById(projectId);
    if (!project) return;
    const own = isMine(project.handle);
    const shares = project.shares || [];
    const pid = escapeHtml(project.id);
    const rest = 100 - sharesTaken(shares.filter(share => share.state !== 'offered'));
    const line = share => `<div class="share-line">${avatar(share, 'sm')}<span><b translate="no">@${escapeHtml(share.handle)}</b><small><span translate="no">${escapeHtml(share.role)}</span>${share.state === 'offered' ? ' · ждёт ответа' : ''}</small></span>${share.percent ? `<em>${share.percent}%</em>` : ''}${share.id && (own ? share.state === 'offered' : share.mine) ? `<button class="icon-btn" data-action="share-answer" data-id="${pid}" data-share="${escapeHtml(share.id)}" aria-label="${own ? 'Забрать предложение' : 'Выйти из доли'}">${icon('close')}</button>` : ''}</div>`;
    const canAdd = own && now().open && sharesTaken(shares) < SHARES_MAX;
    openLayer(`<div class="crop money-sheet">${head('Доли в игре')}${shares.length ? '' : `<div class="flow-row">${app.flowHtml([['users', 'Работа'], ['check', 'Согласие'], ['coins', 'Часть дохода']])}</div>`}<div class="share-list">${own || shares.some(share => share.mine) ? `<div class="share-line owner">${avatar(project, 'sm')}<span><b translate="no">@${escapeHtml(project.handle)}</b><small>Автор</small></span><em>${rest}%</em></div>` : ''}${shares.map(line).join('')}</div>${canAdd ? `<button class="btn btn-grad btn-block" data-action="share-new" data-id="${pid}">${icon('plus')} Предложить долю</button>` : ''}${own && agreed(project).length ? `<button class="btn btn-ghost btn-block" data-action="shares-pay" data-id="${pid}">${icon('coins')} Разделить доход</button>` : ''}<p class="fine center">Доля — часть дохода за работу, не права на игру. У автора всегда не меньше ${100 - SHARES_MAX}%.</p></div>`, 'shares');
  }

  function openShareForm(projectId) {
    const project = projectById(projectId);
    if (!project) return;
    const left = SHARES_MAX - sharesTaken(project.shares);
    // Those who already helped come first: a share is for work, and their work is known.
    const helped = [...new Map(app.projectComments(project).filter(comment => comment.handle && !comment.mine && (comment.accepted || comment.tip || comment.bountyPaid)).map(comment => [comment.handle, comment])).values()].filter(person => !(project.shares || []).some(share => share.handle === person.handle)).slice(0, 6);
    const sheet = openLayer(`<form class="crop money-sheet stake-form">${head('Предложить долю')}${helped.length ? `<div class="share-helped">${helped.map(person => `<button type="button" data-person="${escapeHtml(person.handle)}">${avatar(person, 'sm')}<small translate="no">@${escapeHtml(person.handle)}</small></button>`).join('')}</div>` : ''}<input class="field" name="handle" maxlength="40" placeholder="@ник" autocapitalize="none" autocomplete="off" spellcheck="false" required aria-label="Кому"><input class="field" name="role" maxlength="60" placeholder="За что: музыка, перевод, уровни" required aria-label="За какую работу"><div class="share-range"><output><b>5</b>%</output><input type="range" name="percent" min="1" max="${left}" value="${Math.min(5, left)}" aria-label="Доля в процентах"></div><p class="form-error" role="alert"></p><button class="btn btn-grad btn-block" type="submit">${icon('send')} Предложить</button></form>`, 'shares');
    const form = sheet.querySelector('form');
    const draw = () => {
      const range = form.elements.percent;
      form.querySelector('output b').textContent = range.value;
      range.style.setProperty('--fill', `${left > 1 ? ((range.value - 1) / (left - 1)) * 100 : 100}%`);
    };
    form.addEventListener('input', draw);
    form.addEventListener('click', event => { const person = event.target.closest('[data-person]'); if (person) { form.elements.handle.value = person.dataset.person; haptic('select'); form.elements.role.focus(); } });
    draw();
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const send = form.querySelector('[type="submit"]');
      send.disabled = true;
      try {
        take(await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/shares`, { handle: form.elements.handle.value, role: form.elements.role.value, percent: Number(form.elements.percent.value) }));
        haptic('success');
        closeLayer();
        app.changed(projectId);
        openShares(projectId);
        showDone('Предложение отправлено');
      } catch (error) { send.disabled = false; form.querySelector('.form-error').textContent = error.message; }
    });
  }

  async function answerShare(projectId, shareId, yes, button) {
    const share = (projectById(projectId)?.shares || []).find(item => item.id === shareId);
    if (!yes && share?.mine && share.state === 'agreed' && !askConfirm('Выйти из доли? Вернуть её сможет только автор новым предложением.')) return;
    if (button) button.disabled = true;
    try {
      take(await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/shares/${encodeURIComponent(shareId)}`, { accept: yes }));
      haptic('success');
      if (app.layerKind() === 'shares') openShares(projectId);
      app.changed(projectId);
      if (yes) showDone('Доля твоя — она видна на посте');
    } catch (error) { if (button) button.disabled = false; toast(error.message, 'error'); }
  }

  // The author tells the income; everyone's part is counted before it is paid.
  function openSharesPay(projectId) {
    const project = projectById(projectId);
    if (!project) return;
    const sheet = openLayer(`<form class="crop money-sheet out-form">${head('Разделить доход')}<label class="money-sum"><span>$</span><input name="sum" inputmode="decimal" autocomplete="off" maxlength="9" value="100" aria-label="Доход игры в долларах"></label><input class="field" name="note" maxlength="80" placeholder="За что: Steam, декабрь" aria-label="За какой период"><div class="share-list"></div><p class="form-error" role="alert"></p><button class="btn btn-grad btn-block" type="submit"></button></form>`, 'shares');
    const form = sheet.querySelector('form');
    const send = form.querySelector('[type="submit"]');
    let total = 0;
    const draw = () => {
      const cents = dollars(form.elements.sum.value) || 0;
      fitSum(form.elements.sum);
      const { parts } = splitIncome(cents, agreed(project).map(share => ({ ...share, state: 'agreed', userId: share.handle })));
      total = parts.reduce((sum, part) => sum + costOf(part.cents), 0);
      form.querySelector('.share-list').innerHTML = parts.map(part => `<div class="share-line"><span><b translate="no">@${escapeHtml(part.userId)}</b><small>${part.percent}%</small></span><em>${centsText(part.cents)}</em></div>`).join('') + `<div class="share-line owner"><span><b>Комиссия dotop</b></span><em>${centsText(parts.reduce((sum, part) => sum + feeOf(part.cents), 0))}</em></div>`;
      const short = total > now().free;
      send.innerHTML = short ? `${icon('plus')} ${app.translateText('Пополнить фонд')}` : `${icon('check')} ${app.translateText(`Выплатить ${centsText(total)}`)}`;
      send.dataset.short = short ? '1' : '';
      send.disabled = !total;
    };
    form.addEventListener('input', draw);
    draw();
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (send.dataset.short) { openFund(total - now().free); return; }
      send.disabled = true;
      try {
        take(await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/shares-pay`, { cents: dollars(form.elements.sum.value), note: form.elements.note.value }));
        haptic('success');
        closeLayer();
        app.changed(projectId);
        showDone('Доли выплачены');
      } catch (error) { send.disabled = false; form.querySelector('.form-error').textContent = error.message; }
    });
  }

  /* The admin's desk */

  function adminHtml() {
    return `<section class="adm-money" data-adm-money><p class="fine">Загрузка…</p></section>`;
  }

  function drawDesk(box, data) {
    const since = ms => shortDate(ms);
    const source = item => `<li>${item.handle ? `<span translate="no">@${escapeHtml(item.handle)}</span>` : 'Доход игры'} · ${centsText(item.cents)}${item.days >= 0 ? `<i class="${item.days < 14 ? 'fresh' : ''}">пополнял ${item.days ? `${item.days} дн. назад` : 'сегодня'}</i>` : ''}</li>`;
    const request = item => `<article class="adm-card" data-request="${escapeHtml(item.id)}"><div class="adm-card-head"><h2>${centsText(item.cents)} · ${escapeHtml(payoutWays.find(([id]) => id === item.way)?.[1] || '')}</h2><small><a class="text-link" href="#/u/${encodeURIComponent(item.handle)}" translate="no">@${escapeHtml(item.handle)}</a></small></div><div class="code-line"><code translate="no">${escapeHtml(item.to)}</code><button class="icon-btn" data-action="copy" data-copy="${escapeHtml(item.to)}" aria-label="Скопировать">${icon('copy')}</button></div><ul class="money-from">${item.sources.map(source).join('')}</ul><small class="fine">Аккаунт с ${since(item.since)} · заявка ${since(item.at)}</small><input class="field" name="note" maxlength="200" placeholder="Номер перевода или причина отказа" aria-label="Комментарий"><div class="share-keys"><button class="btn btn-ghost" data-desk="declined">Отклонить</button><button class="btn btn-primary" data-desk="paid">${icon('check')} Отправлено</button></div></article>`;
    const totals = data.totals;
    box.innerHTML = `<div class="adm-tiles">${[['Фонды авторов', totals.fund], ['К выплате людям', totals.earned + totals.out], ['Комиссия dotop', totals.fees], ['Выплачено', totals.sent]].map(([label, value]) => `<div class="adm-tile"><small><span>${label}</span></small><b>${centsText(value)}</b></div>`).join('')}</div>
      <p class="pt-note adm-money-gate">${data.open ? 'Платить могут все авторы.' : 'Платить могут только админы.'} <a class="text-link inline" href="#/admin/features">Переключатель — в «Функциях»</a></p>
      ${data.waiting.length ? data.waiting.map(request).join('') : '<p class="fine">Заявок на вывод нет</p>'}
      <form class="adm-card" data-desk-form="deposit"><h2>Пополнить фонд по счёту</h2><p class="fine">Когда деньги пришли мимо сайта</p><div class="pt-pair"><input class="field" name="handle" placeholder="@ник" required aria-label="Кому" autocapitalize="none"><input class="field" name="sum" inputmode="decimal" placeholder="$" required aria-label="Сумма в долларах"></div><button class="btn btn-ghost" type="submit">${icon('plus')} Записать</button></form>
      ${data.games.length ? `<form class="adm-card" data-desk-form="income"><h2>Доход игры из Steam</h2><p class="fine">Сумма уже без доли издателя: разделится между автором и долями</p><select class="field" name="project" aria-label="Игра">${data.games.map(game => `<option value="${escapeHtml(game.id)}">${escapeHtml(game.title)} · @${escapeHtml(game.handle)} · ${game.percent}%</option>`).join('')}</select><div class="pt-pair"><input class="field" name="sum" inputmode="decimal" placeholder="$" required aria-label="Сумма в долларах"><input class="field" name="note" maxlength="80" placeholder="Steam, декабрь" aria-label="За какой период"></div><button class="btn btn-ghost" type="submit">${icon('coins')} Разделить</button></form>` : ''}
      ${data.done.length ? `<h2 class="row-title">Закрытые</h2>${data.done.map(item => `<div class="money-line">${icon(item.state === 'paid' ? 'check' : 'close')}<span><b>${centsText(item.cents)} · ${outStates[item.state]}</b><small><span translate="no">@${escapeHtml(item.handle)}</span> · ${since(item.doneAt || item.at)}${item.note ? ` · ${escapeHtml(item.note)}` : ''}</small></span></div>`).join('')}` : ''}`;
  }

  async function loadDesk() {
    const box = document.querySelector('[data-adm-money]');
    if (!box || box.dataset.loaded) return;
    box.dataset.loaded = '1';
    const send = async (method, path, body) => {
      try { drawDesk(box, await apiCall(method, path, body)); return true; } catch (error) { toast(error.message, 'error'); return false; }
    };
    box.addEventListener('click', async event => {
      const button = event.target.closest('[data-desk]');
      if (!button) return;
      const card = button.closest('[data-request]');
      const paid = button.dataset.desk === 'paid';
      if (paid && !askConfirm('Деньги уже отправлены? Отменить отметку нельзя.')) return;
      button.disabled = true;
      if (await send('POST', `/api/admin/money/out/${encodeURIComponent(card.dataset.request)}`, { paid, note: card.querySelector('[name="note"]').value })) haptic('success'); else await send('GET', '/api/admin/money'); // someone else has closed it
    });
    box.addEventListener('submit', async event => {
      const form = event.target.closest('[data-desk-form]');
      if (!form) return;
      event.preventDefault();
      event.stopPropagation();
      const cents = dollars(form.elements.sum.value);
      const what = form.dataset.deskForm;
      if (!askConfirm(what === 'income' ? `Разделить ${centsText(cents)} между участниками?` : `Записать ${centsText(cents)} в фонд?`)) return;
      if (await send('POST', `/api/admin/money/${what}`, { cents, ...(what === 'income' ? { project: form.elements.project.value, note: form.elements.note.value } : { handle: form.elements.handle.value }) })) haptic('success');
    });
    await send('GET', '/api/admin/money');
  }

  return { now, any, rowHtml, open, openFund, sharesRowHtml, sharesHtml, openShares, openShareForm, answerShare, openSharesPay, adminHtml, loadDesk };
}
