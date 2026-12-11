// Fişin ekran/yazdırma (HTML) görünümü — örnek fiş tasarımına göre
import { esc, money, qty } from './core.js';

const dmy = (d) => String(d || '').slice(0, 10).split('-').reverse().join('.');

/** Müşteri satış raporu görünümü */
function reportHtml(rc) {
  const c = rc.company;
  const narrow = rc.options.paperWidth === 58;
  const units = ['KG', 'KASA', 'ADET'];
  const cell = (v) => (v ? qty(v) : '');
  const range = rc.from === rc.to ? dmy(rc.from) : `${dmy(rc.from)} - ${dmy(rc.to)}`;
  const rows = narrow
    ? `<div class="it2">${rc.products.map((p) => `
        <div class="l2" style="padding-left:0"><span class="l1">${esc(p.name)}</span><span>${money(p.total)}</span></div>
        <div class="l2"><span>${units.filter((u) => p[u]).map((u) => `${qty(p[u])} ${u}`).join('  ')}</span><span></span></div>`).join('')}</div>`
    : `<table class="it">
        <tr><td class="nm"><b>Ürün</b></td>${units.map((u) => `<td class="n"><b>${u}</b></td>`).join('')}<td class="n"><b>Tutar</b></td></tr>
        ${rc.products.map((p) => `<tr><td class="nm">${esc(p.name)}</td>${units.map((u) => `<td class="n">${cell(p[u])}</td>`).join('')}<td class="n">${money(p.total)}</td></tr>`).join('')}
        <tr><td colspan="5"><hr class="d"></td></tr>
        <tr><td class="nm"><b>Toplam</b></td>${units.map((u) => `<td class="n"><b>${cell(rc.totals[u])}</b></td>`).join('')}<td class="n"><b>${money(rc.totals.total)}</b></td></tr>
      </table>`;
  return `
    <div class="receipt ${narrow ? 'w58' : ''}">
      <div class="center">
        <div style="font-size:17px;font-weight:800">${esc(c.name)}</div>
        ${c.branch ? `<div style="font-weight:700">${esc(c.branch)}</div>` : ''}
        ${c.phone ? `<div class="small" style="font-weight:700">TEL : ${esc(c.phone)}</div>` : ''}
      </div>
      <hr>
      <div class="ttl">${esc(rc.title)}</div>
      <div class="cu"><b>${esc(rc.customer.name)}</b></div>
      <div>Tarih: ${range} · ${rc.sales.length} fiş</div>
      <hr class="d">
      ${rc.products.length ? rows : '<div class="center" style="padding:6px 0">Bu tarih aralığında satış yok</div>'}
      ${narrow && rc.products.length ? `<hr class="d"><div><b>Toplam: ${units.filter((u) => rc.totals[u]).map((u) => `${qty(rc.totals[u])} ${u}`).join('  ')}</b></div>` : ''}
      <hr class="d">
      <div class="tt">
        <div class="r"><span>Tutar :</span><b>${money(rc.totals.total)}</b></div>
        ${rc.discount ? `<div class="r"><span>İskonto :</span><b>${money(rc.discount)}</b></div>` : ''}
        <div class="r"><span><b>Net Satış :</b></span><b>${money(rc.net)}</b></div>
      </div>
      ${rc.sales.length ? `<hr class="d"><div><b>Fişler</b></div>${rc.sales.map((x) => `<div class="bl"><div class="r"><span>${esc(x.doc_no)}  ${dmy(x.date)}</span><span>${money(x.total)}</span></div></div>`).join('')}` : ''}
      <hr>
      ${rc.printedAt ? `<div class="center small">Yazdırma: ${dmy(rc.printedAt)} ${String(rc.printedAt).slice(11, 16)}</div>` : ''}
      ${rc.options.footer ? `<div class="ft">${esc(rc.options.footer)}</div>` : ''}
    </div>`;
}

const SALE_TYPE = { veresiye: 'Veresiye', nakit: 'Peşin (nakit)', havale: 'Havale/EFT', pos: 'Kredi kartı' };
const PAY_TYPE = { nakit: 'Nakit', havale: 'Havale/EFT', pos: 'Kredi kartı', cek: 'Çek' };

