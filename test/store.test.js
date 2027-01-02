// กติกาของร้าน ทดสอบตรงที่ฟังก์ชัน ไม่ผ่านหน้าเว็บ
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb, backfillMoves } from '../lib/db.js';
import * as S from '../lib/store.js';
import { cfg, saveSettings } from '../lib/settings.js';
import { tree } from '../lib/catalog.js';
import { looks } from '../lib/looks.js';
import { allowed, roleOf } from '../lib/staff.js';
import { toCsv } from '../lib/csv.js';
import { int } from '../lib/input.js';
import { createSession, login, hashPassword, verifyPassword, findSession } from '../lib/auth.js';

let db, s, v;
const addr = { name: 'ลูกค้า ตัวอย่าง', phone: '0800000000', line: '1 ถนนตัวอย่าง', district: 'เมือง', province: 'เชียงใหม่', postcode: '50000' };
const place = (o = {}) => S.placeOrder(db, { cartId: s.session.cart_id, sessionId: s.session.id, email: 'a@example.com', address: addr, shipMethod: 'standard', method: 'promptpay', ...o });
const stock = () => db.get('SELECT stock FROM variants WHERE id = ?', v).stock, order = (id) => db.get('SELECT * FROM orders WHERE id = ?', id);
const add = (n) => S.addToCart(db, s.session.cart_id, v, n), refuse = (fn, re) => assert.throws(fn, (e) => e instanceof S.ShopError && (!re || re.test(e.message)));

beforeEach(() => {
  db = openDb(':memory:');
  db.run("INSERT INTO categories (slug,name) VALUES ('c','c')");
  db.run("INSERT INTO products (slug,name,category_id,price,cost,created_at) VALUES ('p','เสื้อ',1,500,200,0)");
  v = Number(db.run("INSERT INTO variants (product_id,size,color,sku,stock) VALUES (1,'M','ขาว','SKU',5)").lastInsertRowid);
  db.run("INSERT INTO coupons (code,type,value,min_total,max_uses) VALUES ('TEN','percent',10,1000,1)");
  db.run("INSERT INTO coupons (code,type,value) VALUES ('SHIP','shipping',0)");
  db.run("INSERT INTO coupons (code,type,value) VALUES ('BIG','fixed',99999)");
  s = createSession(db);
});

test('ตะกร้า: บวกจำนวน จำกัดตามสต็อก และไม่รับจำนวนแปลก', () => {
  add(2); add(2); assert.equal(S.getCart(db, s.session.cart_id).count, 4);
  refuse(() => add(2)); for (const q of [0, -1, 1.5, NaN]) refuse(() => add(q));
  S.setQty(db, s.session.cart_id, v, 0); assert.equal(S.getCart(db, s.session.cart_id).total, 0);
});

test('ค่าส่งและคูปอง: ขั้นต่ำ ส่งฟรี เปอร์เซ็นต์ และส่วนลดไม่เกินยอด', () => {
  const id = s.session.cart_id, use = (c) => { S.dropCode(db, id, 'ship'); S.dropCode(db, id, 'discount'); if (c) S.useCode(db, id, c); }, sum = () => (({ discount, shipping, total }) => ({ discount, shipping, total }))(S.getCart(db, id));
  add(1); assert.equal(S.getCart(db, id).total, 545);
  use('TEN'); assert.match(S.getCart(db, id).couponError, /ซื้อครบ/);
  use('ship'); assert.equal(S.getCart(db, id).total, 500); assert.equal(S.getCart(db, id, 'express').shipping, 90);
  use('BIG'); assert.equal(S.getCart(db, id).total, 45);
  S.setQty(db, id, v, 3); use('TEN'); assert.deepEqual(sum(), { discount: 150, shipping: 0, total: 1350 });
  S.setQty(db, id, v, 2); assert.deepEqual(sum(), { discount: 100, shipping: 45, total: 945 }, 'หักส่วนลดแล้วไม่ถึงยอดส่งฟรี');
  use(null); assert.equal(sum().shipping, 0); saveSettings(db, { free_from: 0, standard_price: 60 }); assert.equal(sum().shipping, 60, 'เปลี่ยนค่าส่งและปิดส่งฟรีได้จากหน้าตั้งค่า');
});

