import test from 'node:test';
import assert from 'node:assert/strict';
import { makerMatch, trustSummary } from '../src/trust.js';
import { buildSteps, renderRun, runBlocks, runTailHtml, runState, runHeadHtml, answerText, inlineMarkdown, summarizeTask } from '../src/timeline.js';

test('the author among a Steam game’s makers: a handle or name inside the studio name, not the other way round', () => {
  assert.equal(makerMatch({ handle: 'warkuda', name: 'Эдуард' }, ['Warkuda Games']), true);
  assert.equal(makerMatch({ handle: 'ed', name: 'Eduard Ivanov' }, ['Eduard Ivanov']), true, 'a full name, case and spaces aside');
  assert.equal(makerMatch({ handle: 'valvefan', name: 'Фан' }, ['Valve']), false, 'a handle that only contains the studio name is not a match');
  assert.equal(makerMatch({ handle: 'ab', name: 'Al' }, ['Alabama Games']), false, 'two letters are too few');
  assert.equal(makerMatch({ handle: 'warkuda' }, []), false);
});

test('trust needs several ratings before it says reliable or caution', () => {
  assert.equal(trustSummary({ scores: [] }).trust, 'new');
  assert.equal(trustSummary({ scores: [5] }).trust, 'member');
  assert.equal(trustSummary({ scores: [5, 5, 5] }).trust, 'reliable');
  assert.equal(trustSummary({ scores: [5, 5, 5, 5, 5, 5, 5, 5] }).trust, 'verified');
  assert.equal(trustSummary({ scores: [1, 1, 2] }).trust, 'caution');
  assert.equal(trustSummary({ scores: [9, 0, 'x'] }).ratingCount, 0, 'invalid scores are ignored');
  const active = trustSummary({ projects: 2, votesReceived: 10, followers: 3 });
  assert.ok(active.level > 1 && active.levelProgress >= 0 && active.levelProgress <= 1);
});

test('tool results attach to their call and the final answer is not repeated', () => {
  const events = [
    { kind: 'start', engine: 'codex', mode: 'edit' },
    { kind: 'tool', id: 'a', tool: 'bash', command: 'npm test' },
    { kind: 'tool_result', id: 'a', ok: false, output: '1 failing' },
    { kind: 'tool', id: 'b', tool: 'edit', path: 'score.js', diff: [{ type: '-', text: 'i = 1' }, { type: '+', text: 'i = 0' }] },
    { kind: 'text', text: 'Исправил score.js' },
    { kind: 'done', ok: true, text: 'Исправил score.js' }
  ];
  const steps = buildSteps(events);
  assert.equal(steps.find(step => step.id === 'a').ok, false);
  assert.deepEqual(summarizeTask(events).files, ['score.js']);
  const html = renderRun({ id: 'k1', status: 'done', createdAt: 0, finishedAt: 5000, events });
  assert.equal(html.match(/Исправил score\.js/g).length, 1);
  assert.match(html, /class="dl del"/);
  assert.match(html, /2 шага/);
});

test('steps read like Claude Code: one line per tool, calls in a row folded and counted, pictures side by side', () => {
  const events = [
    { kind: 'start', engine: 'claude', mode: 'edit' },
    { kind: 'tool', id: 'r1', tool: 'read', path: 'a.js' }, { kind: 'tool_result', id: 'r1', ok: true, output: 'код' },
    { kind: 'tool', id: 'r2', tool: 'read', path: 'b.js' }, { kind: 'tool_result', id: 'r2', ok: true, output: 'код' },
    { kind: 'tool', id: 'e1', tool: 'edit', path: 'a.js', diff: [{ type: '-', text: 'x' }, { type: '+', text: 'y' }, { type: '+', text: 'z' }] },
    { kind: 'tool_result', id: 'e1', ok: true, output: '' },
    { kind: 'text', text: 'Теперь проверю' },
    { kind: 'tool', id: 'b1', tool: 'bash', command: 'npm test', text: 'Запускает тесты' },
    { kind: 'image', id: 's-one.png', name: 'one.png' }, { kind: 'image', id: 's-two.png', name: 'two.png' }
  ];
  const finished = runBlocks({ id: 'k1', status: 'done', events });
  assert.deepEqual(finished.map(block => block.key), ['s0', 'g1', 's4', 's5', 'i6']);
  const group = finished[1].html;
  assert.match(group, /^<details class="tstep tgroup" data-key="g1"><summary>/, 'closed once the task moved on');
  assert.match(group, /<b>3 шага<\/b> · чтение 2 · правки 1/);
  assert.match(group, /<em class="tcount"><b class="add">\+2<\/b><b class="del">−1<\/b><\/em>/, 'the edit says how many lines');
  assert.match(group, /<details class="tstep tool" data-key="s1"><summary>.*Читает <code>a\.js<\/code>/, 'a read is one line, its text under a tap');
  assert.match(finished[3].html, /<span class="tl">Запускает тесты<\/span>/, 'a command reads as what it is for');
  assert.equal((finished[4].html.match(/class="shot"/g) || []).length, 2, 'two pictures in one row');
  assert.match(finished[4].html, /data-task="k1" data-shot="s-one\.png"/);
  const live = runBlocks({ id: 'k2', status: 'running', events: events.slice(0, 7) });
  assert.match(live.find(block => block.key === 'g1').html, /data-key="g1" open>/, 'open while it is the live end of the task');
  assert.equal(live.at(-1).key, 'live');
  const closedByHand = runBlocks({ id: 'k2', status: 'running', events: events.slice(0, 7) }, { g1: false, s1: true });
  assert.match(closedByHand.find(block => block.key === 'g1').html, /data-key="g1">/, 'what the person closed stays closed');
  assert.match(closedByHand.find(block => block.key === 'g1').html, /data-key="s1" open>/, 'and what they opened stays open');
});

