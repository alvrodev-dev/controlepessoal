'use strict';

const LEGACY_KEYS = ['aj.projeto2031.v2', 'aj.projeto2031.v1'];
const $ = selector => document.querySelector(selector);
const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const escapeText = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const dialog = $('#modal');
const form = $('#form');
const actions = $('#actions');
const alarm = $('#alert');
let data;
let day;
let week;
let areaId;
let filter = 'all';
let noticeTimeout;
let store = null;
let actionGoal;
let lastSecond;

function notify(message, timeout = 3200) {
  clearTimeout(noticeTimeout);
  $('#notice').textContent = message;
  if (timeout) noticeTimeout = setTimeout(() => $('#notice').textContent = '', timeout);
}

function setConnection() {
  if (!store) return;
  const dot = $('#connection');
  const label = store.saving ? 'Salvando…' : store.live ? 'Sincronização em tempo real ativa' : 'Aguardando o Realtime';
  dot.classList.toggle('live', store.live && !store.saving);
  dot.title = label;
  dot.setAttribute('aria-label', label);
}

function closeDashboard() {
  const previous = store;
  store = null;
  previous?.close();
  if (dialog.open) dialog.close();
  if (actions.matches(':popover-open')) actions.hidePopover();
  $('#dashboard').hidden = true;
  $('#dashboard').inert = false;
  dialog.inert = false;
  $('#access').hidden = false;
  data = actionGoal = null;
  form.onsubmit = null;
  areaId = HOME;
  week = monday(today());
  filter = 'all';
  for (const selector of ['#areas', '#goal-list', '#linked-goal', '#form', '#timer-origin',
    '#goal-count', '#studied', '#planned', '#remaining', '#sessions', '#time', '#cycle']) {
    $(selector).replaceChildren();
  }
  $('#linked-goal').parentElement.title = 'Vincular a uma meta';
  $('#edit-area').title = 'Editar aba atual';
  document.title = 'Projeto 2031';
  notify('');
}

function displayDocument(result, resetView) {
  store.accept(result);
  data = result.document;
  if (resetView) {
    areaId = data.timer.areaId || HOME;
    week = data.timer.week || monday(today());
    filter = 'all';
  } else if (!areaById(areaId)) {
    areaId = HOME;
    filter = 'all';
  }
  if (actions.matches(':popover-open')) actions.hidePopover();
  if (dialog.open) {
    dialog.close();
    notify('Dados atualizados em outro dispositivo.');
  }
  renderAreas();
  render();
}

async function refresh(account = store) {
  if (!account || account !== store) return;
  if (account.saving || account.reading) {
    account.refreshPending = true;
    return;
  }
  account.reading = true;
  try {
    const result = await account.read();
    if (account !== store) return;
    if (account.saving) account.refreshPending = true;
    else if (result.revision > account.revision) displayDocument(result, false);
  } catch {
    if (account === store) unavailable();
  } finally {
    account.reading = false;
    if (account.refreshPending && !account.saving) {
      account.refreshPending = false;
      refresh(account);
    }
  }
}

async function openDashboard(client, user) {
  const account = store = new AccountStore(client, user);
  try {
    const result = await account.read();
    if (store !== account) return;
    $('#access').hidden = true;
    $('#dashboard').hidden = false;
    displayDocument(result, true);
    setConnection();
    account.subscribe(() => refresh(account), () => {
      if (account === store) setConnection();
    });
    tick();
  } catch {
    if (store === account) unavailable();
  }
}

function rangeLabel(key) {
  const start = new Date(key);
  const end = new Date(shiftDate(key, 6));
  const format = (d, options) => d.toLocaleDateString('pt-BR', { ...options, timeZone: 'UTC' });
  if (start.getUTCMonth() === end.getUTCMonth()) {
    if (matchMedia('(max-width: 380px)').matches) {
      return start.getUTCDate() + ' – ' + format(end, { day: 'numeric', month: 'short', year: 'numeric' }).replaceAll(' de ', ' ');
    }
    return start.getUTCDate() + ' – ' + format(end, { day: 'numeric', month: 'long', year: 'numeric' });
  }
  const parts = { day: 'numeric', month: 'short' };
  if (start.getUTCFullYear() !== end.getUTCFullYear()) parts.year = 'numeric';
  return format(start, parts).replaceAll(' de ', ' ') + ' – ' +
    format(end, { ...parts, year: 'numeric' }).replaceAll(' de ', ' ');
}

function duration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && h + 'h', m && m + 'min'].filter(Boolean).join(' ') || '0min';
}

function actualTime(ms, precise = false) {
  if (ms > 0 && ms < 1000) return '<1s';
  const minutes = Math.floor(ms / MINUTE);
  const seconds = Math.floor(ms % MINUTE / 1000);
  if (!minutes && seconds) return seconds + 's';
  return duration(minutes) + (precise && seconds ? ' ' + seconds + 's' : '');
}

function progress(part, value, max) {
  const percent = value >= max ? 100 : Math.min(99, Math.round(value * 100 / max)) || 0;
  $('#' + part + '-percent').textContent = percent + '%';
  $('#' + part + '-progress').value = percent;
}

