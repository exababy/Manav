'use strict';
const config = require('./config');
const path = require('path');
const fs = require('fs');
const express = require('express');
const { createDb } = require('./db');
const { seed } = require('./db/seed');
const api = require('./routes/api');
const { createAssetServer } = require('./lib/assets');
const timing = require('./lib/timing');

async function createApp() {
  const db = await createDb();
  const { secret } = await seed(db);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.json({ limit: '6mb' }));

  // API yanıtları hiçbir yerde (Cloudflare dahil) önbelleğe alınmasın: veriler her zaman güncel
  app.use('/api', timing.middleware, (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, api(db, secret));

  fs.mkdirSync(config.uploadsDir, { recursive: true });
  app.use('/uploads', express.static(config.uploadsDir, { maxAge: '30d' }));

  // Dosya sürümleme: HTML ve JS içindeki bağlantılara ?v=<sürüm> eklenir.
  // Sürümlü istekler 1 yıl önbellekte kalabilir; güncellemede sürüm değişir.
  const assets = createAssetServer(config.publicDir);
  const LONG = 'public, max-age=31536000, immutable';
  const sendRendered = (res, file, kind, type, cacheControl) => {
    res.set('Content-Type', type);
    res.set('Cache-Control', cacheControl);
    res.send(assets.render(file, kind));
  };
  const cacheFor = (req) => (req.query.v && req.query.v === assets.current() ? LONG : 'no-cache');
  app.get(['/', '/index.html'], (req, res) => sendRendered(res, 'index.html', 'html', 'text/html; charset=utf-8', 'no-cache'));
  app.get('/yazdir.html', (req, res) => sendRendered(res, 'yazdir.html', 'html', 'text/html; charset=utf-8', 'no-cache'));
  app.get('/sw.js', (req, res) => sendRendered(res, 'sw.js', 'sw', 'text/javascript; charset=utf-8', 'no-cache'));
  app.get(/^\/js\/[\w.-]+\.js$/, (req, res, next) => {
    const file = req.path.slice(1);
    if (!fs.existsSync(path.join(config.publicDir, file))) return next();
    sendRendered(res, file, 'js', 'text/javascript; charset=utf-8', cacheFor(req));
  });
  app.use(express.static(config.publicDir, {
    index: false,
    setHeaders(res, file) {
      if (/\.css$/.test(file)) res.set('Cache-Control', cacheFor(res.req));
      else if (/\.(html|webmanifest)$/.test(file)) res.set('Cache-Control', 'no-cache');
    },
  }));
  app.get(/^\/(?!api|uploads).*/, (req, res) => sendRendered(res, 'index.html', 'html', 'text/html; charset=utf-8', 'no-cache'));

  // Hata yakalayıcı
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 && !err.status ? 'Sunucu hatası' : err.message });
  });

  return { app, db };
}

if (require.main === module) {
  createApp()
    .then(({ app }) => {
      app.listen(config.port, () => {
        console.log(`YNS TARIM çalışıyor: http://localhost:${config.port}  (veritabanı: ${config.dbClient})`);
      });
    })
    .catch((e) => {
      console.error('Başlatılamadı:', e);
      process.exit(1);
    });
}

module.exports = { createApp };
