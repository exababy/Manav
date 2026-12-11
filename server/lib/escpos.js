'use strict';
/**
 * ESC/POS komut çıktısı (58mm = 32 karakter, 80mm = 48 karakter).
 * Türkçe karakterler CP857 kod sayfasıyla gönderilir; desteklemeyen yazıcılar
 * için "ascii" modu Türkçe harfleri sadeleştirir (ş->s, ğ->g ...).
 */
const { fmtMoney, fmtQty } = require('./util');

const ESC = 0x1b;
const GS = 0x1d;

const CP857 = {
  'Ç': 0x80, 'ü': 0x81, 'é': 0x82, 'â': 0x83, 'ä': 0x84, 'à': 0x85, 'å': 0x86, 'ç': 0x87,
  'ê': 0x88, 'ë': 0x89, 'è': 0x8a, 'ï': 0x8b, 'î': 0x8c, 'ı': 0x8d, 'Ä': 0x8e, 'Å': 0x8f,
  'É': 0x90, 'æ': 0x91, 'Æ': 0x92, 'ô': 0x93, 'ö': 0x94, 'ò': 0x95, 'û': 0x96, 'ù': 0x97,
  'İ': 0x98, 'Ö': 0x99, 'Ü': 0x9a, 'ø': 0x9b, '£': 0x9c, 'Ø': 0x9d, 'Ş': 0x9e, 'ş': 0x9f,
  'á': 0xa0, 'í': 0xa1, 'ó': 0xa2, 'ú': 0xa3, 'ñ': 0xa4, 'Ñ': 0xa5, 'Ğ': 0xa6, 'ğ': 0xa7,
};
const ASCII_MAP = { 'ç': 'c', 'Ç': 'C', 'ğ': 'g', 'Ğ': 'G', 'ı': 'i', 'İ': 'I', 'ö': 'o', 'Ö': 'O', 'ş': 's', 'Ş': 'S', 'ü': 'u', 'Ü': 'U', '…': '.' };

function encode(str, charset) {
  const out = [];
  for (const ch of String(str)) {
    const code = ch.codePointAt(0);
    if (code < 0x80) out.push(code);
    else if (charset === 'cp857' && CP857[ch] !== undefined) out.push(CP857[ch]);
    else if (ASCII_MAP[ch]) out.push(ASCII_MAP[ch].charCodeAt(0));
    else out.push(0x3f); // ?
  }
  return out;
}

function padR(s, n) { s = String(s); return s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length); }
function padL(s, n) { s = String(s); return s.length >= n ? s.slice(-n) : ' '.repeat(n - s.length) + s; }
function center(s, n) { s = String(s).slice(0, n); const l = Math.floor((n - s.length) / 2); return ' '.repeat(l) + s; }
function lr(l, r, n) { r = String(r); l = String(l).slice(0, Math.max(0, n - r.length - 1)); return l + ' '.repeat(n - l.length - r.length) + r; }
function wrap(s, n) {
  const words = String(s).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= n) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.flatMap((l) => (l.length > n ? l.match(new RegExp(`.{1,${n}}`, 'g')) : [l]));
}

/**
 * @param r  fiş modeli (receipt.js)
 * @param opts { codepage, charset, cut, feed }
 * @returns Buffer
 */
