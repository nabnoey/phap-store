// รูปที่อัปโหลดจากหลังร้าน เก็บในฐานข้อมูล ชื่อไฟล์คือลายนิ้วมือของเนื้อรูป รูปเดียวกันจึงเก็บครั้งเดียว
import { createHash } from 'node:crypto';
import { sniffImage, ShopError } from './store.js';

export const okSrc = (s) => /^https:\/\/[^\s"'<>\\]{4,990}$/.test(s) || /^\/media\/[0-9a-f]{32}$/.test(s);
// อ่านไฟล์จากฟอร์มก่อนเปิดทรานแซกชัน แล้วค่อยเขียนด้วย keep() ข้างใน
export async function uploads(form, key, max = 8) {
  const files = form.getAll(key).filter((f) => typeof f === 'object' && f.size > 0);
  if (files.length > max) throw new ShopError(`แนบรูปได้ครั้งละไม่เกิน ${max} รูป`);
  return Promise.all(files.map(async (f) => {
    const data = Buffer.from(await f.arrayBuffer()), mime = sniffImage(data);
    if (!mime) throw new ShopError('ใช้ได้เฉพาะรูป JPG PNG หรือ WebP');
    return { id: createHash('sha256').update(data).digest('hex').slice(0, 32), mime, data };
  }));
}
export const keep = (db, f) => { db.run('INSERT OR IGNORE INTO media (id,mime,data,created_at) VALUES (?,?,?,?)', f.id, f.mime, f.data, Date.now()); return `/media/${f.id}`; };
// ลบรูปที่ไม่มีที่ไหนใช้แล้ว รูปในออเดอร์เก่ายังเก็บไว้
export const sweepMedia = (db) => db.run("DELETE FROM media WHERE NOT EXISTS (SELECT 1 FROM products WHERE image = '/media/' || media.id) AND NOT EXISTS (SELECT 1 FROM product_photos WHERE src = '/media/' || media.id) AND NOT EXISTS (SELECT 1 FROM order_items WHERE image = '/media/' || media.id) AND NOT EXISTS (SELECT 1 FROM settings WHERE value = '/media/' || media.id)").changes;
