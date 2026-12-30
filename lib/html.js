// เทมเพลต HTML ที่ escape ค่าทุกตัวให้อัตโนมัติ เว้นแต่ค่าที่ห่อด้วย raw() หรือมาจาก html`` เอง
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => MAP[c]);
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s));
const out = (v) => (v == null || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(out).join('') : esc(v));
export const html = (strings, ...values) => new Raw(strings.reduce((a, s, i) => a + s + (i < values.length ? out(values[i]) : ''), ''));

const nf = new Intl.NumberFormat('th-TH');
export const num = (n) => nf.format(n);
export const signed = (n) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '0');
export const baht = (n) => `฿${nf.format(n)}`;
const df = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' });
const dtf = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
export const date = (ms) => df.format(new Date(ms));
export const datetime = (ms) => dtf.format(new Date(ms));