test('คูปอง: ยังไม่ถึงวัน หมดอายุ และใช้ได้คนละครั้ง', () => {
  const now = Date.now(), put = (code, col, val) => { db.run("INSERT INTO coupons (code,type,value) VALUES (?,'fixed',10)", code); db.run(`UPDATE coupons SET ${col} = ? WHERE code = ?`, val, code); return db.get('SELECT * FROM coupons WHERE code = ?', code); };
  assert.match(S.couponProblem(put('SOON', 'starts_at', now + 1e6), 500), /ยังไม่ถึง/); assert.match(S.couponProblem(put('LATE', 'expires_at', now - 1), 500), /หมดอายุ/); assert.match(S.couponProblem(put('OFF', 'active', 0), 500), /ไม่พบ/);
  put('ONE', 'once', 1); const go = (email) => { add(1); db.run("UPDATE carts SET coupon = 'ONE'"); return place({ email }); }, o = go('a@example.com');
  refuse(() => go('A@Example.com'), /คนละครั้ง/); assert.equal(stock(), 4); db.run('DELETE FROM cart_items'); assert.equal(go('b@example.com').discount, 10);
  S.moveOrder(db, o.id, 'cancelled'); assert.equal(go('a@example.com').discount, 10, 'ยกเลิกแล้วต้องใช้โค้ดใหม่ได้');
});

test('สั่งซื้อ: ตัดสต็อก ใช้คูปอง เก็บต้นทุน ล้างตะกร้า และยกเลิกแล้วคืนทั้งหมด', () => {
  add(3); db.run("UPDATE carts SET coupon = 'TEN'"); const o = place();
  assert.equal(o.total, 1350); assert.equal(stock(), 2); assert.equal(S.cartCount(db, s.session.cart_id), 0); assert.equal(db.get('SELECT cost FROM order_items').cost, 200);
  assert.equal(db.get("SELECT used FROM coupons WHERE code='TEN'").used, 1);
  S.moveOrder(db, o.id, 'cancelled'); assert.equal(stock(), 5); assert.equal(db.get("SELECT used FROM coupons WHERE code='TEN'").used, 0);
  refuse(() => S.moveOrder(db, o.id, 'cancelled')); assert.equal(stock(), 5, 'ยกเลิกซ้ำต้องไม่คืนสต็อกอีกรอบ');
});

test('สั่งซื้อ: ของไม่พอแล้วต้องไม่มีอะไรเปลี่ยน', () => {
  add(3); db.run('UPDATE variants SET stock = 2'); refuse(() => place());
  assert.equal(stock(), 2); assert.equal(db.get('SELECT COUNT(*) n FROM orders').n, 0); assert.equal(S.getCart(db, s.session.cart_id).count, 3); assert.equal(S.cartCount(db, s.session.cart_id), 1, 'ไอคอนนับเป็นรายการ');
});

const log = () => db.all('SELECT reason, delta, balance FROM stock_moves WHERE variant_id = ? ORDER BY id', v).map((m) => [m.reason, m.delta, m.balance]);
test('สต็อก: ทุกการเปลี่ยนมีประวัติ และตัดเกินที่มีไม่ได้', () => {
  S.moveStock(db, v, 4, 'receive'); refuse(() => S.moveStock(db, v, -10, 'loss')); assert.equal(stock(), 9);
  add(2); const o = place(); S.moveOrder(db, o.id, 'cancelled'); S.moveStock(db, v, 0, 'count'); S.moveStock(db, v, 0, 'receive');
  assert.deepEqual(log(), [['receive', 4, 9], ['order', -2, 7], ['cancel', 2, 9], ['count', 0, 9]]);
  assert.deepEqual(db.all("SELECT order_id x FROM stock_moves WHERE reason IN ('order','cancel')").map((m) => m.x), [o.id, o.id]);
  assert.throws(() => S.moveStock(db, v, 1, 'constructor'), TypeError);
});