test('agent text is escaped before light formatting', () => {
  const html = inlineMarkdown('<img src=x onerror=alert(1)> **жирный** `код` [файл](/Users/me/secret.js)');
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /<b>жирный<\/b>/);
  assert.match(html, /<code>код<\/code>/);
  assert.doesNotMatch(html, /\/Users\/me/);
});

test('avatar ring colours: ten tiers, a glow from level 5, a shimmer from 14, a rainbow at the top', async () => {
  const { levelTier, levelTiers } = await import('../src/trust.js');
  assert.equal(levelTiers.length, 10);
  assert.deepEqual([levelTier(1).tier, levelTier(2).tier, levelTier(4).tier, levelTier(6).tier, levelTier(7).tier, levelTier(50).tier], [1, 2, 3, 4, 5, 10]);
  assert.equal(levelTier(4).aura, false);
  assert.equal(levelTier(5).aura, true, 'the ring glows from level 5');
  assert.deepEqual([levelTier(13).strong, levelTier(14).strong], [false, true]);
  assert.equal(levelTier(40).legend, true);
  assert.equal(levelTier(0).tier, 1, 'missing levels count as the first');
  assert.equal(levelTier(10).to, 13);
});

test('what the AI did with GitHub from the chat shows as a step: the repository, the push, Pages and the demo', () => {
  const made = runBlocks({ id: 'gh1', status: 'running', events: [{ kind: 'github', created: true, private: false, committed: true, pushed: true, url: 'https://github.com/octo/kosmo', fullName: 'octo/kosmo', pages: 'https://octo.github.io/kosmo/', demo: true, projectId: 'p1' }] })[0].html;
  assert.match(made, /Создан публичный репозиторий на GitHub/);
  assert.match(made, /<b>octo\/kosmo<\/b>/);
  assert.match(made, /Сайт на GitHub Pages появится через минуту-две/);
  assert.match(made, /<a class="fix-link" href="https:\/\/github\.com\/octo\/kosmo" target="_blank" rel="noopener">Репозиторий<\/a>/);
  assert.match(made, /href="https:\/\/octo\.github\.io\/kosmo\/"[^>]*>Открыть сайт/);
  assert.match(made, /data-action="open-project" data-id="p1">Открыть пост/);
  const pushed = runTailHtml({ id: 'gh2', status: 'done', events: [{ kind: 'github', committed: true, pushed: true, url: 'javascript:alert(1)' }] });
  assert.match(pushed, /Отправлено на GitHub/);
  assert.doesNotMatch(pushed, /javascript:/, 'only GitHub addresses become links');
});

test('what the task left — the preview, the post, GitHub, a revert — comes under the answer once it is over', () => {
  const events = [
    { kind: 'start', engine: 'claude', mode: 'edit' },
    { kind: 'tool', id: 'w', tool: 'write', path: 'index.html' }, { kind: 'tool_result', id: 'w', ok: true },
    { kind: 'preview', port: 5173 },
    { kind: 'update', post: true, created: true, title: 'Космо', projectId: 'p1' },
    { kind: 'github', committed: true, pushed: true, url: 'https://github.com/octo/kosmo', fullName: 'octo/kosmo' },
    { kind: 'text', text: 'Сделал игру и выставил пост' },
    { kind: 'done', ok: true, text: 'Сделал игру и выставил пост' },
    { kind: 'revert', files: 2 }
  ];
  const working = runBlocks({ id: 'r1', status: 'running', events }).map(block => block.html).join('');
  assert.match(working, /Открыть превью[\s\S]*Пост выставлен в ленту[\s\S]*Отправлено на GitHub/, 'while it works, in the order the AI made them');
  const html = renderRun({ id: 'r1', status: 'done', createdAt: 0, finishedAt: 5000, events });
  const [steps, tail] = html.split('data-run-tail');
  assert.doesNotMatch(steps, /Открыть превью|Пост выставлен|Отправлено на GitHub|Папка откачена/, 'nothing of it above the answer');
  assert.match(tail, /class="run-answer">Сделал игру и выставил пост<\/div><div class="run-results">/, 'right under the answer');
  assert.match(tail, /data-action="open-preview" data-task="r1" data-port="5173"[\s\S]*Пост выставлен в ленту[\s\S]*data-action="open-project" data-id="p1"[\s\S]*Отправлено на GitHub[\s\S]*Папка откачена к началу этой задачи · 2 файла/);
  assert.doesNotMatch(runTailHtml({ id: 'r2', status: 'done', events: [{ kind: 'done', ok: true, text: 'Ответ' }] }), /run-results/, 'no box when there is nothing to open');
});

