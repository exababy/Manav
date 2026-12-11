'use strict';
/**
 * Termal fiş görünümünde PDF (58 / 80 mm). Türkçe karakterler için DejaVu fontu gömülür.
 */
const { fmtMoney, fmtQty } = require('./util');

const MM = 72 / 25.4;

/** fonts: { regular, bold } — dosya yolu (Node) veya ArrayBuffer (tarayıcı) */
function newDoc(PDFDocument, fonts, width, height) {
  const doc = new PDFDocument({ size: [width, height], margin: 0, autoFirstPage: true, info: { Title: 'Fiş', Creator: 'YNS TARIM' } });
  doc.registerFont('R', fonts.regular);
  doc.registerFont('B', fonts.bold);
  return doc;
}

/** Metni verilen genişliğe sığacak şekilde kısaltır */
function fit(doc, text, width) {
  text = String(text ?? '');
  if (doc.widthOfString(text) <= width) return text;
  while (text.length > 1 && doc.widthOfString(text + '…') > width) text = text.slice(0, -1);
  return text + '…';
}

/**
 * Fişi çizer. draw=false ise sadece yüksekliği hesaplar.
 */
function layout(doc, r, draw) {
  const W = doc.page.width;
  const M = 8;
  const IW = W - M * 2;
  const narrow = r.options.paperWidth === 58;
  let y = M + 2;

  const text = (str, x, yy, opts = {}) => {
    if (draw) doc.text(str, x, yy, { lineBreak: false, ...opts });
  };
  const line = (yy, dash = false) => {
    if (!draw) return;
    doc.save().lineWidth(0.5);
    if (dash) doc.dash(2, { space: 2 });
    doc.moveTo(M, yy).lineTo(W - M, yy).stroke();
    doc.restore();
  };
  const para = (str, font, size, opts = {}) => {
    doc.font(font).fontSize(size);
    const h = doc.heightOfString(str, { width: IW, ...opts });
    if (draw) doc.text(str, M, y, { width: IW, ...opts });
    y += h;
  };

  // ---- Başlık ----
  const c = r.company;
  const boxRows = [['BelgeNo', r.docNo || ''], ['Tarih', r.date], ['Saat', r.time]];

  if (narrow) {
    para(c.name || '', 'B', 13, { align: 'center' });
    if (c.branch) para(c.branch, 'B', 9, { align: 'center' });
    if (c.phone) para(`TEL : ${c.phone}`, 'B', 7, { align: 'center' });
    if (c.address) para(c.address, 'R', 6.5, { align: 'center' });
    y += 4;
    const rowH = 11;
    const lw = 44;
    if (draw) {
      doc.lineWidth(0.6).rect(M, y, IW, rowH * 3).stroke();
      for (let i = 1; i < 3; i++) doc.moveTo(M, y + rowH * i).lineTo(M + IW, y + rowH * i).stroke();
      doc.moveTo(M + lw, y).lineTo(M + lw, y + rowH * 3).stroke();
      boxRows.forEach(([k, v], i) => {
        doc.font('R').fontSize(7.5);
        text(k, M + 2, y + i * rowH + 2.5, { width: lw - 4, align: 'right' });
        text(v, M + lw + 2, y + i * rowH + 2.5, { width: IW - lw - 4, align: 'right' });
      });
    }
    y += rowH * 3 + 8;
  } else {
    const leftW = IW * 0.52;
    const boxX = M + leftW + 4;
    const boxW = IW - leftW - 4;
    const rowH = 12;
    const top = y;
    // Sol: firma
    doc.font('B').fontSize(13);
    const nameH = doc.heightOfString(c.name || '', { width: leftW });
    text(c.name || '', M, y, { width: leftW, lineBreak: true });
    let ly = y + nameH;
    if (c.branch) {
      doc.font('B').fontSize(10);
      text(c.branch, M, ly, { width: leftW, lineBreak: true });
      ly += doc.heightOfString(c.branch, { width: leftW });
    }
    if (c.phone) {
      doc.font('B').fontSize(7);
      ly += 3;
      text(`TEL : ${c.phone}`, M, ly, { width: leftW });
      ly += 9;
    }
    // Sağ: kutu
    if (draw) {
      doc.lineWidth(0.6).rect(boxX, top, boxW, rowH * 3).stroke();
      for (let i = 1; i < 3; i++) doc.moveTo(boxX, top + rowH * i).lineTo(boxX + boxW, top + rowH * i).stroke();
      const lw = boxW * 0.4;
      doc.moveTo(boxX + lw, top).lineTo(boxX + lw, top + rowH * 3).stroke();
      boxRows.forEach(([k, v], i) => {
        doc.font('R').fontSize(7.5);
        text(k, boxX + 1, top + i * rowH + 2.8, { width: lw - 3, align: 'right' });
        text(fit(doc, v, boxW - lw - 4), boxX + lw + 2, top + i * rowH + 2.8, { width: boxW - lw - 4, align: 'right' });
      });
    }
    y = Math.max(ly, top + rowH * 3) + 3;
    if (c.address) para(c.address, 'R', 6.5);
    line(y + 1);
    y += 10;
  }

  // ---- Müşteri / ödeme tipi ----
  if (r.title) para(r.title, 'B', 10, { align: 'center' });
  if (r.title) y += 3;
  para(r.customer.name || '', 'R', 11);
  y += 2;
  para(r.type === 'sale' ? r.paymentLabel : r.methodLabel, 'R', 11);
  if (r.cancelled) {
    y += 2;
    para('*** İPTAL EDİLDİ ***', 'B', 11, { align: 'center' });
  }
  y += 8;

  if (r.type === 'sale') {
    doc.font('R').fontSize(7);
    text('Açıklama', M + 6, y, { oblique: true });
    y += 10;
    line(y, true);
    y += 3;

    const fs = narrow ? 7 : 7.2;
    const rowH = fs + 3.2;
    const showKdv = r.options.showKdv;

    if (narrow) {
      for (const it of r.items) {
        doc.font('R').fontSize(fs);
        text(fit(doc, it.name, IW), M, y);
        y += rowH;
        const left = `  ${fmtQty(it.qty)} ${it.unit} x ${fmtMoney(it.price)}${showKdv ? `  %${it.kdv}` : ''}`;
        text(left, M, y);
        text(fmtMoney(it.total), M, y, { width: IW, align: 'right' });
        y += rowH + 1;
      }
    } else {
      // Sütunlar: ad | miktar | birim | kdv | fiyat | tutar
      const cols = showKdv
        ? { name: 0.33, qty: 0.13, unit: 0.14, kdv: 0.05, price: 0.16, total: 0.19 }
        : { name: 0.38, qty: 0.13, unit: 0.14, kdv: 0, price: 0.16, total: 0.19 };
      const xs = {};
      let x = M;
      for (const [k, f] of Object.entries(cols)) {
        xs[k] = { x, w: IW * f };
        x += IW * f;
      }
      for (const it of r.items) {
        doc.font('R').fontSize(fs);
        text(fit(doc, it.name, xs.name.w - 2), xs.name.x, y);
        text(fmtQty(it.qty), xs.qty.x, y, { width: xs.qty.w - 2, align: 'right' });
        text(fit(doc, it.unit, xs.unit.w - 3), xs.unit.x + 3, y);
        if (showKdv) text(String(it.kdv), xs.kdv.x, y, { width: xs.kdv.w, align: 'center' });
        text(fmtMoney(it.price), xs.price.x, y, { width: xs.price.w, align: 'right' });
        text(fmtMoney(it.total), xs.total.x, y, { width: xs.total.w, align: 'right' });
        y += rowH;
      }
    }
    y += 2;
    line(y, true);
    y += 12;

    // ---- Toplamlar ----
    // 58 mm'de tutar sütunu geniş olsun (büyük tutarlar alt satıra kaymasın)
    const labelX = narrow ? M : M + IW * 0.3;
    const labelW = narrow ? IW * 0.52 : IW * 0.38;
    const valX = labelX + labelW;
    const valW = IW - (valX - M);
    const totRow = (label, val, bold) => {
      doc.font(bold ? 'B' : 'R').fontSize(9);
      text(`${label} :`, labelX, y, { width: labelW });
      doc.font('B').fontSize(9);
      text(fmtMoney(val), valX, y, { width: valW, align: 'right' });
      y += 17;
    };
    totRow('Tutar', r.subtotal);
    totRow('İskonto', r.discount);
    totRow('Gen. Toplam', r.total, true);
    if (r.paid > 0 && r.paymentType !== 'veresiye') totRow('Ödenen', r.paid);
  } else {
    // Tahsilat
    line(y, true);
    y += 10;
    doc.font('R').fontSize(9);
    text('Tahsil Edilen :', M + IW * 0.2, y, { width: IW * 0.45 });
    doc.font('B').fontSize(11);
    text(fmtMoney(r.amount), M, y - 1, { width: IW, align: 'right' });
    y += 18;
    if (r.cheque) {
      const q = r.cheque;
      const row = (k, v) => {
        if (!v) return;
        doc.font('R').fontSize(8);
        text(k, M, y, { width: IW * 0.35 });
        text(fit(doc, v, IW * 0.65), M + IW * 0.35, y, { width: IW * 0.65, align: 'right' });
        y += 11;
      };
      row('Çek No', q.no);
      row('Banka', [q.bank, q.branch].filter(Boolean).join(' / '));
      row('Keşideci', q.drawer);
      row('Vade', q.due);
      y += 4;
    }
  }

  if (r.options.showBalance) {
    line(y - 4, true);
    y += 2;
    const row = (label, val) => {
      doc.font('R').fontSize(8);
      text(label, M, y, { width: IW * 0.6 });
      doc.font('B').fontSize(8);
      text(fmtMoney(val), M, y, { width: IW, align: 'right' });
      y += 12;
    };
    row('Önceki Bakiye', r.balanceBefore);
    row('Yeni Bakiye', r.balanceAfter);
    y += 4;
  }

  y += 6;
  para(r.totalWords, 'R', 8);
  if (r.note) {
    y += 3;
    para(`Not: ${r.note}`, 'R', 7);
  }
  if (r.options.note) {
    y += 3;
    para(r.options.note, 'R', 7, { align: 'center' });
  }
  y += 6;
  line(y);
  y += 6;
  if (r.options.footer) para(r.options.footer, 'R', 9, { align: 'center' });
  y += M + 6;
  return y;
}

