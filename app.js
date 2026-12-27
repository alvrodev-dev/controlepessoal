'use strict';

const KEY = 'aj.projeto2031.v1';
const VIEW = KEY + '.semana';
const $ = selector => document.querySelector(selector);
const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const escapeText = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const dialog = $('#modal');
const form = $('#form');
const actions = $('#actions');
const alarm = $('#alert');
let data;
let day = today();
let week = monday(day);
let filter = 'all';
let noticeTimeout;
let readOnly = false;
let actionGoal;
let lastSecond;

function notify(message, timeout = 3200) {
  clearTimeout(noticeTimeout);
  $('#notice').textContent = message;
  if (timeout) noticeTimeout = setTimeout(() => $('#notice').textContent = '', timeout);
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) {
      week = SEED_WEEK;
      data = initialData();
      save();
      return;
    }
    data = JSON.parse(raw);
    if (!validData(data)) throw new Error();
    const view = localStorage.getItem(VIEW)?.split('|');
    if (view?.[0] === monday(day) && /^\d{4}-\d{2}-\d{2}$/.test(view[1]) &&
        Number.isFinite(Date.parse(view[1])) && monday(view[1]) === view[1]) week = view[1];
  } catch {
    data = initialData();
    readOnly = true;
    notify('Não foi possível ler os dados locais. Altere as permissões ou importe um backup para voltar a salvar.', 0);
  }
}

function rememberWeek() {
  try { localStorage.setItem(VIEW, monday(day) + '|' + week); } catch { /* A semana é opcional. */ }
}

