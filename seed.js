import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, backfillMoves } from './lib/db.js';
import { hashPassword, DAY } from './lib/auth.js';
import { saveSettings } from './lib/settings.js';
import { addDefaults } from './lib/looks.js';
import { mockTracking } from './lib/parcel.js';
import { CATS, PRODUCTS, STYLES, BANNER, TRENDS, SAYS, ONE } from './samples.js';
import { placeManual, placeOrder, moveOrder, moveStock, askReturn, answerReturn, closeReturn, refundOrder, returnable, refundValue, ShopError } from './lib/store.js';

const root = path.dirname(fileURLToPath(import.meta.url));
export const photos = JSON.parse(fs.readFileSync(path.join(root, 'photos.json'), 'utf8'));
const accounts = JSON.parse(fs.readFileSync(path.join(root, 'demo-accounts.json'), 'utf8'));

// ภาพที่สองคือภาพเดียวกันขยายเข้าไปใกล้ขึ้น ให้เห็นเนื้อผ้า ตัวเลขคือจุดที่ซูม
const closer = (src, z = 1.9) => src.replace(/fp-z=([\d.]+)/, (_, n) => `fp-z=${Math.min(3.4, Number(n) * z).toFixed(2)}`);

// ลูกค้าสมมติ นามสกุล "ตัวอย่าง" ทุกคน เพื่อไม่ให้ปนกับลูกค้าจริง
const PEOPLE = [
  ['มะลิ', '12/3 ซอยตัวอย่าง 4 แขวงตัวอย่าง', 'บางนา', 'กรุงเทพมหานคร', '10260'], ['ใบเตย', '88 หมู่ 5 ต.ตัวอย่าง', 'เมืองเชียงใหม่', 'เชียงใหม่', '50000'],
  ['น้ำผึ้ง', '45 ถนนตัวอย่าง ต.ตัวอย่าง', 'เมืองขอนแก่น', 'ขอนแก่น', '40000'], ['ฝ้าย', '9 หอพักตัวอย่าง ห้อง 204', 'ปากเกร็ด', 'นนทบุรี', '11120'],
  ['ข้าวหอม', '301 คอนโดตัวอย่าง ชั้น 7', 'ศรีราชา', 'ชลบุรี', '20110'], ['พลอย', '27/8 ซอยตัวอย่าง ต.ตัวอย่าง', 'หาดใหญ่', 'สงขลา', '90110'],
  ['ต้นกล้า', '5 หมู่บ้านตัวอย่าง', 'เมืองนครราชสีมา', 'นครราชสีมา', '30000'], ['เนย', '66 ถนนตัวอย่าง', 'เมืองภูเก็ต', 'ภูเก็ต', '83000'],
  ['อันนา', '19 ตึกตัวอย่าง ชั้น 3', 'ห้วยขวาง', 'กรุงเทพมหานคร', '10310'], ['พิมพ์', '102 หมู่ 2 ต.ตัวอย่าง', 'เมืองลำปาง', 'ลำปาง', '52000'],
];
const parcel = (o, i) => { const carrier = ['ไปรษณีย์ไทย', 'Flash Express', 'J&T Express', 'KEX Express'][i % 4]; return { carrier, tracking: mockTracking(carrier, o.id) }; };
const MEMBERS = 7, DEMO = 9;  // คนสุดท้ายคือบัญชีลูกค้าทดลอง คนที่เหลือสั่งแบบไม่สมัครสมาชิก

