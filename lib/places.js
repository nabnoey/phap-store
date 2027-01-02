// จังหวัด อำเภอ ตำบล และรหัสไปรษณีย์ทั้งประเทศ จาก github.com/kongvut/thai-province-data (MIT) ย่อเหลือเฉพาะชื่อกับรหัส
import fs from 'node:fs';

const LIST = JSON.parse(fs.readFileSync(new URL('../places.json', import.meta.url), 'utf8')), BY = new Map(LIST.map(([p, ds]) => [p, new Map(ds.map(([d, ss]) => [d, new Map(ss)]))]));
export const PROVINCES = ['กรุงเทพมหานคร', ...LIST.map(([p]) => p).filter((p) => p !== 'กรุงเทพมหานคร')];
// อำเภอทั้งจังหวัดพร้อมตำบลกับรหัส ส่งให้หน้าเว็บทีละจังหวัด
export const districtsOf = (province) => LIST.find(([p]) => p === province)?.[1] || [];
export const zipOf = (province, district, sub) => BY.get(province)?.get(district)?.get(sub) || null;
export function placeErrors({ province, district, sub }) {
  const p = BY.get(province), d = p?.get(district);
  return { ...(p ? {} : { province: 'เลือกจังหวัด' }), ...(p && !d ? { district: 'เลือกอำเภอหรือเขต' } : {}), ...(d?.has(sub) ? {} : { sub: 'เลือกตำบลหรือแขวง' }) };
}
// บรรทัดที่อยู่เต็มสำหรับออเดอร์และใบปะหน้า
export const fullLine = ({ line, sub, province }) => (sub ? `${line} ${province === 'กรุงเทพมหานคร' ? 'แขวง' : 'ต.'}${sub}` : line);
