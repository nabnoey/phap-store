// รูปจากหลังร้านและรูปกับวิดีโอในรีวิว เก็บในฐานข้อมูล ชื่อไฟล์คือลายนิ้วมือของเนื้อรูป รูปเดียวกันจึงเก็บครั้งเดียว
import { createHash } from 'node:crypto';
import { sniffImage, ShopError } from './store.js';

export const okSrc = (s) => /^https:\/\/[^\s"'<>\\]{4,990}$/.test(s) || /^\/media\/[0-9a-f]{32}$/.test(s);
const nameOf = (data) => createHash('sha256').update(data).digest('hex').slice(0, 32);
// อ่านไฟล์จากฟอร์มก่อนเปิดทรานแซกชัน แล้วค่อยเขียนด้วย keep() ข้างใน
export async function uploads(form, key, max = 8) {
  const files = form.getAll(key).filter((f) => typeof f === 'object' && f.size > 0);
  if (files.length > max) throw new ShopError(`แนบรูปได้ครั้งละไม่เกิน ${max} รูป`);
  return Promise.all(files.map(async (f) => {
    const data = Buffer.from(await f.arrayBuffer()), mime = sniffImage(data);
    if (!mime) throw new ShopError('ใช้ได้เฉพาะรูป JPG PNG หรือ WebP');
    return { id: nameOf(data), mime, data };
  }));
}
export const CLIP_MB = 25;
// ดูจากเนื้อไฟล์ ไม่เชื่อนามสกุล HEIC กับ AVIF ขึ้นต้นเหมือน MP4 แต่เป็นรูป
export function sniffVideo(b) {
  if (b.length > 4 && b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return 'video/webm';
  if (b.length < 12 || b.toString('latin1', 4, 8) !== 'ftyp') return null; const brand = b.toString('latin1', 8, 12);
  return /^(hei|hev|mif|msf|avi)/.test(brand) ? null : brand === 'qt  ' ? 'video/quicktime' : 'video/mp4';
}
export async function clips(form, key, max = 1) {
  const files = form.getAll(key).filter((f) => typeof f === 'object' && f.size > 0); if (files.length > max) throw new ShopError(`แนบวิดีโอได้ ${max} คลิป`);
  return Promise.all(files.map(async (f) => {
    if (f.size > CLIP_MB * 1024 * 1024) throw new ShopError(`วิดีโอใหญ่เกินไป ใช้ได้ไม่เกิน ${CLIP_MB} MB`); const data = Buffer.from(await f.arrayBuffer()), mime = sniffVideo(data); if (!mime) throw new ShopError('ใช้ได้เฉพาะวิดีโอ MP4 WebM หรือ MOV'); return { id: nameOf(data), mime, data };
  }));
}
export const keep = (db, f) => { db.run('INSERT OR IGNORE INTO media (id,mime,data,created_at) VALUES (?,?,?,?)', f.id, f.mime, f.data, Date.now()); return `/media/${f.id}`; };
// ลบรูปที่ไม่มีที่ไหนใช้แล้ว รูปในออเดอร์เก่ายังเก็บไว้
export const sweepMedia = (db) => db.run("DELETE FROM media WHERE NOT EXISTS (SELECT 1 FROM products WHERE image = '/media/' || media.id) AND NOT EXISTS (SELECT 1 FROM product_photos WHERE src = '/media/' || media.id) AND NOT EXISTS (SELECT 1 FROM order_items WHERE image = '/media/' || media.id) AND NOT EXISTS (SELECT 1 FROM settings WHERE value = '/media/' || media.id) AND NOT EXISTS (SELECT 1 FROM review_media WHERE media_id = media.id)").changes;
