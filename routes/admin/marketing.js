// คูปองและรีวิว
import { shotsOf } from '../../lib/reviews.js';
import { shots } from '../../views/reviews.js';
import { html, num, baht, date } from '../../lib/html.js';
import { HttpError } from '../../lib/http.js';
import { ask, oneOf, pageAt, linker, int, fromIso, isoDay } from '../../lib/input.js';
import { ShopError, NET, PAID, worth } from '../../lib/store.js';
import { FITS } from '../../lib/catalog.js';
import { csrf, field, pager } from '../../views/layout.js';
import { show, head, tabs, tag, thumb, empty, select, area, toggle } from '../../views/admin.js';
import { icon } from '../../views/icons.js';

const TYPE = { percent: 'ลดเป็นเปอร์เซ็นต์', fixed: 'ลดเป็นบาท', shipping: 'ส่งธรรมดาฟรี' };
const state = (k, now = Date.now()) => (!k.active ? ['plain', 'ปิดอยู่'] : k.starts_at > now ? ['sky', `เริ่ม ${date(k.starts_at)}`] : k.expires_at && k.expires_at < now ? ['clay', 'หมดอายุแล้ว'] : k.max_uses != null && k.used >= k.max_uses ? ['clay', 'ใช้ครบแล้ว'] : ['moss', 'ใช้ได้อยู่']);

