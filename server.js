const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.sql': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon'
};

const ALLOWED_FILES = new Set([
  '/index.html',
  '/assets/styles.css',
  '/assets/app.js',
  '/assets/storage.js',
  '/favicon.svg',
  '/vendor/qrcode.js',
  '/supabase/schema.sql',
  '/ascii-studio/index.html',
  '/ascii-studio/config.js',
  '/ascii-studio/assets/bg-song.mp3',
  '/ascii-studio/assets/bg-song-2.mp3',
  '/ascii-studio/assets/og-preview.png'
]);

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
  }

  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  let pathname = decodeURIComponent(urlObj.pathname);
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/ascii-studio' || pathname === '/ascii-studio/') pathname = '/ascii-studio/index.html';
  if (pathname === '/favicon.ico') pathname = '/favicon.svg';

  if (!ALLOWED_FILES.has(pathname)) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end('Not Found');
  }

  const fullPath = path.join(ROOT, pathname.slice(1));

  fs.stat(fullPath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.end('Not Found');
    }

    const ext = path.extname(fullPath).toLowerCase();
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.method === 'HEAD') {
      return res.end();
    }

    fs.createReadStream(fullPath).pipe(res);
  });
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Zuu Wish + ASCII Studio server running at http://localhost:${PORT}`);
  });
}

module.exports = server;
