'use strict';

const MINUTE = 60_000;
const DAY = 86_400_000;
const HOME = '00000000-0000-4000-8000-000000000001';
const AREA_ICONS = {
  target: 'Alvo', shield: 'Escudo', sun: 'Sol', book: 'Livro',
  case: 'Trabalho', heart: 'Coração', flag: 'Bandeira', star: 'Estrela'
};
const AREA_COLORS = {
  '#35baff': 'Azul', '#49cf9a': 'Verde', '#b397ff': 'Lilás', '#efb951': 'Dourado',
  '#ff8e69': 'Laranja', '#f58fb9': 'Rosa', '#52d7df': 'Ciano', '#b4c2d7': 'Prata'
};
const PRIORITIES = { high: 'Alta', medium: 'Média', low: 'Baixa' };
const MODES = { focus: 'Foco', short: 'Pausa curta', long: 'Pausa longa' };
const id = () => crypto.randomUUID();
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

function timerFor(settings, mode = 'focus', cycle = 0, goal = null) {
  return {
    mode, cycle, goalId: goal?.id ?? null, areaId: goal?.areaId ?? null, week: goal?.week ?? null,
    duration: settings[mode] * MINUTE, elapsed: 0, started: null
  };
}

function initialAreas(targets) {
  return [
    { id: HOME, name: 'Projeto 2031', icon: 'target', color: '#35baff', targets },
    { id: id(), name: '5º BI AMV', icon: 'shield', color: '#49cf9a', targets: {} },
    { id: id(), name: 'Espiritual', icon: 'sun', color: '#b397ff', targets: {} }
  ];
}

function initialData() {
  const settings = { focus: 25, short: 5, long: 15, sound: true };
  return {
    version: 3, goals: [], settings, areas: initialAreas({}),
    sessions: [], timer: timerFor(settings)
  };
}

// Mudar de área preserva a mesma meta. Transferir de semana cria uma nova ocorrência.
const DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'S?b', 'Dom'];

function seriesOf(data, goal) {
  return goal.recurrence ? data.goals.filter(g => g.recurrence?.id === goal.recurrence.id) : [goal];
}

// Cada data tem um ID pr?prio para manter os v?nculos do timer e das sess?es.
function expandWeek(data, week) {
  const templates = new Map();
  const existing = new Set();
  for (const g of data.goals) {
    if (!g.recurrence) continue;
    templates.set(g.recurrence.id, g);
    existing.add(g.recurrence.id + g.start);
  }
  for (const [key, g] of templates) {
    DAYS.forEach((_, i) => {
      const date = shiftDate(week, i);
      if (date < g.recurrence.from || !(g.recurrence.days & (1 << i)) || existing.has(key + date)) return;
      data.goals.push({ ...g, id: id(), week, start: date, due: date, done: false });
    });
  }
}

function moveGoal(data, goal, areaId) {
  goal.areaId = areaId;
  for (const session of data.sessions) {
    if (session.goalId === goal.id) session.areaId = areaId;
  }
  if (data.timer.goalId === goal.id) data.timer.areaId = areaId;
}

function removeArea(data, areaId) {
  if (areaId === HOME) return;
  data.areas = data.areas.filter(a => a.id !== areaId);
  data.goals = data.goals.filter(g => g.areaId !== areaId);
  data.sessions = data.sessions.filter(s => s.areaId !== areaId);
  if (data.timer.areaId === areaId) {
    data.timer = timerFor(data.settings, data.timer.mode, data.timer.cycle);
  }
}

function transferGoals(data, goals) {
  for (const goal of goals.filter(g => !g.recurrence && pending(g))) {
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

function startOrPause(timer, week, areaId, now = Date.now()) {
  if (timer.started !== null) {
    timer.elapsed = spent(timer, now);
    timer.started = null;
  } else {
    timer.week ??= week;
    timer.areaId ??= areaId;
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
      id: id(), week: timer.week, areaId: timer.areaId, goalId: timer.goalId, kind: complete ? mode : 'partial',
      ms, at: complete ? timer.started + timer.duration - timer.elapsed : now
    });
  }
  if (complete && mode === 'focus') {
    cycle = (cycle + 1) % 4;
    nextMode = cycle === 0 ? 'long' : 'short';
  }
  const goal = data.goals.find(g => g.id === timer.goalId && pending(g));
  data.timer = timerFor(data.settings, nextMode || 'focus', cycle, goal);
}

