// ใครทำอะไรในหลังร้านได้บ้าง เจ้าของร้านทำได้ทุกอย่าง
export const ROLES = {
  owner: ['เจ้าของร้าน', 'ทำได้ทุกอย่าง รวมถึงตั้งค่าร้านและดูแลทีม'],
  manager: ['ผู้จัดการ', 'ทำได้ทุกอย่าง ยกเว้นตั้งค่าร้านและดูแลทีม'],
  packer: ['คนแพ็กของ', 'ดูออเดอร์ พิมพ์ใบปะหน้า แจ้งเลขพัสดุ และดูแลสต็อก ไม่เห็นยอดขายรวม'],
};
// orders = ดูและส่งออเดอร์, money = ตรวจสลิป ยกเลิก คืนเงิน และเปิดออเดอร์เอง
const AREAS = {
  manager: ['orders', 'money', 'stock', 'products', 'customers', 'marketing', 'reports'],
  packer: ['orders', 'stock'],
};
export const allowed = (role, area) => role === 'owner' || (Object.hasOwn(AREAS, role) && AREAS[role].includes(area));
// ผู้ดูแลที่ยังไม่ได้กำหนดหน้าที่ คือเจ้าของร้าน
export const roleOf = (db, user) => (user?.role === 'admin' ? db.get('SELECT role FROM staff WHERE user_id = ?', user.id)?.role || 'owner' : null);

// เข้าสู่ระบบแล้วไปไหน: ทีมงานไปหลังร้าน ลูกค้าอยู่หน้าร้าน กลับไปหน้าที่ค้างไว้เฉพาะหน้าที่คนนั้นเปิดได้
const AREA_OF = { orders: 'orders', search: 'orders', returns: 'money', stock: 'stock', products: 'products', categories: 'products', customers: 'customers', coupons: 'marketing', deals: 'marketing', looks: 'marketing', reviews: 'marketing', reports: 'reports', settings: 'settings', team: 'team', log: 'team' };
export function landing(role, want) {
  const [, top, part] = new URL(want, 'http://shop').pathname.split('/'), office = top === 'admin';
  if (!role) return office ? '/' : want;
  return office && (!part || allowed(role, AREA_OF[part])) ? want : '/admin';
}
