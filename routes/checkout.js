import { html, raw, baht, num, date, datetime } from '../lib/html.js';
import { HttpError } from '../lib/http.js';
import { csrf, field, photo, sizeName } from '../views/layout.js';
import { limiter } from '../lib/auth.js';
import { getCart, placeOrder, moveOrder, validateAddress, chargeTestCard, sniffImage, shipping, openMethods, payUntil, canAskReturn, returnUntil, returnable, askReturn, ShopError, SHIP, METHODS, EVENTS, PAYMENT, REASONS, RETURN_STATUS } from '../lib/store.js';
import { summary, couponForm } from './shop.js';
import { qrSvg } from '../lib/qr.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HINT = { promptpay: 'แสดง QR จำลองในหน้าถัดไป', card: 'ใช้ได้เฉพาะเลขบัตรทดสอบ', transfer: 'แนบรูปสลิป แล้วรอร้านตรวจ', cod: 'จ่ายเงินสดตอนรับของ' };

export const timeline = (events) => html`<ol class="timeline">${events.map((e) => html`<li><b>${EVENTS[e.status] || e.status}</b>${e.note ? html`<span>${e.note}</span>` : ''}<time class="muted">${datetime(e.at)}</time></li>`)}</ol>`;
export const orderLines = (items) => html`<ul class="lines lines--order">${items.map((i) => html`<li>${photo({ image: i.image, name: i.name }, { sizes: '96px', cls: 'photo--line', alt: '' })}<div class="lines__what"><p class="lines__name">${i.name}</p><p class="muted">${i.color}, ${sizeName(i.size)}, ${num(i.qty)} ชิ้น</p></div><p class="lines__total num">${baht(i.price * i.qty)}</p></li>`)}</ul>`;
export const totals = (o) => html`<dl class="sum__rows"><div><dt>สินค้า</dt><dd>${baht(o.subtotal)}</dd></div>${o.discount ? html`<div><dt>ส่วนลด ${o.coupon}</dt><dd>-${baht(o.discount)}</dd></div>` : ''}<div><dt>${SHIP[o.ship_method]}</dt><dd>${o.shipping ? baht(o.shipping) : 'ฟรี'}</dd></div><div class="sum__total"><dt>รวม</dt><dd>${baht(o.total)}</dd></div>${o.refunded ? html`<div><dt>คืนเงินแล้ว</dt><dd>-${baht(o.refunded)}</dd></div>` : ''}</dl>`;

