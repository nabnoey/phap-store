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
test('จ่ายได้ครบ 4 วิธี และสลิปที่ไม่ใช่รูปไม่ผ่าน', async () => {
  const c = client(), pay = (n, how, data) => c.post(`/order/${n}/${how}`, data);
  const pp = await buy(c, 'promptpay'); assert.match((await c.get(`/order/${pp}`)).text, /class="qr"/); assert.match((await c.get(`/order/${pp}`)).text, /ช่องทางการชำระเงิน : <b>PromptPay<\/b>[\s\S]*สถานะการชำระเงิน : <b>ยังไม่ชำระ</); await pay(pp, 'promptpay'); assert.equal(order(pp).payment, 'paid'); assert.match((await c.get(`/order/${pp}`)).text, /สถานะการชำระเงิน : <b>ชำระแล้ว</);
  const card = await buy(c, 'card'); await pay(card, 'card', { number: '4000000000000002', exp: '12/40', cvc: '123' }); assert.equal(order(card).status, 'pending'); await pay(card, 'card', { number: '4242424242424242', exp: '12/40', cvc: '123' }); assert.equal(order(card).card_last4, '4242');
  assert.equal(JSON.stringify(x.db.all('SELECT * FROM orders WHERE number = ?', card)).includes('42424242'), false, 'ต้องไม่เก็บเลขบัตร');
  const cod = await buy(c, 'cod'); assert.equal(order(cod).status, 'processing'); assert.equal(order(cod).payment, 'unpaid');
  const tr = await buy(c, 'transfer'); await pay(tr, 'slip', { slip: new File(['<script>'], 'x.png', { type: 'image/png' }) }); assert.equal(order(tr).status, 'pending');
  await pay(tr, 'slip', { slip: png() }); assert.equal(order(tr).status, 'review'); await pay(cod, 'promptpay'); assert.equal(order(cod).payment, 'unpaid', 'จ่ายผิดวิธีต้องไม่มีผล');
  assert.equal((await client().get(`/admin/orders/${tr}/slip`)).status, 303); assert.equal((await c.get(`/admin/orders/${tr}/slip`)).status, 403, 'สมาชิกธรรมดาดูสลิปหลังร้านไม่ได้'); const a = await as('manager'); assert.equal((await a.get(`/admin/orders/${tr}/slip`)).type, 'image/png');
});
test('ออเดอร์คนอื่นเปิดไม่ได้ จนกว่าจะรู้ทั้งเลขและอีเมล', async () => {
  const n = await buy(client()), other = client(); assert.equal((await other.get(`/order/${n}`)).status, 404); await other.get('/track');
  assert.equal((await other.post(`/order/${n}/cancel`)).status, 404); assert.equal(order(n).status, 'processing');
  assert.equal((await other.post('/track', { number: n, email: 'wrong@example.com' })).status, 404); assert.equal((await other.post('/track', { number: n, email: 'guest@example.com' })).to, `/order/${n}`); assert.equal((await other.get(`/order/${n}`)).status, 200);
});
test('ลูกค้ายกเลิกเองได้ก่อนส่ง ของกลับเข้าสต็อก หลังส่งแล้วยกเลิกไม่ได้', async () => {
  const c = client(), v = pick(), was = stock(v.id), n = await buy(c, 'cod', { v }); assert.equal(stock(v.id), was - 1); { const t = (await c.get(`/order/${n}`)).text, at = (s) => t.indexOf(s); assert.ok(at('popovertarget="cancel"') > 0 && at('popovertarget="cancel"') < at('class="steps"'), 'ปุ่มยกเลิกอยู่ด้านบน'); assert.equal(t.split(`action="/order/${n}/cancel"`).length, 2); } await c.post(`/order/${n}/cancel`); assert.equal(order(n).status, 'cancelled'); assert.equal(stock(v.id), was); assert.doesNotMatch((await c.get(`/order/${n}`)).text, /popovertarget="cancel"/);
  const m = await buy(c, 'cod', { v }), a = await as('packer'); await a.get(`/admin/orders/${m}`); await a.done(`/admin/orders/${m}/status`, { to: 'shipped', tracking: 'TH-1' }); assert.match((await c.get(`/order/${m}`)).text, /TH-1/);
  assert.doesNotMatch((await c.get(`/order/${m}`)).text, /popovertarget="cancel"/); await c.post(`/order/${m}/cancel`); assert.equal(order(m).status, 'shipped'); assert.equal(stock(v.id), was - 1);
});
test('สมัคร เก็บของที่ชอบ ใช้คูปอง สั่ง รีวิวได้หลังได้รับของ และเห็นคำตอบจากร้าน', async () => {
  const c = client(), v = pick(); await c.get('/register'); const me = { name: 'สมาชิก ใหม่', email: 'new@example.com' };
  assert.equal((await c.post('/register', { ...me, password: 'short' })).status, 422); assert.equal((await c.post('/register', { ...me, password: 'long-enough-pass' })).to, '/account');
  await c.get(`/p/${v.slug}`); await c.post(`/wishlist/${v.product_id}`, { back: '/account/wishlist' }); assert.match((await c.get('/account/wishlist')).text, new RegExp(v.slug));
  assert.equal((await c.post(`/p/${v.slug}/review`, { rating: 5, body: 'ดีมากเลย' })).status, 403, 'ยังไม่ได้ซื้อ');
  await x.keep(c, 'PHAP10'); await put(c, v); await c.post('/cart/coupon', { code: 'phap10' }); await c.get('/checkout'); const r = await c.post('/checkout', { ...me, ...addr, ship: 'standard', method: 'cod', save: '1' }), o = order(r.to.split('/')[2]);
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
test('ข้อมูลส่วนตัว: ต้องมีเบอร์ที่ใช้ได้ อีเมลเห็นแต่แก้ไม่ได้ และกรอกผิดแล้วที่พิมพ์ไว้ไม่หาย', async () => {
  const c = await as('customer'), me = () => x.db.get('SELECT name, phone, email FROM users WHERE email = ?', acc.customer.email), was = me(), t = (await c.get('/account/profile')).text;
  assert.match(t, new RegExp(`id="f-email" name="email" type="email" value="${acc.customer.email}" required readonly`)); assert.match(t, /id="f-phone"[^>]* required/); assert.ok(t.indexOf('id="f-name"') < t.indexOf('id="f-email"') && t.indexOf('id="f-email"') < t.indexOf('id="f-phone"'));
  for (const phone of ['', '   ', '12345', 'ไม่มี', '1812345678', '08123456789', '+66812345678']) { const r = await c.post('/account/profile', { name: 'ชื่อใหม่', phone }); assert.equal(r.status, 422, phone); assert.match(r.text, /value="ชื่อใหม่"/); assert.match(r.text, /field__error" id="h-f-phone"/); } assert.equal((await c.post('/account/profile', { name: 'ก', phone: '0812345678' })).status, 422); assert.deepEqual(me(), was, 'ผิดแล้วต้องไม่บันทึก');
  await c.done('/account/profile', { name: 'ชื่อใหม่', phone: '081-234 5678', email: 'evil@example.com' }); assert.deepEqual({ ...me() }, { name: 'ชื่อใหม่', phone: '0812345678', email: acc.customer.email }); assert.equal(count("users WHERE email = 'evil@example.com'"), 0);
});
test('แถบบนสุดขึ้นเฉพาะตอนร้านมีประกาศหรือปิดร้าน และท้ายเว็บเหลือช่วยเหลือกับบัญชี', async () => {
  const g = client(), home = async () => (await g.get('/')).text; const t = await home(); assert.doesNotMatch(t, /class="band/); assert.doesNotMatch(t, /ส่งฟรีเมื่อซื้อครบ/); const foot = t.slice(t.indexOf('<footer')); assert.deepEqual([...foot.matchAll(/<h2>([^<]+)</g)].map((m) => m[1]), ['ช่วยเหลือ', 'บัญชี']);
  saveSettings(x.db, { announce: 'หยุดส่งวันปีใหม่' }); assert.match(await home(), /class="band "><a href="\/help#shipping">หยุดส่งวันปีใหม่/); saveSettings(x.db, { announce: '', open: false, closed_note: 'พักร้านสามวัน' }); assert.match(await home(), /band--closed"><a[^>]*>พักร้านสามวัน/); saveSettings(x.db, { open: true }); assert.doesNotMatch(await home(), /class="band/);
});
test('ยังไม่ได้เข้าสู่ระบบใส่ตะกร้าไม่ได้: พาไปเข้าสู่ระบบแล้วกลับมาที่เดิม สี ไซซ์ จำนวนที่เลือกยังอยู่', async () => {
  const c = client(), v = x.db.get("SELECT v.*, p.slug FROM variants v JOIN products p ON p.id = v.product_id WHERE p.slug = 'jogger-cargo' AND v.size = 'L' ORDER BY v.id DESC LIMIT 1"), item = { product: v.product_id, size: v.size, color: v.color, qty: 3 }, n = count('cart_items'); await c.get(`/p/${v.slug}`);
  const r = await c.post('/cart/add', item, { json: true }), { login } = JSON.parse(r.bytes.toString('utf8')); assert.equal(r.status, 401); assert.ok(login.startsWith('/login?next=%2Fp%2Fjogger-cargo%3F')); assert.equal((await c.post('/cart/add', item)).to, login, 'ปิด JavaScript ก็ไปทางเดียวกัน'); assert.equal(count('cart_items'), n);
  const page = (await c.get(login)).text, next = /name="next" value="([^"]+)"/.exec(page)[1].replaceAll('&amp;', '&'); assert.match(page, /เข้าสู่ระบบก่อนใส่ตะกร้า/); assert.match(page, /href="\/register\?next=%2Fp%2Fjogger-cargo/); const back = await c.post('/login', { ...acc.customer, next }); assert.ok(back.to.startsWith('/p/jogger-cargo?')); const t = (await c.get(back.to)).text;
  assert.match(t, new RegExp(`name="size" id="bs\\d" value="L" checked`)); assert.match(t, new RegExp(`name="color" id="bc\\d" value="${v.color}" checked`)); assert.match(t, /id="bqty"[^>]*value="3"/); assert.equal((await c.post('/cart/add', item)).to, '/cart'); assert.equal(count('cart_items'), n + 1);
  for (const q of ['size=ZZ&color=x&qty=9999', 'size=L', `size=L&color=${encodeURIComponent(v.color)}&qty=-5`, `size=L&color=${encodeURIComponent(v.color)}&qty=1e9`]) assert.equal((await c.get(`/p/jogger-cargo?${q}`)).status, 200, q);
  const g = client(), cart = (await g.get('/cart')).text; assert.match(cart, /เข้าสู่ระบบก่อนใช้ตะกร้า/); assert.match(cart, /href="\/register\?next=\/cart"/); assert.equal((await g.get('/checkout')).to, '/login?next=%2Fcheckout'); assert.equal((await g.post('/checkout', { ...addr, email: 'g@example.com', ship: 'standard', method: 'cod' })).to, '/login?next=%2Fcheckout');
  const l = /href="(\/looks\/y2k-tie\?i=[\d,]+)"/.exec((await g.get('/looks/y2k-tie')).text)[1], ids = l.split('=')[1].split(',').map(Number), one = x.db.get('SELECT id FROM variants WHERE product_id = ? AND stock > 0', ids[0]).id; assert.equal((await g.post('/looks/add', { look: 'y2k-tie', i: ids.join(), on: ids[0], [`v${ids[0]}`]: one })).to, `/login?next=${encodeURIComponent(`/looks/y2k-tie?i=${ids.join(',')}`)}`); assert.equal(count('cart_items'), n + 1);
});
test('ตะกร้า: ไอคอนนับเป็นรายการ และคูปองอยู่ต่อจากแถบส่งฟรี ก่อนของและก่อนสรุปยอด', async () => {
  const c = await x.join(client()), badge = (t) => /data-cart-count >(\d+)</.exec(t)?.[1]; await put(c, pick(), 2); assert.equal(badge((await c.get('/cart')).text), '1'); await put(c, pick('lace-socks'), 3); await x.keep(c, 'FREESHIP'); await c.post('/cart/coupon', { code: 'FREESHIP' }); const t = (await c.get('/cart')).text, at = (s) => { const i = t.indexOf(s); assert.ok(i > 0, s); return i; }; assert.equal(badge(t), '2');
  assert.ok(at('class="tofree') < at('class="couponrow is-used"') && at('class="couponrow is-used"') < at('class="lines__all"') && at('class="lines__all"') < at('class="sum__head"')); assert.match(t, /<b>FREESHIP<\/b><span>ส่งธรรมดาฟรี<\/span>/); assert.equal(t.split('class="coupon"').length, 2, 'มีที่เดียว'); const p = (await c.get('/checkout')).text; assert.ok(p.indexOf('class="tofree') < p.indexOf('class="coupon"') && p.indexOf('class="coupon"') < p.indexOf('class="sum__head"'));
});
test('เมนูไอคอนบัญชี: แขกเลือกทางเอง สมาชิกออกจากระบบได้จากตรงนั้น และต้องยืนยันก่อนเสมอ', async () => {
  const menu = (t) => /<ul class="me__menu">([\s\S]*?)<\/ul>/.exec(t)[1], links = (t) => [...menu(t).matchAll(/href="([^"]+)"/g)].map((m) => m[1]), g = client(), home = (await g.get('/')).text; assert.deepEqual(links(home), ['/login', '/register', '/track']); assert.match(home, /<details class="me" data-drop><summary class="ic"/); assert.doesNotMatch(home, /id="leave"/); const gate = await g.get('/account'); assert.equal(gate.status, 200); for (const h of ['/login', '/register', '/track']) assert.ok(gate.text.includes(`<li><a href="${h}">`), h); assert.match((await g.get('/account/profile')).to, /^\/login/);
  const c = await as('customer'), t = (await c.get('/account')).text; assert.deepEqual(links(t), ['/account', '/account/profile']); assert.match(menu(t), /popovertarget="leave"[^>]*><svg[\s\S]*?<\/svg>ออกจากระบบ/); const a = await as('manager'), adm = (await a.get('/admin')).text; for (const [name, y] of [['หน้าร้าน', t], ['หลังร้าน', adm]]) { assert.equal(y.split('id="leave"').length, 2, name); assert.equal(y.split('action="/logout"').length, 2, `${name} ปุ่มออกจริงมีที่เดียว คือในหน้าต่างยืนยัน`); assert.ok(y.indexOf('action="/logout"') > y.indexOf('id="leave"'), name); }
  assert.equal((await c.post('/logout')).to, '/'); assert.match((await c.get('/account/profile')).to, /^\/login/);
});
test('โค้ด: ต้องเก็บก่อนถึงใช้ได้ โค้ดลับพิมพ์ใช้ได้ ใช้ได้คนละครั้งแล้วขึ้นว่าใช้ไปแล้ว', async () => {
  const c = await x.join(client()), use = async (code) => { const r = await c.post('/cart/coupon', { code }, { json: true }); return { status: r.status, ...JSON.parse(r.bytes.toString('utf8')) }; }, kept = () => count('wallet w JOIN users u ON u.id = w.user_id WHERE u.email = ?', c.member), pop = async (path = '/cart') => /<dialog class="sheet sheet--coupon"[\s\S]*?<\/dialog>/.exec((await c.get(path)).text)[0]; await put(c, pick(), 1); assert.doesNotMatch(await pop(), /ใช้โค้ด/); assert.match(await pop(), /ไปเก็บโค้ดเพิ่ม อีก 3 โค้ด/);
  let r = await use('welcome50'); assert.equal(r.status, 422); assert.match(r.error, /ยังไม่ได้เก็บโค้ด WELCOME50/); assert.equal((await use('NOPE')).status, 422); assert.equal(count('carts WHERE coupon IS NOT NULL AND user_id = (SELECT id FROM users WHERE email = ?)', c.member), 0);
  for (const code of ['NOPE', '', "' OR 1=1"]) { await c.post('/coupons/keep', { code }); assert.equal(kept(), 0, code); } await c.post('/coupons/keep', { code: 'welcome50' }); await c.post('/coupons/keep', { code: 'WELCOME50' }); assert.equal(kept(), 1, 'เก็บซ้ำไม่เพิ่ม'); assert.match(await pop(), /aria-label="ใช้โค้ด WELCOME50"/); assert.match(await pop('/checkout'), /aria-label="ใช้โค้ด WELCOME50"/); assert.equal((await use('WELCOME50')).status, 200); assert.match((await c.get('/cart')).text, /-฿50/);
  x.db.run("INSERT INTO coupons (code,type,value) VALUES ('IGONLY','percent',15)"); assert.doesNotMatch((await c.get('/coupons')).text, /IGONLY/); assert.equal((await use('igonly')).status, 200, 'โค้ดลับไม่ต้องเก็บ'); await use('WELCOME50'); const n = (await c.post('/checkout', { ...addr, email: c.member, ship: 'standard', method: 'cod' })).to.split('/')[2]; assert.equal(order(n).coupon, 'WELCOME50');
  await put(c, pick(), 1); assert.match((await use('WELCOME50')).error, /ใช้โค้ด WELCOME50 ไปแล้ว/); assert.match((await c.get('/coupons')).text, /ticket is-spent[\s\S]*WELCOME50[\s\S]*ticket__kept">ใช้แล้ว</); assert.doesNotMatch((await c.get('/p/jogger-cargo')).text, /WELCOME50/); await c.post('/coupons/keep', { code: '*' }); assert.equal(kept(), 3); { const t = (await c.get('/coupons')).text, list = t.slice(t.indexOf('class="tickets"'), t.indexOf('<footer')); assert.doesNotMatch(t, /เก็บทั้งหมด/); assert.doesNotMatch(list, /<button|<a /, 'เก็บครบแล้วเหลือแค่สถานะ'); assert.equal(list.match(/เก็บแล้ว</g).length, 2); }
});
test('โค้ดในหน้าสินค้า: ชวนเก็บพร้อมบอกว่าลดได้กี่บาท เก็บแล้วเปลี่ยนเป็นเก็บแล้ว และแขกต้องเข้าสู่ระบบก่อน', async () => {
  const g = client(), t = (await g.get('/p/jogger-cargo')).text; assert.match(t, /เก็บโค้ดก่อนซื้อ ชิ้นนี้ลดได้อีก <b>฿69<\/b>/, '10% ของ 690 มากกว่า 50 บาท'); assert.match((await g.get('/p/butter-halter')).text, /เก็บโค้ดไว้ก่อน แล้วเลือกใช้ตอนสรุปยอด/, 'ราคาไม่ถึงขั้นต่ำ ไม่อวดส่วนลด'); assert.match((await g.get('/quick/jogger-cargo')).text, /ชิ้นนี้ลดได้อีก/);
  const out = await g.post('/coupons/keep', { code: 'PHAP10', p: 'jogger-cargo', back: '/p/jogger-cargo' }, { json: true }); assert.equal(out.status, 401); assert.equal(JSON.parse(out.bytes.toString('utf8')).login, '/login?next=%2Fp%2Fjogger-cargo'); assert.equal((await g.post('/coupons/keep', { code: 'PHAP10', back: '//evil.example' })).to, '/login?next=%2Fcoupons');
  const c = await x.join(client()); await c.get('/p/jogger-cargo'); const got = JSON.parse((await c.post('/coupons/keep', { code: 'PHAP10', p: 'jogger-cargo', back: '/p/jogger-cargo' }, { json: true })).bytes.toString('utf8')); assert.match(got.text, /เก็บโค้ด PHAP10 แล้ว/); assert.match(got.html, /ลดได้อีก <b>฿50<\/b>/, 'เหลือโค้ด 50 บาทที่ยังไม่เก็บ'); assert.match(got.html, /is-kept"><b>ลด 10%/); await x.keep(c, '*'); assert.match((await c.get('/p/jogger-cargo')).text, /เก็บโค้ดแล้ว เลือกใช้ได้ตอนสรุปยอด/);
  const home = (await g.get('/')).text; assert.match(home, /class="codebar" href="\/coupons"/); assert.doesNotMatch(home, /คืนได้ใน|เก็บเงินปลายทางได้|ส่งฟรีเมื่อครบ/); x.db.run('UPDATE coupons SET shown = 0'); assert.doesNotMatch((await g.get('/')).text, /codebar/); assert.match((await g.get('/coupons')).text, /ยังไม่มีโค้ดให้เก็บ/); x.db.run("UPDATE coupons SET shown = 1 WHERE code <> 'IGONLY'");
});
test('ตะกร้า: ถังขยะถามก่อนลบทุกชิ้น ลบแล้วหายจริง และไม่มีปุ่มเก็บไว้ก่อน', async () => {
  const c = await x.join(client()), v = pick(), w = pick('lace-socks'); await put(c, v, 1); await put(c, w, 2); const t = (await c.get('/cart')).text; assert.doesNotMatch(t, /เก็บไว้ก่อน|>เอาออก</); for (const y of [v, w]) { assert.match(t, new RegExp(`popovertarget="del${y.id}" data-dialog="del${y.id}"`)); assert.match(t, new RegExp(`data-ask="del${y.id}"`)); assert.equal(t.split(`id="del${y.id}"`).length, 2); } assert.equal(t.split('name="do" value="del"').length, 3, 'ปุ่มลบจริงอยู่ในหน้าต่างยืนยันเท่านั้น'); assert.match(t, /ถุงเท้าขอบลูกไม้[^<]*ทั้ง 2 ชิ้น<\/p>/);
  await c.done('/cart/update', { variant: v.id, do: 'del' }); const after = (await c.get('/cart')).text; assert.doesNotMatch(after, new RegExp(`id="del${v.id}"`)); assert.match(after, new RegExp(`id="del${w.id}"`));
});
test('ลองรหัสผิดซ้ำถูกพักไว้', async () => { const c = client(); await c.get('/login'); let s; for (let i = 0; i < 9; i++) s = (await c.post('/login', { email: 'x@example.com', password: 'bad' })).status; assert.equal(s, 429); });
