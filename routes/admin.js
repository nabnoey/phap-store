// หลังร้าน: ตรวจสิทธิ์ที่ประตูเดียว แล้วส่งต่อให้แต่ละส่วนใน routes/admin/
import { HttpError } from '../lib/http.js';
import { needUser } from './account.js';
import home from './admin/home.js';
import orders from './admin/orders.js';
import manual from './admin/manual.js';
import print from './admin/print.js';
import order from './admin/order.js';
import returns from './admin/returns.js';
import products from './admin/products.js';
import categories from './admin/categories.js';
import stock from './admin/stock.js';
import customers from './admin/customers.js';
import deals from './admin/deals.js';
import looks from './admin/looks.js';
import marketing from './admin/marketing.js';
import reports from './admin/reports.js';
import settings from './admin/settings.js';
import team from './admin/team.js';

const guard = (area) => (c) => {
  needUser(c); if (c.res.headersSent) return;
  if (!c.staff) throw new HttpError(403, 'หน้านี้สำหรับทีมงานของร้าน');
  if (!c.can(area)) throw new HttpError(403, 'หน้าที่ของคุณยังไม่รวมส่วนนี้ ขอสิทธิ์เพิ่มได้จากเจ้าของร้าน');
};
export default function (r, db) {
  const at = { get: (area, path, h) => r.get(path, guard(area), h), post: (area, path, h) => r.post(path, guard(area), h) };
  // หน้าที่มีชื่อตายตัว เช่น /admin/orders/new ต้องมาก่อน /admin/orders/:number
  for (const part of [home, orders, manual, print, order, returns, products, categories, stock, customers, looks, deals, marketing, reports, settings, team]) part(at, db);
}