test('the words to copy are the answer, or the last thing the AI said when it stopped', () => {
  assert.equal(answerText({ events: [{ kind: 'text', text: 'Читаю' }, { kind: 'done', ok: true, text: '  **Готово**: игра работает \n' }] }), '**Готово**: игра работает');
  assert.equal(answerText({ events: [{ kind: 'text', text: 'Сначала' }, { kind: 'text', text: 'Почти сделал' }] }), 'Почти сделал');
  assert.equal(answerText({ events: [] }), '');
});

test('a subagent\'s steps sit inside its call, count among the task\'s steps, and show what it does now', () => {
  const events = [
    { kind: 'tool', id: 'a1', tool: 'agent', text: 'Найти сохранения' },
    { kind: 'tool', id: 'c1', tool: 'read', path: 'save.js', parent: 'a1' },
    { kind: 'tool_result', id: 'c1', ok: true, output: '1\tsave()' },
    { kind: 'tool', id: 'c2', tool: 'edit', path: 'save.js', parent: 'a1', diff: [{ type: '+', text: 'x' }] }
  ];
  const steps = buildSteps(events);
  assert.equal(steps.length, 1, 'the subagent\'s steps are not top-level steps');
  assert.equal(steps[0].children.length, 2);
  const summary = summarizeTask(events);
  assert.equal(summary.tools, 3);
  assert.deepEqual(summary.files, ['save.js'], 'a file a subagent changed counts');
  const running = runBlocks({ id: 'sa', status: 'running', events })[0].html;
  assert.match(running, /Подзадача: Найти сохранения/);
  assert.match(running, /class="tnow">Изменяет save\.js/);
  assert.match(running, /Читает <code>save\.js<\/code>/);
  const done = runBlocks({ id: 'sa', status: 'done', events: [...events, { kind: 'tool_result', id: 'c2', ok: true, output: '' }, { kind: 'tool_result', id: 'a1', ok: true, output: 'Сохранения в save.js' }] })[0].html;
  assert.doesNotMatch(done, /tnow/);
  assert.match(done, /Итог/);
});

test('the words the model is writing show with a caret until the finished text arrives', () => {
  const blocks = runBlocks({ id: 'd1', status: 'running', draft: { text: 'Сейчас **поправлю**', of: 'text' }, events: [{ kind: 'start', engine: 'claude' }] });
  const draft = blocks.find(block => block.key === 'draft');
  assert.match(draft.html, /Сейчас <b>поправлю<\/b><i class="caret"><\/i>/);
  assert.ok(blocks.findIndex(block => block.key === 'draft') < blocks.findIndex(block => block.key === 'live'));
  const thinking = runBlocks({ id: 'd2', status: 'running', draft: { text: 'первое\nвторое', of: 'thinking' }, events: [] }).find(block => block.key === 'draft');
  assert.match(thinking.html, /Размышляет<\/span><em>второе<\/em>/);
  assert.equal(runBlocks({ id: 'd3', status: 'done', draft: { text: 'старое' }, events: [] }).find(block => block.key === 'draft'), undefined, 'a finished task has no draft');
});

