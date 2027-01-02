// หน้าสต็อก: รับเข้า ตัดออก นับ และยอดต้องไม่ถูกเขียนทับ
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shop, addr, ledgerIsRight } from './helpers.js';

const x = shop(), { client, as, pick, put, order, stock, count } = x, SLUG = 'jogger-cargo';
const shelfOf = (text, id) => Number(new RegExp(`name="s${id}" value="(\\d+)"`).exec(text)[1]);

test('สต็อกไม่ถูกเขียนทับ เมื่อลูกค้าสั่งระหว่างที่แอดมินเปิดหน้าค้างไว้', async () => {
  const a = await as('admin'), v = pick(), p = x.db.get('SELECT * FROM products WHERE id = ?', v.product_id), start = v.stock, k = (n) => `v${v.id}_${n}`;
  await a.get(`/admin/products/${p.id}`); const shelf = shelfOf((await a.get(`/admin/stock?product=${p.id}`)).text, v.id); assert.ok(shelf >= start);
  const c = client(); await put(c, v, 2); await c.get('/checkout'); const n = (await c.post('/checkout', { email: 'guest@example.com', ...addr, ship: 'standard', method: 'cod' })).to.split('/')[2]; assert.equal(stock(v.id), start - 2);
  // แก้แค่คำอธิบาย แม้ฟอร์มจะส่งยอดสต็อกเดิมมาด้วยก็ต้องไม่มีผล
  await a.done(`/admin/products/${p.id}`, { name: p.name, slug: p.slug, category: p.category_id, price: p.price, description: 'แก้แค่คำอธิบาย', featured: 1, active: 1, [k('size')]: v.size, [k('color')]: v.color, [k('hex')]: v.hex, [k('sku')]: v.sku, [k('stock')]: start, [k('active')]: 1 });
  assert.equal(x.db.get('SELECT description d FROM products WHERE id = ?', p.id).d, 'แก้แค่คำอธิบาย'); assert.equal(stock(v.id), start - 2); assert.equal(x.db.get('SELECT image FROM products WHERE id = ?', p.id).image, p.image);
  // นับของบนชั้นขาดไป 1 ชิ้น โดยเปิดหน้าไว้ก่อนลูกค้าสั่ง 2 ชิ้น ของที่สั่งยังอยู่บนชั้นและต้องไม่กลับมาขายได้
  const counted = await a.done('/admin/stock?category=bottoms', { mode: 'count', [`q${v.id}`]: shelf - 1, [`s${v.id}`]: shelf }); assert.equal(counted.at, '/admin/stock?category=bottoms&mode=count'); assert.equal(stock(v.id), start - 3);
  assert.match(counted.text, /value="count" checked/, 'นับหมวดถัดไปต้องยังอยู่ในโหมดนับ'); assert.equal(shelfOf(counted.text, v.id), shelf - 1);
  // นับได้ 0 ทั้งที่มีของจองไว้ ต้องบอกให้จัดการออเดอร์ก่อน ไม่ใช่ติดลบ
  const late = await a.post('/admin/stock?category=bottoms', { mode: 'count', [`q${v.id}`]: 0, [`s${v.id}`]: shelf - 1 }); assert.equal(late.status, 422); assert.match(late.text, /น้อยกว่าที่ลูกค้าจองไว้/); assert.equal(stock(v.id), start - 3);
  // ส่งของออกหลังเปิดหน้านับ บอกไม่ได้ว่านับก่อนหรือหลังส่ง ต้องให้นับแถวนั้นใหม่ ไม่ใช่บันทึกว่าของหาย
  const y = x.db.get('SELECT * FROM variants WHERE product_id = ? AND id <> ? AND stock > 0', p.id, v.id); await a.get(`/admin/orders/${n}`); await a.done(`/admin/orders/${n}/status`, { to: 'shipped', tracking: 'TH123456789' }); assert.equal(order(n).status, 'shipped');
  const moved = await a.post('/admin/stock?category=bottoms', { mode: 'count', [`q${y.id}`]: 1, [`s${y.id}`]: shelfOf(counted.text, y.id), [`q${v.id}`]: shelf - 3, [`s${v.id}`]: shelf - 1 }); assert.equal(moved.status, 422); assert.match(moved.text, /ระหว่างที่นับ/); assert.equal(stock(v.id), start - 3); assert.equal(stock(y.id), y.stock, 'แถวอื่นก็ต้องยังไม่บันทึก');
  assert.match(moved.text, new RegExp(`name="q${y.id}" value="1"`), 'เลขที่นับแล้วของแถวอื่นต้องยังอยู่'); assert.match(moved.text, new RegExp(`name="q${v.id}" value=""`)); assert.equal(shelfOf(moved.text, v.id), shelf - 3);
  await a.done('/admin/stock', { mode: 'count', [`q${v.id}`]: shelf - 3, [`s${v.id}`]: shelf - 3 }); assert.equal(stock(v.id), start - 3, 'นับตรงแล้วยอดต้องเท่าเดิม');
});
test('รับเข้า ตัดออก กรอง ประวัติ และผิดแถวเดียวไม่บันทึกทั้งชุด', async () => {
  const a = await as('packer'), [v, w] = x.db.all('SELECT v.* FROM variants v JOIN products p ON p.id = v.product_id WHERE p.slug = ? AND v.stock > 5 ORDER BY v.id DESC LIMIT 2', SLUG);
  const send = (who, mode, q, note = '') => who.post('/admin/stock?category=bottoms', { mode, note, ...Object.fromEntries(Object.entries(q).map(([id, n]) => [`q${id}`, n])) }); await a.get('/admin/stock');
  assert.equal((await send(a, 'receive', { [v.id]: '1,000', [w.id]: 5 }, 'ใบส่งของ <7>')).to, '/admin/stock?category=bottoms'); assert.deepEqual([stock(v.id), stock(w.id)], [v.stock + 1000, w.stock + 5]);
  await send(a, 'loss', { [v.id]: 1000, [w.id]: 0 }); assert.deepEqual([stock(v.id), stock(w.id)], [v.stock, w.stock + 5]);
  const bad = await send(a, 'loss', { [v.id]: 1, [w.id]: 99999 }, 'กล่องเปียก'); assert.equal(bad.status, 422); assert.equal(stock(v.id), v.stock, 'แถวที่ถูกต้องก็ต้องยังไม่บันทึก');
  for (const re of [/เหลือไม่พอ/, new RegExp(`name="q${v.id}" value="1"`), /value="กล่องเปียก"/, /value="loss" checked/]) assert.match(bad.text, re);
  for (const n of ['-5', '1.5', 'abc', '1e3', '999999']) assert.equal((await send(a, 'receive', { [v.id]: n })).status, 422, n);
  for (const [mode, q] of [['receive', {}], ['constructor', { [v.id]: 1 }], ['order', { [v.id]: 1 }], ['receive', { 987654: 1 }]]) assert.equal((await send(a, mode, q)).status, 422, mode); assert.equal(stock(v.id), v.stock);
  const now = async (qs) => [...(await a.get(`/admin/stock?${qs}`)).text.matchAll(/data-now="(\d+)"/g)].map((m) => Number(m[1])), of = (t) => count(`variants v JOIN products p ON p.id = v.product_id WHERE ${t}`);
  assert.deepEqual((await now(`q=${v.sku}`)), [v.stock]); assert.equal((await now('q=%25')).length, 0); assert.deepEqual([...new Set(await now('status=out'))], [0]); assert.equal((await now('status=out')).length, of('v.stock = 0')); assert.ok((await now('status=low')).every((n) => n > 0 && n <= 3)); assert.equal((await now('status=low')).length, of('v.stock BETWEEN 1 AND 3'));
  const h = (await a.get(`/admin/stock/history?v=${v.id}`)).text; for (const re of [/ใบส่งของ &lt;7&gt;/, /เข้า 1,000 ชิ้น/, /ออก 1,000 ชิ้น/, /คนแพ็กทดลอง/]) assert.match(h, re);
  assert.equal((await a.get('/admin/stock/history?v=987654')).status, 404); assert.equal((await a.get('/admin/stock/history?reason=loss&q=%25')).status, 200);
  const cust = await as('customer'); await cust.get('/account'); assert.equal((await send(cust, 'receive', { [v.id]: 9 })).status, 403); assert.equal(stock(v.id), v.stock);
});
test('ไฟล์ CSV สต็อกมีครบทุกตัวเลือกและยอดตรง', async () => {
  const a = await as('packer'), r = await a.get('/admin/stock.csv'), rows = r.bytes.toString('utf8').trim().split('\r\n'); assert.equal(rows.length, count('variants') + 1); assert.match(r.headers.get('content-disposition'), /stock-\d{4}-\d\d-\d\d\.csv/);
  const v = pick(); assert.ok(rows.some((l) => l.includes(`,${v.sku},`) && l.includes(`,${v.stock},`)));
});
test('ประวัติสต็อกรวมแล้วเท่ากับยอดคงเหลือของทุกตัวเลือก', () => ledgerIsRight(x.db));

