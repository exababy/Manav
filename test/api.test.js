'use strict';
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yns-'));
process.env.DB_CLIENT = 'sqlite';
process.env.SQLITE_FILE = path.join(tmp, 'test.db');

const { createApp } = require('../server');
const { amountToWords } = require('../server/lib/words');
const { round2 } = require('../server/lib/util');

test('tutar yazıya çevrilir', () => {
  assert.strictEqual(amountToWords(93.55), 'Yalnız DOKSANÜÇ TL ELLİBEŞ Krş');
  assert.strictEqual(amountToWords(1000), 'Yalnız BİN TL');
  assert.strictEqual(amountToWords(1101.01), 'Yalnız BİNYÜZBİR TL BİR Krş');
  assert.strictEqual(amountToWords(2345678), 'Yalnız İKİMİLYONÜÇYÜZKIRKBEŞBİNALTIYÜZYETMİŞSEKİZ TL');
  assert.strictEqual(amountToWords(0), 'Yalnız SIFIR TL');
});

test('satış, tahsilat, bakiye ve fiş çıktıları', async () => {
  const { app, db } = await createApp();
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  let token;
  const call = async (method, url, body) => {
    const r = await fetch(base + url, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer());
    return { status: r.status, data };
  };
  try {
    assert.strictEqual((await call('POST', '/auth/login', { pin: '0000' })).status, 401);
    const login = await call('POST', '/auth/login', { pin: '1234' });
    assert.strictEqual(login.status, 200);
    token = login.data.token;
    assert.strictEqual((await call('GET', '/customers')).status, 200);

    const cust = await call('POST', '/customers', { name: 'Ceneviz Cuhallı Şube', opening_balance: 10 });
    const cid = cust.data.id;

    const cat = await call('GET', '/catalog');
    const pick = ['Mandalina İzmir', 'Muz Yerli', 'Kivi', 'Domates', 'Salatalık', 'Limon Adet', 'Göbek Marul', 'Havuç', 'Ispanak'];
    const bulk = await call('POST', '/products/bulk', { items: cat.data.filter((c) => pick.includes(c.name)).map((c) => ({ ...c, kdv: 8 })) });
    assert.strictEqual(bulk.data.added, pick.length);
    const again = await call('POST', '/products/bulk', { items: [{ name: 'domates' }] });
    assert.strictEqual(again.data.skipped, 1);

    const prods = (await call('GET', '/products')).data;
    const id = (n) => prods.find((p) => p.name === n).id;
    const items = [
      { product_id: id('Mandalina İzmir'), unit: 'KG', qty: 1.754, price: 9.99 },
      { product_id: id('Mandalina İzmir'), unit: 'KG', qty: 1.756, price: 9.99 },
      { product_id: id('Muz Yerli'), unit: 'KG', qty: 1.01, price: 8.99 },
      { product_id: id('Kivi'), unit: 'KG', qty: 0.642, price: 14.98 },
      { product_id: id('Domates'), unit: 'KG', qty: 1.552, price: 6.99 },
      { product_id: id('Salatalık'), unit: 'KG', qty: 1.238, price: 9.99 },
      { product_id: id('Limon Adet'), unit: 'ADET', qty: 2, price: 0.99 },
      { product_id: id('Göbek Marul'), unit: 'ADET', qty: 1, price: 5.99 },
      { product_id: id('Havuç'), unit: 'KG', qty: 0.826, price: 4 },
      { product_id: id('Ispanak'), unit: 'KG', qty: 1.062, price: 4.99 },
    ];
    const sale = await call('POST', '/sales', { customer_id: cid, items, payment_type: 'veresiye' });
    assert.strictEqual(sale.status, 200, JSON.stringify(sale.data));
    const rc = (await call('GET', `/receipts/sale/${sale.data.id}`)).data;
    assert.strictEqual(rc.total, 93.55);
    assert.strictEqual(rc.totalWords, 'Yalnız DOKSANÜÇ TL ELLİBEŞ Krş');
    assert.strictEqual(rc.balanceBefore, 10);
    assert.strictEqual(rc.balanceAfter, 103.55);

    // Son fiyat önerisi
    const prices = (await call('GET', `/prices?customer_id=${cid}`)).data;
    assert.deepStrictEqual(prices[id('Kivi')].KG.price, 14.98);
    assert.strictEqual(prices[id('Kivi')].KG.source, 'customer');

    // Tahsilat
    const pay = await call('POST', '/payments', { customer_id: cid, amount: 50, method: 'havale' });
    assert.strictEqual(pay.status, 200);
    let c = (await call('GET', `/customers/${cid}`)).data;
    assert.strictEqual(c.balance, 53.55);

    // Peşin satış bakiyeyi değiştirmez
    const s2 = await call('POST', '/sales', { customer_id: cid, items: items.slice(0, 2), payment_type: 'nakit' });
    c = (await call('GET', `/customers/${cid}`)).data;
    assert.strictEqual(c.balance, 53.55);

    // Fiş düzenleme: s2 (nakit, 35,06) -> 2 kg kivi x 15 + 3 adet marul x 6 = 48, iskonto 3 => 45, veresiye
    const before = (await call('GET', `/customers/${cid}`)).data.balance;
    const ed = await call('PUT', `/sales/${s2.data.id}`, {
      payment_type: 'veresiye', discount: 3, note: 'düzeltildi',
      items: [{ product_id: id('Kivi'), unit: 'KG', qty: 2, price: 15 }, { product_id: id('Göbek Marul'), unit: 'ADET', qty: 3, price: 6 }],
    });
    assert.strictEqual(ed.status, 200, JSON.stringify(ed.data));
    assert.strictEqual(ed.data.doc_no, s2.data.doc_no);
    const erc = (await call('GET', `/receipts/sale/${s2.data.id}`)).data;
    assert.deepStrictEqual([erc.subtotal, erc.discount, erc.total, erc.paid, erc.items.length, erc.note], [48, 3, 45, 0, 2, 'düzeltildi']);
    assert.strictEqual(erc.items[0].product_id, id('Kivi'));
    // nakit ödeme iptal oldu, fiş veresiye: bakiye 45 arttı
    assert.strictEqual((await call('GET', `/customers/${cid}`)).data.balance, round2(before + 45));
    // tekrar havale, 20 ödendi -> bakiye before + 25
    await call('PUT', `/sales/${s2.data.id}`, { payment_type: 'havale', paid: 20, items: [{ product_id: id('Kivi'), unit: 'KG', qty: 3, price: 15 }] });
    assert.strictEqual((await call('GET', `/customers/${cid}`)).data.balance, round2(before + 25));
    // geri al: ilk haline (nakit, tamamı ödendi)
    await call('PUT', `/sales/${s2.data.id}`, { payment_type: 'nakit', items: items.slice(0, 2) });
    assert.strictEqual((await call('GET', `/customers/${cid}`)).data.balance, before);

    // Tarih seçimi: geçmiş tarihli satış, düzenlemede tarih değişikliği
    const old = await call('POST', '/sales', { customer_id: cid, date: '2026-01-15', payment_type: 'nakit', items: items.slice(0, 1) });
    assert.strictEqual(old.status, 200, JSON.stringify(old.data));
    let orc = (await call('GET', `/receipts/sale/${old.data.id}`)).data;
    assert.strictEqual(orc.date, '15.01.2026');
    assert.strictEqual((await call('GET', '/sales?from=2026-01-15&to=2026-01-15')).data.length, 1);
    assert.strictEqual((await call('GET', '/payments?from=2026-01-15&to=2026-01-15')).data.length, 1);
    await call('PUT', `/sales/${old.data.id}`, { date: '2026-02-01', payment_type: 'nakit', items: items.slice(0, 1) });
    orc = (await call('GET', `/receipts/sale/${old.data.id}`)).data;
    assert.strictEqual(orc.date, '01.02.2026');
    assert.strictEqual(orc.time.length, 8);
    assert.strictEqual((await call('GET', '/payments?from=2026-02-01&to=2026-02-01')).data.length, 1);
    // tarih gönderilmezse eski tarih korunur
    await call('PUT', `/sales/${old.data.id}`, { payment_type: 'nakit', items: items.slice(0, 1) });
    assert.strictEqual((await call('GET', `/receipts/sale/${old.data.id}`)).data.date, '01.02.2026');
    assert.strictEqual((await call('POST', '/sales', { customer_id: cid, date: '2026-02-30', items: items.slice(0, 1) })).status, 400);
    await call('POST', `/sales/${old.data.id}/cancel`);

    // İptal
    await call('POST', `/sales/${sale.data.id}/cancel`);
    c = (await call('GET', `/customers/${cid}`)).data;
    assert.strictEqual(c.balance, -40);
    assert.strictEqual((await call('PUT', `/sales/${sale.data.id}`, { items: items.slice(0, 1) })).status, 400);

    const st = (await call('GET', `/customers/${cid}/statement`)).data;
    assert.strictEqual(st.closing, -40);
    assert.strictEqual(st.rows.filter((r) => !r.cancelled).length, 3); // tahsilat + satış + satış ödemesi

    // Fiş çıktıları
    for (const w of ['80', '58']) {
      const pdf = await call('GET', `/receipts/sale/${s2.data.id}.pdf?width=${w}`);
      assert.strictEqual(pdf.status, 200);
      assert.strictEqual(pdf.data.slice(0, 4).toString(), '%PDF');
      const esc = await call('GET', `/receipts/sale/${sale.data.id}/escpos?width=${w}`);
      assert.strictEqual(esc.data[0], 0x1b);
    }
    // Bluefy yazdırma bağlantısı: girişsiz, sadece o fiş
    const link = (await call('POST', `/receipts/sale/${s2.data.id}/print-link`)).data;
    const saved = token;
    token = null;
    const pr = await call('GET', `/print/${link.token}`);
    assert.strictEqual(pr.status, 200);
    assert.strictEqual(pr.data.receipt.docNo, s2.data.doc_no);
    assert.strictEqual(Buffer.from(pr.data.escpos, 'base64')[0], 0x1b);
    assert.strictEqual((await call('GET', `/print/${saved}`)).status, 401); // oturum jetonu yazdırma için geçmez
    assert.strictEqual((await call('GET', `/print/${link.token}x`)).status, 401);
    token = link.token;
    assert.strictEqual((await call('GET', '/customers')).status, 401); // yazdırma jetonu oturum açmaz
    token = saved;

    const ppdf = await call('GET', `/receipts/payment/${pay.data.id}.pdf`);
    assert.strictEqual(ppdf.status, 200);
    fs.writeFileSync(path.join(tmp, 'sale.pdf'), (await call('GET', `/receipts/sale/${sale.data.id}.pdf`)).data);

    const rep = (await call('GET', '/reports/summary')).data;
    assert.strictEqual(rep.sales.count, 1);
    // Raporlar sayfası yazdırma
    assert.strictEqual(rep.type, 'sreport');
    for (const w of ['80', '58']) {
      const sp = await call('GET', `/reports/summary.pdf?width=${w}`);
      assert.strictEqual(sp.data.slice(0, 4).toString(), '%PDF');
      assert.strictEqual((await call('GET', `/reports/summary/escpos?width=${w}`)).data[0], 0x1b);
    }
    fs.writeFileSync(path.join(tmp, 'summary.pdf'), (await call('GET', '/reports/summary.pdf')).data);
    const slink = (await call('POST', '/reports/summary/print-link')).data;
    const keep2 = token;
    token = null;
    const sprint = await call('GET', `/print/${slink.token}`);
    token = keep2;
    assert.strictEqual(sprint.data.receipt.type, 'sreport');
    const cr = (await call('GET', `/reports/customer?customer_id=${cid}`)).data;
    assert.strictEqual(cr.sales.length, 1);
    assert.strictEqual(cr.products.find((p) => p.name === 'Mandalina İzmir').KG, 3.51);
    assert.strictEqual(cr.totals.KG, 3.51);
    // Rapor yazdırma çıktıları
    assert.strictEqual(cr.type, 'creport');
    assert.strictEqual(cr.company.name, 'YNS TARIM');
    for (const w of ['80', '58']) {
      const rp = await call('GET', `/reports/customer.pdf?customer_id=${cid}&width=${w}`);
      assert.strictEqual(rp.status, 200);
      assert.strictEqual(rp.data.slice(0, 4).toString(), '%PDF');
      const re = await call('GET', `/reports/customer/escpos?customer_id=${cid}&width=${w}`);
      assert.strictEqual(re.data[0], 0x1b);
    }
    fs.writeFileSync(path.join(tmp, 'report.pdf'), (await call('GET', `/reports/customer.pdf?customer_id=${cid}`)).data);
    const rlink = (await call('POST', `/reports/customer/print-link?customer_id=${cid}`)).data;
    const keep = token;
    token = null;
    const rprint = await call('GET', `/print/${rlink.token}`);
    token = keep;
    assert.strictEqual(rprint.status, 200);
    assert.strictEqual(rprint.data.receipt.type, 'creport');
    assert.strictEqual(rprint.data.receipt.totals.KG, 3.51);
  } finally {
    server.close();
    await db.close();
  }
});