function receiptEscpos(r, opts = {}) {
  if (r.type === 'creport') return reportEscpos(r, opts);
  if (r.type === 'sreport') return summaryEscpos(r, opts);
  if (r.type === 'clist') return listEscpos(r, opts);
  const charset = opts.charset === 'ascii' ? 'ascii' : 'cp857';
  const N = r.options.paperWidth === 58 ? 32 : 48;
  const bytes = [];
  const raw = (...b) => bytes.push(...b);
  const txt = (s) => bytes.push(...encode(s, charset));
  const ln = (s = '') => { txt(s); raw(0x0a); };
  const align = (a) => raw(ESC, 0x61, a === 'center' ? 1 : a === 'right' ? 2 : 0);
  const bold = (on) => raw(ESC, 0x45, on ? 1 : 0);
  const size = (w, h) => raw(GS, 0x21, ((w - 1) << 4) | (h - 1));
  const sep = (ch = '-') => ln(ch.repeat(N));

  raw(ESC, 0x40); // init
  if (charset === 'cp857') raw(ESC, 0x74, Number(opts.codepage ?? 13) & 0xff);

  // Başlık
  const c = r.company;
  align('center');
  bold(true);
  size(2, 2);
  for (const l of wrap(c.name || '', Math.floor(N / 2))) ln(l);
  size(1, 1);
  if (c.branch) ln(c.branch);
  bold(false);
  if (c.phone) ln(`TEL : ${c.phone}`);
  if (c.address) for (const l of wrap(c.address, N)) ln(l);
  align('left');
  sep('=');
  ln(lr('Belge No', r.docNo || '', N));
  ln(lr('Tarih', r.date, N));
  ln(lr('Saat', r.time, N));
  sep('=');

  if (r.title) {
    align('center'); bold(true); ln(r.title); bold(false); align('left');
  }
  bold(true);
  for (const l of wrap(r.customer.name || '', N)) ln(l);
  bold(false);
  ln(r.type === 'sale' ? r.paymentLabel : r.methodLabel);
  if (r.cancelled) { align('center'); bold(true); ln('*** IPTAL EDILDI ***'); bold(false); align('left'); }

  if (r.type === 'sale') {
    sep();
    const showKdv = r.options.showKdv;
    if (N >= 48) {
      // ad(16) miktar(7) birim(5) kdv(3) fiyat(8) tutar(9)
      const nameW = showKdv ? 16 : 19;
      ln(padR('Açıklama', nameW) + padL('Miktar', 7) + ' ' + padR('Br', 4) + (showKdv ? padL('KDV', 3) : '') + padL('Fiyat', 8) + padL('Tutar', 9));
      sep();
      for (const it of r.items) {
        ln(
          padR(it.name, nameW) +
          padL(fmtQty(it.qty), 7) + ' ' +
          padR(it.unit, 4) +
          (showKdv ? padL(it.kdv, 3) : '') +
          padL(fmtMoney(it.price), 8) +
          padL(fmtMoney(it.total), 9),
        );
      }
    } else {
      for (const it of r.items) {
        ln(it.name.slice(0, N));
        const left = ` ${fmtQty(it.qty)} ${it.unit} x ${fmtMoney(it.price)}${showKdv ? ` %${it.kdv}` : ''}`;
        ln(lr(left, fmtMoney(it.total), N));
      }
    }
    sep();
    const tw = Math.min(N, 30);
    const tot = (l, v) => ln(' '.repeat(N - tw) + lr(`${l} :`, fmtMoney(v), tw));
    tot('Tutar', r.subtotal);
    tot('Iskonto', r.discount);
    bold(true);
    size(1, 2);
    tot('Gen. Toplam', r.total);
    size(1, 1);
    bold(false);
    if (r.paid > 0 && r.paymentType !== 'veresiye') tot('Odenen', r.paid);
  } else {
    sep();
    bold(true);
    size(1, 2);
    ln(lr('Tahsil Edilen :', fmtMoney(r.amount), N));
    size(1, 1);
    bold(false);
    if (r.cheque) {
      const q = r.cheque;
      if (q.no) ln(lr('Çek No', q.no, N));
      const bank = [q.bank, q.branch].filter(Boolean).join(' / ');
      if (bank) ln(lr('Banka', bank, N));
      if (q.drawer) ln(lr('Keşideci', q.drawer, N));
      ln(lr('Vade', q.due, N));
    }
  }

  if (r.options.showBalance) {
    sep();
    ln(lr('Önceki Bakiye', fmtMoney(r.balanceBefore), N));
    bold(true);
    ln(lr('Yeni Bakiye', fmtMoney(r.balanceAfter), N));
    bold(false);
  }
  ln();
  for (const l of wrap(r.totalWords, N)) ln(l);
  if (r.note) for (const l of wrap(`Not: ${r.note}`, N)) ln(l);
  if (r.options.note) { align('center'); for (const l of wrap(r.options.note, N)) ln(l); align('left'); }
  sep();
  if (r.options.footer) { align('center'); ln(r.options.footer); align('left'); }

  const feed = Math.max(0, Math.min(10, Number(opts.feed ?? 4)));
  for (let i = 0; i < feed; i++) raw(0x0a);
  if (opts.cut !== false && String(opts.cut) !== '0') raw(GS, 0x56, 0x42, 0x00); // kısmi kesim
  return typeof Buffer !== 'undefined' ? Buffer.from(bytes) : Uint8Array.from(bytes);
}

