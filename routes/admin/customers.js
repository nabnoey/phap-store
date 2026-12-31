// ลูกค้านับจากอีเมล จึงรวมคนที่สั่งโดยไม่ได้สมัครสมาชิกด้วย
import { READY } from '../../lib/work.js';
import { html, num, baht, date } from '../../lib/html.js';
import { HttpError } from '../../lib/http.js';
import { sendCsv } from '../../lib/csv.js';
import { ask, oneOf, like, pageAt, linker, ago, DAY } from '../../lib/input.js';
import { NET, PAID } from '../../lib/store.js';
import { csrf, pager } from '../../views/layout.js';
import { show, head, tabs, tag, stateBadge, empty, select, stat, area, mail } from '../../views/admin.js';
import { icon } from '../../views/icons.js';

const QUIET = 45, SHOW = { '': ['ทั้งหมด', '1'], again: ['ซื้อซ้ำ', 'n >= 2'], once: ['ซื้อครั้งเดียว', 'n = 1'], quiet: [`ไม่ซื้อเกิน ${QUIET} วัน`, `n >= 1 AND last < ${'?'}`], none: ['สมัครแล้วยังไม่ซื้อ', 'n = 0'] };
const SORT = { '': ['ซื้อล่าสุด', 'COALESCE(last, joined) DESC'], spent: ['ยอดซื้อสูงสุด', 'spent DESC, n DESC'], many: ['ซื้อบ่อยสุด', 'n DESC, spent DESC'] };
const PEOPLE = `(SELECT e.email, COALESCE(u.name, (SELECT name FROM orders x WHERE LOWER(x.email) = e.email ORDER BY x.id DESC LIMIT 1)) name, COALESCE((SELECT phone FROM orders x WHERE LOWER(x.email) = e.email ORDER BY x.id DESC LIMIT 1), u.phone, '') phone, (SELECT province FROM orders x WHERE LOWER(x.email) = e.email ORDER BY x.id DESC LIMIT 1) province, u.id user_id, u.created_at joined, COALESCE(s.n, 0) n, COALESCE(s.spent, 0) spent, s.last
  FROM (SELECT LOWER(email) email FROM orders UNION SELECT LOWER(email) FROM users WHERE role = 'customer') e LEFT JOIN users u ON LOWER(u.email) = e.email
  LEFT JOIN (SELECT LOWER(o.email) email, SUM(o.status <> 'cancelled') n, SUM(CASE WHEN ${PAID} THEN ${NET} ELSE 0 END) spent, MAX(o.created_at) last FROM orders o GROUP BY 1) s ON s.email = e.email) p`;

