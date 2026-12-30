if ('serviceWorker' in navigator) {
  const workers = navigator.serviceWorker;
  let controlled = Boolean(workers.controller);
  workers.addEventListener('controllerchange', () => {
    if (controlled) location.reload();
    controlled = Boolean(workers.controller);
  });
  const registration = workers.register('./sw.js', { updateViaCache: 'none' }).catch(() => null);
  document.querySelector('#refresh').addEventListener('click', () => {
    registration.then(reg => reg?.update()).catch(() => {});
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && navigator.onLine) registration.then(reg => reg?.update()).catch(() => {});
  });
}
const key = 'community:address';
const current = localStorage.getItem(key);
const form = document.querySelector('#pick');
const input = form.querySelector('input');
const change = document.querySelector('#change');
const error = form.querySelector('output');
const forget = form.querySelector('#forget');
function select(address) {
  if (current && current !== address) localStorage.removeItem('community:data:' + current);
  if (address) localStorage.setItem(key,address);
  else localStorage.removeItem(key);
  location.reload();
}
window.addEventListener('storage', event => {
  if (!event.key || event.key === key) location.reload();
});
forget.onclick = () => select(null);
change.onclick = () => {
  form.hidden = !form.hidden;
  if (!form.hidden) input.focus();
};
form.onsubmit = async event => {
  event.preventDefault();
  const address = input.value.trim();
  error.textContent = 'Checking address…';
  const invalid = 'Enter a valid FLOP Testnet public address.';
  if (!/^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(address)) {
    error.textContent = invalid;
    return;
  }
  const submit = form.querySelector('[type=submit]');
  submit.disabled = forget.disabled = true;
  try {
    const result = await fetch('./api/validate',{headers:{'X-Wallet':address},cache:'no-store',signal:AbortSignal.timeout(12000)});
    if (result.status === 400) error.textContent = invalid;
    else if (result.ok && (await result.json()).address === address) select(address);
    else throw Error();
  } catch { error.textContent = 'Unable to verify right now. Check your connection and try again.'; }
  finally { submit.disabled = forget.disabled = false; }
};
if (current) {
  globalThis.pulseAddress = current;
  form.hidden = true;
  change.hidden = false;
  change.textContent = current.slice(0,7)+'…'+current.slice(-6)+'  ·  Change wallet';
  await import('./app.js');
} else {
  forget.hidden = true;
  document.querySelector('nav').hidden = document.querySelector('#refresh').hidden = true;
}
