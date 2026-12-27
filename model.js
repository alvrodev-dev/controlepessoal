'use strict';

const MINUTE = 60_000;
const DAY = 86_400_000;
const SEED_WEEK = '2026-12-21';
const PRIORITIES = { high: 'Alta', medium: 'Média', low: 'Baixa' };
const MODES = { focus: 'Foco', short: 'Pausa curta', long: 'Pausa longa' };
const id = () => crypto.getRandomValues(new Uint32Array(4)).join('-');
const pad = n => String(n).padStart(2, '0');

// O dia de hoje é local. O cálculo entre datas civis independe da duração de cada dia.
function today() {
  const date = new Date();
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

function shiftDate(date, days) {
  return new Date(Date.parse(date) + days * DAY).toISOString().split('T')[0];
}

function monday(date) {
  return shiftDate(date, -((new Date(date).getUTCDay() + 6) % 7));
}

function deadline(goal, date) {
  if (goal.done) return ['done', 'Concluída'];
  if (goal.forwarded) return ['forwarded', 'Transferida'];
  const days = (Date.parse(goal.due) - Date.parse(date)) / DAY;
  if (days < 0) return ['late', 'Atrasada há ' + -days + (days === -1 ? ' dia' : ' dias')];
  if (days === 0) return ['urgent', 'Vence hoje'];
  if (days === 1) return ['urgent', 'Vence amanhã'];
  return [days > 3 ? 'safe' : 'soon', 'Faltam ' + days + ' dias'];
}

function pending(goal) {
  return !goal.done && !goal.forwarded;
}

function byUrgency(a, b) {
  const rank = { high: 0, medium: 1, low: 2 };
  return Number(pending(b)) - Number(pending(a))
    || a.due.localeCompare(b.due)
    || rank[a.priority] - rank[b.priority];
}

function timerFor(settings, mode = 'focus', cycle = 0, goalId = null, week = null) {
  return { mode, cycle, goalId, week, duration: settings[mode] * MINUTE, elapsed: 0, started: null };
}

function initialData() {
  const settings = { focus: 25, short: 5, long: 15, sound: true };
  const goals = [
    ['Finalizar AJ Toolbox V1', 'high', 90],
    ['Testar as funcionalidades da AJ Toolbox', 'high', 30],
    ['Publicar AJ Toolbox no GitHub Pages', 'high', 30],
    ['Finalizar LAB-001 — Git e GitHub', 'medium', 60],
    ['Aplicar versionamento na SECINFOR, mediante autorização', 'medium', 30],
    ['Iniciar LAB-002 — Debian', 'medium', 60],
    ['Completar 6 horas de estudo semanal', 'medium', 360],
    ['Realizar revisão semanal do Projeto 2031', 'low', 30]
  ].map(([title, priority, minutes]) => ({
    id: id(), week: SEED_WEEK, title, priority, minutes, start: SEED_WEEK,
    due: '2026-12-27', done: false, forwarded: false
  }));
  return {
    version: 1, goals, settings, targets: { [SEED_WEEK]: 360 },
    sessions: [], timer: timerFor(settings)
  };
}

function transferGoals(data, goals) {
  for (const goal of goals.filter(pending)) {
    data.goals.push({
      ...goal, id: id(), week: shiftDate(goal.week, 7),
      start: shiftDate(goal.start, 7), due: shiftDate(goal.due, 7)
    });
    goal.forwarded = true;
  }
}

function spent(timer, now = Date.now()) {
  const current = timer.started === null ? 0 : Math.max(0, now - timer.started);
  return Math.min(timer.duration, timer.elapsed + current);
}

function active(timer) {
  return timer.started !== null || timer.elapsed > 0;
}

function startOrPause(timer, week, now = Date.now()) {
  if (timer.started !== null) {
    timer.elapsed = spent(timer, now);
    timer.started = null;
  } else {
    timer.week ??= week;
    timer.started = now;
  }
}

// Registra o tempo uma única vez quando a etapa termina ou é interrompida.
function endStage(data, complete, nextMode, now = Date.now()) {
  const timer = data.timer;
  let { mode, cycle } = timer;
  const ms = spent(timer, now);
  if (complete || (mode === 'focus' && ms > 0)) {
    data.sessions.push({
      id: id(), week: timer.week, goalId: timer.goalId, kind: complete ? mode : 'partial',
      ms, at: complete ? timer.started + timer.duration - timer.elapsed : now
    });
  }
  if (complete && mode === 'focus') {
    cycle = (cycle + 1) % 4;
    nextMode = cycle === 0 ? 'long' : 'short';
  }
  const goal = data.goals.find(g => g.id === timer.goalId && pending(g));
  data.timer = timerFor(data.settings, nextMode || 'focus', cycle, goal?.id, goal?.week);
}

function weeklyStats(data, week, now = Date.now()) {
  const stats = { total: 0, goalTime: new Map(), completed: 0, manual: 0 };
  function count(goalId, ms) {
    stats.total += ms;
    if (goalId) stats.goalTime.set(goalId, (stats.goalTime.get(goalId) || 0) + ms);
  }
  for (const session of data.sessions) {
    if (session.week !== week || ['short', 'long'].includes(session.kind)) continue;
    if (session.kind === 'focus') stats.completed++;
    if (session.kind === 'manual') stats.manual++;
    count(session.goalId, session.ms);
  }
  const timer = data.timer;
  if (timer.mode === 'focus' && timer.week === week) count(timer.goalId, spent(timer, now));
  return stats;
}

// A mesma validação protege a leitura local e a restauração de um backup.
function validData(data) {
  const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
  const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
    && Number.isFinite(Date.parse(v)) && shiftDate(v, 0) === v;
  const week = v => date(v) && monday(v) === v;
  const validId = v => typeof v === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(v);
  const timestamp = v => integer(v, 0, 8640000000000000);
  if (!record(data) || data.version !== 1 || !Array.isArray(data.goals)
      || !Array.isArray(data.sessions) || !record(data.settings)
      || !record(data.targets) || !record(data.timer)) return false;
  const { settings, timer, targets, goals, sessions } = data;
  if (typeof settings.sound !== 'boolean'
      || Object.keys(MODES).some(mode => !integer(settings[mode], 1, 180))
      || Object.entries(targets).some(([key, value]) => !week(key) || !integer(value, 1, 10080))) return false;
  const ids = new Map();
  for (const g of goals) {
    if (!record(g) || !validId(g.id) || ids.has(g.id) || !week(g.week) ||
        typeof g.title !== 'string' || !g.title.trim() || g.title.length > 180 ||
        !date(g.start) || !date(g.due) || g.due < g.start ||
        typeof g.priority !== 'string' || !Object.hasOwn(PRIORITIES, g.priority) || !integer(g.minutes, 0, 10080) ||
        typeof g.done !== 'boolean' || typeof g.forwarded !== 'boolean') return false;
    ids.set(g.id, g.week);
  }
  const linked = item => item.goalId === null || (validId(item.goalId) && ids.get(item.goalId) === item.week);
  const sessionIds = new Set();
  for (const s of sessions) {
    if (!record(s) || !validId(s.id) || sessionIds.has(s.id) || !week(s.week) || !linked(s)
        || !timestamp(s.at) || !integer(s.ms, 1, 10080 * MINUTE)
        || !['manual','partial','focus','short','long'].includes(s.kind)) return false;
    sessionIds.add(s.id);
  }
  return typeof timer.mode === 'string' && Object.hasOwn(MODES, timer.mode) && integer(timer.cycle, 0, 3)
    && integer(timer.duration, MINUTE, 180 * MINUTE) && integer(timer.elapsed, 0, timer.duration - 1)
    && (timer.started === null || timestamp(timer.started))
    && ((timer.week === null && !active(timer) && timer.goalId === null) || week(timer.week))
    && linked(timer);
}
