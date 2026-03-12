/**
 * Somtoday CORS Proxy + Static Server
 * Run: node proxy.js
 * Open: http://localhost:3000
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = 3000;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept',
};

function proxyRequest(req, res, targetUrl, extraHeaders = {}) {
  const parsed = new url.URL(targetUrl);

  const options = {
    hostname: parsed.hostname,
    port: 443,
    path: parsed.pathname + parsed.search,
    method: req.method,
    headers: {
      'Accept': req.headers['accept'] || 'application/json',
      'Content-Type': req.headers['content-type'] || '',
      'Authorization': req.headers['authorization'] || '',
      'User-Agent': 'Mozilla/5.0',
      ...extraHeaders,
    },
  };

  // Clean empty headers
  Object.keys(options.headers).forEach(k => {
    if (!options.headers[k]) delete options.headers[k];
  });

  const proxy = https.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, {
      ...CORS_HEADERS,
      'Content-Type': proxyRes.headers['content-type'] || 'application/json',
    });
    proxyRes.pipe(res);
  });

  proxy.on('error', (e) => {
    console.error('Proxy error:', e.message);
    res.writeHead(502, CORS_HEADERS);
    res.end(JSON.stringify({ error: e.message }));
  });

  if (req.method === 'POST') {
    req.pipe(proxy);
  } else {
    proxy.end();
  }
}

const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url, true);

  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS);
    res.end();
    return;
  }

  console.log(`${req.method} ${req.url}`);

  // ── Proxy routes ─────────────────────────────────────────────

  // Organisaties lijst
  if (parsed.pathname === '/proxy/organisaties') {
    proxyRequest(req, res, 'https://servers.somtoday.nl/organisaties.json');
    return;
  }

  // OAuth token endpoint
  if (parsed.pathname === '/proxy/token') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      const options = {
        hostname: 'production.somtoday.nl',
        port: 443,
        path: '/oauth2/token',
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body),
          'User-Agent': 'Mozilla/5.0',
        },
      };
      const proxy = https.request(options, (proxyRes) => {
        let data = '';
        proxyRes.on('data', c => data += c);
        proxyRes.on('end', () => {
          res.writeHead(proxyRes.statusCode, {
            ...CORS_HEADERS,
            'Content-Type': 'application/json',
          });
          res.end(data);
        });
      });
      proxy.on('error', e => {
        res.writeHead(502, CORS_HEADERS);
        res.end(JSON.stringify({ error: e.message }));
      });
      proxy.write(body);
      proxy.end();
    });
    return;
  }

  // Somtoday API proxy: /proxy/api?url=https://school-api.somtoday.nl/rest/v1/...
  if (parsed.pathname === '/proxy/api') {
    const targetUrl = parsed.query.url;
    if (!targetUrl || !targetUrl.startsWith('https://')) {
      res.writeHead(400, CORS_HEADERS);
      res.end(JSON.stringify({ error: 'Missing or invalid url param' }));
      return;
    }
    proxyRequest(req, res, targetUrl);
    return;
  }

  // ── Static file server ────────────────────────────────────────
  let filePath = parsed.pathname === '/' ? '/index.html' : parsed.pathname;
  filePath = path.join(__dirname, filePath);

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath);
    const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
    res.writeHead(200, { 'Content-Type': mime[ext] || 'text/plain' });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`\n✅ Somtoday proxy draait op http://localhost:${PORT}`);
  console.log(`   Open http://localhost:${PORT} in je browser\n`);
});