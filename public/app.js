import { createMonitor } from './client.js';
import { SCAN, dateIST, errorReason, faucetRefill, faucetEstimate, faucetStatus, fee, rollingCredits, integer, movement, payment, raw, relative,
  titleCase, units, validHash, verifiedTurns, walletActivity } from './model.js';

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '—').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const svgs = {
  dashboard: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.4"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.4"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.4"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.4"/>',
  activity: '<path d="M2.5 12h4l3-6 4.5 12 2.5-6h5"/>',
  refresh: '<path d="M20 7v5h-5M20 12a8 8 0 1 0-2.1 5.4"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  wallet: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M21 9h-5a3 3 0 0 0 0 6h5m-5-3h.01"/>',
  opening: '<path d="M7 17 17 7M7 7h10v10"/>',
  settlement: '<path d="m5 12 5 5L19 8"/>',
  faucet: '<path d="M12 3c-2 4-6 7.5-6 11a6 6 0 0 0 12 0c0-3.5-4-7-6-11Z"/>',
  refund: '<path d="M9 7 4 12l5 5m-5-5h10a5 5 0 0 1 5 5"/>',
  other: '<path d="M4 8h16M4 12h16M4 16h10"/>',
};
const icon = id => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${svgs[id] ?? ''}</svg>`;
const states = { success: 'Successful', failed: 'Failed', pending: 'Pending', unverified: 'Unverified' };
const badge = state => state ? `<span class="badge ${state}">${states[state] ?? 'Unknown'}</span>` : '—';
const cut = value => typeof value === 'string' && value.length > 20 ? value.slice(0, 8) + '…' + value.slice(-5) : value;
const explorer = (group, id, label = cut(id)) => validHash(id) ? `<a class="explorer" href="${SCAN}/${group}/${id}" target="_blank" rel="noopener noreferrer">${esc(label)} <span class="external" aria-hidden="true">${icon('opening')}</span></a>` : '—';
const number = value => value == null ? '—' : String(value);
const flop = (value, digits) => value == null ? '—' : units(value, digits) + ' FLOP';
const cell = (label, value, css = '') => `<div class="cell"><dt>${esc(label)}</dt><dd class="${css} ${value == null || value === '—' ? 'unknown' : ''}">${esc(value)}</dd></div>`;
const pair = (label, value, tone = '') => `<div class="pair"><dt>${esc(label)}</dt><dd class="${value === '—' || value == null ? 'unknown' : tone}">${esc(value)}</dd></div>`;
const detailsBlock = (id, label, inner) => `<details data-key="${id}"><summary>${label}<span class="chevron">${icon('chevron')}</span></summary>${inner}</details>`;

const REFRESH_MS = 600_000; // 10 minutes
let page = location.hash === '#activity' ? 'activity' : 'dashboard';
const walletName = 'wallet';
let statusFilter = 'all';
let activityLimit = 20;
let online = navigator.onLine;
let viewTimer;
let feeMultiplier;
let feeStale = false;
let nextFeeRefresh = 0;
let lastManual = -Infinity;

async function refreshFeeMultiplier(force = false) {
  if (!force && Date.now() < nextFeeRefresh) return;
  nextFeeRefresh = Date.now() + REFRESH_MS;
  try {
    const response = await fetch('./api/fee-multiplier', { cache: 'no-store', signal: AbortSignal.timeout(14_000) });
    if (!response.ok) throw new Error('Fee multiplier unavailable');
    const data = await response.json();
    const multiplier = raw(data.multiplier);
    if (multiplier == null || !Number.isSafeInteger(data.updatedAt)) throw new Error('Invalid fee multiplier');
    feeMultiplier = { multiplier, updatedAt: data.updatedAt };
    feeStale = response.headers.get('X-FLOP-Stale') === '1' || Date.now() - data.updatedAt > 720_000;
  } catch {
    feeStale = true;
  }
  render();
}
const monitor = createMonitor({ update: render });
const { state } = monitor;

function renderInto(element, content) {
  if (element.dataset.render === content) return;
  const open = new Set([...element.querySelectorAll('details[open]')].map(node => node.dataset.key));
  const focused = document.activeElement?.closest('[data-key],[data-filter]');
  const focusKey = element.contains(focused) ? (focused.dataset.key ?? focused.dataset.filter) : null;
  element.innerHTML = content;
  element.dataset.render = content;
  for (const node of element.querySelectorAll('details')) if (open.has(node.dataset.key)) node.open = true;
  if (focusKey) {
    const match = [...element.querySelectorAll('[data-key],[data-filter]')].find(node =>
      (node.dataset.key ?? node.dataset.filter) === focusKey);
    (match?.querySelector('summary') ?? match)?.focus({ preventScroll: true });
  }
}

function dataFor(name) {
  const parts = state.parts[name];
  const signer = state.limits?.data?.signer;
  return { parts, values: monitor.values(name),
    list: walletActivity(parts.transactions?.data, parts.channels?.data, state.details, signer, name),
    claim: faucetStatus(parts, state.details, signer, name) };
}

function countdown(milliseconds) {
  if (milliseconds <= 0) return 'Window elapsed';
  const minutes = Math.ceil(milliseconds / 60_000);
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m remaining`;
}

