'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const config = require('../config');
const { renderPdf } = require('./pdf');

// Fontlar bir kez okunur (her PDF'te diskten okumak yerine)
const FONTS = {
  regular: fs.readFileSync(path.join(config.fontsDir, 'DejaVuSans.ttf')),
  bold: fs.readFileSync(path.join(config.fontsDir, 'DejaVuSans-Bold.ttf')),
};

// Aynı fiş tekrar istenirse yeniden üretmeden gönder. Anahtar fişin tüm içeriğidir;
// fiş düzenlenir, iptal edilir veya ayarlar değişirse anahtar da değişir.
const cache = new Map();
const MAX = 100;

/** Fiş modelinden PDF Buffer üretir */
async function receiptPdf(r) {
  const key = crypto.createHash('sha1').update(JSON.stringify(r)).digest('hex');
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit); // en son kullanılan sona
    return hit;
  }
  const buf = Buffer.concat(await renderPdf(PDFDocument, FONTS, r));
  cache.set(key, buf);
  if (cache.size > MAX) cache.delete(cache.keys().next().value);
  return buf;
}

module.exports = { receiptPdf };
