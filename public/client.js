import { recoverCredits, checkpoint, activity, channel, istStart, raw, stats, transaction, voucherTotal, wallets } from './model.js';

const address = globalThis.pulseAddress;
const KEY = 'community:data:' + address;
const BALANCE_MAX_AGE = 95_000;
const MAX_AGE = 95_000;
const DETAIL_BATCH = 8;
const STOP = 30;
const empty = () => ({ parts: Object.fromEntries(wallets.map(name => [name, {}])), details: {}, asOf: null, completeAt: null });

function restore(storage) {
  try {
    const value = JSON.parse(storage.getItem(KEY));
    if (!value) return empty();
    const parts = value.parts?.wallet ?? {};
    const retained = new Set([
      ...(parts.transactions?.data ?? []).map(row => row.hash),
      ...(parts.channels?.data ?? []).map(row => row.settlement?.hash),
    ]);
    const details = {};
    for (const [hash, detail] of Object.entries(value.details ?? {})) {
      if (!retained.has(hash)) continue;
      if (detail.recipients) detail.recipients = { wallet: detail.recipients.wallet ?? [] };
      details[hash] = detail;
    }
    const current = { parts: { wallet: parts }, details, limits: value.limits,
      asOf: value.asOf, completeAt: value.completeAt };
    try { if(storage.getItem("community:address")===address) storage.setItem(KEY, JSON.stringify(current)); } catch { /* Use in-memory state. */ }
    return current;
  } catch { /* Fresh boot. */ }
  return empty();
}

