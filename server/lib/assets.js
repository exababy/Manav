'use strict';
/**
 * Önbellek sürümleme: uygulama dosyalarının içeriğinden kısa bir sürüm kodu üretir ve
 * HTML / JS içindeki bağlantılara "?v=<sürüm>" ekler. Her güncellemede kod değişir,
 * böylece Cloudflare ve tarayıcı dosyaları uzun süre önbellekte tutabilir ama
 * yeni sürüm yayınlandığında hemen yenisini alır.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/** HTML içindeki css/js bağlantılarına sürüm ekler */
function versionHtml(html, v) {
  return html.replace(/(src|href)="((?:js|css)\/[\w.-]+\.(?:js|css))(?:\?v=[^"]*)?"/g, `$1="$2?v=${v}"`);
}

/** JS modüllerindeki göreli import'lara sürüm ekler: from './core.js' -> './core.js?v=..' */
function versionJs(code, v) {
  return code.replace(/(\bfrom\s+|\bimport\s*\(\s*)(['"])(\.{1,2}\/[\w./-]+\.js)(?:\?v=[^'"]*)?\2/g, `$1$2$3?v=${v}$2`);
}

/** Service worker: önbellek adını sürüme bağlar (sürüm değişince eski önbellek silinir) */
function versionSw(code, v) {
  return code.replace(/const CACHE = '[^']*';/, `const CACHE = 'yns-${v}';`);
}

function assetFiles(dir) {
  const out = [];
  for (const sub of ['js', 'css']) {
    const d = path.join(dir, sub);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).sort()) if (/\.(js|css)$/.test(f)) out.push(path.join(d, f));
  }
  for (const f of fs.readdirSync(dir).sort()) if (/\.(html|js)$/.test(f)) out.push(path.join(dir, f));
  return out;
}

/** Dosya içeriklerinin özetinden sürüm kodu */
function computeVersion(dir) {
  const h = crypto.createHash('sha1');
  for (const f of assetFiles(dir)) {
    h.update(path.relative(dir, f));
    h.update(fs.readFileSync(f));
  }
  return h.digest('hex').slice(0, 10);
}

/**
 * Çalışan sunucu için: sürümü dosyalar değiştikçe günceller (en fazla 2 sn'de bir kontrol)
 * ve sürümlenmiş dosya içeriklerini bellekte tutar.
 */
function createAssetServer(dir) {
  let version = computeVersion(dir);
  let checkedAt = Date.now();
  let stamp = '';
  const cache = new Map();

  const statStamp = () => assetFiles(dir).map((f) => {
    try { const s = fs.statSync(f); return `${f}:${s.mtimeMs}:${s.size}`; } catch { return f; }
  }).join('|');
  stamp = statStamp();

  function current() {
    if (Date.now() - checkedAt > 2000) {
      checkedAt = Date.now();
      const s = statStamp();
      if (s !== stamp) {
        stamp = s;
        version = computeVersion(dir);
        cache.clear();
      }
    }
    return version;
  }

  /** file: public içindeki göreli yol; kind: html | js | sw */
  function render(file, kind) {
    const v = current();
    const key = `${kind}:${file}`;
    if (!cache.has(key)) {
      const raw = fs.readFileSync(path.join(dir, file), 'utf8');
      const out = kind === 'html' ? versionHtml(raw, v) : kind === 'sw' ? versionSw(raw, v) : versionJs(raw, v);
      cache.set(key, out);
    }
    return cache.get(key);
  }

  return { current, render };
}

module.exports = { versionHtml, versionJs, versionSw, computeVersion, createAssetServer };