const dmy = (d) => String(d || '').slice(0, 10).split('-').reverse().join('.');

/** Müşteri satış raporu (termal fiş görünümünde). draw=false ise yüksekliği hesaplar. */
function layoutReport(doc, r, draw) {
  const W = doc.page.width;
  const M = 8;
  const IW = W - M * 2;
  const narrow = r.options.paperWidth === 58;
  let y = M + 2;
  const text = (str, x, yy, opts = {}) => { if (draw) doc.text(str, x, yy, { lineBreak: false, ...opts }); };
  const line = (yy, dash = false) => {
    if (!draw) return;
    doc.save().lineWidth(0.5);
    if (dash) doc.dash(2, { space: 2 });
    doc.moveTo(M, yy).lineTo(W - M, yy).stroke();
    doc.restore();
  };
  const para = (str, font, size, opts = {}) => {
    doc.font(font).fontSize(size);
    const h = doc.heightOfString(str, { width: IW, ...opts });
    if (draw) doc.text(str, M, y, { width: IW, ...opts });
    y += h;
  };
  const c = r.company;
  para(c.name || '', 'B', 13, { align: 'center' });
  if (c.branch) para(c.branch, 'B', 9, { align: 'center' });
  if (c.phone) para(`TEL : ${c.phone}`, 'B', 7, { align: 'center' });
  y += 4; line(y); y += 6;
  para(r.title, 'B', 10, { align: 'center' });
  y += 4;
  para(r.customer.name || '', 'B', 11);
  y += 2;
  para(`Tarih: ${r.from === r.to ? dmy(r.from) : `${dmy(r.from)} - ${dmy(r.to)}`}   ·   ${r.sales.length} fiş`, 'R', 8);
  y += 6; line(y, true); y += 4;

  const fs = 7.2;
  const rowH = fs + 3.2;
  const units = ['KG', 'KASA', 'ADET'];
  const cell = (v) => (v ? fmtQty(v) : '');
  if (narrow) {
    for (const p of r.products) {
      doc.font('R').fontSize(fs);
      text(fit(doc, p.name, IW * 0.62), M, y);
      text(fmtMoney(p.total), M, y, { width: IW, align: 'right' });
      y += rowH;
      const q = units.filter((u) => p[u]).map((u) => `${fmtQty(p[u])} ${u}`).join('  ');
      text(`  ${q}`, M, y);
      y += rowH + 1;
    }
  } else {
    const cols = { name: 0.38, KG: 0.15, KASA: 0.12, ADET: 0.12, total: 0.23 };
    const xs = {};
    let x = M;
    for (const [k, f] of Object.entries(cols)) { xs[k] = { x, w: IW * f }; x += IW * f; }
    doc.font('B').fontSize(6.8);
    text('Ürün', xs.name.x, y);
    for (const u of units) text(u, xs[u].x, y, { width: xs[u].w - 2, align: 'right' });
    text('Tutar', xs.total.x, y, { width: xs.total.w, align: 'right' });
    y += rowH;
    for (const p of r.products) {
      doc.font('R').fontSize(fs);
      text(fit(doc, p.name, xs.name.w - 2), xs.name.x, y);
      for (const u of units) text(cell(p[u]), xs[u].x, y, { width: xs[u].w - 2, align: 'right' });
      text(fmtMoney(p.total), xs.total.x, y, { width: xs.total.w, align: 'right' });
      y += rowH;
    }
    y += 2; line(y, true); y += 4;
    doc.font('B').fontSize(fs);
    text('Toplam', xs.name.x, y);
    for (const u of units) text(cell(r.totals[u]), xs[u].x, y, { width: xs[u].w - 2, align: 'right' });
    text(fmtMoney(r.totals.total), xs.total.x, y, { width: xs.total.w, align: 'right' });
    y += rowH;
  }
  if (!r.products.length) para('Bu tarih aralığında satış yok.', 'R', 8, { align: 'center' });
  y += 2; line(y, true); y += 8;

  const totRow = (label, val, bold) => {
    doc.font(bold ? 'B' : 'R').fontSize(9);
    const lx = narrow ? M : M + IW * 0.3;
    const vx = narrow ? M + IW * 0.45 : M + IW * 0.68;
    text(`${label} :`, lx, y, { width: vx - lx });
    doc.font('B').fontSize(9);
    text(fmtMoney(val), vx, y, { width: W - M - vx, align: 'right' });
    y += 15;
  };
  if (narrow) {
    const q = units.filter((u) => r.totals[u]).map((u) => `${fmtQty(r.totals[u])} ${u}`).join('  ');
    if (q) para(`Toplam: ${q}`, 'B', 8);
    y += 4;
  }
  totRow('Tutar', r.totals.total);
  if (r.discount) totRow('İskonto', r.discount);
  totRow('Net Satış', r.net, true);

  if (r.sales.length) {
    y += 2; line(y, true); y += 5;
    para('Fişler', 'B', 8);
    y += 2;
    for (const s of r.sales) {
      doc.font('R').fontSize(7);
      text(`${s.doc_no}  ${dmy(s.date)}`, M, y);
      text(fmtMoney(s.total), M, y, { width: IW, align: 'right' });
      y += 9.5;
    }
  }
  y += 6; line(y); y += 6;
  if (r.printedAt) para(`Yazdırma: ${dmy(r.printedAt)} ${String(r.printedAt).slice(11, 16)}`, 'R', 7, { align: 'center' });
  if (r.options.footer) para(r.options.footer, 'R', 9, { align: 'center' });
  y += M + 6;
  return y;
}

