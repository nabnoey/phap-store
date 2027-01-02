import { html, raw, baht, num, date, datetime } from '../lib/html.js';
import { placeFields } from '../views/places.js';
import { fullLine } from '../lib/places.js';
import { HttpError } from '../lib/http.js';
import { back, confirmSheet, csrf, from, field, photo, sizeName } from '../views/layout.js';
import { askLogin, limiter } from '../lib/auth.js';
import { getCart, holdPicked, listOf, placeOrder, moveOrder, validateAddress, NEED_ADDRESS, chargeTestCard, sniffImage, shipping, openMethods, payUntil, canAskReturn, closesAt, returnUntil, returnable, askReturn, ShopError, SHIP, METHODS, EVENTS, PAYMENT, REASONS, RETURN_STATUS } from '../lib/store.js';
import { summary, freeBar } from './shop/cart.js';
import { couponPick } from '../views/coupons.js';
import { icon } from '../views/icons.js';
import { qrSvg } from '../lib/qr.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HINT = { promptpay: 'แสดง QR จำลองในหน้าถัดไป', card: 'ใช้ได้เฉพาะเลขบัตรทดสอบ', transfer: 'แนบรูปสลิป แล้วรอร้านตรวจ', cod: 'จ่ายเงินสดตอนรับของ' };

// สี่ขั้นจากสั่งถึงได้รับ ใช้บนหน้าออเดอร์ของลูกค้า
const STEPS = [['pending', 'ชำระเงิน'], ['processing', 'เตรียมของ'], ['shipped', 'จัดส่ง'], ['delivered', 'ได้รับแล้ว']], AT = { pending: 0, review: 0, processing: 1, shipped: 2, delivered: 3 };
export const steps = (o) => (o.status === 'cancelled' ? '' : html`<ol class="steps">${STEPS.map(([k, n], i) => html`<li class="${i < AT[o.status] || o.status === 'delivered' ? 'is-done' : i === AT[o.status] ? 'is-now' : ''}" ${i === AT[o.status] ? raw('aria-current="step"') : ''}><span class="steps__dot">${i < AT[o.status] || o.status === 'delivered' ? icon('check') : i + 1}</span>${o.status === 'review' && !i ? 'ตรวจสลิป' : n}</li>`)}</ol>`);
// ลูกค้ายกเลิกเองได้จนกว่าร้านจะส่งของ ระหว่างร้านตรวจสลิปต้องรอผลก่อน
const mayCancel = (o) => ['pending', 'processing'].includes(o.status);
// ลูกค้ายืนยันรับของเอง กดแล้วออเดอร์จบ เริ่มนับวันขอคืน และเขียนรีวิวได้
export const gotIt = (c, o) => { const id = `got-${o.number}`, days = c.cfg.return_days; return html`<button type="button" class="btn btn--primary" popovertarget="${id}" data-dialog="${id}">ได้รับสินค้าแล้ว</button>${confirmSheet(id, 'ได้รับสินค้าครบแล้วใช่ไหม', `${o.method === 'cod' ? `ยืนยันว่าจ่ายเงินปลายทาง ${baht(o.total)} แล้วและของครบ` : 'ตรวจว่าของครบก่อนกดยืนยัน'} ${days ? `หลังจากนี้ขอคืนได้ภายใน ${num(days)} วัน` : 'ยืนยันแล้วเปลี่ยนกลับไม่ได้'}`, 'ยังไม่ได้รับ', html`<form method="post" action="/order/${o.number}/received">${csrf(c)}<button class="btn btn--primary" type="submit">ยืนยันรับสินค้า</button></form>`)}`; };
export const timeline = (events) => html`<ol class="timeline">${events.map((e) => html`<li><b>${EVENTS[e.status] || e.status}</b>${e.note ? html`<span>${e.note}</span>` : ''}<time class="muted">${datetime(e.at)}</time></li>`)}</ol>`;
export const orderLines = (items) => html`<ul class="lines lines--order">${items.map((i) => html`<li>${photo({ image: i.image, name: i.name }, { sizes: '96px', cls: 'photo--line', alt: '' })}<div class="lines__what"><p class="lines__name">${i.product_slug ? html`<a href="/p/${i.product_slug}">${i.name}</a>` : i.name}</p><p class="muted">${i.color}, ${sizeName(i.size)}, ${num(i.qty)} ชิ้น</p></div><p class="lines__total num">${baht(i.price * i.qty)}</p></li>`)}</ul>`;
export const totals = (o) => html`<dl class="sum__rows"><div><dt>สินค้า</dt><dd>${baht(o.subtotal)}</dd></div>${o.discount ? html`<div><dt>ส่วนลด ${o.coupon}</dt><dd>-${baht(o.discount)}</dd></div>` : ''}<div><dt>${SHIP[o.ship_method]}${o.ship_code ? ` ใช้โค้ด ${o.ship_code}` : ''}</dt><dd>${o.shipping ? baht(o.shipping) : 'ฟรี'}</dd></div><div class="sum__total"><dt>รวม</dt><dd>${baht(o.total)}</dd></div>${o.refunded ? html`<div><dt>คืนเงินแล้ว</dt><dd>-${baht(o.refunded)}</dd></div>` : ''}</dl>`;