function weeklyStats(data, week, areaId, now = Date.now()) {
  const stats = { total: 0, goalTime: new Map(), completed: 0, manual: 0 };
  function count(goalId, ms) {
    stats.total += ms;
    if (goalId) stats.goalTime.set(goalId, (stats.goalTime.get(goalId) || 0) + ms);
  }
  for (const session of data.sessions) {
    if (session.areaId !== areaId || session.week !== week || ['short', 'long'].includes(session.kind)) continue;
    if (session.kind === 'focus') stats.completed++;
    if (session.kind === 'manual') stats.manual++;
    count(session.goalId, session.ms);
  }
  const timer = data.timer;
  if (timer.mode === 'focus' && timer.areaId === areaId && timer.week === week) count(timer.goalId, spent(timer, now));
  return stats;
}

// A migração só altera o objeto recém-lido. O JSON original permanece intacto.
function readData(raw) {
  const data = JSON.parse(raw);
  if (data?.version === 1) {
    data.version = 2;
    data.areas = initialAreas(data.targets);
    data.areas[0].id = 'projeto-2031';
    delete data.targets;
    for (const goal of data.goals) goal.areaId = 'projeto-2031';
    for (const session of data.sessions) session.areaId = 'projeto-2031';
    data.timer.areaId = data.timer.week === null ? null : 'projeto-2031';
  }
  if (data?.version === 2) {
    // Validar antes de trocar IDs para nunca mascarar duplicatas ou vínculos quebrados.
    if (!validData(data, true)) throw new Error('Backup antigo inválido.');
    const areas = new Map(data.areas.map((a, i) => [a.id, i === 0 ? HOME : id()]));
    const goals = new Map(data.goals.map(g => [g.id, id()]));
    for (const area of data.areas) area.id = areas.get(area.id);
    for (const goal of data.goals) {
      goal.id = goals.get(goal.id);
      goal.areaId = areas.get(goal.areaId);
    }
    for (const session of data.sessions) session.id = id();
    for (const item of [...data.sessions, data.timer]) {
      item.areaId = areas.get(item.areaId) ?? null;
      item.goalId = goals.get(item.goalId) ?? null;
    }
    data.version = 3;
  }
  if (!validData(data)) throw new Error('Dados inválidos.');
  // Nunca encaminhar atributos extras de um arquivo importado para o servidor.
  const fields = (row, keys) => Object.fromEntries(keys.map(key => [key, row[key]]));
  return {
    version: 3,
    settings: fields(data.settings, ['focus', 'short', 'long', 'sound']),
    timer: fields(data.timer, ['mode', 'cycle', 'duration', 'elapsed', 'started', 'areaId', 'goalId', 'week']),
    areas: data.areas.map(a => fields(a, ['id', 'name', 'icon', 'color', 'targets'])),
    goals: data.goals.map(g => fields(g, ['id', 'areaId', 'week', 'title', 'priority', 'minutes', 'start', 'due', 'done', 'forwarded', 'recurrence', 'startTime'])),
    sessions: data.sessions.map(s => fields(s, ['id', 'areaId', 'week', 'goalId', 'kind', 'ms', 'at']))
  };
}

// JSONB não garante ordem de chaves. A ordem das abas, ao contrário, importa.
function sameBackup(expected, actual) {
  function normalize(document) {
    const byId = (a, b) => a.id.localeCompare(b.id);
    return JSON.stringify({
      ...document,
      goals: [...document.goals].sort(byId),
      sessions: [...document.sessions].sort(byId)
    }, (_, value) => value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
      : value);
  }
  return normalize(expected) === normalize(actual);
}

