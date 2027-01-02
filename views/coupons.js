// โค้ดส่วนลดทุกที่ที่ลูกค้าเห็น: ป้ายเก็บโค้ดในหน้าสินค้า แถวกับหน้าต่างเลือกโค้ดในตะกร้า
import { html, raw, baht, num } from '../lib/html.js';
import { worth } from '../lib/store.js';
import { codesFor, cutOf } from '../lib/wallet.js';
import { csrf } from './layout.js';
import { icon } from './icons.js';

export const keepForm = (c, code, back, button, attrs = '') => html`<form method="post" action="/coupons/keep" ${raw(attrs)}>${csrf(c)}<input type="hidden" name="code" value="${code}"><input type="hidden" name="back" value="${back}">${button}</form>`;
// หน้าสินค้า: ยังไม่ได้เก็บก็ชวนเก็บ และบอกว่าชิ้นนี้ลดได้กี่บาท
export function codesBox(c, p) {
  const all = codesFor(c.db, c.user?.id, p.price).filter((k) => !k.spent), list = all.slice(0, 3), left = list.filter((k) => !k.kept), best = Math.max(0, ...left.map((k) => cutOf(k, p.price))); if (!list.length) return '';
  const tip = !left.length ? 'เก็บโค้ดแล้ว เลือกใช้ได้ตอนสรุปยอด' : best ? html`เก็บโค้ดก่อนซื้อ ชิ้นนี้ลดได้อีก <b>${baht(best)}</b>` : 'เก็บโค้ดไว้ก่อน แล้วเลือกใช้ตอนสรุปยอด';
  const text = (k) => html`<b>${worth(k)}</b> ${k.min_total ? `ครบ ${baht(k.min_total)} ` : ''}`;
  return html`<div class="codes" data-codes><p class="codes__tip">${icon('coupons')}<span>${tip}</span></p><ul>${list.map((k) => html`<li>${k.kept ? html`<span class="code is-kept">${text(k)}<span class="code__do">${icon('check')}เก็บแล้ว</span></span>` : keepForm(c, k.code, `/p/${p.slug}`, html`<input type="hidden" name="p" value="${p.slug}"><button class="code" type="submit" aria-label="เก็บโค้ด ${k.code} ${worth(k)}">${text(k)}<span class="code__do">เก็บโค้ด</span></button>`, 'data-keep')}</li>`)}</ul>${all.length > list.length ? html`<a href="/coupons">ดูโค้ดทั้งหมด</a>` : ''}</div>`;
}

// โค้ดสองประเภท ใช้พร้อมกันได้อย่างละ 1 โค้ด
export const KINDS = [['ship', 'โค้ดส่งฟรี', (k) => k.type === 'shipping'], ['discount', 'โค้ดส่วนลด', (k) => k.type !== 'shipping']];
// ตะกร้าและหน้าชำระเงิน: แถวเดียว กดแล้วเปิดหน้าต่างเลือกโค้ด เลือกได้เรื่อยๆ จนกดปิดเอง
export function couponPick(c, k, back) {
  const all = codesFor(c.db, c.user.id, k.subtotal).filter((x) => !x.spent), now = { ship: k.shipCode, discount: k.code }, bad = { ship: k.shipError, discount: k.couponError }, mine = all.filter((x) => x.kept), more = all.filter((x) => !x.kept).length;
  const used = KINDS.map(([slot]) => now[slot] && c.db.get('SELECT * FROM coupons WHERE code = ?', now[slot])).filter(Boolean), fail = bad.discount || bad.ship, ready = mine.filter((x) => !x.need && !used.some((u) => u.code === x.code)).length;
  const form = (hidden, button) => html`<form method="post" action="/cart/coupon" data-coupon>${csrf(c)}<input type="hidden" name="back" value="${back}">${Object.entries(hidden).map(([n, v]) => html`<input type="hidden" name="${n}" value="${v}">`)}${button}</form>`;
  const row = (x, end, cls = '') => html`<li class="${cls}"><span><b>${worth(x)}</b><span class="muted">${x.code}${x.min_total ? ` ครบ ${baht(x.min_total)}` : ''}</span></span>${end}</li>`;
  const part = ([slot, name, is]) => { const u = used.find(is), rest = mine.filter((x) => is(x) && x.code !== u?.code); return html`<section class="coupon__kind"><h3>${name}</h3>${slot === 'ship' && k.free ? html`<p class="coupon__note">${icon('check')}ยอดนี้ได้ส่งฟรีแล้ว ไม่ต้องใช้โค้ด</p>` : ''}${u || rest.length ? html`<ul class="coupon__list">${u ? row(u, form({ drop: slot }, html`<span class="coupon__on">${icon('check')}ใช้อยู่</span><button class="link" type="submit" aria-label="เอาโค้ด ${u.code} ออก">เอาออก</button>`), 'is-used') : ''}${rest.map((x) => row(x, x.need ? html`<span class="muted">อีก ${baht(x.need)}</span>` : form({ code: x.code }, html`<button class="btn btn--small" type="submit" aria-label="ใช้โค้ด ${x.code}">ใช้โค้ด</button>`), x.need ? 'is-short' : ''))}</ul>` : html`<p class="muted">ยังไม่ได้เก็บ${name}ไว้</p>`}</section>`; };
  return html`<div class="coupon"><button type="button" class="couponrow ${used.length && !fail ? 'is-used' : ''}" popovertarget="coupon" data-dialog="coupon" data-re="couponrow">${icon('coupons')}<span>${used.length ? html`<b>${used.map((u) => u.code).join(' + ')}</b><span>${fail || used.map(worth).join(' และ ')}</span>` : html`<b>โค้ดส่งฟรีและส่วนลด</b><span>${ready ? `มีโค้ดใช้ได้ ${num(ready)} โค้ด` : more && !mine.length ? 'ยังไม่ได้เก็บโค้ด เก็บก่อนแล้วใช้ได้เลย' : 'กรอกรหัสหรือเลือกโค้ดที่เก็บไว้'}</span>`}</span><span class="couponrow__go">${used.length ? 'เปลี่ยน' : 'เลือก'}${icon('right')}</span></button>
<dialog class="sheet sheet--coupon" id="coupon" popover aria-labelledby="coupon-t"><button type="button" class="sheet__x" popovertarget="coupon" popovertargetaction="hide" data-close aria-label="ปิดหน้าต่างโค้ด">${icon('close')}</button><h2 id="coupon-t">เลือกโค้ด</h2><p class="muted">ใช้โค้ดส่งฟรี 1 โค้ด คู่กับโค้ดส่วนลด 1 โค้ดได้</p>
${form({}, html`<label for="code">กรอกรหัส</label><div class="coupon__row"><input id="code" name="code" autocomplete="off" autocapitalize="characters" required maxlength="40"><button class="btn" type="submit">ใช้</button></div>`)}<p class="field__error" data-coupon-error role="alert" hidden></p>
<div data-re="coupon" aria-live="polite">${KINDS.map(part)}${more ? html`<a class="btn btn--wide" href="/coupons?back=${encodeURIComponent(back)}" data-draft>ไปเก็บโค้ดเพิ่ม อีก ${num(more)} โค้ด</a>` : ''}</div></dialog></div>`;
}
