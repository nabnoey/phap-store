// ฝั่งลูกค้า ตั้งแต่เปิดหน้าแรกจนถึงขอคืนของ
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shop, acc, addr, png, ledgerIsRight } from './helpers.js';
import { saveSettings } from '../lib/settings.js';

const x = shop(), { client, as, pick, put, buy, order, stock, count, deliver } = x;

test('ทุกหน้าสาธารณะเปิดได้ และหน้าที่ไม่มีคืน 404', async () => {
  const c = client();
  for (const p of ['/', '/shop', '/shop?category=hair', '/shop?sale=1', '/shop?q=%25', '/shop?size=M&sort=low&min=100&max=900&page=99', '/cart', '/checkout', '/login', '/register', '/track', '/help', ...x.db.all('SELECT slug FROM products').map((p) => `/p/${p.slug}`)]) assert.ok([200, 303].includes((await c.get(p)).status), p);
  for (const p of ['/nope', '/p/nope', '/order/PH1', '/assets/nope.css', '/assets/..%2fserver.js', '/media/nope', `/media/${'0'.repeat(32)}`]) assert.equal((await c.get(p)).status, 404, p);
  assert.match((await c.get('/shop?q=%3Cscript%3Ealert(1)%3C/script%3E')).text, /&lt;script&gt;/);
  const h = (await c.get('/')).headers; assert.match(h.get('content-security-policy'), /default-src/); assert.equal(h.get('x-content-type-options'), 'nosniff');
});
test('กรองได้หลายไซซ์หลายสี และช่วงราคาที่กลับด้านไม่ทำให้ผลว่าง', async () => {
  const c = client(), slugs = async (qs) => [...(await c.get(`/shop?${qs}`)).text.matchAll(/card__name"><a href="\/p\/([^"]+)"/g)].map((m) => m[1]).sort();
  const want = (sql, ...a) => x.db.all(`SELECT DISTINCT p.slug FROM products p JOIN variants v ON v.product_id = p.id AND v.active = 1 WHERE p.active = 1 AND ${sql} ORDER BY p.slug`, ...a).map((p) => p.slug), page = (l) => l.length;
  const two = await slugs('category=tops&size=S&size=XL'); assert.deepEqual(two, want("p.category_id = (SELECT id FROM categories WHERE slug = 'tops') AND v.size IN ('S','XL')")); assert.ok(page(two) > page(await slugs('category=tops&size=XL')));
  const col = x.db.get("SELECT v.color FROM variants v WHERE v.size = '37'").color; assert.deepEqual(await slugs(`size=37&color=${encodeURIComponent(col)}`), want('v.size = ? AND v.color = ?', '37', col));
  assert.deepEqual(await slugs('min=400&max=300'), want('p.price BETWEEN 300 AND 400')); assert.deepEqual(await slugs(`size=${encodeURIComponent("' OR 1=1 --")}`), []);
});
test('จ่ายได้ครบ 4 วิธี และสลิปที่ไม่ใช่รูปไม่ผ่าน', async () => {
  const c = client(), pay = (n, how, data) => c.post(`/order/${n}/${how}`, data);
  const pp = await buy(c, 'promptpay'); assert.match((await c.get(`/order/${pp}`)).text, /class="qr"/); await pay(pp, 'promptpay'); assert.equal(order(pp).payment, 'paid');
  const card = await buy(c, 'card'); await pay(card, 'card', { number: '4000000000000002', exp: '12/40', cvc: '123' }); assert.equal(order(card).status, 'pending'); await pay(card, 'card', { number: '4242424242424242', exp: '12/40', cvc: '123' }); assert.equal(order(card).card_last4, '4242');
  assert.equal(JSON.stringify(x.db.all('SELECT * FROM orders WHERE number = ?', card)).includes('42424242'), false, 'ต้องไม่เก็บเลขบัตร');
  const cod = await buy(c, 'cod'); assert.equal(order(cod).status, 'processing'); assert.equal(order(cod).payment, 'unpaid');
  const tr = await buy(c, 'transfer'); await pay(tr, 'slip', { slip: new File(['<script>'], 'x.png', { type: 'image/png' }) }); assert.equal(order(tr).status, 'pending');
  await pay(tr, 'slip', { slip: png() }); assert.equal(order(tr).status, 'review'); await pay(cod, 'promptpay'); assert.equal(order(cod).payment, 'unpaid', 'จ่ายผิดวิธีต้องไม่มีผล');
  assert.equal((await c.get(`/admin/orders/${tr}/slip`)).status, 303); const a = await as('manager'); assert.equal((await a.get(`/admin/orders/${tr}/slip`)).type, 'image/png');
});
test('ออเดอร์คนอื่นเปิดไม่ได้ จนกว่าจะรู้ทั้งเลขและอีเมล', async () => {
  const n = await buy(client()), other = client(); assert.equal((await other.get(`/order/${n}`)).status, 404); await other.get('/track');
  assert.equal((await other.post(`/order/${n}/cancel`)).status, 404); assert.equal(order(n).status, 'processing');
  assert.equal((await other.post('/track', { number: n, email: 'wrong@example.com' })).status, 404); assert.equal((await other.post('/track', { number: n, email: 'guest@example.com' })).to, `/order/${n}`); assert.equal((await other.get(`/order/${n}`)).status, 200);
});
test('ลูกค้ายกเลิกเองได้ก่อนส่ง ของกลับเข้าสต็อก หลังส่งแล้วยกเลิกไม่ได้', async () => {
  const c = client(), v = pick(), was = stock(v.id), n = await buy(c, 'cod', { v }); assert.equal(stock(v.id), was - 1); await c.post(`/order/${n}/cancel`); assert.equal(order(n).status, 'cancelled'); assert.equal(stock(v.id), was);
  const m = await buy(c, 'cod', { v }), a = await as('packer'); await a.get(`/admin/orders/${m}`); await a.done(`/admin/orders/${m}/status`, { to: 'shipped', tracking: 'TH-1' }); assert.match((await c.get(`/order/${m}`)).text, /TH-1/);
  await c.post(`/order/${m}/cancel`); assert.equal(order(m).status, 'shipped'); assert.equal(stock(v.id), was - 1);
});
test('สมัคร เก็บของที่ชอบ ใช้คูปอง สั่ง รีวิวได้หลังได้รับของ และเห็นคำตอบจากร้าน', async () => {
  const c = client(), v = pick(); await c.get('/register'); const me = { name: 'สมาชิก ใหม่', email: 'new@example.com' };
  assert.equal((await c.post('/register', { ...me, password: 'short' })).status, 422); assert.equal((await c.post('/register', { ...me, password: 'long-enough-pass' })).to, '/account');
  await c.get(`/p/${v.slug}`); await c.post(`/wishlist/${v.product_id}`, { back: '/account/wishlist' }); assert.match((await c.get('/account/wishlist')).text, new RegExp(v.slug));
  assert.equal((await c.post(`/p/${v.slug}/review`, { rating: 5, body: 'ดีมากเลย' })).status, 403, 'ยังไม่ได้ซื้อ');
  await put(c, v); await c.post('/cart/coupon', { code: 'phap10' }); await c.get('/checkout'); const r = await c.post('/checkout', { ...me, ...addr, ship: 'standard', method: 'cod', save: '1' }), o = order(r.to.split('/')[2]);
  assert.equal(o.discount, Math.floor(v.price / 10)); assert.match((await c.get('/account/addresses')).text, /55000/);
  const a = await as('admin'); await deliver(a, o.number); await c.get(`/p/${v.slug}`); await c.post(`/p/${v.slug}/review`, { rating: 4, body: '<b>รีวิวจากชุดทดสอบ</b>' }); assert.match((await client().get(`/p/${v.slug}`)).text, /&lt;b&gt;รีวิวจากชุดทดสอบ/);
  const id = x.db.get("SELECT id FROM reviews WHERE body LIKE '<b>%'").id; await a.get('/admin/reviews'); await a.done(`/admin/reviews/${id}`, { do: 'reply', reply: 'ขอบคุณ<i>ค่ะ' }); assert.match((await client().get(`/p/${v.slug}`)).text, /ขอบคุณ&lt;i&gt;ค่ะ/);
  await a.done(`/admin/reviews/${id}`, { do: 'hide' }); assert.doesNotMatch((await client().get(`/p/${v.slug}`)).text, /รีวิวจากชุดทดสอบ/);
});
test('ขอคืนของจากหน้าออเดอร์ ร้านตอบแล้วลูกค้าเห็น และขอเกินที่ซื้อไม่ได้', async () => {
  const c = client(), v = pick(), n = await buy(c, 'cod', { v, qty: 2 }), a = await as('manager'), i = x.db.get('SELECT i.id FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.number = ?', n).id, returns = () => count('returns r JOIN orders o ON o.id = r.order_id WHERE o.number = ?', n);
  const fields = async () => { const t = (await c.get(`/order/${n}`)).text, form = /<form[^>]*action="\/order\/[^"]+\/return"[\s\S]*?<\/form>/.exec(t)?.[0]; return form && { qty: /<select[^>]*name="([^"]+)"/.exec(form)[1], form }; };
  assert.equal(await fields(), undefined, 'ยังไม่ได้รับของต้องไม่มีฟอร์มคืน'); await deliver(a, n); const f = await fields(); assert.ok(f.qty.includes(String(i)));
  await c.post(`/order/${n}/return`, { [f.qty]: 3, reason: 'size' }); assert.equal(returns(), 0); await c.post(`/order/${n}/return`, { [f.qty]: 1, reason: 'size', note: 'คับ<b>' }); assert.equal(returns(), 1); await c.post(`/order/${n}/return`, { [f.qty]: 1, reason: 'size' }); assert.equal(returns(), 1, 'มีคำขอค้างอยู่แล้ว');
  const r = x.db.get('SELECT r.id FROM returns r JOIN orders o ON o.id = r.order_id WHERE o.number = ?', n).id, was = stock(v.id); assert.match((await a.get(`/admin/returns/${r}`)).text, /คับ&lt;b&gt;/);
  await a.done(`/admin/returns/${r}/approve`, { reply: 'ส่งกลับมาได้เลยค่ะ' }); assert.match((await c.get(`/order/${n}`)).text, /ส่งกลับมาได้เลยค่ะ/); await a.done(`/admin/returns/${r}/close`, { amount: v.price, [`s${i}`]: 1 }); assert.equal(order(n).refunded, v.price); assert.equal(stock(v.id), was + 1);
});
test('ที่อยู่: ลบหรือแก้ของคนอื่นไม่ได้ และมีที่อยู่หลักเสมอ', async () => {
  const c = await as('customer'), u = x.db.get('SELECT id FROM users WHERE email = ?', acc.customer.email).id, mine = () => x.db.all('SELECT id, is_default d FROM addresses WHERE user_id = ? ORDER BY id', u); await c.get('/account/addresses');
  await c.post('/account/addresses', { ...addr, postcode: 'x' }); assert.equal(mine().length, 1); await c.done('/account/addresses', addr); assert.deepEqual(mine().map((a) => a.d), [1, 0]);
  x.db.run("INSERT INTO addresses (user_id,name,phone,line,district,province,postcode) VALUES (1,'ก','0','ข','ค','ง','1')"); const theirs = x.db.get('SELECT MAX(id) id FROM addresses').id; await c.post(`/account/addresses/${theirs}`, { do: 'delete' }); assert.equal(count('addresses WHERE id = ?', theirs), 1);
  await c.done(`/account/addresses/${mine()[0].id}`, { do: 'delete' }); assert.deepEqual(mine().map((a) => a.d), [1]);
});
test('ทุกฟอร์มต้องมีรหัส CSRF และไม่ส่งต่อไปเว็บอื่นหลังเข้าสู่ระบบ', async () => {
  const g = client(); await g.get('/cart'); for (const p of ['/cart/add', '/checkout', '/login', '/logout', '/track']) assert.equal((await g.post(p, {}, { csrf: 'x' })).status, 403, p);
  for (const next of ['//evil.example', 'https://evil.example', '/\\evil.example']) { const r = client(); await r.get('/login'); assert.equal((await r.post('/login', { ...acc.customer, next })).to, '/account', next); }
});
test('ร้านปิดหรือปิดวิธีชำระแล้ว ส่งฟอร์มตรงๆ ก็สั่งไม่ได้', async () => {
  const c = client(), n = count('orders'), send = async (method) => { await put(c); await c.get('/checkout'); return c.post('/checkout', { email: 'guest@example.com', ...addr, ship: 'standard', method }); };
  saveSettings(x.db, { cod: false }); assert.equal((await send('cod')).status, 409); saveSettings(x.db, { cod: true, open: false }); assert.equal((await send('cod')).status, 409); assert.equal(count('orders'), n); assert.match((await c.get('/')).text, /พักรับออเดอร์/); saveSettings(x.db, { open: true }); assert.equal((await send('cod')).status, 303);
});
test('สต็อกตรงกับประวัติหลังผ่านทุกอย่างข้างบน', () => ledgerIsRight(x.db));
// ต้องอยู่ท้ายสุด: หลังข้อนี้เครื่องทดสอบจะเข้าสู่ระบบไม่ได้ชั่วคราว
test('ลองรหัสผิดซ้ำถูกพักไว้', async () => { const c = client(); await c.get('/login'); let s; for (let i = 0; i < 9; i++) s = (await c.post('/login', { email: 'x@example.com', password: 'bad' })).status; assert.equal(s, 429); });