// A mesma validação protege a leitura local e a restauração de um backup.
function validData(data, legacy = false) {
  const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
  const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
    && Number.isFinite(Date.parse(v)) && shiftDate(v, 0) === v;
  const week = v => date(v) && monday(v) === v;
  const pattern = legacy ? /^[a-zA-Z0-9-]{1,80}$/ : /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
  const validId = v => typeof v === 'string' && pattern.test(v);
  const timestamp = v => integer(v, 0, 8640000000000000);
  if (!record(data) || data.version !== (legacy ? 2 : 3) || !Array.isArray(data.goals)
      || !Array.isArray(data.sessions) || !record(data.settings)
      || !Array.isArray(data.areas) || data.areas[0]?.id !== (legacy ? 'projeto-2031' : HOME) || !record(data.timer)) return false;
  const { settings, timer, areas, goals, sessions } = data;
  if (typeof settings.sound !== 'boolean'
      || Object.keys(MODES).some(mode => !integer(settings[mode], 1, 180))) return false;
  const areaIds = new Set();
  const names = new Set();
  for (const a of areas) {
    if (!record(a) || !validId(a.id) || areaIds.has(a.id) ||
        typeof a.name !== 'string' || !a.name.trim() || a.name.length > 40 || names.has(a.name.trim().toLowerCase()) ||
        typeof a.icon !== 'string' || !Object.hasOwn(AREA_ICONS, a.icon) ||
        typeof a.color !== 'string' || !Object.hasOwn(AREA_COLORS, a.color) ||
        !record(a.targets) || Object.entries(a.targets).some(([key, value]) => !week(key) || !integer(value, 1, 10080))) return false;
    areaIds.add(a.id);
    names.add(a.name.trim().toLowerCase());
  }
  const ids = new Map();
  for (const g of goals) {
    if (!record(g) || !validId(g.id) || ids.has(g.id) || !areaIds.has(g.areaId) || !week(g.week) ||
        typeof g.title !== 'string' || !g.title.trim() || g.title.length > 180 ||
        !date(g.start) || !date(g.due) || g.due < g.start ||
        typeof g.priority !== 'string' || !Object.hasOwn(PRIORITIES, g.priority) || !integer(g.minutes, 0, 10080) ||
        typeof g.done !== 'boolean' || typeof g.forwarded !== 'boolean') return false;
    if (g.startTime !== undefined && (typeof g.startTime !== 'string' || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(g.startTime))) return false;
    const rule = g.recurrence;
    if (rule != null && (!record(rule) || !validId(rule.id) || !integer(rule.days, 1, 127)
        || !date(rule.from) || rule.from > g.start || g.start !== g.due || monday(g.start) !== g.week
        || g.forwarded || !(rule.days & (1 << ((new Date(g.start).getUTCDay() + 6) % 7))))) return false;
    ids.set(g.id, g);
  }
  const linked = item => item.goalId === null ||
    (ids.has(item.goalId) && ids.get(item.goalId).week === item.week && ids.get(item.goalId).areaId === item.areaId);
  const sessionIds = new Set();
  for (const s of sessions) {
    if (!record(s) || !validId(s.id) || sessionIds.has(s.id) || !areaIds.has(s.areaId) || !week(s.week) || !linked(s)
        || !timestamp(s.at) || !integer(s.ms, 1, 10080 * MINUTE)
        || !['manual','partial','focus','short','long'].includes(s.kind)) return false;
    sessionIds.add(s.id);
  }
  return typeof timer.mode === 'string' && Object.hasOwn(MODES, timer.mode) && integer(timer.cycle, 0, 3)
    && integer(timer.duration, MINUTE, 180 * MINUTE) && integer(timer.elapsed, 0, timer.duration - 1)
    && (timer.started === null || timestamp(timer.started))
    && ((timer.week === null && timer.areaId === null && !active(timer) && timer.goalId === null)
      || (week(timer.week) && areaIds.has(timer.areaId)))
    && linked(timer);
}
