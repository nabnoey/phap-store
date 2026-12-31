// งานวันนี้: สิ่งที่รอร้านลงมือมาก่อนเสมอ ตัวเลขยอดขายอยู่ถัดลงไป และช่องค้นหารวม
import { html, num, baht, date } from '../../lib/html.js';
import { dayStart, ago, like, DAY } from '../../lib/input.js';
import { READY, work, sales, daily, best } from '../../lib/work.js';
import { show, head, stateBadge, pics, thumb, empty, delta, mail } from '../../views/admin.js';
import { icon } from '../../views/icons.js';
import { columns, bars } from '../../views/chart.js';
import { dealItems, dealSales, left } from './deals.js';

const dayName = new Intl.DateTimeFormat('th-TH', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Bangkok' });
export const dayRows = (now, was) => now.map((d, i) => ({ name: date(d.at), short: String(new Date(d.at + 7 * 36e5).getUTCDate()), now: d.total, was: was[i]?.total || 0 }));

export default function ({ get }, db) {
  get('orders', '/admin', (c) => {
    const w = (c.work ??= work(db)), s = c.cfg, oldest = (status) => db.get('SELECT MIN((SELECT MAX(at) FROM order_events e WHERE e.order_id = o.id)) at FROM orders o WHERE o.status = ?', status).at;
    const job = (area, n, pic, tone, title, detail, href, go) => ({ area, n, pic, tone, title, detail, href, go });
    const jobs = [
      job('money', w.review, 'slip', 'pink', 'ตรวจสลิปโอนเงิน', () => `ใบแรกส่งมา ${ago(oldest('review'))}`, '/admin/orders/next-slip', 'เริ่มตรวจ'),
      job('orders', w.processing, 'truck', 'sky', 'แพ็กและส่ง', () => (w.late ? html`<b class="late">เลยกำหนดส่ง ${num(w.late)}</b>${w.unprinted ? ` ยังไม่พิมพ์ใบปะหน้า ${num(w.unprinted)}` : ''}` : w.unprinted ? `ยังไม่พิมพ์ใบปะหน้า ${num(w.unprinted)}` : 'พิมพ์ใบปะหน้าครบแล้ว รอแจ้งเลขพัสดุ'), '/admin/orders?stage=processing', 'ไปแพ็กของ'),
      job('money', w.requested, 'returns', 'clay', 'ตอบคำขอคืนสินค้า', () => 'ลูกค้ารอคำตอบว่ารับคืนหรือไม่', '/admin/returns?show=requested', 'ดูคำขอ'),
      job('money', w.approved, 'returns', 'butter', 'รอของคืนกลับถึงร้าน', () => 'ของมาถึงแล้วตรวจสภาพ แล้วคืนเงิน', '/admin/returns?show=approved', 'ดูรายการ'),
      job('stock', w.low + w.out, 'stock', 'butter', 'เติมของที่ใกล้หมด', () => [w.out && `หมดแล้ว ${num(w.out)}`, w.low && `เหลือไม่เกิน ${num(s.low_stock)} ชิ้น ${num(w.low)}`].filter(Boolean).join(' และ') + ' ตัวเลือก', w.out ? '/admin/stock?status=out' : '/admin/stock?status=low', 'ดูสต็อก'),
      job('marketing', w.reviews, 'chat', 'moss', 'ตอบรีวิวลูกค้า', () => 'คำตอบขึ้นใต้รีวิวในหน้าสินค้า', '/admin/reviews', 'ไปตอบ'),
    ].filter((j) => c.can(j.area)), todo = jobs.filter((j) => j.n), clear = jobs.filter((j) => !j.n);
    const board = html`<section class="card" aria-labelledby="todo"><h2 id="todo" class="visually-hidden">สิ่งที่ต้องทำ</h2>${todo.length ? html`<ul class="jobs">${todo.map((j) => html`<li><a href="${j.href}"><span class="jobs__pic tone--${j.tone}">${icon(j.pic)}</span><span class="jobs__n">${num(j.n)}</span><b>${j.title}</b><span class="jobs__what">${j.detail()}</span><span class="jobs__go">${j.go}${icon('right')}</span></a></li>`)}</ul>` : empty('check', 'วันนี้ไม่มีงานค้าง', 'มีออเดอร์ใหม่เมื่อไรจะขึ้นที่นี่')}${todo.length && clear.length ? html`<p class="card__foot">ไม่มีค้าง: ${clear.map((j) => j.title).join(', ')}</p>` : ''}</section>`;
    let money = '';
    if (c.can('reports')) {
      const from = dayStart(6), now = daily(db, from, 7), was = daily(db, from - 7 * DAY, 7), week = sales(db, from, from + 7 * DAY), prev = sales(db, from - 7 * DAY, from), today = now.at(-1);
      const top = best(db, dayStart(29), dayStart(-1), 5);
      money = html`<div class="split"><section class="card"><div class="card__head"><h2>ยอดขาย 7 วัน</h2><a href="/admin/reports">ดูรายงาน</a></div><p class="hero-n">${baht(week.total)}</p><p class="hero-n__foot">${delta(week.total, prev.total)}<span class="muted">วันนี้ ${baht(today.total)} จาก ${num(today.orders)} ออเดอร์</span></p>${columns(dayRows(now, was), { title: 'ยอดขายรายวัน', now: '7 วันนี้', was: '7 วันก่อนหน้า' })}</section>
<section class="card"><div class="card__head"><h2>ขายดี 30 วัน</h2><a href="/admin/reports?days=30#products">ดูทั้งหมด</a></div>${top.length ? bars(top.map((t) => ({ name: t.name, value: t.qty, image: t.image, href: t.id ? `/admin/products/${t.id}` : '' })), { show: (n) => `${num(n)} ชิ้น`, head: (r) => thumb(r.image) }) : html`<p>ยังไม่มียอดขายใน 30 วันนี้</p>`}</section></div>`;
    }
    // แฟลชเซลที่กำลังขาย หรือรอบถัดไปที่ตั้งไว้
    let sale = '';
    if (c.can('marketing')) {
      const now = Date.now(), d = db.get('SELECT * FROM deals WHERE ends_at > ? ORDER BY starts_at > ?, ends_at LIMIT 1', now, now), live = d && d.starts_at <= now, s = live && dealSales(db, d);
      sale = html`<section class="card ${live ? 'card--live' : ''}"><div class="card__head"><h2>${d ? d.name : 'แฟลชเซล'}</h2><a href="/admin/deals">${d ? 'ดูทั้งหมด' : 'แฟลชเซลที่ผ่านมา'}</a></div>${d ? html`<div class="dealist__mid"><p>${pics(dealItems(db, d.id), 6)}<span>${live ? html`เหลือเวลา <b>${left(d.ends_at - now)}</b>` : html`เริ่มในอีก <b>${left(d.starts_at - now)}</b>`} ลด ${num(d.percent)}%</span></p>${live ? html`<dl class="stats stats--tight"><div class="stat"><dt>ขายได้</dt><dd>${num(s.qty)} ชิ้น</dd></div><div class="stat"><dt>ยอดขาย</dt><dd>${baht(s.total)}</dd></div></dl>` : ''}</div>` : html`<p>ตอนนี้ไม่มีแฟลชเซล หน้าแรกจะโชว์ของลดราคาแทน</p><p><a class="btn btn--small" href="/admin/deals/new">${icon('plus')}จัดแฟลชเซล</a></p>`}</section>`;
    }
    const last = db.all(`SELECT o.*, ${READY} ready FROM orders o ORDER BY created_at DESC LIMIT 6`), items = Map.groupBy(db.all(`SELECT order_id, image, qty FROM order_items WHERE order_id IN (${last.map((o) => o.id).join(',') || 0})`), (i) => i.order_id);
    show(c, 'งานวันนี้', html`${head('งานวันนี้', { note: dayName.format(new Date()), actions: c.can('money') ? html`<a class="btn btn--primary" href="/admin/orders/new">${icon('plus')}เปิดออเดอร์เอง</a>` : '' })}${board}${sale}${money}
<section class="card"><div class="card__head"><h2>ออเดอร์ล่าสุด</h2><a href="/admin/orders">ดูทั้งหมด</a></div>${last.length ? html`<ul class="mini mini--orders">${last.map((o) => html`<li>${pics(items.get(o.id) || [], 2)}<span class="mini__what"><a href="/admin/orders/${o.number}">${o.number}</a><span class="muted">${o.name} ${ago(o.created_at)}</span></span>${stateBadge(db, o)}<b class="num">${baht(o.total)}</b></li>`)}</ul>` : html`<p>ยังไม่มีออเดอร์</p>`}</section>`);
  });

  // ค้นครั้งเดียวได้ทั้งออเดอร์ ลูกค้า และสินค้า พิมพ์เลขออเดอร์เต็มแล้วไปหน้านั้นเลย
  get('orders', '/admin/search', (c) => {
    const q = (c.query.get('q') || '').trim().slice(0, 80), L = like(q);
    const hit = q && db.get('SELECT number FROM orders WHERE number = ? COLLATE NOCASE OR (tracking = ? COLLATE NOCASE AND tracking <> \'\')', q, q);
    if (hit) return c.redirect(`/admin/orders/${hit.number}`);
    const digits = q.replace(/[\s-]/g, ''), tel = /^\d{4,}$/.test(digits) ? digits : '';
    const os = q ? db.all(`SELECT o.*, ${READY} ready FROM orders o WHERE number LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR (? <> '' AND REPLACE(phone, '-', '') LIKE ? || '%') ORDER BY created_at DESC LIMIT 8`, L, L, L, tel, tel) : [];
    const people = q && c.can('customers') ? db.all("SELECT LOWER(email) email, MAX(name) name, COUNT(*) n FROM orders WHERE name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' GROUP BY LOWER(email) ORDER BY n DESC LIMIT 6", L, L) : [];
    const ps = q ? db.all("SELECT p.*, (SELECT COALESCE(SUM(stock), 0) FROM variants v WHERE v.product_id = p.id) stock FROM products p WHERE p.name LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM variants v WHERE v.product_id = p.id AND (v.sku LIKE ? ESCAPE '\\' OR v.color LIKE ? ESCAPE '\\')) ORDER BY p.active DESC, p.name LIMIT 8", L, L, L) : [];
    const part = (title, rows, all) => (rows.length ? html`<section class="card"><div class="card__head"><h2>${title}</h2>${all ? html`<a href="${all}">ดูทั้งหมด</a>` : ''}</div><ul class="mini">${rows}</ul></section>` : '');
    show(c, 'ค้นหา', html`${head(q ? `ผลค้นหา “${q}”` : 'ค้นหาทั้งร้าน')}${os.length + people.length + ps.length ? html`${part('ออเดอร์', os.map((o) => html`<li><span class="mini__what"><a href="/admin/orders/${o.number}">${o.number}</a><span class="muted">${o.name} ${date(o.created_at)}</span></span>${stateBadge(db, o)}<b class="num">${baht(o.total)}</b></li>`), `/admin/orders?q=${encodeURIComponent(q)}`)}
${part('ลูกค้า', people.map((p) => html`<li><span class="mini__what"><a href="/admin/customers/view?email=${encodeURIComponent(p.email)}">${p.name}</a><span class="muted">${mail(p.email)}</span></span><span>${num(p.n)} ออเดอร์</span></li>`))}
${part('สินค้า', ps.map((p) => html`<li>${thumb(p.image)}<span class="mini__what"><a href="${c.can('products') ? `/admin/products/${p.id}` : `/admin/stock?product=${p.id}`}">${p.name}</a><span class="muted">${p.active ? 'ขายอยู่' : 'ซ่อนอยู่'}</span></span><span>เหลือ ${num(p.stock)}</span><b class="num">${baht(p.price)}</b></li>`))}` : html`<section class="card">${q ? empty('search', 'ไม่พบสิ่งที่ค้นหา', 'ลองพิมพ์ให้สั้นลง หรือใช้เลขออเดอร์ เบอร์โทร หรือ SKU') : empty('search', 'พิมพ์สิ่งที่อยากหา', 'เลขออเดอร์ เลขพัสดุ ชื่อลูกค้า เบอร์โทร ชื่อสินค้า หรือ SKU')}</section>`}`);
  });
}
