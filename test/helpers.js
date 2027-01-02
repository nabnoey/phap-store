// เปิดร้านทั้งร้านบนฐานข้อมูลในหน่วยความจำ แล้วคุยกันผ่าน HTTP จริง แต่ละไฟล์ทดสอบมีร้านของตัวเอง จึงรันพร้อมกันได้
import { moveOrder } from '../lib/store.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, before } from 'node:test';
import { openDb } from '../lib/db.js';
import { seed } from '../seed.js';
import { createApp } from '../server.js';

export const acc = JSON.parse(fs.readFileSync(new URL('../demo-accounts.json', import.meta.url)));
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
export const png = (name = 'x.png') => new File([PNG], name, { type: 'image/png' });
export const addr = { name: 'แขก ทดลอง', phone: '0812345678', line: '1 ถนนตัวอย่าง', district: 'เมืองน่าน', sub: 'ในเวียง', province: 'น่าน', postcode: '55000' };
const guest = { email: 'guest@example.com', ...addr, ship: 'standard' };

export function shop(opts) {
  const x = { db: null }; let srv, base;
  before(async () => { x.db = openDb(':memory:'); await seed(x.db); srv = createApp(x.db, opts); await new Promise((r) => srv.listen(0, '127.0.0.1', r)); base = x.base = `http://127.0.0.1:${srv.address().port}`; });
  after(() => { srv.closeAllConnections(); srv.close(); });
  // เบราว์เซอร์จำลองหนึ่งเครื่อง: จำคุกกี้และรหัส CSRF จากหน้าล่าสุด
  x.client = () => {
    let cookie = '', csrf = '';
    const go = async (path, opt = {}) => {
      const r = await fetch(base + path, { redirect: 'manual', ...opt, headers: { cookie, referer: base + path, ...opt.headers } });
      const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      const bytes = Buffer.from(await r.arrayBuffer()), type = r.headers.get('content-type') || '', text = type.startsWith('text/') ? bytes.toString('utf8') : '';
      csrf = /name="_csrf" value="([^"]+)"/.exec(text)?.[1] || csrf;
      return { status: r.status, to: r.headers.get('location'), text, type, bytes, headers: r.headers };
    };
    const post = (path, data = {}, o = {}) => {
      const files = Object.values(data).flat().some((v) => v instanceof File), body = files ? new FormData() : new URLSearchParams(); body.set('_csrf', o.csrf ?? csrf);
      for (const [k, v] of Object.entries(data)) for (const one of [v].flat()) body.append(k, one);
      return go(path, { method: 'POST', body, headers: o.json ? { accept: 'application/json' } : {} });
    };
    // ทำสำเร็จต้องพาไปหน้าอื่น แล้วคืนหน้าที่ไปถึงให้ดูข้อความ
    const done = async (path, data) => { const r = await post(path, data); assert.equal(r.status, 303, `${path} ${r.status} ${/role="alert">([^<]+)/.exec(r.text)?.[1] || r.text.slice(0, 200)}`); return { ...(await go(r.to)), at: r.to }; };
    return { get: go, post, done, member: false };
  };
  // สมัครสมาชิกใหม่ให้เครื่องที่ยังไม่ได้เข้าสู่ระบบ
  let nth = 0; x.join = async (c) => { if (c.member) return c; if ((await c.get('/register')).status === 303) { c.member = true; return c; } const email = `member${nth += 1}@example.com`; assert.equal((await c.post('/register', { name: `สมาชิก ${nth}`, email, password: 'Long-enough-pass1', confirm: 'Long-enough-pass1' })).status, 303); c.member = email; return c; };
  x.as = async (who) => { const c = x.client(); await c.get('/login'); assert.equal((await c.post('/login', acc[who])).status, 303, `เข้าสู่ระบบ ${who}`); c.member = acc[who].email; return c; };
  x.pick = (slug = 'jogger-cargo') => x.db.get('SELECT v.*, p.slug, p.price FROM variants v JOIN products p ON p.id = v.product_id WHERE v.stock > 5 AND p.slug = ? ORDER BY v.id LIMIT 1', slug);
  x.put = async (c, v = x.pick(), qty = 1) => { await x.join(c); await c.get(`/p/${v.slug}`); assert.equal((await c.post('/cart/add', { product: v.product_id, size: v.size, color: v.color, qty })).to, '/cart'); };
  x.keep = async (c, code) => { await x.join(c); await c.get('/coupons'); return c.post('/coupons/keep', { code }); };
  x.buy = async (c, method = 'cod', { v = x.pick(), qty = 1, ...extra } = {}) => { await x.put(c, v, qty); await c.get('/checkout'); const r = await c.post('/checkout', { ...guest, method, ...extra }); assert.equal(r.status, 303, r.text.slice(0, 300)); await c.get(r.to); return r.to.split('/')[2]; };
  x.order = (n) => x.db.get('SELECT * FROM orders WHERE number = ?', n);
  x.stock = (id) => x.db.get('SELECT stock FROM variants WHERE id = ?', id).stock;
  x.count = (sql, ...a) => x.db.get(`SELECT COUNT(*) n FROM ${sql}`, ...a).n;
  // พาออเดอร์เดินไปจนถึงมือลูกค้า
  x.deliver = async (a, n) => { await a.get(`/admin/orders/${n}`); await a.done(`/admin/orders/${n}/status`, { to: 'shipped', tracking: 'TH1234' }); moveOrder(x.db, x.order(n).id, 'delivered', { note: 'ลูกค้ายืนยันรับสินค้า' }); };
  return x;
}
// สต็อกต้องเท่ากับผลรวมของประวัติเสมอ ไม่ว่าจะผ่านอะไรมา
export function ledgerIsRight(db) {
  assert.equal(db.get('SELECT COUNT(*) n FROM variants v WHERE stock <> (SELECT COALESCE(SUM(delta), 0) FROM stock_moves WHERE variant_id = v.id)').n, 0);
  assert.equal(db.get('SELECT COUNT(*) n FROM variants v WHERE stock <> COALESCE((SELECT balance FROM stock_moves WHERE variant_id = v.id ORDER BY id DESC LIMIT 1), 0)').n, 0);
}
