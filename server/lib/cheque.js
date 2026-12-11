'use strict';
/** Çek takibi: durumlar ve alan doğrulama (sunucu ve Pages demosu ortak) */
const { HttpError } = require('./util');

const CHEQUE_STATUS = {
  portfoy: 'Portföyde',
  tahsil: 'Tahsil edildi',
  ciro: 'Ciro edildi',
  karsiliksiz: 'Karşılıksız',
  iptal: 'İptal',
};
// Kullanıcının elle seçebileceği durumlar (iptal sadece tahsilat iptal edilince olur)
const SETTABLE = ['portfoy', 'tahsil', 'ciro', 'karsiliksiz'];

const s = (v, max) => (v == null ? '' : String(v).trim().slice(0, max));
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(new Date(`${v}T00:00:00`).getTime());

/** Çek bilgilerini doğrular. Vade tarihi zorunludur. */
function chequeFields(b = {}) {
  const f = {
    cheque_no: s(b.cheque_no, 50),
    bank: s(b.bank, 100),
    branch: s(b.branch, 100),
    drawer: s(b.drawer, 200),
    due_date: s(b.due_date, 10),
    note: s(b.note, 500),
  };
  if (!isDate(f.due_date)) throw new HttpError(400, 'Çek için vade tarihi girin');
  return f;
}

/** Durum değişikliğini doğrular */
function statusChange(b = {}, today) {
  const status = String(b.status || '');
  if (!SETTABLE.includes(status)) throw new HttpError(400, 'Geçersiz çek durumu');
  const date = isDate(b.date) ? b.date : today;
  const endorsedTo = s(b.endorsed_to, 200);
  if (status === 'ciro' && !endorsedTo) throw new HttpError(400, 'Çekin kime ciro edildiğini yazın');
  return { status, date: status === 'portfoy' ? null : date, endorsed_to: status === 'ciro' ? endorsedTo : null };
}

module.exports = { CHEQUE_STATUS, SETTABLE, chequeFields, statusChange };
