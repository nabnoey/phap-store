// ตะกร้า: ติ๊กเลือกชิ้นที่จะสั่ง ปรับจำนวน ใช้โค้ด และบอกว่าขาดอีกเท่าไรได้ส่งฟรี
import { html, raw, baht, num } from '../../lib/html.js';
import { safePath } from '../../lib/http.js';
import { COLS } from '../../lib/catalog.js';
import { addToCart, useCode, dropCode, setAside, setQty, pickItem, getCart, cartCount, ShopError, MAX_QTY } from '../../lib/store.js';
import { askLogin } from '../../lib/auth.js';
import { whyNot } from '../../lib/wallet.js';
import { back, confirmSheet, csrf, card, photo, price, img, sizeName } from '../../views/layout.js';
import { couponPick } from '../../views/coupons.js';
import { icon } from '../../views/icons.js';
import { stepper } from './product.js';

export const freeBar = (c, k) => (!c.cfg.free_from || !k.buy.length ? '' : html`<div class="tofree ${k.toFree ? '' : 'is-free'}">${icon('truck')}<p>${k.toFree ? html`ซื้ออีก <b>${baht(k.toFree)}</b> ได้ส่งฟรี` : k.shipping ? 'ยอดนี้ยังไม่ถึงส่งฟรี' : html`<b>ได้ส่งฟรีแล้ว</b>`}</p>${k.toFree ? html`<progress max="${c.cfg.free_from}" value="${c.cfg.free_from - k.toFree}" aria-label="ยอดสะสมไปถึงส่งฟรี"></progress>` : ''}</div>`);
export const summary = (k) => html`<h2 class="sum__head">สรุปยอด</h2><dl class="sum__rows"><div><dt>สินค้า ${num(k.count)} ชิ้น</dt><dd>${baht(k.subtotal)}</dd></div>${k.discount ? html`<div class="is-cut"><dt>ส่วนลด ${k.code}</dt><dd>-${baht(k.discount)}</dd></div>` : ''}<div><dt>ค่าส่ง${k.freeship ? html` <span class="muted">ใช้โค้ด ${k.freeship.code}</span>` : ''}</dt><dd data-ship>${k.shipping || !k.buy.length ? baht(k.shipping) : 'ฟรี'}</dd></div><div class="sum__total"><dt>รวม</dt><dd data-total>${baht(k.total)}</dd></div></dl>${k.saved ? html`<p class="sum__saved">ประหยัดไป ${baht(k.saved)}</p>` : ''}`;
export const asideNote = (n) => (n ? `ของที่ค้างชำระ ${num(n)} รายการไม่ถูกรวมด้วย ถ้าจะจ่ายพร้อมกันให้ติ๊กในตะกร้า` : '');