const areaById = id => data.areas.find(a => a.id === id);
const weekGoals = () => data.goals.filter(g => g.areaId === areaId && g.week === week).sort(byUrgency);
const target = () => areaById(areaId).targets[week] || 360;
const goalById = goalId => data.goals.find(g => g.id === goalId);

function renderAreas() {
  const list = $('#areas');
  list.innerHTML = data.areas.map(a => {
    const selected = a.id === areaId;
    const name = escapeText(a.name);
    return `<button role="tab" id="tab-${a.id}" data-area="${a.id}" title="${name}"
      aria-controls="workspace" aria-selected="${selected}" tabindex="${selected ? 0 : -1}"
      style="--area-color:${a.color}">${icon(a.icon)}<span>${name}</span></button>`;
  }).join('');
  $('#workspace').setAttribute('aria-labelledby', 'tab-' + areaId);
  $('#edit-area').title = 'Editar aba “' + areaById(areaId).name + '”';
  revealArea();
}

function revealArea() {
  const list = $('#areas');
  const selected = list.querySelector('[aria-selected=true]');
  if (!selected) return;
  const left = selected.offsetLeft - list.scrollLeft;
  if (left < 0) list.scrollLeft += left;
  else if (left + selected.offsetWidth > list.clientWidth) list.scrollLeft += left + selected.offsetWidth - list.clientWidth;
}

function selectArea(id) {
  if (id !== areaId) {
    areaId = id;
    renderAreas();
    navigate(week);
  }
  $('#areas [aria-selected=true]').focus({ preventScroll: true });
}

function goalRow(goal, days = []) {
  const [status, label] = deadline(goal, day);
  const title = escapeText(goal.title);
  const checking = goal.done ? 'Reabrir' : 'Concluir';
  const dates = [goal.start, goal.due].map(d => d.split('-').reverse().join('/')).join(' a ');
  const linked = goal.id === data.timer.goalId && data.timer.mode === 'focus';
  const playing = linked && data.timer.started !== null;
  const quickAction = playing ? 'Pausar foco' : linked && active(data.timer) ? 'Continuar foco' : 'Iniciar foco';
  const strip = days.length ? '<div class="daily">' + DAYS.map((label, i) => {
    const item = days.find(g => g.start === shiftDate(week, i));
    return item ? `<button data-action="check" data-day="${item.id}" aria-pressed="${item.done}"
      aria-label="${label} ${title}" title="${item.start}">${item.done ? '✓ ' : ''}${label}</button>`
      : `<button disabled>${label}</button>`;
  }).join('') + '</div>' : '';
  return `<li class="goal ${status}" data-id="${goal.id}">
    <button class="check" role="checkbox" aria-checked="${goal.done}" aria-label="${checking} ${title}"
      data-action="check" ${days.length ? 'hidden' : ''} ${goal.forwarded ? 'disabled' : ''}>
      <span>${icon('check')}</span>
    </button>
    <div class="goal-body">
      <button class="goal-name" data-action="edit" title="Editar meta">${title}</button>
      <div class="meta">
        ${goal.startTime ? `<span title="Horário de início">${icon('clock')}${goal.startTime}</span>` : ''}
        <span class="deadline" title="${dates}">${icon(goal.done ? 'check' : goal.forwarded ? 'move' : 'calendar')}${label}</span>
        <span class="${goal.priority}" title="Prioridade">${icon('flag')}${PRIORITIES[goal.priority]}</span>
        <span title="Tempo dedicado / estimado">${icon('clock')}${days.length ? DAYS[daysIndex(goal)] + ' · ' : ''}<span class="goal-time"></span></span>
      </div>
      ${strip}
    </div>
    <div class="goal-actions">
      ${pending(goal) ? `<button class="icon-btn quick${linked ? ' active' : ''}" data-action="focus"
        aria-label="${quickAction} em ${title}" title="${quickAction}">${icon(playing ? 'pause' : 'circle-play')}</button>` : ''}
      <button class="icon-btn" data-action="more" aria-label="Opções de ${title}" title="Opções">${icon('more')}</button>
    </div>
  </li>`;
}

function renderGoals(goals) {
  const done = goals.filter(g => g.done).length;
  $('#goal-count').innerHTML = `<b>${done} de ${goals.length}</b> concluídas`;
  progress('goal', done, goals.length || 1);
  $('#transfer').disabled = !goals.some(g => !g.recurrence && pending(g));
  const matches = {
    all: () => true, pending, done: g => g.done, late: g => pending(g) && g.due < day
  };
  for (const button of $('#filters').children) {
    button.setAttribute('aria-pressed', button.dataset.filter === filter);
  }
  const empty = {
    all: 'Nenhuma meta nesta semana.', pending: 'Nenhuma meta pendente.',
    done: 'Nenhuma meta concluída.', late: 'Nenhuma meta atrasada.'
  };
  const groups = new Map();
  for (const g of goals) {
    const key = g.recurrence?.id || g.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(g);
  }
  $('#goal-list').innerHTML = [...groups.values()].map(group => {
    const visible = group.filter(matches[filter]);
    if (!visible.length) return '';
    const goal = visible.find(g => g.id === data.timer.goalId && pending(g))
      || visible.find(g => g.start === day && pending(g)) || visible.find(g => pending(g) && g.start > day) || visible[0];
    return goalRow(goal, goal.recurrence ? group : []);
  }).join('')
    || `<li class="empty">${empty[filter]}</li>`;
}