export default function (r, db) {
  const tracks = limiter(10, 10 * 6e4);

  function form(c, v, errors = {}, status = 200) {
    const ways = shipping(db), pays = openMethods(db), ship = Object.hasOwn(SHIP, v.ship ?? '') ? v.ship : 'standard', k = getCart(db, c.session.cart_id, ship);
    if (!k.buy.length) return c.redirect('/cart'); holdPicked(db, c.session.cart_id);
    const saved = db.all('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id', c.user.id);
    const t = Object.fromEntries(Object.keys(SHIP).map((s) => { const x = getCart(db, c.session.cart_id, s); return [s, [x.shipping ? baht(x.shipping) : 'ฟรี', baht(x.total), x.total]]; }));
    const f = (n, l, o = {}) => field(n, l, { value: v[n], error: errors[n], ...o });
    c.render({ title: 'ชำระเงิน' }, html`<div class="container page">${back('/cart', 'กลับไปตะกร้า')}<h1 class="page-head">ชำระเงิน</h1>
<p class="alert" role="alert" data-need="${NEED_ADDRESS}" ${errors._ ? '' : 'hidden'}>${errors._ || ''}</p><div class="two"><form class="form checkout" id="checkout" method="post" action="/checkout" data-checkout data-totals="${JSON.stringify(t)}">${csrf(c)}<input type="hidden" name="items" value="${listOf(k.buy)}">${Object.entries(t).map(([s, x]) => html`<input type="hidden" name="expect_${s}" value="${x[2]}">`)}
<fieldset class="group box"><legend>ผู้รับและที่อยู่</legend>${saved.length > 1 ? html`<div class="field"><label for="saved">ที่อยู่ที่บันทึกไว้</label><select id="saved" data-saved>${saved.map((a) => html`<option value="${JSON.stringify([a.name, a.phone, a.line, a.district, a.province, a.postcode, a.sub])}">${a.name}, ${a.line}, ${a.province}</option>`)}</select></div>` : ''}
${f('email', 'อีเมล', { type: 'email', attrs: 'autocomplete="email"' })}<div class="pair">${f('name', 'ชื่อผู้รับ', { attrs: 'autocomplete="name"' })}${f('phone', 'เบอร์โทร', { type: 'tel', attrs: 'autocomplete="tel" inputmode="tel"' })}</div>${placeFields(v, errors)}
<label class="check"><input type="checkbox" name="save" value="1"> บันทึกที่อยู่นี้ไว้ใช้ครั้งหน้า</label></fieldset>
<fieldset class="group box"><legend>วิธีจัดส่ง</legend><div class="choices">${Object.entries(ways).map(([id, s]) => html`<label class="choice"><input type="radio" name="ship" value="${id}" ${id === ship ? 'checked' : ''}><span><b>${s.name}</b><span class="muted">${s.eta}</span></span><span class="num">${t[id][0]}</span></label>`)}</div></fieldset>
<fieldset class="group box"><legend>วิธีชำระเงิน</legend><div class="choices">${Object.entries(pays).map(([id, n]) => html`<label class="choice"><input type="radio" name="method" value="${id}" ${id === (Object.hasOwn(pays, v.method ?? '') ? v.method : Object.keys(pays)[0]) ? 'checked' : ''}><span><b>${n}</b><span class="muted">${HINT[id]}</span></span></label>`)}</div></fieldset>
<div class="box">${field('note', 'หมายเหตุถึงร้าน', { value: v.note, required: false, attrs: 'maxlength="300"' })}</div></form>
<aside class="sum box"><ul class="peek" aria-label="สินค้าที่สั่ง">${k.buy.map((l) => html`<li>${photo(l, { sizes: '72px', alt: `${l.name} ${l.color} ${sizeName(l.size)}` })}<b>x${num(l.qty)}</b></li>`)}</ul><a class="peek__edit" href="/cart">แก้รายการ</a><div data-re="free">${freeBar(c, k)}</div>${couponPick(c, k, '/checkout')}<div data-re="sum">${summary(k)}</div>${c.cfg.open ? '' : html`<p class="alert">${c.cfg.closed_note}</p>`}<button class="btn btn--primary btn--big btn--wide sum__go" type="submit" form="checkout" ${c.cfg.open ? '' : 'disabled'}>สั่งซื้อ</button><p class="muted">ร้านนี้เป็นเดโม ไม่มีการเก็บเงินหรือส่งของจริง</p></aside></div>
<div class="buybar buybar--sum"><p><span class="muted">รวม ${num(k.count)} ชิ้น</span><b data-total>${baht(k.total)}</b></p><button class="btn btn--primary buybar__go" type="submit" form="checkout" ${c.cfg.open ? '' : 'disabled'}>สั่งซื้อ</button></div></div>`, status);
  }

  const member = (c) => { if (!c.user) askLogin(c, '/checkout', false, 'เข้าสู่ระบบก่อนสั่งซื้อ'); };
  r.get('/checkout', member, (c) => {
    const a = db.get('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id LIMIT 1', c.user.id);
    form(c, { email: c.user.email, name: a?.name ?? c.user.name, phone: a?.phone ?? c.user.phone, line: a?.line, district: a?.district, sub: a?.sub, province: a?.province, postcode: a?.postcode });
  });
  r.post('/checkout', member, (c) => {
    const v = Object.fromEntries(['email', 'name', 'phone', 'line', 'district', 'sub', 'province', 'postcode', 'note', 'ship', 'method'].map((k) => [k, c.f(k)]));
    const errors = validateAddress(v);
    if (!EMAIL.test(v.email)) errors.email = 'กรอกอีเมลให้ครบ เช่น name@example.com';
    if (Object.keys(errors).length) return form(c, v, { ...errors, _: ['phone', 'line', 'district', 'sub', 'province', 'postcode'].some((k) => errors[k]) ? NEED_ADDRESS : 'ยังกรอกข้อมูลไม่ครบ ดูช่องที่มีข้อความสีแดง' }, 422);
    let o;
    try { o = placeOrder(db, { cartId: c.session.cart_id, userId: c.user.id, sessionId: c.session.id, email: v.email, address: { ...v, line: fullLine(v) }, shipMethod: v.ship, method: v.method, note: v.note, items: c.form.has('items') ? c.f('items', 2000) : null, expect: /^\d{1,9}$/.test(c.f(`expect_${v.ship}`)) ? Number(c.f(`expect_${v.ship}`)) : null }); }
    catch (e) { if (e instanceof ShopError) return form(c, v, { _: e.message }, 409); throw e; }
    if (c.f('save') && !db.get('SELECT 1 x FROM addresses WHERE user_id = ? AND line = ? AND postcode = ?', c.user.id, v.line, v.postcode))
      db.run('INSERT INTO addresses (user_id,name,phone,line,district,sub,province,postcode,is_default) VALUES (?,?,?,?,?,?,?,?,(SELECT COUNT(*) = 0 FROM addresses WHERE user_id = ?))', c.user.id, v.name, v.phone, v.line, v.district, v.sub, v.province, v.postcode, c.user.id);
    c.redirect(`/order/${o.number}`);
  });

  // ดูออเดอร์ได้เฉพาะเจ้าของบัญชี เบราว์เซอร์ที่สั่ง หรือผู้ที่ยืนยันเลขออเดอร์กับอีเมลแล้ว
  const load = (c) => {
    const o = db.get('SELECT * FROM orders WHERE number = ?', c.params.number);
    const ok = o && ((c.user && o.user_id === c.user.id) || o.session_id === c.session.id || db.get('SELECT 1 x FROM order_access WHERE order_id = ? AND session_id = ?', o.id, c.session.id));
    if (!ok) throw new HttpError(404, 'ไม่พบออเดอร์นี้ ถ้าสั่งจากเครื่องอื่น ใช้หน้าติดตามออเดอร์ด้วยเลขออเดอร์และอีเมล');
    return o;
  };
  const pay = (c, o) => {
    const act = `/order/${o.number}`, until = html`<p class="muted">ชำระภายใน ${datetime(payUntil(db, o.id))}</p>`;
    if (o.method === 'promptpay') return html`<section class="pay box"><h2 class="sub-head">สแกนจ่าย ${baht(o.total)}</h2><div class="pay__qr">${raw(qrSvg(`DEMO ONLY ${o.number} ${o.total} THB`, 'QR จำลอง ไม่ใช่ QR รับเงินจริง'))}<div><p>นี่คือ QR จำลอง แอปธนาคารจะโอนเงินจาก QR นี้ไม่ได้ กดปุ่มเพื่อจำลองว่าธนาคารแจ้งยอดเข้าแล้ว</p>${until}<form method="post" action="${act}/promptpay">${csrf(c)}<button class="btn btn--primary" type="submit">จำลองว่าจ่ายแล้ว</button></form></div></div></section>`;
    if (o.method === 'card') return html`<section class="pay box"><h2 class="sub-head">จ่ายด้วยบัตร ${baht(o.total)}</h2><div><p class="alert">อย่ากรอกบัตรจริง ใช้เลขทดสอบ 4242 4242 4242 4242 เพื่อจ่ายสำเร็จ หรือ 4000 0000 0000 0002 เพื่อดูกรณีถูกปฏิเสธ วันหมดอายุเป็นเดือนใดก็ได้ในอนาคต</p><form class="form" method="post" action="${act}/card" autocomplete="off">${csrf(c)}${field('number', 'เลขบัตรทดสอบ', { attrs: 'inputmode="numeric" maxlength="23" autocomplete="off"' })}<div class="pair">${field('exp', 'หมดอายุ (ดด/ปป)', { attrs: 'maxlength="7" autocomplete="off"' })}${field('cvc', 'CVC', { attrs: 'inputmode="numeric" maxlength="3" autocomplete="off"' })}</div>${until}<button class="btn btn--primary" type="submit">จ่าย ${baht(o.total)}</button></form></div></section>`;
    return html`<section class="pay box"><h2 class="sub-head">โอน ${baht(o.total)} แล้วแนบสลิป</h2><div><dl class="rows rows--small"><div><dt>ธนาคาร</dt><dd>${c.cfg.bank}</dd></div><div><dt>เลขบัญชี</dt><dd>${c.cfg.bank_no}</dd></div><div><dt>ชื่อบัญชี</dt><dd>${c.cfg.bank_name}</dd></div></dl><p>ร้านนี้เป็นเดโม ไม่ต้องโอนจริง แนบรูปใดก็ได้เพื่อทดลองระบบ</p><form class="form" method="post" action="${act}/slip" enctype="multipart/form-data">${csrf(c)}<div class="field"><label for="slip">รูปสลิป</label><input id="slip" name="slip" type="file" accept="image/jpeg,image/png,image/webp" required aria-describedby="h-slip"><p class="field__hint" id="h-slip">JPG, PNG หรือ WebP ไม่เกิน 3 MB</p></div>${until}<button class="btn btn--primary" type="submit">ส่งสลิป</button></form></div></section>`;
  };

  r.get('/order/:number', (c) => {
    const o = load(c), items = db.all('SELECT i.*, (SELECT slug FROM products p WHERE p.id = i.product_id AND p.active = 1) product_slug FROM order_items i WHERE i.order_id = ?', o.id), events = db.all('SELECT * FROM order_events WHERE order_id = ? ORDER BY at, id', o.id);
    const lead = { pending: 'รับออเดอร์แล้ว เหลือแค่ชำระเงิน', review: 'ได้รับสลิปแล้ว ร้านกำลังตรวจ', processing: 'ร้านกำลังเตรียมของ', shipped: 'ของออกจากร้านแล้ว', delivered: 'ได้รับของเรียบร้อย', cancelled: 'ออเดอร์นี้ถูกยกเลิก' }[o.status];
    c.render({ title: `ออเดอร์ ${o.number}` }, html`<div class="container page page--order">${c.user ? back('/account', 'ออเดอร์ของฉัน') : back('/track', 'ติดตามออเดอร์')}<header class="order-head"><div><h1 class="page-head">${lead}</h1><p class="order-id">ออเดอร์ <b class="num">${o.number}</b></p></div>${mayCancel(o) ? html`<div class="order-head__act"><button type="button" class="btn btn--out" popovertarget="cancel" data-dialog="cancel">ยกเลิกออเดอร์</button><p class="muted">ยกเลิกเองได้จนกว่าร้านจะส่งของ</p></div>${confirmSheet('cancel', 'ยืนยันยกเลิกออเดอร์นี้ไหม', o.payment === 'paid' ? `ร้านจะคืนเงิน ${baht(o.total)} ให้ ยกเลิกแล้วเปลี่ยนใจไม่ได้` : 'ยกเลิกแล้วเปลี่ยนใจไม่ได้ ถ้ายังอยากได้ต้องสั่งใหม่', 'ไม่ยกเลิก', html`<form method="post" action="/order/${o.number}/cancel">${csrf(c)}<button class="btn btn--alert" type="submit">ยกเลิกออเดอร์</button></form>`)}` : o.status === 'shipped' ? html`<div class="order-head__act">${gotIt(c, o)}<p class="muted">กดเมื่อได้ของครบแล้ว<br>ถ้าไม่กด ระบบยืนยันให้เอง ${date(closesAt(db, o.id))}</p></div>` : ''}</header>${steps(o)}${o.tracking && ['shipped', 'delivered'].includes(o.status) ? html`<p class="order-id">เลขพัสดุ <b class="num">${o.tracking}</b>${o.carrier ? ` ส่งกับ ${o.carrier}` : ''}</p>` : ''}${o.status === 'pending' ? pay(c, o) : ''}
<div class="two two--order"><div class="box">${orderLines(items)}</div><aside class="sum box"><h2 class="sum__head">สรุปยอด</h2>${totals(o)}<div class="sum__pay"><p>ช่องทางการชำระเงิน : <b>${METHODS[o.method].replace(' QR', '')}${o.card_last4 ? ` ลงท้าย ${o.card_last4}` : ''}</b></p><p>สถานะการชำระเงิน : <b>${PAYMENT[o.payment]}</b></p></div></aside></div>
<div class="two two--even"><section class="box"><h2 class="sub-head">ความเคลื่อนไหว</h2>${timeline(events)}</section><section class="box"><h2 class="sub-head">ส่งไปที่</h2><address>${o.name}<br>${o.line}<br>${o.district} ${o.province} ${o.postcode}<br>${o.phone}</address></section></div>${returnsPart(c, o)}</div>`);
  });
  const returnsPart = (c, o) => {
    const rs = db.all('SELECT * FROM returns WHERE order_id = ? ORDER BY id', o.id), ask = canAskReturn(db, o);
    if (!rs.length && !ask) return '';
    const items = (r) => db.all('SELECT i.name, i.size, i.color, x.qty FROM return_items x JOIN order_items i ON i.id = x.order_item_id WHERE x.return_id = ?', r.id);
    return html`<section class="box box--wide" id="returns"><h2 class="sub-head">คืนสินค้า</h2>${rs.map((r) => html`<div class="ret"><p><b>${RETURN_STATUS[r.status]}</b>${r.amount ? ` ${baht(r.amount)}` : ''} <span class="muted">${date(r.created_at)}</span></p><p>${items(r).map((i, n) => `${n ? ', ' : ''}${i.name} ${i.color} ${sizeName(i.size)} ${num(i.qty)} ชิ้น`)}${items(r).length ? ' ' : ''}(${REASONS[r.reason]})</p>${r.reply ? html`<p>${c.cfg.name}ตอบ: ${r.reply}</p>` : ''}</div>`)}
${ask ? html`<details class="ask"><summary>ขอคืนสินค้า</summary><form class="form" method="post" action="/order/${o.number}/return">${csrf(c)}<p>ขอคืนได้ถึง ${date(returnUntil(db, o.id))} เลือกจำนวนของชิ้นที่จะคืน ชิ้นที่ไม่คืนปล่อยเป็น 0</p><ul class="lines lines--ask">${returnable(db, o.id).filter((i) => i.rest > 0).map((i) => html`<li>${photo({ image: i.image, name: i.name }, { sizes: '80px', cls: 'photo--line', alt: '' })}<label for="r${i.id}"><b>${i.name}</b><span class="muted">${i.color}, ${sizeName(i.size)}</span></label><select id="r${i.id}" name="r${i.id}">${Array.from({ length: i.rest + 1 }, (_, n) => html`<option>${n}</option>`)}</select></li>`)}</ul><div class="field"><label for="reason">เหตุผล</label><select id="reason" name="reason">${Object.entries(REASONS).map(([k, n]) => html`<option value="${k}">${n}</option>`)}</select></div><div class="field"><label for="rnote">รายละเอียด <span class="muted">(ไม่บังคับ)</span></label><textarea id="rnote" name="note" rows="3" maxlength="500"></textarea></div><button class="btn btn--primary" type="submit">ส่งคำขอคืน</button></form></details>` : ''}</section>`;
  };
  r.post('/order/:number/return', (c) => {
    const o = load(c), items = returnable(db, o.id).map((i) => ({ id: i.id, qty: Number(c.f(`r${i.id}`) || 0) }));
    askReturn(db, o.id, { items, reason: c.f('reason', 20), note: c.f('note', 500) });
    c.flash('ส่งคำขอคืนแล้ว ร้านจะตอบกลับในหน้านี้'); c.redirect(`/order/${o.number}#returns`);
  });

  const need = (o, method) => { if (o.method !== method || o.status !== 'pending') throw new ShopError('ออเดอร์นี้ไม่ได้รอชำระด้วยวิธีนี้แล้ว'); };
  r.post('/order/:number/promptpay', (c) => { const o = load(c); need(o, 'promptpay'); moveOrder(db, o.id, 'processing', { note: 'ได้รับยอด PromptPay (จำลอง)' }); c.redirect(`/order/${o.number}`); });
  r.post('/order/:number/card', (c) => { const o = load(c); need(o, 'card'); const last4 = chargeTestCard({ number: c.f('number', 30), exp: c.f('exp', 10), cvc: c.f('cvc', 5) }); moveOrder(db, o.id, 'processing', { note: 'ตัดบัตรทดสอบสำเร็จ (จำลอง)', last4 }); c.redirect(`/order/${o.number}`); });
  r.post('/order/:number/slip', async (c) => {
    const o = load(c); need(o, 'transfer');
    const file = c.form.get('slip');
    if (!file || typeof file === 'string' || !file.size) throw new ShopError('เลือกรูปสลิปก่อน');
    if (file.size > 3 * 1024 * 1024) throw new ShopError('รูปใหญ่เกิน 3 MB');
    const data = Buffer.from(await file.arrayBuffer()), mime = sniffImage(data);
    if (!mime) throw new ShopError('ไฟล์นี้ไม่ใช่รูป JPG, PNG หรือ WebP');
    db.run('INSERT INTO slips VALUES (?,?,?,?) ON CONFLICT (order_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, at = excluded.at', o.id, mime, data, Date.now());
    moveOrder(db, o.id, 'review', { note: 'แนบสลิปแล้ว' }); c.redirect(`/order/${o.number}`);
  });
  r.post('/order/:number/cancel', (c) => { const o = load(c); if (!mayCancel(o)) throw new ShopError('ออเดอร์นี้ยกเลิกเองไม่ได้แล้ว'); moveOrder(db, o.id, 'cancelled', { note: 'ลูกค้ายกเลิก' }); c.flash('ยกเลิกออเดอร์แล้ว'); c.redirect(`/order/${o.number}`); });

  r.post('/order/:number/received', (c) => {
    const o = load(c), to = `/order/${o.number}`;
    if (o.status === 'delivered') return c.redirect(to);
    if (o.status !== 'shipped') throw new ShopError('ยืนยันรับสินค้าได้หลังร้านจัดส่งแล้ว');
    moveOrder(db, o.id, 'delivered', { note: 'ลูกค้ายืนยันรับสินค้า' }); c.flash(c.user && c.user.id === o.user_id ? 'ยืนยันรับสินค้าแล้ว เขียนรีวิวได้ที่ รอรีวิว ในบัญชีของคุณ' : 'ยืนยันรับสินค้าแล้ว ขอบคุณที่อุดหนุน'); c.redirect(to);
  });

  const trackPage = (c, v = {}, error, status = 200) => c.render({ title: 'ติดตามออเดอร์' }, html`<div class="container page narrow">${from(c, '/')}<h1 class="page-head">ติดตามออเดอร์</h1><p>ใช้เลขออเดอร์ที่ขึ้นต้นด้วย PH และอีเมลที่ใช้สั่ง</p>${error ? html`<p class="alert" role="alert">${error}</p>` : ''}<form class="form" method="post" action="/track">${csrf(c)}${field('number', 'เลขออเดอร์', { value: v.number, attrs: 'autocomplete="off"' })}${field('email', 'อีเมล', { value: v.email, type: 'email', attrs: 'autocomplete="email"' })}<button class="btn btn--primary" type="submit">ดูสถานะ</button></form></div>`, status);
  r.get('/track', (c) => trackPage(c));
  r.post('/track', (c) => {
    const v = { number: c.f('number', 20).toUpperCase(), email: c.f('email') };
    if (tracks.blocked(c.ip)) return trackPage(c, v, 'ลองหลายครั้งเกินไป รอ 10 นาทีแล้วลองใหม่', 429);
    const o = db.get('SELECT id, number FROM orders WHERE number = ? AND email = ? COLLATE NOCASE', v.number, v.email);
    if (!o) { tracks.fail(c.ip); return trackPage(c, v, 'ไม่พบออเดอร์ที่ตรงกับเลขและอีเมลนี้', 404); }
    db.run('INSERT OR IGNORE INTO order_access VALUES (?,?)', o.id, c.session.id); c.redirect(`/order/${o.number}`);
  });
}
