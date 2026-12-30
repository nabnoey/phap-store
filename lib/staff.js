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
