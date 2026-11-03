'use strict';
/**
 * İstek başına süre ölçümü: toplam süre, veritabanında geçen süre ve sorgu sayısı.
 * Sonuç "Server-Timing" başlığıyla gönderilir (Ayarlar > Hız Testi bunu okur) ve
 * yavaş istekler sunucu loguna yazılır.
 */
const { AsyncLocalStorage } = require('async_hooks');

const als = new AsyncLocalStorage();
const SLOW_MS = 800;

/** Veritabanı fonksiyonunu süre ölçen sürümüyle sarar */
function timed(fn) {
  return async function (...args) {
    const st = als.getStore();
    if (!st) return fn.apply(this, args);
    const t = process.hrtime.bigint();
    try {
      return await fn.apply(this, args);
    } finally {
      st.db += Number(process.hrtime.bigint() - t) / 1e6;
      st.q += 1;
    }
  };
}

function instrument(api) {
  for (const k of ['all', 'get', 'run', 'exec']) if (typeof api[k] === 'function') api[k] = timed(api[k]);
  return api;
}

function middleware(req, res, next) {
  const st = { start: process.hrtime.bigint(), db: 0, q: 0 };
  const ms = () => Number(process.hrtime.bigint() - st.start) / 1e6;
  const writeHead = res.writeHead;
  res.writeHead = function (...args) {
    try {
      res.setHeader('Server-Timing', `db;dur=${st.db.toFixed(1)};desc="${st.q}", app;dur=${ms().toFixed(1)}`);
    } catch { /* başlıklar gönderilmiş */ }
    return writeHead.apply(this, args);
  };
  res.on('finish', () => {
    const total = ms();
    if (total > SLOW_MS) {
      console.warn(`[YAVAŞ] ${req.method} ${req.originalUrl.split('?')[0]} ${total.toFixed(0)} ms (veritabanı ${st.db.toFixed(0)} ms, ${st.q} sorgu)`);
    }
  });
  als.run(st, next);
}

module.exports = { instrument, middleware };