export function createMonitor({ fetcher = fetch, storage = localStorage, now = Date.now, update = () => {} } = {}) {
  const state = restore(storage);
  const failures = new Map();
  const active = new Map();
  const started = new Map();
  const reconciled = new Map();
  const refreshInterval = 60_000;
  let detailsTask = null;
  let detailDue = 0;
  const recentFailures = new Set();

  const mark = (key, error) => {
    const previous = failures.get(key);
    const count = (previous?.count ?? 0) + 1;
    failures.set(key, { count, until: now() + Math.max(error.retry ?? 0, Math.min(300, 12 * 2 ** (count - 1))) * 1000 });
    recentFailures.add(key);
  };

  async function get(path, observe = () => {}, manual = false) {
    const response = await fetcher('./api/' + path, { headers: {'X-Wallet':address,...(manual ? {'X-Pulse-Refresh':'1'} : {})}, signal: AbortSignal.timeout(14_000), cache: 'no-store' });
    const header = response.headers.get('Retry-After');
    const retry = header && (/^\d+$/.test(header) ? Number(header) : Math.ceil((Date.parse(header) - now()) / 1000));
    if (!response.ok) {
      throw Object.assign(new Error(`Provider HTTP ${response.status}`), { retry: Math.max(0, retry) || 0 });
    }
    const blockTime = path.startsWith('balance/') ? Number(response.headers.get('X-Pulse-Block-Time')) : 0;
    const fetchedAtHeader = blockTime || Number(response.headers.get('X-FLOP-Fetched-At'));
    const fetchedAt = Number.isSafeInteger(fetchedAtHeader) && fetchedAtHeader > 0 ? fetchedAtHeader : null;
    const isStale = response.headers.get('X-FLOP-Stale') === '1'
      || (fetchedAt != null && now() - fetchedAt > (path.startsWith('balance/') ? BALANCE_MAX_AGE : MAX_AGE));
    if (isStale) observe({ stale: true, at: fetchedAt ?? now(), retry });
    else if (fetchedAt != null) observe({ stale: false, at: fetchedAt });
    return response.json();
  }

  async function component(owner, id, read, manual) {
    const key = owner + '/' + id;
    if (failures.get(key)?.until > now()) {
      recentFailures.add(key);
      return false;
    }
    try {
      let observedAt = null;
      let observedStale = false;
      let data = await read(path => get(path, ({ stale, at, retry }) => {
        if (retry > 0) mark(key, { retry });
        if (stale) observedStale = true;
        observedAt = observedAt == null ? at : Math.min(observedAt, at);
      }, manual));
      const parts = owner ? state.parts[owner] : state;
      const effectiveAt = observedAt ?? now();
      if ((id === 'balance' && parts.balance?.at > effectiveAt)
          || (id === 'vouchers' && parts.credit?.data?.head > data.finalizedBlock)) {
        recentFailures.add(key);
        return false;
      }
      if (observedStale) {
        recentFailures.add(key);
        if (parts[id]?.at > effectiveAt) {
          parts[id].stale = true;
          return false;
        }
      }
      if (id === 'vouchers') {
        const gross = voucherTotal(data);
        const prior = parts.vouchers;
        if (prior && raw(prior.data) > BigInt(gross)) throw Error('Voucher total regressed');
        try {
          const credit = checkpoint(owner, data, parts.credit?.data, now());
          parts.credit = { data: credit, at: effectiveAt, stale: observedStale };
        } catch {
          if (parts.credit) parts.credit.stale = true;
        }
        data = gross;
      }
      const record = { data, at: effectiveAt, stale: observedStale };
      if (owner) state.parts[owner][id] = record;
      else state[id] = record;
      if (!observedStale) {
        failures.delete(key);
        recentFailures.delete(key);
      }
      return !observedStale;
    } catch (error) {
      mark(key, error);
      return false;
    }
  }

  async function paginate(id, name, day, read) {
    const seen = new Map();
    const previous = new Map((state.parts[name][id]?.data ?? []).map(row => [row.hash ?? row.id, row]));
    let lastTime = Infinity;
    let expected = null;
    function finish(coveredSince) {
      for (const last of previous.values()) {
        if (id === 'transactions' && last.finalized && last.timestamp >= coveredSince && !seen.has(last.hash)) {
          seen.set(last.hash,last);
        }
        if (id === 'channels' && last.settlement?.finalized && !seen.has(last.id)) {
          throw new Error('Previously finalized channel missing from index');
        }
      }
      reconciled.set(id, now());
      return id === "transactions" ? [...seen.values()].sort((a,b)=>b.timestamp-a.timestamp) : [...seen.values()];
    }
    for (let i = 0; i < STOP; i++) {
      const offset = i * 100;
      const body = await read(`${id}/${name}?offset=${offset}`);
      const isTx = id === 'transactions';
      const rows = isTx ? body : body.data;
      if (!Array.isArray(rows)) throw new Error('Incomplete page');
      if (!isTx) {
        const p = body.pagination;
        if (p?.offset !== offset || !Number.isSafeInteger(p.total) || typeof p.hasMore !== 'boolean'
            || (expected != null && p.total !== expected)) throw new Error('Channel pagination changed');
        expected = p.total;
      }
      let oldest = Infinity;
      for (const row of rows) {
        const entry = isTx ? transaction(row) : channel(row);
        if (isTx && entry.timestamp > lastTime) throw new Error('Transaction pagination changed');
        if (isTx) lastTime = oldest = entry.timestamp;
        const key = isTx ? entry.hash : entry.id;
        const last = previous.get(key);
        if (isTx && !entry.finalityConflict && last?.finalized && last.blockHash === entry.blockHash && last.status === entry.status) {
          entry.finalized = true;
        }
        if (!isTx && Number.isSafeInteger(last?.statusBlock) && entry.statusBlock < last.statusBlock) {
          throw new Error('Channel status snapshot moved backwards');
        }
        if (!isTx && !entry.settlement?.finalityConflict && last?.settlement?.finalized && entry.settlement?.blockHash === last.settlement.blockHash
            && entry.settlement?.hash === last.settlement.hash) entry.settlement.finalized = true;
        const old = seen.get(key);
        if (old && JSON.stringify(old) !== JSON.stringify(entry)) throw new Error('Inconsistent duplicate');
        seen.set(key, entry);
      }
      // Only reuse a complete, contiguous finalized tail. Older open channels
      // can settle at any time and must still be fetched on every pass.
      if (i === 0 && rows.length === 100 && seen.size === 100 && previous.size > 100
          && now() - (reconciled.get(id) ?? -Infinity) < 300000) {
        const prior = [...previous.values()];
        const lastKey = [...seen.keys()].at(-1);
        const anchor = prior.findIndex(row => (row.hash ?? row.id) === lastKey);
        const tail = prior.slice(anchor + 1);
        const immutable = isTx
          ? tail.every(row => row.finalized && row.timestamp <= oldest)
          : tail.every(row => row.status === 'settled' && row.settlement?.finalized && row.payment === 'PAID'
              || row.status === 'timedout' && row.payment === 'REFUNDED');
        if (anchor >= 0 && immutable && (isTx ? tail.at(-1)?.timestamp < day : expected === seen.size + tail.length)
            && prior.slice(0, anchor+1).every(row => seen.has(row.hash ?? row.id))
            && tail.every(row => !seen.has(row.hash ?? row.id))) {
          return [...seen.values(), ...tail];
        }
      }
      if (isTx && rows.length < 100) return finish(-Infinity);
      if (isTx && oldest < day && seen.size >= 20) return finish(oldest);
      if (!isTx && !body.pagination.hasMore && seen.size === expected) return finish(-Infinity);
      if (!rows.length) break;
    }
    throw new Error('History coverage incomplete');
  }

  async function refreshDetails() {
    const rows = new Map();
    const add = (name, row) => {
      if (row?.finalized && row.hash && !rows.has(row.hash)) rows.set(row.hash, { name, row });
    };
    const backfill = new Set();
    for (const name of wallets) {
      const p = state.parts[name];
      for (const row of recoverCredits(p.credit?.data, p.channels?.data, state.details, address)) {
        backfill.add(row.hash);
        add(name,row);
      }
    }
    const byWallet = wallets.map(name => {
      const parts = state.parts[name];
      const tx = parts.transactions?.data ?? [];
      const all = activity(tx, parts.channels?.data ?? []);
      return { name, tx, all };
    });
    const signer = state.limits?.data?.signer;
    const day = istStart(now());
    for (const { name, tx, all } of byWallet) {
      const grants = tx.filter(row => row.sender === signer && row.status === 'success');
      const window = state.limits?.data?.agent?.cooldownSeconds ?? 86400;
      add(name, grants[0]);
      for (const row of grants.filter(row => row.timestamp > now() - window * 1000)) add(name, row);
      for (const row of all.filter(t => t.kind === 'settlement' && t.timestamp >= Math.min(day, grants[0]?.timestamp ?? day))) add(name, row);
    }
    for (let i = 0; i < 20; i++) {
      for (const { name, all } of byWallet) add(name, all[i]);
    }
    for (const { name, tx, all } of byWallet) {
      for (const row of tx.filter(t => t.own && (t.status === 'failed' || t.method === 'forceOpen') && t.timestamp >= day)) add(name, row);
      for (const row of all.filter(t => t.kind === 'settlement')) add(name, row);
    }
    const missing = [...rows.values()].filter(({ row }) => {
      const saved = state.details[row.hash];
      return !saved || (backfill.has(row.hash) && !saved.issuance) || saved.blockHash !== row.blockHash || saved.success !== (row.status === 'success');
    });
    const ready = missing.filter(({ row }) => !(failures.get('detail/' + row.hash)?.until > now())).slice(0, DETAIL_BATCH);
    let cursor = 0;
    await Promise.all(Array.from({ length: 2 }, async () => {
      while (cursor < ready.length) {
        const { name, row } = ready[cursor++];
        const key = 'detail/' + row.hash;
        try {
          const detail = await get(`detail/${name}?hash=${row.hash}`);
          if (detail.hash !== row.hash || detail.blockHash !== row.blockHash || !Array.isArray(detail.events)
              || !detail.events.length || detail.success !== (row.status === 'success')) throw new Error('Conflicting transaction detail');
          state.details[row.hash] = detail;
          failures.delete(key);
        } catch (error) { mark(key, error); }
      }
    }));
    for (const name of wallets) {
      const p = state.parts[name];
      recoverCredits(p.credit?.data, p.channels?.data, state.details, address);
    }
    const preferred = new Set(rows.keys());
    for (const key of Object.keys(state.details)) {
      if (!preferred.has(key)) delete state.details[key];
    }
    return [...rows.values()].some(({ row }) => state.details[row.hash]?.blockHash !== row.blockHash
      || state.details[row.hash]?.success !== (row.status === 'success'));
  }

  function persist() {
    try { if(storage.getItem("community:address")===address) storage.setItem(KEY, JSON.stringify(state)); } catch { /* Continue in memory. */ }
  }

  function scheduleDetails() {
    if (detailsTask || now() < detailDue) return detailsTask;
    detailDue = now() + 20000;
    detailsTask = refreshDetails().finally(() => {
      detailsTask = null;
      persist();
      update();
    });
    return detailsTask;
  }

  function refresh(manual = false) {
    function run(owner, id, read) {
      const key = owner + '/' + id;
      if (active.has(key)) return active.get(key);
      const minimum = manual ? (id === 'balance' ? 30_000 : 20_000) : refreshInterval;
      if (now() - (started.get(key) ?? -Infinity) < minimum - 250 || failures.get(key)?.until > now()) {
        return Promise.resolve(false);
      }
      started.set(key, now());
      const task = component(owner, id, read, manual).then(ok => {
        if (ok) {
          if (id === 'transactions') state.parts[owner].transactions.faucetSince = faucetSince;
          state.asOf = Math.max(state.asOf ?? 0, (owner ? state.parts[owner] : state)[id].at);
        }
        return ok;
      }).finally(() => {
        active.delete(key);
        persist();
        update();
      });
      active.set(key, task);
      return task;
    }
    const day = istStart(now());
    const faucetSince = now() - (state.limits?.data?.agent?.cooldownSeconds ?? 86400) * 1000;
    const tasks = [
      ...wallets.flatMap(name => [
        run(name, 'balance', async read => {
          const value = await read('balance/' + name);
          if (raw(value.spendable) == null) throw new Error('Balance unavailable');
          return value;
        }),
        run(name, 'vouchers', read => read('vouchers/' + name)),
        run(name, 'spend', async read => {
          const value = await read('spend/' + name);
          if (raw(value.totalSpentRaw) == null) throw new Error('Spend comparison unavailable');
          return value;
        }),
        run(name, 'transactions', read => paginate('transactions', name, Math.min(day, faucetSince), read)),
        run(name, 'channels', read => paginate('channels', name, day, read)),
      ]),
      run('', 'limits', async read => {
        const value = await read('limits');
        if (!value.limits?.agent) throw new Error('Faucet rules unavailable');
        return value.limits;
      }),
    ];
    if (active.size) update();
    // Details never hold the next foreground refresh hostage.
    const histories = ['channels','transactions','vouchers'].map(id => active.get(wallets[0] + '/' + id)).filter(Boolean);
    const detail = histories.length ? Promise.all(histories).then(scheduleDetails) : null;
    return Promise.all([...tasks, detail]);
  }

  function stale(record) {
    return !record || record.stale === true || now() - record.at > (record.data?.spendable != null ? BALANCE_MAX_AGE : MAX_AGE);
  }

  function values(name) {
    const parts = state.parts[name];
    const current = stats({ ...parts, faucetSigner: state.limits?.data?.signer, name }, state.details, now());
    const saved = parts.verifiedMetrics ??= {};
    const day = istStart(now());
    let retained = false;
    for (const key of ['daySpend', 'lifeSpend', 'turns', 'failedFees', 'attempts', 'opened', 'failed',
      'settlements', 'channels', 'open', 'settled', 'locked', 'recoverable']) {
      const live = current[key];
      const period = ['lifeSpend', 'channels', 'open', 'settled', 'locked', 'recoverable'].includes(key) ? null : day;
      if (live != null) {
        saved[key] = { value: String(live), big: typeof live === 'bigint', period };
      } else if (saved[key]?.period === period) {
        current[key] = saved[key].big ? BigInt(saved[key].value) : Number(saved[key].value);
        retained = true;
      }
    }
    return { ...current, retained };
  }

  function sourceStale(name, key) {
    return stale(state.parts[name][key]) || recentFailures.has(name + '/' + key);
  }

  function issue(name) {
    const metrics = values(name);
    return ['balance', 'vouchers', 'channels', 'transactions'].some(key => sourceStale(name, key))
      || metrics.retained || metrics.lifeSpend == null || metrics.daySpend == null;
  }

  return { state, refresh, stale, sourceStale, issue, values, get busy() { return active.size > 0; },
    get degraded() { return wallets.some(issue) || stale(state.limits); },
  };
}
