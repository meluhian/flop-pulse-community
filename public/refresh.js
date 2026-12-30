// This recovery route is deliberately outside the cache-first app shell.
async function update() {
  if (!navigator.serviceWorker) return;
  const sw = navigator.serviceWorker;
  const reg = await sw.register('./sw.js', {updateViaCache:'none'});
  if (!reg.installing) await reg.update();
  for (let i = 0; i < 60; i++) {
    const worker = sw.controller;
    if (worker && worker === reg.active && !reg.installing && !reg.waiting) {
      const channel = new MessageChannel();
      const ready = await new Promise(resolve => {
        channel.port1.onmessage = e => resolve(Boolean(e.data));
        worker.postMessage('pulse-ready', [channel.port2]);
        setTimeout(() => resolve(false), 500);
      });
      channel.port1.close();
      if (ready && worker === sw.controller) return;
    }
    await new Promise(resolve => setTimeout(resolve, 400));
  }
  throw Error('Update pending');
}
update().then(() => location.replace('./#activity')).catch(() => {
  document.querySelector('[role=status]').textContent = 'Update incomplete. Check your connection and retry.';
});
