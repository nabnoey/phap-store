// โค้ดส่วนลดที่ลูกค้าเก็บไว้: ร้านโชว์โค้ดไหน ลูกค้าต้องเก็บก่อนถึงใช้ได้ ส่วนโค้ดลับพิมพ์รหัสใช้ได้เลย
import { couponProblem, offers, ShopError } from './store.js';

const spent = (db, userId, k) => Boolean(k.once && userId && db.get("SELECT 1 x FROM orders WHERE coupon = ? COLLATE NOCASE AND status <> 'cancelled' AND user_id = ?", k.code, userId));
const keptBy = (db, userId, code) => Boolean(userId && db.get('SELECT 1 x FROM wallet WHERE user_id = ? AND coupon = ?', userId, code));
// ทุกโค้ดที่ร้านโชว์ พร้อมบอกว่าคนนี้เก็บแล้วหรือใช้ไปแล้ว need = ต้องซื้อเพิ่มอีกกี่บาท
export const codesFor = (db, userId, subtotal = 0) => offers(db, subtotal).map((k) => ({ ...k, kept: keptBy(db, userId, k.code), spent: spent(db, userId, k) }));
// ลดได้กี่บาทเมื่อซื้อเท่านี้ ส่งฟรีไม่นับเป็นส่วนลดของชิ้น
export const cutOf = (k, price) => (price < k.min_total ? 0 : k.type === 'percent' ? Math.floor((price * k.value) / 100) : k.type === 'fixed' ? Math.min(k.value, price) : 0);
export function keep(db, userId, code) {
  const list = offers(db).filter((k) => code === '*' || k.code === code); if (!list.length) throw new ShopError('โค้ดนี้เก็บไม่ได้แล้ว');
  return list.filter((k) => db.run('INSERT OR IGNORE INTO wallet (user_id,coupon,created_at) VALUES (?,?,?)', userId, k.code, Date.now()).changes).map((k) => k.code);
}
// เหตุผลที่ใช้โค้ดนี้ไม่ได้ ไม่มีเหตุผล = ใช้ได้
export function whyNot(db, userId, code, subtotal) {
  const k = db.get('SELECT * FROM coupons WHERE code = ?', code), gone = couponProblem(k, k ? Math.max(subtotal, k.min_total) : 0); if (gone) return gone;
  if (k.shown && !keptBy(db, userId, k.code)) return `ยังไม่ได้เก็บโค้ด ${k.code} เก็บที่หน้ารวมโค้ดก่อนแล้วค่อยใช้`;
  return spent(db, userId, k) ? `คุณใช้โค้ด ${k.code} ไปแล้ว ใช้ได้คนละครั้ง` : couponProblem(k, subtotal);
}