test('สต็อก: ฐานข้อมูลรุ่นก่อนได้ประวัติย้อนหลังที่ตรงยอด และเปิดซ้ำไม่สร้างซ้ำ', () => {
  add(2); place(); add(1); S.moveOrder(db, place().id, 'cancelled');
  db.run('DELETE FROM stock_moves'); backfillMoves(db); backfillMoves(db);
  assert.deepEqual(log(), [['open', 5, 5], ['order', -2, 3]]); assert.equal(stock(), 3);
});

test('สั่งซื้อ: ไม่รับวิธีที่ไม่มีจริงหรือที่ร้านปิดไว้ และปิดร้านแล้วมีแต่ทีมงานที่เปิดออเดอร์ได้', () => {
  add(1); for (const o of [{ method: 'constructor' }, { method: '' }, { shipMethod: 'constructor' }, { channel: 'toString' }]) refuse(() => place(o));
  saveSettings(db, { cod: false }); refuse(() => place({ method: 'cod' })); saveSettings(db, { open: false, closed_note: 'ปิดปีใหม่' }); refuse(() => place(), /ปิดปีใหม่/); assert.equal(stock(), 5);
  db.run("INSERT INTO users (email,name,pass,role,created_at) VALUES ('t@example.com','ทีม','x','admin',0)"); assert.equal(place({ method: 'cod', by: 1, channel: 'line' }).channel, 'line');
});

test('สถานะ: เดินตามลำดับ ต้องมีเลขพัสดุ และปลายทางถือว่าจ่ายเมื่อรับของ', () => {
  add(1); const o = place({ method: 'cod' }); assert.equal(o.status, 'processing'); assert.equal(o.payment, 'unpaid');
  refuse(() => S.moveOrder(db, o.id, 'delivered')); refuse(() => S.moveOrder(db, o.id, 'shipped'), /เลขพัสดุ/);
  S.moveOrder(db, o.id, 'shipped', { tracking: 'TH1', carrier: 'Flash Express' }); assert.equal(order(o.id).carrier, 'Flash Express');
  refuse(() => S.setAddress(db, o.id, addr), /ออกจากร้านแล้ว/); assert.equal(S.moveOrder(db, o.id, 'delivered').payment, 'paid');
});

test('ออเดอร์ที่ร้านเปิดเองใช้กติกาเดียวกับหน้าร้าน และไม่ทิ้งตะกร้าค้างไว้', () => {
  db.run("INSERT INTO users (email,name,pass,role,created_at) VALUES ('t@example.com','ทีม','x','admin',0)"); const carts = db.get('SELECT COUNT(*) n FROM carts').n, base = { by: 1, email: 'a@example.com', address: addr, shipMethod: 'standard', method: 'transfer', channel: 'line' };
  const o = S.placeManual(db, { ...base, lines: [{ variantId: v, qty: 2 }], coupon: 'TEN', paid: true }); assert.equal(o.status, 'processing'); assert.equal(o.payment, 'paid'); assert.equal(o.discount, 100); assert.equal(stock(), 3);
  refuse(() => S.placeManual(db, { ...base, lines: [{ variantId: v, qty: 4 }] })); assert.equal(stock(), 3); assert.equal(db.get('SELECT COUNT(*) n FROM carts').n, carts);
});

test('ออเดอร์ค้างชำระถูกยกเลิกตามเวลาที่ตั้งไว้ และคืนสต็อก', () => {
  add(1); place(); assert.equal(S.expirePending(db), 0); assert.equal(S.expirePending(db, Date.now() + 23 * 36e5), 0);
  saveSettings(db, { pay_hours: 2 }); assert.equal(S.expirePending(db, Date.now() + 3 * 36e5), 1); assert.equal(stock(), 5);
});