function voucherPanel(data) {
  const record = data.parts.credit;
  const recent = rollingCredits(record?.data, Date.now());
  const stale = !online || monitor.stale(record) || monitor.sourceStale(walletName, 'vouchers');
  const verified = record ? dateIST(record.at) : '—';
  return `<section class="credits">
    <div class="credit-head"><h3>Agent vouchers</h3>
      <span class="${stale ? 'warning' : 'green'}">${stale ? 'Stale' : 'Finalized'}</span></div>
    <strong class="credit-total">${esc(units(data.values.vouchers, 8))}</strong>
    <dl>${cell('New-method vouchers', units(raw(record?.data?.units), 8))}
      ${cell('Last 24 hours', units(stale && recent === 0n ? null : recent, 8))}</dl>
    <p>Last verified ${esc(verified)}</p>
    ${record?.data?.units == null ? '<p>New-method total pending full credit history.</p>' : ''}
  </section>`;
}

function freshness(key, record) {
  const stale = !online || monitor.sourceStale(walletName, key);
  const seconds = Math.max(0, Math.floor((Date.now() - record?.at) / 1000));
  const age = !Number.isFinite(seconds) ? 'Pending' : seconds < 60 ? seconds + 's ago' : Math.floor(seconds/60) + 'm ago';
  return `<span class="source-age${stale ? ' warning' : ''}">${stale && record ? 'Stale · ' : ''}${age}</span>`;
}

