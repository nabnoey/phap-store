// กติกาของร้าน: ตะกร้า ส่วนลด ค่าส่ง สั่งซื้อ สถานะออเดอร์ และการคืนสินค้า
import { randomInt } from 'node:crypto';
import { placeErrors } from './places.js';
import { cfg } from './settings.js';

export class ShopError extends Error {}
export const MAX_QTY = 10;
const DAY = 864e5;
export const SHIP = { standard: 'ส่งธรรมดา', express: 'ส่งด่วน' };
// ราคาและเวลาจัดส่งตั้งได้จากหลังบ้าน
export const shipping = (db) => { const s = cfg(db); return Object.fromEntries(Object.entries(SHIP).map(([k, name]) => [k, { name, eta: s[`${k}_eta`], price: s[`${k}_price`] }])); };
export const METHODS = { promptpay: 'PromptPay QR', card: 'บัตรเครดิตหรือเดบิต', transfer: 'โอนเงินแล้วแนบสลิป', cod: 'เก็บเงินปลายทาง' };
export const STATUS = { pending: 'รอชำระเงิน', review: 'รอตรวจสลิป', processing: 'กำลังเตรียมของ', shipped: 'จัดส่งแล้ว', delivered: 'ได้รับแล้ว', cancelled: 'ยกเลิก' };
export const openMethods = (db) => { const s = cfg(db); return Object.fromEntries(Object.entries(METHODS).filter(([k]) => s[k])); };
// สิ่งที่ลูกค้าเห็นในประวัติออเดอร์ นอกจากสถานะ
export const EVENTS = { ...STATUS, note: 'ข้อความจากร้าน', address: 'แก้ที่อยู่จัดส่ง', ask: 'ลูกค้าขอคืนสินค้า', approve: 'ร้านรับคำขอคืน', reject: 'ร้านไม่รับคืน', refund: 'คืนเงินแล้ว' };
export const PAYMENT = { unpaid: 'ยังไม่ชำระ', paid: 'ชำระแล้ว', partial: 'คืนเงินบางส่วน', refunded: 'คืนเงินแล้ว' };
export const CHANNELS = { web: 'เว็บไซต์', line: 'LINE', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', store: 'หน้าร้าน' };
// ส่งแล้วยกเลิกได้กรณีพัสดุตีกลับ แต่ลูกค้ากดเองไม่ได้ (ดูหน้า /order/:number/cancel)
const NEXT = { pending: ['processing', 'review', 'cancelled'], review: ['processing', 'pending', 'cancelled'], processing: ['shipped', 'cancelled'], shipped: ['delivered', 'cancelled'], delivered: [], cancelled: [] };
export const canMove = (from, to) => (NEXT[from] || []).includes(to);
export const payUntil = (db, orderId) => db.get("SELECT MAX(at) at FROM order_events WHERE order_id = ? AND status = 'pending'", orderId).at + cfg(db).pay_hours * 36e5;
// ยอดขาย = เงินที่รับแล้วหักที่คืนไป ใช้สูตรเดียวกันทุกหน้า
export const PAID = "o.payment IN ('paid', 'partial')";
export const NET = '(o.total - o.refunded)';
export const STOCK_REASONS = { open: 'ยอดเริ่มต้น', receive: 'รับของเข้า', return: 'ลูกค้าคืนของ', loss: 'ของเสียหรือหาย', count: 'นับใหม่', order: 'ลูกค้าสั่ง', cancel: 'ยกเลิกออเดอร์' };

// ทางเดียวที่ยอดสต็อกเปลี่ยนได้: บวกลบจากยอดล่าสุด ไม่เขียนทับ และจดประวัติทุกครั้ง ผู้เรียกต้องอยู่ใน db.tx
export function moveStock(db, variantId, delta, reason, { note = '', orderId = null, userId = null, name = 'สินค้า' } = {}) {
  if (!Number.isInteger(delta) || !Object.hasOwn(STOCK_REASONS, reason)) throw new TypeError(`moveStock: ${reason} ${delta}`);
  if (delta === 0 && reason !== 'count') return;
  const v = db.get('UPDATE variants SET stock = stock + ? WHERE id = ? AND stock + ? >= 0 RETURNING stock', delta, variantId, delta);
  if (!v) throw new ShopError(`${name} เหลือไม่พอ`);
  db.run('INSERT INTO stock_moves (variant_id,delta,balance,reason,note,order_id,user_id,created_at) VALUES (?,?,?,?,?,?,?,?)', variantId, delta, v.stock, reason, note, orderId, userId, Date.now());
}

const LINES = `SELECT v.id variant_id, v.size, v.color, v.stock, ci.qty, ci.picked, ci.held, p.id product_id, p.slug, p.name, p.price, p.compare_at, p.deal_ends, p.image, p.position, p.crop, (p.active AND v.active) active
  FROM cart_items ci JOIN variants v ON v.id = ci.variant_id JOIN goods p ON p.id = v.product_id WHERE ci.cart_id = ? ORDER BY p.name, v.id`;

export function couponProblem(c, subtotal) {
  if (!c || !c.active) return 'ไม่พบโค้ดนี้';
  if (c.starts_at && c.starts_at > Date.now()) return 'โค้ดนี้ยังไม่ถึงวันเริ่มใช้';
  if (c.expires_at && c.expires_at < Date.now()) return 'โค้ดนี้หมดอายุแล้ว';
  if (c.max_uses != null && c.used >= c.max_uses) return 'โค้ดนี้ถูกใช้ครบแล้ว';
  if (subtotal < c.min_total) return `โค้ดนี้ใช้ได้เมื่อซื้อครบ ฿${c.min_total.toLocaleString('th-TH')}`;
  return null;
}

// buy = ชิ้นที่ติ๊กเลือกไว้ ยอด ส่วนลด และค่าส่งคิดจากชิ้นเหล่านี้เท่านั้น ที่เหลือรอในตะกร้าต่อ
export function getCart(db, cartId, shipMethod = 'standard') {
  const lines = db.all(LINES, cartId).map((l) => ({ ...l, total: l.price * l.qty, problem: !l.active ? 'สินค้านี้ไม่ได้ขายแล้ว' : l.stock === 0 ? 'สินค้าหมด' : l.stock < l.qty ? `เหลือ ${l.stock} ชิ้น` : null }));
  const buy = lines.filter((l) => l.picked), subtotal = buy.reduce((a, l) => a + l.total, 0);
  // ออเดอร์ละ 2 โค้ด คนละประเภท: ส่วนลด 1 และส่งฟรี 1
  const slots = db.get('SELECT coupon, ship_code FROM carts WHERE id = ?', cartId) || {}, read = (x) => { const k = x ? db.get('SELECT * FROM coupons WHERE code = ?', x) : null; return [x || null, k, x ? couponProblem(k, subtotal) : null]; };
  const [code, coupon, couponError] = read(slots.coupon), [shipCode, freeship, shipError] = read(slots.ship_code), ok = coupon && !couponError;
  let discount = 0;
  if (ok && coupon.type === 'percent') discount = Math.floor((subtotal * coupon.value) / 100);
  if (ok && coupon.type === 'fixed') discount = coupon.value;
  discount = Math.min(discount, subtotal);
  const s = cfg(db), free = s.free_from > 0 && subtotal - discount >= s.free_from;
  // ยอดถึงส่งฟรีอยู่แล้ว หรือเลือกส่งด่วน โค้ดส่งฟรีไม่ถูกใช้และไม่เสียสิทธิ์
  const fee = buy.length ? shipping(db)[shipMethod].price : 0, byCode = shipMethod === 'standard' && !free && fee > 0 && Boolean(freeship) && !shipError, ship = shipMethod === 'standard' && (free || byCode) ? 0 : fee;
  const toFree = s.free_from > 0 && !free && ship > 0 && shipMethod === 'standard' ? s.free_from - (subtotal - discount) : 0;
  const saved = discount + buy.reduce((a, l) => a + (l.compare_at > l.price ? (l.compare_at - l.price) * l.qty : 0), 0) + (byCode ? fee : 0);
  return { lines, buy, count: buy.reduce((a, l) => a + l.qty, 0), saved, subtotal, discount, shipping: ship, toFree, total: subtotal - discount + ship, code, coupon: ok ? coupon : null, couponError, shipCode, freeship: byCode ? freeship : null, shipError: free ? null : shipError, free, blocked: !buy.length || buy.some((l) => l.problem) };
}
// โค้ดไปอยู่ช่องของประเภทตัวเอง เลือกใหม่แทนอันเดิมของช่องนั้น
export const useCode = (db, cartId, code) => db.run(`UPDATE carts SET ${db.get('SELECT type FROM coupons WHERE code = ?', code)?.type === 'shipping' ? 'ship_code' : 'coupon'} = ? WHERE id = ?`, code, cartId);
export const dropCode = (db, cartId, slot) => db.run(`UPDATE carts SET ${slot === 'ship' ? 'ship_code' : 'coupon'} = NULL WHERE id = ?`, cartId);
// ตัวเลขบนไอคอนตะกร้า นับเป็นรายการ ไม่ใช่จำนวนชิ้น
export const cartCount = (db, cartId) => db.get('SELECT COUNT(*) n FROM cart_items WHERE cart_id = ?', cartId).n;

export function addToCart(db, cartId, variantId, qty, max = MAX_QTY) {
  const v = db.get('SELECT v.stock FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ? AND v.active = 1 AND p.active = 1', variantId);
  if (!v) throw new ShopError('ไม่พบสินค้าที่เลือก');
  if (!Number.isInteger(qty) || qty < 1) throw new ShopError('จำนวนไม่ถูกต้อง');
  const have = db.get('SELECT qty FROM cart_items WHERE cart_id = ? AND variant_id = ?', cartId, variantId)?.qty || 0;
  const cap = Math.min(max, v.stock);
  if (v.stock === 0) throw new ShopError('ไซซ์และสีนี้หมดแล้ว');
  if (have + qty > cap) throw new ShopError(have ? `ในตะกร้ามีแล้ว ${have} ชิ้น เพิ่มได้ไม่เกิน ${cap} ชิ้น` : `สั่งได้ไม่เกิน ${cap} ชิ้น`);
  db.run('INSERT INTO cart_items (cart_id, variant_id, qty) VALUES (?,?,?) ON CONFLICT (cart_id, variant_id) DO UPDATE SET qty = excluded.qty, picked = 1, held = 0', cartId, variantId, have + qty);
}
export function setQty(db, cartId, variantId, qty) {
  if (!Number.isInteger(qty) || qty < 0) throw new ShopError('จำนวนไม่ถูกต้อง');
  if (qty === 0) return void db.run('DELETE FROM cart_items WHERE cart_id = ? AND variant_id = ?', cartId, variantId);
  const v = db.get('SELECT stock FROM variants WHERE id = ?', variantId);
  if (!v || v.stock === 0) throw new ShopError('สินค้าหมด');
  const cap = Math.min(MAX_QTY, v.stock);
  db.run('UPDATE cart_items SET qty = ? WHERE cart_id = ? AND variant_id = ?', Math.min(qty, cap), cartId, variantId);
  if (qty > cap) throw new ShopError(`สั่งได้ไม่เกิน ${cap} ชิ้น`);
}

// เข้าหน้าชำระเงินแล้วแต่ยังไม่ได้สั่ง ของกลุ่มนั้นถือว่าค้างอยู่ พอหยิบของใหม่จะเอาติ๊กของที่ค้างออก ไม่ให้ไปรวมเป็นออเดอร์เดียวกันเอง อยากจ่ายพร้อมกันลูกค้าติ๊กเองได้
export const holdPicked = (db, cartId) => db.run('UPDATE cart_items SET held = 1 WHERE cart_id = ? AND picked = 1', cartId);
export const setAside = (db, cartId) => db.run('UPDATE cart_items SET picked = 0 WHERE cart_id = ? AND held = 1 AND picked = 1', cartId).changes;
// รายการที่ลูกค้าเห็นตอนกดสั่ง ใช้เทียบว่าตะกร้าไม่ได้เปลี่ยนไปในแท็บอื่น
export const listOf = (buy) => buy.map((l) => `${l.variant_id}x${l.qty}`).sort().join(',');
// ติ๊กเลือกชิ้นที่จะสั่ง ไม่ส่ง variantId มาแปลว่าทั้งตะกร้า
export const pickItem = (db, cartId, on, variantId = null) => db.run('UPDATE cart_items SET picked = ?, held = 0 WHERE cart_id = ? AND (? IS NULL OR variant_id = ?)', on ? 1 : 0, cartId, variantId, variantId).changes;
// โค้ดที่ร้านเปิดให้เห็น เรียงจากที่ใช้ได้เลยก่อน need = ต้องซื้อเพิ่มอีกกี่บาท
export const offers = (db, subtotal = 0) => db.all('SELECT * FROM coupons WHERE shown = 1 AND active = 1 ORDER BY min_total, code').map((k) => ({ ...k, need: Math.max(0, k.min_total - subtotal), problem: couponProblem(k, Math.max(subtotal, k.min_total)) })).filter((k) => !k.problem).sort((a, b) => a.need - b.need);
export const worth = (k) => (k.type === 'percent' ? `ลด ${k.value}%` : k.type === 'fixed' ? `ลด ฿${k.value.toLocaleString('th-TH')}` : 'ส่งธรรมดาฟรี');

const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const orderNumber = () => 'PH' + new Date().toISOString().slice(2, 10).replaceAll('-', '') + Array.from({ length: 5 }, () => ALPHA[randomInt(ALPHA.length)]).join('');
export const event = (db, id, status, note = '', userId = null) => db.run('INSERT INTO order_events (order_id, status, note, user_id, at) VALUES (?,?,?,?,?)', id, status, note, userId, Date.now());

export const PHONE_HELP = 'กรอกเบอร์โทร 9 ถึง 10 หลัก ขึ้นต้นด้วย 0';
// เบอร์ไทยเหลือแต่ตัวเลข ถ้าไม่ใช่เบอร์คืนค่าว่าง
export const phoneOf = (s) => { const n = s.replace(/[\s-]/g, ''); return /^0\d{8,9}$/.test(n) ? n : ''; };
export const NEED_ADDRESS = 'กรุณากรอกข้อมูลเบอร์โทรศัพท์และที่อยู่ด้วยค่ะ';
// sub = ตำบล ตรวจจังหวัด อำเภอ ตำบลกับรายชื่อจริง ฟอร์มแก้ที่อยู่ของออเดอร์เก่าไม่มีช่องนี้
export function validateAddress(f) {
  const e = f.sub === undefined ? {} : placeErrors(f);
  if (f.name.length < 2) e.name = 'กรอกชื่อผู้รับ';
  if (!phoneOf(f.phone)) e.phone = PHONE_HELP;
  if (f.line.length < (f.sub === undefined ? 5 : 1)) e.line = f.sub === undefined ? 'กรอกบ้านเลขที่ ถนน และแขวงหรือตำบล' : 'กรอกบ้านเลขที่ ซอย และถนน';
  if (!f.district) e.district = 'เลือกอำเภอหรือเขต';
  if (!f.province) e.province = 'เลือกจังหวัด';
  if (!/^[1-9]\d{4}$/.test(f.postcode)) e.postcode = 'กรอกรหัสไปรษณีย์ 5 หลัก';
  return e;
}

// ราคา ส่วนลด และสต็อกคำนวณใหม่ในทรานแซกชันเดียว ไม่เชื่อค่าที่ส่งมาจากเบราว์เซอร์
// expect = ยอดที่ลูกค้าเห็นตอนกดสั่ง ถ้าราคาเปลี่ยนระหว่างนั้น เช่น แฟลชเซลจบพอดี ให้ดูยอดใหม่ก่อน
export function placeOrder(db, { cartId, userId = null, sessionId = null, email, address, shipMethod, method, note = '', channel = 'web', by = null, expect = null, items = null }) {
  if (!Object.hasOwn(SHIP, shipMethod)) throw new ShopError('เลือกวิธีจัดส่ง');
  if (!Object.hasOwn(by ? METHODS : openMethods(db), method)) throw new ShopError('เลือกวิธีชำระเงิน');
  if (!Object.hasOwn(CHANNELS, channel)) throw new ShopError('เลือกช่องทางขาย');
  if (!by && !cfg(db).open) throw new ShopError(cfg(db).closed_note || 'ร้านพักรับออเดอร์ชั่วคราว');
  return db.tx(() => {
    const cart = getCart(db, cartId, shipMethod);
    if (!cart.lines.length) throw new ShopError('ตะกร้าว่างอยู่');
    if (!cart.buy.length) throw new ShopError('ติ๊กเลือกสินค้าที่จะสั่งอย่างน้อย 1 ชิ้น');
    for (const no of [cart.couponError, cart.shipError]) if (no) throw new ShopError(no);
    if (cart.blocked) throw new ShopError('มีสินค้าบางชิ้นไม่พอ ตรวจตะกร้าอีกครั้ง');
    if (items != null && items !== listOf(cart.buy)) throw new ShopError('ของที่เลือกในตะกร้าเปลี่ยนไปแล้ว ตรวจรายการอีกครั้งแล้วกดสั่งซื้อใหม่');
    if (expect != null && expect !== cart.total) throw new ShopError(`ยอดเปลี่ยนเป็น ฿${cart.total.toLocaleString('th-TH')} ตรวจอีกครั้งแล้วกดสั่งซื้อใหม่`);
    for (const k of [cart.coupon, cart.freeship].filter(Boolean)) {
      if (k.once && db.get("SELECT 1 x FROM orders WHERE ? IN (coupon, ship_code) AND status <> 'cancelled' AND (email = ? COLLATE NOCASE OR user_id = ?)", k.code, email, userId)) throw new ShopError(`โค้ด ${k.code} ใช้ได้คนละครั้ง และคุณใช้ไปแล้ว`);
      db.run('UPDATE coupons SET used = used + 1 WHERE code = ?', k.code);
    }
    const status = method === 'cod' ? 'processing' : 'pending';
    const number = orderNumber();
    const id = Number(db.run(`INSERT INTO orders (number,user_id,session_id,email,status,method,subtotal,discount,shipping,total,coupon,ship_code,ship_method,name,phone,line,district,province,postcode,note,channel,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, number, userId, sessionId, email, status, method, cart.subtotal, cart.discount, cart.shipping, cart.total, cart.coupon?.code ?? null, cart.freeship?.code ?? null, shipMethod, address.name, address.phone, address.line, address.district, address.province, address.postcode, note, channel, Date.now()).lastInsertRowid);
    for (const l of cart.buy) {
      moveStock(db, l.variant_id, -l.qty, 'order', { orderId: id, name: l.name });
      db.run('INSERT INTO order_items (order_id,product_id,variant_id,name,size,color,image,price,qty,cost) VALUES (?,?,?,?,?,?,?,?,?,(SELECT cost FROM products WHERE id = ?))', id, l.product_id, l.variant_id, l.name, l.size, l.color, l.image, l.price, l.qty, l.product_id);
    }
    event(db, id, status, method === 'cod' ? 'รับออเดอร์แล้ว ชำระตอนรับของ' : 'รับออเดอร์แล้ว', by);
    db.run('DELETE FROM cart_items WHERE cart_id = ? AND picked = 1', cartId);
    db.run('UPDATE carts SET coupon = NULL, ship_code = NULL WHERE id = ?', cartId);
    return db.get('SELECT * FROM orders WHERE id = ?', id);
  });
}

// ออเดอร์ที่ร้านคีย์เอง เช่น ลูกค้าสั่งทางแชต ใช้กติกาเดียวกับหน้าร้านทุกอย่าง
export function placeManual(db, { lines, coupon, paid, ...o }) {
  const cartId = Number(db.run('INSERT INTO carts (user_id) VALUES (NULL)').lastInsertRowid);
  try {
    for (const code of String(coupon || '').split(/[\s,+]+/).filter(Boolean)) useCode(db, cartId, code);
    for (const l of lines) addToCart(db, cartId, l.variantId, l.qty, 999);
    const order = placeOrder(db, { ...o, cartId });
    return paid && order.status === 'pending' ? moveOrder(db, order.id, 'processing', { note: 'ร้านบันทึกว่าชำระแล้ว', userId: o.by }) : order;
  } finally { db.run('DELETE FROM carts WHERE id = ?', cartId); }
}

export function moveOrder(db, id, to, { note = '', tracking, carrier, paid, last4, userId = null } = {}) {
  return db.tx(() => {
    const o = db.get('SELECT * FROM orders WHERE id = ?', id);
    if (!o) throw new ShopError('ไม่พบออเดอร์');
    if (!canMove(o.status, to)) throw new ShopError(`เปลี่ยนจาก "${STATUS[o.status]}" เป็น "${STATUS[to] || to}" ไม่ได้`);
    if (to === 'shipped' && !tracking) throw new ShopError('กรอกเลขพัสดุก่อนแจ้งจัดส่ง');
    let payment = o.payment;
    if (paid || (to === 'processing' && o.status !== 'processing') || (to === 'delivered' && o.method === 'cod')) payment = 'paid';
    if (to === 'cancelled') {
      if (db.get("SELECT 1 x FROM returns WHERE order_id = ? AND status <> 'rejected'", id)) throw new ShopError('ออเดอร์นี้มีรายการคืนของแล้ว จัดการจากรายการคืนแทน');
      payment = o.payment === 'paid' ? 'refunded' : 'unpaid';
      for (const i of db.all('SELECT variant_id, qty FROM order_items WHERE order_id = ? AND variant_id IS NOT NULL', id)) moveStock(db, i.variant_id, i.qty, 'cancel', { orderId: id, userId });
      for (const k of [o.coupon, o.ship_code]) if (k) db.run('UPDATE coupons SET used = MAX(0, used - 1) WHERE code = ?', k);
    }
    db.run('UPDATE orders SET status = ?, payment = ?, refunded = ?, tracking = COALESCE(?, tracking), carrier = COALESCE(?, carrier), card_last4 = COALESCE(?, card_last4) WHERE id = ?', to, payment, payment === 'refunded' ? o.total : o.refunded, tracking ?? null, carrier ?? null, last4 ?? null, id);
    event(db, id, to, note, userId);
    return db.get('SELECT * FROM orders WHERE id = ?', id);
  });
}

export function expirePending(db, now = Date.now()) {
  const hours = cfg(db).pay_hours, old = db.all("SELECT id FROM orders o WHERE status = 'pending' AND (SELECT MAX(at) FROM order_events WHERE order_id = o.id AND status = 'pending') < ?", now - hours * 36e5);
  for (const o of old) moveOrder(db, o.id, 'cancelled', { note: `ยกเลิกอัตโนมัติ ไม่ได้ชำระภายใน ${hours} ชั่วโมง` });
  return old.length;
}

// ลูกค้าไม่กดรับของ ระบบยืนยันให้เองเมื่อครบกำหนดหลังจัดส่ง เริ่มนับวันขอคืนจากวันที่ปิด
export const CLOSE_DAYS = 7;
export const closesAt = (db, orderId) => db.get("SELECT MAX(at) at FROM order_events WHERE order_id = ? AND status = 'shipped'", orderId).at + CLOSE_DAYS * DAY;
export function closeShipped(db, now = Date.now()) {
  const old = db.all("SELECT id FROM orders o WHERE status = 'shipped' AND (SELECT MAX(at) FROM order_events WHERE order_id = o.id AND status = 'shipped') < ?", now - CLOSE_DAYS * DAY);
  for (const o of old) moveOrder(db, o.id, 'delivered', { note: `ระบบยืนยันให้อัตโนมัติ ครบ ${CLOSE_DAYS} วันหลังจัดส่ง` });
  return old.length;
}

export function setAddress(db, id, a, userId = null) {
  return db.tx(() => {
    const done = db.run("UPDATE orders SET name = ?, phone = ?, line = ?, district = ?, province = ?, postcode = ?, printed_at = NULL, slip_at = NULL WHERE id = ? AND status IN ('pending', 'review', 'processing')", a.name, a.phone, a.line, a.district, a.province, a.postcode, id).changes;
    if (!done) throw new ShopError('ของออกจากร้านแล้ว แก้ที่อยู่ไม่ได้');
    event(db, id, 'address', `${a.line} ${a.district} ${a.province} ${a.postcode}`, userId);
  });
}

// ---- คืนสินค้าและคืนเงิน ----
export const REASONS = { size: 'ไซซ์ไม่พอดี', damaged: 'ของมีตำหนิหรือชำรุด', wrong: 'ได้ของไม่ตรงที่สั่ง', mind: 'เปลี่ยนใจ', other: 'เหตุผลอื่น' };
export const RETURN_STATUS = { requested: 'รอร้านตอบ', approved: 'รอของกลับมา', refunded: 'คืนเงินแล้ว', rejected: 'ไม่รับคืน' };
// rest = จำนวนที่ยังคืนได้ คำขอที่ร้านไม่รับไม่นับ
export const returnable = (db, orderId) => db.all(`SELECT i.*, i.qty - COALESCE((SELECT SUM(x.qty) FROM return_items x JOIN returns r ON r.id = x.return_id WHERE x.order_item_id = i.id AND r.status <> 'rejected'), 0) rest FROM order_items i WHERE i.order_id = ? ORDER BY i.id`, orderId);
export const returnUntil = (db, orderId) => { const at = db.get("SELECT MAX(at) at FROM order_events WHERE order_id = ? AND status = 'delivered'", orderId).at; return at ? at + cfg(db).return_days * DAY : 0; };
export const canAskReturn = (db, o) => o.status === 'delivered' && ['paid', 'partial'].includes(o.payment) && returnUntil(db, o.id) > Date.now() && !db.get("SELECT 1 x FROM returns WHERE order_id = ? AND status IN ('requested', 'approved')", o.id) && returnable(db, o.id).some((i) => i.rest > 0);
// ส่วนลดทั้งบิลถูกเฉลี่ยตามราคา คืนชิ้นเดียวจึงไม่ได้เงินเกินที่จ่ายจริง
export const refundValue = (o, goods) => Math.max(0, Math.min(o.total - o.refunded, o.subtotal ? Math.round((goods * (o.subtotal - o.discount)) / o.subtotal) : 0));

function openReturn(db, o, status, { items, reason, note = '' }, needItems = true) {
  if (!Object.hasOwn(REASONS, reason)) throw new ShopError('เลือกเหตุผลที่คืน');
  const have = new Map(returnable(db, o.id).map((i) => [i.id, i])), rows = items.filter((x) => x.qty !== 0);
  if (needItems && !rows.length) throw new ShopError('เลือกสินค้าที่จะคืนอย่างน้อย 1 ชิ้น');
  for (const x of rows) if (!Number.isInteger(x.qty) || x.qty < 0 || x.qty > (have.get(x.id)?.rest ?? 0)) throw new ShopError('จำนวนที่คืนมากกว่าที่ซื้อไป');
  const id = Number(db.run('INSERT INTO returns (order_id,status,reason,note,created_at) VALUES (?,?,?,?,?)', o.id, status, reason, note, Date.now()).lastInsertRowid);
  for (const x of rows) db.run('INSERT INTO return_items (return_id,order_item_id,qty) VALUES (?,?,?)', id, x.id, x.qty);
  return id;
}
export function askReturn(db, orderId, ask) {
  return db.tx(() => {
    const o = db.get('SELECT * FROM orders WHERE id = ?', orderId);
    if (!o || !canAskReturn(db, o)) throw new ShopError('ออเดอร์นี้ขอคืนไม่ได้แล้ว');
    const id = openReturn(db, o, 'requested', ask); event(db, o.id, 'ask', REASONS[ask.reason]); return id;
  });
}
export function answerReturn(db, id, to, { reply = '', userId = null } = {}) {
  db.tx(() => {
    const r = db.get('SELECT * FROM returns WHERE id = ?', id), from = { approved: ['requested'], rejected: ['requested', 'approved'] }[to];
    if (!r || !from?.includes(r.status)) throw new ShopError('คำขอคืนนี้ถูกจัดการไปแล้ว');
    if (to === 'rejected' && reply.length < 3) throw new ShopError('บอกเหตุผลให้ลูกค้ารู้ด้วยว่าทำไมไม่รับคืน');
    db.run('UPDATE returns SET status = ?, reply = ?, closed_at = ? WHERE id = ?', to, reply, to === 'rejected' ? Date.now() : null, id);
    event(db, r.order_id, to === 'approved' ? 'approve' : 'reject', reply, userId);
  });
}
// restock = รายการที่สภาพดีและขายต่อได้ ส่วนที่เหลือไม่กลับเข้าสต็อก
function payBack(db, r, { amount, restock = [], userId }) {
  const o = db.get('SELECT * FROM orders WHERE id = ?', r.order_id);
  if (!['paid', 'partial'].includes(o.payment) || !['shipped', 'delivered'].includes(o.status)) throw new ShopError('คืนเงินได้เฉพาะออเดอร์ที่ชำระและส่งแล้ว');
  if (!Number.isInteger(amount) || amount < 0 || amount > o.total - o.refunded) throw new ShopError(`คืนเงินได้ไม่เกิน ฿${(o.total - o.refunded).toLocaleString('th-TH')}`);
  const items = db.all('SELECT x.*, i.variant_id, i.name FROM return_items x JOIN order_items i ON i.id = x.order_item_id WHERE x.return_id = ?', r.id);
  if (!amount && !items.length) throw new ShopError('ใส่ยอดที่จะคืน หรือเลือกสินค้าที่รับกลับมา');
  for (const i of items) if (restock.includes(i.order_item_id) && i.variant_id) {
    moveStock(db, i.variant_id, i.qty, 'return', { orderId: o.id, userId, name: i.name });
    db.run('UPDATE return_items SET restock = 1 WHERE return_id = ? AND order_item_id = ?', r.id, i.order_item_id);
  }
  const back = o.refunded + amount;
  db.run('UPDATE orders SET refunded = ?, payment = ? WHERE id = ?', back, back === o.total ? 'refunded' : back ? 'partial' : 'paid', o.id);
  db.run("UPDATE returns SET status = 'refunded', amount = ?, closed_at = ? WHERE id = ?", amount, Date.now(), r.id);
  event(db, o.id, 'refund', amount ? `฿${amount.toLocaleString('th-TH')}` : 'รับของคืนแล้ว ไม่มีการคืนเงิน', userId);
}
export function closeReturn(db, id, how) {
  db.tx(() => {
    const r = db.get('SELECT * FROM returns WHERE id = ?', id);
    if (!r || !['requested', 'approved'].includes(r.status)) throw new ShopError('คำขอคืนนี้ถูกจัดการไปแล้ว');
    payBack(db, r, how);
  });
}
// ร้านคืนเงินให้เองโดยที่ลูกค้าไม่ได้ยื่นคำขอ
export function refundOrder(db, orderId, { items = [], reason, note, ...how }) {
  return db.tx(() => {
    const o = db.get('SELECT * FROM orders WHERE id = ?', orderId);
    if (!o) throw new ShopError('ไม่พบออเดอร์');
    const id = openReturn(db, o, 'approved', { items, reason, note }, false);
    payBack(db, { id, order_id: o.id }, how); return id;
  });
}

// ---- ชำระเงินจำลอง: รับเฉพาะเลขบัตรทดสอบ และไม่เก็บเลขบัตรไว้เลย ----
export const TEST_CARDS = { '4242424242424242': 'ok', '4000000000000002': 'declined' };
export function chargeTestCard({ number, exp, cvc }) {
  const n = number.replace(/\D/g, '');
  if (!(n in TEST_CARDS)) throw new ShopError('ร้านนี้เป็นเดโม ใช้ได้เฉพาะเลขบัตรทดสอบที่แสดงด้านบน อย่ากรอกบัตรจริง');
  const m = /^(0[1-9]|1[0-2])\s*\/\s*(\d{2})$/.exec(exp);
  if (!m || new Date(2000 + Number(m[2]), Number(m[1]), 1) <= new Date()) throw new ShopError('วันหมดอายุไม่ถูกต้อง');
  if (!/^\d{3}$/.test(cvc)) throw new ShopError('รหัส CVC ต้องเป็นตัวเลข 3 หลัก');
  if (TEST_CARDS[n] === 'declined') throw new ShopError('ธนาคารปฏิเสธบัตรใบนี้ ลองบัตรอื่นหรือเปลี่ยนวิธีชำระ');
  return n.slice(-4);
}

export function sniffImage(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