function renderHours(goals = weekGoals()) {
  const stats = weeklyStats(data, week, areaId);
  const planned = target();
  const minutes = Math.floor(stats.total / MINUTE);
  $('#studied').textContent = Math.floor(minutes / 60) + 'h ' + pad(minutes % 60) + 'min';
  $('#planned').textContent = '/ ' + duration(planned);
  const left = planned - minutes;
  $('#remaining').textContent = left <= 0 ? 'Meta atingida'
    : duration(left) + (left === 1 || left === 60 ? ' restante' : ' restantes');
  const n = stats.completed + stats.manual;
  $('#sessions').textContent = n + (n === 1 ? ' sessão' : ' sessões');
  progress('study', stats.total, planned * MINUTE);
  const byId = new Map(goals.map(g => [g.id, g]));
  for (const row of document.querySelectorAll('.goal')) {
    const goal = byId.get(row.dataset.id);
    const text = actualTime(stats.goalTime.get(goal.id) || 0)
      + (goal.minutes ? ' / ' + duration(goal.minutes) : '');
    const field = row.querySelector('.goal-time');
    if (field.textContent !== text) field.textContent = text;
  }
}

const daysIndex = g => (new Date(g.start).getUTCDay() + 6) % 7;
const goalLabel = g => g.recurrence ? DAYS[daysIndex(g)] + ' · ' + g.title : g.title;

function options(goals, placeholder, selected) {
  return `<option value="">${placeholder}</option>` + goals.map(g =>
    `<option value="${g.id}" ${g.id === selected ? 'selected' : ''}>${escapeText(goalLabel(g))}</option>`).join('');
}

function renderTimer(goals) {
  const timer = data.timer;
  for (const button of $('#modes').children) {
    button.setAttribute('aria-pressed', button.dataset.mode === timer.mode);
  }
  $('#cycle').textContent = timer.mode === 'focus'
    ? 'Sessão ' + (timer.cycle + 1) + ' de 4' : MODES[timer.mode];
  const select = $('#linked-goal');
  const linked = idleOutsideView() ? null : goalById(timer.goalId);
  const choices = goals.filter(pending);
  if (linked && !choices.includes(linked)) choices.unshift(linked);
  const placeholder = active(timer) ? 'Sem meta vinculada' : 'Vincular a uma meta';
  select.innerHTML = options(choices, placeholder, timer.goalId);
  select.disabled = active(timer);
  select.parentElement.title = timer.week && timer.week !== week
    ? 'Sessão de ' + rangeLabel(timer.week) : linked?.title || placeholder;
  const origin = $('#timer-origin');
  origin.hidden = !active(timer) || (timer.areaId === areaId && timer.week === week);
  origin.textContent = origin.hidden ? '' : 'Sessão em ' + areaById(timer.areaId).name
    + (timer.week !== week ? ' · ' + rangeLabel(timer.week) : '');
  $('#start').innerHTML = timer.started !== null ? icon('pause') + 'Pausar'
    : icon('play') + (active(timer) ? 'Continuar' : 'Iniciar');
  lastSecond = null;
  renderClock();
}

function renderClock() {
  const timer = data.timer;
  const elapsed = spent(timer);
  const seconds = Math.ceil((timer.duration - elapsed) / 1000);
  if (lastSecond === seconds) return;
  if (lastSecond !== null && timer.mode === 'focus' && timer.areaId === areaId && timer.week === week) renderHours();
  lastSecond = seconds;
  const time = pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
  $('#time').textContent = time;
  $('#time').classList.toggle('long-time', time.length > 5);
  $('#ring').style.strokeDashoffset = 100 * elapsed / timer.duration;
  document.title = active(timer) ? time + ' · ' + MODES[timer.mode] + ' | Projeto 2031' : 'Projeto 2031';
}

function render() {
  expandWeek(data, week);
  const goals = weekGoals();
  $('#range').textContent = rangeLabel(week);
  renderGoals(goals);
  renderHours(goals);
  renderTimer(goals);
}

function idleOutsideView() {
  const timer = data.timer;
  return !active(timer) && timer.week && (timer.week !== week || timer.areaId !== areaId);
}