export default function ({ get, post }, db) {
  const page = (c, error) => {
    const ks = db.all(`SELECT k.*, (SELECT COALESCE(SUM(${NET}), 0) FROM orders o WHERE k.code IN (o.coupon, o.ship_code) AND ${PAID}) sales, (SELECT COALESCE(SUM(o.discount), 0) FROM orders o WHERE k.code IN (o.coupon, o.ship_code) AND ${PAID}) given FROM coupons k ORDER BY k.active DESC, k.code`), code = ask(c, 'edit', 20).toUpperCase(), now = ks.find((k) => k.code === code);
    const v = error ? Object.fromEntries(['code', 'type', 'value', 'min_total', 'max_uses', 'starts', 'expires', 'once', 'shown'].map((k) => [k, c.f(k)])) : now ? { ...now, value: now.type === 'shipping' ? '' : now.value, min_total: now.min_total || '', starts: now.starts_at ? isoDay(now.starts_at) : '', expires: now.expires_at ? isoDay(now.expires_at) : '' } : {};
    const n = (k, l, o = {}) => field(k, l, { value: v[k], required: false, quiet: true, ...o, attrs: 'inputmode="numeric" maxlength="8"' });
    show(c, 'คูปอง', html`${head('คูปอง')}<div class="split split--order"><section class="card card--list">${ks.length ? html`<table class="list list--coupons"><thead><tr><th>โค้ด</th><th>เงื่อนไข</th><th>สถานะ</th><th class="num">ใช้แล้ว</th><th class="num">ยอดที่ได้</th><th><span class="visually-hidden">จัดการ</span></th></tr></thead><tbody>${ks.map((k) => { const [tone, text] = state(k); return html`<tr><td class="k-code"><b>${k.code}</b><span class="muted">${worth(k)}</span></td><td class="k-rule">${k.min_total ? `ซื้อครบ ${baht(k.min_total)}` : 'ไม่มีขั้นต่ำ'}<span class="muted">${[k.once ? 'คนละครั้ง' : '', k.expires_at ? `ถึง ${date(k.expires_at)}` : 'ไม่มีวันหมดอายุ'].filter(Boolean).join(', ')}</span></td><td class="k-state"><span class="tags">${tag(tone, text)}${k.shown ? tag('butter', 'โชว์หน้าร้าน') : ''}</span></td><td class="num k-used">${num(k.used)}${k.max_uses != null ? ` จาก ${num(k.max_uses)}` : ''}</td><td class="num k-sum">${baht(k.sales)}<span class="muted">ลดไป ${baht(k.given)}</span></td><td class="k-act"><a href="/admin/coupons?edit=${encodeURIComponent(k.code)}#edit" aria-label="แก้โค้ด ${k.code}">แก้</a><form method="post" action="/admin/coupons/toggle">${csrf(c)}<input type="hidden" name="code" value="${k.code}"><button class="link" type="submit" aria-label="${k.active ? 'ปิด' : 'เปิด'}โค้ด ${k.code}">${k.active ? 'ปิดใช้' : 'เปิดใช้'}</button></form></td></tr>`; })}</tbody></table>` : empty('coupons', 'ยังไม่มีคูปอง', 'สร้างโค้ดแรกได้จากฟอร์มข้างๆ')}</section>
<section class="card" id="edit"><h2>${now ? `แก้โค้ด ${now.code}` : 'สร้างคูปอง'}</h2>${error ? html`<p class="alert" role="alert">${error}</p>` : ''}<form class="act" method="post" action="/admin/coupons">${csrf(c)}${now ? html`<input type="hidden" name="edit" value="${now.code}"><input type="hidden" name="code" value="${now.code}">` : field('code', 'โค้ด', { value: v.code, hint: 'A-Z และตัวเลข 3 ถึง 20 ตัว', attrs: 'maxlength="20" autocomplete="off"' })}${select('type', 'ลดแบบไหน', Object.entries(TYPE), v.type)}<div class="pair">${n('value', 'ลดเท่าไร', { hint: 'ส่งฟรีไม่ต้องใส่' })}${n('min_total', 'ซื้อครบ (บาท)', { hint: 'ว่าง = ไม่มีขั้นต่ำ' })}</div>${field('starts', 'เริ่มวันที่', { value: v.starts, type: 'date', required: false })}${field('expires', 'ถึงวันที่', { value: v.expires, type: 'date', required: false })}${n('max_uses', 'ใช้ได้ทั้งหมดกี่ครั้ง', { hint: 'เว้นว่าง = ไม่จำกัด' })}${toggle('once', 'ใช้ได้คนละครั้ง', v.once, 'นับจากอีเมลที่สั่งซื้อ')}${toggle('shown', 'โชว์ให้ลูกค้าเห็น', v.shown, 'ขึ้นในหน้ารวมโค้ดและหน้าสินค้า ลูกค้าต้องเก็บก่อนใช้ ปิดไว้ถ้าเป็นโค้ดเฉพาะกลุ่ม')}<button class="btn btn--primary" type="submit">${now ? 'บันทึกคูปอง' : 'สร้างคูปอง'}</button>${now ? html`<a href="/admin/coupons">ยกเลิกการแก้</a>` : ''}</form></section></div>`, error ? 422 : 200);
  };
  get('marketing', '/admin/coupons', (c) => page(c));
  post('marketing', '/admin/coupons', (c) => {
    try {
      const code = c.f('code', 20).toUpperCase(), type = c.f('type'), edit = c.f('edit', 20) === code && Boolean(code), have = db.get('SELECT * FROM coupons WHERE code = ?', code);
      if (!/^[A-Z0-9]{3,20}$/.test(code)) throw new ShopError('โค้ดใช้ A-Z และตัวเลข 3 ถึง 20 ตัว');
      if (!Object.hasOwn(TYPE, type)) throw new ShopError('เลือกว่าจะลดแบบไหน');
      if (have && !edit) throw new ShopError('มีโค้ดนี้อยู่แล้ว'); if (!have && edit) throw new ShopError('ไม่พบโค้ดนี้แล้ว');
      const value = type === 'shipping' ? 0 : int(c.f('value'), type === 'percent' ? 'เปอร์เซ็นต์ที่ลด' : 'จำนวนเงินที่ลด', { min: 1, max: type === 'percent' ? 100 : 1e6 }), from = c.f('starts') ? fromIso(c.f('starts')) : null, to = c.f('expires') ? fromIso(c.f('expires'), true) : null;
      if (Number.isNaN(from) || Number.isNaN(to)) throw new ShopError('วันที่ไม่ถูกต้อง'); if (from && to && from > to) throw new ShopError('วันเริ่มต้องมาก่อนวันหมดอายุ');
      const v = [type, value, int(c.f('min_total'), 'ยอดขั้นต่ำ', { empty: 0 }), int(c.f('max_uses'), 'จำนวนครั้ง', { min: 1, empty: 'null' }), from, to, c.f('once') ? 1 : 0, c.f('shown') ? 1 : 0];
      if (edit) db.run('UPDATE coupons SET type=?,value=?,min_total=?,max_uses=?,starts_at=?,expires_at=?,once=?,shown=? WHERE code=?', ...v, code);
      else db.run('INSERT INTO coupons (type,value,min_total,max_uses,starts_at,expires_at,once,shown,code) VALUES (?,?,?,?,?,?,?,?,?)', ...v, code);
      c.log(edit ? 'แก้คูปอง' : 'สร้างคูปอง', code, '/admin/coupons'); c.flash(edit ? `บันทึกโค้ด ${code} แล้ว` : `สร้างโค้ด ${code} แล้ว`); c.redirect('/admin/coupons');
    } catch (e) { if (!(e instanceof ShopError)) throw e; if (c.f('edit')) c.query.set('edit', c.f('edit', 20)); page(c, e.message); }
  });
  post('marketing', '/admin/coupons/toggle', (c) => {
    const k = db.get('UPDATE coupons SET active = 1 - active WHERE code = ? RETURNING code, active', c.f('code', 20)); if (!k) throw new ShopError('ไม่พบโค้ดนี้แล้ว');
    c.log(k.active ? 'เปิดคูปอง' : 'ปิดคูปอง', k.code, '/admin/coupons'); c.flash(`${k.active ? 'เปิดใช้' : 'ปิดใช้'}โค้ด ${k.code} แล้ว`); c.redirect('/admin/coupons');
  });

  const SHOW = { '': ['ยังไม่ตอบ', "r.reply = '' AND r.hidden = 0"], all: ['ทั้งหมด', '1'], low: ['ไม่เกิน 3 คะแนน', 'r.rating <= 3'], fit: ['ไซซ์ไม่พอดี', "r.fit IN ('small', 'large')"], hidden: ['ซ่อนอยู่', 'r.hidden = 1'] };
  get('marketing', '/admin/reviews', (c) => {
    const s = oneOf(ask(c, 'show'), SHOW), to = linker('/admin/reviews', { show: s }), count = (k) => db.get(`SELECT COUNT(*) n FROM reviews r WHERE ${SHOW[k][1]}`).n, [at, pages] = pageAt(c, count(s), 20);
    const rs = db.all(`SELECT r.*, u.name, u.email, p.name product, p.slug, p.image FROM reviews r JOIN users u ON u.id = r.user_id JOIN products p ON p.id = r.product_id WHERE ${SHOW[s][1]} ORDER BY r.created_at DESC LIMIT 20 OFFSET ?`, (at - 1) * 20), avg = db.get('SELECT AVG(rating) a, COUNT(rating) n FROM reviews WHERE hidden = 0'), media = shotsOf(db, rs.map((r) => r.id));
    show(c, 'รีวิว', html`${head('รีวิว', { note: avg.a ? `เฉลี่ย ${avg.a.toFixed(1)} เต็ม 5 จาก ${num(avg.n)} รีวิวที่แสดงอยู่` : '' })}<section class="card card--list">${tabs('กลุ่มรีวิว', Object.entries(SHOW).map(([k, [n]]) => [to({ show: k }), n, count(k), k === s]))}
${rs.length ? html`<ul class="revs">${rs.map((r) => html`<li>${thumb(r.image, 'thumb--big')}<div class="revs__body"><p class="revs__top"><b>${r.rating ? `${num(r.rating)} เต็ม 5` : 'ไม่ได้ให้ดาว'}</b>${r.rating && r.rating <= 3 ? tag('pink', 'ควรตอบก่อน') : ''}${r.fit === 'small' || r.fit === 'large' ? tag('butter', `ไซซ์${FITS[r.fit]}`) : ''}${r.hidden ? tag('plain', 'ซ่อนอยู่') : ''}<a href="/p/${r.slug}#reviews">${r.product}</a><span class="muted">${r.name} ${date(r.created_at)}</span></p>${r.body ? html`<p class="revs__say">${r.body}</p>` : ''}${shots(media.get(r.id), r.name)}
<form class="act" method="post" action="/admin/reviews/${r.id}">${csrf(c)}<label class="visually-hidden" for="r${r.id}">คำตอบถึง ${r.name}</label><textarea id="r${r.id}" name="reply" rows="2" maxlength="500" placeholder="ตอบในนามร้าน">${r.reply}</textarea><div class="act act--row"><button class="btn btn--small" name="do" value="reply" type="submit">${icon('chat')}${r.reply ? 'แก้คำตอบ' : 'ตอบ'}</button><button class="link" name="do" value="hide" type="submit">${r.hidden ? 'แสดงในหน้าร้าน' : 'ซ่อนจากหน้าร้าน'}</button></div></form></div></li>`)}</ul>${pager(c, at, pages)}` : empty('reviews', s === '' ? 'ตอบครบทุกรีวิวแล้ว' : 'ไม่มีรีวิวในกลุ่มนี้', 'ลูกค้าเขียนรีวิวได้หลังได้รับของแล้ว')}</section>`);
  });
  post('marketing', '/admin/reviews/:id', (c) => {
    const r = db.get('SELECT r.*, p.name product FROM reviews r JOIN products p ON p.id = r.product_id WHERE r.id = ?', Number(c.params.id) || 0); if (!r) throw new HttpError(404, 'ไม่พบรีวิวนี้');
    if (c.f('do') === 'hide') { db.run('UPDATE reviews SET hidden = 1 - hidden WHERE id = ?', r.id); c.log(r.hidden ? 'แสดงรีวิว' : 'ซ่อนรีวิว', r.product, '/admin/reviews?show=all'); c.flash(r.hidden ? 'รีวิวกลับขึ้นหน้าร้านแล้ว' : 'ซ่อนรีวิวจากหน้าร้านแล้ว'); }
    else { const reply = c.f('reply', 500); if (!reply && !r.reply) throw new ShopError('พิมพ์คำตอบก่อน'); db.run('UPDATE reviews SET reply = ?, replied_at = ? WHERE id = ?', reply, reply ? Date.now() : null, r.id); c.log(reply ? 'ตอบรีวิว' : 'ลบคำตอบรีวิว', r.product, '/admin/reviews?show=all'); c.flash(reply ? 'คำตอบขึ้นใต้รีวิวในหน้าสินค้าแล้ว' : 'ลบคำตอบแล้ว'); }
    c.redirect('/admin/reviews');
  });
}
