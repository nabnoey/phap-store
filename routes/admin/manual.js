// เปิดออเดอร์ให้ลูกค้าที่สั่งทางแชตหรือหน้าร้าน ใช้ราคา สต็อก และคูปองชุดเดียวกับหน้าเว็บ
import { html, raw, num, baht } from '../../lib/html.js';
import { placeFields } from '../../views/places.js';
import { fullLine } from '../../lib/places.js';
import { int } from '../../lib/input.js';
import { placeManual, validateAddress, shipping, ShopError, METHODS, CHANNELS } from '../../lib/store.js';
import { csrf, field, sizeName } from '../../views/layout.js';
import { show, head, select, area, toggle, NO_MAIL } from '../../views/admin.js';
import { icon } from '../../views/icons.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/, ROWS = 4, MAX = 30;
export default function ({ get, post }, db) {
  const choices = () => db.all('SELECT v.id, v.sku, v.size, v.color, v.stock, p.name, p.price, p.image FROM variants v JOIN goods p ON p.id = v.product_id WHERE v.active = 1 AND p.active = 1 AND v.stock > 0 ORDER BY p.name, v.id').map((v) => ({ ...v, label: `${v.name} ${v.color} ${sizeName(v.size)} [${v.sku}]` }));
  const page = (c, error, errors = {}, status = 200) => {
    const vs = choices(), v = (k, other = '') => (c.f ? c.f(k) : c.query.get(k) || other), ship = shipping(db), rows = Math.max(ROWS, c.f ? c.form.getAll('item').length : 0);
    const f = (n, l, o = {}) => field(n, l, { value: v(n), error: errors[n], ...o }), typed = (k, i) => (c.f ? String(c.form.getAll(k)[i] ?? '') : '');
    const line = (i) => html`<li class="lineup" data-line><span class="lineup__pic" data-pic></span><span class="field"><label for="i${i}">สินค้า</label><input id="i${i}" name="item" list="goods" value="${typed('item', i)}" autocomplete="off" placeholder="พิมพ์ชื่อ สี หรือ SKU"></span><span class="field"><label for="q${i}">จำนวน</label><input id="q${i}" name="qty" value="${typed('qty', i) || '1'}" inputmode="numeric" maxlength="3"></span><output class="lineup__sum num with-js" data-sum></output></li>`;
    show(c, 'เปิดออเดอร์เอง', html`${head('เปิดออเดอร์เอง', { back: ['/admin/orders', 'ออเดอร์ทั้งหมด'], note: 'สำหรับลูกค้าที่สั่งทางแชตหรือหน้าร้าน ของถูกตัดจากสต็อกทันทีที่บันทึก' })}${error ? html`<p class="alert" role="alert">${error}</p>` : ''}
<form class="split split--order" method="post" action="/admin/orders/new" data-manual data-fees="${JSON.stringify(Object.fromEntries(Object.entries(ship).map(([k, x]) => [k, x.price])))}" data-free="${c.cfg.free_from}">${csrf(c)}<div class="stack"><section class="card"><h2>สินค้า</h2><ul class="lineups" data-lines>${Array.from({ length: rows }, (_, i) => line(i))}</ul><datalist id="goods">${vs.map((x) => html`<option value="${x.label}">${baht(x.price)} เหลือ ${num(x.stock)}</option>`)}</datalist><p class="field__hint">แถวที่ไม่ได้ใช้เว้นว่างไว้ได้</p></section>
<section class="card"><h2>ลูกค้าและที่อยู่</h2><div class="pair">${f('name', 'ชื่อผู้รับ')}${f('phone', 'เบอร์โทร', { attrs: 'inputmode="tel"' })}</div>${f('email', 'อีเมล', { type: 'email', required: false, hint: 'ถ้าไม่มี เว้นว่างได้ ลูกค้าติดตามออเดอร์เองไม่ได้' })}${placeFields(Object.fromEntries(['line', 'province', 'district', 'sub', 'postcode'].map((k) => [k, v(k)])), errors)}</section></div>
<div class="stack"><section class="card"><h2>การขาย</h2>${select('channel', 'ลูกค้าสั่งทางไหน', Object.entries(CHANNELS), v('channel', 'line'))}${select('ship', 'วิธีจัดส่ง', Object.entries(ship).map(([k, x]) => [k, `${x.name} ${baht(x.price)}`]), v('ship', 'standard'))}${select('method', 'วิธีชำระเงิน', Object.entries(METHODS), v('method', 'transfer'))}${toggle('paid', 'ได้รับเงินแล้ว', c.f ? c.f('paid') : false, 'ออเดอร์จะไปอยู่ในขั้นแพ็กของทันที')}${f('coupon', 'โค้ด', { required: false, hint: 'ใช้โค้ดส่วนลดคู่กับโค้ดส่งฟรีได้ เว้นวรรคระหว่างโค้ด', attrs: 'maxlength="45" autocomplete="off"' })}${area('note', 'หมายเหตุจากลูกค้า', { value: v('note'), rows: 2, max: 500 })}</section>
<section class="card card--sum"><dl class="sum__rows with-js" data-total hidden><div><dt>สินค้า</dt><dd data-goods></dd></div><div><dt>ค่าส่ง</dt><dd data-shipping></dd></div><div class="sum__total"><dt>รวมก่อนหักโค้ด</dt><dd data-all></dd></div></dl><button class="btn btn--primary btn--wide" type="submit">${icon('check')}บันทึกออเดอร์</button></section></div>
<script type="application/json" data-goods-list>${raw(JSON.stringify(vs.map((x) => [x.label, x.price, x.stock, x.image.replaceAll('{w}', '330')])).replace(/</g, '\\u003c'))}</script></form>`, status);
  };
  get('money', '/admin/orders/new', (c) => page(c));
  post('money', '/admin/orders/new', (c) => {
    const address = Object.fromEntries(['name', 'phone', 'line', 'district', 'sub', 'province', 'postcode'].map((k) => [k, c.f(k, k === 'line' ? 300 : 120)])), errors = validateAddress(address), email = c.f('email').toLowerCase();
    if (email && !EMAIL.test(email)) errors.email = 'อีเมลไม่ถูกต้อง';
    try {
      const vs = choices(), by = new Map([...vs.map((x) => [x.label, x]), ...vs.map((x) => [x.sku, x])]), qty = c.form.getAll('qty'), lines = [];
      c.form.getAll('item').slice(0, MAX).forEach((t, i) => {
        t = String(t).trim(); if (!t) return;
        const x = by.get(t); if (!x) throw new ShopError(`ไม่พบสินค้า “${t.slice(0, 60)}” เลือกจากรายการที่ขึ้นมา`);
        lines.push({ variantId: x.id, qty: int(qty[i] ?? '', `จำนวนของ ${x.name} `, { min: 1, max: 999 }) });
      });
      if (!lines.length) throw new ShopError('เลือกสินค้าอย่างน้อย 1 รายการ');
      if (Object.keys(errors).length) return page(c, 'ข้อมูลลูกค้ายังไม่ครบ ดูช่องที่เน้นไว้', errors, 422);
      // ไม่มีอีเมล ใช้เบอร์โทรแทนตัวลูกค้า ออเดอร์ของคนเดียวกันจะได้รวมกัน
      const who = email || `${address.phone.replace(/\D/g, '')}${NO_MAIL}`, user = email ? db.get('SELECT id FROM users WHERE email = ?', email)?.id ?? null : null;
      const o = placeManual(db, { lines, coupon: c.f('coupon', 45).toUpperCase(), paid: Boolean(c.f('paid')), by: c.user.id, userId: user, email: who, address: { ...address, line: fullLine(address) }, shipMethod: c.f('ship', 20), method: c.f('method', 20), channel: c.f('channel', 20), note: c.f('note', 500) });
      c.log('เปิดออเดอร์เอง', o.number, `/admin/orders/${o.number}`); c.flash('เปิดออเดอร์แล้ว ของถูกตัดจากสต็อกเรียบร้อย'); c.redirect(`/admin/orders/${o.number}`);
    } catch (e) { if (!(e instanceof ShopError)) throw e; page(c, e.message, errors, 422); }
  });
}