async function update(message = '', operation = 'save', next = data) {
  const account = store;
  if (!account || account.saving) return false;
  if (!navigator.onLine) {
    unavailable();
    return false;
  }
  if (operation === 'save' && idleOutsideView()) data.timer.goalId = data.timer.week = data.timer.areaId = null;
  account.saving = true;
  $('#dashboard').inert = true;
  dialog.inert = true;
  setConnection();
  try {
    const result = await account.write(next, operation);
    if (account !== store) return false;
    if (operation === 'save') {
      account.accept(result);
      render();
    } else {
      // Só confirmar a importação depois de reler a transação no servidor.
      const verified = await account.read();
      if (account !== store) return false;
      if (verified.revision < result.revision || (operation === 'migrate' && !verified.migrated) ||
          (verified.revision === result.revision && !sameBackup(next, verified.document))) {
        throw new Error('Falha de verificação.');
      }
      displayDocument(verified, true);
    }
    if (message) notify(message);
    return true;
  } catch (error) {
    if (account !== store) return false;
    try {
      const result = await account.read();
      if (account !== store) return false;
      displayDocument(result, false);
      notify(error.code === '40001' ? 'Outro dispositivo salvou primeiro. Confira os dados e repita sua alteração.'
        : error.code === 'P2031' ? 'Dados locais já importados nesta conta.'
        : 'Não foi possível confirmar a alteração. Os dados foram recarregados do servidor.', 6500);
    } catch {
      if (account === store) unavailable();
    }
    return false;
  } finally {
    if (account === store) {
      account.saving = false;
      $('#dashboard').inert = false;
      dialog.inert = false;
      setConnection();
      if (account.refreshPending) {
        account.refreshPending = false;
        refresh(account);
      }
    }
  }
}

function navigate(to) {
  week = to;
  filter = 'all';
  render();
}

function modal(title, content, submit, handler, danger = false) {
  $('#dialog-title').textContent = title;
  form.innerHTML = content + '<p class="error" role="alert"></p>' +
    (submit ? `<footer>
      <button type="button" class="outline" id="cancel">Cancelar</button>
      <button type="submit" class="${danger ? 'danger' : 'primary'}">${submit}</button>
    </footer>` : '');
  if (submit) $('#cancel').onclick = () => dialog.close();
  form.onsubmit = event => {
    event.preventDefault();
    if (!handler) return;
    const error = handler(Object.fromEntries(new FormData(form)));
    if (error) $('.error').textContent = error;
    else dialog.close();
  };
  form.oninput = () => { $('.error').textContent = ''; };
  if (!dialog.open) dialog.showModal();
  form.querySelector('input:not([type=hidden]),select')?.focus();
}

function confirmAction(title, text, submit, handler, danger = false) {
  modal(title, '<p>' + escapeText(text) + '</p>', submit, handler, danger);
}

function timeFields(total = 0) {
  return `<div class="fields">
    <label>Horas<input type="number" name="hours" value="${Math.floor(total / 60)}" min="0" max="168" required></label>
    <label>Minutos<input type="number" name="minutes" value="${total % 60}" min="0" max="59" required></label>
  </div>`;
}

const getMinutes = fields => Number(fields.hours) * 60 + Number(fields.minutes);

function areaChoices(field, choices, selected) {
  return Object.entries(choices).map(([value, name]) => `
    <label title="${name}">
      <input type="radio" name="${field}" value="${value}" aria-label="${name}" ${value === selected ? 'checked' : ''} required>
      <span>${field === 'icon' ? icon(value) : `<i style="background:${value}"></i>`}</span>
    </label>`).join('');
}

function editArea(area) {
  const custom = area && area.id !== HOME;
  const positions = data.areas.map((a, i) => i === 0 ? '' :
    `<option value="${i}" ${a === area ? 'selected' : ''}>${i + 1}ª posição</option>`).join('');
  modal(area ? 'Editar aba' : 'Nova aba', `
    <label>Nome da aba<input name="name" maxlength="40" required placeholder="Nome da área"
      value="${escapeText(area?.name || '')}"></label>
    <fieldset class="area-choices"><legend>Ícone</legend>
      ${areaChoices('icon', AREA_ICONS, area?.icon || 'book')}
    </fieldset>
    <fieldset class="area-choices"><legend>Cor</legend>
      ${areaChoices('color', AREA_COLORS, area?.color || '#35baff')}
    </fieldset>
    ${custom && data.areas.length > 2 ? `<label>Posição na barra<select name="position">${positions}</select></label>` : ''}
    ${custom ? `<button type="button" class="danger-text" id="delete-area">${icon('trash')}Excluir aba</button>` : ''}`,
    area ? 'Salvar alterações' : 'Criar aba', fields => {
      const name = fields.name.trim();
      if (!name) return 'Informe o nome da aba.';
      if (data.areas.some(a => a !== area && a.name.trim().toLowerCase() === name.toLowerCase())) {
        return 'Já existe uma aba com esse nome.';
      }
      const changes = { name, icon: fields.icon, color: fields.color };
      if (area) {
        Object.assign(area, changes);
        if (fields.position) {
          data.areas.splice(data.areas.indexOf(area), 1);
          data.areas.splice(Number(fields.position), 0, area);
        }
      } else {
        areaId = id();
        data.areas.push({ ...changes, id: areaId, targets: {} });
        filter = 'all';
      }
      renderAreas();
      update();
    });
  if (custom) $('#delete-area').onclick = () => deleteArea(area);
}

