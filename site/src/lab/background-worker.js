// The worker of the background check (lab/background.js), like the one the phone's Linux runs in: each second it
// counts for a moment and says the time, and every 5 s it asks the server, so the page sees afterwards whether the
// worker and the network went on while the page was not on screen.
let count = 0;
setInterval(() => {
  const end = performance.now() + 30;
  while (performance.now() < end) count += 1;
  postMessage({ kind: 'tick', at: Date.now(), count });
}, 1000);
setInterval(async () => {
  const at = Date.now();
  try {
    const answer = await fetch('/api/ping', { cache: 'no-store' });
    if (answer.ok) postMessage({ kind: 'ping', at });
  } catch {
    // No network now: the missing ping is the result.
  }
}, 5000);
