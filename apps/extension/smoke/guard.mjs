// Smokes run a test backend on :4000. A ShieldArc already loaded in your own Chrome would connect to it and keep
// the test policy (e.g. an all-day bedtime) once the smoke stops. Listen on :4000 a bit longer than the extension's
// longest reconnect backoff (5 s): any /ws upgrade means another ShieldArc is waiting, so stop before it gets a policy.
import { createServer } from 'node:http';

export async function assertNoOtherShieldArc(ms = 6000) {
  let seen = false;
  const srv = createServer((_q, res) => res.end());
  srv.on('upgrade', (req, sock) => { if (req.url?.startsWith('/ws')) seen = true; sock.destroy(); });
  await new Promise((ok, fail) => { srv.once('error', fail); srv.listen(4000, '127.0.0.1', ok); });
  await new Promise((r) => setTimeout(r, ms));
  srv.closeAllConnections();
  await new Promise((r) => srv.close(r));
  if (seen) {
    console.error('Another ShieldArc extension (your own Chrome?) is trying to reach :4000. It would pick up the test policy.\n'
      + 'Turn ShieldArc off in chrome://extensions (or close that Chrome), then run the smoke again.');
    process.exit(2);
  }
}
