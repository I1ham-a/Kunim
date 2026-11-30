'use strict';
const $ = s => document.querySelector(s);
const KEY = 'doer.v1';
const COLORS = ['#4772fa', '#e5484d', '#f5a524', '#30a46c', '#8e4ec6', '#0091b2', '#e93d82'];
const uid = () => Math.random().toString(36).slice(2, 10);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const today = () => ymd(new Date());
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

let state = load();
let view = 'today';          // today | tomorrow | week | all | calendar | done | list:<id>
let selId = null;            // selected task
let calMonth = new Date(); calMonth.setDate(1);
let calDay = today();
let query = '';

function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.tasks) { s.dead = s.dead || {}; s.habits = s.habits || []; s.focus = s.focus || []; s.countdowns = s.countdowns || []; s.templates = s.templates || []; s.trash = s.trash || []; s.filters = s.filters || []; return s; } } catch (e) {}
  return { dead: {}, habits: [], focus: [], countdowns: [], templates: [], trash: [], filters: [], lists: [{ id: 'inbox', name: 'Входящие', color: COLORS[0] }, { id: uid(), name: 'Работа', color: COLORS[2] }, { id: uid(), name: 'Личное', color: COLORS[3] }], tasks: [] };
}
const snap = {};
function stamp() {
  for (const it of [...state.lists, ...state.tasks, ...state.habits, ...state.focus, ...state.countdowns, ...state.templates, ...state.trash, ...state.filters]) {
    const j = JSON.stringify({ ...it, updated: 0 });
    if (snap[it.id] !== j) { if (snap[it.id] !== undefined || !it.updated) it.updated = Date.now(); snap[it.id] = j; }
  }
}
const save = (push = true) => { stamp(); try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} if (push) schedulePush(); };
stamp();
const task = id => state.tasks.find(t => t.id === id);
const list = id => state.lists.find(l => l.id === id) || state.lists[0];

function dateLabel(ds) {
  const t = today();
  if (ds === t) return 'Сегодня';
  if (ds === ymd(addDays(new Date(), 1))) return 'Завтра';
  if (ds === ymd(addDays(new Date(), -1))) return 'Вчера';
  const d = parse(ds);
  return `${WD[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()].toLowerCase().replace(/[ьй]$/, 'я').replace('март', 'марта').replace('август', 'августа')}`;
}

