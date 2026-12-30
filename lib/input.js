// อ่านค่าจากฟอร์มและ URL ของหลังร้าน แล้วตรวจให้เรียบร้อยก่อนใช้
import { ShopError } from './store.js';
export const DAY = 864e5;
const TZ = 7 * 36e5;

// empty: ค่าที่ใช้เมื่อเว้นว่าง ('null' = ไม่มีค่า) ถ้าไม่ระบุแปลว่าต้องกรอก
export function int(s, name, { min = 0, max = 1e7, empty = null } = {}) {
  s = String(s).replace(/[\s,]/g, '');
  if (s === '') { if (empty !== null) return empty === 'null' ? null : empty; throw new ShopError(`กรอก${name}`); }
  const n = /^\d+$/.test(s) ? Number(s) : NaN;
  if (!Number.isInteger(n) || n < min || n > max) throw new ShopError(`${name}ไม่ถูกต้อง`);
  return n;
}
export const like = (q) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;
export const ask = (c, k, max = 80) => (c.query.get(k) || '').trim().slice(0, max);
export const oneOf = (v, set, other = '') => (Object.hasOwn(set, v) ? v : other);
export const pageAt = (c, total, per) => { const pages = Math.max(1, Math.ceil(total / per)); return [Math.min(pages, Math.max(1, Number.parseInt(c.query.get('page'), 10) || 1)), pages]; };
// ลิงก์เดิมที่เปลี่ยนบางค่า ค่าว่างถูกตัดออกจาก URL
export const linker = (path, q) => (over = {}) => { const u = new URLSearchParams(Object.entries({ ...q, ...over }).filter(([, v]) => v !== '' && v != null)); return `${path}${u.size ? `?${u}` : ''}`; };

// วันตามเวลาไทย
export const dayStart = (ago = 0, now = Date.now()) => Math.floor((now + TZ) / DAY) * DAY - TZ - ago * DAY;
export const isoDay = (ms) => new Date(ms + TZ).toISOString().slice(0, 10);
// ช่องวันที่กับเวลา (datetime-local) อ่านและแสดงเป็นเวลาไทยเสมอ
export const isoMinute = (ms) => new Date(ms + TZ).toISOString().slice(0, 16);
export const fromMinute = (s) => (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s) ? Date.parse(`${s}:00+07:00`) : NaN);
export const fromIso = (s, end = false) => (/^\d{4}-\d\d-\d\d$/.test(s) ? Date.parse(`${s}T${end ? '23:59:59.999' : '00:00:00'}+07:00`) : NaN);
export const ago = (ms, now = Date.now()) => { const m = Math.max(0, Math.round((now - ms) / 6e4)); return m < 1 ? 'เมื่อครู่' : m < 60 ? `${m} นาทีที่แล้ว` : m < 1440 ? `${Math.round(m / 60)} ชั่วโมงที่แล้ว` : `${Math.round(m / 1440)} วันที่แล้ว`; };