const SALE_TYPE = { veresiye: 'Veresiye', nakit: 'Peşin (nakit)', havale: 'Havale/EFT', pos: 'Kredi kartı' };
const PAY_TYPE = { nakit: 'Nakit', havale: 'Havale/EFT', pos: 'Kredi kartı', cek: 'Çek' };

/** Genel satış raporu (Raporlar sayfası), termal fiş görünümünde */
function layoutSummary(doc, r, draw) {
  const W = doc.page.width;
  const M = 8;
  const IW = W - M * 2;
  const narrow = r.options.paperWidth === 58;
  let y = M + 2;
  const text = (str, x, yy, opts = {}) => { if (draw) doc.text(str, x, yy, { lineBreak: false, ...opts }); };
  const line = (yy, dash = false) => {
    if (!draw) return;
    doc.save().lineWidth(0.5);
    if (dash) doc.dash(2, { space: 2 });
    doc.moveTo(M, yy).lineTo(W - M, yy).stroke();
    doc.restore();
  };
  const para = (str, font, size, opts = {}) => {
    doc.font(font).fontSize(size);
    const h = doc.heightOfString(str, { width: IW, ...opts });
    if (draw) doc.text(str, M, y, { width: IW, ...opts });
    y += h;
  };
  const kv = (k, v, bold) => {
    doc.font(bold ? 'B' : 'R').fontSize(8.5);
    text(k, M, y, { width: IW * 0.6 });
    doc.font('B').fontSize(8.5);
    text(v, M + IW * 0.4, y, { width: IW * 0.6, align: 'right' });
    y += 12.5;
  };
  const section = (t) => { y += 4; line(y, true); y += 5; para(t, 'B', 9); y += 3; };
  const c = r.company;
  para(c.name || '', 'B', 13, { align: 'center' });
  if (c.branch) para(c.branch, 'B', 9, { align: 'center' });
  if (c.phone) para(`TEL : ${c.phone}`, 'B', 7, { align: 'center' });
  y += 4; line(y); y += 6;
  para(r.title, 'B', 10, { align: 'center' });
  y += 3;
  para(`Tarih: ${r.from === r.to ? dmy(r.from) : `${dmy(r.from)} - ${dmy(r.to)}`}`, 'R', 8.5, { align: 'center' });

  section('SATIŞ');
  kv('Fiş sayısı', String(r.sales.count));
  for (const t of ['veresiye', 'nakit', 'havale', 'pos']) {
    const x = r.byType.find((b) => b.payment_type === t);
    if (x) kv(SALE_TYPE[t], fmtMoney(x.total));
  }
  if (r.sales.discount) kv('İskonto', fmtMoney(r.sales.discount));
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

  const fs = 7.2;
  const rowH = fs + 3.2;
  if (r.products.length) {
    section('ÜRÜN BAZINDA');
    for (const p of r.products) {
      doc.font('R').fontSize(fs);
      const q = `${fmtQty(p.qty)} ${p.unit}`;
      if (narrow) {
        text(fit(doc, p.name, IW * 0.62), M, y);
        text(fmtMoney(p.total), M, y, { width: IW, align: 'right' });
        y += rowH;
        text(`  ${q}`, M, y);
        y += rowH;
      } else {
        text(fit(doc, p.name, IW * 0.5), M, y);
        text(q, M + IW * 0.5, y, { width: IW * 0.22, align: 'right' });
        text(fmtMoney(p.total), M + IW * 0.72, y, { width: IW * 0.28, align: 'right' });
        y += rowH;
      }
    }
  }
  if (r.customers.length) {
    section('MÜŞTERİ BAZINDA');
    for (const x of r.customers) {
      doc.font('R').fontSize(fs);
      text(fit(doc, x.name, IW * (narrow ? 0.55 : 0.6)), M, y);
      text(`${x.count} fiş`, M + IW * (narrow ? 0.5 : 0.6), y, { width: IW * 0.15, align: 'right' });
      text(fmtMoney(x.total), M + IW * 0.7, y, { width: IW * 0.3, align: 'right' });
      y += rowH;
    }
  }
  y += 6; line(y); y += 6;
  if (r.printedAt) para(`Yazdırma: ${dmy(r.printedAt)} ${String(r.printedAt).slice(11, 16)}`, 'R', 7, { align: 'center' });
  if (r.options.footer) para(r.options.footer, 'R', 9, { align: 'center' });
  y += M + 6;
  return y;
}

