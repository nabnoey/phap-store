// รีวิว: คนที่ได้รับสินค้าแล้วเท่านั้น สินค้าละครั้ง แก้ได้อีกครั้งเดียว ใส่ดาว คอมเมนต์ รูป หรือวิดีโอ อย่างไหนก็ได้อย่างน้อยหนึ่งอย่าง
import { FITS } from './catalog.js';
import { keep, sweepMedia } from './media.js';
import { ShopError } from './store.js';

export const SAY_MAX = 300, PICS_MAX = 5, EDITS_MAX = 1;
export const mayReview = (db, userId, productId) => Boolean(userId && db.get("SELECT 1 x FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.user_id = ? AND i.product_id = ? AND o.status = 'delivered'", userId, productId));
export const reviewBy = (db, userId, productId) => (userId ? db.get('SELECT * FROM reviews WHERE product_id = ? AND user_id = ?', productId, userId) : undefined);
// รูปและวิดีโอของแต่ละรีวิว เรียงตามที่แนบ
export const shotsOf = (db, ids) => Map.groupBy(ids.length ? db.all(`SELECT x.review_id, x.media_id id, m.mime FROM review_media x JOIN media m ON m.id = x.media_id WHERE x.review_id IN (${ids.map(() => '?').join(',')}) ORDER BY x.sort`, ...ids) : [], (x) => x.review_id);
export const isClip = (x) => x.mime.startsWith('video/');

// pics และ clips อ่านจากฟอร์มมาแล้ว drop คือของเดิมที่เจ้าของรีวิวเอาออกตอนแก้ไข
export function saveReview(db, { userId, productId, rating = '', fit = '', body = '', pics = [], clips = [], drop = [], now = Date.now() }) {
  const text = body.replace(/\r\n?/g, '\n').trim(), stars = rating === '' ? null : Number(rating);
  if (stars !== null && ![1, 2, 3, 4, 5].includes(stars)) throw new ShopError('ให้ดาวได้ 1 ถึง 5 ดวง');
  if (text.length > SAY_MAX) throw new ShopError(`คอมเมนต์ได้ไม่เกิน ${SAY_MAX} ตัวอักษร ตอนนี้ ${text.length}`);
  return db.tx(() => {
    const old = reviewBy(db, userId, productId); if (old && old.edits >= EDITS_MAX) throw new ShopError('รีวิวนี้แก้ไขไปแล้ว 1 ครั้ง แก้อีกไม่ได้');
    const left = (old && shotsOf(db, [old.id]).get(old.id) || []).filter((x) => !drop.includes(x.id)), fresh = [...pics, ...clips].filter((x) => !left.some((y) => y.id === x.id)), all = [...left, ...fresh];
    if (all.filter((x) => !isClip(x)).length > PICS_MAX) throw new ShopError(`แนบรูปได้ไม่เกิน ${PICS_MAX} รูป`); if (all.filter(isClip).length > 1) throw new ShopError('แนบวิดีโอได้ 1 คลิป เอาคลิปเดิมออกก่อน');
    if (!stars && !text && !all.length) throw new ShopError('ใส่อย่างน้อยหนึ่งอย่าง ดาว คอมเมนต์ รูป หรือวิดีโอ');
    const size = Object.hasOwn(FITS, fit) ? fit : '', id = old ? old.id : Number(db.run('INSERT INTO reviews (product_id,user_id,rating,fit,body,created_at) VALUES (?,?,?,?,?,?)', productId, userId, stars, size, text, now).lastInsertRowid);
    if (old) db.run('UPDATE reviews SET rating = ?, fit = ?, body = ?, edits = edits + 1 WHERE id = ?', stars, size, text, id);
    for (const x of fresh) keep(db, x); db.run('DELETE FROM review_media WHERE review_id = ?', id); all.forEach((x, i) => db.run('INSERT INTO review_media VALUES (?,?,?)', id, x.id, i)); if (old) sweepMedia(db);
    return id;
  });
}