export default function (r, db) {
  r.post('/cart/add', (c) => {
    const json = (c.req.headers.accept || '').includes('application/json'), say = (status, o) => c.send(status, JSON.stringify(o), 'application/json; charset=utf-8');
    try {
      const v = db.get('SELECT v.*, p.name, p.slug, p.image, p.price FROM variants v JOIN goods p ON p.id = v.product_id WHERE v.product_id = ? AND p.active = 1 AND v.size = ? AND v.color = ? AND v.active = 1', Number(c.f('product')) || 0, c.f('size'), c.f('color')), qty = Number(c.f('qty'));
      if (!v) throw new ShopError('เลือกไซซ์และสีก่อน');
      // ต้องเป็นสมาชิกก่อน เข้าสู่ระบบแล้วกลับมาที่สินค้าเดิม สี ไซซ์ และจำนวนที่เลือกไว้ยังอยู่
      if (!c.user) return askLogin(c, `/p/${v.slug}?${new URLSearchParams({ size: v.size, color: v.color, qty: String(qty || 1) })}`, json);
      const aside = db.tx(() => { const n = setAside(db, c.session.cart_id); addToCart(db, c.session.cart_id, v.id, qty); return n; }), note = asideNote(aside); if (!json) { if (note) c.flash(note); return c.redirect('/cart'); }
      const k = getCart(db, c.session.cart_id); return say(200, { count: cartCount(db, c.session.cart_id), name: v.name, kind: `${v.color}, ${sizeName(v.size)}, ${num(qty)} ชิ้น`, image: img(v.image, 160), total: baht(k.subtotal), note, free: !c.cfg.free_from ? '' : k.toFree ? `ซื้ออีก ${baht(k.toFree)} ได้ส่งฟรี` : k.shipping ? '' : 'ได้ส่งฟรีแล้ว' });
    } catch (e) { if (json && e instanceof ShopError) return say(422, { error: e.message }); throw e; }
  });
  r.post('/cart/update', (c) => {
    setQty(db, c.session.cart_id, Number(c.f('variant')) || 0, c.f('do') === 'del' ? 0 : Number(c.f('qty'))); c.redirect('/cart');
  });
  r.post('/cart/pick', (c) => { const all = c.f('variant') === 'all'; pickItem(db, c.session.cart_id, c.f('on') === '1', all ? null : Number(c.f('variant')) || 0); c.redirect('/cart'); });
  r.post('/cart/coupon', (c) => {
    const json = (c.req.headers.accept || '').includes('application/json'), say = (status, o) => c.send(status, JSON.stringify(o), 'application/json; charset=utf-8'), back = safePath(c.f('back'), '/cart'), code = c.f('code', 40).toUpperCase(), drop = c.f('drop', 10); if (!c.user) return askLogin(c, back, json, 'เข้าสู่ระบบก่อนใช้โค้ด');
    const no = code && whyNot(db, c.user.id, code, getCart(db, c.session.cart_id).subtotal); if (no) { if (json) return say(422, { error: no }); throw new ShopError(no); }
    if (code) useCode(db, c.session.cart_id, code); else dropCode(db, c.session.cart_id, drop); return json ? say(200, { ok: true }) : c.redirect(back);
  });

  r.get('/cart', (c) => {
    const k = getCart(db, c.session.cart_id), have = k.lines.map((l) => l.product_id), marks = have.map(() => '?').join(',') || '0';
    // ของชิ้นเล็กที่เติมแล้วถึงส่งฟรี หรือของแนะนำถ้าได้ส่งฟรีแล้ว
    const more = db.all(`SELECT ${COLS} FROM goods p WHERE p.active = 1 AND p.id NOT IN (${marks}) AND EXISTS (SELECT 1 FROM variants v WHERE v.product_id = p.id AND v.active = 1 AND v.stock > 0) ORDER BY ${k.toFree ? `p.price < ${Math.round(k.toFree)}, ABS(p.price - ${Math.round(k.toFree)})` : 'p.featured DESC'}, p.id LIMIT 6`, ...have);
    const extra = html`<section class="sec"><h2 class="sub-head">${k.toFree ? 'เติมอีกชิ้นก็ส่งฟรี' : 'น่าจะชอบ'}</h2><ul class="grid grid--rail">${more.map((p) => html`<li>${card(c, p)}</li>`)}</ul></section><section class="sec" data-seen hidden><h2 class="sub-head">เพิ่งดูไป</h2><div data-seen-list></div></section>`;
    if (!c.user) return c.render({ title: 'ตะกร้า' }, html`<div class="container page"><div class="empty empty--mid"><span class="empty__pic">${icon('orders')}</span><h1 class="page-head">เข้าสู่ระบบก่อนใช้ตะกร้า</h1><p>${k.lines.length ? `ของที่ใส่ไว้ ${num(k.lines.length)} รายการจะตามไปที่บัญชีของคุณ` : 'ของที่ใส่ไว้จะอยู่กับบัญชี เปิดจากเครื่องไหนก็เจอ'}</p><p class="empty__go"><a class="btn btn--primary" href="/login?next=/cart">เข้าสู่ระบบ</a><a class="btn" href="/register?next=/cart">สมัครสมาชิก</a></p></div>${extra}</div>`);
    if (!k.lines.length) return c.render({ title: 'ตะกร้า' }, html`<div class="container page"><div class="empty empty--mid"><span class="empty__pic">${icon('orders')}</span><h1 class="page-head">ตะกร้ายังว่าง</h1><p>หยิบตัวที่ชอบใส่ไว้ แล้วกลับมาสั่งซื้อที่นี่</p><a class="btn btn--primary" href="/shop">ดูสินค้าทั้งหมด</a></div>${extra}</div>`);
    const all = k.lines.every((l) => l.picked), act = (l, body, cls = '') => html`<form class="${cls}" method="post" action="/cart/update">${csrf(c)}<input type="hidden" name="variant" value="${l.variant_id}">${body}</form>`;
    const tick = (id, on, label) => html`<form class="tick" method="post" action="/cart/pick" data-tick>${csrf(c)}<input type="hidden" name="variant" value="${id}"><input type="hidden" name="on" value="${on ? 0 : 1}"><button type="submit" role="checkbox" aria-checked="${on ? 'true' : 'false'}" aria-label="${label}">${icon('check')}</button></form>`;
    c.render({ title: 'ตะกร้า' }, html`<div class="container page">${back('/shop', 'เลือกซื้อสินค้าต่อ')}<h1 class="page-head">ตะกร้า <span class="muted">${num(k.lines.length)} รายการ</span></h1><div class="two"><div class="stack"><div data-re="free">${freeBar(c, k)}</div>${couponPick(c, k, '/cart')}
<div class="box"><div class="lines__all">${tick('all', all, 'เลือกทุกชิ้น')}<span>เลือกทั้งหมด</span><span class="muted">เลือกอยู่ ${num(k.buy.length)} จาก ${num(k.lines.length)}</span></div><ul class="lines">${k.lines.map((l) => html`<li class="${l.picked ? '' : 'is-off'}">${tick(l.variant_id, l.picked, `เลือก ${l.name}`)}<a class="lines__pic" href="/p/${l.slug}" tabindex="-1" aria-hidden="true">${photo(l, { sizes: '112px', cls: 'photo--line', alt: '' })}</a><div class="lines__what"><h2 class="lines__name"><a href="/p/${l.slug}">${l.name}</a></h2><p class="lines__kind">${l.color}, ${sizeName(l.size)}</p>${l.held && !l.picked ? html`<p class="lines__held">ค้างชำระจากครั้งก่อน ติ๊กเพื่อจ่ายพร้อมกัน</p>` : ''}${l.problem ? html`<p class="field__error">${l.problem}${l.stock === 0 ? ' ติ๊กออกแล้วสั่งชิ้นอื่นได้' : ''}</p>` : l.stock <= 5 ? html`<p class="lines__low">เหลือ ${num(l.stock)} ชิ้นสุดท้าย</p>` : ''}<p class="lines__price">${price(l)}</p></div>
<div class="lines__do">${l.stock ? act(l, html`${stepper('qty', l.qty, Math.max(l.qty, Math.min(MAX_QTY, l.stock)), `จำนวน ${l.name}`, `n${l.variant_id}`, `del${l.variant_id}`)}<button class="btn btn--small no-js" type="submit">ปรับ</button>`, 'lines__qty') : ''}<button type="button" class="bin" popovertarget="del${l.variant_id}" data-dialog="del${l.variant_id}" aria-label="ลบ ${l.name}">${icon('trash')}</button>${confirmSheet(`del${l.variant_id}`, 'ยืนยันลบสินค้าชิ้นนี้ไหม', `${l.name} ${l.color}, ${sizeName(l.size)}${l.qty > 1 ? ` ทั้ง ${num(l.qty)} ชิ้น` : ''}`, 'ไม่ลบ', act(l, html`<input type="hidden" name="do" value="del"><button class="btn btn--alert" type="submit">ลบสินค้า</button>`))}</div></li>`)}</ul></div></div>
<aside class="sum box"><div data-re="sum">${summary(k)}</div><a class="btn btn--primary btn--big btn--wide sum__go" href="/checkout" ${k.blocked || !c.cfg.open ? raw('aria-disabled="true"') : ''}>ไปชำระเงิน</a>${c.cfg.open ? '' : html`<p class="alert">${c.cfg.closed_note}</p>`}</aside></div>
<div class="buybar buybar--sum"><p><span class="muted">รวม ${num(k.count)} ชิ้น</span><b data-total>${baht(k.total)}</b></p><a class="btn btn--primary buybar__go" href="/checkout" ${k.blocked || !c.cfg.open ? raw('aria-disabled="true"') : ''}>ไปชำระเงิน</a></div>${extra}</div>`);
  });
}
