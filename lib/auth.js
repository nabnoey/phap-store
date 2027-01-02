import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
const kdf = promisify(scrypt);
export const DAY = 864e5;
const TTL = 30 * DAY;
const hashId = (t) => createHash('sha256').update(t).digest('hex');

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await kdf(pw, salt, 64)).toString('hex')}`;
}
export async function verifyPassword(pw, stored) {
  const [salt, key] = (stored || `${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
  const ok = timingSafeEqual(await kdf(pw, Buffer.from(salt, 'hex'), 64), Buffer.from(key, 'hex'));
  return ok && Boolean(stored);
}

// กติการหัสผ่านใหม่: [สิ่งที่ควรมี, แบบที่ต้องตรง] หน้าเว็บอ่านจากที่นี่ไปเตือนระหว่างพิมพ์
export const PASS_HINT = 'รหัสผ่านมากกว่า 8 ตัวอักษร ประกอบด้วยตัวอักษรพิมพ์เล็ก-ใหญ่';
export const PASS_RULES = [['มากกว่า 8 ตัวอักษร', '^.{9,}$'], ['ตัวพิมพ์เล็กอย่างน้อย 1 ตัว', '[a-z]'], ['ตัวพิมพ์ใหญ่อย่างน้อย 1 ตัว', '[A-Z]']];
export const passMisses = (pw) => PASS_RULES.filter(([, re]) => !new RegExp(re, 'su').test(pw)).map(([text]) => text);

// ในฐานข้อมูลเก็บเฉพาะแฮชของ token ถ้าไฟล์ฐานข้อมูลหลุดก็เอาไปสวมรอยไม่ได้
export function createSession(db, { userId = null, cartId = null } = {}) {
  const token = randomBytes(32).toString('base64url');
  const cart = cartId ?? Number(db.run('INSERT INTO carts (user_id) VALUES (NULL)').lastInsertRowid);
  db.run('INSERT INTO sessions (id, user_id, cart_id, csrf, expires_at) VALUES (?,?,?,?,?)', hashId(token), userId, cart, randomBytes(24).toString('base64url'), Date.now() + TTL);
  return { token, session: findSession(db, token) };
}
export const findSession = (db, token) => (token ? db.get('SELECT * FROM sessions WHERE id = ? AND expires_at > ?', hashId(token), Date.now()) : undefined);

// เข้าสู่ระบบ: ออก session ใหม่ (กัน session fixation) และรวมตะกร้าของแขกเข้ากับตะกร้าของสมาชิก
export function login(db, old, userId) {
  return db.tx(() => {
    let cart = db.get('SELECT * FROM carts WHERE user_id = ?', userId);
    if (!cart) { db.run('INSERT INTO carts (user_id) VALUES (?)', userId); cart = db.get('SELECT * FROM carts WHERE user_id = ?', userId); }
    if (old && old.cart_id !== cart.id && !old.user_id) {
      db.run(`INSERT INTO cart_items (cart_id, variant_id, qty, picked) SELECT ?, variant_id, qty, picked FROM cart_items WHERE cart_id = ?
              ON CONFLICT (cart_id, variant_id) DO UPDATE SET qty = MIN(10, qty + excluded.qty)`, cart.id, old.cart_id);
      db.run('UPDATE carts SET coupon = COALESCE((SELECT coupon FROM carts WHERE id = ?), coupon), ship_code = COALESCE((SELECT ship_code FROM carts WHERE id = ?), ship_code) WHERE id = ?', old.cart_id, old.cart_id, cart.id);
      db.run('UPDATE orders SET user_id = ? WHERE session_id = ? AND user_id IS NULL', userId, old.id);
    }
    if (old) { db.run('DELETE FROM sessions WHERE id = ?', old.id); if (!old.user_id) db.run('DELETE FROM carts WHERE id = ? AND user_id IS NULL', old.cart_id); }
    return createSession(db, { userId, cartId: cart.id });
  });
}

// ลืมรหัสผ่าน: ลิงก์ใช้ได้ 30 นาทีและครั้งเดียว ฐานข้อมูลเก็บแค่แฮชเหมือน session
export const RESET_MIN = 30;
export function makeReset(db, userId) {
  const token = randomBytes(32).toString('base64url');
  db.run('INSERT INTO resets (token, user_id, expires_at) VALUES (?,?,?)', hashId(token), userId, Date.now() + RESET_MIN * 6e4); return token;
}
export const findReset = (db, token) => db.get('SELECT u.id, u.email, u.name FROM resets r JOIN users u ON u.id = r.user_id WHERE r.token = ? AND r.expires_at > ?', hashId(String(token)), Date.now());
// ตั้งรหัสใหม่แล้ว ลิงก์ทุกอันของบัญชีนี้ใช้ไม่ได้ และทุกเครื่องหลุดจากระบบ
export const useReset = (db, token, pass) => db.tx(() => {
  const u = findReset(db, token); if (!u) return null;
  db.run('UPDATE users SET pass = ? WHERE id = ?', pass, u.id); db.run('DELETE FROM resets WHERE user_id = ?', u.id); db.run('DELETE FROM sessions WHERE user_id = ?', u.id); return u;
});

export function cleanup(db) {
  db.run('DELETE FROM resets WHERE expires_at < ?', Date.now());
  db.run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
  db.run('DELETE FROM carts WHERE user_id IS NULL AND id NOT IN (SELECT cart_id FROM sessions)');
}

// จำกัดจำนวนครั้งที่ลองผิดต่อช่วงเวลา
export function limiter(max, windowMs) {
  const hits = new Map();
  return {
    blocked(key) { const h = hits.get(key); if (h && h.until < Date.now()) { hits.delete(key); return false; } return Boolean(h && h.n >= max); },
    fail(key) { if (hits.size > 5000) hits.clear(); const h = hits.get(key); if (h && h.until > Date.now()) h.n++; else hits.set(key, { n: 1, until: Date.now() + windowMs }); },
    clear(key) { hits.delete(key); },
  };
}

// หยุดไว้ที่หน้าเข้าสู่ระบบ แล้วพากลับมาที่เดิม json = ถูกเรียกจากสคริปต์ในหน้า ให้สคริปต์พาไปเอง
export function askLogin(c, back, json = false, why = 'เข้าสู่ระบบก่อนใส่ตะกร้า แล้วจะพากลับมาที่เดิม') {
  const login = `/login?next=${encodeURIComponent(back)}`; c.flash(why, 'error');
  return json ? c.send(401, JSON.stringify({ login }), 'application/json; charset=utf-8') : c.redirect(login);
}