function save() {
  if (readOnly) {
    notify('Alterações temporárias. Importe um backup válido para voltar a salvar.', 0);
    return;
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    rememberWeek();
  } catch {
    notify('Não foi possível salvar neste navegador. Exporte um backup antes de sair.', 0);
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

const weekGoals = () => data.goals.filter(g => g.week === week).sort(byUrgency);
const target = () => data.targets[week] || 360;
const goalById = goalId => data.goals.find(g => g.id === goalId);

function goalRow(goal) {
  const [status, label] = deadline(goal, day);
  const title = escapeText(goal.title);
  const checking = goal.done ? 'Reabrir' : 'Concluir';
  const dates = [goal.start, goal.due].map(d => d.split('-').reverse().join('/')).join(' a ');
  const linked = goal.id === data.timer.goalId && data.timer.mode === 'focus';
  const playing = linked && data.timer.started !== null;
  const quickAction = playing ? 'Pausar foco' : linked && active(data.timer) ? 'Continuar foco' : 'Iniciar foco';
  return `<li class="goal ${status}" data-id="${goal.id}">
    <button class="check" role="checkbox" aria-checked="${goal.done}" aria-label="${checking} ${title}"
      data-action="check" ${goal.forwarded ? 'disabled' : ''}>
      <span>${icon('check')}</span>
    </button>
    <div class="goal-body">
      <button class="goal-name" data-action="edit" title="Editar meta">${title}</button>
      <div class="meta">
        <span class="deadline" title="${dates}">${icon(goal.done ? 'check' : goal.forwarded ? 'move' : 'calendar')}${label}</span>
        <span class="${goal.priority}" title="Prioridade">${icon('flag')}${PRIORITIES[goal.priority]}</span>
        <span title="Tempo dedicado / estimado">${icon('clock')}<span class="goal-time"></span></span>
      </div>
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
  $('#transfer').disabled = !goals.some(pending);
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
  $('#goal-list').innerHTML = goals.filter(matches[filter]).map(goalRow).join('')
    || `<li class="empty">${empty[filter]}</li>`;
}

function renderHours(goals = weekGoals()) {
  const stats = weeklyStats(data, week);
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

function options(goals, placeholder, selected) {
  return `<option value="">${placeholder}</option>` + goals.map(g =>
    `<option value="${g.id}" ${g.id === selected ? 'selected' : ''}>${escapeText(g.title)}</option>`).join('');
}

function renderTimer(goals) {
  const timer = data.timer;
  for (const button of $('#modes').children) {
    button.setAttribute('aria-pressed', button.dataset.mode === timer.mode);
  }
  $('#cycle').textContent = timer.mode === 'focus'
    ? 'Sessão ' + (timer.cycle + 1) + ' de 4' : MODES[timer.mode];
  const select = $('#linked-goal');
  const linked = goalById(timer.goalId);
  const choices = goals.filter(pending);
  if (linked && !choices.includes(linked)) choices.unshift(linked);
  const placeholder = active(timer) ? 'Sem meta vinculada' : 'Vincular a uma meta';
  select.innerHTML = options(choices, placeholder, timer.goalId);
  select.disabled = active(timer);
  select.parentElement.title = timer.week && timer.week !== week
    ? 'Sessão de ' + rangeLabel(timer.week) : linked?.title || placeholder;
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
  if (lastSecond !== null && timer.mode === 'focus' && timer.week === week) renderHours();
  lastSecond = seconds;
  const time = pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
  $('#time').textContent = time;
  $('#time').classList.toggle('long-time', time.length > 5);
  $('#ring').style.strokeDashoffset = 100 * elapsed / timer.duration;
  document.title = active(timer) ? time + ' · ' + MODES[timer.mode] + ' | Projeto 2031' : 'Projeto 2031';
}

function render() {
  const goals = weekGoals();
  $('#range').textContent = rangeLabel(week);
  renderGoals(goals);
  renderHours(goals);
  renderTimer(goals);
}

function update() {
  if (!active(data.timer) && data.timer.week !== week) {
    data.timer.goalId = data.timer.week = null;
  }
  save();
  render();
}

function navigate(to) {
  week = to;
  filter = 'all';
  if (!active(data.timer) && data.timer.week && data.timer.week !== week) return update();
  rememberWeek();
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

function editGoal(goal) {
  const start = goal?.start || (monday(day) === week ? day : week);
  const end = goal?.due || shiftDate(week, 6);
  const priority = goal?.priority || 'medium';
  const priorities = Object.entries(PRIORITIES).reverse().map(([key, value]) =>
    `<option value="${key}" ${key === priority ? 'selected' : ''}>${value}</option>`).join('');
  modal(goal ? 'Editar meta' : 'Nova meta', `
    <label>Nome da meta<input name="title" maxlength="180" placeholder="O que você quer concluir?"
      value="${escapeText(goal?.title || '')}" required></label>
    <div class="fields dates">
      <label>Início<input type="date" name="start" value="${start}" min="0001-01-01" max="9999-12-31" required></label>
      <label>Prazo<input type="date" name="due" value="${end}" min="0001-01-01" max="9999-12-31" required></label>
    </div>
    <label>Prioridade<select name="priority">${priorities}</select></label>
    <div class="label">Tempo estimado${timeFields(goal?.minutes)}</div>`,
    goal ? 'Salvar alterações' : 'Adicionar meta', fields => {
      const title = fields.title.trim();
      if (!title) return 'Informe o nome da meta.';
      if (fields.start > fields.due) return 'O prazo deve ser igual ou posterior ao início.';
      if (getMinutes(fields) > 10080) return 'O tempo máximo é de 168 horas.';
      const changes = { title, start: fields.start, due: fields.due, priority: fields.priority, minutes: getMinutes(fields) };
      if (goal) Object.assign(goal, changes);
      else {
        data.goals.push({ ...changes, id: id(), week, done: false, forwarded: false });
        filter = 'all';
      }
      update();
    });
}

function deleteGoal(goal) {
  confirmAction('Excluir meta', 'Excluir “' + goal.title + '”? O tempo registrado continuará no total da semana.',
    'Excluir', () => {
      data.goals = data.goals.filter(g => g.id !== goal.id);
      for (const session of data.sessions) if (session.goalId === goal.id) session.goalId = null;
      if (data.timer.goalId === goal.id) data.timer.goalId = null;
      update();
    }, true);
}

function transfer(goals) {
  const list = goals.filter(pending);
  if (!list.length) return;
  const to = shiftDate(week, 7);
  const what = list.length === 1 ? '“' + list[0].title + '”' : list.length + ' metas pendentes';
  confirmAction('Transferir para a próxima semana',
    `Transferir ${what} para ${rangeLabel(to)}? As datas avançam 7 dias. O histórico e o tempo registrado permanecem na semana de origem.`,
    'Transferir', () => {
      if (list.some(g => shiftDate(g.due, 7).length !== 10)) return 'O novo prazo excede o limite de datas.';
      transferGoals(data, list);
      save();
      navigate(to);
    });
}

function showActions(goal, button) {
  actionGoal = goal;
  actions.querySelector('[data-action="move"]').hidden = !pending(goal);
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
      data.targets[week] = minutes;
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
      data.sessions.push({ id: id(), kind: 'manual', at: Date.now(), week,
        ms: minutes * MINUTE, goalId: fields.goalId || null });
      update();
      notify(duration(minutes) + ' de estudo registrados.');
    });
}

function showHistory() {
  const sessions = data.sessions.filter(s => s.week === week && !['short','long'].includes(s.kind)).reverse();
  const stats = weeklyStats(data, week);
  const names = { focus: 'Pomodoro', manual: 'Registro manual', partial: 'Foco interrompido' };
  const list = sessions.map(s => {
    const title = goalById(s.goalId)?.title;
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

async function importBackup(file) {
  if (!file) return;
  let backup;
  try {
    backup = JSON.parse(await file.text());
    if (!validData(backup)) throw new Error();
  } catch {
    $('.error').textContent = 'Backup inválido. Selecione um JSON exportado pelo Projeto 2031.';
    $('#file').value = '';
    return;
  }
  confirmAction('Restaurar backup',
    'Substituir os dados deste navegador, inclusive o cronômetro, por ' + backup.goals.length +
    ' metas e ' + backup.sessions.length + ' registros do arquivo?', 'Restaurar', () => {
      try { localStorage.setItem(KEY, JSON.stringify(backup)); }
      catch { return 'Não foi possível salvar o backup. Verifique o espaço e as permissões do navegador.'; }
      data = backup;
      readOnly = false;
      filter = 'all';
      if (active(data.timer)) week = data.timer.week;
      rememberWeek();
      render();
      notify('Backup restaurado.');
      tick();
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
    ${showBackup ? `<div class="label">Backup em JSON
      <div class="fields">
        <button type="button" class="outline" id="export">${icon('download')}Exportar</button>
        <button type="button" class="outline" id="import">${icon('upload')}Importar</button>
      </div>
      <input type="file" id="file" accept=".json,application/json" hidden>
    </div>` : ''}`, 'Salvar', fields => {
      for (const key of Object.keys(MODES)) data.settings[key] = Number(fields[key]);
      data.settings.sound = Boolean(fields.sound);
      if (!active(data.timer)) data.timer.duration = data.settings[data.timer.mode] * MINUTE;
      update();
    });
  if (showBackup) {
    $('#export').onclick = exportBackup;
    $('#import').onclick = () => $('#file').click();
    $('#file').onchange = event => importBackup(event.target.files[0]);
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
    if (spent(current, now) === current.duration) return tick();
    endStage(data, false, mode, now);
    if (goal) {
      data.timer.goalId = goal.id;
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
  const now = Date.now();
  if (spent(timer, now) === timer.duration) return tick();
  if (timer.started === null) prepareSound();
  startOrPause(timer, week, now);
  update();
}

function quickFocus(goal) {
  if (data.timer.mode === 'focus' && data.timer.goalId === goal.id) toggleTimer();
  else switchMode('focus', goal);
  if (matchMedia('(max-width: 820px)').matches && !dialog.open) {
    $('#pomodoro').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
}

function tick() {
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
  update();
  notify(message + ' ' + MODES[data.timer.mode] + ' disponível.', 5000);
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
    const goal = goalById(button.closest('.goal').dataset.id);
    switch (button.dataset.action) {
      case 'check':
        goal.done = !goal.done;
        if (goal.done && goal.id === data.timer.goalId && !active(data.timer)) {
          data.timer.goalId = data.timer.week = null;
        }
        update();
        document.querySelector(`[data-id="${goal.id}"] .check`)?.focus({ preventScroll: true });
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
    if (button.dataset.action === 'move') transfer([actionGoal]);
    if (button.dataset.action === 'delete') deleteGoal(actionGoal);
  };
  const hideActions = () => { if (actions.matches(':popover-open')) actions.hidePopover(); };
  const reposition = () => {
    if (actions.matches(':popover-open')) positionActions($(`[data-id="${actionGoal.id}"] [data-action="more"]`));
  };
  window.addEventListener('resize', () => {
    $('#range').textContent = rangeLabel(week);
    reposition();
  });
  window.addEventListener('scroll', reposition);
  $('#linked-goal').onchange = event => {
    data.timer.goalId = event.target.value || null;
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
  window.addEventListener('storage', event => {
    if (event.key !== KEY || !event.newValue) return;
    try {
      const fresh = JSON.parse(event.newValue);
      if (!validData(fresh)) return;
      data = fresh;
      hideActions();
      if (dialog.open) {
        dialog.close();
        notify('Dados atualizados em outra aba.');
      }
      render();
    } catch { notify('Não foi possível sincronizar os dados com a outra aba.'); }
  });
}

load();
setup();
render();
tick();
setInterval(tick, 500);
