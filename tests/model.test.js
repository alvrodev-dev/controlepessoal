'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const model = { crypto: require('node:crypto'), structuredClone, AbortSignal };
for (const file of ['model.js', 'cloud.js']) {
  const source = readFileSync(join(__dirname, '..', file), 'utf8');
  runInNewContext(source + (file === 'cloud.js' ? '\nthis.Store = AccountStore;' : ''), model);
}
const week = '2026-12-21';
const minute = 60000;

test('carrega metas sem horário retornadas pelo Supabase junto com metas agendadas', async () => {
  const account = new model.Store({}, { id: model.crypto.randomUUID() });
  const document = load();
  model.transferGoals(document, document.goals);
  document.goals[0].startTime = null;
  document.goals[1].startTime = '08:30';
  account.rpc = async () => ({ document, revision: 2, migrated: false, supportsStartTime: true });
  const result = await account.read();
  assert.equal(result.document.goals[0].startTime, undefined);
  assert.equal(result.document.goals[1].startTime, '08:30');
});

test('horário opcional permanece no backup e na transferência semanal', () => {
  const data = load();
  data.goals[0].startTime = '07:30';
  model.transferGoals(data, data.goals);
  assert.equal(load(data).goals[1].startTime, '07:30');
  data.goals[0].startTime = '24:01';
  assert.throws(() => load(data));
});

test('recorrências repetem sem duplicar, com conclusão e tempo independentes', () => {
  for (const [days, total] of [[127, 7], [31, 5], [21, 3]]) {
    const data = load();
    const first = data.goals[0];
    first.due = first.start;
    first.recurrence = { id: model.crypto.randomUUID(), days, from: week };
    first.done = true;
    model.expandWeek(data, week);
    model.expandWeek(data, week);
    model.expandWeek(data, '2026-12-14');
    assert.equal(data.goals.length, total);
    const restored = load(data);
    model.expandWeek(restored, '2026-12-28');
    assert.equal(restored.goals.length, total * 2);
    assert.equal(restored.goals.filter(g => g.done).length, 1);
    assert.equal(model.weeklyStats(restored, '2026-12-28', first.areaId).total, 0);
    assert.ok(model.validData(restored));
  }
});

test('primeira abertura simultânea relê a conta criada pelo outro dispositivo', async () => {
  const account = new model.Store({}, { id: model.crypto.randomUUID() });
  const remote = { revision: 1, migrated: false, document: model.initialData() };
  const calls = [];
  account.rpc = async name => {
    calls.push(name);
    if (calls.length === 1) return null;
    if (name === 'p2031_write') throw { code: '40001' };
    return remote;
  };
  assert.equal(await account.read(), remote);
  assert.deepEqual(calls, ['p2031_read', 'p2031_write', 'p2031_read']);
});

test('gravação recusada não avança a revisão nem modifica a cópia confirmada', async () => {
  const account = new model.Store({}, { id: model.crypto.randomUUID() });
  const document = model.initialData();
  account.accept({ document, revision: 4, migrated: false });
  document.areas[1].name = 'Alterada';
  account.rpc = async (name, args) => {
    assert.equal(name, 'p2031_write');
    assert.equal(args.base_revision, 4);
    assert.equal(args.changes.areas.length, 1);
    throw { code: '40001' };
  };
  await assert.rejects(account.write(document), { code: '40001' });
  assert.equal(account.revision, 4);
  assert.notEqual(account.saved.areas[1].name, 'Alterada');
  account.rpc = async () => ({ document, migrated: false });
  await assert.rejects(account.read(), /Resposta inválida/);
});

test('Realtime filtra a conta, ignora revisões antigas e consulta ao reconectar', () => {
  const user = { id: model.crypto.randomUUID() };
  let send, status, reads = 0;
  const channel = {
    on(type, options, callback) {
      assert.equal(type, 'postgres_changes');
      assert.equal(options.filter, 'user_id=eq.' + user.id);
      assert.equal(options.table, 'user_settings');
      send = callback;
      return this;
    },
    subscribe(callback) { status = callback; return this; }
  };
  const account = new model.Store({ channel: () => channel }, user);
  account.revision = 5;
  account.subscribe(() => reads++, () => {});
  status('SUBSCRIBED');
  for (const revision of [4, 5, 6]) send({ new: { revision } });
  assert.equal(reads, 2);
  status('CHANNEL_ERROR');
  assert.equal(account.live, false);
  status('SUBSCRIBED');
  assert.equal(account.live, true);
  assert.equal(reads, 3);
});

function legacy() {
  return {
    version: 1, settings: { focus: 30, short: 6, long: 12, sound: false },
    targets: { [week]: 75, '2026-12-28': 105 },
    goals: [{
      id: '10-20', week, title: 'Leitura', start: week, due: '2026-12-25',
      priority: 'high', minutes: 60, done: false, forwarded: false
    }],
    sessions: [
      { id: '1', week, goalId: '10-20', kind: 'manual', at: 100, ms: minute },
      { id: '2', week, goalId: '10-20', kind: 'focus', at: 200, ms: 30 * minute },
      { id: '3', week, goalId: null, kind: 'short', at: 300, ms: 6 * minute }
    ],
    timer: { mode: 'focus', week, goalId: '10-20', cycle: 1, started: null, elapsed: minute, duration: 30 * minute }
  };
}
const load = (data = legacy()) => model.readData(JSON.stringify(data));

