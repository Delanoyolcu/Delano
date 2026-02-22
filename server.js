/**
 * Turizm Acente - Sunucu
 * Verileri data.json dosyasında tutar; tüm cihazlar aynı veriyi görür.
 * Çalıştırma: node server.js
 * Canlıda: Bu sunucuyu çalıştırdığınızda (örn. Render, Railway, kendi VPS) aynı data.json kullanılır.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data.json');

function readData() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(raw);
  } catch (e) {
    if (e.code === 'ENOENT') return { passengers: [], users: null, log: [] };
    console.error('data.json okunamadı:', e.message);
    return { passengers: [], users: null, log: [] };
  }
}

function writeData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.css': 'text/css',
};

const server = http.createServer((req, res) => {
  const url = req.url === '/' ? '/index.html' : req.url;

  // API: veriyi oku / yaz
  if (url === '/api/data') {
    if (req.method === 'GET') {
      const data = readData();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
      return;
    }
    if (req.method === 'POST') {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        try {
          const data = JSON.parse(body);
          writeData({
            passengers: Array.isArray(data.passengers) ? data.passengers : [],
            users: data.users,
            log: Array.isArray(data.log) ? data.log : [],
          });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
        } catch (e) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: e.message }));
        }
      });
      return;
    }
  }

  // Statik dosya
  const filePath = path.join(__dirname, url.split('?')[0]);
  if (!filePath.startsWith(__dirname) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  res.end(fs.readFileSync(filePath));
});

server.listen(PORT, () => {
  console.log(`Turizm Acente sunucusu: http://localhost:${PORT}`);
  console.log('Veriler data.json dosyasında saklanıyor (tüm cihazlar aynı veriyi görür).');
});
