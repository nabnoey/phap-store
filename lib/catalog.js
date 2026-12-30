// ข้อมูลหน้าร้านที่หลายหน้าใช้ร่วมกัน: หมวดสองชั้น อันดับขายดี กลุ่มสี สไตล์ และแฟลชเซล
import { SOLD } from './work.js';
export const DAY = 864e5;

export const COLS = `p.*, (SELECT COALESCE(SUM(stock), 0) FROM variants v WHERE v.product_id = p.id AND v.active = 1) stock, (SELECT GROUP_CONCAT(v.hex) FROM variants v WHERE v.product_id = p.id AND v.active = 1) hexes, (SELECT x.src FROM product_photos x WHERE x.product_id = p.id ORDER BY x.sort, x.id LIMIT 1) image2`;
export const credit = (list) => [...new Map(list.filter((p) => p.credit_url).map((p) => [p.credit_url, { text: p.credit, url: p.credit_url }])).values()];

// หมวดหลักกับประเภทข้างใน เฉพาะที่มีของขาย รูปมาจากสินค้าแนะนำตัวแรกของประเภทนั้น
const FACE = "(SELECT x.id FROM products x WHERE x.category_id = k.id AND x.active = 1 AND x.image <> '' ORDER BY x.featured DESC, x.created_at DESC, x.id LIMIT 1)";
export function tree(db) {
  const all = db.all(`SELECT k.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = k.id AND p.active = 1) n, f.image, f.position, f.crop, f.credit, f.credit_url FROM categories k LEFT JOIN products f ON f.id = ${FACE} ORDER BY k.sort, k.id`);
  return all.filter((k) => !k.parent_id).map((k) => {
    const kids = all.filter((x) => x.parent_id === k.id && x.n), face = k.image ? k : kids.find((x) => x.image) || k;
    return { ...k, kids, n: k.n + kids.reduce((a, x) => a + x.n, 0), image: face.image, position: face.position, crop: face.crop };
  }).filter((k) => k.n);
}
// เงื่อนไข SQL ของหมวด: เลือกหมวดหลักได้ของทุกประเภทข้างใน (k = ตาราง categories)
export const IN_CATEGORY = '(k.slug = ? OR k.parent_id = (SELECT id FROM categories WHERE slug = ?))';
export const MAIN = 'COALESCE(k.parent_id, k.id)';

// อันดับขายดีในหมวดหลักจากยอดขายจริง 30 วัน ไม่นับที่ยกเลิก ยังไม่จ่าย และที่คืนแล้ว
export function ranks(db, now = Date.now()) {
  const map = new Map(), seen = new Map();
  for (const r of db.all(`SELECT p.id, ${MAIN} main, m.name, m.slug, SUM(${SOLD}) sold FROM order_items i JOIN orders o ON o.id = i.order_id JOIN products p ON p.id = i.product_id JOIN categories k ON k.id = p.category_id JOIN categories m ON m.id = ${MAIN} WHERE o.status NOT IN ('cancelled', 'pending') AND o.created_at >= ? AND p.active = 1 GROUP BY p.id HAVING sold > 0 ORDER BY sold DESC, p.id`, now - 30 * DAY)) {
    const n = (seen.get(r.main) || 0) + 1; seen.set(r.main, n); map.set(r.id, { sold: r.sold, rank: n, name: r.name, slug: r.slug });
  }
  return map;
}

// เรียงตามที่ขายได้จริงใน 30 วัน ใช้ใน ORDER BY
export const bestFirst = (now = Date.now()) => `(SELECT COALESCE(SUM(${SOLD}), 0) FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.product_id = p.id AND o.status NOT IN ('cancelled', 'pending') AND o.created_at >= ${Math.floor(now - 30 * DAY)}) DESC, p.featured DESC, p.id`;

// จัดสีเป็นกลุ่มจากค่าสีจริง ชื่อสีของร้านตั้งอิสระได้ ตัวกรองจึงไม่ยาวเป็นหางว่าว
export const TONES = { white: ['ขาวและครีม', '#f6f0e4'], black: ['ดำและเทา', '#5c5a5c'], pink: ['ชมพู', '#f0a8bd'], red: ['แดง', '#c4343a'], brown: ['ส้มและน้ำตาล', '#c98a55'], yellow: ['เหลือง', '#edd36a'], green: ['เขียว', '#86a873'], blue: ['ฟ้าและน้ำเงิน', '#7fa6d1'], purple: ['ม่วง', '#a98cc6'] };
export function toneOf(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s, C = Math.hypot(A, B), H = ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  if (C < 0.022 || (L > 0.88 && C < 0.05)) return L > 0.8 ? 'white' : 'black';
  if (H < 35 || H >= 345) return L > 0.62 ? 'pink' : 'red';
  if (H < 78) return L > 0.8 && C < 0.06 ? 'white' : L > 0.55 || H > 45 ? 'brown' : 'red';
  if (H < 112) return C < (H < 100 ? 0.05 : 0.035) ? 'white' : H < 100 || C > 0.1 ? 'yellow' : 'green';
  if (H < 195) return 'green'; if (H < 285) return 'blue'; return H < 325 ? 'purple' : 'pink';
}
// { pink: ['#e9a7bf', …] } เฉพาะสีที่มีขายอยู่
export function tones(db) {
  const out = {}; for (const { hex } of db.all('SELECT DISTINCT v.hex FROM variants v JOIN products p ON p.id = v.product_id WHERE v.active = 1 AND p.active = 1')) if (/^#[0-9a-f]{6}$/i.test(hex)) (out[toneOf(hex)] ??= []).push(hex);
  return out;
}

export const styles = (db) => db.all(`SELECT t.tag, COUNT(*) n FROM product_tags t JOIN products p ON p.id = t.product_id WHERE p.active = 1 GROUP BY t.tag ORDER BY n DESC, t.tag`);
// แฟลชเซลที่กำลังขาย ตัวที่จบก่อนขึ้นก่อน พร้อมจำนวนที่ขายได้ตั้งแต่เริ่ม
const DEAL_SOLD = "(SELECT COALESCE(SUM(i.qty), 0) FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.product_id = p.id AND o.status NOT IN ('cancelled', 'pending') AND o.created_at >= ? AND o.created_at < ?)";
export function liveDeal(db, now = Date.now()) {
  const d = db.get('SELECT d.* FROM deals d WHERE d.starts_at <= ? AND d.ends_at > ? AND EXISTS (SELECT 1 FROM goods p WHERE p.deal_id = d.id AND p.active = 1) ORDER BY d.ends_at, d.id LIMIT 1', now, now);
  return d && { ...d, items: db.all(`SELECT ${COLS}, ${DEAL_SOLD} deal_sold FROM goods p WHERE p.deal_id = ? AND p.active = 1 ORDER BY stock = 0, p.featured DESC, p.id`, d.starts_at, d.ends_at, d.id) };
}
export const FITS = { small: 'เล็กกว่าที่คิด', true: 'พอดีตัว', large: 'ใหญ่กว่าที่คิด' };