function walletCard(name, data) {
  const { values: v, claim, list } = data;
  const rules = faucetEstimate(state.limits?.data);
  const cached = v.retained || ['balance', 'vouchers', 'channels', 'transactions']
    .some(key => data.parts[key] && (!online || monitor.sourceStale(name, key)));
  const status = monitor.issue(name) ? (cached ? 'Partial data · Stale' : data.parts.balance || data.parts.transactions ? 'Partial data' : 'Awaiting data') : online ? 'Current' : 'Stale';


  const latest = list[0];
  const fresh = online && !monitor.stale(state.limits);
  const refillStatus = faucetRefill(state.limits?.data, data.parts, state.details, name, {
    fresh: fresh && !monitor.stale(data.parts.transactions) && !monitor.stale(data.parts.channels),
  });
  const availability = !fresh || !rules ? 'Unavailable' : rules.available ? 'Open' : rules.open ? 'Temporarily unavailable' : 'Unavailable';
  const refill = rules ? rules.multiplier ? `Dynamic refill · ${flop(rules.refill)} published base` : `Refill · ${flop(rules.refill)}` : null;
  return `<div class="section-heading"><h2>My Wallet</h2>
    <span class="wallet-state ${status === 'Current' ? 'current' : ''}">${status}</span></div>
    <div class="wallet-overview">
      <section class="holdings">
        <div class="balance-title">${icon('wallet')} Spendable balance ${freshness('balance',data.parts.balance)}</div>
        <div class="wallet-balance"><strong>${esc(units(v.balance, 6))} <small>FLOP</small></strong></div>
        <dl>${cell('Locked escrow', flop(v.locked))}${cell('Open channels', v.open)}</dl>
      </section>
      ${voucherPanel(data)}
    </div>
    <section class="insights">
      <div class="credit-head"><h3>Inference activity</h3>
        ${freshness('channels',data.parts.channels)}</div>
      <dl class="wallet-metrics">
        ${cell('Verified Gₙ', integer(v.cumGn))}
        ${cell('Gₙ · 24 hours', integer(v.gn24h))}
        ${cell('Inferences today', number(v.turns))}
        ${cell('Spent today', flop(v.daySpend))}
        ${cell('Lifetime spend', flop(v.lifeSpend))}
        ${cell('Settlements', v.settled)}
      </dl>
    </section>
    <dl class="summary-card fee-multiplier">
      ${pair('Fee multiplier', feeMultiplier ? units(feeMultiplier.multiplier, 6) + '×' : '—')}
      ${pair('Last updated', feeMultiplier ? dateIST(feeMultiplier.updatedAt) + (feeStale || !online ? ' · Stale' : '') : '—')}
    </dl>
    <article class="wallet-card">
    <div class="wallet-details">
      ${detailsBlock(name + '-compute', 'Compute channels', `<dl class="rows">${pair('Total channels', v.channels)}
        ${pair('Open channels', v.open)}${pair('Settled channels', v.settled)}
        ${pair('Locked escrow', flop(v.locked))}${pair('Recoverable refunds', flop(v.recoverable))}</dl>`)}
      ${detailsBlock(name + '-faucet', 'Faucet', `<dl class="rows">${pair('Latest claim', flop(claim?.amount))}
        ${pair('Claim time', dateIST(claim?.time))}
        ${pair('Eligibility', refillStatus.status, refillStatus.status === 'Likely eligible' ? 'green' : refillStatus.status === 'Cooldown' ? 'warning' : 'unknown')}
        ${pair('Faucet availability', availability)}
        ${pair('Qualifying spend since claim', flop(refillStatus.spend))}
        ${pair('Standard rolling window', rules && claim ? countdown(rules.cooldown * 1000 - claim.elapsed) : '—')}
        ${pair('Published starter estimate', flop(rules?.starter))}
        ${pair('Next allocation estimate', flop(refillStatus.allocation, 2))}
        ${refill ? pair('Refill schedule', refill) : ''}</dl>
        <p class="detail-note">${claim && rules ? 'Qualifying refills can occur within the rolling window. Estimates use directly observed miner payments. The faucet applies its own payer attribution and claim checks.' : 'Wallet-specific eligibility is unavailable until the latest claim and current rules can be verified.'}</p>`)}
    </div>
    <div class="latest"><span class="latest-dot ${latest ? latest.finalized ? latest.status : 'unverified' : ''}"></span><div>
      <span class="latest-label">Latest activity · ${freshness('transactions',data.parts.transactions)}</span><strong>${esc(latest?.label ?? 'Unavailable')}</strong></div>
      <div class="latest-right">${latest ? badge(latest.finalized ? latest.status : 'unverified') : ''}<span>${esc(relative(latest?.timestamp))}</span></div>
    </div>
    ${v.spendCheck ? '<p class="detail-note warning">FLOPScan’s spend summary and finalized channel list differ. Settlement events take precedence.</p>' : ''}
  </article>`;
}

function dashboard(data) {
  renderInto($('dashboard'), walletCard(walletName, data));
}

