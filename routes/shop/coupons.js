// หน้ารวมโค้ด: เก็บไว้ในบัญชีก่อน แล้วเลือกใช้ตอนสรุปยอด
import { html, baht, num, date } from '../../lib/html.js';
import { safePath } from '../../lib/http.js';
import { askLogin } from '../../lib/auth.js';
import { COLS } from '../../lib/catalog.js';
import { worth, ShopError } from '../../lib/store.js';
import { codesFor, keep } from '../../lib/wallet.js';
import { codesBox, keepForm, KINDS } from '../../views/coupons.js';
import { from, back } from '../../views/layout.js';
import { icon } from '../../views/icons.js';

export default function (r, db) {
  // มาจากหน้าสรุปคำสั่งซื้อหรือตะกร้า เก็บโค้ดเสร็จแล้วย้อนกลับไปที่เดิม ไม่ใช่หน้าแรก
  const HOME = { '/checkout': 'กลับไปสรุปคำสั่งซื้อ', '/cart': 'กลับไปตะกร้า' }, came = (c) => { const b = c.query.get('back'); return Object.hasOwn(HOME, b || '') ? b : ''; };
  r.get('/coupons', (c) => {
    const way = came(c), here = `/coupons${way ? `?back=${encodeURIComponent(way)}` : ''}`;
    const at = (x) => (x.spent ? 2 : x.kept ? 1 : 0), all = codesFor(db, c.user?.id).map((x, i) => [at(x), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]), left = all.filter((x) => !x.kept && !x.spent);
    const rules = (x) => [x.min_total ? `ซื้อครบ ${baht(x.min_total)}` : 'ไม่มีขั้นต่ำ', x.type === 'shipping' ? 'เฉพาะส่งธรรมดา' : '', x.once ? 'ใช้ได้คนละครั้ง' : '', x.max_uses != null ? `เหลือ ${num(x.max_uses - x.used)} สิทธิ์` : '', x.expires_at ? `ถึง ${date(x.expires_at)}` : ''].filter(Boolean);
    const act = (x) => (x.spent ? html`<span class="ticket__kept">ใช้แล้ว</span>` : x.kept ? html`<span class="ticket__kept">${icon('check')}เก็บแล้ว</span>` : keepForm(c, x.code, here, html`<button class="btn btn--primary" type="submit" aria-label="เก็บโค้ด ${x.code}">เก็บโค้ด</button>`));
    c.render({ title: 'โค้ดส่วนลด', description: 'เก็บโค้ดส่วนลดไว้ในบัญชี แล้วเลือกใช้ตอนสรุปยอด' }, html`<div class="container page">${way ? back(way, HOME[way]) : from(c, '/')}<div class="codes-head"><div><h1 class="page-head">โค้ดส่งฟรีและโค้ดส่วนลด</h1><p>เก็บไว้ก่อน แล้วเลือกใช้ตอนสรุปยอด หนึ่งออเดอร์ใช้โค้ดส่งฟรี 1 โค้ดคู่กับโค้ดส่วนลด 1 โค้ดได้</p></div>${left.length > 1 ? keepForm(c, '*', here, html`<button class="btn" type="submit">เก็บทั้งหมด ${num(left.length)} โค้ด</button>`) : ''}</div>
${all.length ? KINDS.map(([slot, name, is]) => { const list = all.filter(is); return list.length ? html`<section class="tickets__kind tickets__kind--${slot}"><h2 class="sub-head">${name}</h2><ul class="tickets">${list.map((x) => html`<li class="ticket ${x.spent ? 'is-spent' : ''}" id="${x.code}"><p class="ticket__worth">${worth(x)}</p><div class="ticket__what"><h3>${x.code}</h3><ul>${rules(x).map((t) => html`<li>${t}</li>`)}</ul></div><div class="ticket__do">${act(x)}</div></li>`)}</ul></section>` : ''; }) : html`<div class="empty"><h2>ตอนนี้ยังไม่มีโค้ดให้เก็บ</h2><p>มีโค้ดใหม่เมื่อไรจะขึ้นที่หน้านี้</p><a class="btn" href="/shop">ดูสินค้าทั้งหมด</a></div>`}</div>`);
  });

  r.post('/coupons/keep', (c) => {
    const json = (c.req.headers.accept || '').includes('application/json'), to = safePath(c.f('back'), '/coupons'), say = (status, o) => c.send(status, JSON.stringify(o), 'application/json; charset=utf-8');
    if (!c.user) return askLogin(c, to, json, 'เข้าสู่ระบบก่อนเก็บโค้ด โค้ดจะอยู่ในบัญชีของคุณ');
    try {
      const got = keep(db, c.user.id, c.f('code', 40).toUpperCase()), text = got.length > 1 ? `เก็บแล้ว ${num(got.length)} โค้ด เลือกใช้ได้ตอนสรุปยอด` : got.length ? `เก็บโค้ด ${got[0]} แล้ว เลือกใช้ได้ตอนสรุปยอด` : 'เก็บโค้ดนี้ไว้แล้ว';
      if (!json) { c.flash(text); return c.redirect(to); }
      const p = db.get(`SELECT ${COLS} FROM goods p WHERE p.slug = ? AND p.active = 1`, c.f('p', 120)); return say(200, { text, html: p ? String(codesBox(c, p)) : '' });
    } catch (e) { if (json && e instanceof ShopError) return say(422, { error: e.message }); throw e; }
  });
}