test('ลูกค้าไม่กดรับของ: ครบ 7 วันหลังจัดส่งระบบปิดให้ และไม่ยุ่งกับออเดอร์ที่ยังไม่ส่ง', () => {
  const H = 36e5, now = Date.now(); add(1); const o = place({ method: 'cod' }), row = () => order(o.id); if (row().status === 'pending') S.moveOrder(db, o.id, 'processing'); assert.equal(S.closeShipped(db, now + 90 * 24 * H), 0, 'ยังไม่ส่งไม่ปิด');
  S.moveOrder(db, o.id, 'shipped', { tracking: 'T' }); const left = stock(); assert.equal(S.closeShipped(db, now + 167 * H), 0, 'ยังไม่ครบ 7 วัน'); assert.equal(row().status, 'shipped'); assert.ok(Math.abs(S.closesAt(db, o.id) - now - 168 * H) < 6e4);
  assert.equal(S.closeShipped(db, now + 169 * H), 1); assert.deepEqual([row().status, row().payment, stock()], ['delivered', 'paid', left]); assert.match(db.get("SELECT note FROM order_events WHERE order_id = ? AND status = 'delivered'", o.id).note, /อัตโนมัติ/); assert.equal(S.closeShipped(db, now + 999 * H), 0, 'ไม่ปิดซ้ำ'); assert.ok(S.canAskReturn(db, row()), 'ปิดเองแล้วยังขอคืนได้');
});

// ออเดอร์ 4 ชิ้น ลดทั้งบิล 10% ลูกค้าได้รับของแล้ว
const bought = () => { db.run('UPDATE variants SET stock = 9'); add(4); db.run("UPDATE carts SET coupon = 'TEN'"); const o = place(); S.moveOrder(db, o.id, 'processing'); S.moveOrder(db, o.id, 'shipped', { tracking: 'T' }); S.moveOrder(db, o.id, 'delivered'); return [order(o.id), db.get('SELECT id FROM order_items WHERE order_id = ?', o.id).id]; };
test('คืนสินค้า: ขอ รับ ปิด คืนเงินตามสัดส่วนส่วนลด และคืนเข้าสต็อกเฉพาะที่สภาพดี', () => {
  const [o, i] = bought(), askFor = (qty, reason = 'size') => S.askReturn(db, o.id, { items: [{ id: i, qty }], reason }); assert.equal(o.total, 1800); assert.equal(stock(), 5);
  refuse(() => askFor(5), /มากกว่าที่ซื้อ/); refuse(() => askFor(0)); refuse(() => askFor(1, 'constructor')); refuse(() => S.askReturn(db, o.id, { items: [{ id: i + 9, qty: 1 }], reason: 'size' }));
  const r = askFor(1); refuse(() => askFor(1), /ขอคืนไม่ได้/); assert.equal(S.refundValue(o, 500), 450, 'จ่ายจริงชิ้นละ 450 ก็คืน 450');
  S.answerReturn(db, r, 'approved'); refuse(() => S.answerReturn(db, r, 'approved')); refuse(() => S.closeReturn(db, r, { amount: 1801 })); S.closeReturn(db, r, { amount: 450, restock: [i] });
  assert.equal(order(o.id).payment, 'partial'); assert.equal(order(o.id).refunded, 450); assert.equal(stock(), 6); refuse(() => S.closeReturn(db, r, { amount: 1 }), /ถูกจัดการไปแล้ว/);
  const r2 = askFor(3, 'damaged'); refuse(() => S.answerReturn(db, r2, 'rejected'), /เหตุผล/); S.closeReturn(db, r2, { amount: 1350 }); assert.equal(order(o.id).payment, 'refunded'); assert.equal(stock(), 6, 'ของเสียไม่กลับเข้าสต็อก'); refuse(() => askFor(1));
});
test('คืนสินค้า: ร้านไม่รับแล้วขอใหม่ได้ พ้นกำหนดหรือร้านไม่รับคืนแล้วขอไม่ได้', () => {
  const [o, i] = bought(), askFor = () => S.askReturn(db, o.id, { items: [{ id: i, qty: 4 }], reason: 'mind' }); S.answerReturn(db, askFor(), 'rejected', { reply: 'ใช้แล้ว' }); S.answerReturn(db, askFor(), 'rejected', { reply: 'ใช้แล้ว' });
  saveSettings(db, { return_days: 0 }); refuse(askFor); saveSettings(db, { return_days: 7 }); db.run("UPDATE order_events SET at = at - ? WHERE status = 'delivered'", 8 * 864e5); refuse(askFor);
});
test('คืนเงินโดยร้าน: ไม่เกินที่จ่าย ไม่คืนออเดอร์ที่ยังไม่ส่ง และคืนแล้วยกเลิกซ้ำไม่ได้', () => {
  add(1); const p = place(); refuse(() => S.refundOrder(db, p.id, { amount: 1, reason: 'other' })); S.moveOrder(db, p.id, 'processing'); refuse(() => S.refundOrder(db, p.id, { amount: 1, reason: 'other' }), /ชำระและส่งแล้ว/);
  S.moveOrder(db, p.id, 'shipped', { tracking: 'T' }); for (const amount of [-1, 546, 1.5, NaN]) refuse(() => S.refundOrder(db, p.id, { amount, reason: 'other' })); refuse(() => S.refundOrder(db, p.id, { amount: 0, reason: 'other' })); assert.equal(db.get('SELECT COUNT(*) n FROM returns').n, 0, 'ทำไม่สำเร็จต้องไม่ทิ้งรายการคืนไว้');
  S.refundOrder(db, p.id, { amount: 45, reason: 'other' }); assert.equal(order(p.id).payment, 'partial'); refuse(() => S.moveOrder(db, p.id, 'cancelled'), /รายการคืน/); S.refundOrder(db, p.id, { amount: 500, reason: 'other' }); assert.equal(order(p.id).payment, 'refunded');
});

