// งานที่รอร้านลงมือ และตัวเลขยอดขาย ทุกหน้าของหลังร้านนับจากที่นี่ ตัวเลขจึงตรงกัน
import { cfg } from './settings.js';
import { NET, PAID } from './store.js';
const DAY = 864e5, TZ = 7 * 36e5;

// กำหนดส่งเริ่มนับเมื่อออเดอร์พร้อมแพ็ก (ชำระแล้ว หรือเก็บเงินปลายทาง)
export const READY = "(SELECT MAX(e.at) FROM order_events e WHERE e.order_id = o.id AND e.status = 'processing')";
export const shipBy = (db, readyAt) => readyAt + cfg(db).ship_days * DAY;
export const isLate = (db, o) => o.status === 'processing' && shipBy(db, o.ready) < Date.now();

export function work(db) {
  const s = cfg(db), one = (sql, ...a) => db.get(sql, ...a).n;
  const by = Object.fromEntries(db.all('SELECT status, COUNT(*) n FROM orders GROUP BY status').map((x) => [x.status, x.n]));
  const ret = Object.fromEntries(db.all('SELECT status, COUNT(*) n FROM returns GROUP BY status').map((x) => [x.status, x.n]));
  const stock = (cond, ...a) => one(`SELECT COUNT(*) n FROM variants v JOIN products p ON p.id = v.product_id WHERE v.active = 1 AND p.active = 1 AND ${cond}`, ...a);
  return {
    pending: by.pending || 0, review: by.review || 0, processing: by.processing || 0,
    late: one(`SELECT COUNT(*) n FROM orders o WHERE o.status = 'processing' AND ${READY} < ?`, Date.now() - s.ship_days * DAY),
    unprinted: one("SELECT COUNT(*) n FROM orders WHERE status = 'processing' AND printed_at IS NULL"),
    requested: ret.requested || 0, approved: ret.approved || 0,
    low: stock('v.stock BETWEEN 1 AND ?', s.low_stock), out: stock('v.stock = 0'),
    reviews: one("SELECT COUNT(*) n FROM reviews WHERE reply = '' AND hidden = 0"),
  };
}

const RANGE = 'o.created_at >= ? AND o.created_at < ?';
export const sales = (db, from, to) => db.get(`SELECT COALESCE(SUM(${NET}), 0) total, COUNT(*) orders, COALESCE(SUM((SELECT SUM(qty) FROM order_items i WHERE i.order_id = o.id)), 0) items, COALESCE(SUM(o.shipping), 0) shipping, COALESCE(SUM(o.discount), 0) discount, COALESCE(SUM(o.refunded), 0) refunded FROM orders o WHERE ${PAID} AND ${RANGE}`, from, to);
export function daily(db, from, days) {
  const rows = new Map(db.all(`SELECT (o.created_at + ${TZ}) / ${DAY} d, SUM(${NET}) total, COUNT(*) orders FROM orders o WHERE ${PAID} AND ${RANGE} GROUP BY 1`, from, from + days * DAY).map((x) => [Math.floor(x.d), x]));
  return Array.from({ length: days }, (_, i) => { const at = from + i * DAY, x = rows.get(Math.floor((at + TZ) / DAY)); return { at, total: x?.total || 0, orders: x?.orders || 0 }; });
}
// ชิ้นที่ลูกค้าคืนแล้วไม่นับเป็นยอดขาย
export const SOLD = "(i.qty - COALESCE((SELECT SUM(x.qty) FROM return_items x JOIN returns r ON r.id = x.return_id WHERE x.order_item_id = i.id AND r.status = 'refunded'), 0))";
export const best = (db, from, to, limit = 5) => db.all(`SELECT * FROM (SELECT i.product_id id, i.name, COALESCE(p.image, i.image) image, SUM(${SOLD}) qty, SUM(${SOLD} * i.price) total FROM order_items i JOIN orders o ON o.id = i.order_id LEFT JOIN products p ON p.id = i.product_id WHERE ${PAID} AND ${RANGE} GROUP BY COALESCE(i.product_id, i.name)) WHERE qty > 0 ORDER BY qty DESC, total DESC, name LIMIT ?`, from, to, limit);