const dmy = (d) => String(d || '').slice(0, 10).split('-').reverse().join('.');

/** Müşteri satış raporu (58mm = 32, 80mm = 48 karakter) */
function reportEscpos(r, opts = {}) {
  const charset = opts.charset === 'ascii' ? 'ascii' : 'cp857';
  const N = r.options.paperWidth === 58 ? 32 : 48;
  const bytes = [];
  const raw = (...b) => bytes.push(...b);
  const txt = (s) => bytes.push(...encode(s, charset));
  const ln = (s = '') => { txt(s); raw(0x0a); };
  const align = (a) => raw(ESC, 0x61, a === 'center' ? 1 : a === 'right' ? 2 : 0);
  const bold = (on) => raw(ESC, 0x45, on ? 1 : 0);
  const size = (w, h) => raw(GS, 0x21, ((w - 1) << 4) | (h - 1));
  const sep = (ch = '-') => ln(ch.repeat(N));
  const units = ['KG', 'KASA', 'ADET'];
  const cell = (v) => (v ? fmtQty(v) : '');

  raw(ESC, 0x40);
  if (charset === 'cp857') raw(ESC, 0x74, Number(opts.codepage ?? 13) & 0xff);
  const c = r.company;
  align('center');
  bold(true);
  size(2, 2);
  for (const l of wrap(c.name || '', Math.floor(N / 2))) ln(l);
  size(1, 1);
  if (c.branch) ln(c.branch);
  bold(false);
  if (c.phone) ln(`TEL : ${c.phone}`);
  sep('=');
  bold(true);
  ln(r.title);
  bold(false);
  align('left');
  bold(true);
  for (const l of wrap(r.customer.name || '', N)) ln(l);
  bold(false);
  ln(`Tarih: ${r.from === r.to ? dmy(r.from) : `${dmy(r.from)} - ${dmy(r.to)}`}`);
  ln(`Fiş sayısı: ${r.sales.length}`);
  sep();

  if (N >= 48) {
    // ürün(18) kg(8) kasa(6) adet(6) tutar(10)
    ln(padR('Ürün', 18) + padL('KG', 8) + padL('KASA', 6) + padL('ADET', 6) + padL('Tutar', 10));
    sep();
    for (const p of r.products) {
      ln(padR(p.name, 18) + padL(cell(p.KG), 8) + padL(cell(p.KASA), 6) + padL(cell(p.ADET), 6) + padL(fmtMoney(p.total), 10));
    }
    sep();
    bold(true);
    ln(padR('Toplam', 18) + padL(cell(r.totals.KG), 8) + padL(cell(r.totals.KASA), 6) + padL(cell(r.totals.ADET), 6) + padL(fmtMoney(r.totals.total), 10));
    bold(false);
  } else {
    for (const p of r.products) {
      ln(lr(p.name, fmtMoney(p.total), N));
      ln(` ${units.filter((u) => p[u]).map((u) => `${fmtQty(p[u])} ${u}`).join('  ')}`);
    }
    sep();
    bold(true);
    ln(`Toplam: ${units.filter((u) => r.totals[u]).map((u) => `${fmtQty(r.totals[u])} ${u}`).join('  ')}`);
    bold(false);
  }
  if (!r.products.length) { align('center'); ln('Bu tarih aralığında satış yok'); align('left'); }
  sep();
  const tw = Math.min(N, 30);
  const tot = (l, v) => ln(' '.repeat(N - tw) + lr(`${l} :`, fmtMoney(v), tw));
  tot('Tutar', r.totals.total);
  if (r.discount) tot('Iskonto', r.discount);
  bold(true);
  size(1, 2);
  tot('Net Satış', r.net);
  size(1, 1);
  bold(false);
  if (r.sales.length) {
    sep();
    ln('Fişler');
    for (const s of r.sales) ln(lr(`${s.doc_no}  ${dmy(s.date)}`, fmtMoney(s.total), N));
  }
  sep();
  align('center');
  if (r.printedAt) ln(`Yazdırma: ${dmy(r.printedAt)} ${String(r.printedAt).slice(11, 16)}`);
  if (r.options.footer) ln(r.options.footer);
  align('left');
  const feed = Math.max(0, Math.min(10, Number(opts.feed ?? 4)));
  for (let i = 0; i < feed; i++) raw(0x0a);
  if (opts.cut !== false && String(opts.cut) !== '0') raw(GS, 0x56, 0x42, 0x00);
  return typeof Buffer !== 'undefined' ? Buffer.from(bytes) : Uint8Array.from(bytes);
}

