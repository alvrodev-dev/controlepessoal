'use strict';

// Calcula o conjunto mínimo de linhas a enviar à transação. A ordem das abas
// também faz parte dos dados, mesmo quando o restante do objeto não mudou.
function changesSince(previous, next) {
  const changes = { settings: next.settings, timer: next.timer };
  for (const [key, removed] of [['areas', 'deletedAreas'], ['goals', 'deletedGoals'], ['sessions', 'deletedSessions']]) {
    const old = new Map(previous?.[key].map((row, i) => [row.id, { row, i }]));
    changes[key] = [];
    next[key].forEach((row, i) => {
      const before = old.get(row.id);
      old.delete(row.id);
      if (!before || (key === 'areas' && before.i !== i) || JSON.stringify(before.row) !== JSON.stringify(row)) {
        changes[key].push(key === 'areas' ? { ...row, position: i } : row);
      }
    });
    changes[removed] = [...old.keys()];
  }
  return changes;
}

class AccountStore {
  constructor(client, user) {
    this.client = client;
    this.user = user;
    this.revision = 0;
    this.migrated = false;
    this.saving = false;
    this.live = false;
  }

  async rpc(name, args = {}) {
    const { data, error } = await this.client.rpc(name, { account_id: this.user.id, ...args })
      .abortSignal(AbortSignal.timeout(20000));
    if (error) throw error;
    return data;
  }

  async read() {
    let result = await this.rpc('p2031_read');
    if (!result && !this.revision) {
      try {
        await this.write(initialData());
        result = await this.rpc('p2031_read');
      } catch (error) {
        // Outra janela pode ter inicializado a conta no mesmo instante.
        if (error.code !== '40001') throw error;
        result = await this.rpc('p2031_read');
      }
    }
    if (!validData(result?.document) || !Number.isSafeInteger(result.revision) ||
        result.revision < 1 || typeof result.migrated !== 'boolean') throw new Error('Resposta inválida.');
    this.supportsStartTime = result.supportsStartTime === true;
    this.supportsRecurrence = result.supportsRecurrence === true;
    for (const goal of result.document.goals) {
      if (goal.recurrence === null) delete goal.recurrence;
      if (goal.startTime === null) delete goal.startTime;
    }
    return result;
  }

  async write(document, operation = 'save') {
    if (!validData(document)) throw new Error('Dados inválidos.');
    const revision = await this.rpc('p2031_write', {
      base_revision: this.revision, operation,
      changes: changesSince(operation === 'save' ? this.saved : null, document)
    });
    if (revision !== this.revision + 1) throw new Error('Revisão inválida.');
    return { revision, document, migrated: this.migrated || operation === 'migrate' };
  }

  accept(result) {
    this.revision = result.revision;
    this.migrated = result.migrated;
    this.saved = structuredClone(result.document);
  }

  subscribe(refresh, status) {
    // Cada edição confirma uma única revisão. Reconsultar pela RPC cobre
    // exclusões e operações com várias tabelas sem publicar o histórico.
    this.channel = this.client.channel('projeto2031-' + this.user.id)
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'user_settings', filter: 'user_id=eq.' + this.user.id
      }, event => {
        if (event.new.revision > this.revision) refresh();
      })
      .subscribe(state => {
        this.live = state === 'SUBSCRIBED';
        status();
        if (this.live) refresh();
      });
  }

  close() {
    if (this.channel) this.client.removeChannel(this.channel);
  }
}
