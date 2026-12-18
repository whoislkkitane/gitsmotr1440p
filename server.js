const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer, WebSocket } = require('ws');

const root = __dirname;
const rooms = new Map();
const server = http.createServer((req, res) => {
  const file = new URL(req.url, 'http://localhost').pathname === '/' ? 'screen-share.html' : path.basename(new URL(req.url, 'http://localhost').pathname);
  const target = path.join(root, file);
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) { res.writeHead(404).end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8' });
  fs.createReadStream(target).pipe(res);
});
const wss = new WebSocketServer({ server });
function send(ws, data) { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); }
wss.on('connection', ws => {
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'create') {
      let code; do { code = Math.random().toString(36).slice(2, 8).toUpperCase(); } while (rooms.has(code));
      rooms.set(code, { host: ws, guest: null }); ws.room = code; ws.role = 'host'; send(ws, { type: 'created', code }); return;
    }
    if (m.type === 'join') {
      const room = rooms.get(String(m.code || '').toUpperCase());
      if (!room || room.guest) { send(ws, { type: 'error', message: 'Код не найден или комната уже занята' }); return; }
      room.guest = ws; ws.room = String(m.code).toUpperCase(); ws.role = 'guest'; send(ws, { type: 'joined' }); send(room.host, { type: 'peer-joined' }); return;
    }
    const room = rooms.get(ws.room); if (!room) return;
    const other = ws.role === 'host' ? room.guest : room.host;
    if (['offer', 'answer', 'ice'].includes(m.type)) send(other, m);
  });
  ws.on('close', () => { const r = rooms.get(ws.room); if (r) { send(ws.role === 'host' ? r.guest : r.host, { type: 'peer-left' }); if (ws.role === 'host') rooms.delete(ws.room); else r.guest = null; } });
});
const port = process.env.PORT || 8080;
server.listen(port, '0.0.0.0', () => console.log(`Screen Room: http://localhost:${port}`));
