'use strict';
const { round2, round3 } = require('./util');

const UNITS = ['KG', 'KASA', 'ADET'];

/**
 * Satış kalemlerini ürün bazında birim sütunlarına çevirir.
 * items: [{ name, unit, qty, total }]
 * -> { products: [{ name, KG, KASA, ADET, total }], totals: { KG, KASA, ADET, total } }
 */
function pivotByUnit(items) {
  const map = new Map();
  const totals = { KG: 0, KASA: 0, ADET: 0, total: 0 };
  for (const i of items) {
    const unit = UNITS.includes(i.unit) ? i.unit : 'ADET';
    const row = map.get(i.name) || { name: i.name, KG: 0, KASA: 0, ADET: 0, total: 0 };
    row[unit] = round3(row[unit] + Number(i.qty));
    row.total = round2(row.total + Number(i.total));
    totals[unit] = round3(totals[unit] + Number(i.qty));
    totals.total = round2(totals.total + Number(i.total));
    map.set(i.name, row);
  }
  const products = [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'tr'));
  return { products, totals };
}

/**
 * Müşteri satış raporunu yazdırılabilir belgeye çevirir (PDF / ESC/POS / ekran ortak modeli).
 * base: { customer, from, to, products, totals, discount, net, sales }
 * s: ayarlar
 */
function reportDoc(base, s, printedAt) {
  const { companyFrom, optionsFrom } = require('./receipt');
  return {
    ...base,
    type: 'creport',
    id: base.customer.id,
    title: 'MÜŞTERİ SATIŞ RAPORU',
    docNo: `Rapor-${base.from}_${base.to}`, // dosya adı (ASCII)
    company: companyFrom(s),
    options: optionsFrom(s),
    printedAt,
  };
}

/** Genel satış raporu (Raporlar sayfası) yazdırılabilir belge */
function summaryDoc(base, s, printedAt) {
  const { companyFrom, optionsFrom } = require('./receipt');
  return {
    ...base,
    type: 'sreport',
    id: 0,
    title: 'SATIŞ RAPORU',
    docNo: `Satis-Raporu-${base.from}_${base.to}`,
    company: companyFrom(s),
    options: optionsFrom(s),
    printedAt,
  };
}

/**
 * Müşteri bakiye listesi (Müşteriler sayfası).
 * customers: [{ id, name, phone, balance, last_sale }], only: 'debt' ise sadece borcu olanlar
 */
function customerListDoc(customers, only, s, printedAt) {
  const { companyFrom, optionsFrom } = require('./receipt');
  const rows = customers
    .filter((c) => (only === 'debt' ? Number(c.balance) > 0.005 : true))
    .map((c) => ({ id: c.id, name: c.name, phone: c.phone || '', balance: round2(c.balance), last_sale: c.last_sale || null }))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const receivable = round2(rows.reduce((a, c) => a + (c.balance > 0 ? c.balance : 0), 0));
  const credit = round2(rows.reduce((a, c) => a + (c.balance < 0 ? -c.balance : 0), 0));
  const date = String(printedAt).slice(0, 10);
  return {
    type: 'clist',
    id: 0,
    only: only === 'debt' ? 'debt' : 'all',
    title: 'MÜŞTERİ BAKİYE LİSTESİ',
    docNo: `Musteri-Bakiye-${date}`,
    date,
    rows,
    count: rows.length,
    receivable,
    credit,
    net: round2(receivable - credit),
    company: companyFrom(s),
    options: optionsFrom(s),
    printedAt,
  };
}

module.exports = { pivotByUnit, reportDoc, summaryDoc, customerListDoc };
