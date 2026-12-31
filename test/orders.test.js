// หลังร้านฝั่งออเดอร์: ใครเข้าอะไรได้ ตรวจสลิป แจ้งพัสดุ คืนเงิน เปิดออเดอร์เอง รายงาน และค้นหา
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shop, addr, png, ledgerIsRight } from './helpers.js';

const x = shop(), { client, as, pick, buy, order, stock, count, deliver } = x;
const PAGES = { orders: ['', '/orders', '/orders?stage=processing&late=1', '/orders/ship', '/search?q=%E0%B8%AE'], stock: ['/stock', '/stock/history', '/stock.csv'], money: ['/orders/new', '/orders.csv', '/returns'], products: ['/products', '/products/1', '/products/new', '/products.csv', '/categories'], customers: ['/customers', '/customers.csv', '/customers/view?email=customer@example.com'], marketing: ['/coupons', '/reviews?show=all'], reports: ['/reports', '/reports?from=2026-01-01&to=2026-01-31', '/reports.csv?kind=products'], settings: ['/settings', '/settings?tab=home', '/settings?tab=shipping', '/settings?tab=payment', '/settings?tab=rules'], team: ['/team', '/log'] };

test('สิทธิ์: เปิดได้เฉพาะหน้าที่ของตัวเอง ส่งฟอร์มตรงๆ ก็ไม่ผ่าน และเมนูไม่โชว์สิ่งที่เข้าไม่ได้', async () => {
  const can = { admin: Object.keys(PAGES), manager: ['orders', 'stock', 'money', 'products', 'customers', 'marketing', 'reports'], packer: ['orders', 'stock'], customer: [] }, g = client();
  const POSTS = { money: ['/orders/new', '/returns/1/approve', '/returns/1/close'], products: ['/products/new', '/products/bulk', '/products/1/delete', '/categories'], customers: ['/customers/note'], marketing: ['/coupons', '/coupons/toggle', '/reviews/1'], settings: ['/settings?tab=rules', '/settings/backup'], team: ['/team', '/team/1'], stock: ['/stock'] };
  for (const l of Object.values(PAGES)) for (const p of l) assert.match((await g.get(`/admin${p}`)).to, /^\/login/, p);
  for (const [who, areas] of Object.entries(can)) {
    const c = await as(who); for (const [area, l] of Object.entries(PAGES)) for (const p of l) assert.equal((await c.get(`/admin${p}`)).status, areas.includes(area) ? 200 : 403, `${who} ${p}`);
    if (who === 'customer') await c.get('/account'); else { const home = (await c.get('/admin')).text; for (const area of ['products', 'customers', 'coupons', 'reports', 'settings', 'team']) assert.equal(home.includes(`href="/admin/${area}"`), areas.includes(area === 'coupons' ? 'marketing' : area), `เมนู ${area} ของ ${who}`); assert.equal(/฿[\d,]+<\/b><\/p>|ยอดขาย 7 วัน/.test(home), areas.includes('reports')); }
    for (const [area, l] of Object.entries(POSTS)) if (!areas.includes(area)) for (const p of l) assert.equal((await c.post(`/admin${p}`)).status, 403, `${who} ส่ง ${p}`);
  }
  const a = await as('admin'); await a.get('/admin'); assert.equal((await a.post('/admin/stock', { mode: 'receive', q1: 5 }, { csrf: 'x' })).status, 403, 'ไม่มีรหัส CSRF');
  const n = await buy(client()), k = await as('packer'); await k.get(`/admin/orders/${n}`); assert.equal((await k.post(`/admin/orders/${n}/status`, { to: 'cancelled' })).status, 403); assert.equal((await k.post(`/admin/orders/${n}/refund`, { amount: 1, reason: 'other' })).status, 403); assert.equal(order(n).status, 'processing');
});
test('ตรวจสลิป: ยืนยันแล้วไปใบถัดไป ตีกลับแล้วลูกค้าส่งใหม่ได้ และเปิดออเดอร์ที่ยังไม่จ่ายต้องบอกว่าได้เงินแล้ว', async () => {
  const c = client(), a = await as('manager'), slip = async () => { const n = await buy(c, 'transfer'); await c.post(`/order/${n}/slip`, { slip: png() }); return n; }, [n1, n2] = [await slip(), await slip()];
  const first = (await a.get('/admin/orders/next-slip')).to; assert.match(first, /\/admin\/orders\/PH/); await a.get(first); assert.notEqual((await a.done(`${first}/status`, { to: 'processing' })).at, first); assert.equal(order(first.split('/')[3]).payment, 'paid');
  await a.get(`/admin/orders/${n1}`); await a.done(`/admin/orders/${n1}/status`, { to: 'pending' }); assert.equal(order(n1).status, 'pending'); assert.match((await c.get(`/order/${n1}`)).text, /กรุณาส่งใหม่/); await c.post(`/order/${n1}/slip`, { slip: png() }); assert.equal(order(n1).status, 'review');
  await a.done(`/admin/orders/${n2}/status`, { to: 'processing' }); assert.equal(order(n2).status, 'processing'); const n3 = await buy(c, 'promptpay'); await a.post(`/admin/orders/${n3}/status`, { to: 'processing' }); assert.equal(order(n3).status, 'pending'); await a.done(`/admin/orders/${n3}/status`, { to: 'processing', paid: 1 }); assert.equal(order(n3).payment, 'paid');
});
test('โน้ต ป้าย และที่อยู่: โน้ตในทีมลูกค้าไม่เห็น ข้อความถึงลูกค้าเห็น และทุกอย่างไม่กลายเป็นโค้ด', async () => {
  const c = client(), n = await buy(c), a = await as('packer'), at = `/admin/orders/${n}`; await a.get(at);
  await a.done(`${at}/note`, { body: 'ลูกค้าเรื่องเยอะ<script>' }); await a.done(`${at}/note`, { to: 'customer', body: 'ส่งพรุ่งนี้นะคะ<b>' }); await a.done(`${at}/tags`, { add: 'ของขวัญ<i>' }); const t = (await a.get(at)).text; for (const re of [/เรื่องเยอะ&lt;script&gt;/, /ส่งพรุ่งนี้นะคะ&lt;b&gt;/, /ของขวัญ&lt;i&gt;/]) assert.match(t, re);
  const seen = (await c.get(`/order/${n}`)).text; assert.match(seen, /ส่งพรุ่งนี้นะคะ/); assert.doesNotMatch(seen, /เรื่องเยอะ|ของขวัญ/); assert.equal((await a.get(`/admin/orders?tag=${encodeURIComponent('ของขวัญ<i>')}`)).text.match(/data-pick/g).length, 1); await a.done(`${at}/tags`, { remove: 'ของขวัญ<i>' }); assert.equal(count('order_tags t JOIN orders o ON o.id = t.order_id WHERE o.number = ?', n), 0);
  assert.equal((await a.post(`${at}/address`, { ...addr, postcode: '1' })).status, 422); await a.done(`${at}/address`, { ...addr, line: '99 ถนนใหม่' }); assert.equal(order(n).line, '99 ถนนใหม่'); await a.done(`${at}/status`, { to: 'shipped', tracking: 'TH1' }); await a.post(`${at}/address`, addr); assert.equal(order(n).line, '99 ถนนใหม่', 'ส่งแล้วแก้ที่อยู่ไม่ได้');
});
test('ทีเดียวหลายออเดอร์: พิมพ์ แจ้งเลขพัสดุจาก Excel แถวผิดไม่ทำให้แถวถูกหาย', async () => {
  const c = client(), a = await as('packer'), ns = []; for (let i = 0; i < 3; i += 1) ns.push(await buy(c)); const [n1, n2, n3] = ns; await a.get('/admin/orders');
  const label = await a.done('/admin/orders/bulk', { do: 'label', n: ns }); assert.equal(label.text.match(/class="label"/g).length, 3); assert.ok(ns.every((n) => order(n).printed_at)); assert.equal((await a.done('/admin/orders/bulk', { do: 'slip', n: ns })).text.match(/class="slip"/g).length, 3); { const r = await a.post('/admin/orders/bulk', { do: 'pick', n: ns }); assert.match((await a.get(r.to)).text, /เลือกสิ่งที่จะทำกับออเดอร์/, 'ไม่มีใบหยิบของแล้ว'); }
  const page = await a.done('/admin/orders/bulk', { do: 'ship', n: ns }); assert.ok(ns.every((n) => page.text.includes(`name="t_${n}"`)));
  const r = await a.post('/admin/orders/ship', { n: ns, carrier: 'Flash Express', paste: `${n1}\tth111\r\n${n2.toLowerCase()}  TH222\r\nอะไรไม่รู้`, [`c_${n2}`]: 'KEX Express', [`t_${n3}`]: 'ผิด!' }); assert.equal(r.status, 422); assert.match(r.text, /แจ้งจัดส่งแล้ว 2 ออเดอร์/); assert.match(r.text, /value="ผิด!"/); assert.doesNotMatch(r.text, new RegExp(`name="t_${n1}"`));
  assert.deepEqual(ns.map((n) => [order(n).status, order(n).tracking, order(n).carrier]), [['shipped', 'TH111', 'Flash Express'], ['shipped', 'TH222', 'KEX Express'], ['processing', '', '']]); assert.match((await c.get(`/order/${n1}`)).text, /TH111/);
  assert.equal((await a.get('/admin/search?q=th222')).to, `/admin/orders/${n2}`, 'ค้นด้วยเลขพัสดุ'); { const r = await a.post('/admin/orders/bulk', { do: 'delivered', n: ns }); assert.match((await a.get(r.to)).text, /เลือกสิ่งที่จะทำกับออเดอร์/); } assert.deepEqual(ns.map((n) => order(n).status), ['shipped', 'shipped', 'processing'], 'ร้านกดรับของแทนลูกค้าไม่ได้');
});
test('คืนเงิน: คืนบางส่วนพร้อมของเข้าสต็อก คืนเกินไม่ได้ และรายงานหักให้', async () => {
  const v = pick(), n = await buy(client(), 'cod', { v, qty: 2 }), a = await as('manager'), i = x.db.get('SELECT i.id FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.number = ?', n).id, net = async () => { const rows = (await a.get('/admin/reports.csv?days=7')).bytes.toString('utf8').trim().split('\r\n').slice(1).map((l) => Number(l.split(',')[2])); return rows.reduce((s, q) => s + q, 0); };
  const before = await net(); await deliver(a, n); const paid = order(n).total; assert.equal(await net(), before + paid); const was = stock(v.id); await a.get(`/admin/orders/${n}`); await a.post(`/admin/orders/${n}/refund`, { amount: paid + 1, reason: 'other' }); assert.equal(order(n).refunded, 0);
  await a.done(`/admin/orders/${n}/refund`, { amount: v.price, reason: 'size', [`b${i}`]: 1, [`s${i}`]: 1 }); assert.equal(order(n).payment, 'partial'); assert.equal(stock(v.id), was + 1); assert.equal(await net(), before + paid - v.price); const p = (await a.get('/admin/reports?days=7')).text; assert.ok(p.includes(`฿${(before + paid - v.price).toLocaleString('en-US')}`));
});
test('เปิดออเดอร์เอง: จากชื่อหรือ SKU ไม่มีอีเมลก็ได้ ผิดแล้วค่าที่พิมพ์ไม่หาย และของถูกตัดทันที', async () => {
  const a = await as('manager'), v = pick(), was = stock(v.id), form = { ...addr, item: [v.sku, ''], qty: [2, 1], channel: 'instagram', ship: 'standard', method: 'transfer', paid: 1, note: 'จากแชต' }; await a.get('/admin/orders/new');
  for (const bad of [{ item: ['ไม่มีของนี้', ''] }, { item: ['', ''] }, { phone: '12' }, { qty: [0, 1] }, { qty: [9999, 1] }, { channel: 'constructor' }, { email: 'x' }]) { const r = await a.post('/admin/orders/new', { ...form, ...bad }); assert.equal(r.status, 422, JSON.stringify(bad)); assert.match(r.text, /value="แขก ทดลอง"/); } assert.equal(stock(v.id), was);
  const r = await a.done('/admin/orders/new', form), o = order(r.at.split('/').pop()); assert.deepEqual([o.channel, o.payment, o.status, o.subtotal, o.note], ['instagram', 'paid', 'processing', v.price * 2, 'จากแชต']); assert.equal(stock(v.id), was - 2); assert.doesNotMatch(r.text.replace(/<[^>]+>/g, ''), /no-email/, 'อีเมลที่ระบบตั้งแทนต้องไม่โชว์'); assert.doesNotMatch((await a.get('/admin/orders.csv')).bytes.toString('utf8'), /no-email/);
});
test('ลูกค้า: รวมตามอีเมล จดโน้ตได้ และไฟล์ส่งออกกันสูตรจากชื่อที่ลูกค้าพิมพ์', async () => {
  const c = client(), a = await as('manager'); await buy(c, 'cod', { name: '=HYPERLINK("x")', email: 'Evil@example.com' }); await buy(c, 'cod', { name: '=HYPERLINK("x")', email: 'evil@example.com' });
  const t = (await a.get('/admin/customers/view?email=evil@example.com')).text; assert.match(t, /<dd[^>]*>2</); await a.done('/admin/customers/note', { email: 'evil@example.com', note: 'แพ้ขนสัตว์<b>' }); assert.match((await a.get('/admin/customers/view?email=evil@example.com')).text, /แพ้ขนสัตว์&lt;b&gt;/); assert.equal((await a.get('/admin/customers/view?email=nobody@example.com')).status, 404);
  for (const f of ['customers', 'orders']) { const b = (await a.get(`/admin/${f}.csv`)).bytes; assert.deepEqual([...b.subarray(0, 3)], [0xef, 0xbb, 0xbf]); assert.match(b.toString('utf8'), /"'=HYPERLINK\(""x""\)"/); assert.doesNotMatch(b.toString('utf8'), /[\n,]=HYPER/); }
});
test('ค้นหารวม: เลขออเดอร์พาไปเลย ชื่อ เบอร์ SKU เจอ และตัวอักษรพิเศษไม่ทำให้พัง', async () => {
  const n = await buy(client(), 'cod', { phone: '0891112222' }), a = await as('manager'), k = await as('packer'), v = pick(), find = async (c, q) => (await c.get(`/admin/search?q=${encodeURIComponent(q)}`)); assert.equal((await find(a, n.toLowerCase())).to, `/admin/orders/${n}`);
  assert.match((await find(a, '089-111-2222')).text, new RegExp(n)); assert.match((await find(a, v.sku)).text, new RegExp(`/admin/products/${v.product_id}`)); assert.match((await find(k, v.sku)).text, new RegExp(`/admin/stock\\?product=${v.product_id}`)); assert.match((await find(a, 'customer@')).text, /customers\/view/); assert.doesNotMatch((await find(k, 'customer@')).text, /customers\/view/);
  for (const q of ['%', '_', "' OR 1=1 --", '\\', '<script>']) assert.match((await find(a, q)).text, /ไม่พบสิ่งที่ค้นหา/, q);
});
test('สต็อกตรงกับประวัติ และทุกงานเรื่องเงินมีบันทึกว่าใครทำ', () => {
  ledgerIsRight(x.db); for (const [action, who] of [['ยืนยันสลิป', 'manager'], ['ตีกลับสลิป', 'manager'], ['แจ้งจัดส่ง', 'packer'], ['เปิดออเดอร์เอง', 'manager'], ['ส่งออกออเดอร์', 'manager']]) assert.ok(count(`activity a JOIN staff s ON s.user_id = a.user_id WHERE a.action = ? AND s.role = ?`, action, who), action); assert.ok(count("activity WHERE action LIKE 'คืนเงิน%'"));
});
test('ลูกค้ายืนยันรับของเอง: ต้องส่งแล้ว เป็นเจ้าของ และร้านกดแทนไม่ได้', async () => {
  const c = client(), n = await buy(c), at = `/order/${n}`, a = await as('manager'), go = async (y) => { const r = await y.post(`${at}/received`, {}); return (await y.get(r.to || at)).text; };
  assert.doesNotMatch((await c.get(at)).text, /ได้รับสินค้าแล้ว/); assert.match(await go(c), /หลังร้านจัดส่งแล้ว/); assert.equal(order(n).status, 'processing');
  await a.get(`/admin/orders/${n}`); await a.done(`/admin/orders/${n}/status`, { to: 'shipped', tracking: 'TH77' }); const adm = (await a.get(`/admin/orders/${n}`)).text; assert.match(adm, /รอลูกค้ากด “ได้รับสินค้าแล้ว”/); assert.doesNotMatch(adm, /value="delivered"/); assert.match(adm, /ระบบปิดออเดอร์ให้เองวันที่ \d/); assert.match((await c.get(at)).text, /ถ้าไม่กด ระบบยืนยันให้เอง \d/);
  { const r = await a.post(`/admin/orders/${n}/status`, { to: 'delivered' }); assert.match((await a.get(r.to)).text, /ร้านกดแทนไม่ได้/); assert.equal(order(n).status, 'shipped'); }
  const other = await x.join(client()); await other.get('/'); assert.equal((await other.post(`${at}/received`, {})).status, 404); assert.equal(order(n).status, 'shipped');
  assert.match((await c.get(at)).text, /ได้รับสินค้าแล้ว[\s\S]*ได้รับสินค้าครบแล้วใช่ไหม[\s\S]*จ่ายเงินปลายทาง/); assert.match((await c.get('/account?s=ship')).text, new RegExp(`action="${at}/received"`)); assert.match(await go(c), /เขียนรีวิวได้ที่ รอรีวิว/); assert.deepEqual([order(n).status, order(n).payment], ['delivered', 'paid']);
  const text = (await c.get(at)).text; assert.match(text, /ลูกค้ายืนยันรับสินค้า/); assert.match(text, /ขอคืนสินค้า/); assert.doesNotMatch(text, /\/received"/); const events = () => count('order_events e JOIN orders o ON o.id = e.order_id WHERE o.number = ?', n), was = events(); await go(c); assert.equal(events(), was, 'กดซ้ำไม่บันทึกซ้ำ');
});
test('ออเดอร์ที่ร้านคีย์เองโดยไม่มีอีเมล: ลูกค้าเปิดหน้าไม่ได้ ร้านจึงบันทึกรับของแทน', async () => {
  const a = await as('manager'), v = pick(); await a.get('/admin/orders/new'); const r = await a.post('/admin/orders/new', { ...addr, item: v.sku, qty: 1, ship: 'standard', method: 'cod', channel: 'line' }); assert.equal(r.status, 303, r.text.slice(0, 200)); const n = r.to.split('/').pop(); assert.match(order(n).email, /@no-email\.invalid$/); await a.get(r.to);
  await a.done(`/admin/orders/${n}/status`, { to: 'shipped', tracking: 'TH88' }); assert.match((await a.get(r.to)).text, /ลูกค้าแจ้งว่าได้รับแล้ว/); await a.done(`/admin/orders/${n}/status`, { to: 'delivered' }); assert.equal(order(n).status, 'delivered');
});
test('รายการออเดอร์: เมนูจุดสามจุดตามขั้นตอน เลยกำหนดส่งขึ้นแทน และไม่บอกวิธีชำระ', async () => {
  const c = client(), n = await buy(c), a = await as('packer'), row = async (q = n) => /<tbody>([\s\S]*?)<\/tbody>/.exec((await a.get(`/admin/orders?q=${q}`)).text)[1]; let t = await row();
  assert.match(t, /กำลังเตรียมของ/); assert.doesNotMatch(t, /เก็บเงินปลายทาง|PromptPay|ส่งภายใน/); assert.match(t, /฿[\d,]+<\/td><td class="o-more">/, 'ปุ่มอยู่ต่อจากยอด'); for (const re of [/ดูรายละเอียด/, new RegExp(`value="label:${n}"`), new RegExp(`value="slip:${n}"`), new RegExp(`value="ship:${n}"`)]) assert.match(t, re); assert.doesNotMatch(t, /ใบหยิบ|ลูกค้าได้รับแล้ว/);
  { const d = (await a.get(`/admin/orders/${n}`)).text; assert.match(d, /เก็บเงินปลายทาง/, 'วิธีชำระดูได้ในหน้ารายละเอียด'); assert.match(d, /ส่งภายใน <b>\d/, 'กำหนดส่งดูได้ในหน้ารายละเอียด'); }
  x.db.run("UPDATE order_events SET at = at - ? WHERE order_id = ? AND status = 'processing'", 30 * 864e5, order(n).id); t = await row(); assert.match(t, /tag--late">เลยกำหนดส่ง</); assert.doesNotMatch(t, /กำลังเตรียมของ|ครบกำหนด/); assert.match((await a.get(`/admin/orders/${n}`)).text, /ควรส่งตั้งแต่ \d/); for (const p of [`/admin/orders/${n}`, `/admin/search?q=${encodeURIComponent(order(n).name)}`]) assert.match((await a.get(p)).text, /tag--late/, p);
  const other = await buy(client()), one = await a.done('/admin/orders/bulk', { do: `label:${n}`, n: [other] }); assert.equal(one.text.match(/class="label"/g).length, 1); assert.match(one.text, new RegExp(n)); assert.ok(order(n).printed_at && !order(other).printed_at, 'เมนูของแถวทำแค่แถวนั้น'); assert.match((await a.done('/admin/orders/bulk', { do: `ship:${n}` })).text, new RegExp(`name="t_${n}"`));
  x.db.run("UPDATE orders SET status = 'cancelled' WHERE number = ?", other); t = await row(other); assert.match(t, /ดูรายละเอียด/); assert.doesNotMatch(t, /value="(label|slip|ship):/);
});
test('ใบแพ็กสินค้าและใบปะหน้า: ไม่มีช่องติ๊ก ข้อมูลครบ และของขวัญไม่มีราคา', async () => {
  const n = await buy(client(), 'cod', { qty: 2 }), a = await as('packer'), o = order(n), get = async (type) => (await a.get(`/admin/orders/print?type=${type}&n=${n}`)).text; let s = await get('slip');
  for (const re of [/ใบแพ็กสินค้า/, new RegExp(n), /SKU/, /เก็บเงินปลายทาง/, /slip__item"><img/, new RegExp(`฿${o.total.toLocaleString('en-US')}`)]) assert.match(s, re); assert.doesNotMatch(s, /class="box"|type="checkbox"/); assert.match(await get('pick'), /class="label"/, 'ลิงก์ใบหยิบของเดิมไม่พัง');
  const l = await get('label'); assert.match(l, /label__cod"><span>เก็บเงินปลายทาง<\/span><b>฿/); assert.equal(l.match(/label__zip[\s\S]*?<\/p>/)[0].match(/<span>\d<\/span>/g).length, 5); x.db.run("INSERT INTO order_tags VALUES (?, 'ห่อของขวัญ')", o.id); s = await get('slip'); assert.doesNotMatch(s, /฿|เก็บเงินปลายทาง/); assert.match(s, /2 ชิ้น/);
});
