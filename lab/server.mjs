import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const srcRoot = path.resolve(fileURLToPath(new URL('../src/', import.meta.url)));

const harness = `<!doctype html>
<meta charset="utf-8">
<title>devTools-snitch lab</title>
<pre id="out">collecting…</pre>
<script type="module">
  import { createDetector } from '/src/index.js';
  const params = new URLSearchParams(location.search);
  const detector = createDetector({
    consoleTiming: params.get('table') === '1',
    debuggerProbe: params.get('debugger') === '1',
    stringErrorProbe: params.get('stringError') === '1',
  });
  detector.start();
  const send = (signature) => fetch('/result', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ caseId: params.get('case') || 'closed', signature }),
  });
  setTimeout(() => send(detector.signature()).catch((error) => {
    document.querySelector('#out').textContent = String(error);
  }), 2000);
  detector.check('lab');
  document.querySelector('#out').textContent = detector.signature().headline;
</script>`;

export function startLab(port = 0) {
  const results = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'POST' && url.pathname === '/result') {
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        try { results.push(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch { /* ignore malformed */ }
        res.writeHead(204).end();
      });
      return;
    }
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(harness);
      return;
    }
    if (req.method === 'GET' && url.pathname.startsWith('/src/')) {
      const rel = path.normalize(url.pathname.slice('/src/'.length));
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        res.writeHead(400).end('bad path');
        return;
      }
      const file = path.join(srcRoot, rel);
      if (!file.startsWith(srcRoot) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        res.writeHead(404).end('missing');
        return;
      }
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }).end(fs.readFileSync(file));
      return;
    }
    res.writeHead(404).end('not found');
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        url: `http://127.0.0.1:${address.port}/`,
        results,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}