export async function seed(db) {
  const now = Date.now(), H = 36e5;
  const pass = Object.fromEntries(await Promise.all(['admin', 'manager', 'packer', 'customer'].map(async (k) => [k, await hashPassword(accounts[k].password)])));
  const ids = {};
  db.tx(() => {
    const user = (email, name, pw, role = 'customer', ago = 0) => Number(db.run('INSERT INTO users (email,name,phone,pass,role,created_at) VALUES (?,?,?,?,?,?)', email, name, '0800000000', pw, role, now - ago * DAY).lastInsertRowid);
    ids.owner = user(accounts.admin.email, accounts.admin.name, pass.admin, 'admin', 90);
    ids.customer = user(accounts.customer.email, accounts.customer.name, pass.customer, 'customer', 66);
    ids.manager = user(accounts.manager.email, accounts.manager.name, pass.manager, 'admin', 80);
    ids.packer = user(accounts.packer.email, accounts.packer.name, pass.packer, 'admin', 45);
    for (const role of ['owner', 'manager', 'packer']) db.run('INSERT INTO staff (user_id,role) VALUES (?,?)', ids[role], role);
    // ลูกค้าตัวอย่างไม่มีรหัสผ่าน จึงเข้าสู่ระบบไม่ได้
    PEOPLE.slice(0, MEMBERS).forEach(([name], i) => { ids[`p${i}`] = user(`sample${i + 1}@example.com`, `${name} ตัวอย่าง`, '', 'customer', 70 - i * 8); });
    db.run("INSERT INTO addresses (user_id,name,phone,line,district,province,postcode,is_default) VALUES (?,?,'0800000000',?,?,?,?,1)", ids.customer, accounts.customer.name, ...PEOPLE[DEMO].slice(1));
    CATS.forEach(([slug, name, role, kids], i) => { const id = Number(db.run('INSERT INTO categories (slug,name,role,sort) VALUES (?,?,?,?)', slug, name, role, i).lastInsertRowid); kids.forEach(([ks, kn, kr = ''], n) => db.run('INSERT INTO categories (slug,name,role,sort,parent_id) VALUES (?,?,?,?,?)', ks, kn, kr, n, id)); });
    PRODUCTS.forEach(([slug, name, cat, price, compare, cost, key, sizes, colors, material, care, desc, feat, second], n) => {
      const p = photos[key];
      const id = Number(db.run(`INSERT INTO products (slug,name,category_id,price,compare_at,cost,description,material,care,image,credit,credit_url,featured,created_at)
        VALUES (?,?,(SELECT id FROM categories WHERE slug=?),?,?,?,?,?,?,?,?,?,?,?)`, slug, name, cat, price, compare, cost, desc, material, care, p.src, p.by, p.page, feat, now - (n < 16 ? 4 + n / 2 : 62) * DAY - n * H).lastInsertRowid);
      db.run('INSERT INTO product_photos (product_id,src,sort) VALUES (?,?,0)', id, second ? photos[second].src : closer(p.src));
      for (const [tag, list] of Object.entries(STYLES)) if (list.includes(slug)) db.run('INSERT INTO product_tags VALUES (?,?)', id, tag);
      colors.forEach(([color, hex], ci) => sizes.forEach((size, si) => {
        const k = (n * 7 + ci * 5 + si * 3) % 13;
        db.run('INSERT INTO variants (product_id,size,color,hex,sku,stock) VALUES (?,?,?,?,?,?)', id, size, color, hex, `P${String(id).padStart(3, '0')}-${ci + 1}${String(si + 1).padStart(2, '0')}`, (sizes === ONE ? 26 : 9) + k * 2);
      }));
    });
    db.run("INSERT INTO coupons (code,type,value,min_total,shown) VALUES ('PHAP10','percent',10,600,1)");
    db.run("INSERT INTO coupons (code,type,value,min_total,max_uses,once,shown) VALUES ('WELCOME50','fixed',50,300,100,1,1)");
    db.run("INSERT INTO coupons (code,type,value,shown) VALUES ('FREESHIP','shipping',0,1)");
  });
  saveSettings(db, { banner: BANNER.join(','), trends: TRENDS.join(',') }); db.tx(() => addDefaults(db, now));

  // ออเดอร์ตัวอย่าง 60 วันย้อนหลัง สร้างผ่านกติกาเดียวกับหน้าร้าน แล้วค่อยย้อนวันที่
  let r = 20261230; const rnd = (n) => { r = (r + 0x6d2b79f5) | 0; let t = Math.imul(r ^ (r >>> 15), 1 | r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
  const slip = fs.readFileSync(path.join(root, 'seed-slip.png')), made = [];
  const plan = []; for (let day = 59; day >= 0; day--) for (let k = (day < 30 ? 1 + rnd(2) : rnd(3)) + (day % 7 === 3 ? 1 : 0); k > 0; k--) plan.push(day);
  // ออเดอร์ท้ายสุดค้างอยู่คนละขั้น หน้า “งานวันนี้” จะได้มีงานครบทุกแบบ (นับจากใหม่สุด)
  const queue = ['pending', 'processing', 'review', 'review', 'processing', 'shipped', 'processing', 'shipped', 'processing', 'shipped', 'processing'];
  const lately = plan.length - 1 - queue.indexOf('shipped'); // ออเดอร์ของลูกค้าทดลองที่เพิ่งได้รับ ไว้ลองขอคืนสินค้าและเขียนรีวิว
  // ย้อนวันที่ของออเดอร์และทุกขั้นตอน เลขออเดอร์ขึ้นต้นด้วยวันที่สั่ง
  const backdate = (o, at, step) => {
    const number = `PH${new Date(at + 7 * H).toISOString().slice(2, 10).replaceAll('-', '')}${o.number.slice(8)}`; db.run('UPDATE orders SET created_at = ?, number = ? WHERE id = ?', at, number, o.id);
    let t = at; for (const [k, e] of db.all('SELECT id, status FROM order_events WHERE order_id = ? ORDER BY id', o.id).entries()) { if (k) t += step[e.status]; db.run('UPDATE order_events SET at = ? WHERE id = ?', Math.min(t, now - (9 - k) * 6e4), e.id); if (e.status === 'review') db.run('UPDATE slips SET at = ? WHERE order_id = ?', t, o.id); }
    return number;
  };
  for (const [i, day] of plan.entries()) {
    const n = i === lately ? DEMO : rnd(3) ? rnd(PEOPLE.length) : rnd(4), [name, line, district, province, postcode] = PEOPLE[n], email = n === DEMO ? accounts.customer.email : n < MEMBERS ? `sample${n + 1}@example.com` : `guest${n + 1}@example.com`;
    const lost = i % 17 === 9 && day > 9, due = queue[plan.length - 1 - i] || (day > 5 ? 'delivered' : 'shipped'), to = lost ? 'cancelled' : n === DEMO && due === 'shipped' ? 'delivered' : due;
    const method = to === 'pending' ? 'promptpay' : to === 'review' ? 'transfer' : ['promptpay', 'promptpay', 'cod', 'transfer', 'card'][rnd(5)], stock = db.all('SELECT v.id FROM variants v JOIN products p ON p.id = v.product_id WHERE v.stock >= 4 AND p.created_at < ? ORDER BY p.featured DESC, v.id', now - day * DAY);
    const lines = [...new Map(Array.from({ length: 1 + rnd(3) }, () => { const id = stock[Math.min(rnd(stock.length), rnd(stock.length))].id; return [id, { variantId: id, qty: rnd(6) ? 1 : 2 }]; })).values()];
    const place = (coupon) => { const shipMethod = rnd(5) ? 'standard' : 'express', channel = ['web', 'web', 'web', 'line', 'instagram'][rnd(5)]; return placeManual(db, { lines, coupon, userId: n === DEMO ? ids.customer : n < MEMBERS ? ids[`p${n}`] : null, email, shipMethod, method, channel, by: channel === 'web' ? null : ids.manager, address: { name: n === DEMO ? accounts.customer.name : `${name} ตัวอย่าง`, phone: '0800000000', line, district, province, postcode } }); };
    // บางคนใช้โค้ด ถ้ายอดไม่ถึงเงื่อนไขก็สั่งแบบไม่ใช้โค้ด
    let o; try { o = place(['PHAP10', 'PHAP10', 'FREESHIP', 'WELCOME50'][rnd(9)]); } catch (e) { if (!(e instanceof ShopError)) throw e; o = place(); }
    if (method !== 'cod' && !['pending', 'review', 'cancelled'].includes(to)) moveOrder(db, o.id, 'processing', { note: 'ชำระเงินแล้ว', last4: method === 'card' ? '4242' : undefined, userId: method === 'transfer' ? ids.manager : null });
    if (to === 'review') { db.run("INSERT INTO slips VALUES (?,'image/png',?,?)", o.id, slip, now - 2 * H); moveOrder(db, o.id, 'review', { note: 'แนบสลิปแล้ว' }); }
    if (to === 'shipped' || to === 'delivered') moveOrder(db, o.id, 'shipped', { ...parcel(o, i), userId: ids.packer });
    if (to === 'delivered') moveOrder(db, o.id, 'delivered');
    if (to === 'cancelled') moveOrder(db, o.id, 'cancelled', { note: 'ลูกค้ายกเลิก' });
    const at = Math.min(now - day * DAY - (1 + rnd(9)) * H - rnd(60) * 6e4, now - (12 + i % 7) * 6e4), step = { processing: 0.6 * H, review: 0.4 * H, shipped: 22 * H, delivered: 40 * H, cancelled: 3 * H };
    const number = backdate(o, at, step);
    made.push({ id: o.id, number, day, to, n });
  }
  // วันที่ของออเดอร์ตัวอย่างถูกย้อนไปแล้ว จึงสร้างประวัติสต็อกใหม่ให้ตรงกับวันนั้น
  db.run('DELETE FROM stock_moves'); backfillMoves(db);

  // งานประจำวันของร้าน: ของเข้า ของเสีย โน้ต ป้าย คำขอคืน และรีวิว
  const v = (slug, n = 0) => db.get('SELECT v.id FROM variants v JOIN products p ON p.id = v.product_id WHERE p.slug = ? ORDER BY v.id LIMIT 1 OFFSET ?', slug, n).id;
  const empty = (id, left) => { const s = db.get('SELECT stock FROM variants WHERE id = ?', id).stock; if (s > left) moveStock(db, id, left - s, 'loss', { note: 'ย้ายไปขายหน้าร้าน', userId: ids.manager }); };
  db.tx(() => {
    for (const [slug, n, left] of [['cowboy-boots', 1, 2], ['cowboy-boots', 2, 0], ['white-baby-tee', 1, 3], ['bow-flats', 2, 1], ['big-white-bow', 0, 0], ['varsity-jacket', 0, 2]]) empty(v(slug, n), left);
    for (const [slug, n, q] of [['jasmine-garland', 0, 20], ['jogger-cargo', 1, 8], ['white-baby-tee', 2, 12]]) moveStock(db, v(slug, n), q, 'receive', { note: 'ใบส่งของ SP-018', userId: ids.packer });
    moveStock(db, v('lace-socks'), -1, 'loss', { note: 'ขอบลุ่ย', userId: ids.packer });
  });
  const done = made.filter((o) => o.to === 'delivered'), recent = done.filter((o) => o.day <= 9 && o.n !== DEMO).slice(-4), pack = made.filter((o) => o.to === 'processing');
  const ask = (o, reason, note) => { const all = returnable(db, o.id).filter((x) => x.rest > 0), i = (reason === 'size' && all.find((x) => !x.size.startsWith('ฟรี'))) || all[0]; return { id: askReturn(db, o.id, { items: [{ id: i.id, qty: 1 }], reason, note }), item: i }; };
  const stories = [['size', 'ลองแล้วไม่พอดี อยากเปลี่ยนไซซ์'], ['damaged', 'มีรอยด้ายหลุดตรงตะเข็บ ประมาณ 2 ซม.'], ['wrong', 'สีไม่ตรงกับที่สั่ง'], ['mind', '']];
  recent.forEach((o, i) => {
    const a = ask(o, ...stories[i]); if (i === 2) answerReturn(db, a.id, 'approved', { reply: 'ส่งกลับมาได้เลยค่ะ ร้านออกค่าส่งให้', userId: ids.manager });
    if (i === 3) closeReturn(db, a.id, { amount: refundValue(db.get('SELECT * FROM orders WHERE id = ?', o.id), a.item.price), restock: [a.item.id], userId: ids.manager });
    db.run('UPDATE returns SET created_at = ? WHERE id = ?', now - (30 - i * 6) * H, a.id);
  });
  const old = done.find((o) => o.day < 25 && db.get('SELECT total FROM orders WHERE id = ?', o.id).total > 300);
  if (old) refundOrder(db, old.id, { amount: 50, reason: 'damaged', note: 'ชดเชยกล่องบุบ', userId: ids.manager });
  const note = (o, who, body, ago) => o && db.run('INSERT INTO order_notes (order_id,user_id,body,at) VALUES (?,?,?,?)', o.id, who, body, now - ago * H);
  const tag = (o, t) => o && db.run('INSERT OR IGNORE INTO order_tags VALUES (?,?)', o.id, t);
  note(pack[0], ids.manager, 'ลูกค้าขอห่อเป็นของขวัญ ไม่ต้องใส่ใบเสร็จ', 5); tag(pack[0], 'ห่อของขวัญ'); note(pack[1], ids.packer, 'รอไซซ์ M จากหน้าร้าน พรุ่งนี้ส่ง', 3); tag(pack[1], 'รอของ'); tag(pack[2], 'ห่อของขวัญ');
  if (pack[0]) db.run("UPDATE orders SET note = 'ฝากเขียนการ์ดว่า สุขสันต์วันเกิดนะ' WHERE id = ?", pack[0].id);
  if (pack[1]) db.run('UPDATE orders SET printed_at = ? WHERE id = ?', now - 2 * H, pack[1].id);
  db.run("INSERT INTO customer_notes VALUES ('sample1@example.com','ชอบสีเขียว ใส่ไซซ์ S ส่งก่อนบ่ายสองจะสะดวกที่สุด',?)", now - 9 * DAY);
  const says = structuredClone(SAYS); let nth = 0;
  for (const o of done.filter((x) => x.n < MEMBERS).reverse()) for (const i of db.all('SELECT i.product_id, m.slug FROM order_items i JOIN products p ON p.id = i.product_id JOIN categories k ON k.id = p.category_id JOIN categories m ON m.id = COALESCE(k.parent_id, k.id) WHERE i.order_id = ? ORDER BY i.id', o.id)) {
    if (!says[i.slug].length || db.get('SELECT 1 x FROM reviews WHERE product_id = ? AND user_id = ?', i.product_id, ids[`p${o.n}`])) continue;
    const [stars, fit, body] = says[i.slug].shift(), replied = nth % 3 === 1; nth += 1;
    db.run('INSERT INTO reviews (product_id,user_id,rating,fit,body,created_at,reply,replied_at) VALUES (?,?,?,?,?,?,?,?)', i.product_id, ids[`p${o.n}`], stars, fit, `(รีวิวตัวอย่าง) ${body}`, now - nth * 31 * H, replied ? (stars > 3 ? 'ขอบคุณค่ะ ดีใจที่เล่าให้ฟังนะคะ' : 'ขอโทษด้วยนะคะ ทักร้านมาได้เลย แลกไซซ์ให้ค่ะ') : '', replied ? now - (nth * 31 - 5) * H : null);
  }
  // แฟลชเซลสร้างหลังออเดอร์ตัวอย่าง ราคาของออเดอร์เก่าจะได้เป็นราคาปกติ
  const deal = (name, percent, from, to, slugs) => { const id = Number(db.run('INSERT INTO deals (name,percent,starts_at,ends_at,created_at) VALUES (?,?,?,?,?)', name, percent, now + from * H, now + to * H, now - 40 * H).lastInsertRowid); for (const x of slugs) db.run('INSERT INTO deal_items SELECT ?, id FROM products WHERE slug = ?', id, x); };
  deal('แฟลชเซลส่งท้ายปี', 25, -30, 54, ['bow-flats', 'varsity-jacket', 'denim-jorts', 'satin-scrunchies', 'y2k-buckle-bag', 'honey-stripe-tee']);
  // สี่ออเดอร์ที่ซื้อในช่วงดีล ใช้ราคาดีลผ่านตะกร้าจริง
  for (const [k, slugs] of [['satin-scrunchies', 'bow-flats'], ['denim-jorts'], ['satin-scrunchies', 'honey-stripe-tee'], ['y2k-buckle-bag', 'satin-scrunchies']].entries()) {
    const [name, line, district, province, postcode] = PEOPLE[k], o = placeManual(db, { lines: slugs.map((x, n) => { const all = db.all('SELECT v.id FROM variants v JOIN products p ON p.id = v.product_id WHERE p.slug = ? AND v.stock > 3 ORDER BY v.id', x); return { variantId: all[(k + n) % all.length].id, qty: 1 }; }), userId: ids[`p${k}`], email: `sample${k + 1}@example.com`, shipMethod: 'standard', method: 'promptpay', channel: 'web', by: null, address: { name: `${name} ตัวอย่าง`, phone: '0800000000', line, district, province, postcode } });
    moveOrder(db, o.id, 'processing', { note: 'ชำระเงินแล้ว' }); moveOrder(db, o.id, 'shipped', { ...parcel(o, k), userId: ids.packer }); const at = now - (28 - k * 1.7) * H; backdate(o, at, { processing: 0.4 * H, shipped: 9 * H }); db.run('UPDATE stock_moves SET created_at = ? WHERE order_id = ?', at, o.id);
  }
  deal('ดีลต้อนรับเปิดเทอม', 20, 96, 168, ['white-crop-shirt', 'brown-plaid-mini', 'satchel', 'heeled-loafers']);
  const act = (who, action, target, href, ago) => db.run('INSERT INTO activity (user_id,action,target,href,at) VALUES (?,?,?,?,?)', who, action, target, href, now - ago * H);
  act(ids.packer, 'รับของเข้า', '3 ตัวเลือก +40 ชิ้น', '/admin/stock/history?reason=receive', 30);
  for (const o of made.filter((x) => x.to === 'shipped').slice(-3)) act(ids.packer, 'แจ้งจัดส่ง', o.number, `/admin/orders/${o.number}`, 20);
  if (old) act(ids.manager, 'คืนเงิน ฿50', old.number, `/admin/orders/${old.number}`, 8);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = path.join(root, 'data', 'shop.db');
  if (process.argv.includes('--reset')) for (const s of ['', '-wal', '-shm']) fs.rmSync(file + s, { force: true });
  const db = openDb(file);
  if (db.get('SELECT COUNT(*) n FROM products').n) console.log('มีข้อมูลอยู่แล้ว ใช้ npm run reset ถ้าต้องการเริ่มใหม่');
  else { await seed(db); console.log('สร้างข้อมูลตัวอย่างแล้ว'); }
  db.close();
}
