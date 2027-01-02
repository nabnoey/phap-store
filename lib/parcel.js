// เลขพัสดุจำลอง: ร้านเดโมไม่ได้ต่อกับบริษัทขนส่งจริง แต่ละเจ้าหน้าตาต่างกัน และเปลี่ยนแค่ตัวท้ายตามออเดอร์
const FORMS = [[/ไปรษณีย์/, 'TH', 58647], [/flash/i, 'FE', 76066], [/j\s*&\s*t/i, 'JT', 82013], [/kex|kerry/i, 'KEX', 41902]];
export const TRACKING = /^[A-Za-z0-9-]{4,40}$/;

export function mockTracking(carrier, id) {
  const [, head, base] = FORMS.find(([re]) => re.test(carrier)) || [null, (carrier.match(/[A-Za-z]/g) || ['P', 'S']).slice(0, 2).join('').toUpperCase(), 30500];
  return `${head}${base * 1000 + 100 + Number(id)}`;
}
export const mocksFor = (carriers, id) => Object.fromEntries(carriers.map((x) => [x, mockTracking(x, id)]));
export const isMock = (o) => o.tracking === mockTracking(o.carrier, o.id);
// ใบปะหน้าต้องมีเลขพัสดุก่อนส่ง จึงจองขนส่งและเลขไว้ตั้งแต่ตอนพิมพ์ ตอนแจ้งจัดส่งจะได้เลขเดียวกัน
export function bookParcel(db, o, carriers, { carrier = '', tracking = '' } = {}) {
  if (o.status !== 'processing') return o;
  const by = carriers.includes(carrier) ? carrier : o.carrier || carriers[0], code = TRACKING.test(tracking) ? tracking.toUpperCase() : (by === o.carrier && o.tracking) || mockTracking(by, o.id);
  const moved = by !== o.carrier || code !== o.tracking, redo = moved && Boolean(o.tracking);
  if (moved) db.run(`UPDATE orders SET carrier = ?, tracking = ?${redo ? ', printed_at = NULL, slip_at = NULL' : ''} WHERE id = ?`, by, code, o.id);
  return { ...o, carrier: by, tracking: code, ...(redo ? { printed_at: null, slip_at: null } : {}) };
}