function channelCard(c) {
  const detail = state.details[c.settlement?.hash];
  const turns = verifiedTurns(c, detail);
  const gn = c.status === 'settled' && c.settlement?.kind === 'settled' && c.settlement.finalized
    && !c.settlement.finalityConflict ? raw(c.aggregateGn) : null;
  const line = `<span class="channel-summary"><b>${esc(cut(c.id))}</b><span>${esc(titleCase(c.status))}${gn != null ? ' · ' + esc(integer(gn)) + ' Gₙ' : ''}</span></span>`;
  return detailsBlock('channel-' + c.id, line, `<dl class="rows">
    ${pair('Opened', dateIST(c.openedAt))}${pair('Channel ID', c.id)}${pair('Miner', c.miner)}${pair('Model / hash', c.model)}
    ${pair('Escrow', flop(raw(c.escrow)))}${pair('Verified Gₙ', integer(gn))}${pair('Verified inference turns', number(turns))}
    ${pair('Settlement amount', flop(payment(c, detail)))}${pair('Refund amount', flop(raw(c.refunded)))}
    </dl><div class="channel-links">${explorer('channels', c.id, 'FLOPScan channel')}
      ${c.settlement?.hash ? explorer('transactions', c.settlement.hash, 'Settlement transaction') : ''}</div>`);
}

function transactionRow(t, data) {
  const stored = state.details[t.hash];
  const detail = stored && stored.blockHash === t.blockHash && stored.success === (t.status === 'success') ? stored : null;
  const cost = fee(t, detail);
  const amount = t.channelOnly ? raw(t.escrow) : t.faucetAmount ?? movement(t, detail, data.parts.channels?.data ?? []);
  const reason = t.finalized && t.status === 'failed' ? errorReason(detail) : null;
  return `<article class="tx">
    <div class="tx-top"><span class="tx-icon ${t.kind}">${icon(t.kind)}</span><div class="tx-title"><h3>${esc(t.label)}</h3>
      <p>${esc(dateIST(t.timestamp))}</p></div>
      <div class="tx-status">${badge(t.finalized ? t.status : 'unverified')}<span>${esc(relative(t.timestamp))}</span></div>
    </div>
    <div class="tx-meta"><span>Fee <b>${esc(flop(cost, 6))}</b></span>${amount == null ? '' : `<span>Amount <b>${esc(flop(amount))}</b></span>`}${t.channelOnly ? explorer('channels', t.channelId, 'Channel') : explorer('transactions', t.hash)}</div>
    ${!t.finalized ? `<div class="tx-error warning">${t.finalityConflict ? 'Explorer block conflicts with chain RPC' : 'Finality unconfirmed by chain RPC'}</div>` : t.status === 'failed' ? `<div class="tx-error">${esc(reason ?? 'Failure reason unavailable')}</div>` : ''}
  </article>`;
}

function filterButton(value, label, current) {
  return `<button type="button" data-filter="${esc(value)}" aria-pressed="${value === current}">${esc(label)}</button>`;
}

function activityPage(data) {
  const history = [...(data.parts.channels?.data ?? [])].sort((a,b) => b.openedAt - a.openedAt).slice(0, 10);
  renderInto($('channels'), `<div class="channel-panel">${detailsBlock('recent-channels', 'Recent compute channels',
    history.length ? history.map(channelCard).join('') : '<p class="detail-note">Channel history unavailable or empty.</p>')}</div>`);
  renderInto($('status-filter'), [['all', 'All'], ['settlement', 'Settlements'], ['success', 'Successful'], ['failed', 'Failed']]
    .map(([v, label]) => filterButton(v, label, statusFilter)).join(''));
  const matching = data.list.filter(row => statusFilter === 'all' ||
    (statusFilter === 'settlement' ? row.kind === 'settlement' && row.status === 'success' && row.finalized
      : row.finalized && row.status === statusFilter));
  const recent = matching.slice(0, activityLimit);
  $('tx-count').textContent = recent.length ? `${recent.length} OF ${matching.length}` : '';
  const partial = monitor.sourceStale(walletName, 'transactions') || monitor.sourceStale(walletName, 'channels');
  const note = partial ? '<p class="detail-note">Activity may be incomplete. Showing available records.</p>' : '';
  const more = matching.length > recent.length ? '<button type="button" id="more-tx">Show more</button>' : '';
  const empty = partial ? 'No matching records available yet.' : 'No transactions match this filter.';
  renderInto($('tx-list'), note + (recent.length ? recent.map(t => transactionRow(t, data)).join('') + more
    : `<p class="empty">${empty}</p>`));
}