function deleteArea(area) {
  const goals = data.goals.filter(g => g.areaId === area.id).length;
  const sessions = data.sessions.filter(s => s.areaId === area.id).length;
  const warning = data.timer.areaId === area.id && active(data.timer)
    ? ' A etapa atual do Pomodoro também será descartada.' : '';
  confirmAction('Excluir aba',
    `Excluir “${area.name}” e todo o histórico de todas as semanas? Serão excluídos ${goals} meta${goals === 1 ? '' : 's'} e ${sessions} registro${sessions === 1 ? '' : 's'}.${warning} Esta ação não pode ser desfeita.`,
    'Excluir aba', () => {
      removeArea(data, area.id);
      areaId = HOME;
      filter = 'all';
      renderAreas();
      update();
    }, true);
}

function editGoal(goal) {
  const rule = goal?.recurrence;
  const start = goal?.start || (monday(day) === week ? day : week);
  const end = goal?.due || shiftDate(week, 6);
  const priority = goal?.priority || 'medium';
  const priorities = Object.entries(PRIORITIES).reverse().map(([key, value]) =>
    `<option value="${key}" ${key === priority ? 'selected' : ''}>${value}</option>`).join('');
  modal(goal ? 'Editar meta' : 'Nova meta', `
    <label>Nome da meta<input name="title" maxlength="180" placeholder="O que você quer concluir?"
      value="${escapeText(goal?.title || '')}" required></label>
    ${rule ? '<p>Alterações na série valem para todos os dias. A repetição continua nas próximas semanas.</p>' :
      goal?.forwarded ? '' : `<label>Repetição<select name="repeat">
        <option value="0">Uma única vez</option><option value="127">Todos os dias</option>
        <option value="31">Segunda a sexta</option><option value="custom">Dias personalizados</option>
      </select></label>
      <div id="repeat-days" hidden>${DAYS.map((d,i) => `<label class="check-line"><input type="checkbox" name="weekday" value="${1 << i}">${d}</label>`).join('')}</div>
      <p id="repeat-info" hidden>A partir da semana selecionada, inclusive nas próximas semanas. O tempo estimado vale por dia.</p>`}
    <div class="fields dates" ${rule ? 'hidden' : ''}>
      <label>Início<input type="date" name="start" value="${start}" min="0001-01-01" max="9999-12-31" required></label>
      <label>Prazo<input type="date" name="due" value="${end}" min="0001-01-01" max="9999-12-31" required></label>
    </div>
    <div class="fields">
      <label>Horário de início<input type="time" name="startTime" value="${goal?.startTime || ''}"></label>
      <label>Prioridade<select name="priority">${priorities}</select></label>
    </div>
    <div class="label">Tempo estimado${timeFields(goal?.minutes)}</div>`,
    goal ? 'Salvar alterações' : 'Adicionar meta', fields => {
      const title = fields.title.trim();
      if (!title) return 'Informe o nome da meta.';
      const mask = fields.repeat === 'custom' ? new FormData(form).getAll('weekday').reduce((n,v) => n | Number(v), 0) : Number(fields.repeat || 0);
      if (fields.repeat === 'custom' && !mask) return 'Escolha pelo menos um dia.';
      if (mask && !store.supportsRecurrence) return 'Execute o schema.sql atualizado no Supabase e recarregue a página.';
      if (!mask && fields.start > fields.due) return 'O prazo deve ser igual ou posterior ao início.';
      if (getMinutes(fields) > 10080) return 'O tempo máximo é de 168 horas.';
      if (fields.startTime && !store.supportsStartTime) return 'Atualize o schema.sql no Supabase para salvar o horário de início.';
      const changes = { title, startTime: fields.startTime || undefined, start: fields.start, due: fields.due, priority: fields.priority, minutes: getMinutes(fields) };
      if (rule) {
        for (const item of seriesOf(data, goal)) Object.assign(item, { title, startTime: changes.startTime, priority: changes.priority, minutes: changes.minutes });
      } else if (mask) {
        const first = DAYS.findIndex((_, i) => mask & (1 << i));
        const date = shiftDate(week, first);
        const item = goal || { id: id(), areaId, week, done: false, forwarded: false };
        Object.assign(item, changes, { start: date, due: date, recurrence: { id: id(), days: mask, from: week } });
        if (!goal) data.goals.push(item);
        expandWeek(data, week);
        filter = 'all';
      } else if (goal) Object.assign(goal, changes);
      else {
        data.goals.push({ ...changes, id: id(), areaId, week, done: false, forwarded: false });
        filter = 'all';
      }
      update();
    });
  const repeat = form.elements.repeat;
  if (repeat) repeat.onchange = () => {
    const recurring = repeat.value !== '0';
    $('#repeat-days').hidden = repeat.value !== 'custom';
    $('#repeat-info').hidden = !recurring;
    $('.dates').hidden = recurring;
    for (const field of form.querySelectorAll('.dates input')) field.disabled = recurring;
  };
}

function deleteGoal(goal) {
  if (goal.recurrence) {
    confirmAction('Encerrar repetição', 'Parar de repetir “' + goal.title + '”? Dias anteriores, concluídos ou com tempo registrado serão mantidos como metas individuais.',
      'Encerrar', () => {
        const seriesId = goal.recurrence.id;
        const tracked = new Set(data.sessions.map(s => s.goalId));
        tracked.add(data.timer.goalId);
        data.goals = data.goals.filter(g => {
          if (g.recurrence?.id !== seriesId) return true;
          if (g.start >= day && !g.done && !tracked.has(g.id)) return false;
          delete g.recurrence;
          return true;
        });
        update();
      }, true);
    return;
  }
  confirmAction('Excluir meta', 'Excluir “' + goal.title + '”? O tempo registrado continuará no total da semana.',
    'Excluir', () => {
      data.goals = data.goals.filter(g => g.id !== goal.id);
      for (const session of data.sessions) if (session.goalId === goal.id) session.goalId = null;
      if (data.timer.goalId === goal.id) data.timer.goalId = null;
      update();
    }, true);
}