test('cari ürün raporu KG/KASA/ADET', () => {
  const { pivotByUnit } = require('../server/lib/report');
  const r = pivotByUnit([
    { name: 'Domates', unit: 'KG', qty: 1.5, total: 15 },
    { name: 'Domates', unit: 'KASA', qty: 2, total: 400 },
    { name: 'Domates', unit: 'KG', qty: 0.25, total: 2.5 },
    { name: 'Maydanoz', unit: 'ADET', qty: 3, total: 15 },
  ]);
  assert.deepStrictEqual(r.products[0], { name: 'Domates', KG: 1.75, KASA: 2, ADET: 0, total: 417.5 });
  assert.deepStrictEqual(r.totals, { KG: 1.75, KASA: 2, ADET: 3, total: 432.5 });
});

test('arayüz JS dosyaları sözdizimi hatasız', () => {
  const { execFileSync } = require('child_process');
  const dir = path.join(__dirname, '..', 'public', 'js');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    execFileSync(process.execPath, ['--input-type=module', '--check'], { input: fs.readFileSync(path.join(dir, f)) });
  }
});

test('son satılan ürün tarihi', async () => {
  const { app, db } = await createApp();
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (method, url, body, token) => {
    const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return r.json();
  };
  try {
    const t = (await call('POST', '/auth/login', { pin: '1234' })).token;
    const cid = (await call('POST', '/customers', { name: 'Sıralama Test' }, t)).id;
    await call('POST', '/products/bulk', { items: [{ name: 'Sıra A' }, { name: 'Sıra B' }, { name: 'Sıra C' }] }, t);
    const ps = await call('GET', '/products', undefined, t);
    const id = (n) => ps.find((p) => p.name === n).id;
    await call('POST', '/sales', { customer_id: cid, date: '2026-03-01', items: [{ product_id: id('Sıra A'), unit: 'KG', qty: 1, price: 1 }] }, t);
    await call('POST', '/sales', { customer_id: cid, date: '2026-03-05', items: [{ product_id: id('Sıra C'), unit: 'KG', qty: 1, price: 1 }] }, t);
    // geriye tarihli giriş, en son sıralamayı bozmamalı
    await call('POST', '/sales', { customer_id: cid, date: '2026-02-01', items: [{ product_id: id('Sıra C'), unit: 'ADET', qty: 1, price: 1 }] }, t);
    const pr = await call('GET', '/prices', undefined, t);
    assert.strictEqual(pr[id('Sıra A')].last_sold.slice(0, 10), '2026-03-01');
    assert.strictEqual(pr[id('Sıra C')].last_sold.slice(0, 10), '2026-03-05');
    assert.strictEqual(pr[id('Sıra B')].last_sold, undefined);
    // Önbellek: yeni satış ve iptal sonrası güncellenmeli
    const other = (await call('POST', '/customers', { name: 'Sıralama Test 2' }, t)).id;
    const sb = await call('POST', '/sales', { customer_id: cid, date: '2026-03-10', items: [{ product_id: id('Sıra B'), unit: 'KG', qty: 1, price: 7.5 }] }, t);
    let p2 = await call('GET', `/prices?customer_id=${other}`, undefined, t);
    assert.strictEqual(p2[id('Sıra B')].last_sold.slice(0, 10), '2026-03-10');
    assert.deepStrictEqual([p2[id('Sıra B')].KG.price, p2[id('Sıra B')].KG.source], [7.5, 'last']);
    await call('POST', `/sales/${sb.id}/cancel`, undefined, t);
    p2 = await call('GET', `/prices?customer_id=${other}`, undefined, t);
    assert.strictEqual(p2[id('Sıra B')].last_sold, undefined);
    assert.strictEqual(p2[id('Sıra B')].KG.source, 'default');
    // Ayarlar listesinde iç anahtar görünmez
    assert.strictEqual((await call('GET', '/settings', undefined, t)).data_version, undefined);
  } finally {
    server.close();
    await db.close();
  }
});

