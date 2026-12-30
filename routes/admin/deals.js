// แฟลชเซล: เลือกสินค้า เปอร์เซ็นต์ และช่วงเวลา ราคาหน้าร้านเปลี่ยนและกลับเองตามเวลา ไม่ต้องไล่แก้ทีละชิ้น
import { html, num, baht, datetime } from '../../lib/html.js';
import { HttpError } from '../../lib/http.js';
import { int, isoMinute, fromMinute } from '../../lib/input.js';
import { ShopError } from '../../lib/store.js';
import { csrf, field } from '../../views/layout.js';
import { show, head, tag, pics, empty, picker, pickable } from '../../views/admin.js';
import { icon } from '../../views/icons.js';

const H = 36e5, state = (d, now = Date.now()) => (d.ends_at <= now ? ['plain', 'จบแล้ว'] : d.starts_at > now ? ['sky', 'รอเริ่ม'] : ['pink', 'กำลังขาย']);
export const left = (ms) => { const m = Math.max(0, Math.round(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60); return d ? `${num(d)} วัน ${num(h)} ชม.` : h ? `${num(h)} ชม. ${num(m % 60)} นาที` : `${num(m)} นาที`; };
// ขายได้ในช่วงดีล ไม่นับออเดอร์ที่ยกเลิกหรือยังไม่จ่าย
export const dealSales = (db, d) => db.get("SELECT COALESCE(SUM(i.qty), 0) qty, COALESCE(SUM(i.qty * i.price), 0) total FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.status NOT IN ('cancelled', 'pending') AND o.created_at >= ? AND o.created_at < ? AND i.product_id IN (SELECT product_id FROM deal_items WHERE deal_id = ?)", d.starts_at, Math.min(d.ends_at, Date.now()), d.id);
export const dealItems = (db, id) => db.all('SELECT p.* FROM products p JOIN deal_items i ON i.product_id = p.id WHERE i.deal_id = ? ORDER BY p.featured DESC, p.id', id);

export default function ({ get, post }, db) {
  const find = (c) => { const d = db.get('SELECT * FROM deals WHERE id = ?', Number(c.params.id) || 0); if (!d) throw new HttpError(404, 'ไม่พบแฟลชเซลนี้'); return d; };
  get('marketing', '/admin/deals', (c) => {
    const now = Date.now(), ds = db.all('SELECT * FROM deals ORDER BY ends_at <= ?, starts_at > ?, CASE WHEN ends_at <= ? THEN -ends_at ELSE starts_at END', now, now, now);
    show(c, 'แฟลชเซล', html`${head('แฟลชเซล', { note: 'ถึงเวลาแล้วราคาหน้าร้านลดเอง จบแล้วกลับเป็นราคาเดิมเอง', actions: html`<a class="btn btn--primary" href="/admin/deals/new">${icon('plus')}จัดแฟลชเซล</a>` })}${ds.length ? html`<ul class="dealist">${ds.map((d) => { const [tone, text] = state(d, now), items = dealItems(db, d.id), s = dealSales(db, d), live = tone === 'pink'; return html`<li class="card ${live ? 'card--live' : ''}"><div class="dealist__top"><h2><a class="strong" href="/admin/deals/${d.id}">${d.name}</a></h2>${tag(tone, text)}${tag('butter', `ลด ${num(d.percent)}%`)}</div><p class="muted">${datetime(d.starts_at)} ถึง ${datetime(d.ends_at)}${live ? html` <b>เหลือ ${left(d.ends_at - now)}</b>` : d.starts_at > now ? html` <b>เริ่มในอีก ${left(d.starts_at - now)}</b>` : ''}</p>
<div class="dealist__mid"><p>${pics(items, 6)}<span class="muted">${num(items.length)} สินค้า</span></p><dl class="stats stats--tight"><div class="stat"><dt>ขายได้</dt><dd>${num(s.qty)} ชิ้น</dd></div><div class="stat"><dt>ยอดขาย</dt><dd>${baht(s.total)}</dd></div></dl></div>
<div class="act act--row"><a class="btn btn--small" href="/admin/deals/${d.id}">${d.ends_at > now ? 'แก้' : 'ดูและใช้ซ้ำ'}</a>${live ? html`<form method="post" action="/admin/deals/${d.id}/end">${csrf(c)}<button class="btn btn--small" type="submit">จบตอนนี้</button></form>` : ''}${live ? '' : html`<form method="post" action="/admin/deals/${d.id}/delete">${csrf(c)}<button class="link" type="submit" aria-label="ลบ ${d.name}">ลบ</button></form>`}</div></li>`; })}</ul>` : html`<section class="card">${empty('bolt', 'ยังไม่เคยจัดแฟลชเซล', 'เลือกสินค้า ใส่เปอร์เซ็นต์ที่ลด แล้วตั้งเวลา หน้าแรกจะขึ้นเวลานับถอยหลังให้เอง', html`<a class="btn btn--primary" href="/admin/deals/new">จัดแฟลชเซลแรก</a>`)}</section>`}`);
  });

  const page = (c, error) => {
    const isNew = c.params.id === 'new', d = isNew ? null : find(c), now = Date.now(), over = d && d.ends_at <= now, start = Math.ceil(now / H) * H;
    const had = error ? c.form.getAll('p').map(Number) : d ? db.all('SELECT product_id id FROM deal_items WHERE deal_id = ?', d.id).map((x) => x.id) : (c.query.get('ids') || '').split(',').map(Number), on = new Set(had);
    const v = error ? { name: c.f('name', 60), percent: c.f('percent', 3), from: c.f('from', 20), to: c.f('to', 20) } : d ? { name: d.name, percent: d.percent, from: isoMinute(d.starts_at), to: isoMinute(d.ends_at) } : { name: 'แฟลชเซล', percent: 20, from: isoMinute(start), to: isoMinute(start + 24 * H) };
    show(c, isNew ? 'จัดแฟลชเซล' : d.name, html`${head(isNew ? 'จัดแฟลชเซล' : d.name, { back: ['/admin/deals', 'แฟลชเซลทั้งหมด'], after: isNew ? '' : tag(...state(d)) })}${error ? html`<p class="alert" role="alert">${error}</p>` : ''}${over ? html`<p class="quote">แฟลชเซลนี้จบไปแล้ว ตั้งเวลาใหม่แล้วบันทึกเพื่อจัดอีกรอบ รอบเดิมยังอยู่ในรายการ</p>` : ''}
<form method="post" action="/admin/deals/${isNew ? 'new' : d.id}" data-deal>${csrf(c)}<div class="split split--order"><section class="card card--list"><div class="card__head"><h2>เลือกสินค้า</h2></div>${picker(pickable(db), on)}</section>
<div class="stack stack--stick"><section class="card"><h2>เวลาและส่วนลด</h2>${field('name', 'ชื่อที่ลูกค้าเห็น', { value: v.name, attrs: 'maxlength="60"' })}${field('percent', 'ลดกี่เปอร์เซ็นต์', { value: v.percent, hint: 'คิดจากราคาเต็ม ถ้าราคาปกติถูกกว่าอยู่แล้วจะใช้ราคาที่ถูกกว่า', attrs: 'inputmode="numeric" maxlength="2"' })}${field('from', 'เริ่ม', { value: v.from, type: 'datetime-local' })}${field('to', 'จบ', { value: v.to, type: 'datetime-local', hint: 'เวลาไทย' })}<p class="chips with-js"><button class="chip" type="button" data-start>เริ่มเลย</button>${[[6, '6 ชม.'], [24, '1 วัน'], [72, '3 วัน'], [168, '7 วัน']].map(([h, n]) => html`<button class="chip" type="button" data-last="${h}">นาน ${n}</button>`)}</p></section></div></div><div class="savebar"><p data-chosen>เลือกสินค้าแล้วตั้งเวลา</p><button class="btn btn--primary" type="submit">${icon('check')}${over ? 'จัดอีกรอบ' : isNew ? 'ตั้งแฟลชเซล' : 'บันทึกแฟลชเซล'}</button></div></form>`, error ? 422 : 200);
  };
  get('marketing', '/admin/deals/:id', (c) => page(c));
  post('marketing', '/admin/deals/:id', (c) => {
    try {
      const old = c.params.id === 'new' ? null : find(c), now = Date.now(), again = old && old.ends_at <= now, name = c.f('name', 60), percent = int(c.f('percent'), 'เปอร์เซ็นต์ที่ลด', { min: 1, max: 90 }), asked = fromMinute(c.f('from', 20)), to = fromMinute(c.f('to', 20)), ids = [...new Set(c.form.getAll('p').map(Number))].filter((n) => Number.isInteger(n) && db.get('SELECT 1 x FROM products WHERE id = ?', n));
      if (name.length < 2) throw new ShopError('ตั้งชื่อให้ลูกค้าเห็น เช่น แฟลชเซลสุดสัปดาห์'); if (Number.isNaN(asked) || Number.isNaN(to)) throw new ShopError('ใส่เวลาเริ่มและเวลาจบ');
      // เริ่มย้อนหลังไม่ได้ เวลาที่ผ่านไปแล้วแปลว่าเริ่มเดี๋ยวนี้ ยอดขายก่อนหน้านั้นจึงไม่ถูกนับเป็นของดีล
      const from = asked > now ? asked : old && !again && old.starts_at <= now ? old.starts_at : now;
      if (to <= now) throw new ShopError('เวลาจบผ่านไปแล้ว เลือกเวลาในอนาคต'); if (to <= from) throw new ShopError('เวลาจบต้องอยู่หลังเวลาเริ่ม'); if (to - from > 60 * 24 * H) throw new ShopError('จัดได้นานสุด 60 วัน'); if (!ids.length) throw new ShopError('เลือกสินค้าอย่างน้อย 1 ชิ้น');
      const id = again ? 0 : old?.id ?? 0, clash = db.get(`SELECT p.name, d.name deal FROM deal_items i JOIN deals d ON d.id = i.deal_id JOIN products p ON p.id = i.product_id WHERE d.id <> ? AND d.starts_at < ? AND d.ends_at > ? AND i.product_id IN (${ids.map(() => '?').join(',')}) LIMIT 1`, id, to, from, ...ids);
      if (clash) throw new ShopError(`${clash.name} อยู่ใน “${clash.deal}” ช่วงเวลาเดียวกันแล้ว เอาออกหรือเปลี่ยนเวลา`);
      const at = db.tx(() => { let k = id; if (k) db.run('UPDATE deals SET name = ?, percent = ?, starts_at = ?, ends_at = ? WHERE id = ?', name, percent, from, to, k); else k = Number(db.run('INSERT INTO deals (name,percent,starts_at,ends_at,created_at) VALUES (?,?,?,?,?)', name, percent, from, to, now).lastInsertRowid); db.run('DELETE FROM deal_items WHERE deal_id = ?', k); for (const p of ids) db.run('INSERT INTO deal_items VALUES (?,?)', k, p); return k; });
      c.log(id ? 'แก้แฟลชเซล' : 'ตั้งแฟลชเซล', name, `/admin/deals/${at}`); c.flash(from <= now ? `“${name}” เริ่มขายแล้ว หน้าร้านเปลี่ยนราคาทันที` : `ตั้ง “${name}” แล้ว จะเริ่มเองในอีก ${left(from - now)}`); c.redirect('/admin/deals');
    } catch (e) { if (!(e instanceof ShopError)) throw e; page(c, e.message); }
  });
  post('marketing', '/admin/deals/:id/end', (c) => { const d = find(c), now = Date.now(); if (d.ends_at <= now || d.starts_at > now) throw new ShopError('แฟลชเซลนี้ไม่ได้กำลังขายอยู่'); db.run('UPDATE deals SET ends_at = ? WHERE id = ?', Math.max(d.starts_at + 1, now), d.id); c.log('จบแฟลชเซล', d.name, `/admin/deals/${d.id}`); c.flash(`จบ “${d.name}” แล้ว ราคากลับเป็นปกติ`); c.redirect('/admin/deals'); });
  post('marketing', '/admin/deals/:id/delete', (c) => { const d = find(c), now = Date.now(); if (d.starts_at <= now && d.ends_at > now) throw new ShopError('กำลังขายอยู่ กดจบก่อนแล้วค่อยลบ'); db.run('DELETE FROM deals WHERE id = ?', d.id); c.log('ลบแฟลชเซล', d.name); c.flash(`ลบ “${d.name}” แล้ว`); c.redirect('/admin/deals'); });
}