function transfer(goals) {
  const list = goals.filter(g => pending(g) && !g.recurrence);
  if (!list.length) return;
  const to = shiftDate(week, 7);
  const what = list.length === 1 ? '“' + list[0].title + '”' : list.length + ' metas pendentes';
  confirmAction('Transferir para a próxima semana',
    `Transferir ${what} para ${rangeLabel(to)}? As datas avançam 7 dias. O histórico e o tempo registrado permanecem na semana de origem.`,
    'Transferir', () => {
      if (list.some(g => shiftDate(g.due, 7).length !== 10)) return 'O novo prazo excede o limite de datas.';
      transferGoals(data, list);
      week = to;
      filter = 'all';
      update();
    });
}

function moveToArea(goal) {
  const choices = data.areas.filter(a => a.id !== goal.areaId)
    .map(a => `<option value="${a.id}">${escapeText(a.name)}</option>`).join('');
  modal('Mover para outra aba', `
    <p>“${escapeText(goal.title)}” manterá a semana, os prazos e todo o tempo vinculado.</p>
    <label>Aba de destino<select name="destination" required>${choices}</select></label>`,
    'Mover meta', fields => {
      for (const item of seriesOf(data, goal)) moveGoal(data, item, fields.destination);
      areaId = fields.destination;
      filter = 'all';
      renderAreas();
      update('Meta movida para “' + areaById(areaId).name + '”.');
    });
}

function showActions(goal, button) {
  actionGoal = goal;
  actions.querySelector('[data-action="move"]').hidden = !pending(goal) || !!goal.recurrence;
  actions.querySelector('[data-action="area"]').hidden = data.areas.length < 2;
  actions.showPopover();
  positionActions(button);
  actions.querySelector('button').focus({ preventScroll: true });
}

function positionActions(button) {
  if (!button) return actions.hidePopover();
  const rect = button.getBoundingClientRect();
  if (rect.bottom < 0 || rect.top > innerHeight) return actions.hidePopover();
  actions.style.left = Math.max(8, rect.right - actions.offsetWidth) + 'px';
  actions.style.top = (rect.bottom + actions.offsetHeight + 8 < innerHeight
    ? rect.bottom + 4 : rect.top - actions.offsetHeight - 4) + 'px';
}

function editTarget() {
  modal('Meta semanal de estudo', '<p>' + rangeLabel(week) + '</p>' + timeFields(target()),
    'Salvar meta', fields => {
      const minutes = getMinutes(fields);
      if (!minutes || minutes > 10080) return 'Informe um tempo entre 1 minuto e 168 horas.';
      areaById(areaId).targets[week] = minutes;
      update();
    });
}

function manualEntry() {
  modal('Registrar tempo', '<p>' + rangeLabel(week) + '</p>' + timeFields() + `
    <label>Meta vinculada<select name="goalId">
      ${options(weekGoals(), 'Sem meta vinculada', data.timer.goalId)}
    </select></label>`, 'Registrar', fields => {
      const minutes = getMinutes(fields);
      if (!minutes || minutes > 10080) return 'Informe um tempo entre 1 minuto e 168 horas.';
      data.sessions.push({ id: id(), kind: 'manual', at: Date.now(), week, areaId,
        ms: minutes * MINUTE, goalId: fields.goalId || null });
      update(duration(minutes) + ' de estudo registrados.');
    });
}

