// หน้าร้าน แยกไฟล์ตามหน้าที่ลูกค้าเห็น
import home from './shop/home.js';
import list from './shop/list.js';
import product from './shop/product.js';
import cart from './shop/cart.js';
import coupons from './shop/coupons.js';
import looks from './shop/looks.js';
import help from './shop/help.js';

export default function (r, db) { for (const part of [home, list, looks, product, cart, coupons, help]) part(r, db); }