/** Müşteri bakiye listesi, termal fiş görünümünde */
function layoutList(doc, r, draw) {
  const W = doc.page.width;
  const M = 8;
  const IW = W - M * 2;
  const narrow = r.options.paperWidth === 58;
  let y = M + 2;
  const text = (str, x, yy, opts = {}) => { if (draw) doc.text(str, x, yy, { lineBreak: false, ...opts }); };
  const line = (yy, dash = false) => {
    if (!draw) return;
    doc.save().lineWidth(0.5);
    if (dash) doc.dash(2, { space: 2 });
    doc.moveTo(M, yy).lineTo(W - M, yy).stroke();
    doc.restore();
  };
  const para = (str, font, size, opts = {}) => {
    doc.font(font).fontSize(size);
    const h = doc.heightOfString(str, { width: IW, ...opts });
    if (draw) doc.text(str, M, y, { width: IW, ...opts });
    y += h;
  };
  const c = r.company;
  para(c.name || '', 'B', 13, { align: 'center' });
  if (c.branch) para(c.branch, 'B', 9, { align: 'center' });
  if (c.phone) para(`TEL : ${c.phone}`, 'B', 7, { align: 'center' });
  y += 4; line(y); y += 6;
  para(r.title, 'B', 10, { align: 'center' });
  y += 2;
  para(`Tarih: ${dmy(r.date)}${r.only === 'debt' ? '  ·  Sadece borcu olanlar' : ''}`, 'R', 8, { align: 'center' });
  y += 5; line(y, true); y += 4;
  const fs = 7.6;
  const rowH = fs + 3.6;
  doc.font('B').fontSize(7);
  text('Müşteri', M, y);
  text('Bakiye', M, y, { width: IW, align: 'right' });
  y += rowH;
  for (const x of r.rows) {
    doc.font('R').fontSize(fs);
    text(fit(doc, x.name, IW * (narrow ? 0.6 : 0.68)), M, y);
    doc.font(x.balance > 0 ? 'B' : 'R').fontSize(fs);
    text(fmtMoney(x.balance), M, y, { width: IW, align: 'right' });
    y += rowH;
  }
  if (!r.rows.length) para('Listede müşteri yok.', 'R', 8, { align: 'center' });
  y += 2; line(y, true); y += 8;
  const tot = (label, val, bold) => {
    doc.font(bold ? 'B' : 'R').fontSize(9);
    text(`${label} :`, M, y, { width: IW * 0.6 });
    doc.font('B').fontSize(9);
    text(typeof val === 'string' ? val : fmtMoney(val), M + IW * 0.4, y, { width: IW * 0.6, align: 'right' });
    y += 14;
  };
  tot('Müşteri sayısı', String(r.count));
  tot('Toplam alacak', r.receivable, true);
  if (r.credit) tot('Fazla ödeme / avans', r.credit);
  y += 2; line(y); y += 6;
  if (r.printedAt) para(`Yazdırma: ${dmy(r.printedAt)} ${String(r.printedAt).slice(11, 16)}`, 'R', 7, { align: 'center' });
  if (r.options.footer) para(r.options.footer, 'R', 9, { align: 'center' });
  y += M + 6;
  return y;
}

/**
 * Fiş modelinden PDF üretir. Parçaları (Uint8Array) döndürür.
 * Sunucu ve tarayıcı (GitHub Pages demo) aynı kodu kullanır.
 */
function renderPdf(PDFDocument, fonts, r) {
  const width = (r.options.paperWidth === 58 ? 58 : 80) * MM;
  const measure = newDoc(PDFDocument, fonts, width, 2000);
  const draw = { creport: layoutReport, sreport: layoutSummary, clist: layoutList }[r.type] || layout;
  const height = Math.ceil(draw(measure, r, false));
  const doc = newDoc(PDFDocument, fonts, width, Math.max(height, 120));
  draw(doc, r, true);
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(chunks));
    doc.on('error', reject);
    doc.end();
  });
}

module.exports = { renderPdf };