function showHistory() {
  const sessions = data.sessions.filter(s => s.areaId === areaId && s.week === week && !['short','long'].includes(s.kind)).reverse();
  const stats = weeklyStats(data, week, areaId);
  const names = { focus: 'Pomodoro', manual: 'Registro manual', partial: 'Foco interrompido' };
  const list = sessions.map(s => {
    const linked = goalById(s.goalId);
    const title = linked && goalLabel(linked);
    const date = new Date(s.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    return `<li>
      <div>${escapeText(title || names[s.kind])}
        <small>${title ? names[s.kind] + ' · ' : ''}${date}</small>
      </div>
      <strong>${actualTime(s.ms, true)}</strong>
      ${s.kind === 'manual' ? `<button class="icon-btn" type="button" data-remove="${s.id}"
        aria-label="Excluir registro manual">${icon('trash')}</button>` : ''}
    </li>`;
  }).join('');
  modal('Sessões de estudo', `<p>${rangeLabel(week)}<br>
    ${stats.completed} Pomodoro${stats.completed === 1 ? '' : 's'} · ${stats.manual} ${stats.manual === 1 ? 'registro manual' : 'registros manuais'}</p>
    ${list ? '<ul class="history-list">' + list + '</ul>' : '<p>Nenhuma sessão registrada.</p>'}`);
  for (const button of form.querySelectorAll('[data-remove]')) {
    button.onclick = () => {
      const session = sessions.find(s => s.id === button.dataset.remove);
      confirmAction('Excluir registro', 'Remover ' + actualTime(session.ms) + ' do total da semana?', 'Excluir', () => {
        data.sessions = data.sessions.filter(s => s.id !== session.id);
        update();
      }, true);
    };
  }
}

function exportBackup() {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'projeto-2031-' + today() + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function localBackup() {
  for (const key of LEGACY_KEYS) {
    const raw = localStorage.getItem(key);
    if (raw !== null) return raw;
  }
  return null;
}

async function importBackup(file, local = false) {
  const account = store;
  const input = $('#file');
  let backup;
  try {
    const raw = local ? localBackup() : await file.text();
    if (account !== store || input !== $('#file') || !dialog.open) return;
    if (raw === null) {
      $('.error').textContent = 'Nenhum dado antigo neste endereço. Importe um arquivo JSON.';
      return;
    }
    backup = readData(raw);
    if (!store.supportsStartTime && backup.goals.some(g => g.startTime)) {
      $('.error').textContent = 'Atualize o schema.sql antes de importar metas com horário de início.';
      return;
    }
    if (!store.supportsRecurrence && backup.goals.some(g => g.recurrence)) {
      $('.error').textContent = 'Atualize o schema.sql no Supabase antes de importar metas recorrentes.';
      return;
    }
  } catch {
    if (account !== store || input !== $('#file')) return;
    $('.error').textContent = 'Não foi possível ler os dados. Verifique o backup ou as permissões do navegador.';
    input.value = '';
    return;
  }
  const source = local ? 'Importar dados locais' : 'Restaurar backup';
  const info = `Substituir todos os dados de ${account.user.email}, inclusive o Pomodoro, por ${backup.areas.length} abas, ${backup.goals.length} metas e ${backup.sessions.length} registros? Exporte um backup antes de continuar. Confirme que estes dados são seus e não contêm informações sensíveis.`;
  confirmAction(source, info, local ? 'Importar' : 'Restaurar', () => {
    if (store !== account) return 'Conta alterada. Reabra a importação.';
    update(local ? 'Importação confirmada. A cópia local foi preservada.' : 'Backup restaurado.',
      local ? 'migrate' : 'restore', backup);
  }, true);
}

function settings(showBackup) {
  const times = Object.entries(MODES).map(([key, label]) =>
    `<label>${label}<input type="number" min="1" max="180" required name="${key}"
      value="${data.settings[key]}"></label>`).join('');
  modal(showBackup ? 'Configurações' : 'Configurar Pomodoro', `
    <div class="label">Duração em minutos<div class="fields trio">${times}</div></div>
    <label class="check-line"><input type="checkbox" name="sound" ${data.settings.sound ? 'checked' : ''}>Alerta sonoro ao finalizar</label>
    ${active(data.timer) ? '<p>Os novos tempos serão aplicados na próxima etapa.</p>' : ''}
    ${showBackup ? `<div class="label">Backup de todas as abas em JSON
      <div class="fields">
        <button type="button" class="outline" id="export">${icon('download')}Exportar</button>
        <button type="button" class="outline" id="import">${icon('upload')}Importar</button>
      </div>
      <input type="file" id="file" accept=".json,application/json" hidden>
      ${store.migrated ? '' : '<button type="button" class="outline" id="migrate">Importar dados locais antigos</button>'}
    </div>` : ''}`, 'Salvar', fields => {
      for (const key of Object.keys(MODES)) data.settings[key] = Number(fields[key]);
      data.settings.sound = Boolean(fields.sound);
      if (!active(data.timer)) data.timer.duration = data.settings[data.timer.mode] * MINUTE;
      update();
    });
  if (showBackup) {
    $('#export').onclick = exportBackup;
    $('#import').onclick = () => $('#file').click();
    $('#file').onchange = event => {
      const file = event.target.files[0];
      if (file) importBackup(file);
    };
    if ($('#migrate')) $('#migrate').onclick = () => importBackup(null, true);
  }
}

// O áudio é preparado no gesto de iniciar, inclusive em navegadores móveis.
function prepareSound() {
  if (!data.settings.sound) return;
  alarm.muted = true;
  alarm.play().then(() => {
    if (alarm.muted) {
      alarm.pause();
      alarm.currentTime = 0;
      alarm.muted = false;
    }
  }).catch(() => { alarm.muted = false; });
}

function switchMode(mode, goal) {
  const current = data.timer;
  function change() {
    const now = Date.now();
    if (current !== data.timer) return;
    if (spent(current, now) === current.duration) {
      tick();
      return;
    }
    endStage(data, false, mode, now);
    if (goal) {
      data.timer.goalId = goal.id;
      data.timer.areaId = goal.areaId;
      data.timer.week = goal.week;
      toggleTimer();
    } else update();
  }
  if (!active(data.timer)) return change();
  const description = data.timer.mode === 'focus'
    ? 'O tempo de foco já dedicado será registrado sem contar uma sessão completa.'
    : 'O tempo de descanso não será contabilizado como estudo.';
  confirmAction('Interromper etapa atual?', description, goal ? 'Iniciar foco' : 'Continuar', change);
}

function toggleTimer() {
  const timer = data.timer;
  if (idleOutsideView()) timer.areaId = timer.week = timer.goalId = null;
  const now = Date.now();
  if (spent(timer, now) === timer.duration) return tick();
  if (timer.started === null) prepareSound();
  startOrPause(timer, week, areaId, now);
  update();
}

function quickFocus(goal) {
  if (data.timer.mode === 'focus' && data.timer.goalId === goal.id) toggleTimer();
  else switchMode('focus', goal);
  if (matchMedia('(max-width: 820px)').matches && !dialog.open) {
    $('#pomodoro').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
}

async function tick() {
  if (!data || !store || store.saving) return;
  const current = today();
  if (current !== day) {
    const previous = monday(day);
    day = current;
    if (!dialog.open && week === previous && previous !== monday(day)) navigate(monday(day));
    else render();
  }
  const timer = data.timer;
  if (timer.started === null) return;
  if (spent(timer) < timer.duration) return renderClock();
  const message = timer.mode === 'focus' ? 'Foco concluído!' : 'Pausa concluída!';
  endStage(data, true);
  if (!await update(message + ' ' + MODES[data.timer.mode] + ' disponível.')) return;
  if (data.settings.sound) {
    alarm.muted = false;
    alarm.currentTime = 0;
    alarm.play().catch(() => notify(message + ' Permita a reprodução de áudio neste site.', 6500));
  }
}

function setup() {
  $('#ticks').innerHTML = Array.from({ length: 60 }, (_, i) =>
    `<path class="${i % 5 ? '' : 'major'}" transform="rotate(${i * 6} 110 110)" d="M110 17v${i % 5 ? 4 : 8}"/>`).join('');
  $('#previous').onclick = () => navigate(shiftDate(week, -7));
  $('#next').onclick = () => navigate(shiftDate(week, 7));
  $('#today').onclick = () => navigate(monday(today()));
  $('#new-area').onclick = () => editArea();
  $('#edit-area').onclick = () => editArea(areaById(areaId));
  $('#areas').onclick = event => {
    const tab = event.target.closest('[role=tab]');
    if (tab) selectArea(tab.dataset.area);
  };
  $('#areas').onkeydown = event => {
    const i = data.areas.findIndex(a => a.id === areaId);
    const n = data.areas.length;
    const positions = { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 };
    if (!Object.hasOwn(positions, event.key)) return;
    event.preventDefault();
    selectArea(data.areas[positions[event.key]].id);
  };
  $('#settings').onclick = () => settings(true);
  $('#timer-settings').onclick = () => settings(false);
  $('#edit-target').onclick = editTarget;
  $('#manual').onclick = manualEntry;
  $('#history').onclick = showHistory;
  $('#new').onclick = () => editGoal();
  $('#transfer').onclick = () => transfer(weekGoals());
  $('.close').onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  };
  $('#filters').onclick = event => {
    if (event.target.dataset.filter) {
      filter = event.target.dataset.filter;
      render();
    }
  };
  $('#goal-list').onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    const goal = goalById(button.dataset.day || button.closest('.goal').dataset.id);
    switch (button.dataset.action) {
      case 'check':
        goal.done = !goal.done;
        if (goal.done && goal.id === data.timer.goalId && !active(data.timer)) {
          data.timer.goalId = data.timer.week = data.timer.areaId = null;
        }
        update().then(saved => {
          if (saved) document.querySelector(`[data-id="${goal.id}"] .check`)?.focus({ preventScroll: true });
        });
        break;
      case 'more': showActions(goal, button); break;
      case 'edit': editGoal(goal); break;
      case 'focus': quickFocus(goal); break;
    }
  };
  actions.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    actions.hidePopover();
    if (button.dataset.action === 'edit') editGoal(actionGoal);
    if (button.dataset.action === 'area') moveToArea(actionGoal);
    if (button.dataset.action === 'move') transfer([actionGoal]);
    if (button.dataset.action === 'delete') deleteGoal(actionGoal);
  };
  const reposition = () => {
    if (actions.matches(':popover-open')) positionActions($(`[data-id="${actionGoal.id}"] [data-action="more"]`));
  };
  window.addEventListener('resize', () => {
    $('#range').textContent = rangeLabel(week);
    revealArea();
    reposition();
  });
  window.addEventListener('scroll', reposition);
  $('#linked-goal').onchange = event => {
    data.timer.goalId = event.target.value || null;
    data.timer.areaId = data.timer.goalId ? areaId : null;
    data.timer.week = data.timer.goalId ? week : null;
    update();
  };
  $('#modes').onclick = event => {
    const mode = event.target.dataset.mode;
    if (mode && mode !== data.timer.mode) switchMode(mode);
  };
  $('#start').onclick = toggleTimer;
  $('#reset').onclick = () => switchMode(data.timer.mode);
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('pageshow', tick);
}

function startDashboard() {
  day = today();
  week = monday(day);
  areaId = HOME;
  setup();
  setInterval(tick, 500);
}