test('the AI\'s questions: buttons for the one who may answer while the task waits, one line with the answer afterwards', () => {
  const ask = { kind: 'ask', id: 'q-1', type: 'tool', tool: 'Bash', command: 'npm test', text: 'Проверить' };
  const owner = runBlocks({ id: 't1', status: 'running', events: [ask] }, {}, { answer: { tool: true } }).find(block => block.html.includes('tstep ask'));
  assert.match(owner.html, /ИИ просит разрешения: команду/);
  assert.match(owner.html, /\$ npm test/);
  assert.match(owner.html, /data-action="ask-allow" data-task="t1" data-ask="q-1" data-allow="1">Разрешить/);
  assert.match(owner.html, /data-always="1">Всегда в этой задаче/);
  const guest = runBlocks({ id: 't1', status: 'running', events: [ask] }, {}, { answer: {} })[0].html;
  assert.doesNotMatch(guest, /data-action="ask-allow"/);
  assert.match(guest, /Разрешить может только владелец/);
  assert.match(renderRun({ id: 't1', status: 'running', createdAt: Date.now(), events: [ask] }), /class="run-pill ask" data-run-pill="ask:running"><i class="pulse"><\/i><b>Ждёт ответа<\/b>/);
  const answered = runBlocks({ id: 't1', status: 'running', events: [ask, { kind: 'answer', id: 'q-1', allow: true, always: true }] })[0].html;
  assert.match(answered, /Разрешено до конца задачи: команду/);
  const question = { kind: 'ask', id: 'q-2', type: 'question', questions: [{ question: 'Какой движок?', header: 'Движок', options: [{ label: 'Phaser', description: '2D' }, { label: 'Three.js', description: '' }] }] };
  const form = runBlocks({ id: 't2', status: 'running', events: [question] }, {}, { answer: { question: true } })[0].html;
  assert.match(form, /<form data-key="s0" class="tstep ask open" data-ask-form="q-2" data-task="t2">/);
  assert.match(form, /type="radio" name="q0" value="Phaser"/);
  assert.match(form, /name="q0-own"/);
  assert.match(form, /<legend><small class="ask-head">Движок<\/small><span>Какой движок\?<\/span><\/legend>/, 'the topic over the question, inside its legend');
  assert.match(form, /value="Phaser"><kbd aria-hidden="true">1<\/kbd><span><b>Phaser<\/b><small>2D<\/small><\/span><i class="ask-tick" aria-hidden="true"><svg/, 'each option has its number and a tick');
  assert.match(form, /value="Three\.js"><kbd aria-hidden="true">2<\/kbd>/);
  const replied = runBlocks({ id: 't2', status: 'done', events: [question, { kind: 'answer', id: 'q-2', answers: { 'Какой движок?': 'Phaser' } }] })[0].html;
  assert.match(replied, /Ответ: Phaser/);
  const added = runBlocks({ id: 't3', status: 'running', events: [{ kind: 'user', text: 'И тесты', handle: 'ann' }] }, {}, { me: 'ann' })[0].html;
  assert.match(added, /Добавлено во время работы<\/small><p>И тесты<\/p>/);
});

test('a run\'s state is a coloured pill with its clock: working, waiting for you, done, failed, a computer away', () => {
  const now = 200000;
  const tool = [{ kind: 'tool', id: 'a', tool: 'edit', path: 'x.js' }, { kind: 'tool_result', id: 'a', ok: true }];
  const ask = { kind: 'ask', id: 'q', type: 'question', questions: [{ question: '?', options: [] }] };
  assert.deepEqual(runState({ status: 'running', createdAt: 0, events: tool }, now), { tone: 'work', label: 'Выполняется', time: '3 мин 20 с', rest: '1 шаг · файлов: 1', key: 'work:running' });
  assert.equal(runState({ status: 'running', createdAt: 0, events: [ask] }, now).tone, 'ask', 'a question waits for the person');
  assert.equal(runState({ status: 'running', createdAt: 0, events: [ask, { kind: 'answer', id: 'q', answers: {} }] }, now).tone, 'work', 'answered, it works on');
  assert.equal(runState({ status: 'done', createdAt: 0, finishedAt: 5000, events: [] }, now).tone, 'ok');
  assert.equal(runState({ status: 'interrupted', createdAt: 0, finishedAt: 5000, events: [] }, now).tone, 'fail');
  assert.deepEqual(runState({ status: 'waiting', createdAt: 0, events: [] }, now), { tone: 'idle', label: 'Ждёт компьютер', time: '', rest: '', key: 'idle:waiting' }, 'no clock while the computer is away');
  const head = runHeadHtml({ id: 'r', status: 'running', createdAt: 0, events: tool }, { canCancel: true, now });
  assert.match(head, /<header class="run-head"><span class="run-pill work" data-run-pill="work:running"><i class="spin"><\/i><b>Выполняется<\/b><time>3 мин 20 с<\/time><\/span><span class="run-meta" data-run-meta>1 шаг · файлов: 1<\/span>/);
  assert.match(head, /data-action="cancel-task" data-id="r">Остановить/);
  assert.match(runHeadHtml({ id: 'd', status: 'done', createdAt: 0, finishedAt: 65000, events: [] }, { now }), /class="run-pill ok" data-run-pill="ok:done"><svg[^>]*>.*?<\/svg><b>Готово<\/b><time>1 мин 5 с<\/time>/);
  assert.doesNotMatch(runHeadHtml({ id: 'd', status: 'done', createdAt: 0, finishedAt: 65000, events: [] }, { now }), /class="live"/, 'not the green dot of the global .live');
});