const SALE_TYPE = { veresiye: 'Veresiye', nakit: 'Peşin (nakit)', havale: 'Havale/EFT', pos: 'Kredi kartı' };
const PAY_TYPE = { nakit: 'Nakit', havale: 'Havale/EFT', pos: 'Kredi kartı', cek: 'Çek' };

/** Genel satış raporu (58mm = 32, 80mm = 48 karakter) */
function summaryEscpos(r, opts = {}) {
  const charset = opts.charset === 'ascii' ? 'ascii' : 'cp857';
  const N = r.options.paperWidth === 58 ? 32 : 48;
  const bytes = [];
  const raw = (...b) => bytes.push(...b);
  const txt = (s) => bytes.push(...encode(s, charset));
  const ln = (s = '') => { txt(s); raw(0x0a); };
  const align = (a) => raw(ESC, 0x61, a === 'center' ? 1 : a === 'right' ? 2 : 0);
  const bold = (on) => raw(ESC, 0x45, on ? 1 : 0);
  const size = (w, h) => raw(GS, 0x21, ((w - 1) << 4) | (h - 1));
  const sep = (ch = '-') => ln(ch.repeat(N));
  const kv = (k, v, b) => { if (b) bold(true); ln(lr(k, v, N)); if (b) bold(false); };
  const section = (t) => { sep(); bold(true); ln(t); bold(false); };

  raw(ESC, 0x40);
  if (charset === 'cp857') raw(ESC, 0x74, Number(opts.codepage ?? 13) & 0xff);
  const c = r.company;
  align('center');
  bold(true);
  size(2, 2);
  for (const l of wrap(c.name || '', Math.floor(N / 2))) ln(l);
  size(1, 1);
  if (c.branch) ln(c.branch);
  bold(false);
  if (c.phone) ln(`TEL : ${c.phone}`);
  sep('=');
  bold(true);
  ln(r.title);
  bold(false);
  ln(`Tarih: ${r.from === r.to ? dmy(r.from) : `${dmy(r.from)} - ${dmy(r.to)}`}`);
  align('left');

  section('SATIŞ');
  kv('Fiş sayısı', String(r.sales.count));
  for (const t of ['veresiye', 'nakit', 'havale', 'pos']) {
    const x = r.byType.find((b) => b.payment_type === t);
    if (x) kv(SALE_TYPE[t], fmtMoney(x.total));
  }
  if (r.sales.discount) kv('Iskonto', fmtMoney(r.sales.discount));
  kv('Toplam Satış', fmtMoney(r.sales.total), true);

  section('TAHSİLAT');
  let payTotal = 0;
  for (const m of ['nakit', 'havale', 'pos', 'cek']) {
    const x = r.payments.find((p) => p.method === m);
    if (x) { kv(PAY_TYPE[m], fmtMoney(x.total)); payTotal += x.total; }
  }
  kv('Toplam Tahsilat', fmtMoney(payTotal), true);

  section('GÜNCEL DURUM');
  kv('Toplam alacak', fmtMoney(r.receivable));
  if (r.cheques && r.cheques.portfoy.count) kv(`Portföydeki çek (${r.cheques.portfoy.count})`, fmtMoney(r.cheques.portfoy.total));

  if (r.products.length) {
    section('ÜRÜN BAZINDA');
    for (const p of r.products) {
      const q = `${fmtQty(p.qty)} ${p.unit}`;
      if (N >= 48) ln(padR(p.name, 24) + padL(q, 12) + padL(fmtMoney(p.total), 12));
      else { ln(lr(p.name, fmtMoney(p.total), N)); ln(`  ${q}`); }
    }
  }
  if (r.customers.length) {
    section('MÜŞTERİ BAZINDA');
    for (const x of r.customers) {
      if (N >= 48) ln(padR(x.name, 28) + padL(`${x.count} fiş`, 8) + padL(fmtMoney(x.total), 12));
      else ln(lr(`${x.name.slice(0, N - 14)} (${x.count})`, fmtMoney(x.total), N));
    }
  }
  sep();
  align('center');
  if (r.printedAt) ln(`Yazdırma: ${dmy(r.printedAt)} ${String(r.printedAt).slice(11, 16)}`);
  if (r.options.footer) ln(r.options.footer);
  align('left');
  const feed = Math.max(0, Math.min(10, Number(opts.feed ?? 4)));
  for (let i = 0; i < feed; i++) raw(0x0a);
  if (opts.cut !== false && String(opts.cut) !== '0') raw(GS, 0x56, 0x42, 0x00);
  return typeof Buffer !== 'undefined' ? Buffer.from(bytes) : Uint8Array.from(bytes);
}