export default function (r, db) {
  const tracks = limiter(10, 10 * 6e4);

  function form(c, v, errors = {}, status = 200) {
    const ways = shipping(db), pays = openMethods(db), ship = Object.hasOwn(SHIP, v.ship ?? '') ? v.ship : 'standard', k = getCart(db, c.session.cart_id, ship);
    if (!k.lines.length) return c.redirect('/cart');
    const saved = c.user ? db.all('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id', c.user.id) : [];
    const t = Object.fromEntries(Object.keys(SHIP).map((s) => { const x = getCart(db, c.session.cart_id, s); return [s, [x.shipping ? baht(x.shipping) : 'ฟรี', baht(x.total)]]; }));
    const f = (n, l, o = {}) => field(n, l, { value: v[n], error: errors[n], ...o });
    c.render({ title: 'ชำระเงิน' }, html`<div class="container page"><h1 class="page-head">ชำระเงิน</h1>${c.user ? '' : html`<p>มีบัญชีอยู่แล้ว <a href="/login?next=/checkout">เข้าสู่ระบบ</a> เพื่อใช้ที่อยู่ที่บันทึกไว้ หรือสั่งซื้อต่อได้โดยไม่ต้องสมัคร</p>`}
${errors._ ? html`<p class="alert" role="alert">${errors._}</p>` : ''}<div class="two"><form class="form checkout" id="checkout" method="post" action="/checkout" data-checkout data-totals="${JSON.stringify(t)}">${csrf(c)}
<fieldset class="group"><legend>ผู้รับและที่อยู่</legend>${saved.length > 1 ? html`<div class="field"><label for="saved">ที่อยู่ที่บันทึกไว้</label><select id="saved" data-saved>${saved.map((a) => html`<option value="${JSON.stringify([a.name, a.phone, a.line, a.district, a.province, a.postcode])}">${a.name}, ${a.line}, ${a.province}</option>`)}</select></div>` : ''}
${f('email', 'อีเมล', { type: 'email', attrs: 'autocomplete="email"' })}<div class="pair">${f('name', 'ชื่อผู้รับ', { attrs: 'autocomplete="name"' })}${f('phone', 'เบอร์โทร', { type: 'tel', attrs: 'autocomplete="tel" inputmode="tel"' })}</div>${f('line', 'บ้านเลขที่ ถนน แขวงหรือตำบล', { attrs: 'autocomplete="street-address"' })}<div class="pair pair--3">${f('district', 'เขตหรืออำเภอ', { attrs: 'autocomplete="address-level2"' })}${f('province', 'จังหวัด', { attrs: 'autocomplete="address-level1"' })}${f('postcode', 'รหัสไปรษณีย์', { attrs: 'autocomplete="postal-code" inputmode="numeric" maxlength="5"' })}</div>
${c.user ? html`<label class="check"><input type="checkbox" name="save" value="1"> บันทึกที่อยู่นี้ไว้ใช้ครั้งหน้า</label>` : ''}</fieldset>
<fieldset class="group"><legend>วิธีจัดส่ง</legend><div class="opts">${Object.entries(ways).map(([id, s]) => html`<label class="opt"><input type="radio" name="ship" value="${id}" ${id === ship ? 'checked' : ''}><span><b>${s.name}</b><span class="muted">${s.eta}</span></span><span class="num">${t[id][0]}</span></label>`)}</div></fieldset>
<fieldset class="group"><legend>วิธีชำระเงิน</legend><div class="opts">${Object.entries(pays).map(([id, n]) => html`<label class="opt"><input type="radio" name="method" value="${id}" ${id === (Object.hasOwn(pays, v.method ?? '') ? v.method : Object.keys(pays)[0]) ? 'checked' : ''}><span><b>${n}</b><span class="muted">${HINT[id]}</span></span></label>`)}</div></fieldset>
${field('note', 'หมายเหตุถึงร้าน', { value: v.note, required: false, attrs: 'maxlength="300"' })}</form>
<aside class="sum">${summary(k)}${couponForm(c, k, '/checkout')}${c.cfg.open ? '' : html`<p class="alert">${c.cfg.closed_note}</p>`}<button class="btn btn--primary btn--wide" type="submit" form="checkout" ${c.cfg.open ? '' : 'disabled'}>สั่งซื้อ</button><p class="muted">ร้านนี้เป็นเดโม ไม่มีการเก็บเงินหรือส่งของจริง</p></aside></div></div>`, status);
  }

  r.get('/checkout', (c) => {
    const a = c.user && db.get('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id LIMIT 1', c.user.id);
    form(c, { email: c.user?.email, name: a?.name ?? c.user?.name, phone: a?.phone ?? c.user?.phone, line: a?.line, district: a?.district, province: a?.province, postcode: a?.postcode });
  });
  r.post('/checkout', (c) => {
    const v = Object.fromEntries(['email', 'name', 'phone', 'line', 'district', 'province', 'postcode', 'note', 'ship', 'method'].map((k) => [k, c.f(k)]));
    const errors = validateAddress(v);
    if (!EMAIL.test(v.email)) errors.email = 'กรอกอีเมลให้ครบ เช่น name@example.com';
    if (Object.keys(errors).length) return form(c, v, { ...errors, _: 'ยังกรอกข้อมูลไม่ครบ ดูช่องที่มีข้อความสีแดง' }, 422);
    let o;
    try { o = placeOrder(db, { cartId: c.session.cart_id, userId: c.user?.id ?? null, sessionId: c.session.id, email: v.email, address: v, shipMethod: v.ship, method: v.method, note: v.note }); }
    catch (e) { if (e instanceof ShopError) return form(c, v, { _: e.message }, 409); throw e; }
    if (c.user && c.f('save') && !db.get('SELECT 1 x FROM addresses WHERE user_id = ? AND line = ? AND postcode = ?', c.user.id, v.line, v.postcode))
      db.run('INSERT INTO addresses (user_id,name,phone,line,district,province,postcode,is_default) VALUES (?,?,?,?,?,?,?,(SELECT COUNT(*) = 0 FROM addresses WHERE user_id = ?))', c.user.id, v.name, v.phone, v.line, v.district, v.province, v.postcode, c.user.id);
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
    if (o.method === 'promptpay') return html`<section class="pay"><h2 class="sub-head">สแกนจ่าย ${baht(o.total)}</h2><div class="pay__qr">${raw(qrSvg(`DEMO ONLY ${o.number} ${o.total} THB`, 'QR จำลอง ไม่ใช่ QR รับเงินจริง'))}<div><p>นี่คือ QR จำลอง แอปธนาคารจะโอนเงินจาก QR นี้ไม่ได้ กดปุ่มเพื่อจำลองว่าธนาคารแจ้งยอดเข้าแล้ว</p>${until}<form method="post" action="${act}/promptpay">${csrf(c)}<button class="btn btn--primary" type="submit">จำลองว่าจ่ายแล้ว</button></form></div></div></section>`;
    if (o.method === 'card') return html`<section class="pay"><h2 class="sub-head">จ่ายด้วยบัตร ${baht(o.total)}</h2><div><p class="alert">อย่ากรอกบัตรจริง ใช้เลขทดสอบ 4242 4242 4242 4242 เพื่อจ่ายสำเร็จ หรือ 4000 0000 0000 0002 เพื่อดูกรณีถูกปฏิเสธ วันหมดอายุเป็นเดือนใดก็ได้ในอนาคต</p><form class="form" method="post" action="${act}/card" autocomplete="off">${csrf(c)}${field('number', 'เลขบัตรทดสอบ', { attrs: 'inputmode="numeric" maxlength="23" autocomplete="off"' })}<div class="pair">${field('exp', 'หมดอายุ (ดด/ปป)', { attrs: 'maxlength="7" autocomplete="off"' })}${field('cvc', 'CVC', { attrs: 'inputmode="numeric" maxlength="3" autocomplete="off"' })}</div>${until}<button class="btn btn--primary" type="submit">จ่าย ${baht(o.total)}</button></form></div></section>`;
    return html`<section class="pay"><h2 class="sub-head">โอน ${baht(o.total)} แล้วแนบสลิป</h2><div><dl class="rows rows--small"><div><dt>ธนาคาร</dt><dd>${c.cfg.bank}</dd></div><div><dt>เลขบัญชี</dt><dd>${c.cfg.bank_no}</dd></div><div><dt>ชื่อบัญชี</dt><dd>${c.cfg.bank_name}</dd></div></dl><p>ร้านนี้เป็นเดโม ไม่ต้องโอนจริง แนบรูปใดก็ได้เพื่อทดลองระบบ</p><form class="form" method="post" action="${act}/slip" enctype="multipart/form-data">${csrf(c)}<div class="field"><label for="slip">รูปสลิป</label><input id="slip" name="slip" type="file" accept="image/jpeg,image/png,image/webp" required aria-describedby="h-slip"><p class="field__hint" id="h-slip">JPG, PNG หรือ WebP ไม่เกิน 3 MB</p></div>${until}<button class="btn btn--primary" type="submit">ส่งสลิป</button></form></div></section>`;
  };

  r.get('/order/:number', (c) => {
    const o = load(c), items = db.all('SELECT * FROM order_items WHERE order_id = ?', o.id), events = db.all('SELECT * FROM order_events WHERE order_id = ? ORDER BY at, id', o.id);
    const lead = { pending: 'รับออเดอร์แล้ว เหลือแค่ชำระเงิน', review: 'ได้รับสลิปแล้ว ร้านกำลังตรวจ', processing: 'ร้านกำลังเตรียมของ', shipped: 'ของออกจากร้านแล้ว', delivered: 'ได้รับของเรียบร้อย', cancelled: 'ออเดอร์นี้ถูกยกเลิก' }[o.status];
    c.render({ title: `ออเดอร์ ${o.number}` }, html`<div class="container page"><h1 class="page-head">${lead}</h1><p class="order-id">ออเดอร์ <b class="num">${o.number}</b></p>${o.tracking ? html`<p class="order-id">เลขพัสดุ <b class="num">${o.tracking}</b>${o.carrier ? ` ส่งกับ ${o.carrier}` : ''}</p>` : ''}${o.status === 'pending' ? pay(c, o) : ''}
<div class="two two--order"><div>${orderLines(items)}</div><aside class="sum"><h2 class="sum__head">สรุปยอด</h2>${totals(o)}<p>${METHODS[o.method]}${o.card_last4 ? ` ลงท้าย ${o.card_last4}` : ''}, ${PAYMENT[o.payment]}</p></aside></div>
<div class="two two--even"><section class="part"><h2 class="sub-head">สถานะ</h2>${timeline(events)}</section><section class="part"><h2 class="sub-head">ส่งไปที่</h2><address>${o.name}<br>${o.line}<br>${o.district} ${o.province} ${o.postcode}<br>${o.phone}</address>${['pending', 'processing'].includes(o.status) ? html`<details class="cancel"><summary>ยกเลิกออเดอร์นี้</summary><p>${o.payment === 'paid' ? 'ระบบจะบันทึกว่าคืนเงินแล้ว และคืนสินค้าเข้าสต็อก' : 'สินค้าจะกลับเข้าสต็อก และกู้คืนออเดอร์นี้ไม่ได้'}</p><form method="post" action="/order/${o.number}/cancel">${csrf(c)}<button class="btn" type="submit">ยืนยันยกเลิก</button></form></details>` : ''}</section></div>${returnsPart(c, o)}</div>`);
  });
  const returnsPart = (c, o) => {
    const rs = db.all('SELECT * FROM returns WHERE order_id = ? ORDER BY id', o.id), ask = canAskReturn(db, o);
    if (!rs.length && !ask) return '';
    const items = (r) => db.all('SELECT i.name, i.size, i.color, x.qty FROM return_items x JOIN order_items i ON i.id = x.order_item_id WHERE x.return_id = ?', r.id);
    return html`<section class="part part--wide" id="returns"><h2 class="sub-head">คืนสินค้า</h2>${rs.map((r) => html`<div class="ret"><p><b>${RETURN_STATUS[r.status]}</b>${r.amount ? ` ${baht(r.amount)}` : ''} <span class="muted">${date(r.created_at)}</span></p><p>${items(r).map((i, n) => `${n ? ', ' : ''}${i.name} ${i.color} ${sizeName(i.size)} ${num(i.qty)} ชิ้น`)}${items(r).length ? ' ' : ''}(${REASONS[r.reason]})</p>${r.reply ? html`<p>${c.cfg.name}ตอบ: ${r.reply}</p>` : ''}</div>`)}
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
  r.post('/order/:number/cancel', (c) => { const o = load(c); if (!['pending', 'processing'].includes(o.status)) throw new ShopError('ออเดอร์นี้ยกเลิกเองไม่ได้แล้ว'); moveOrder(db, o.id, 'cancelled', { note: 'ลูกค้ายกเลิก' }); c.redirect(`/order/${o.number}`); });

  const trackPage = (c, v = {}, error, status = 200) => c.render({ title: 'ติดตามออเดอร์' }, html`<div class="container page narrow"><h1 class="page-head">ติดตามออเดอร์</h1><p>ใช้เลขออเดอร์ที่ขึ้นต้นด้วย PH และอีเมลที่ใช้สั่ง</p>${error ? html`<p class="alert" role="alert">${error}</p>` : ''}<form class="form" method="post" action="/track">${csrf(c)}${field('number', 'เลขออเดอร์', { value: v.number, attrs: 'autocomplete="off"' })}${field('email', 'อีเมล', { value: v.email, type: 'email', attrs: 'autocomplete="email"' })}<button class="btn btn--primary" type="submit">ดูสถานะ</button></form></div>`, status);
  r.get('/track', (c) => trackPage(c));
  r.post('/track', (c) => {
    const v = { number: c.f('number', 20).toUpperCase(), email: c.f('email') };
    if (tracks.blocked(c.ip)) return trackPage(c, v, 'ลองหลายครั้งเกินไป รอ 10 นาทีแล้วลองใหม่', 429);
    const o = db.get('SELECT id, number FROM orders WHERE number = ? AND email = ? COLLATE NOCASE', v.number, v.email);
    if (!o) { tracks.fail(c.ip); return trackPage(c, v, 'ไม่พบออเดอร์ที่ตรงกับเลขและอีเมลนี้', 404); }
    db.run('INSERT OR IGNORE INTO order_access VALUES (?,?)', o.id, c.session.id); c.redirect(`/order/${o.number}`);
  });
}