function render() {
  const data = dataFor(walletName);
  const refresh = $('refresh');
  refresh.classList.toggle('spinning', monitor.busy);
  refresh.setAttribute('aria-busy', String(monitor.busy));
  refresh.setAttribute('aria-disabled', String(monitor.busy));
  const status = !online ? 'Offline' : monitor.busy ? 'Refreshing' : !state.asOf ? 'Waiting for verified data'
    : monitor.degraded ? 'Stale / partial data' : 'Up to date';
  const warning = !online || (!monitor.busy && monitor.degraded);
  renderInto($('sync'), `<span class="sync-state ${warning ? 'warning' : ''}"><i></i>${status}</span>
    <span>${state.asOf ? 'Latest check ' + esc(dateIST(state.asOf)) : 'No successful refresh yet'}</span>`);
  $('dashboard').hidden = page !== 'dashboard';
  $('activity').hidden = page !== 'activity';
  for (const link of document.querySelectorAll('[data-page]')) {
    if (link.dataset.page === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (page === 'dashboard') dashboard(data);
  else activityPage(data);
}

$('refresh').innerHTML = icon('refresh');
for (const link of document.querySelectorAll('[data-page]')) link.querySelector('span').innerHTML = icon(link.dataset.page);
$('refresh').addEventListener('click', () => {
  if (online && Date.now() - lastManual >= 20000) {
    lastManual = Date.now();
    monitor.refresh(true);
    refreshFeeMultiplier();
  }
});
$('status-filter').addEventListener('click', event => {
  const value = event.target.closest('button')?.dataset.filter;
  if (value) { statusFilter = value; activityLimit = 20; render(); }
});
$('tx-list').addEventListener('click', event => {
  if (event.target.id === 'more-tx') { activityLimit += 20; render(); }
});
window.addEventListener('hashchange', () => {
  page = location.hash === '#activity' ? 'activity' : 'dashboard';
  render();
  document.querySelector('main').scrollTop = 0;
  window.scrollTo(0, 0);
});
function activeRefresh() {
  if (!document.hidden && online) {
    monitor.refresh();
    refreshFeeMultiplier();
  }
}
function schedule() {
  clearInterval(viewTimer);
  if (!document.hidden) viewTimer = setInterval(render, 15_000);
}
window.addEventListener('online', () => { online = true; activeRefresh(); render(); });
window.addEventListener('offline', () => { online = false; render(); });
document.addEventListener('visibilitychange', () => { schedule(); activeRefresh(); });
window.addEventListener('pageshow', event => { if (event.persisted) activeRefresh(); });
setInterval(activeRefresh, 5_000); // Each source enforces its own due time.
if ('serviceWorker' in navigator) {
  const workers = navigator.serviceWorker;
  let controlled = Boolean(workers.controller);
  workers.addEventListener('controllerchange', () => {
    if (controlled) location.reload();
    controlled = Boolean(workers.controller);
  });
  const registration = workers.register('./sw.js', { updateViaCache: 'none' }).catch(() => null);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && navigator.onLine) registration.then(reg => reg?.update()).catch(() => {});
  });
}
render();
schedule();
activeRefresh();