// ---------- filtering ----------
function visible() {
  const t = today(), tm = ymd(addDays(new Date(), 1)), w = ymd(addDays(new Date(), 6));
  let r = state.tasks;
  if (query) { const q = query.toLowerCase(); return r.filter(x => (x.title + ' ' + x.notes + ' ' + (x.tags || []).map(t => '#' + t).join(' ')).toLowerCase().includes(q)); }
  if (view === 'done') return r.filter(x => x.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  r = r.filter(x => !x.done);
  if (view === 'today') return r.filter(x => x.date && x.date <= t);
  if (view === 'tomorrow') return r.filter(x => x.date === tm);
  if (view === 'week') return r.filter(x => x.date && x.date <= w);
  if (view === 'calendar') {
    if (calMode === 'month') return state.tasks.filter(x => x.date === calDay);
    if (calMode === 'list') { const lim = ymd(addDays(new Date(), 30)); return r.filter(x => x.date && x.date <= lim); }
    return [];
  }
  if (view.startsWith('list:')) return r.filter(x => x.listId === view.slice(5));
  if (view.startsWith('tag:')) return r.filter(x => (x.tags || []).includes(view.slice(4)));
  if (view.startsWith('filter:')) { const f = state.filters.find(f => f.id === view.slice(7)); return f ? r.filter(x => fMatch(f, x)) : []; }
  return r;
}
const prioKey = p => p ? p : 9;
function cmp(a, b) { return (a.date || '9').localeCompare(b.date || '9') || (a.time || '99').localeCompare(b.time || '99') || prioKey(a.prio) - prioKey(b.prio) || a.created - b.created; }

// ---------- rendering ----------
function renderSide() {
  const t = today(), tm = ymd(addDays(new Date(), 1)), w = ymd(addDays(new Date(), 6));
  const open = state.tasks.filter(x => !x.done);
  const smart = [
    ['today', '📅', 'Сегодня', open.filter(x => x.date && x.date <= t).length],
    ['tomorrow', '🌅', 'Завтра', open.filter(x => x.date === tm).length],
    ['week', '🗓', 'Ближайшие 7 дней', open.filter(x => x.date && x.date <= w).length],
    ['all', '📥', 'Все задачи', open.length],
    ['calendar', '📆', 'Календарь', ''],
    ['matrix', '🔲', 'Матрица', ''],
    ['focus', '🍅', 'Помодоро', pomo.running ? fmtSec(pomoLeft()) : ''],
    ['countdown', '⏳', 'Отсчёт', ''],
    ['habits', '🔥', 'Привычки', state.habits.filter(h => !(h.checks || {})[t]).length || ''],
    ['done', '✅', 'Выполнено', ''],
    ['trash', '🗑', 'Корзина', state.trash.length || ''],
    ['stats', '📊', 'Статистика', ''],
    ['settings', '⚙️', 'Настройки', '']
  ];
  $('#syncBtn').textContent = syncLabel();
  document.querySelectorAll('#tabbar [data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $('#fab').hidden = EXTRA.includes(view);
  $('#smart').innerHTML = smart.map(([id, ic, n, c]) => `<button class="nav ${view === id ? 'active' : ''}" data-view="${id}"><span>${ic}</span>${n}<span class="cnt">${c}</span></button>`).join('');
  const tagCount = {};
  for (const x of open) for (const tg of x.tags || []) tagCount[tg] = (tagCount[tg] || 0) + 1;
  const tagNames = Object.keys(tagCount).sort();
  $('#filters').innerHTML = `<div class="side-head"><span>Фильтры</span><button data-view="filters" title="Настроить фильтры">+</button></div>` + state.filters.map(f => `<button class="nav ${view === 'filter:' + f.id ? 'active' : ''}" data-view="filter:${f.id}"><span class="hash">⚲</span><span data-nt>${esc(f.name)}</span><span class="cnt">${state.tasks.filter(x => fMatch(f, x)).length || ''}</span></button>`).join('');
  $('#tags').innerHTML = tagNames.length ? `<div class="side-head"><span>Теги</span></div>` + tagNames.map(tg => `<button class="nav ${view === 'tag:' + tg ? 'active' : ''}" data-view="tag:${esc(tg)}"><span class="hash">#</span>${esc(tg)}<span class="cnt">${tagCount[tg]}</span></button>`).join('') : '';
  $('#lists').innerHTML = state.lists.map(l => `<button class="nav ${view === 'list:' + l.id ? 'active' : ''}" data-view="list:${l.id}" data-lid="${l.id}"><span class="dot" style="background:${l.color}"></span>${esc(l.name)}<span class="cnt">${open.filter(x => x.listId === l.id).length || ''}</span></button>`).join('');
}

function titleText() {
  if (query) return `Поиск: ${query}`;
  const m = { trash: 'Корзина', filters: 'Фильтры', countdown: 'Обратный отсчёт', stats: 'Статистика', settings: 'Настройки', matrix: 'Матрица', focus: 'Помодоро', habits: 'Привычки', today: 'Сегодня', tomorrow: 'Завтра', week: 'Ближайшие 7 дней', all: 'Все задачи', calendar: 'Календарь', done: 'Выполнено' };
  if (view.startsWith('tag:')) return '#' + view.slice(4);
  if (view.startsWith('filter:')) return (state.filters.find(f => f.id === view.slice(7)) || {}).name || 'Фильтр';
  return m[view] || list(view.slice(5)).name;
}

function taskRow(x) {
  const l = list(x.listId), t = today();
  const subs = (x.repeat ? `<span title="${esc(repeatLabel(x.repeat))}">↻</span>` : '') + (getReminds(x).length ? '<span>🔔</span>' : '') + (x.subs.length ? `<span>☰ ${x.subs.filter(s => s.done).length}/${x.subs.length}</span>` : '');
  const dt = x.date ? `<span class="${x.date < t && !x.done ? 'od' : x.date === t ? 'today' : ''}">${dateLabel(x.date)}${x.time ? ' ' + x.time : ''}</span>` : '';
  return `<div class="task ${x.done ? 'done' : ''} ${x.id === selId ? 'sel' : ''}" data-id="${x.id}">
    <button class="chk p${x.prio}" data-chk="${x.id}">${x.done ? '✓' : ''}</button>
    <span class="t">${esc(x.title)}</span>
    <span class="meta">${(x.tags || []).slice(0, 2).map(tg => `<span class="tag">#${esc(tg)}</span>`).join('')}${subs}${dt}<span class="dot" style="background:${l.color}" title="${esc(l.name)}"></span></span></div>`;
}

function renderTasks() {
  if (view.startsWith('list:') && !query) {
    const l = list(view.slice(5));
    const seg = `<div class="seg lseg"><button data-lmode="list" class="${l.board ? '' : 'on'}">☰ Список</button><button data-lmode="board" class="${l.board ? 'on' : ''}">▦ Доска</button></div>`;
    if (l.board) { $('#tasks').innerHTML = seg + renderBoard(l.id); bindBoardDots(); return; }
    const items = visible().sort(cmp);
    $('#tasks').innerHTML = seg + (items.length ? `<div class="group">${items.map(taskRow).join('')}</div>` : `<div class="empty">Здесь пока пусто 🎉<br>Добавьте задачу выше</div>`);
    return;
  }
  const items = visible().sort(cmp);
  let html = '';
  if (view === 'today' || view === 'week' || view === 'tomorrow' || query || view === 'all' || view.startsWith('filter:') || (view === 'calendar' && calMode === 'list')) {
    const groups = new Map();
    for (const x of items) {
      const t = today();
      const k = x.done ? 'Выполнено' : !x.date ? 'Без даты' : x.date < t ? 'Просрочено' : x.date;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(x);
    }
    const order = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    const single = view === 'tomorrow' || (view === 'today' && order.every(k => k === today()));
    for (const k of order) {
      const head = /^\d/.test(k) ? dateLabel(k) : k;
      const extraBtn = k === 'Просрочено' && !query ? `<button class="link" id="moveOver">Перенести на сегодня</button>` : '';
      html += `<div class="group">${single && /^\d/.test(k) ? '' : `<h3 class="${k === 'Просрочено' ? 'over' : ''}">${head}${extraBtn}</h3>`}${groups.get(k).map(taskRow).join('')}</div>`;
    }
    if (view === 'today' && !query) {
      const t = today(), doneToday = state.tasks.filter(x => x.done && (x.date === t || (x.doneAt && ymd(new Date(x.doneAt)) === t)));
      const total = items.length + doneToday.length;
      const cand = state.tasks.filter(x => !x.done && (!x.date || (x.date > t && x.date <= ymd(addDays(new Date(), 7))))).sort(cmp);
      const planBox = planOpen ? `<div class="plan"><h3>Что сделать сегодня? <button class="link" id="planDay">Готово</button></h3>${cand.length ? cand.map(x => `<div class="plan-row"><span class="t">${esc(x.title)}</span><span class="meta">${x.date ? dateLabel(x.date) : 'без даты'}</span><button class="btn sm" data-totoday="${x.id}">+ Сегодня</button></div>`).join('') : '<p class="hint">Нет задач на потом — всё уже распланировано 👍</p>'}</div>` : '';
      const left = items.filter(x => !x.done && x.date && x.date <= t);
      const evening = new Date().getHours() >= 18 && left.length ? `<div class="eve">🌙 Вечер. Осталось задач: <b>${left.length}</b> <button class="btn sm" id="moveTomorrow">Перенести на завтра</button></div>` : '';
      const next = state.countdowns.filter(c => daysUntil(c.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
      const banner = next ? `<div class="cd-banner">⏳ <span data-nt>${esc(next.name)}</span>: <b>${daysUntil(next.date) === 0 ? 'сегодня! 🎉' : 'через ' + daysUntil(next.date) + ' ' + plural(daysUntil(next.date), 'день', 'дня', 'дней')}</b></div>` : '';
      html = evening + banner + `<div class="plan-bar">${!tplOpen ? '<button class="link" id="tplToggle">📋 Шаблоны</button>' : ''}${(cand.length || planOpen) && !planOpen ? `<button class="link" id="planDay">🗓 Спланировать день (${cand.length})</button>` : ''}</div>` + (tplOpen ? renderTemplates() : '') + planBox + html;
      if (total) html = `<div class="prog"><div><b>${doneToday.length} из ${total}</b> выполнено сегодня${doneToday.length === total ? ' 🎉' : ''}</div><span><i style="width:${doneToday.length / total * 100}%"></i></span></div>` + html;
      if (doneToday.length) html += `<div class="group"><h3 class="fold" id="foldDone">${showDone ? '▾' : '▸'} Выполнено (${doneToday.length})</h3>${showDone ? doneToday.map(taskRow).join('') : ''}</div>`;
      if (!items.length && doneToday.length) { $('#tasks').innerHTML = html.replace('<div class="group">', '<div class="empty" style="padding:30px 0">Всё сделано! 🎉</div><div class="group">'); return; }
    }
  } else html = `<div class="group">${view === 'calendar' ? `<h3>${dateLabel(calDay)}</h3>` : ''}${items.map(taskRow).join('')}</div>`;
  if (view === 'calendar' && !query && calMode === 'month' && !items.length) { $('#tasks').innerHTML = `<div class="group"><h3>${dateLabel(calDay)}</h3></div><div class="empty" style="padding:20px 0">Нет задач — напишите задачу в поле выше, она добавится на этот день</div>`; return; }
  if (view === 'calendar' && !query && calMode !== 'month' && calMode !== 'list') { $('#tasks').innerHTML = ''; return; }
  $('#tasks').innerHTML = items.length ? html : (view === 'today' && !query ? html : '') + `<div class="empty">Здесь пока пусто 🎉<br>Добавьте задачу выше</div>`;
}
let showDone = false, planOpen = false;
// ---------- kanban board (per list) ----------
const KCOLS = [['todo', 'Нужно сделать', '#8a91a0'], ['doing', 'В работе', '#4772fa'], ['done', 'Готово', '#30a46c']];
const kStatus = x => x.done ? 'done' : x.status === 'doing' ? 'doing' : 'todo';
function kCard(x) {
  const t = today(), st = kStatus(x), pc = { 1: '#e5484d', 2: '#f5a524', 3: '#4772fa' }[x.prio] || 'transparent';
  const dt = x.date ? `<span class="${x.date < t && !x.done ? 'od' : x.date === t ? 'td' : ''}">${dateLabel(x.date)}${x.time ? ' ' + x.time : ''}</span>` : '';
  const sd = x.subs.filter(s => s.done).length;
  const subs = x.subs.length ? `<span>☰ ${sd}/${x.subs.length}</span><span class="kbar"><b style="width:${sd / x.subs.length * 100}%"></b></span>` : '';
  const tags = (x.tags || []).slice(0, 2).map(g => `<span class="tag">#${esc(g)}</span>`).join('');
  const rep = x.repeat ? `<span>↻ ${esc(repeatLabel(x.repeat))}</span>` : '';
  const btn = st === 'todo' ? `<button class="kmv" data-kmove="${x.id}" data-to="doing">В работу →</button>`
    : st === 'doing' ? `<button class="kmv back" data-kmove="${x.id}" data-to="todo" title="Вернуть">←</button><button class="kmv" data-kmove="${x.id}" data-to="done">Готово ✓</button>`
    : `<button class="kmv back" data-kmove="${x.id}" data-to="doing" title="Вернуть в работу">↩</button>`;
  return `<div class="kcard ${x.done ? 'done' : ''} ${x.id === selId ? 'sel' : ''}" draggable="true" data-card="${x.id}" style="--p:${pc}"><div class="kt">${esc(x.title)}</div><div class="km">${dt}${rep}${subs}${tags}${btn}</div></div>`;
}
function renderBoard(lid) {
  const all = state.tasks.filter(x => x.listId === lid);
  const cols = { todo: [], doing: [], done: [] };
  for (const x of all) cols[kStatus(x)].push(x);
  cols.todo.sort(cmp); cols.doing.sort(cmp); cols.done.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const doneShown = cols.done.slice(0, 15);
  return `<div class="board">${KCOLS.map(([k, n, c]) => `<div class="kcol" data-kcol="${k}">
      <h3><i style="background:${c}"></i>${n} <span class="n">${cols[k].length}</span>${k === 'doing' && cols.doing.length > 3 ? '<span class="wip" title="Лучше держать в работе не больше 3 задач">⚠ много</span>' : ''}</h3>
      ${(k === 'done' ? doneShown : cols[k]).map(kCard).join('')}
      ${k === 'done' && cols.done.length > 15 ? `<div class="hint" style="margin:4px">и ещё ${cols.done.length - 15} в «Выполнено»</div>` : ''}
      <button class="kadd" data-kadd="${k}">+ Добавить карточку</button></div>`).join('')}</div>
    <div class="kdots">${KCOLS.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>
    <p class="hint">${window.innerWidth < 800 ? 'Листайте колонки пальцем влево-вправо. ' : 'Карточки можно перетаскивать мышкой. '}Нажмите на карточку, чтобы открыть задачу.</p>`;
}
function bindBoardDots() {
  const b = document.querySelector('.board'); if (!b) return;
  b.addEventListener('scroll', () => { const i = Math.round(b.scrollLeft / (b.scrollWidth / 3)); document.querySelectorAll('.kdots i').forEach((d, k) => d.classList.toggle('on', k === i)); }, { passive: true });
}
function kMove(id, to) {
  const x = task(id); if (!x) return;
  const from = kStatus(x); if (from === to) return;
  if (to === 'done') { x.status = 'doing'; toggle(id); return; }
  if (from === 'done') { x.done = false; x.doneAt = null; }
  x.status = to; touch();
}
document.addEventListener('click', e => {
  const t = e.target;
  const lm = t.closest('[data-lmode]');
  if (lm && view.startsWith('list:')) { const l = list(view.slice(5)); l.board = lm.dataset.lmode === 'board'; touch(); return; }
  const mv = t.closest('[data-kmove]');
  if (mv) { kMove(mv.dataset.kmove, mv.dataset.to); return; }
  const ad = t.closest('[data-kadd]');
  if (ad) {
    const title = prompt('Новая карточка'); if (!title || !title.trim()) return;
    const before = new Set(state.tasks.map(x => x.id));
    addTask(title.trim());
    const x = state.tasks.find(v => !before.has(v.id)); if (!x) return;
    if (ad.dataset.kadd === 'doing') { x.status = 'doing'; touch(); }
    if (ad.dataset.kadd === 'done') toggle(x.id);
    return;
  }
  const card = t.closest('[data-card]');
  if (card) { selId = card.dataset.card; render(); }
});
document.addEventListener('dragstart', e => { const c = e.target.closest && e.target.closest('[data-card]'); if (c) { e.dataTransfer.setData('text/kunim-card', c.dataset.card); c.classList.add('dragging'); } });
document.addEventListener('dragend', e => { const c = e.target.closest && e.target.closest('[data-card]'); if (c) c.classList.remove('dragging'); });
document.addEventListener('dragover', e => { const col = e.target.closest && e.target.closest('[data-kcol]'); if (col && e.dataTransfer.types.includes('text/kunim-card')) { e.preventDefault(); col.classList.add('drop'); } });
document.addEventListener('dragleave', e => { const col = e.target.closest && e.target.closest('[data-kcol]'); if (col && !col.contains(e.relatedTarget)) col.classList.remove('drop'); });
document.addEventListener('drop', e => { const col = e.target.closest && e.target.closest('[data-kcol]'); if (!col) return; const id = e.dataTransfer.getData('text/kunim-card'); if (!id) return; e.preventDefault(); col.classList.remove('drop'); kMove(id, col.dataset.kcol); });

function rank(k) { return k === 'Просрочено' ? 0 : /^\d/.test(k) ? 1 : k === 'Без даты' ? 2 : 3; }

const CAL_MODES = [['month', 'Месяц'], ['week', 'Неделя'], ['3day', '3 дня'], ['day', 'День'], ['list', 'Список']];
const MON_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const shortD = d => `${d.getDate()} ${MON_GEN[d.getMonth()].slice(0, 3)}`;
function calTitle() {
  if (calMode === 'month') return `${MONTHS[calMonth.getMonth()]} ${calMonth.getFullYear()}`;
  if (calMode === 'list') return 'Ближайшие 30 дней';
  const days = tlDays(), a = parse(days[0]), b = parse(days[days.length - 1]);
  if (days.length === 1) return `${WD[a.getDay()]}, ${a.getDate()} ${MON_GEN[a.getMonth()]}`;
  return `${shortD(a)} – ${shortD(b)}`;
}
function chipHtml(x) {
  const c = list(x.listId).color;
  return `<span class="mchip ${x.done ? 'done' : ''}" draggable="true" data-chip="${x.id}" style="--c:${c}">${x.time ? `<em>${x.time}</em>` : ''}${esc(x.title)}</span>`;
}
function renderCal() {
  const box = $('#calendar');
  box.hidden = view !== 'calendar' || !!query;
  if (box.hidden) return;
  const top = `<div class="cal-top">
      ${calMode !== 'list' ? '<button class="nav-arrow" data-calnav="-1" aria-label="Назад">‹</button>' : ''}
      <b>${calTitle()}</b>
      ${calMode !== 'list' ? '<button class="nav-arrow" data-calnav="1" aria-label="Вперёд">›</button>' : ''}
      <button class="today-btn" data-caltoday>Сегодня</button></div>
    <div class="seg">${CAL_MODES.map(([v, n]) => `<button data-cmode="${v}" class="${calMode === v ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  if (calMode !== 'month') { box.innerHTML = top; box.className = 'slim'; return; }
  box.className = '';
  const y = calMonth.getFullYear(), m = calMonth.getMonth(), t = today();
  const first = (new Date(y, m, 1).getDay() + 6) % 7;
  const start = addDays(new Date(y, m, 1), -first);
  const weeks = Math.ceil((first + new Date(y, m + 1, 0).getDate()) / 7);
  const byDay = {};
  for (const x of state.tasks) if (x.date) (byDay[x.date] = byDay[x.date] || []).push(x);
  const maxChips = window.innerWidth < 720 ? 3 : 4;
  let cells = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(d => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(start, i), s = ymd(d);
    const items = (byDay[s] || []).slice().sort((a, b) => (a.done - b.done) || (a.time || '99').localeCompare(b.time || '99') || prioKey(a.prio) - prioKey(b.prio));
    const shown = items.slice(0, maxChips), more = items.length - shown.length;
    cells += `<div class="mday ${d.getMonth() !== m ? 'other' : ''} ${s === t ? 'today' : ''} ${s === calDay ? 'sel' : ''} ${[0, 6].includes(d.getDay()) ? 'we' : ''}" data-day="${s}">
      <span class="dn">${d.getDate()}</span>${shown.map(chipHtml).join('')}${more > 0 ? `<span class="mmore">+${more}</span>` : ''}</div>`;
  }
  box.innerHTML = `${top}<div class="mgrid">${cells}</div>`;
}
// month view: drag a task chip to another day (computer)
document.addEventListener('dragstart', e => { const c = e.target.closest && e.target.closest('.mchip'); if (c) { e.dataTransfer.setData('text/kunim-task', c.dataset.chip); e.dataTransfer.effectAllowed = 'move'; } });
document.addEventListener('dragover', e => { const d = e.target.closest && e.target.closest('.mday'); if (d && e.dataTransfer.types.includes('text/kunim-task')) { e.preventDefault(); d.classList.add('drop'); } });
document.addEventListener('dragleave', e => { const d = e.target.closest && e.target.closest('.mday'); if (d) d.classList.remove('drop'); });
document.addEventListener('drop', e => { const d = e.target.closest && e.target.closest('.mday'); if (!d) return; const id = e.dataTransfer.getData('text/kunim-task'); if (!id) return; e.preventDefault(); const x = task(id); if (x) { x.date = d.dataset.day; calDay = x.date; touch(); } });
document.addEventListener('click', e => {
  const nav = e.target.closest('[data-calnav]');
  if (nav) {
    const n = +nav.dataset.calnav;
    if (calMode === 'month') { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + n, 1); const t = today(); calDay = ymd(calMonth).slice(0, 7) === t.slice(0, 7) ? t : ymd(calMonth); }
    else { calDay = ymd(addDays(parse(calDay), n * (calMode === 'week' ? 7 : calMode === '3day' ? 3 : 1))); const d = parse(calDay); calMonth = new Date(d.getFullYear(), d.getMonth(), 1); }
    return render();
  }
  if (e.target.closest('[data-caltoday]')) { calDay = today(); const d = new Date(); calMonth = new Date(d.getFullYear(), d.getMonth(), 1); return render(); }
});

function renderDetail() {
  const x = task(selId), box = $('#detail');
  if (!x) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = `
    <div class="actions" style="margin:0 0 8px"><button class="btn" id="dClose">← Закрыть</button><button class="btn" id="dFocus" title="Фокус на задаче">🍅</button><button class="btn" id="dDone">${x.done ? 'Вернуть' : '✓ Выполнить'}</button></div>
    <input id="dTitle" value="${esc(x.title)}" style="width:100%">
    <div class="row two"><div class="row" style="margin:0"><label>Дата</label><input type="date" id="dDate" value="${x.date || ''}"></div>
      <div class="row" style="margin:0"><label>Время</label><input type="time" id="dTime" value="${x.time || ''}"></div></div>
    <div class="qd">${[['0', 'Сегодня'], ['1', 'Завтра'], ['7', '+ неделя'], ['none', 'Без даты']].map(([v, n]) => `<button data-qd="${v}">${n}</button>`).join('')}</div>
    <div class="row"><label>Приоритет</label><div class="prio">${[[0, 'Нет'], [3, 'Низкий'], [2, 'Средний'], [1, 'Высокий']].map(([p, n]) => `<button data-p="${p}" class="${x.prio === p ? 'on' : ''}">${n}</button>`).join('')}</div></div>
    ${x.time ? `<div class="row"><label>Длительность</label><select id="dDur">${[15, 30, 45, 60, 90, 120, 180, 240, 480].map(m => `<option value="${m}" ${(x.dur || 60) === m ? 'selected' : ''}>${m < 60 ? m + ' мин' : (m / 60) + ' ч'}</option>`).join('')}</select></div>` : ''}
    ${repeatUI(x)}
    <div class="row"><label>Напоминания ${x.time ? '' : '<small>(без времени — от 9:00)</small>'}</label><div class="chips">${REMIND_OPTS.map(([v, n]) => `<button data-rem="${v}" class="${getReminds(x).includes(v) ? 'on' : ''}">${n}</button>`).join('')}</div></div>
    <div class="row"><label>Список</label><select id="dList">${state.lists.map(l => `<option value="${l.id}" ${l.id === x.listId ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></div>
    <div class="row"><label>Теги</label><input id="dTags" placeholder="напр. спорт, учёба" value="${esc((x.tags || []).join(', '))}"></div>
    <div class="row"><label>Подзадачи</label>
      ${x.subs.map(s => `<div class="sub ${s.done ? 'done' : ''}"><input type="checkbox" data-sc="${s.id}" ${s.done ? 'checked' : ''}><input type="text" data-st="${s.id}" value="${esc(s.t)}"><button class="x" data-sx="${s.id}">✕</button></div>`).join('')}
      <input id="dSub" placeholder="+ Добавить подзадачу"></div>
    <div class="row"><label>Заметки</label><textarea id="dNotes" placeholder="Описание…">${esc(x.notes)}</textarea></div>
    <div class="actions"><button class="btn danger" id="dDel">Удалить</button></div>`;
}

function render() {
  renderSide();
  $('#title').textContent = titleText();
  const extra = EXTRA.includes(view) && !query;
  $('#quick').hidden = extra;
  renderCal();
  if (extra) $('#tasks').innerHTML = ''; else renderTasks();
  renderTimeline();
  renderExtra();
  renderDetail();
}
const touch = () => { save(); render(); };
// Update list/sidebar without destroying the focused detail inputs
const touchSoft = () => { save(); renderSide(); if (!EXTRA.includes(view) || query) renderTasks(); else renderExtra(); renderCal(); renderTimeline(); };

// ---------- quick add parsing ----------
function parseQuick(text) {
  let title = text, date = null, time = null, prio = 0, listId = null; const tags = [];
  title = title.replace(/(^|\s)#([^\s#!]+)/g, (m, sp, name) => {
    const l = state.lists.find(l => l.name.toLowerCase() === name.toLowerCase());
    if (l) { listId = l.id; return sp; }
    const tg = name.toLowerCase(); if (!tags.includes(tg)) tags.push(tg); return sp;
  });
  title = title.replace(/(^|\s)!([1-3])(?=\s|$)/, (m, sp, p) => { prio = +p; return sp; });
  // time: "в 15:00", "в 7.30" or "15:00" (a bare "3.12" is a date, not a time)
  const tm = (m, sp, h, mi) => { if (+h < 24 && +mi < 60) { time = `${pad(h)}:${mi}`; return sp; } return m; };
  title = title.replace(/(^|\s)(?:в|at|сағат)\s+(\d{1,2})[:.](\d{2})(?=\s|$)/i, tm);
  if (!time) title = title.replace(/(^|\s)(\d{1,2}):(\d{2})(?=\s|$)/, tm);
  const rel = [[/(^|\s)(?:послезавтра|бүрсігүні|day after tomorrow)(?=\s|$)/i, 2], [/(^|\s)(?:завтра|ертең|tomorrow)(?=\s|$)/i, 1], [/(^|\s)(?:сегодня|бүгін|today)(?=\s|$)/i, 0]];
  for (const [re, n] of rel) if (re.test(title)) { date = ymd(addDays(new Date(), n)); title = title.replace(re, '$1'); break; }
  if (!date) {
    const dm = title.match(/(^|\s)(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?(?=\s|$)/);
    if (dm && +dm[2] <= 31 && +dm[3] <= 12) {
      const now = new Date(); let y = dm[4] ? +dm[4] : now.getFullYear(), d = new Date(y, +dm[3] - 1, +dm[2]);
      if (!dm[4] && ymd(d) < today()) d = new Date(y + 1, +dm[3] - 1, +dm[2]);
      date = ymd(d); title = title.replace(dm[0], dm[1]);
    }
  }
  if (!date) {
    const days = ['воскресенье', 'понедельник', 'вторник', 'среду|среда', 'четверг', 'пятницу|пятница', 'субботу|суббота'];
    for (let i = 0; i < 7; i++) {
      const re = new RegExp(`(^|\\s)(?:в\\s+)?(?:${days[i]})(?=\\s|$)`, 'i');
      if (re.test(title)) { let n = (i - new Date().getDay() + 7) % 7 || 7; date = ymd(addDays(new Date(), n)); title = title.replace(re, '$1'); break; }
    }
  }
  title = title.replace(/\s+/g, ' ').trim();
  let repeat = '';
  for (const [re, v] of [[/(^|\s)(?:каждый\s+день|күн\s+сайын|every\s+day|daily)(?=\s|$)/i, 'daily'], [/(^|\s)(?:апта\s+сайын|every\s+week|weekly)(?=\s|$)/i, 'weekly'], [/(^|\s)по\s+будням(?=\s|$)/i, 'weekdays'], [/(^|\s)каждую\s+неделю(?=\s|$)/i, 'weekly'], [/(^|\s)каждый\s+месяц(?=\s|$)/i, 'monthly'], [/(^|\s)каждый\s+год(?=\s|$)/i, 'yearly']])
    if (re.test(title)) { repeat = v; title = title.replace(re, '$1').replace(/\s+/g, ' ').trim(); break; }
  return { title, date, time, prio, listId, tags, repeat };
}

function addTask(text) {
  const p = parseQuick(text);
  if (!p.title) return;
  let listId = p.listId || (view.startsWith('list:') ? view.slice(5) : 'inbox');
  let date = p.date;
  if (!date) { if (view === 'today') date = today(); else if (view === 'tomorrow') date = ymd(addDays(new Date(), 1)); else if (view === 'calendar') date = calDay; }
  const tags = [...p.tags]; if (view.startsWith('tag:') && !tags.includes(view.slice(4))) tags.push(view.slice(4));
  if (p.repeat && !date) date = today();
  const x = { id: uid(), title: p.title, notes: '', date, time: p.time, prio: p.prio, listId, tags, repeat: p.repeat, done: false, doneAt: null, subs: [], created: Date.now() };
  state.tasks.push(x);
  touch();
}

// ---------- events ----------
document.addEventListener('click', e => {
  const t = e.target;
  const nav = t.closest('[data-view]');
  if (nav) { view = nav.dataset.view; query = ''; $('#search').value = ''; selId = null; document.body.classList.remove('menu'); return render(); }
  if (t.id === 'moveOver') { const td = today(), moved = state.tasks.filter(x => !x.done && x.date && x.date < td); const prev = moved.map(x => [x, x.date]); moved.forEach(x => x.date = td); touch(); undoToast(`Перенесено на сегодня: ${moved.length}`, () => { prev.forEach(([x, d]) => x.date = d); touch(); }); return; }
  if (t.id === 'foldDone') { showDone = !showDone; return renderTasks(); }
  if (t.id === 'planDay') { planOpen = !planOpen; return renderTasks(); }
  const tt = t.closest('[data-totoday]'); if (tt) { const x = task(tt.dataset.totoday); if (x) { x.date = today(); touch(); } return; }
  if (t.closest('#fab')) { const i = $('#quickInput'); $('#content').scrollTo({ top: 0, behavior: 'smooth' }); i.focus(); return; }
  if (swiped) { swiped = false; return; }
  const chk = t.closest('[data-chk]');
  if (chk) { toggle(chk.dataset.chk); return; }
  const row = t.closest('.task');
  if (row && row.dataset.id) { selId = row.dataset.id; return render(); }
  const day = t.closest('[data-day]');
  if (day) { calDay = day.dataset.day; return render(); }
  const cal = t.closest('[data-cal]');
  if (cal) { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + +cal.dataset.cal, 1); return render(); }
  if (t.id === 'menu') document.body.classList.add('menu');
  if (t.id === 'scrim') document.body.classList.remove('menu');
  if (t.id === 'addList') {
    const name = prompt('Название списка'); if (name && name.trim()) { state.lists.push({ id: uid(), name: name.trim(), color: COLORS[state.lists.length % COLORS.length] }); touch(); }
  }
  const x = task(selId);
  if (!x) return;
  if (t.id === 'dClose') { selId = null; render(); }
  if (t.id === 'dDone') toggle(x.id);
  if (t.id === 'dDel') removeTask(x.id);
  if (t.dataset.rem !== undefined) { const v = t.dataset.rem, cur = getReminds(x); x.reminds = cur.includes(v) ? cur.filter(r => r !== v) : [...cur, v].sort((a, b) => a - b); x.remind = ''; touch(); if (x.reminds.length) askNotify(); }
  if (t.dataset.wdt !== undefined) { const d = +t.dataset.wdt; let days = (x.repeat || '').startsWith('wd:') ? x.repeat.slice(3).split(',').filter(Boolean).map(Number) : []; if (days.includes(d) && days.length === 1) return toast('Нужен хотя бы один день'); days = days.includes(d) ? days.filter(v => v !== d) : [...days, d]; x.repeat = 'wd:' + days.join(','); touch(); }
  if (t.id === 'dFocus') { pomo.taskId = x.id; pomo.phase = 'work'; pomo.left = pomo.work * 60; pomo.endsAt = Date.now() + pomo.left * 1000; pomo.running = true; askNotify(); pomoSave(); syncSound(); selId = null; view = 'focus'; render(); pomoTick(); return; }
  if (t.dataset.qd !== undefined) { x.date = t.dataset.qd === 'none' ? null : ymd(addDays(new Date(), +t.dataset.qd)); touch(); }
  if (t.dataset.p !== undefined) { x.prio = +t.dataset.p; touch(); }
  if (t.dataset.sx) { x.subs = x.subs.filter(s => s.id !== t.dataset.sx); touch(); }
});

document.addEventListener('contextmenu', e => {
  if (e.target.closest('#timeline')) { e.preventDefault(); return; }
  const b = e.target.closest('[data-lid]');
  if (!b || b.dataset.lid === 'inbox') return;
  e.preventDefault();
  const l = list(b.dataset.lid);
  const n = prompt('Переименовать список (пусто — удалить)', l.name);
  if (n === null) return;
  if (!n.trim()) { if (confirm(`Удалить список «${l.name}» и его задачи?`)) { state.tasks.filter(t => t.listId === l.id).forEach(t => { state.dead[t.id] = Date.now(); toTrash(t); }); state.dead[l.id] = Date.now(); state.tasks = state.tasks.filter(t => t.listId !== l.id); state.lists = state.lists.filter(x => x !== l); if (view === 'list:' + l.id) view = 'today'; selId = null; touch(); } }
  else { l.name = n.trim(); touch(); }
});
// long-press for touch: rename/delete list
let lp; document.addEventListener('touchstart', e => { const b = e.target.closest('[data-lid]'); if (b) lp = setTimeout(() => b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })), 600); });
['touchend', 'touchmove'].forEach(ev => document.addEventListener(ev, () => clearTimeout(lp)));

// repeat rules: daily | weekdays | weekly | monthly | yearly | wd:1,3,5 (days of week, 0 = Sun) | every:N:d|w|m
function nextDate(base, rule) {
  const n = new Date(base);
  if (rule === 'daily') n.setDate(n.getDate() + 1);
  else if (rule === 'weekdays') { do n.setDate(n.getDate() + 1); while ([0, 6].includes(n.getDay())); }
  else if (rule === 'weekly') n.setDate(n.getDate() + 7);
  else if (rule === 'monthly') n.setMonth(n.getMonth() + 1);
  else if (rule === 'yearly') n.setFullYear(n.getFullYear() + 1);
  else if (rule.startsWith('wd:')) { const days = rule.slice(3).split(',').map(Number); if (!days.length || days.some(isNaN)) n.setDate(n.getDate() + 7); else do n.setDate(n.getDate() + 1); while (!days.includes(n.getDay())); }
  else if (rule.startsWith('every:')) { const [, k, u] = rule.split(':'), c = Math.max(1, +k || 1); if (u === 'w') n.setDate(n.getDate() + 7 * c); else if (u === 'm') n.setMonth(n.getMonth() + c); else n.setDate(n.getDate() + c); }
  else n.setDate(n.getDate() + 1);
  return n;
}
const WD_ORDER = [1, 2, 3, 4, 5, 6, 0];
function repeatLabel(r) {
  if (!r) return '';
  const simple = { daily: 'каждый день', weekdays: 'по будням', weekly: 'каждую неделю', monthly: 'каждый месяц', yearly: 'каждый год' };
  if (simple[r]) return simple[r];
  if (r.startsWith('wd:')) return 'по ' + WD_ORDER.filter(d => r.slice(3).split(',').map(Number).includes(d)).map(d => WD[d].toLowerCase()).join(', ');
  if (r.startsWith('every:')) { const [, k, u] = r.split(':'); return `каждые ${k} ${u === 'w' ? 'нед.' : u === 'm' ? 'мес.' : 'дн.'}`; }
  return '';
}
const REMIND_OPTS = [['0', 'В момент'], ['5', '5 мин'], ['10', '10 мин'], ['30', '30 мин'], ['60', '1 час'], ['120', '2 часа'], ['1440', '1 день']];
const remText = r => ({ '5': '5 мин', '10': '10 мин', '30': '30 мин', '60': '1 час', '120': '2 часа', '1440': '1 день' }[r] || r + ' мин');
function getReminds(x) { if (Array.isArray(x.reminds)) return x.reminds; return x.remind !== undefined && x.remind !== null && x.remind !== '' ? [String(x.remind)] : []; }
function repeatUI(x) {
  const r = x.repeat || '', kind = r.startsWith('wd:') ? 'wd' : r.startsWith('every:') ? 'every' : r;
  const opts = [['', 'Нет'], ['daily', 'Каждый день'], ['weekdays', 'По будням'], ['weekly', 'Каждую неделю'], ['monthly', 'Каждый месяц'], ['yearly', 'Каждый год'], ['wd', 'По дням недели…'], ['every', 'Каждые N дней/недель…']];
  let extra = '';
  if (kind === 'wd') { const days = r.slice(3).split(',').map(Number); extra = `<div class="chips wd">${WD_ORDER.map(d => `<button data-wdt="${d}" class="${days.includes(d) ? 'on' : ''}">${WD[d]}</button>`).join('')}</div>`; }
  if (kind === 'every') { const [, k, u] = r.split(':'); extra = `<div class="every">Каждые <input id="dEveryN" type="number" min="1" max="365" value="${esc(k)}"> <select id="dEveryU"><option value="d" ${u === 'd' ? 'selected' : ''}>дней</option><option value="w" ${u === 'w' ? 'selected' : ''}>недель</option><option value="m" ${u === 'm' ? 'selected' : ''}>месяцев</option></select></div>`; }
  return `<div class="row"><label>Повтор</label><select id="dRepeat">${opts.map(([v, n]) => `<option value="${v}" ${kind === v ? 'selected' : ''}>${n}</option>`).join('')}</select>${extra}</div>`;
}
function toggle(id) {
  const x = task(id); if (!x) return;
  let created = null;
  x.done = !x.done; x.doneAt = x.done ? Date.now() : null;
  if (x.done && x.repeat) {
    const n = nextDate(x.date ? parse(x.date) : new Date(), x.repeat);
    const nx = { ...x, id: uid(), date: ymd(n), done: false, doneAt: null, repeat: x.repeat, created: Date.now(), subs: x.subs.map(s => ({ ...s, id: uid(), done: false })) };
    state.tasks.push(nx); created = nx.id;
  }
  touch();
  if (x.done) {
    if (navigator.vibrate) navigator.vibrate(10);
    undoToast(`✓ «${x.title}» выполнено`, () => {
      x.done = false; x.doneAt = null;
      if (created) { state.dead[created] = Date.now(); state.tasks = state.tasks.filter(t => t.id !== created); }
      touch();
    });
  }
}
function removeTask(id) {
  const x = task(id); if (!x) return;
  state.dead[x.id] = Date.now(); state.tasks = state.tasks.filter(y => y.id !== x.id);
  toTrash(x);
  if (selId === x.id) selId = null;
  touch();
  undoToast(`🗑 «${x.title}» удалено`, () => restoreTask('t-' + x.id));
}
function toTrash(x) { state.trash = state.trash.filter(t => t.id !== 't-' + x.id); state.trash.push({ id: 't-' + x.id, task: { ...x }, deletedAt: Date.now() }); }
function restoreTask(tid) {
  const it = state.trash.find(t => t.id === tid); if (!it) return;
  const x = { ...it.task, updated: Date.now() + 1 };
  if (!state.lists.some(l => l.id === x.listId)) x.listId = 'inbox';
  state.tasks = state.tasks.filter(t => t.id !== x.id); state.tasks.push(x);
  state.dead[tid] = Date.now(); state.trash = state.trash.filter(t => t.id !== tid);
  const u = document.getElementById('undo'); if (u) u.className = '';
  touch();
}
let undoT = null;
function undoToast(msg, fn) {
  let el = $('#undo');
  if (!el) { el = document.createElement('div'); el.id = 'undo'; document.body.appendChild(el); }
  el.innerHTML = `<span>${esc(msg)}</span><button>Отменить</button>`;
  el.className = 'show';
  el.querySelector('button').onclick = () => { el.className = ''; clearTimeout(undoT); fn(); };
  clearTimeout(undoT); undoT = setTimeout(() => el.className = '', 5000);
}

document.addEventListener('input', e => {
  const x = task(selId), t = e.target;
  if (t.id === 'search') { query = t.value.trim(); return render(); }
  if (!x) return;
  if (t.id === 'dTitle') { x.title = t.value; touchSoft(); }
  if (t.id === 'dNotes') { x.notes = t.value; save(); }
  if (t.dataset.st) { const s = x.subs.find(s => s.id === t.dataset.st); s.t = t.value; save(); }
});
document.addEventListener('change', e => {
  const x = task(selId), t = e.target;
  if (!x) return;
  if (t.id === 'dDate') { x.date = t.value || null; touch(); }
  if (t.id === 'dTime') { x.time = t.value || null; touch(); }
  if (t.id === 'dDur') { x.dur = +t.value; touch(); }
  if (t.id === 'dRepeat') { const v = t.value; x.repeat = v === 'wd' ? 'wd:' + (x.date ? parse(x.date).getDay() : new Date().getDay()) : v === 'every' ? 'every:2:d' : v; touch(); }
  if (t.id === 'dEveryN' || t.id === 'dEveryU') { x.repeat = `every:${Math.max(1, Math.min(365, +$('#dEveryN').value || 1))}:${$('#dEveryU').value}`; touch(); }
  if (t.id === 'dList') { x.listId = t.value; touch(); }
  if (t.id === 'dTags') { x.tags = [...new Set(t.value.split(/[,\s]+/).map(v => v.replace(/^#/, '').trim().toLowerCase()).filter(Boolean))]; touch(); }
  if (t.dataset.sc) { const s = x.subs.find(s => s.id === t.dataset.sc); s.done = t.checked; touch(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'dSub') {
    const x = task(selId), v = e.target.value.trim();
    if (x && v) { x.subs.push({ id: uid(), t: v, done: false }); touch(); $('#dSub').focus(); }
  }
  if (e.key === 'Enter' && e.target.classList.contains('mx-add')) { addToQuad(e.target.value, +e.target.dataset.q); }
  if (e.key === 'Enter' && e.target.id === 'hbNew') { const v = e.target.value.trim(); if (v) { state.habits.push({ id: uid(), name: v, checks: {}, created: Date.now() }); touch(); $('#hbNew').focus(); } }
  if (e.key === 'Escape') { if (selId) { selId = null; render(); } }
});
$('#quickInput').addEventListener('paste', e => {
  const txt = (e.clipboardData || window.clipboardData)?.getData('text') || '';
  const lines = txt.split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•–—]|\d+[.)]|\[ ?\]|☐|✅|✓)\s*/, '').trim()).filter(Boolean);
  if (lines.length < 2) return;
  e.preventDefault();
  if (!confirm(`Добавить ${lines.length} задач?\n\n` + lines.slice(0, 8).join('\n') + (lines.length > 8 ? '\n…' : ''))) return;
  lines.forEach(addTask);
  toast(`✓ Добавлено задач: ${lines.length}`);
});
$('#quick').addEventListener('submit', e => {
  e.preventDefault();
  const i = $('#quickInput'); addTask(i.value); i.value = ''; i.focus();
});


// ---------- sync ----------
const CFG = 'doer.sync';
const cfg = () => { try { return JSON.parse(localStorage.getItem(CFG)) || {}; } catch (e) { return {}; } };
let syncState = 'off', pushT = null, syncing = false, again = false;
function syncLabel() {
  return { off: '☁ Синхронизация выключена', ok: '☁ Синхронизировано', busy: '☁ Синхронизация…', err: '⚠ Ошибка синхронизации' }[syncState];
}
function baseUrl() { const c = cfg(); return (c.url || (location.protocol.startsWith('http') ? '' : '')).replace(/\/$/, ''); }
function schedulePush() { if (!cfg().key) return; clearTimeout(pushT); pushT = setTimeout(sync, 800); }
function mergeInto(remote) {
  const dead = { ...state.dead };
  for (const k in remote.dead || {}) dead[k] = Math.max(dead[k] || 0, remote.dead[k]);
  const merge = (a, b) => {
    const m = new Map();
    for (const it of [...a, ...b]) { const o = m.get(it.id); if (!o || (it.updated || 0) > (o.updated || 0)) m.set(it.id, it); }
    return [...m.values()].filter(it => (dead[it.id] || 0) < (it.updated || 1));
  };
  const lists = merge(state.lists, remote.lists || []);
  if (!lists.some(l => l.id === 'inbox')) lists.unshift({ id: 'inbox', name: 'Входящие', color: COLORS[0], updated: 1 });
  state = { dead, lists, tasks: merge(state.tasks, remote.tasks || []), habits: merge(state.habits, remote.habits || []), focus: merge(state.focus, remote.focus || []), countdowns: merge(state.countdowns, remote.countdowns || []), templates: merge(state.templates, remote.templates || []), trash: merge(state.trash, remote.trash || []), filters: merge(state.filters, remote.filters || []) };
  if (view.startsWith('list:') && !state.lists.some(l => 'list:' + l.id === view)) view = 'today';
  if (selId && !task(selId)) selId = null;
}
async function remoteExchange(c) {
  if (c.type === 'supabase') {
    const base = c.url.replace(/\/+$/, '') + '/rest/v1/rpc/';
    const h = { 'Content-Type': 'application/json', apikey: c.anon };
    if (c.anon.startsWith('eyJ')) h.Authorization = 'Bearer ' + c.anon;
    const r1 = await fetch(base + 'kunim_pull', { method: 'POST', headers: h, body: JSON.stringify({ k: c.key }) });
    if (!r1.ok) throw new Error('pull ' + r1.status + ' ' + (await r1.text()).slice(0, 200));
    const remote = await r1.json();
    if (remote && typeof remote === 'object') mergeInto(remote);
    const cutoff = Date.now() - 60 * 864e5;
    for (const k in state.dead) if (state.dead[k] < cutoff) delete state.dead[k];
    stamp();
    const r2 = await fetch(base + 'kunim_push', { method: 'POST', headers: h, body: JSON.stringify({ k: c.key, d: { ...state, rem: computeReminders() } }) });
    if (!r2.ok) throw new Error('push ' + r2.status + ' ' + (await r2.text()).slice(0, 200));
    return;
  }
  // own server (server.js)
  const r = await fetch((c.url || '').replace(/\/$/, '') + '/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sync-Key': c.key }, body: JSON.stringify(state) });
  if (!r.ok) throw new Error(r.status);
  mergeInto(await r.json());
}
let syncErr = '';
async function sync() {
  const c = cfg(); if (!c.key) { syncState = 'off'; return renderSide(); }
  if (syncing) { again = true; return; }
  syncing = true; syncState = 'busy'; renderSide();
  try {
    stamp();
    const focus = document.activeElement && document.activeElement.id;
    await remoteExchange(c);
    for (const k in snap) delete snap[k];
    stamp(); save(false);
    syncState = 'ok'; syncErr = ''; lastSync = Date.now();
    const typing = ['dTitle', 'dNotes', 'dSub', 'quickInput', 'search', 'sUrl', 'sAnon', 'sKey', 'hbNew', 'dTags'].includes(focus) || (document.activeElement || {}).dataset?.st || document.activeElement?.classList?.contains('mx-add');
    if (!typing) render(); else { renderSide(); }
  } catch (e) { syncState = 'err'; syncErr = String(e.message || e); renderSide(); if (view === 'settings') renderExtra(); }
  syncing = false;
  if (again) { again = false; schedulePush(); }
}
let lastSync = 0;
$('#syncBtn').addEventListener('click', () => { view = 'settings'; selId = null; document.body.classList.remove('menu'); render(); });
const VAPID_PUBLIC = 'BOgDQ0ftgCavahxOeQmHp778ehM0ufHMacWhjNIEPSU5fFswqZUXgo5mvishRs40vpmy-WtlHqXAM00oKIpO5Hk';
let testRem = null;
// Upcoming reminders for the server to send as push notifications (computed in this device's local time).
function computeReminders() {
  const now = Date.now(), out = [];
  for (const x of state.tasks) {
    if (x.done || !x.date) continue;
    const [h, m] = (x.time || '09:00').split(':').map(Number);
    const d = parse(x.date); d.setHours(h, m, 0, 0);
    for (const r of getReminds(x)) {
      const at = d.getTime() - +r * 60000;
      if (at > now - 10 * 60000 && at < now + 14 * 864e5) out.push({ id: x.id + '-' + r, t: '⏰ ' + x.title, b: (x.time ? `${dateLabel(x.date)} в ${x.time}` : dateLabel(x.date)) + (+r ? ` (через ${remText(r)})` : ''), at });
    }
  }
  for (const h of state.habits) {
    if (!h.remindAt) continue;
    const [hh, mm] = h.remindAt.split(':').map(Number);
    for (let i = 0; i < 7; i++) {
      const d = addDays(new Date(), i); d.setHours(hh, mm, 0, 0);
      if ((h.checks || {})[ymd(d)]) continue;
      const at = d.getTime(); if (at > now - 10 * 60000) out.push({ id: 'h-' + h.id + '-' + ymd(d), t: '🔥 ' + h.name, b: 'Не забудьте отметить привычку', at });
    }
  }
  const dg = digestCfg();
  for (let i = 0; i < 2; i++) {
    const day = ymd(addDays(new Date(), i)), dayTasks = state.tasks.filter(x => x.date === day || (!x.done && x.date && x.date < day && i === 0));
    const open = dayTasks.filter(x => !x.done).sort(cmp);
    if (dg.m) { const [h, m] = dg.m.split(':').map(Number), d = parse(day); d.setHours(h, m, 0, 0); const at = d.getTime();
      if (at > now - 10 * 60000) out.push({ id: 'dg-m-' + day, t: '☀️ ' + (open.length ? `Сегодня задач: ${open.length}` : 'На сегодня задач нет'), b: open.length ? open.slice(0, 4).map(x => (x.time ? x.time + ' ' : '• ') + x.title).join('\n') : 'Хорошего дня! Можно спланировать день в Күнім.', at }); }
    if (dg.e && i === 0) { const [h, m] = dg.e.split(':').map(Number), d = parse(day); d.setHours(h, m, 0, 0); const at = d.getTime(), dn = dayTasks.filter(x => x.done).length, tot = dayTasks.length;
      if (at > now - 10 * 60000 && tot) out.push({ id: 'dg-e-' + day, t: '🌙 ' + `Итоги дня: сделано ${dn} из ${tot}`, b: open.length ? 'Осталось: ' + open.slice(0, 3).map(x => x.title).join(', ') + '. Откройте Күнім, чтобы перенести на завтра.' : 'Всё сделано — отличный день! 🎉', at }); }
  }
  if (testRem) out.push(testRem);
  return out.map(r => ({ ...r, t: tr(r.t), b: tr(r.b) }));
}
const digestCfg = () => { try { return Object.assign({ m: '', e: '' }, JSON.parse(localStorage.getItem('kunim.digest')) || {}); } catch (e) { return { m: '', e: '' }; } };
const pushOn = () => { try { return localStorage.getItem('kunim.push') === '1'; } catch (e) { return false; } };
const b64u = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function sbRpc(fn, body) {
  const c = cfg(), h = { 'Content-Type': 'application/json', apikey: c.anon };
  if (c.anon.startsWith('eyJ')) h.Authorization = 'Bearer ' + c.anon;
  const r = await fetch(c.url.replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers: h, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(fn + ' ' + r.status + ' ' + (await r.text()).slice(0, 200));
}
async function enablePush() {
  const c = cfg();
  if (c.type !== 'supabase' || !c.key) return alert('Сначала включите синхронизацию — уведомления работают через неё.');
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return alert('Здесь уведомления недоступны.\n\nНа айфоне: добавьте Күнім на экран «Домой» (Safari → Поделиться → На экран «Домой») и откройте его оттуда. Нужен iOS 16.4 или новее.');
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return alert('Уведомления запрещены. Разрешите их в настройках телефона: Настройки → Уведомления → Күнім.');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(VAPID_PUBLIC) });
    await sbRpc('kunim_sub', { k: c.key, s: sub.toJSON() });
    localStorage.setItem('kunim.push', '1');
    await sync(); render();
    toast('🔔 Уведомления включены');
  } catch (e) { alert('Не получилось включить уведомления: ' + (e.message || e)); }
}
async function disablePush() {
  try {
    const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
    if (sub) { try { await sbRpc('kunim_unsub', { e: sub.endpoint }); } catch (e) {} await sub.unsubscribe(); }
  } catch (e) {}
  localStorage.removeItem('kunim.push'); render(); toast('Уведомления выключены');
}
async function testPush() {
  testRem = { id: 'test-' + Date.now(), t: '🔔 Проверка уведомлений', b: 'Если вы это видите — всё работает!', at: Date.now() + 60000 };
  await sync();
  toast(syncState === 'ok' ? 'Через 1–2 минуты придёт уведомление. Можно закрыть приложение.' : '⚠ Нет связи — попробуйте позже');
  setTimeout(() => { testRem = null; }, 5 * 60000);
}
const SB_DEFAULT = { url: 'https://aeqozxyznklnyaouojak.supabase.co', anon: 'sb_publishable_MhEDPCJvj6ngU7u1wKlW_A_AAc9OtFf' };
const SQL_TEXT = `-- Күнім: синхронизация. Вставьте целиком в Supabase → SQL Editor → Run.
create table if not exists kunim_sync (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table kunim_sync enable row level security;
revoke all on table kunim_sync from anon, authenticated;

create or replace function kunim_pull(k text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if length(k) < 16 then raise exception 'code too short'; end if;
  return (select data from kunim_sync where id = encode(sha256(convert_to(k, 'UTF8')), 'hex'));
end $$;

create or replace function kunim_push(k text, d jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if length(k) < 16 then raise exception 'code too short'; end if;
  insert into kunim_sync (id, data, updated_at)
  values (encode(sha256(convert_to(k, 'UTF8')), 'hex'), d, now())
  on conflict (id) do update set data = excluded.data, updated_at = now();
end $$;

revoke all on function kunim_pull(text) from public;
revoke all on function kunim_push(text, jsonb) from public;
grant execute on function kunim_pull(text) to anon, authenticated;
grant execute on function kunim_push(text, jsonb) to anon, authenticated;
`;
const randCode = () => { const a = new Uint8Array(18); crypto.getRandomValues(a); return Array.from(a, b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join(''); };
const encodeConn = c => 'KUNIM1:' + btoa(unescape(encodeURIComponent(JSON.stringify({ u: c.url, a: c.anon, k: c.key }))));
function decodeConn(s) { const m = s.trim().match(/KUNIM1:([A-Za-z0-9+/=]+)/); if (!m) return null; const o = JSON.parse(decodeURIComponent(escape(atob(m[1])))); return { type: 'supabase', url: o.u, anon: o.a, key: o.k }; }
function renderSyncSettings() {
  const c = cfg(), on = !!c.key;
  const status = !on ? 'выключена' : syncState === 'ok' ? `✓ работает${lastSync ? ' (' + new Date(lastSync).toTimeString().slice(0, 5) + ')' : ''}` : syncState === 'busy' ? 'синхронизация…' : syncState === 'err' ? '⚠ ошибка' : '…';
  return `<h3 class="sh">Синхронизация между устройствами</h3>
    <p class="hint">Статус: <b>${status}</b>${syncState === 'err' && syncErr ? `<br><small class="err">${esc(syncErr)}</small>` : ''}</p>
    ${on ? `<div class="p-btns" style="justify-content:flex-start">
        <button class="btn primary" id="sNow">↻ Синхронизировать</button>
        <button class="btn" id="sCopy">📋 Код для другого устройства</button>
        <button class="btn danger" id="sOff">Отключить</button></div>
      <h3 class="sh">Уведомления (даже когда приложение закрыто)</h3>
      ${pushOn() ? `<p class="hint">🔔 Включены на этом устройстве.</p><div class="p-btns" style="justify-content:flex-start"><button class="btn" id="pTest">Проверить</button><button class="btn danger" id="pOff">Выключить</button></div>
        <div class="dg"><label><input type="checkbox" id="dgM" ${digestCfg().m ? 'checked' : ''}> ☀️ Утренний обзор дня</label><input type="time" id="dgMt" value="${digestCfg().m || '08:00'}"></div>
        <div class="dg"><label><input type="checkbox" id="dgE" ${digestCfg().e ? 'checked' : ''}> 🌙 Вечерние итоги</label><input type="time" id="dgEt" value="${digestCfg().e || '21:00'}"></div>`
        : `<div class="p-btns" style="justify-content:flex-start"><button class="btn primary" id="pOn">🔔 Включить уведомления</button></div><p class="hint">На айфоне работает, только если Күнім открыт с иконки на экране «Домой» (iOS 16.4+).</p>`}
      <p class="hint">Чтобы подключить телефон или ноутбук: нажмите «Код для другого устройства», отправьте его себе (например в Telegram «Избранное») и на другом устройстве нажмите «Вставить код подключения».</p>`
    : `<div class="p-btns" style="justify-content:flex-start"><button class="btn primary" id="sStart">☁ Включить синхронизацию</button><button class="btn" id="sPaste">📥 Вставить код подключения</button></div>
      <p class="hint"><b>Первое устройство:</b> нажмите «Включить синхронизацию».<br><b>Второе устройство:</b> нажмите «Вставить код подключения» и вставьте код с первого.</p>
      <details class="sb"><summary>Свой сервер Supabase (для опытных)</summary>
        <div class="row"><label>Project URL</label><input id="sUrl" placeholder="https://xxxx.supabase.co" value="${esc(c.url || '')}"></div>
        <div class="row"><label>Publishable / anon key</label><input id="sAnon" placeholder="sb_publishable_… или eyJ…" value="${esc(c.anon || '')}"></div>
        <div class="row"><label>Секретный код (придуман автоматически)</label><input id="sKey" value="${esc(c.key || randCode())}"></div>
        <div class="p-btns" style="justify-content:flex-start"><button class="btn" id="sSql">📋 Скопировать SQL</button><button class="btn primary" id="sOn">Подключить</button></div>
      </details>`}`;
}
async function copyText(t, okMsg) {
  try { await navigator.clipboard.writeText(t); toast(okMsg); } catch (e) { prompt('Скопируйте вручную:', t); }
}
document.addEventListener('click', async e => {
  const id = e.target.id;
  if (id === 'sNow') sync();
  if (id === 'pOn') enablePush();
  if (id === 'pOff') disablePush();
  if (id === 'pTest') testPush();
  if (id === 'sSql') copyText(SQL_TEXT, '✓ SQL скопирован');
  if (id === 'sCopy') copyText(encodeConn(cfg()), '✓ Код скопирован — вставьте его на другом устройстве');
  if (id === 'sOff') { if (confirm('Отключить синхронизацию на этом устройстве? Задачи останутся здесь.')) { localStorage.removeItem(CFG); syncState = 'off'; render(); } }
  if (id === 'sOn') {
    const c = { type: 'supabase', url: $('#sUrl').value.trim(), anon: $('#sAnon').value.trim(), key: $('#sKey').value.trim() };
    if (!/^https?:\/\/.+/.test(c.url)) return alert('Вставьте Project URL (начинается с https://)');
    if (c.anon.length < 20) return alert('Вставьте ключ (publishable или anon key)');
    if (c.key.length < 16) return alert('Секретный код должен быть не короче 16 символов');
    localStorage.setItem(CFG, JSON.stringify(c)); await sync(); render();
    toast(syncState === 'ok' ? '✓ Синхронизация подключена' : '⚠ Не получилось — проверьте данные');
  }
  if (id === 'sStart') {
    localStorage.setItem(CFG, JSON.stringify({ type: 'supabase', url: SB_DEFAULT.url, anon: SB_DEFAULT.anon, key: randCode() + randCode().slice(0, 6) }));
    await sync(); render();
    if (syncState === 'ok') { toast('✓ Синхронизация включена'); copyText(encodeConn(cfg()), '✓ Код для другого устройства скопирован'); }
    else toast('⚠ Не получилось подключиться — проверьте интернет');
  }
  if (id === 'sPaste') {
    const v = prompt('Вставьте код подключения (начинается с KUNIM1:)'); if (!v) return;
    let c; try { c = decodeConn(v); } catch (er) { c = null; }
    if (!c) return alert('Это не похоже на код подключения');
    localStorage.setItem(CFG, JSON.stringify(c)); await sync(); render();
    toast(syncState === 'ok' ? '✓ Устройство подключено, задачи объединены' : '⚠ Не получилось подключиться');
  }
});
window.addEventListener('online', sync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); else if (pushT) { clearTimeout(pushT); pushT = null; sync(); } });
setInterval(() => { if (!document.hidden) sync(); }, 30000);

// ---------- reminders ----------
const FIRED = 'doer.fired';
const fired = new Set(JSON.parse(localStorage.getItem(FIRED) || '[]'));
function askNotify() { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); }
function toast(msg) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; document.body.appendChild(d); setTimeout(() => d.remove(), 8000);
}
async function notify(x) {
  const body = (x.time ? x.time + ' · ' : '') + 'Напоминание';
  toast('⏰ ' + x.title + (x.time ? ' — ' + x.time : ''));
  if (!pushOn() && 'Notification' in window && Notification.permission === 'granted') {
    try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) return reg.showNotification(x.title, { body, tag: x.id, icon: 'icon.svg' }); } catch (e) {}
    new Notification(x.title, { body, tag: x.id });
  }
}
function checkReminders() {
  const now = Date.now(); let changed = false;
  for (const x of state.tasks) {
    if (x.done || !x.date) continue;
    const [h, m] = (x.time || '09:00').split(':').map(Number);
    const d = parse(x.date); d.setHours(h, m, 0, 0);
    for (const r of getReminds(x)) {
      const due = d.getTime() - +r * 60000, key = x.id + '|' + x.date + '|' + (x.time || '') + '|' + r;
      if (now >= due && now - due < 12 * 3600e3 && !fired.has(key)) { fired.add(key); changed = true; notify(x); }
    }
  }
  if (changed) try { localStorage.setItem(FIRED, JSON.stringify([...fired].slice(-300))); } catch (e) {}
}
setInterval(checkReminders, 20000);

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

// ---------- timeline: day / week by hours ----------
const HOUR = 56;
let tlKey = null, drag = null;
let calMode = (() => { try { return localStorage.getItem('doer.calmode') || 'month'; } catch (e) { return 'month'; } })();
const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const W = '(100% - 56px)';
function layout(ev) {
  let cols = [], cluster = [], end = -1;
  const fin = () => cluster.forEach(o => o.n = cols.length);
  for (const o of ev) {
    if (o.s >= end && cluster.length) { fin(); cluster = []; cols = []; }
    let i = cols.findIndex(c => c <= o.s); if (i < 0) { i = cols.length; cols.push(0); }
    cols[i] = o.e; o.col = i; cluster.push(o); end = Math.max(end, o.e);
  }
  fin();
}
function weekDays() { const d = parse(calDay), mon = addDays(d, -((d.getDay() + 6) % 7)); return [...Array(7)].map((_, i) => ymd(addDays(mon, i))); }
const tlDays = () => calMode === 'week' ? weekDays() : calMode === '3day' ? [0, 1, 2].map(i => ymd(addDays(parse(calDay), i))) : [calDay];
function renderTimeline() {
  const box = $('#timeline');
  box.hidden = view !== 'calendar' || !!query || !['week', '3day', 'day'].includes(calMode);
  if (box.hidden) { tlKey = null; return; }
  if (drag) return;
  const days = tlDays(), D = days.length, key = calMode + days[0], t = today();
  const prev = box.querySelector('.tl-scroll');
  const keep = prev && tlKey === key ? prev.scrollTop : null;
  let hours = '', blocks = '', now = '', cols = '';
  for (let h = 0; h < 24; h++) hours += `<div class="tl-h" style="top:${h * HOUR}px"><span>${pad(h)}:00</span></div>`;
  for (let i = 0; i < D; i++) cols += `<div class="tl-col" style="left:calc(52px + ${W} * ${i / D})"></div>`;
  days.forEach((d, di) => {
    const ev = state.tasks.filter(x => x.date === d && x.time).map(x => { const s = toMin(x.time); return { x, s, e: Math.min(1440, s + (x.dur || 60)) }; }).sort((a, b) => a.s - b.s || b.e - a.e);
    layout(ev);
    blocks += ev.map(o => `<div class="tl-ev ${D > 1 ? 'narrow' : ''} ${o.x.done ? 'done' : ''} ${o.x.id === selId ? 'sel' : ''}" data-ev="${o.x.id}" style="top:${o.s / 60 * HOUR}px;height:${Math.max(18, (o.e - o.s) / 60 * HOUR - 2)}px;left:calc(52px + ${W} * ${(di + o.col / o.n) / D});width:calc(${W} / ${D * o.n} - 3px);--c:${list(o.x.listId).color}"><b>${esc(o.x.title || 'Без названия')}</b><span>${o.x.time}–${fromMin(o.e)}</span><i class="rz" data-rz="${o.x.id}"></i></div>`).join('');
    if (d === t) now = `<div class="tl-now" style="top:${nowMin() / 60 * HOUR}px;left:calc(48px + ${W} * ${di / D});width:calc(${W} / ${D} + 4px)"></div>`;
  });
  let head = '';
  const lim = D > 3 ? 2 : 4;
  head = `<div class="tl-days" style="grid-template-columns:52px repeat(${D},minmax(0,1fr))"><div class="tl-allday">весь<br>день</div>${days.map(d => { const dd = parse(d), ad = state.tasks.filter(x => x.date === d && !x.time && !x.done); return `<div class="tl-day ${d === t ? 'today' : ''}"><button data-wday="${d}"><small>${WD[dd.getDay()]}</small><b>${dd.getDate()}</b></button>${ad.slice(0, lim).map(x => `<span class="chip" data-chip="${x.id}" style="--c:${list(x.listId).color}">${esc(x.title)}</span>`).join('')}${ad.length > lim ? `<span class="chip more" data-wday="${d}">+${ad.length - lim}</span>` : ''}</div>`; }).join('')}</div>`;
  const title = `<div class="tl-hint">Зажмите пустое время — новая задача · зажмите задачу — перенести · тяните низ — длительность</div>`;
  box.innerHTML = `${title}<div class="tl-scroll week">${head}<div class="tl-grid" style="height:${24 * HOUR}px">${hours}${cols}${now}${blocks}</div></div>`;
  box.querySelector('.tl-scroll').scrollTop = keep ?? Math.max(0, (days.includes(t) ? nowMin() - 90 : 8 * 60) / 60 * HOUR);
  tlKey = key;
}
const tlMin = (y, grid) => (y - grid.getBoundingClientRect().top) / HOUR * 60;
const snapM = m => Math.max(0, Math.min(1440 - 15, Math.floor(m / 15) * 15));
function dayAt(x, grid) { const r = grid.getBoundingClientRect(), D = tlDays().length; return Math.max(0, Math.min(D - 1, Math.floor((x - r.left - 52) / ((r.width - 56) / D)))); }
const colLeft = di => `calc(52px + ${W} * ${di / tlDays().length})`;
const colWidth = () => `calc(${W} / ${tlDays().length} - 3px)`;
function activate() {
  if (!drag) return;
  drag.active = true;
  if (navigator.vibrate) navigator.vibrate(15);
  if (drag.kind === 'new') {
    drag.el = document.createElement('div'); drag.el.className = 'tl-ghost';
    drag.el.style.left = colLeft(drag.di); drag.el.style.width = colWidth(); drag.el.style.right = 'auto';
    drag.grid.appendChild(drag.el);
    drag.a = drag.start; drag.b = drag.start + 60; paintGhost();
  } else drag.el.classList.add('dragging');
}
function paintGhost() { drag.el.style.top = drag.a / 60 * HOUR + 'px'; drag.el.style.height = (drag.b - drag.a) / 60 * HOUR + 'px'; drag.el.textContent = `${fromMin(drag.a)}–${fromMin(drag.b)}`; }
function createAt(start, dur, date) {
  const x = { id: uid(), title: 'Новая задача', notes: '', date: date || calDay, time: fromMin(start), dur, prio: 0, listId: 'inbox', done: false, doneAt: null, subs: [], created: Date.now(), repeat: '', remind: '' };
  state.tasks.push(x); selId = x.id; touch();
  const i = $('#dTitle'); if (i) { i.focus(); i.select(); }
}
$('#timeline').addEventListener('pointerdown', e => {
  const grid = e.target.closest('.tl-grid'); if (!grid || e.button > 0) return;
  const rz = e.target.closest('[data-rz]'), evEl = e.target.closest('[data-ev]'), m = tlMin(e.clientY, grid);
  drag = { grid, x0: e.clientX, y0: e.clientY, touch: e.pointerType !== 'mouse', active: false, scroll: grid.closest('.tl-scroll'), days: tlDays() };
  if (rz) { drag.kind = 'resize'; drag.task = task(rz.dataset.rz); drag.el = rz.parentElement; activate(); e.preventDefault(); return; }
  if (evEl) { drag.kind = 'move'; drag.task = task(evEl.dataset.ev); drag.el = evEl; drag.off = m - toMin(drag.task.time); drag.di = drag.days.indexOf(drag.task.date); }
  else { drag.kind = 'new'; drag.start = snapM(m); drag.di = dayAt(e.clientX, grid); }
  if (drag.touch) drag.timer = setTimeout(activate, 350); else e.preventDefault();
});
window.addEventListener('pointermove', e => {
  if (!drag) return;
  const dist = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0);
  if (!drag.active) {
    if (drag.touch) { if (dist > 8) { clearTimeout(drag.timer); drag = null; } return; }
    if (dist > 4) activate(); else return;
  }
  e.preventDefault();
  const m = tlMin(e.clientY, drag.grid), t = drag.task;
  if (drag.kind === 'new') { const c = snapM(m); drag.a = Math.min(drag.start, c); drag.b = Math.max(drag.start, c) + 15; paintGhost(); }
  if (drag.kind === 'move') {
    const dur = t.dur || 60;
    drag.ns = Math.max(0, Math.min(1440 - Math.min(dur, 60), Math.round((m - drag.off) / 15) * 15));
    drag.el.style.top = drag.ns / 60 * HOUR + 'px';
    drag.el.querySelector('span').textContent = `${fromMin(drag.ns)}–${fromMin(Math.min(1440, drag.ns + dur))}`;
    if (drag.days.length > 1) { const di = dayAt(e.clientX, drag.grid); if (di !== drag.di) { drag.di = di; drag.nday = drag.days[di]; drag.el.style.left = colLeft(di); drag.el.style.width = colWidth(); } }
  }
  if (drag.kind === 'resize') { const s0 = toMin(t.time); const end = Math.max(s0 + 15, Math.min(1440, Math.round(m / 15) * 15)); drag.nd = end - s0; drag.el.style.height = Math.max(18, drag.nd / 60 * HOUR - 2) + 'px'; drag.el.querySelector('span').textContent = `${t.time}–${fromMin(end)}`; }
  const r = drag.scroll.getBoundingClientRect();
  if (e.clientY < r.top + 30) drag.scroll.scrollTop -= 10; else if (e.clientY > r.bottom - 30) drag.scroll.scrollTop += 10;
}, { passive: false });
function endDrag(e, cancelled) {
  if (!drag) return;
  clearTimeout(drag.timer); const d = drag; drag = null;
  if (cancelled) return render();
  const date = d.days[d.di];
  if (!d.active) {
    if (d.kind === 'move') { selId = d.task.id; render(); }
    else if (d.kind === 'new' && !d.touch) createAt(d.start, 60, date);
    return;
  }
  if (d.kind === 'new') { d.el.remove(); createAt(d.a, d.b - d.a, date); }
  else if (d.kind === 'move' && (d.ns != null || d.nday)) { if (d.ns != null) d.task.time = fromMin(d.ns); if (d.nday) d.task.date = d.nday; touch(); }
  else if (d.kind === 'resize' && d.nd) { d.task.dur = d.nd; touch(); }
  else render();
}
window.addEventListener('pointerup', e => endDrag(e, false));
window.addEventListener('pointercancel', e => endDrag(e, !drag || !drag.active));
document.addEventListener('touchmove', e => { if (drag && drag.active) e.preventDefault(); }, { passive: false });
setInterval(() => { if (view === 'calendar' && !drag) renderTimeline(); }, 60000);
document.addEventListener('click', e => {
  const cm = e.target.closest('[data-cmode]');
  if (cm) { calMode = cm.dataset.cmode; try { localStorage.setItem('doer.calmode', calMode); } catch (er) {} return render(); }
  const wk = e.target.closest('[data-wk]');
  if (wk) { calDay = ymd(addDays(parse(calDay), 7 * +wk.dataset.wk)); const d = parse(calDay); calMonth = new Date(d.getFullYear(), d.getMonth(), 1); return render(); }
  const wd = e.target.closest('[data-wday]');
  if (wd) { calDay = wd.dataset.wday; calMode = 'day'; try { localStorage.setItem('doer.calmode', 'day'); } catch (er) {} const d = parse(calDay); calMonth = new Date(d.getFullYear(), d.getMonth(), 1); return render(); }
  const ch = e.target.closest('[data-chip]');
  if (ch) { selId = ch.dataset.chip; render(); }
});


// ---------- premium: matrix, pomodoro, habits ----------
const EXTRA = ['matrix', 'focus', 'habits', 'stats', 'settings', 'countdown', 'trash', 'filters'];
const QUADS = [[1, 'Срочно и важно', '#e5484d'], [2, 'Важно, не срочно', '#f5a524'], [3, 'Срочно, не важно', '#4772fa'], [0, 'Не срочно и не важно', '#30a46c']];
function addToQuad(text, prio) {
  const p = parseQuick(text); if (!p.title) return;
  state.tasks.push({ id: uid(), title: p.title, notes: '', date: p.date, time: p.time, prio, listId: p.listId || 'inbox', done: false, doneAt: null, subs: [], created: Date.now(), repeat: '', remind: '' });
  touch(); const i = document.querySelector(`.mx-add[data-q="${prio}"]`); if (i) i.focus();
}
function renderMatrix() {
  const open = state.tasks.filter(x => !x.done).sort(cmp);
  return `<div class="mx">${QUADS.map(([p, n, c]) => { const items = open.filter(x => (x.prio || 0) === p); return `<div class="mxq" data-q="${p}" style="--c:${c}"><h4>${n}<span>${items.length || ''}</span></h4><div class="mxl">${items.map(taskRow).join('').replace(/class="task /g, 'draggable="true" class="task ')}</div><input class="mx-add" data-q="${p}" placeholder="+ Добавить"></div>`; }).join('')}</div>
    <p class="hint">Квадрат зависит от приоритета задачи: высокий → «Срочно и важно», средний → «Важно», низкий → «Срочно, не важно». На компьютере задачи можно перетаскивать между квадратами.</p>`;
}
document.addEventListener('dragstart', e => { const r = e.target.closest('.mxq .task'); if (r) e.dataTransfer.setData('text/plain', r.dataset.id); });
document.addEventListener('dragover', e => { if (e.target.closest('.mxq')) e.preventDefault(); });
document.addEventListener('drop', e => { const q = e.target.closest('.mxq'); if (!q) return; e.preventDefault(); const x = task(e.dataTransfer.getData('text/plain')); if (x) { x.prio = +q.dataset.q; touch(); } });

// Pomodoro
const PKEY = 'doer.pomo';
const pomo = Object.assign({ phase: 'work', running: false, endsAt: 0, left: 25 * 60, count: 0, taskId: '', work: 25 }, (() => { try { return JSON.parse(localStorage.getItem(PKEY)) || {}; } catch (e) { return {}; } })());
const pomoSave = () => { try { localStorage.setItem(PKEY, JSON.stringify(pomo)); } catch (e) {} };
const phaseMin = ph => ph === 'work' ? pomo.work : ph === 'short' ? 5 : 15;
const pomoLeft = () => pomo.running ? Math.max(0, Math.round((pomo.endsAt - Date.now()) / 1000)) : pomo.left;
const fmtSec = s => `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
const PHASE = { work: 'Фокус', short: 'Перерыв', long: 'Долгий перерыв' };
function alarm(title, body) {
  toast('🍅 ' + title);
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  if ('Notification' in window && Notification.permission === 'granted') {
    navigator.serviceWorker?.getRegistration().then(r => r ? r.showNotification(title, { body, icon: 'icon.svg' }) : new Notification(title, { body })).catch(() => {});
  }
}
// ---- background sounds for focus (generated, no files) ----
const SOUNDS = [['', 'Без звука'], ['rain', '🌧 Дождь'], ['ocean', '🌊 Океан'], ['brown', '🌫 Мягкий шум'], ['white', '📻 Белый шум']];
let actx = null, snd = null;
function stopSound() { if (snd) { try { snd.src.stop(); snd.lfo && snd.lfo.stop(); } catch (e) {} snd = null; } }
function syncSound(preview) {
  stopSound();
  const kind = pomo.sound || '';
  if (!kind || !(pomo.running || preview) || pomo.phase !== 'work' && !preview) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume();
    const sr = actx.sampleRate, len = sr * 6, buf = actx.createBuffer(1, len, sr), d = buf.getChannelData(0);
    let last = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w * 0.25;
      else if (kind === 'rain') { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.06 + (Math.random() < 0.0004 ? (Math.random() - 0.5) * 0.6 : 0); }
      else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
    }
    const src = actx.createBufferSource(); src.buffer = buf; src.loop = true;
    const gain = actx.createGain(); gain.gain.value = kind === 'white' ? 0.35 : 0.8;
    let lfo = null;
    if (kind === 'ocean') { lfo = actx.createOscillator(); lfo.frequency.value = 0.09; const lg = actx.createGain(); lg.gain.value = 0.45; lfo.connect(lg).connect(gain.gain); lfo.start(); }
    let node = src;
    if (kind === 'rain') { const hp = actx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 400; node.connect(hp); node = hp; }
    node.connect(gain).connect(actx.destination); src.start();
    snd = { src, lfo };
    if (preview && !pomo.running) setTimeout(() => { if (!pomo.running) stopSound(); }, 2500);
  } catch (e) {}
}
function pomoFinish() {
  if (pomo.phase === 'work') {
    const mins = pomo.work;
    state.focus.push({ id: uid(), start: pomo.endsAt - mins * 60000, mins, taskId: pomo.taskId, created: Date.now() });
    pomo.count++; pomo.phase = pomo.count % 4 === 0 ? 'long' : 'short';
    alarm('Помидор готов!', 'Время отдохнуть');
  } else { pomo.phase = 'work'; alarm('Перерыв окончен', 'Пора за работу'); }
  pomo.running = false; pomo.left = phaseMin(pomo.phase) * 60; stopSound();
  pomoSave(); save(); render();
}
function pomoTick() {
  if (pomo.running && Date.now() >= pomo.endsAt) return pomoFinish();
  const el = $('#pTime');
  if (el) { const l = pomoLeft(), tot = phaseMin(pomo.phase) * 60; el.textContent = fmtSec(l); const ring = $('#pRing'); if (ring) ring.style.strokeDashoffset = (1 - l / tot) * 691; }
  document.title = pomo.running ? `${fmtSec(pomoLeft())} · ${tr(PHASE[pomo.phase])}` : tr('Күнім — планировщик дня');
}
setInterval(pomoTick, 1000);
function renderFocus() {
  const l = pomoLeft(), tot = phaseMin(pomo.phase) * 60, t = today();
  const opts = state.tasks.filter(x => !x.done && (!x.date || x.date <= ymd(addDays(new Date(), 1)))).sort(cmp);
  const dayMins = d => state.focus.filter(f => ymd(new Date(f.start)) === d).reduce((a, f) => a + f.mins, 0);
  const days = [...Array(7)].map((_, i) => ymd(addDays(new Date(), i - 6)));
  const mx = Math.max(25, ...days.map(dayMins));
  const todayF = state.focus.filter(f => ymd(new Date(f.start)) === t).sort((a, b) => b.start - a.start);
  const agg = {};
  for (const f of state.focus.filter(f => ymd(new Date(f.start)) >= days[0])) { const k = task(f.taskId)?.title || 'Без задачи'; agg[k] = (agg[k] || 0) + f.mins; }
  const byTask = Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return `<div class="pomo ${pomo.phase}">
    <div class="p-phase">${['work', 'short', 'long'].map(p => `<button data-ph="${p}" class="${pomo.phase === p ? 'on' : ''}">${PHASE[p]}</button>`).join('')}</div>
    <div class="p-clock"><svg viewBox="0 0 240 240"><circle cx="120" cy="120" r="110" class="p-bg"/><circle id="pRing" cx="120" cy="120" r="110" class="p-fg" style="stroke-dashoffset:${(1 - l / tot) * 691}"/></svg><div id="pTime">${fmtSec(l)}</div></div>
    <div class="p-btns"><button class="btn primary" data-pomo="toggle">${pomo.running ? '⏸ Пауза' : '▶ Старт'}</button><button class="btn" data-pomo="reset">↺ Сброс</button><button class="btn" data-pomo="skip">⏭ Пропустить</button></div>
    <div class="p-row"><label>Задача</label><select id="pTask"><option value="">— без задачи —</option>${opts.map(x => `<option value="${x.id}" ${x.id === pomo.taskId ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>
    <label>Звук</label><select id="pSound">${SOUNDS.map(([v, n]) => `<option value="${v}" ${(pomo.sound || '') === v ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label>Длина</label><select id="pLen">${[15, 25, 30, 45, 50, 60].map(m => `<option ${m === pomo.work ? 'selected' : ''}>${m}</option>`).join('')}</select> мин</div>
  </div>
  <div class="stats">
    <div class="st"><b>${todayF.length}</b><span>помидоров сегодня</span></div>
    <div class="st"><b>${dayMins(t)}</b><span>минут фокуса сегодня</span></div>
    <div class="st"><b>${days.reduce((a, d) => a + dayMins(d), 0)}</b><span>минут за 7 дней</span></div>
  </div>
  <div class="bars">${days.map(d => `<div class="bar"><i style="height:${dayMins(d) / mx * 100}%"></i><small>${WD[parse(d).getDay()]}</small><em>${dayMins(d) || ''}</em></div>`).join('')}</div>
  ${byTask.length ? `<h3 class="sh">На что ушло время (7 дней)</h3><div class="lists-st">${byTask.map(([name, mins]) => `<div class="ls"><span class="ln" data-nt>${esc(name)}</span><span class="lp"><i style="width:${mins / byTask[0][1] * 100}%;background:var(--danger)"></i></span><span class="lc">${mins} мин</span></div>`).join('')}</div>` : ''}
  ${todayF.length ? `<div class="group"><h3>Сегодня</h3>${todayF.map(f => `<div class="task"><span>🍅</span><span class="t">${esc(task(f.taskId)?.title || 'Фокус')}</span><span class="meta">${new Date(f.start).toTimeString().slice(0, 5)} · ${f.mins} мин</span></div>`).join('')}</div>` : ''}`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pomo]'), ph = e.target.closest('[data-ph]');
  if (ph && !pomo.running) { pomo.phase = ph.dataset.ph; pomo.left = phaseMin(pomo.phase) * 60; pomoSave(); render(); }
  if (!b) return;
  const a = b.dataset.pomo;
  if (a === 'toggle') {
    if (pomo.running) { pomo.left = pomoLeft(); pomo.running = false; }
    else { askNotify(); pomo.endsAt = Date.now() + pomo.left * 1000; pomo.running = true; }
    syncSound();
  }
  if (a === 'reset') { pomo.running = false; pomo.left = phaseMin(pomo.phase) * 60; syncSound(); }
  if (a === 'skip') { stopSound(); pomo.running = false; pomo.phase = pomo.phase === 'work' ? 'short' : 'work'; pomo.left = phaseMin(pomo.phase) * 60; }
  pomoSave(); render(); pomoTick();
});
document.addEventListener('change', e => {
  if (['dgM', 'dgMt', 'dgE', 'dgEt'].includes(e.target.id)) {
    const c = { m: $('#dgM').checked ? ($('#dgMt').value || '08:00') : '', e: $('#dgE').checked ? ($('#dgEt').value || '21:00') : '' };
    localStorage.setItem('kunim.digest', JSON.stringify(c)); sync(); toast('✓ Сохранено');
  }
  if (e.target.id === 'pTask') { pomo.taskId = e.target.value; pomoSave(); }
  if (e.target.id === 'pSound') { pomo.sound = e.target.value; pomoSave(); syncSound(true); }
  if (e.target.id === 'pLen') { pomo.work = +e.target.value; if (!pomo.running && pomo.phase === 'work') pomo.left = pomo.work * 60; pomoSave(); render(); }
});

// Habits
const weekStart = d => addDays(d, -((d.getDay() + 6) % 7));
function weekCount(h, d) { const s = weekStart(d), c = h.checks || {}; let n = 0; for (let i = 0; i < 7; i++) if (c[ymd(addDays(s, i))]) n++; return n; }
function weekStreak(h) { const g = h.goal || 7; let d = new Date(), n = 0; if (weekCount(h, d) < g) d = addDays(d, -7); while (weekCount(h, d) >= g) { n++; d = addDays(d, -7); } return n; }
let hbOpen = new Set();
function streak(h) {
  const c = h.checks || {}; let d = new Date(), n = 0;
  if (!c[ymd(d)]) d = addDays(d, -1);
  while (c[ymd(d)]) { n++; d = addDays(d, -1); }
  return n;
}
function heatmap(h) {
  const start = addDays(weekStart(new Date()), -7 * 11), c = h.checks || {}, t = today();
  let cells = '';
  for (let i = 0; i < 84; i++) { const d = ymd(addDays(start, i)); cells += `<button class="hm ${c[d] ? 'on' : ''} ${d > t ? 'fut' : ''} ${d === t ? 'now' : ''}" ${d <= t ? `data-hb="${h.id}" data-d="${d}"` : 'disabled'} title="${d}"></button>`; }
  const months = [...new Set([0, 4, 8].map(w => MONTHS[addDays(start, w * 7).getMonth()].slice(0, 3)))].join(' · ');
  return `<div class="hm-wrap"><div class="hm-days">${['Пн', '', 'Ср', '', 'Пт', '', 'Вс'].map(x => `<span>${x}</span>`).join('')}</div><div class="hm-grid">${cells}</div></div><div class="hint" style="margin:6px 0 0">12 недель: ${months} — нажмите на клетку, чтобы отметить прошедший день</div>`;
}
function renderHabits() {
  const days = [...Array(7)].map((_, i) => ymd(addDays(new Date(), i - 6))), t = today();
  const done = state.habits.filter(h => (h.checks || {})[t]).length;
  return `<input id="hbNew" class="hb-new" placeholder="+ Новая привычка">
    ${state.habits.length ? `<p class="hint">Сегодня: ${done} из ${state.habits.length} ✓</p>` : ''}
    ${state.habits.map(h => `<div class="hb">
      <div class="hb-top"><button class="hb-name" data-hbedit="${h.id}">${esc(h.name)}</button><button class="hb-bell" data-hbrem="${h.id}" title="Напоминание">${h.remindAt ? '🔔 ' + h.remindAt : '🔕'}</button>${(h.goal || 7) < 7 ? `<span class="hb-streak" title="Недель подряд с выполненной целью">🔥 ${weekStreak(h)} нед.</span>` : `<span class="hb-streak" title="Дней подряд">🔥 ${streak(h)}</span>`}</div>
      <div class="hb-sub"><button class="hb-goal" data-hbgoal="${h.id}">🎯 ${(h.goal || 7) === 7 ? 'каждый день' : (h.goal) + ' р. в неделю'}</button><span class="${weekCount(h, new Date()) >= (h.goal || 7) ? 'ok' : ''}">на этой неделе ${weekCount(h, new Date())}/${h.goal || 7}${weekCount(h, new Date()) >= (h.goal || 7) ? ' ✓' : ''}</span><span class="hb-total">всего ${Object.keys(h.checks || {}).length}</span><button class="hb-hist" data-hbhist="${h.id}">${hbOpen.has(h.id) ? '▾' : '▸'} История</button></div>
      <div class="hb-week">${days.map(d => `<button class="hb-d ${(h.checks || {})[d] ? 'on' : ''} ${d === t ? 'now' : ''}" data-hb="${h.id}" data-d="${d}"><small>${WD[parse(d).getDay()]}</small><b>${(h.checks || {})[d] ? '✓' : parse(d).getDate()}</b></button>`).join('')}</div>
      ${hbOpen.has(h.id) ? heatmap(h) : ''}
    </div>`).join('') || '<div class="empty">Добавьте первую привычку выше 👆<br>Отмечайте её каждый день и копите серию 🔥</div>'}
    ${state.habits.length ? '<p class="hint">Нажмите на название, чтобы переименовать или удалить.</p>' : ''}`;
}
document.addEventListener('click', e => {
  const d = e.target.closest('[data-hb]');
  if (d) { const h = state.habits.find(h => h.id === d.dataset.hb); h.checks = { ...(h.checks || {}) }; if (h.checks[d.dataset.d]) delete h.checks[d.dataset.d]; else { h.checks[d.dataset.d] = 1; if (navigator.vibrate) navigator.vibrate(10); } touch(); }
  const hr = e.target.closest('[data-hbrem]');
  if (hr) {
    const h = state.habits.find(h => h.id === hr.dataset.hbrem);
    const v = prompt('Во сколько напоминать? (например 12:00). Пусто — без напоминания', h.remindAt || '');
    if (v === null) return;
    const m = v.trim().match(/^(\d{1,2})[:.](\d{2})$/);
    if (v.trim() && !m) return alert('Напишите время так: 12:00');
    h.remindAt = m ? `${pad(+m[1])}:${m[2]}` : ''; touch();
    if (h.remindAt && !pushOn()) toast('Чтобы напоминания приходили, включите уведомления в Настройках');
  }
  const hg = e.target.closest('[data-hbgoal]');
  if (hg) {
    const h = state.habits.find(h => h.id === hg.dataset.hbgoal);
    const v = prompt('Сколько раз в неделю? (1–7, 7 = каждый день)', h.goal || 7); if (v === null) return;
    const n = Math.round(+v); if (!(n >= 1 && n <= 7)) return alert('Напишите число от 1 до 7');
    h.goal = n; touch();
  }
  const hh = e.target.closest('[data-hbhist]');
  if (hh) { const id = hh.dataset.hbhist; hbOpen.has(id) ? hbOpen.delete(id) : hbOpen.add(id); renderExtra(); }
  const ed = e.target.closest('[data-hbedit]');
  if (ed) {
    const h = state.habits.find(h => h.id === ed.dataset.hbedit);
    const n = prompt('Название привычки (пусто — удалить)', h.name); if (n === null) return;
    if (!n.trim()) { if (confirm(`Удалить привычку «${h.name}»?`)) { state.dead[h.id] = Date.now(); state.habits = state.habits.filter(x => x !== h); touch(); } }
    else { h.name = n.trim(); touch(); }
  }
});

// Statistics
function renderStats() {
  const t = today(), done = state.tasks.filter(x => x.done && x.doneAt), open = state.tasks.filter(x => !x.done);
  const dayDone = d => done.filter(x => ymd(new Date(x.doneAt)) === d).length;
  const days = [...Array(14)].map((_, i) => ymd(addDays(new Date(), i - 13)));
  const mx = Math.max(1, ...days.map(dayDone));
  const week = days.slice(7), weekDone = week.reduce((a, d) => a + dayDone(d), 0);
  const planned = state.tasks.filter(x => x.date && x.date >= week[0] && x.date <= t);
  const rate = planned.length ? Math.round(planned.filter(x => x.done).length / planned.length * 100) : 0;
  const focusWeek = state.focus.filter(f => ymd(new Date(f.start)) >= week[0]).reduce((a, f) => a + f.mins, 0);
  const best = state.habits.reduce((a, h) => Math.max(a, streak(h)), 0);
  const card = (v, n) => `<div class="st"><b>${v}</b><span>${n}</span></div>`;
  return `<div class="stats s4">${card(dayDone(t), 'выполнено сегодня')}${card(weekDone, 'за 7 дней')}${card(rate + '%', 'план недели выполнен')}${card(open.filter(x => x.date && x.date < t).length, 'просрочено')}</div>
    <h3 class="sh">Выполнено по дням (2 недели)</h3>
    <div class="bars acc">${days.map(d => `<div class="bar"><i style="height:${dayDone(d) / mx * 100}%"></i><small>${parse(d).getDate()}</small><em>${dayDone(d) || ''}</em></div>`).join('')}</div>
    <h3 class="sh">По спискам</h3>
    <div class="lists-st">${state.lists.map(l => { const all = state.tasks.filter(x => x.listId === l.id), dn = all.filter(x => x.done).length; return `<div class="ls"><span class="dot" style="background:${l.color}"></span><span class="ln">${esc(l.name)}</span><span class="lp"><i style="width:${all.length ? dn / all.length * 100 : 0}%;background:${l.color}"></i></span><span class="lc">${dn}/${all.length}</span></div>`; }).join('')}</div>
    <div class="stats">${card(done.length, 'всего выполнено')}${card(focusWeek, 'минут фокуса за неделю')}${card('🔥 ' + best, 'лучшая серия привычек')}</div>`;
}

// Settings: theme + backup
const TKEY = 'doer.theme';
const ACCENTS = ['#4772fa', '#e5484d', '#30a46c', '#8e4ec6', '#f76b15', '#e93d82', '#0091b2', '#64748b'];
let theme = Object.assign({ mode: 'auto', accent: '#4772fa' }, (() => { try { return JSON.parse(localStorage.getItem(TKEY)) || {}; } catch (e) { return {}; } })());
function applyTheme() {
  const r = document.documentElement;
  if (theme.mode === 'auto') r.removeAttribute('data-theme'); else r.dataset.theme = theme.mode;
  r.style.setProperty('--accent', theme.accent);
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = theme.accent;
}
applyTheme();
function renderSettings() {
  return `<div class="set">
    <h3 class="sh">Тема</h3>
    <div class="seg big">${[['auto', '🌗 Как в системе'], ['light', '☀️ Светлая'], ['dark', '🌙 Тёмная']].map(([v, n]) => `<button data-tmode="${v}" class="${theme.mode === v ? 'on' : ''}">${n}</button>`).join('')}</div>
    <h3 class="sh">Язык</h3>
    <div class="seg big">${[['ru', 'Русский'], ['kk', 'Қазақша'], ['en', 'English']].map(([v, n]) => `<button data-lang="${v}" class="${LANG === v ? 'on' : ''}"><span data-nt>${n}</span></button>`).join('')}</div>
    <h3 class="sh">Цвет</h3>
    <div class="sw">${ACCENTS.map(c => `<button data-acc="${c}" class="${theme.accent === c ? 'on' : ''}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>
    ${renderSyncSettings()}
    <h3 class="sh">Резервная копия</h3>
    <p class="hint">${cfg().key ? 'Задачи синхронизируются, но копия в файл не помешает.' : 'Задачи хранятся только на этом устройстве.'} Сохраняйте копию в файл, чтобы не потерять их, или чтобы перенести на другое устройство.</p>
    <div class="p-btns" style="justify-content:flex-start"><button class="btn primary" id="bkSave">⬇ Сохранить копию</button><button class="btn" id="bkLoad">⬆ Загрузить из файла</button></div>
    <input type="file" id="bkFile" accept=".json,application/json" hidden>
  </div>`;
}
document.addEventListener('click', e => {
  const tm = e.target.closest('[data-tmode]'), ac = e.target.closest('[data-acc]');
  const lg = e.target.closest('[data-lang]');
  if (lg) { try { localStorage.setItem('kunim.lang', lg.dataset.lang); } catch (er) {} location.reload(); return; }
  if (tm || ac) {
    if (tm) theme.mode = tm.dataset.tmode; if (ac) theme.accent = ac.dataset.acc;
    try { localStorage.setItem(TKEY, JSON.stringify(theme)); } catch (er) {}
    applyTheme(); render();
  }
  if (e.target.id === 'bkSave') {
    const blob = new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `kunim-${today()}.json`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  if (e.target.id === 'bkLoad') $('#bkFile').click();
});
document.addEventListener('change', e => {
  if (e.target.id !== 'bkFile' || !e.target.files[0]) return;
  e.target.files[0].text().then(txt => {
    const d = JSON.parse(txt);
    if (!d || !Array.isArray(d.tasks)) throw new Error();
    if (!confirm(`Загрузить копию: ${d.tasks.length} задач? Текущие задачи сохранятся, копия добавится к ним.`)) return;
    mergeInto({ dead: d.dead || {}, lists: d.lists || [], tasks: d.tasks, habits: d.habits || [], focus: d.focus || [] });
    touch(); toast('✓ Копия загружена');
  }).catch(() => alert('Не получилось прочитать файл'));
});

// ---------- countdowns ----------
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? b : c; };
const daysUntil = ds => Math.round((parse(ds) - parse(today())) / 864e5);
function cdText(c) {
  const n = daysUntil(c.date);
  if (n === 0) return { big: '🎉', small: 'сегодня!' };
  if (n > 0) return { big: n, small: plural(n, 'день', 'дня', 'дней') };
  return { big: -n, small: plural(-n, 'день', 'дня', 'дней') + ' назад' };
}
function renderCountdown() {
  const list = state.countdowns.slice().sort((a, b) => (daysUntil(a.date) < 0) - (daysUntil(b.date) < 0) || a.date.localeCompare(b.date));
  return `<div class="cd-add"><input id="cdName" placeholder="Событие, напр. ✈️ Отпуск"><input id="cdDate" type="date" value="${ymd(addDays(new Date(), 30))}"><button class="btn primary" id="cdAdd">Добавить</button></div>
    <div class="cd-grid">${list.map(c => { const t = cdText(c), d = parse(c.date); return `<div class="cd ${daysUntil(c.date) < 0 ? 'past' : ''}" data-cd="${c.id}"><div class="cd-name">${esc(c.name)}</div><div class="cd-big">${t.big}</div><div class="cd-small">${t.small}</div><div class="cd-date">${d.getDate()} ${MON_GEN[d.getMonth()]} ${d.getFullYear()}</div></div>`; }).join('') || '<div class="empty">Добавьте важную дату — отпуск, экзамен, день рождения — и смотрите, сколько дней осталось ⏳</div>'}</div>
    ${list.length ? '<p class="hint">Нажмите на карточку, чтобы изменить или удалить. Ближайшее событие показывается на экране «Сегодня».</p>' : ''}`;
}
document.addEventListener('click', e => {
  if (e.target.id === 'cdAdd') {
    const name = $('#cdName').value.trim(), date = $('#cdDate').value;
    if (!name || !date) return alert('Напишите название и выберите дату');
    state.countdowns.push({ id: uid(), name, date, created: Date.now() }); touch(); return;
  }
  const c = e.target.closest('[data-cd]');
  if (c) {
    const x = state.countdowns.find(v => v.id === c.dataset.cd); if (!x) return;
    const n = prompt('Название (пусто — удалить)', x.name); if (n === null) return;
    if (!n.trim()) { if (confirm(`Удалить «${x.name}»?`)) { state.dead[x.id] = Date.now(); state.countdowns = state.countdowns.filter(v => v !== x); touch(); } return; }
    const d = prompt('Дата (ГГГГ-ММ-ДД)', x.date); if (d === null) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.trim())) return alert('Напишите дату так: 2026-12-31');
    x.name = n.trim(); x.date = d.trim(); touch();
  }
  if (e.target.closest('.cd-banner')) { view = 'countdown'; render(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'cdName') $('#cdAdd').click(); });

// ---------- day templates ----------
let tplOpen = false;
function renderTemplates() {
  return `<div class="plan tpl"><h3>📋 Шаблоны дня <button class="link" id="tplToggle">Закрыть</button></h3>
    ${state.templates.map(tp => `<div class="plan-row"><span class="t"><b>${esc(tp.name)}</b><br><small class="muted">${tp.items.map(i => (i.time ? i.time + ' ' : '') + esc(i.title)).join(' · ')}</small></span>
      <button class="btn sm" data-tplapply="${tp.id}">+ Сегодня</button><button class="btn sm" data-tplapply="${tp.id}" data-tomorrow="1">+ Завтра</button><button class="x" data-tpldel="${tp.id}" title="Удалить">✕</button></div>`).join('') || '<p class="hint">Пока нет шаблонов.</p>'}
    <div class="tpl-new"><input id="tplName" placeholder="Название, напр. 🌅 Утро">
      <textarea id="tplItems" rows="4" placeholder="Каждая задача с новой строки:\nЗарядка в 7:00\nЗавтрак в 7:30\nДуш в 8:00"></textarea>
      <div class="p-btns" style="justify-content:flex-start"><button class="btn primary" id="tplCreate">Создать шаблон</button><button class="btn" id="tplFromToday">Сохранить сегодняшний день как шаблон</button></div></div></div>`;
}
function tplItemsFromText(txt) {
  return txt.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => { const p = parseQuick(l); return { title: p.title, time: p.time, prio: p.prio, listId: p.listId, tags: p.tags }; }).filter(i => i.title);
}
document.addEventListener('click', e => {
  const t = e.target;
  if (t.id === 'tplToggle') { tplOpen = !tplOpen; return renderTasks(); }
  if (t.id === 'tplCreate') {
    const name = $('#tplName').value.trim(), items = tplItemsFromText($('#tplItems').value);
    if (!name || !items.length) return alert('Напишите название и хотя бы одну задачу');
    state.templates.push({ id: uid(), name, items, created: Date.now() }); touch(); toast('✓ Шаблон создан');
  }
  if (t.id === 'tplFromToday') {
    const items = state.tasks.filter(x => x.date === today()).sort(cmp).map(x => ({ title: x.title, time: x.time, dur: x.dur, prio: x.prio, listId: x.listId, tags: x.tags || [] }));
    if (!items.length) return alert('На сегодня нет задач');
    const name = prompt('Название шаблона', '📋 Мой день'); if (!name) return;
    state.templates.push({ id: uid(), name: name.trim(), items, created: Date.now() }); touch(); toast('✓ Шаблон сохранён');
  }
  const ap = t.closest('[data-tplapply]');
  if (ap) {
    const tp = state.templates.find(v => v.id === ap.dataset.tplapply); if (!tp) return;
    const date = ap.dataset.tomorrow ? ymd(addDays(new Date(), 1)) : today();
    tp.items.forEach((i, k) => state.tasks.push({ id: uid(), title: i.title, notes: '', date, time: i.time || null, dur: i.dur, prio: i.prio || 0, listId: state.lists.some(l => l.id === i.listId) ? i.listId : 'inbox', tags: i.tags || [], done: false, doneAt: null, subs: [], created: Date.now() + k, repeat: '' }));
    touch(); toast(`✓ «${tp.name}»: добавлено задач — ${tp.items.length}`);
  }
  const dl = t.closest('[data-tpldel]');
  if (dl) { const tp = state.templates.find(v => v.id === dl.dataset.tpldel); if (tp && confirm(`Удалить шаблон «${tp.name}»?`)) { state.dead[tp.id] = Date.now(); state.templates = state.templates.filter(v => v !== tp); touch(); } }
});

// ---------- smart filters ----------
const F_WHEN = [['', 'Любая дата'], ['today', 'Сегодня и просрочено'], ['tomorrow', 'Завтра'], ['week', 'Ближайшие 7 дней'], ['overdue', 'Просрочено'], ['nodate', 'Без даты'], ['dated', 'С датой']];
const F_PRIO = [['', 'Любой приоритет'], ['1', 'Высокий'], ['2', 'Средний'], ['3', 'Низкий'], ['0', 'Без приоритета']];
function fMatch(f, x) {
  if (x.done) return false;
  if (f.prio !== '' && f.prio != null && String(x.prio || 0) !== String(f.prio)) return false;
  const t = today(), tm = ymd(addDays(new Date(), 1)), w = ymd(addDays(new Date(), 6));
  if (f.when === 'today' && !(x.date && x.date <= t)) return false;
  if (f.when === 'tomorrow' && x.date !== tm) return false;
  if (f.when === 'week' && !(x.date && x.date <= w)) return false;
  if (f.when === 'overdue' && !(x.date && x.date < t)) return false;
  if (f.when === 'nodate' && x.date) return false;
  if (f.when === 'dated' && !x.date) return false;
  if (f.listId && x.listId !== f.listId) return false;
  if (f.tag && !(x.tags || []).includes(f.tag.replace(/^#/, '').trim().toLowerCase())) return false;
  return true;
}
function fDesc(f) { return [F_PRIO.find(p => p[0] === String(f.prio || ''))?.[1], F_WHEN.find(p => p[0] === (f.when || ''))?.[1], f.listId ? list(f.listId).name : '', f.tag ? '#' + f.tag : ''].filter(v => v && !v.startsWith('Любо')).join(' · ') || 'все задачи'; }
function renderFilters() {
  return `<div class="set"><h3 class="sh">Мои фильтры</h3>
    ${state.filters.map(f => `<div class="plan-row"><span class="t"><b data-nt>${esc(f.name)}</b><br><small class="muted">${esc(fDesc(f))}</small></span><button class="btn sm" data-view="filter:${f.id}">Открыть</button><button class="x" data-fdel="${f.id}" title="Удалить">✕</button></div>`).join('') || '<p class="hint">Пока нет фильтров.</p>'}
    <h3 class="sh">Новый фильтр</h3>
    <div class="fform">
      <input id="fName" placeholder="Название, напр. 💼 Важное по работе">
      <select id="fPrio">${F_PRIO.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select>
      <select id="fWhen">${F_WHEN.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select>
      <select id="fList"><option value="">Любой список</option>${state.lists.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select>
      <input id="fTag" placeholder="Тег (необязательно), напр. работа">
      <button class="btn primary" id="fCreate">Создать фильтр</button>
    </div></div>`;
}
document.addEventListener('click', e => {
  const t = e.target;
  if (t.id === 'fCreate') {
    const f = { id: uid(), name: $('#fName').value.trim(), prio: $('#fPrio').value, when: $('#fWhen').value, listId: $('#fList').value, tag: $('#fTag').value.trim().replace(/^#/, '').toLowerCase(), created: Date.now() };
    if (!f.name) return alert('Напишите название фильтра');
    state.filters.push(f); view = 'filter:' + f.id; touch();
  }
  const fd = t.closest('[data-fdel]');
  if (fd) { const f = state.filters.find(v => v.id === fd.dataset.fdel); if (f && confirm(`Удалить фильтр «${f.name}»?`)) { state.dead[f.id] = Date.now(); state.filters = state.filters.filter(v => v !== f); touch(); } }
  if (t.id === 'moveTomorrow') {
    const td = today(), tm = ymd(addDays(new Date(), 1)), moved = state.tasks.filter(x => !x.done && x.date && x.date <= td), prev = moved.map(x => [x, x.date]);
    moved.forEach(x => x.date = tm); touch();
    undoToast(`Перенесено на завтра: ${moved.length}`, () => { prev.forEach(([x, d]) => x.date = d); touch(); });
  }
});

// ---------- trash ----------
function renderTrash() {
  const items = state.trash.slice().sort((a, b) => b.deletedAt - a.deletedAt);
  const ago = ms => { const d = Math.floor((Date.now() - ms) / 864e5); return d === 0 ? 'сегодня' : d === 1 ? 'вчера' : `${d} ${plural(d, 'день', 'дня', 'дней')} назад`; };
  return `${items.length ? `<div class="p-btns" style="justify-content:space-between;align-items:center;margin-bottom:10px"><span class="hint" style="margin:0">Удалённые задачи хранятся 30 дней</span><button class="btn danger sm" id="trashEmpty">Очистить корзину</button></div>` : ''}
    <div class="group">${items.map(it => `<div class="task trash-row"><span class="t" data-nt>${esc(it.task.title)}</span><span class="meta">удалено ${ago(it.deletedAt)}</span><button class="btn sm" data-restore="${it.id}">↩ Вернуть</button><button class="x" data-purge="${it.id}" title="Удалить навсегда">✕</button></div>`).join('')}</div>
    ${items.length ? '' : '<div class="empty">Корзина пуста 🗑<br>Удалённые задачи попадают сюда на 30 дней</div>'}`;
}
document.addEventListener('click', e => {
  const t = e.target;
  const rs = t.closest('[data-restore]'); if (rs) { restoreTask(rs.dataset.restore); toast('↩ Задача возвращена'); return; }
  const pg = t.closest('[data-purge]'); if (pg) { state.dead[pg.dataset.purge] = Date.now(); state.trash = state.trash.filter(v => v.id !== pg.dataset.purge); touch(); return; }
  if (t.id === 'trashEmpty' && confirm('Удалить всё из корзины навсегда?')) { state.trash.forEach(v => state.dead[v.id] = Date.now()); state.trash = []; touch(); }
});
// purge trash older than 30 days; seed example filters once
(() => {
  const old = Date.now() - 30 * 864e5, gone = state.trash.filter(v => v.deletedAt < old);
  if (gone.length) { gone.forEach(v => state.dead[v.id] = Date.now()); state.trash = state.trash.filter(v => v.deletedAt >= old); save(); }
  try { if (!localStorage.getItem('kunim.fseed')) { localStorage.setItem('kunim.fseed', '1');
    if (!state.filters.length) { state.filters.push({ id: 'f-high', updated: 1, name: '🔥 Высокий приоритет', prio: '1', when: '', listId: '', tag: '' }, { id: 'f-nodate', updated: 1, name: '📭 Без даты', prio: '', when: 'nodate', listId: '', tag: '' }); save(); } } } catch (e) {}
})();

function renderExtra() {
  const box = $('#extra');
  const on = EXTRA.includes(view) && !query;
  box.hidden = !on; if (!on) return;
  if (document.activeElement && ['pTask', 'pLen', 'sUrl', 'sAnon', 'sKey'].includes(document.activeElement.id)) return;
  box.innerHTML = view === 'trash' ? renderTrash() : view === 'filters' ? renderFilters() : view === 'countdown' ? renderCountdown() : view === 'matrix' ? renderMatrix() : view === 'focus' ? renderFocus() : view === 'stats' ? renderStats() : view === 'settings' ? renderSettings() : renderHabits();
}

// ---------- swipe on task rows (phone) ----------
let sw = null, swiped = false;
document.addEventListener('touchstart', e => {
  const row = e.target.closest('.task[data-id]');
  if (!row || e.target.closest('[data-chk]') || e.touches.length > 1) return;
  sw = { row, x0: e.touches[0].clientX, y0: e.touches[0].clientY, dx: 0, on: false };
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (!sw) return;
  const dx = e.touches[0].clientX - sw.x0, dy = e.touches[0].clientY - sw.y0;
  if (!sw.on) { if (Math.abs(dy) > 10) { sw = null; return; } if (Math.abs(dx) > 12) sw.on = true; else return; }
  sw.dx = dx;
  sw.row.style.transform = `translateX(${dx}px)`;
  sw.row.classList.toggle('sw-done', dx > 70); sw.row.classList.toggle('sw-del', dx < -70);
}, { passive: true });
document.addEventListener('touchend', () => {
  if (!sw) return;
  const { row, dx, on } = sw; sw = null;
  if (!on) return;
  swiped = true; setTimeout(() => swiped = false, 400);
  row.style.transition = 'transform .15s'; row.style.transform = '';
  if (dx > 70) toggle(row.dataset.id);
  else if (dx < -70) removeTask(row.dataset.id);
  else setTimeout(() => { row.style.transition = ''; row.classList.remove('sw-done', 'sw-del'); }, 160);
});

// ---------- first launch: sample tasks ----------
try {
  if (!state.tasks.length && !localStorage.getItem('kunim.welcome')) {
    const t = today();
    ['👋 Привет! Это Күнім — твой планировщик дня',
     '👉 Смахни задачу вправо — выполнено, влево — удалить',
     '✏️ Нажми на задачу: время, напоминание, подзадачи, теги',
     '⚡ Попробуй написать: «Спорт завтра в 18:00 !1 #здоровье»',
     '📆 В Календаре зажми пустое время, чтобы добавить задачу'].forEach((title, i) =>
      state.tasks.push({ id: 'welcome-' + i, updated: 1, title, notes: '', date: t, time: null, prio: 0, listId: 'inbox', tags: [], done: false, doneAt: null, subs: [], created: Date.now() + i }));
    localStorage.setItem('kunim.welcome', '1'); save();
  }
} catch (e) {}

render();
pomoTick();
checkReminders();
sync();
setInterval(renderSide, 60000);
