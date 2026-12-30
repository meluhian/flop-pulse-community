export const wallets = ['wallet'];
export const SCAN = 'https://testnet.flopscan.io';
export const IST = 'Asia/Kolkata';
const DAY = 86_400_000;
const IST_OFFSET = 19_800_000;
const SCALE = 10n ** 18n;

export function raw(value) {
  if (typeof value !== 'string' || !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value)) return null;
  return BigInt(value.replaceAll(',', ''));
}

export function total(values) {
  return values.some(value => value == null) ? null : values.reduce((sum, value) => sum + value, 0n);
}

export function units(value, digits = 4) {
  if (value == null) return '—';
  if (value === 0n) return '0';
  const whole = new Intl.NumberFormat('en-IN').format(value / SCALE);
  const fraction = (value % SCALE).toString().padStart(18, '0').slice(0, digits).replace(/0+$/, '');
  if (!fraction && value < SCALE) return '<0.' + '0'.repeat(digits - 1) + '1';
  return fraction ? whole + '.' + fraction : whole;
}

export function integer(value) {
  if (value == null) return '—';
  return new Intl.NumberFormat('en-IN').format(value);
}

export function gnPerFlop(gn, flopRaw, digits = 2) {
  if (gn == null || flopRaw == null || flopRaw <= 0n) return null;
  const factor = 10n ** BigInt(digits);
  // Scaled integer: (gn * 10^18 * 10^digits) / flopRaw, rounded half-up
  const numerator = gn * SCALE * factor;
  const scaled = (numerator + flopRaw / 2n) / flopRaw;
  const whole = new Intl.NumberFormat('en-IN').format(scaled / factor);
  const fraction = (scaled % factor).toString().padStart(digits, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole;
}

export function istStart(now = Date.now()) {
  return Math.floor((now + IST_OFFSET) / DAY) * DAY - IST_OFFSET;
}
export const today = (time, now) => Number.isFinite(time) && time >= istStart(now) && time <= now;
export const rolling24h = (time, now) => Number.isFinite(time) && time >= now - DAY && time <= now;
export const dateIST = (time, short = false) => Number.isFinite(time) ? new Intl.DateTimeFormat('en-IN', {
  timeZone: IST, ...(short ? {} : { day: 'numeric', month: 'short' }),
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
}).format(time) + ' IST' : '—';

export function relative(time, now = Date.now()) {
  if (!Number.isFinite(time)) return '—';
  const seconds = Math.max(0, Math.floor((now - time) / 1000));
  if (seconds < 60) return seconds < 5 ? 'Just now' : `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

const opening = new Set(['openChannel', 'openChannelWithOffer', 'openChannelWithProfiledOffer', 'forceOpen', 'openForwardDraw']);
const settling = new Set(['settle', 'certificateSettle', 'forceSettle', 'finalize', 'releaseForwardBond']);
const refund = new Set(['timeout', 'expireForceOpen', 'resolveTimeoutDispute', 'resolveUnrecoverableTranscript']);
export const validHash = value => typeof value === 'string' && /^0x[0-9a-f]{64}$/.test(value);
export const titleCase = value => String(value ?? '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replaceAll('_', ' ');

export function classify(row, faucet = null) {
  if (faucet) return ['faucet', 'Faucet claim'];
  if (row.section === 'computeChannel') {
    if (row.method === 'forceOpen') return ['opening', 'Force-open request'];
    if (opening.has(row.method)) return ['opening', 'Channel opening'];
    if (settling.has(row.method)) return ['settlement', 'Inference settlement'];
    if (refund.has(row.method)) return ['refund', 'Channel refund'];
  }
  return ['other', titleCase(row.method) || 'Transaction'];
}

export function transaction(row) {
  if (!validHash(row?.hash) || !validHash(row.blockHash) || !Number.isSafeInteger(row.timestamp) || typeof row.success !== 'boolean'
      || typeof row.section !== 'string' || typeof row.method !== 'string') throw new Error('Incomplete transaction row');
  const [kind, label] = classify(row);
  return { channelId: row.channelId, hash: row.hash, blockHash: row.blockHash, timestamp: row.timestamp, sender: row.sender, own: row.own === true,
    kind, label, method: row.method, section: row.section, finalized: row.finalized === true, finalityConflict: row.finalityConflict === true, status: row.success ? 'success' : 'failed' };
}

export function channel(row) {
  if (!validHash(row?.channelId) || row.observationHead !== 'finalized' || !Number.isSafeInteger(row.openedAt)
      || typeof row.status !== 'string') throw new Error('Incomplete finalized channel');
  const s = row.settlement;
  return { id: row.channelId, opening: row.opening, openedBlock: row.openedBlock, agent: row.agent, miner: row.miner, model: row.modelHash,
    openedAt: row.openedAt, updatedAt: row.updatedAt, statusBlock: row.statusBlockNumber, status: row.status, payment: row.paymentStatus,
    escrow: row.escrow, minerPaid: row.minerPaid ?? null, burned: row.burned ?? null,
    refunded: row.refunded ?? null,
    aggregateGn: row.aggregateGn != null ? String(row.aggregateGn) : null,
    settlement: s && { finalized: row.settlementFinalized === true, finalityConflict: row.settlementConflict === true, kind: s.kind, hash: s.extrinsicHash, blockHash: s.blockHash, timestamp: s.timestamp },
  };
}

// Preserved unchanged: reads finalized on-chain Agent voucher streams directly without equating escrow to vouchers.
export function voucherTotal(data) {
  if (data?.head !== 'finalized' || !Array.isArray(data.streams)
      || data.streams.some(stream => typeof stream.source !== 'string')) throw new Error('Finalized voucher totals unavailable');
  const agent = data.streams.filter(stream => stream.source === 'Agent');
  if (new Set(agent.map(stream => stream.instrument)).size !== agent.length) throw new Error('Duplicate voucher stream');
  const result = total(agent.map(stream => raw(stream.totalUnits)));
  if (result == null) throw new Error('Incomplete voucher units');
  return String(result);
}

export function dedupe(list, key = 'hash') {
  return [...new Map(list.map(item => [item[key], item])).values()];
}

export function activity(tx, channels) {
  const settled = (channels ?? []).filter(c => c.status === 'settled' && c.settlement?.kind === 'settled'
    && validHash(c.settlement.hash) && validHash(c.settlement.blockHash) && Number.isSafeInteger(c.settlement.timestamp))
    .map(c => ({ hash: c.settlement.hash, blockHash: c.settlement.blockHash, timestamp: c.settlement.timestamp,
      kind: 'settlement', label: 'Inference settlement', status: 'success', finalized: c.settlement.finalized, finalityConflict: c.settlement.finalityConflict }));
  const map = new Map(settled.map(row => [row.hash, row]));
  for (const row of tx ?? []) {
    const receipt = map.get(row.hash);
    // A wrapper call can hide the settlement method in the account index.
    if (receipt?.kind === 'settlement' && receipt.finalized && row.status === 'success' &&
        row.blockHash === receipt.blockHash) map.set(row.hash, {...row, ...receipt});
    else if (row.finalized || !receipt?.finalized) map.set(row.hash, row);
  }
  // A finalized opening is independent of the signing account's transaction index.
  for (const c of channels ?? []) {
    if (!validHash(c.id) || !Number.isSafeInteger(c.openedAt) || !Number.isSafeInteger(c.openedBlock)) continue;
    const receipt = c.opening;
    if (receipt?.finalized && validHash(receipt.hash) && receipt.channelId === c.id) {
      map.set(receipt.hash, {...transaction(receipt),kind:'opening',label:'Channel opening'});
    } else if (![...map.values()].some(t=>t.kind==='opening' && t.status==='success' &&
        (t.channelId===c.id || (!t.channelId && t.timestamp===c.openedAt)))) {
      map.set('channel:'+c.id,{channelId:c.id,channelOnly:true,timestamp:c.openedAt,
        kind:'opening',label:'Channel opening',status:'success',finalized:true,escrow:c.escrow});
    }
  }
  return [...map.values()].sort((a, b) => b.timestamp - a.timestamp);
}

export function fee(row, detail) {
  if (!row.finalized || !detail || detail.blockHash !== row.blockHash || detail.hash !== row.hash
      || detail.success !== (row.status === 'success')) return null;
  const event = detail.events.find(e => e.section === 'transactionPayment' && e.method === 'TransactionFeePaid');
  if (event) return raw(event.data?.actualFee);
  const dispatch = detail.events.find(e => e.section === 'system' && /^Extrinsic(Success|Failed)$/.test(e.method));
  return dispatch?.data?.dispatchInfo?.paysFee === 'No' ? 0n : null;
}

export function errorReason(detail) {
  if (detail?.failureReason) return detail.failureReason;
  const error = detail?.events.find(e => e.section === 'system' && e.method === 'ExtrinsicFailed')?.data?.dispatchError;
  if (typeof error === 'string') return error;
  if (error?.Module) return `Module ${error.Module.index}, error ${error.Module.error}`;
  if (error && typeof error === 'object') return JSON.stringify(error);
  return null;
}

export function movement(row, detail, channels) {
  if (!row.finalized || row.status !== 'success' || !detail) return null;
  if (row.kind === 'settlement') return total(channels.filter(c => c.settlement?.hash === row.hash).map(c => payment(c, detail)).concat(
    channels.some(c => c.settlement?.hash === row.hash) ? [] : [null]));
  const kinds = {
    opening: ['computeChannel', ['ChannelOpened', 'ChannelForceOpened'], 'escrow'],
    refund: ['computeChannel', ['ChannelTimedOut', 'TimedOut', 'TimedOutRefunded', 'Refunded', 'ForceOpenExpired'], 'refunded'],
    other: ['balances', ['Transfer'], 'amount'],
  };
  const config = kinds[row.kind];
  if (!config) return null;
  const [section, methods, field] = config;
  const events = detail.events.filter(e => e.section === section && methods.includes(e.method)
    && (section !== 'balances' || e.data?.from === row.sender));
  return events.length ? total(events.map(event => raw(event.data?.[field]))) : null;
}

export function payment(c, detail) {
  if (!c.settlement?.finalized || !detail?.success || detail.hash !== c.settlement?.hash || detail.blockHash !== c.settlement.blockHash) return null;
  const events = detail.events.filter(e => e.section === 'computeChannel' && e.data?.channelId === c.id);
  const settled = events.find(e => e.method === 'Settled');
  if (!settled) return null;
  const base = [raw(settled.data.minerPaid), raw(settled.data.burned)];
  if (base[0] !== raw(c.minerPaid) || base[1] !== raw(c.burned)) return null;
  const additional = events.filter(e => ['ValidatorFeeAccrued', 'AuditFeeEarmarked'].includes(e.method));
  return total([...base, ...additional.map(e => raw(e.data.amount))]);
}

export function verifiedTurns(c, detail) {
  if (!c.settlement?.finalized || !detail?.success || detail.hash !== c.settlement?.hash || detail.blockHash !== c.settlement.blockHash
      || !detail.events.some(e => e.section === 'computeChannel' && e.method === 'Settled' && e.data?.channelId === c.id)) return null;
  return Number.isSafeInteger(detail.verifiedTurns) ? detail.verifiedTurns : null;
}

export function netEscrowSpend(c) {
  const esc = raw(c.escrow);
  if (esc == null) return null;
  const ref = raw(c.refunded);
  if (ref == null || ref > esc) return null;
  return esc - ref;
}

export function stats(parts, details = {}, now = Date.now()) {
  const tx = parts.transactions?.data;
  const list = parts.channels?.data;
  const dailyOpening = tx?.filter(t => t.own && t.kind === 'opening' && today(t.timestamp, now));
  const openingRows = dailyOpening?.every(t => t.finalized) ? dailyOpening : undefined;
  const attempts = openingRows?.length ?? null;
  const openingOutcomes = openingRows?.filter(t => t.status === 'success').map(row => {
    if (row.method !== 'forceOpen') return 1;
    const detail = details[row.hash];
    if (!detail?.success || detail.blockHash !== row.blockHash || !list) return null;
    const request = detail.events.find(e => e.section === 'computeChannel' && e.method === 'ForceOpenRequested');
    if (!request?.data?.channelId) return null;
    const observed = list.find(c => c.id === request.data.channelId);
    if (!observed) return null;
    if (['open', 'settled'].includes(observed.status)) return 1;
    if (['pendingack', 'timedout'].includes(observed.status.toLowerCase())) return 0;
    return null;
  });
  const opened = openingOutcomes && !openingOutcomes.includes(null)
    ? openingOutcomes.reduce((sum, value) => sum + value, 0) : null;
  const failed = openingRows?.filter(t => t.status === 'failed').length ?? null;
  const allFailed = tx?.filter(t => t.own && t.status === 'failed' && today(t.timestamp, now));
  const settled = list?.filter(c => c.status === 'settled');
  const dated = settled?.every(c => c.settlement?.kind === 'settled' && Number.isSafeInteger(c.settlement.timestamp)
    && (!today(c.settlement.timestamp, now) || c.settlement.finalized));
  const current = dated ? settled.filter(c => today(c.settlement.timestamp, now)) : null;
  const verifiedSettled = settled?.every(c => c.settlement?.kind === 'settled'
    && c.settlement.finalized && !c.settlement.finalityConflict
    && Number.isSafeInteger(c.settlement.timestamp) && c.settlement.timestamp <= now) ? settled : null;
  const settled24h = verifiedSettled?.filter(c => rolling24h(c.settlement.timestamp, now));
  const open = list?.filter(c => c.status === 'open');
  const locked = list?.filter(c => c.payment === 'LOCKED');
  const known = list?.every(c => ['LOCKED', 'PAID', 'REFUNDED'].includes(c.payment));
  const byChannel = (rows, fn) => rows ? total(rows.map(c => fn(c, details[c.settlement?.hash]))) : null;
  const turns = byChannel(current, (c, d) => {
    const count = verifiedTurns(c, d);
    return count == null ? null : BigInt(count);
  });
  const minerTotal = settled ? total(settled.map(c => raw(c.minerPaid))) : null;
  const settledNetSpend = verifiedSettled ? total(verifiedSettled.map(netEscrowSpend)) : null;
  const cumGn = verifiedSettled ? total(verifiedSettled.map(c => raw(c.aggregateGn))) : null;
  const gn24h = settled24h ? total(settled24h.map(c => raw(c.aggregateGn))) : null;
  const recentGn = verifiedSettled
    ? [...verifiedSettled]
        .filter(c => raw(c.aggregateGn) != null && Number.isSafeInteger(c.settlement?.timestamp))
        .sort((a, b) => b.settlement.timestamp - a.settlement.timestamp)
        .slice(0, 5)
        .map(c => ({
          id: c.id,
          gn: raw(c.aggregateGn),
          timestamp: c.settlement.timestamp,
          netSpend: netEscrowSpend(c),
          minerPaid: raw(c.minerPaid),
          settlementHash: c.settlement.hash,
        }))
    : null;
  const indexed = parts.spend?.data;
  const spendCheck = indexed && list && (raw(indexed.totalSpentRaw) !== minerTotal
    || indexed.channelCount !== list.length || indexed.settledChannels !== settled.length);
  const latest = walletActivity(tx, list, details, parts.faucetSigner, parts.name)[0];
  return {
    balance: raw(parts.balance?.data?.spendable), vouchers: raw(parts.vouchers?.data),
    attempts, opened, failed, settlements: current?.length ?? null,
    successRate: attempts && opened != null ? Math.round(opened * 1000 / attempts) / 10 + '%' : '—',
    failedFees: allFailed ? total(allFailed.map(t => fee(t, details[t.hash]))) : null,
    daySpend: byChannel(current, payment), lifeSpend: byChannel(settled, payment), turns,
    cumGn, gn24h, settledNetSpend, settledMinerPaid: verifiedSettled ? minerTotal : null, recentGn,
    gnPerFlopNet: gnPerFlop(cumGn, settledNetSpend),
    gnPerFlopMinerPaid: gnPerFlop(cumGn, verifiedSettled ? minerTotal : null),
    channels: list?.length ?? null, open: open?.length ?? null, settled: settled?.every(c => c.settlement?.finalized) ? settled.length : null,
    locked: known ? total(locked.map(c => raw(c.escrow))) : null,
    recoverable: known && locked.length === 0 ? 0n : null,
    latest, spendCheck,
  };
}

function decimalFlop(value) {
  const match = String(value ?? '').match(/^(\d+)(?:\.(\d{1,18}))?$/);
  return match ? BigInt(match[1]) * SCALE + BigInt((match[2] ?? '').padEnd(18, '0')) : null;
}

export function faucetEstimate(limits) {
  const rules = limits?.agent;
  if (!rules || rules.claimPath !== '/v1/testnet/agent-claims' || !Number.isSafeInteger(rules.cooldownSeconds)
      || rules.cooldownSeconds <= 0) return null;
  const starter = decimalFlop(rules.grantFlop);
  const refill = decimalFlop(rules.refillFlop);
  const cap = decimalFlop(rules.rolling24HourCapFlop);
  if (starter == null || refill == null || cap == null) return null;
  const multiplier = decimalFlop(rules.refillSpendMultiplier);
  return { starter, refill, cap, cooldown: rules.cooldownSeconds, open: limits.status === 'open',
    earlyRefill: limits.earlyRefill === true, nearCapMinimum: decimalFlop(limits.nearCapMinimumFlop),
    available: limits.status === 'open' && limits.funded === true && limits.rulesStale === false
      && limits.signingHeld === false && limits.indexerReady === true && rules.queue?.accepting === true,
    sharedRoom: totalRoom(limits.dailyCap?.remainingFlop, rules.pools?.refill?.remainingFlop),
    multiplier, minimumSpend: decimalFlop(rules.minimumRefillSpendFlop) };
}

export function walletActivity(tx, channels, details, signer, name) {
  return activity(tx, channels).map(row => {
    if (!signer || !row.finalized || row.sender !== signer || row.status !== 'success') return row;
    const detail = details[row.hash];
    if (!detail || detail.blockHash !== row.blockHash || !detail.success) return row;
    const matches = detail.recipients?.[name];
    const amount = matches?.length && total(matches.map(raw));
    return typeof amount === 'bigint' && amount > 0n
      ? { ...row, kind: 'faucet', label: 'Faucet claim', faucetAmount: amount }
      : row;
  });
}

export function faucetStatus(parts, details, signer, name, now = Date.now()) {
  const rows = parts.transactions?.data;
  const candidate = rows?.find(row => row.sender === signer && row.status === 'success');
  if (!candidate) return null;
  const row = walletActivity([candidate], [], details, signer, name)[0];
  if (!row?.faucetAmount) return null;
  return { amount: row.faucetAmount, time: row.timestamp, elapsed: Math.max(0, now - row.timestamp) };
}

function totalRoom(...values) {
  const amounts = values.map(decimalFlop);
  return amounts.some(amount => amount == null) ? null : amounts.reduce((a, b) => a < b ? a : b);
}

export function faucetRefill(limits, parts, details, name, { fresh, now = Date.now() } = {}) {
  const rules = faucetEstimate(limits);
  const claim = faucetStatus(parts, details, limits?.signer, name, now);
  const cutoff = now - (rules?.cooldown ?? 86400) * 1000;
  const channels = parts.channels?.data;
  const settled = channels?.filter(c => c.status === 'settled');
  const relevant = settled?.filter(c => c.settlement?.timestamp > claim?.time);
  const known = claim && settled && settled.every(c => c.settlement?.kind === 'settled' && Number.isSafeInteger(c.settlement.timestamp))
    && relevant.every(c => c.settlement.finalized && c.agent && c.miner && c.settlement.timestamp <= now);
  const eligible = known ? relevant.filter(c => c.agent !== c.miner && raw(c.minerPaid) > 0n) : [];
  const spend = known && relevant.every(c => raw(c.minerPaid) != null) ? total(eligible.map(c => raw(c.minerPaid))) : null;
  const result = { status: 'Eligibility uncertain', spend, allocation: null };
  if (!fresh || !rules?.available || !rules.earlyRefill || !claim || spend == null
      || rules.minimumSpend == null || rules.multiplier == null || rules.multiplier <= 0n
      || rules.nearCapMinimum == null || rules.sharedRoom == null) return result;
  const rows = parts.transactions?.data;
  const grants = rows?.filter(row => row.sender === limits.signer && row.status === 'success' && row.timestamp > cutoff);
  const used = total((grants ?? []).map(row => walletActivity([row], [], details, limits.signer, name)[0].faucetAmount ?? null));
  if (!rows || !(parts.transactions.faucetSince <= cutoff) || used == null) return result;
  const remaining = (rules.cap - used) / SCALE * SCALE;
  if (spend < rules.minimumSpend || remaining < rules.nearCapMinimum) {
    if (claim.time > cutoff) result.status = 'Cooldown';
    return result;
  }
  if (rules.sharedRoom < rules.nearCapMinimum) return result;
  const gross = total(eligible.map(c => payment(c, details[c.settlement.hash])));
  if (gross == null) {
    if (rules.sharedRoom >= remaining) result.status = 'Likely eligible';
    return result;
  }
  const scaled = gross * rules.multiplier / (SCALE * SCALE) * SCALE;
  const desired = scaled > rules.refill ? scaled : rules.refill;
  const allocation = desired < remaining ? desired : remaining;
  if (allocation < rules.nearCapMinimum || allocation > rules.sharedRoom) return result;
  return { ...result, status: 'Likely eligible', allocation };
}

export function checkpoint(name, payload, previous, now) {

  const head = payload.finalizedBlock;
  const agents = payload.streams.filter(row => row.source === 'Agent');
  if (agents.length !== 1) throw Error('Ambiguous Agent history');
  const [stream] = agents;
  const agentInstrument = stream.instrument;
  if (payload.head !== 'finalized' || !Number.isSafeInteger(head) || head < 1497060 ||
      !stream || !Number.isSafeInteger(stream.mints) || stream.mints < 0 ||
      !Array.isArray(payload.recent) || raw(stream.totalUnits) == null) throw Error('Missing finalized credits');
  const lifetime = raw(stream.totalUnits);
  if (previous && (head < previous.head || lifetime < BigInt(previous.lifetime) ||
      previous.instrument !== agentInstrument || stream.mints < previous.count)) throw Error('Credit checkpoint regressed');
  const credits = new Map();
  const add = row => {
    if (!validHash(row.blockHash) || !Number.isSafeInteger(row.eventIndex) || row.eventIndex < 0 ||
        !Number.isSafeInteger(row.blockNumber) || row.blockNumber > head ||
        !Number.isSafeInteger(row.timestamp) || row.timestamp > now + 30000 ||
        row.timestamp <= 1797435411000 || raw(row.units) == null) throw Error('Invalid Agent event');
    const id = row.blockHash + '/' + row.eventIndex;
    const last = credits.get(id);
    if (last && (last.units !== row.units || last.timestamp !== row.timestamp ||
        last.blockNumber !== row.blockNumber)) throw Error('Conflicting Agent credit');
    credits.set(id, row);
  };
  for (const row of previous?.events ?? []) add(row);
  for (const row of payload.recent) {
    if (row.source === 'Agent' && row.instrument === agentInstrument && row.blockNumber >= 1497060) add(row);
  }
  const rows = [...credits.values()].sort((a,b) => b.blockNumber - a.blockNumber);
  const sum = total(rows.map(row => raw(row.units)));
  if (rows.length > stream.mints || sum > lifetime ||
      (stream.lastBlock >= 1497060 && rows[0]?.blockNumber !== stream.lastBlock)) throw Error('Incomplete credits');
  const delta = rows.filter(row => row.blockNumber > previous?.head);
  const added = total(delta.map(row => raw(row.units)));
  const continuous = previous && previous.count + delta.length === stream.mints &&
    BigInt(previous.lifetime) + added === lifetime;
  // The index returns the latest 50 events. Only use an observed policy boundary.
  const fullPage = payload.recent.length === 50 &&
    payload.recent.every((row,i,list) => validHash(row.blockHash) && Number.isSafeInteger(row.eventIndex) &&
      Number.isSafeInteger(row.timestamp) && row.timestamp > 0 && Number.isSafeInteger(row.blockNumber) &&
      row.blockNumber <= head && (!i || row.blockNumber <= list[i-1].blockNumber)) &&
    new Set(payload.recent.map(row => row.blockHash + '/' + row.eventIndex)).size === 50;
  // Reconcile a short page containing both legacy and new credits.
  const all = payload.recent.filter(row => row.source === 'Agent' && row.instrument === agentInstrument);
  const reconciled = all.length === stream.mints &&
    all.every(row => validHash(row.blockHash) && Number.isSafeInteger(row.eventIndex) && row.eventIndex >= 0 &&
      Number.isSafeInteger(row.blockNumber) && row.blockNumber > 0 && row.blockNumber <= head) &&
    new Set(all.map(row => row.blockHash + '/' + row.eventIndex)).size === all.length &&
    total(all.map(row => raw(row.units))) === lifetime;
  const complete = reconciled || (rows.length === stream.mints && sum === lifetime) ||
    (fullPage && payload.recent.at(-1).blockNumber < 1497060) ||
    (Number.isSafeInteger(stream.lastBlock) && stream.lastBlock < 1497060);
  const units = complete ? String(sum) : continuous && previous.units != null ?
    String(BigInt(previous.units) + added) : null;
  const covered = Boolean(complete || (continuous && previous.covered && !previous.overflow) ||
    (fullPage && payload.recent.at(-1).timestamp <= now - DAY));
  return {head, firstBlock:stream.firstBlock, lastBlock:stream.lastBlock, count:stream.mints, instrument:agentInstrument, lifetime:String(lifetime), units, covered,
    events: rows.slice(0, 200),
    overflow: rows.filter(row => row.timestamp >= now - DAY).length > 200 };
}

export function rollingCredits(record, now) {
  if (!record?.covered || record.overflow) return null;
  return total(record.events.filter(row => rolling24h(row.timestamp, now)).map(row => raw(row.units)));
}

// Recover older Agent credits only from a complete, finalized settlement list.
// Matching by block is safe only for unambiguous one-settlement blocks.
export function recoverCredits(record, channels, details, address) {
  const pending = [];
  if (!record || record.units != null || !address || !channels) return pending;
  const rows = channels.filter(c => c.status === 'settled' && c.statusBlock <= record.head);
  if (!rows.length || rows.length !== record.count ||
      Math.min(...rows.map(c => c.statusBlock)) !== record.firstBlock ||
      Math.max(...rows.map(c => c.statusBlock)) !== record.lastBlock) return pending;
  const credits = new Map(record.events.map(e => [e.blockHash,e]));
  if (credits.size !== record.events.length) return pending;
  const hashes = new Set(), blocks = new Set();
  let sum = 0n;
  for (const c of rows) {
    const s = c.settlement;
    if (c.agent !== address || !Number.isSafeInteger(c.statusBlock) ||
        !s?.finalized || s.finalityConflict || s.kind !== 'settled' ||
        !validHash(s.hash) || !validHash(s.blockHash) ||
        hashes.has(s.hash) || blocks.has(s.blockHash)) return [];
    hashes.add(s.hash);
    blocks.add(s.blockHash);
    if (c.statusBlock < 1497060) continue;
    const known = credits.get(s.blockHash);
    if (known) {
      if (known.blockNumber !== c.statusBlock || raw(known.units) == null) return [];
      sum += raw(known.units);
      credits.delete(s.blockHash);
      continue;
    }
    const tx = details[s.hash];
    if (!tx?.issuance) {
      pending.push({...s,status:'success'});
      continue;
    }
    if (!tx.success || tx.hash !== s.hash || tx.blockHash !== s.blockHash ||
        tx.blockNumber !== c.statusBlock || !Array.isArray(tx.issuance)) return [];
    const matches = tx.issuance.filter(e => e.instrument === record.instrument && e.beneficiary === address);
    if (matches.length !== 1 || raw(matches[0].units) == null) return [];
    sum += raw(matches[0].units);
  }
  if (!pending.length && !credits.size && sum <= BigInt(record.lifetime) &&
      (record.firstBlock < 1497060 || sum === BigInt(record.lifetime))) record.units = String(sum);
  return pending;
}
