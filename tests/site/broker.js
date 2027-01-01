import http from 'node:http';
import { wsServer as Server } from 'playwright-core/lib/utilsBundle';

// Introduces two browsers to each other the way PeerJS's public broker does, on this computer, so that the tests for
// playing with a friend need no internet.
export async function startBroker() {
  const here = new Map(), web = http.createServer((_, res) => { res.setHeader('access-control-allow-origin', '*'); res.end(Math.random().toString(36).slice(2)); });
  const sockets = new Server({ server: web });
  sockets.on('connection', (socket, req) => {
    const id = new URL(req.url, 'http://x').searchParams.get('id'), say = (m) => socket.send(JSON.stringify(m));
    if (here.has(id)) { say({ type: 'ID-TAKEN', payload: { msg: 'taken' } }); socket.close(); return; }
    here.set(id, socket); say({ type: 'OPEN' });
    socket.on('message', (text) => {
      const m = JSON.parse(text); if (m.type === 'HEARTBEAT') return;
      const to = here.get(m.dst); if (to) to.send(JSON.stringify({ ...m, src: id })); else if (m.type === 'OFFER') say({ type: 'EXPIRE', src: m.dst });
    });
    socket.on('close', () => { if (here.get(id) === socket) here.delete(id); });
  });
  await new Promise((done) => web.listen(0, 'localhost', done));
  return { options: { host: 'localhost', port: web.address().port, path: '/', secure: false, config: { iceServers: [] } }, stop() { for (const s of here.values()) s.terminate(); web.close(); } };
}
