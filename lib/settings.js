// ค่าที่เจ้าของร้านแก้เองได้จากหน้า "ตั้งค่าร้าน" ทุกส่วนของระบบอ่านจากที่นี่ที่เดียว
export const DEFAULTS = {
  name: 'พับ', email: 'hello@example.com', phone: '0800000000', address: '99 ถนนตัวอย่าง ต.ตัวอย่าง อ.เมืองเชียงใหม่ จ.เชียงใหม่ 50000',
  open: true, closed_note: 'ร้านพักรับออเดอร์ชั่วคราว ดูสินค้าได้ตามปกติ',
  announce: '',  // เว้นว่าง = ไม่มีแถบบนสุด
  hero_title: 'น่ารักก็ได้\nเฟียสก็ดี', hero_lead: 'แมตช์มาให้แล้วทั้งชุด ตามที่เขากำลังแต่งกันตอนนี้', hero_image: '',
  banner: '',  // สินค้าบนแบนเนอร์ ไม่เกิน 4 ชิ้น เว้นว่าง = สินค้าแนะนำล่าสุด
  trends: '',  // สไตล์ที่โชว์หน้าแรก เว้นว่าง = สไตล์ที่มีของมากสุด
  hot_words: 'เสื้อคล้องคอ\nลูกไม้\nลายจุด\nลายทาง\nเบบี้ที\nโกโก้',
  standard_price: 45, standard_eta: '2 ถึง 4 วันทำการ', express_price: 90, express_eta: '1 ถึง 2 วันทำการ', free_from: 990,
  promptpay: true, card: true, transfer: true, cod: true, bank: 'ธนาคารจำลอง', bank_no: '000-0-00000-0', bank_name: 'ร้านพับ (เดโม)',
  low_stock: 3, pay_hours: 24, ship_days: 3, return_days: 7, carriers: 'ไปรษณีย์ไทย\nFlash Express\nJ&T Express\nKEX Express',
};
const cast = (key, v) => (typeof DEFAULTS[key] === 'number' ? Number(v) : typeof DEFAULTS[key] === 'boolean' ? v === '1' : v);
const cache = new WeakMap();

export function cfg(db) {
  let s = cache.get(db);
  if (!s) {
    s = { ...DEFAULTS };
    for (const { key, value } of db.all('SELECT key, value FROM settings')) if (Object.hasOwn(DEFAULTS, key)) s[key] = cast(key, value);
    s.carrierList = s.carriers.split('\n').map((x) => x.trim()).filter(Boolean);
    cache.set(db, Object.freeze(s));
  }
  return s;
}
export function saveSettings(db, patch) {
  db.tx(() => {
    for (const [key, v] of Object.entries(patch)) {
      if (!Object.hasOwn(DEFAULTS, key) || typeof v !== typeof DEFAULTS[key]) throw new TypeError(`setting: ${key}`);
      db.run('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, typeof v === 'boolean' ? (v ? '1' : '0') : String(v));
    }
  });
  cache.delete(db);
}