export default function ({ get, post }, db) {
  const filter = (c) => {
    const q = { show: oneOf(ask(c, 'show'), SHOW), q: ask(c, 'q'), sort: oneOf(ask(c, 'sort'), SORT) }, L = like(q.q), base = [], a = [];
    if (q.q) { base.push("(name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\')"); a.push(L, L, L); }
    const cond = (k) => [[...base, SHOW[k][1]].join(' AND '), k === 'quiet' ? [...a, Date.now() - QUIET * DAY] : a];
    return { q, cond };
  };
  get('customers', '/admin/customers', (c) => {
    const { q, cond } = filter(c), to = linker('/admin/customers', q), count = (k) => { const [w, a] = cond(k); return db.get(`SELECT COUNT(*) n FROM ${PEOPLE} WHERE ${w}`, ...a).n; }, [w, a] = cond(q.show), [at, pages] = pageAt(c, count(q.show), 30);
    const ps = db.all(`SELECT * FROM ${PEOPLE} WHERE ${w} ORDER BY ${SORT[q.sort][1]}, email LIMIT 30 OFFSET ?`, ...a, (at - 1) * 30);
    show(c, 'ลูกค้า', html`${head('ลูกค้า', { actions: html`<a class="btn" href="${linker('/admin/customers.csv', q)()}">${icon('download')}ส่งออก CSV</a>` })}<section class="card card--list">${tabs('กลุ่มลูกค้า', Object.entries(SHOW).map(([k, [name]]) => [to({ show: k }), name, count(k), k === q.show]))}
<form class="tools" method="get" action="/admin/customers" data-autosubmit>${q.show ? html`<input type="hidden" name="show" value="${q.show}">` : ''}<div class="tools__find"><label class="visually-hidden" for="q">ค้นหาลูกค้า</label><input id="q" name="q" type="search" value="${q.q}" placeholder="ชื่อ อีเมล หรือเบอร์โทร"></div>${select('sort', 'เรียงตาม', Object.entries(SORT).map(([k, [n]]) => [k, `เรียง: ${n}`]), q.sort, { hide: true })}<button class="btn no-js" type="submit">ค้นหา</button></form>
${ps.length ? html`<table class="list list--people"><thead><tr><th>ลูกค้า</th><th>จังหวัด</th><th class="num">ออเดอร์</th><th class="num">ยอดซื้อ</th><th>ซื้อล่าสุด</th></tr></thead><tbody>${ps.map((p) => html`<tr><td class="c-name"><a class="strong" href="/admin/customers/view?email=${encodeURIComponent(p.email)}">${p.name}</a><span class="muted">${mail(p.email)}${p.user_id ? '' : ' ไม่ได้สมัครสมาชิก'}</span></td><td class="c-prov">${p.province || ''}</td><td class="num c-n">${num(p.n)}</td><td class="num c-sum">${baht(p.spent)}</td><td class="c-last">${p.last ? ago(p.last) : html`<span class="muted">สมัครเมื่อ ${date(p.joined)}</span>`}</td></tr>`)}</tbody></table>${pager(c, at, pages)}` : empty('customers', 'ไม่มีลูกค้าในกลุ่มนี้', '', html`<a class="btn" href="/admin/customers">ดูทั้งหมด</a>`)}</section>`);
  });
  get('customers', '/admin/customers.csv', (c) => {
    const { q, cond } = filter(c), [w, a] = cond(q.show), ps = db.all(`SELECT * FROM ${PEOPLE} WHERE ${w} ORDER BY ${SORT[q.sort][1]}, email`, ...a);
    c.log('ส่งออกรายชื่อลูกค้า', `${num(ps.length)} คน`);
    sendCsv(c, 'customers', ['ชื่อ', 'อีเมล', 'โทร', 'จังหวัด', 'สมาชิก', 'ออเดอร์', 'ยอดซื้อ', 'ซื้อล่าสุด'], ps.map((p) => [p.name, mail(p.email), p.phone, p.province, p.user_id ? 'ใช่' : 'ไม่', p.n, p.spent, p.last ? date(p.last) : '']));
  });

  const find = (email) => { const p = email && db.get(`SELECT * FROM ${PEOPLE} WHERE email = ?`, email.toLowerCase()); if (!p) throw new HttpError(404, 'ไม่พบลูกค้าคนนี้'); return p; };
  get('customers', '/admin/customers/view', (c) => {
    const p = find(ask(c, 'email', 200)), os = db.all(`SELECT o.*, ${READY} ready FROM orders o WHERE LOWER(email) = ? ORDER BY created_at DESC LIMIT 50`, p.email), note = db.get('SELECT note FROM customer_notes WHERE email = ?', p.email)?.note || '';
    const places = [...new Map(os.map((o) => [`${o.line}|${o.postcode}`, o])).values()].slice(0, 3), rs = p.user_id ? db.all('SELECT r.*, p.name product, p.slug FROM reviews r JOIN products p ON p.id = r.product_id WHERE r.user_id = ? ORDER BY r.created_at DESC LIMIT 5', p.user_id) : [];
    show(c, p.name, html`${head(p.name, { back: ['/admin/customers', 'ลูกค้าทั้งหมด'], after: p.user_id ? tag('moss', 'สมาชิก') : tag('plain', 'ไม่ได้สมัครสมาชิก') })}
<section class="card"><dl class="stats">${stat('ออเดอร์', num(p.n))}${stat('ยอดซื้อรวม', baht(p.spent))}${stat('เฉลี่ยต่อออเดอร์', baht(p.n ? Math.round(p.spent / p.n) : 0))}${stat('ซื้อล่าสุด', p.last ? ago(p.last) : 'ยังไม่เคย')}</dl></section>
<div class="split split--order"><div class="stack"><section class="card"><h2>ออเดอร์</h2>${os.length ? html`<ul class="mini">${os.map((o) => html`<li><span class="mini__what"><a href="/admin/orders/${o.number}">${o.number}</a><span class="muted">${date(o.created_at)}</span></span>${stateBadge(db, o)}<b class="num">${baht(o.total - o.refunded)}</b></li>`)}</ul>` : html`<p>ยังไม่เคยสั่งซื้อ</p>`}</section>
${rs.length ? html`<section class="card"><h2>รีวิวที่เขียน</h2><ul class="mini">${rs.map((r) => html`<li><span class="mini__what"><a href="/p/${r.slug}#reviews">${r.product}</a><span class="muted">${r.body || 'ส่งดาวหรือรูปอย่างเดียว'}</span></span><b>${r.rating ? `${num(r.rating)} เต็ม 5` : 'ไม่ได้ให้ดาว'}</b></li>`)}</ul></section>` : ''}</div>
<div class="stack"><section class="card"><h2>ติดต่อ</h2><p>${mail(p.email)}<br>${p.phone || 'ไม่มีเบอร์โทร'}</p>${places.map((o) => html`<address>${o.line} ${o.district} ${o.province} ${o.postcode}</address>`)}</section>
<section class="card"><h2>จดเกี่ยวกับลูกค้าคนนี้</h2><form class="act" method="post" action="/admin/customers/note">${csrf(c)}<input type="hidden" name="email" value="${p.email}">${area('note', 'ลูกค้าไม่เห็นข้อความนี้', { value: note, max: 1000, id: 'cnote' })}<button class="btn" type="submit">บันทึก</button></form></section></div></div>`);
  });
  post('customers', '/admin/customers/note', (c) => {
    const p = find(c.f('email', 200)), note = c.f('note', 1000);
    if (note) db.run('INSERT INTO customer_notes (email,note,at) VALUES (?,?,?) ON CONFLICT (email) DO UPDATE SET note = excluded.note, at = excluded.at', p.email, note, Date.now()); else db.run('DELETE FROM customer_notes WHERE email = ?', p.email);
    c.flash('บันทึกแล้ว'); c.redirect(`/admin/customers/view?email=${encodeURIComponent(p.email)}`);
  });
}