test('บัตร: รับเฉพาะบัตรทดสอบ', () => {
  assert.equal(S.chargeTestCard({ number: '4242 4242 4242 4242', exp: '12/40', cvc: '123' }), '4242');
  assert.throws(() => S.chargeTestCard({ number: '4111111111111111', exp: '12/40', cvc: '123' }), /เดโม/);
  assert.throws(() => S.chargeTestCard({ number: '4000000000000002', exp: '12/40', cvc: '123' }), /ปฏิเสธ/);
  assert.throws(() => S.chargeTestCard({ number: '4242424242424242', exp: '01/20', cvc: '123' }), /หมดอายุ/);
});

test('เข้าสู่ระบบ: รหัสผ่านแฮช session เก่าใช้ไม่ได้ ตะกร้ารวมกัน', async () => {
  const pass = await hashPassword('test-only-pass');
  assert.ok(await verifyPassword('test-only-pass', pass)); assert.ok(!(await verifyPassword('x', pass))); assert.ok(!(await verifyPassword('x', undefined)));
  db.run("INSERT INTO users (email,name,pass,created_at) VALUES ('a@example.com','ก',?,0)", pass); add(2);
  const n = login(db, s.session, 1); assert.equal(findSession(db, s.token), undefined); assert.equal(S.getCart(db, n.session.cart_id).count, 2);
  assert.equal(S.getCart(db, login(db, createSession(db).session, 1).session.cart_id).count, 2);
});