test('dosya sürümleme (?v=)', () => {
  const { versionHtml, versionJs, versionSw } = require('../server/lib/assets');
  assert.strictEqual(versionHtml('<script type="module" src="js/app.js"></script><link href="css/app.css">', 'abc'),
    '<script type="module" src="js/app.js?v=abc"></script><link href="css/app.css?v=abc">');
  assert.strictEqual(versionHtml('<script src="js/app.js?v=old"></script>', 'new'), '<script src="js/app.js?v=new"></script>');
  assert.strictEqual(versionHtml('<link rel="manifest" href="manifest.webmanifest">', 'x'), '<link rel="manifest" href="manifest.webmanifest">');
  assert.strictEqual(versionJs("import { a } from './core.js';\nimport('./x.js');", 'abc'), "import { a } from './core.js?v=abc';\nimport('./x.js?v=abc');");
  assert.strictEqual(versionSw("const CACHE = 'yns-dev';", 'abc'), "const CACHE = 'yns-abc';");
});


test('kredi kartı ve çek tahsilatı, çek takibi', async () => {
  const { app, db } = await createApp();
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  let token;
  const call = async (method, url, body) => {
    const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, data: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  };
  try {
    token = (await call('POST', '/auth/login', { pin: '1234' })).data.token;
    const cid = (await call('POST', '/customers', { name: 'Çek Test Lokantası', opening_balance: 1000 })).data.id;
    const bal = async () => (await call('GET', `/customers/${cid}`)).data.balance;

    // Kredi kartı
    const pos = await call('POST', '/payments', { customer_id: cid, amount: 100, method: 'pos' });
    assert.strictEqual(pos.status, 200);
    assert.strictEqual((await call('GET', `/receipts/payment/${pos.data.id}`)).data.methodLabel, 'KREDİ KARTI');
    assert.strictEqual(await bal(), 900);

    // Çek: vade zorunlu
    assert.strictEqual((await call('POST', '/payments', { customer_id: cid, amount: 300, method: 'cek', cheque: {} })).status, 400);
    const due = '2026-12-20';
    const ck = await call('POST', '/payments', { customer_id: cid, amount: 300, method: 'cek', cheque: { due_date: due, cheque_no: '123456', bank: 'Ziraat Bankası', branch: 'Antalya', drawer: 'Çek Test Ltd' } });
    assert.strictEqual(ck.status, 200, JSON.stringify(ck.data));
    assert.strictEqual(await bal(), 600);
    const rc = (await call('GET', `/receipts/payment/${ck.data.id}`)).data;
    assert.deepStrictEqual([rc.methodLabel, rc.cheque.no, rc.cheque.due, rc.cheque.status], ['ÇEK', '123456', '20.12.2026', 'portfoy']);
    for (const w of ['80', '58']) {
      assert.strictEqual((await call('GET', `/receipts/payment/${ck.data.id}.pdf?width=${w}`)).status, 200);
      assert.strictEqual((await call('GET', `/receipts/payment/${ck.data.id}/escpos?width=${w}`)).status, 200);
    }

    let list = (await call('GET', '/cheques')).data;
    const q = list.rows.find((x) => x.payment_id === ck.data.id);
    assert.deepStrictEqual([q.amount, q.status, q.customer_name, q.bank], [300, 'portfoy', 'Çek Test Lokantası', 'Ziraat Bankası']);
    assert.ok(list.summary.portfoy.total >= 300);
    const sum = (await call('GET', '/reports/summary')).data;
    assert.ok(sum.cheques.portfoy.count >= 1);

    // Ciro: kime zorunlu
    assert.strictEqual((await call('PUT', `/cheques/${q.id}/status`, { status: 'ciro' })).status, 400);
    assert.strictEqual((await call('PUT', `/cheques/${q.id}/status`, { status: 'ciro', endorsed_to: 'Hal Tedarikçisi', date: '2026-12-15' })).status, 200);
    let one = (await call('GET', `/cheques/${q.id}`)).data;
    assert.deepStrictEqual([one.status, one.endorsed_to, one.status_date], ['ciro', 'Hal Tedarikçisi', '2026-12-15']);
    assert.strictEqual(await bal(), 600);

    // Karşılıksız: tutar müşteri borcuna geri eklenir
    await call('PUT', `/cheques/${q.id}/status`, { status: 'karsiliksiz' });
    assert.strictEqual(await bal(), 900);
    // Geri al (portföye): tekrar düşülür
    await call('PUT', `/cheques/${q.id}/status`, { status: 'portfoy' });
    one = (await call('GET', `/cheques/${q.id}`)).data;
    assert.deepStrictEqual([one.status, one.status_date, one.endorsed_to], ['portfoy', null, null]);
    assert.strictEqual(await bal(), 600);
    await call('PUT', `/cheques/${q.id}/status`, { status: 'tahsil' });
    assert.strictEqual(await bal(), 600);

    // Bilgi düzeltme
    await call('PUT', `/cheques/${q.id}`, { due_date: '2026-12-25', cheque_no: '999', bank: 'Akbank' });
    one = (await call('GET', `/cheques/${q.id}`)).data;
    assert.deepStrictEqual([one.due_date, one.cheque_no, one.bank], ['2026-12-25', '999', 'Akbank']);

    // Tahsilat iptal -> çek iptal, değiştirilemez
    const ck2 = (await call('POST', '/payments', { customer_id: cid, amount: 50, method: 'cek', cheque: { due_date: due } })).data;
    await call('POST', `/payments/${ck2.id}/cancel`);
    list = (await call('GET', '/cheques')).data;
    const q2 = list.rows.find((x) => x.payment_id === ck2.id);
    assert.strictEqual(q2.status, 'iptal');
    assert.strictEqual((await call('PUT', `/cheques/${q2.id}/status`, { status: 'tahsil' })).status, 400);
    // Müşteri bakiye listesi (Müşteriler sayfası yazdırma)
    await call('POST', '/customers', { name: 'Avanslı Müşteri', opening_balance: -150 });
    const all = (await call('GET', '/reports/customers')).data;
    assert.strictEqual(all.type, 'clist');
    const me = all.rows.find((x) => x.id === cid);
    assert.strictEqual(me.balance, 600);
    assert.ok(all.credit >= 150);
    assert.strictEqual(all.receivable, Math.round(all.rows.filter((x) => x.balance > 0).reduce((t, x) => t + x.balance, 0) * 100) / 100);
    const debt = (await call('GET', '/reports/customers?only=debt')).data;
    assert.ok(debt.rows.every((x) => x.balance > 0));
    assert.ok(!debt.rows.some((x) => x.name === 'Avanslı Müşteri'));
    for (const w of ['80', '58']) {
      assert.strictEqual((await call('GET', `/reports/customers.pdf?only=debt&width=${w}`)).data.slice(0, 4).toString(), '%PDF');
      assert.strictEqual((await call('GET', `/reports/customers/escpos?width=${w}`)).data[0], 0x1b);
    }
    fs.writeFileSync(path.join(tmp, 'clist.pdf'), (await call('GET', '/reports/customers.pdf')).data);
    const clink = (await call('POST', '/reports/customers/print-link?only=debt')).data;
    const keepT = token;
    token = null;
    const cprint = await call('GET', `/print/${clink.token}`);
    token = keepT;
    assert.strictEqual(cprint.status, 200);
    assert.deepStrictEqual([cprint.data.receipt.type, cprint.data.receipt.only], ['clist', 'debt']);

    assert.strictEqual(await bal(), 600);
  } finally {
    server.close();
    await db.close();
  }
});