/** Genel satış raporu görünümü (Raporlar sayfası) */
function summaryHtml(rc) {
  const c = rc.company;
  const narrow = rc.options.paperWidth === 58;
  const range = rc.from === rc.to ? dmy(rc.from) : `${dmy(rc.from)} - ${dmy(rc.to)}`;
  const kv = (k, v, b) => `<div class="r"><span>${b ? `<b>${k}</b>` : k}</span><b>${v}</b></div>`;
  const sales = ['veresiye', 'nakit', 'havale', 'pos'].map((t) => rc.byType.find((x) => x.payment_type === t) && kv(SALE_TYPE[t], money(rc.byType.find((x) => x.payment_type === t).total))).filter(Boolean).join('');
  let payTotal = 0;
  const pays = ['nakit', 'havale', 'pos', 'cek'].map((m) => {
    const x = rc.payments.find((p) => p.method === m);
    if (!x) return '';
    payTotal += x.total;
    return kv(PAY_TYPE[m], money(x.total));
  }).join('');
  return `
    <div class="receipt ${narrow ? 'w58' : ''}">
      <div class="center">
        <div style="font-size:17px;font-weight:800">${esc(c.name)}</div>
        ${c.branch ? `<div style="font-weight:700">${esc(c.branch)}</div>` : ''}
        ${c.phone ? `<div class="small" style="font-weight:700">TEL : ${esc(c.phone)}</div>` : ''}
      </div>
      <hr>
      <div class="ttl">${esc(rc.title)}</div>
      <div class="center">Tarih: ${range}</div>
      <hr class="d"><div><b>SATIŞ</b></div>
      <div class="bl">${kv('Fiş sayısı', rc.sales.count)}${sales}${rc.sales.discount ? kv('İskonto', money(rc.sales.discount)) : ''}${kv('Toplam Satış', money(rc.sales.total), true)}</div>
      <hr class="d"><div><b>TAHSİLAT</b></div>
      <div class="bl">${pays}${kv('Toplam Tahsilat', money(payTotal), true)}</div>
      <hr class="d"><div><b>GÜNCEL DURUM</b></div>
      <div class="bl">${kv('Toplam alacak', money(rc.receivable))}${rc.cheques && rc.cheques.portfoy.count ? kv(`Portföydeki çek (${rc.cheques.portfoy.count})`, money(rc.cheques.portfoy.total)) : ''}</div>
      ${rc.products.length ? `<hr class="d"><div><b>ÜRÜN BAZINDA</b></div>
        <table class="it">${rc.products.map((p) => `<tr><td class="nm">${esc(p.name)}</td><td class="n">${qty(p.qty)} ${esc(p.unit)}</td><td class="n">${money(p.total)}</td></tr>`).join('')}</table>` : ''}
      ${rc.customers.length ? `<hr class="d"><div><b>MÜŞTERİ BAZINDA</b></div>
        <table class="it">${rc.customers.map((x) => `<tr><td class="nm">${esc(x.name)}</td><td class="n">${x.count} fiş</td><td class="n">${money(x.total)}</td></tr>`).join('')}</table>` : ''}
      <hr>
      ${rc.printedAt ? `<div class="center small">Yazdırma: ${dmy(rc.printedAt)} ${String(rc.printedAt).slice(11, 16)}</div>` : ''}
      ${rc.options.footer ? `<div class="ft">${esc(rc.options.footer)}</div>` : ''}
    </div>`;
}

/** Müşteri bakiye listesi görünümü */
function listHtml(rc) {
  const c = rc.company;
  const narrow = rc.options.paperWidth === 58;
  return `
    <div class="receipt ${narrow ? 'w58' : ''}">
      <div class="center">
        <div style="font-size:17px;font-weight:800">${esc(c.name)}</div>
        ${c.branch ? `<div style="font-weight:700">${esc(c.branch)}</div>` : ''}
        ${c.phone ? `<div class="small" style="font-weight:700">TEL : ${esc(c.phone)}</div>` : ''}
      </div>
      <hr>
      <div class="ttl">${esc(rc.title)}</div>
      <div class="center">Tarih: ${dmy(rc.date)}${rc.only === 'debt' ? ' · Sadece borcu olanlar' : ''}</div>
      <hr class="d">
      <table class="it">
        <tr><td class="nm"><b>Müşteri</b></td><td class="n"><b>Bakiye</b></td></tr>
        ${rc.rows.map((x) => `<tr><td class="nm">${esc(x.name)}</td><td class="n">${x.balance > 0 ? `<b>${money(x.balance)}</b>` : money(x.balance)}</td></tr>`).join('')}
      </table>
      ${rc.rows.length ? '' : '<div class="center" style="padding:6px 0">Listede müşteri yok</div>'}
      <hr class="d">
      <div class="tt" style="margin-left:0">
        <div class="r"><span>Müşteri sayısı :</span><b>${rc.count}</b></div>
        <div class="r"><span><b>Toplam alacak :</b></span><b>${money(rc.receivable)}</b></div>
        ${rc.credit ? `<div class="r"><span>Fazla ödeme / avans :</span><b>${money(rc.credit)}</b></div>` : ''}
      </div>
      <hr>
      ${rc.printedAt ? `<div class="center small">Yazdırma: ${dmy(rc.printedAt)} ${String(rc.printedAt).slice(11, 16)}</div>` : ''}
      ${rc.options.footer ? `<div class="ft">${esc(rc.options.footer)}</div>` : ''}
    </div>`;
}