test('ตั้งค่า: มีค่าเริ่มต้น บันทึกแล้วมีผลทันที และไม่รับค่าที่ไม่รู้จัก', () => {
  assert.equal(cfg(db).low_stock, 3); saveSettings(db, { low_stock: 8, cod: false, name: 'ก' }); assert.deepEqual([cfg(db).low_stock, cfg(db).cod, cfg(db).name], [8, false, 'ก']);
  for (const bad of [{ nope: 1 }, { constructor: 'x' }, { low_stock: '8' }, { cod: 1 }]) assert.throws(() => saveSettings(db, bad), TypeError); assert.equal(cfg(openDb(':memory:')).low_stock, 3, 'ร้านอื่นไม่ได้รับผล');
});
test('สิทธิ์: เจ้าของทำได้ทุกอย่าง ผู้จัดการแตะการตั้งค่าไม่ได้ คนแพ็กเห็นแค่ออเดอร์กับสต็อก', () => {
  const can = (role) => ['orders', 'money', 'stock', 'products', 'customers', 'marketing', 'reports', 'settings', 'team'].filter((x) => allowed(role, x)).length; assert.deepEqual(['owner', 'manager', 'packer', 'constructor', undefined, null].map(can), [9, 7, 2, 0, 0, 0]);
  assert.equal(roleOf(db, { id: 1, role: 'customer' }), null); assert.equal(roleOf(db, null), null); assert.equal(roleOf(db, { id: 1, role: 'admin' }), 'owner', 'ผู้ดูแลจากฐานข้อมูลรุ่นก่อนต้องไม่ถูกล็อกออกจากร้าน');
});
test('CSV: ภาษาไทยเปิดใน Excel ได้ เบอร์โทรไม่หายศูนย์ และข้อความไม่กลายเป็นสูตร', () => {
  const t = toCsv(['ก', 'ข'], [['=1+1', '0812345678'], ['a,"b"\nc', 5], [null, '-x'], ['+66', '123456789012']]);
  assert.equal(t.charCodeAt(0), 0xfeff); assert.equal(t.slice(1), `ก,ข\r\n'=1+1,"=""0812345678"""\r\n"a,""b""\nc",5\r\n,'-x\r\n'+66,"=""123456789012"""\r\n`);
});
test('ตัวเลขจากฟอร์ม: รับลูกน้ำคั่นหลัก ไม่รับทศนิยม ติดลบ หรือตัวอักษร', () => {
  assert.equal(int('1,290', 'x'), 1290); assert.equal(int('', 'x', { empty: 0 }), 0); assert.equal(int('', 'x', { empty: 'null' }), null);
  for (const bad of ['1.5', '-1', 'abc', '1e3', '', ' ']) refuse(() => int(bad, 'ราคา')); refuse(() => int('11', 'x', { max: 10 })); refuse(() => int('0', 'x', { min: 1 }));
});