test('ตารางสต็อกมีช่องสถานะ ทุกแถวบอกสถานะตรงกับยอด', async () => {
  const a = await as('admin'), [v, w] = x.db.all('SELECT v.id FROM variants v JOIN products p ON p.id = v.product_id WHERE v.active = 1 AND p.active = 1 ORDER BY v.id LIMIT 2').map((k) => k.id), low = Number(x.db.get("SELECT value FROM settings WHERE key = 'low_stock'")?.value || 3); x.db.run('UPDATE variants SET stock = 0 WHERE id = ?', v); x.db.run('UPDATE variants SET stock = ? WHERE id = ?', low, w);
  const t = (await a.get('/admin/stock')).text, head = /<thead>[\s\S]*?<\/thead>/.exec(t)[0], cols = (h) => h.match(/<t[hd][ >]/g).length, rows = t.match(/<tr><td>[\s\S]*?<\/tr>/g); assert.match(head, /จองไว้<\/th><th class="stock__wide stock__state">สถานะ<\/th><th class="num">พร้อมขาย/); assert.ok(rows.length > 5 && rows.every((r) => cols(r) === cols(head)), 'จำนวนช่องตรงกับหัวตาราง'); assert.match(t, /colspan="10"/);
  for (const r of rows) { const n = Number(/data-now="(\d+)"/.exec(r)[1]), state = /stock__state"><span class="tag[^>]*>([^<]+)/.exec(r)[1]; if (state !== 'ปิดขาย') assert.equal(state, n === 0 ? 'หมด' : n <= low ? 'ใกล้หมด' : 'ปกติ'); }
});