export function receiptHtml(rc) {
  if (rc.type === 'clist') return listHtml(rc);
  if (rc.type === 'sreport') return summaryHtml(rc);
  if (rc.type === 'creport') return reportHtml(rc);
  const c = rc.company;
  const narrow = rc.options.paperWidth === 58;
  const showKdv = rc.options.showKdv;

  const header = `
    <div class="hd">
      <div class="co">
        <div class="n">${esc(c.name)}</div>
        ${c.branch ? `<div class="b">${esc(c.branch)}</div>` : ''}
        ${c.phone ? `<div class="p">TEL : ${esc(c.phone)}</div>` : ''}
        ${c.address ? `<div class="small">${esc(c.address)}</div>` : ''}
      </div>
      <table class="box">
        <tr><td>BelgeNo</td><td>${esc(rc.docNo)}</td></tr>
        <tr><td>Tarih</td><td>${esc(rc.date)}</td></tr>
        <tr><td>Saat</td><td>${esc(rc.time)}</td></tr>
      </table>
    </div>
    <hr>`;

  const who = `
    ${rc.title ? `<div class="ttl">${esc(rc.title)}</div>` : ''}
    <div class="cu">${esc(rc.customer.name)}</div>
    <div class="cu" style="margin-top:2px">${esc(rc.type === 'sale' ? rc.paymentLabel : rc.methodLabel)}</div>
    ${rc.cancelled ? '<div class="cx">*** İPTAL EDİLDİ ***</div>' : ''}`;

  let body = '';
  if (rc.type === 'sale') {
    const items = narrow
      ? `<div class="it2">${rc.items.map((i) => `
          <div class="l1">${esc(i.name)}</div>
          <div class="l2"><span>${qty(i.qty)} ${esc(i.unit)} x ${money(i.price)}${showKdv ? ` %${i.kdv}` : ''}</span><span>${money(i.total)}</span></div>`).join('')}
        </div>`
      : `<table class="it">${rc.items.map((i) => `
          <tr>
            <td class="nm">${esc(i.name)}</td>
            <td class="n">${qty(i.qty)}</td>
            <td class="u">${esc(i.unit)}</td>
            ${showKdv ? `<td class="k">${i.kdv}</td>` : ''}
            <td class="n">${money(i.price)}</td>
            <td class="n">${money(i.total)}</td>
          </tr>`).join('')}
        </table>`;
    body = `
      <div class="ac">Açıklama</div>
      <hr class="d">
      ${items}
      <hr class="d">
      <div class="tt">
        <div class="r"><span>Tutar :</span><b>${money(rc.subtotal)}</b></div>
        <div class="r"><span>Iskonto :</span><b>${money(rc.discount)}</b></div>
        <div class="r"><span><b>Gen. Toplam :</b></span><b>${money(rc.total)}</b></div>
        ${rc.paid > 0 && rc.paymentType !== 'veresiye' ? `<div class="r"><span>Ödenen :</span><b>${money(rc.paid)}</b></div>` : ''}
      </div>`;
  } else {
    body = `
      <hr class="d">
      <div class="tt" style="margin-left:0">
        <div class="r" style="font-size:14px"><span>Tahsil Edilen :</span><b>${money(rc.amount)}</b></div>
      </div>
      ${rc.cheque ? `<div class="bl small">
        ${rc.cheque.no ? `<div class="r"><span>Çek No</span><span>${esc(rc.cheque.no)}</span></div>` : ''}
        ${rc.cheque.bank || rc.cheque.branch ? `<div class="r"><span>Banka</span><span>${esc([rc.cheque.bank, rc.cheque.branch].filter(Boolean).join(' / '))}</span></div>` : ''}
        ${rc.cheque.drawer ? `<div class="r"><span>Keşideci</span><span>${esc(rc.cheque.drawer)}</span></div>` : ''}
        <div class="r"><span>Vade</span><b>${esc(rc.cheque.due)}</b></div>
      </div>` : ''}`;
  }

  const balance = rc.options.showBalance
    ? `<hr class="d"><div class="bl">
        <div class="r"><span>Önceki Bakiye</span><b>${money(rc.balanceBefore)}</b></div>
        <div class="r"><span>Yeni Bakiye</span><b>${money(rc.balanceAfter)}</b></div>
      </div>`
    : '';

  return `
    <div class="receipt ${narrow ? 'w58' : ''}">
      ${header}
      ${who}
      ${body}
      ${balance}
      <div class="wd">${esc(rc.totalWords)}</div>
      ${rc.note ? `<div class="small" style="margin-top:4px">Not: ${esc(rc.note)}</div>` : ''}
      ${rc.options.note ? `<div class="center small" style="margin-top:4px">${esc(rc.options.note)}</div>` : ''}
      <hr>
      ${rc.options.footer ? `<div class="ft">${esc(rc.options.footer)}</div>` : ''}
    </div>`;
}