test('ฐานข้อมูลรุ่นแรก: เปิดด้วยโค้ดใหม่แล้วข้อมูลอยู่ครบ ได้คอลัมน์ใหม่ และเปิดซ้ำได้', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phap-')), file = path.join(dir, 'old.db');
  try {
    const old = new DatabaseSync(file); // ตารางเท่าที่รุ่นแรกมี
    old.exec(`CREATE TABLE products (id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, category_id INTEGER NOT NULL, price INTEGER NOT NULL, compare_at INTEGER, description TEXT NOT NULL DEFAULT '', material TEXT NOT NULL DEFAULT '', care TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', position TEXT NOT NULL DEFAULT '50% 50%', crop TEXT NOT NULL DEFAULT '', credit TEXT NOT NULL DEFAULT '', credit_url TEXT NOT NULL DEFAULT '', featured INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
      CREATE TABLE variants (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL, size TEXT NOT NULL, color TEXT NOT NULL, hex TEXT NOT NULL DEFAULT '#888888', sku TEXT NOT NULL UNIQUE, stock INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE coupons (code TEXT PRIMARY KEY, type TEXT NOT NULL, value INTEGER NOT NULL DEFAULT 0, min_total INTEGER NOT NULL DEFAULT 0, max_uses INTEGER, used INTEGER NOT NULL DEFAULT 0, expires_at INTEGER, active INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE reviews (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL, user_id INTEGER NOT NULL, rating INTEGER NOT NULL, body TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
      CREATE TABLE orders (id INTEGER PRIMARY KEY, number TEXT NOT NULL UNIQUE, user_id INTEGER, session_id TEXT, email TEXT NOT NULL, status TEXT NOT NULL, method TEXT NOT NULL, payment TEXT NOT NULL DEFAULT 'unpaid', card_last4 TEXT, subtotal INTEGER NOT NULL, discount INTEGER NOT NULL, shipping INTEGER NOT NULL, total INTEGER NOT NULL, coupon TEXT, ship_method TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, line TEXT NOT NULL, district TEXT NOT NULL, province TEXT NOT NULL, postcode TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', tracking TEXT, created_at INTEGER NOT NULL);
      CREATE TABLE order_items (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL, product_id INTEGER, variant_id INTEGER, name TEXT NOT NULL, size TEXT NOT NULL, color TEXT NOT NULL, image TEXT NOT NULL, price INTEGER NOT NULL, qty INTEGER NOT NULL);
      CREATE TABLE order_events (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
      CREATE TABLE categories (id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0); INSERT INTO categories (slug,name) VALUES ('tees','เสื้อยืด');
      CREATE TABLE cart_items (cart_id INTEGER NOT NULL, variant_id INTEGER NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY (cart_id, variant_id)); INSERT INTO cart_items VALUES (1,1,2);
      INSERT INTO coupons (code,type,value) VALUES ('OLD10','percent',10);
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL); INSERT INTO settings VALUES ('look','old,older,nope'), ('look_title','ชุดของร้านเดิม');
      INSERT INTO products (slug,name,category_id,price,created_at) VALUES ('old','เสื้อเก่า',1,300,1000); INSERT INTO products (slug,name,category_id,price,created_at) VALUES ('older','กระโปรงเก่า',1,250,1000); INSERT INTO variants (product_id,size,color,sku,stock) VALUES (1,'M','ขาว','OLD',7); INSERT INTO variants (product_id,size,color,sku,stock) VALUES (2,'M','ดำ','OLD2',4);
      INSERT INTO orders (number,email,status,method,payment,subtotal,discount,shipping,total,ship_method,name,phone,line,district,province,postcode,created_at) VALUES ('PHOLD1','a@example.com','cancelled','card','refunded',300,0,45,345,'standard','ก','0','ข','ค','ง','50000',2000), ('PHOLD2','a@example.com','processing','card','paid',300,0,45,345,'standard','ก','0','ข','ค','ง','50000',3000);
      INSERT INTO order_items (order_id,product_id,variant_id,name,size,color,image,price,qty) VALUES (1,1,1,'เสื้อเก่า','M','ขาว','',300,1), (2,1,1,'เสื้อเก่า','M','ขาว','',300,1);
      INSERT INTO reviews (product_id,user_id,rating,body,hidden,created_at) VALUES (1,1,4,'รีวิวเก่า',1,5000);`); old.close();
    for (let i = 0; i < 2; i += 1) {
      const now = openDb(file); assert.equal(now.get("SELECT refunded r FROM orders WHERE number = 'PHOLD1'").r, 345); assert.equal(now.get("SELECT refunded r FROM orders WHERE number = 'PHOLD2'").r, 0); assert.equal(now.get('SELECT cost FROM products').cost, null); assert.equal(now.get('SELECT channel FROM orders').channel, 'web');
      assert.deepEqual(now.all('SELECT reason, delta, balance FROM stock_moves WHERE variant_id = 1 ORDER BY id').map((m) => Object.values(m)), [['open', 8, 8], ['order', -1, 7]]); assert.equal(cfg(now).name, 'พับ');
      assert.deepEqual(tree(now).map((k) => [k.slug, k.kids.length]), [['tees', 0]], 'หมวดเดิมกลายเป็นหมวดหลัก'); assert.equal(now.get('SELECT picked FROM cart_items').picked, 1, 'ของในตะกร้าเดิมถูกติ๊กไว้'); assert.equal(now.get('SELECT shown FROM coupons').shown, 0, 'โค้ดเดิมต้องไม่ถูกโชว์เอง'); assert.deepEqual(Object.values(now.get('SELECT price, compare_at, deal_id FROM goods')), [300, null, null]);
      assert.deepEqual(Object.values(now.get('SELECT rating, body, hidden, created_at, reply, edits FROM reviews WHERE id = 1')), [4, 'รีวิวเก่า', 1, 5000, '', 0], 'รีวิวเดิมอยู่ครบ'); assert.equal(now.get('PRAGMA foreign_keys').foreign_keys, 1); now.run('UPDATE reviews SET rating = NULL'); assert.throws(() => now.run('UPDATE reviews SET rating = 9')); now.run('UPDATE reviews SET rating = 4');
      const [set, ...more] = looks(now); assert.equal(more.length, 0); assert.equal(set.name, 'ชุดของร้านเดิม'); assert.deepEqual(set.items.map((p) => p.slug).sort(), ['old', 'older'], 'ชุดที่จับคู่ไว้ในรุ่นก่อนกลายเป็นชุดแมตช์'); assert.equal(now.get("SELECT COUNT(*) n FROM settings WHERE key LIKE 'look%'").n, 0); assert.equal(now.get("SELECT role FROM categories WHERE slug = 'tees'").role, 'top'); now.close();
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
