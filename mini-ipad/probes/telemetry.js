// What the app reports. The visit lasts some seconds, moves the picture and leaves, and the
// report is printed in place of being sent. Then ask the collector, with a body that it
// refuses and never stores, whether a post from this address gets there.
addEventListener('load', async () => {
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  await wait(6000);
  dispatchEvent(new Event('pagehide'));
  await wait(500);
  const endpoint = 'https://fn-telemetry.mathornament.workers.dev/api/ingest';
  const answer = await probe
    .fetch(endpoint, { method: 'POST', body: '{"episodes":[]}', credentials: 'omit' })
    .then(async (r) => ({ collector: r.status, says: await r.text() }), (e) => ({ failed: String(e) }));
  probe.say(answer);
  probe.say('done');
});