test('v1 mantém configurações, duas semanas, vínculos e foco pausado', () => {
  const original = legacy();
  const data = load(original);
  assert.equal(data.version, 3);
  assert.deepEqual(structuredClone(data.settings), original.settings);
  assert.deepEqual(structuredClone(data.areas[0].targets), original.targets);
  assert.equal(data.areas.length, 3);
  assert.equal(data.timer.goalId, data.goals[0].id);
  assert.equal(data.timer.goalId, data.sessions[0].goalId);
  assert.equal(data.timer.areaId, data.areas[0].id);
  assert.equal(model.weeklyStats(data, week, data.timer.areaId).total, 32 * minute);
  assert.equal(model.weeklyStats(data, week, data.areas[1].id).total, 0);
  assert.equal(JSON.stringify(load(data)), JSON.stringify(data));
});

test('v2 converte os IDs da área personalizada e de suas atividades juntos', () => {
  const old = legacy();
  old.version = 2;
  old.areas = [
    { id: 'projeto-2031', name: 'Projeto 2031', color: '#35baff', icon: 'target', targets: {} },
    { id: 'area-2', name: 'Livros', color: '#49cf9a', icon: 'book', targets: old.targets }
  ];
  delete old.targets;
  for (const item of [...old.goals, ...old.sessions, old.timer]) item.areaId = 'area-2';
  const data = load(old);
  assert.equal(data.areas[1].id, data.timer.areaId);
  assert.equal(data.areas[1].id, data.sessions[2].areaId);
  assert.equal(data.areas[1].targets[week], 75);
  assert.equal(data.areas[1].name, 'Livros');
  assert.equal(model.weeklyStats(data, week, data.areas[0].id).total, 0);
});

test('conferência do backup ignora a ordenação do banco, detecta perdas e descarta campos extras', () => {
  const source = legacy();
  source.goals[0].extra = 'ignorar';
  const data = load(source);
  assert.ok(!('extra' in data.goals[0]));
  const remote = structuredClone(data);
  remote.sessions.reverse();
  assert.ok(model.sameBackup(data, remote));
  remote.sessions[0].ms++;
  assert.ok(!model.sameBackup(data, remote));
});

test('rejeita IDs duplicados, referências cruzadas, cores inválidas e datas impossíveis', () => {
  const old = legacy();
  old.goals.push(old.goals[0]);
  assert.throws(() => load(old));
  for (const change of [
    d => { d.sessions[1].areaId = d.areas[1].id; },
    d => { d.areas[1].color = 'invalid'; },
    d => { d.timer.week = '2026-12-28'; },
    d => { d.goals[0].due = '2026-12-32'; },
    d => { d.areas[0].id = d.areas[1].id; }
  ]) {
    const data = load();
    change(data);
    assert.throws(() => load(data));
  }
});

test('mover muda a área do tempo registrado, transferir de semana conserva o histórico', () => {
  const data = load();
  const before = structuredClone(data);
  const [home, destination] = data.areas;
  model.moveGoal(data, data.goals[0], destination.id);
  const diff = model.changesSince(before, data);
  assert.equal(diff.goals.length, 1);
  assert.equal(diff.sessions.length, 2);
  assert.equal(diff.areas.length, 0);
  assert.equal(diff.timer.areaId, destination.id);
  assert.equal(model.weeklyStats(data, week, home.id).total, 0);
  model.transferGoals(data, data.goals);
  assert.ok(data.goals[0].forwarded);
  assert.equal(data.goals[1].due, '2027-01-01');
  assert.equal(data.goals[1].areaId, destination.id);
  assert.equal(model.weeklyStats(data, week, destination.id).total, 32 * minute);
  assert.equal(model.weeklyStats(data, '2026-12-28', destination.id).total, 0);
  assert.ok(model.validData(data));
});

test('Pomodoro sem meta mantém semana e área durante pausas e trocas', () => {
  const data = model.initialData();
  const [home, area] = data.areas;
  model.startOrPause(data.timer, week, area.id, 0);
  model.startOrPause(data.timer, '2026-12-28', home.id, minute);
  model.startOrPause(data.timer, '2026-12-28', home.id, 2 * minute);
  model.endStage(data, false, 'short', 3 * minute);
  assert.equal(data.sessions[0].kind, 'partial');
  assert.equal(model.weeklyStats(data, week, area.id).total, 2 * minute);
  assert.equal(model.weeklyStats(data, week, home.id).total, 0);
  assert.ok(model.validData(data));
});

test('área inicial permanece fixa e a exclusão remove todas as referências da outra área', () => {
  const data = load();
  const [home, other] = data.areas;
  model.removeArea(data, home.id);
  assert.equal(data.areas.length, 3);
  model.moveGoal(data, data.goals[0], other.id);
  const before = structuredClone(data);
  model.removeArea(data, other.id);
  const diff = model.changesSince(before, data);
  assert.equal(diff.deletedAreas[0], other.id);
  assert.equal(diff.deletedGoals.length, 1);
  assert.equal(diff.deletedSessions.length, 2);
  assert.equal(diff.areas[0].position, 1);
  assert.equal(data.timer.areaId, null);
  assert.equal(data.sessions.length, 1);
  assert.ok(model.validData(data));
});