/** Müşteri bakiye listesi (58mm = 32, 80mm = 48 karakter) */
function listEscpos(r, opts = {}) {
  const charset = opts.charset === 'ascii' ? 'ascii' : 'cp857';
  const N = r.options.paperWidth === 58 ? 32 : 48;
  const bytes = [];
  const raw = (...b) => bytes.push(...b);
  const txt = (s) => bytes.push(...encode(s, charset));
  const ln = (s = '') => { txt(s); raw(0x0a); };
  const align = (a) => raw(ESC, 0x61, a === 'center' ? 1 : a === 'right' ? 2 : 0);
  const bold = (on) => raw(ESC, 0x45, on ? 1 : 0);
  const size = (w, h) => raw(GS, 0x21, ((w - 1) << 4) | (h - 1));
  const sep = (ch = '-') => ln(ch.repeat(N));

  raw(ESC, 0x40);
  if (charset === 'cp857') raw(ESC, 0x74, Number(opts.codepage ?? 13) & 0xff);
  const c = r.company;
  align('center');
  bold(true);
  size(2, 2);
  for (const l of wrap(c.name || '', Math.floor(N / 2))) ln(l);
  size(1, 1);
  if (c.branch) ln(c.branch);
  bold(false);
  if (c.phone) ln(`TEL : ${c.phone}`);
  sep('=');
  bold(true);
  ln(r.title);
  bold(false);
  ln(`Tarih: ${dmy(r.date)}`);
  if (r.only === 'debt') ln('Sadece borcu olanlar');
  align('left');
  sep();
  bold(true);
  ln(lr('Müşteri', 'Bakiye', N));
  bold(false);
  sep();
  for (const x of r.rows) {
    const v = fmtMoney(x.balance);
    ln(lr(x.name.slice(0, N - v.length - 1), v, N));
  }
  if (!r.rows.length) { align('center'); ln('Listede müşteri yok'); align('left'); }
  sep();
  ln(lr('Müşteri sayısı :', String(r.count), N));
  bold(true);
  size(1, 2);
  ln(lr('Toplam alacak :', fmtMoney(r.receivable), N));
  size(1, 1);
  bold(false);
  if (r.credit) ln(lr('Fazla ödeme / avans :', fmtMoney(r.credit), N));
  sep();
  align('center');
  if (r.printedAt) ln(`Yazdırma: ${dmy(r.printedAt)} ${String(r.printedAt).slice(11, 16)}`);
  if (r.options.footer) ln(r.options.footer);
  align('left');
  const feed = Math.max(0, Math.min(10, Number(opts.feed ?? 4)));
  for (let i = 0; i < feed; i++) raw(0x0a);
  if (opts.cut !== false && String(opts.cut) !== '0') raw(GS, 0x56, 0x42, 0x00);
  return typeof Buffer !== 'undefined' ? Buffer.from(bytes) : Uint8Array.from(bytes);
}

module.exports = { receiptEscpos, encode, center };
