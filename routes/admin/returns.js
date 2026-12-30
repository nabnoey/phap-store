// คำขอคืนสินค้า: ตอบรับหรือไม่รับก่อน พอของกลับมาถึงจึงตรวจสภาพและคืนเงิน
import { html, num, baht, date, datetime } from '../../lib/html.js';
import { HttpError } from '../../lib/http.js';
import { ask, oneOf, pageAt, linker, int, ago } from '../../lib/input.js';
import { answerReturn, closeReturn, refundValue, REASONS, RETURN_STATUS } from '../../lib/store.js';
import { csrf, field, pager, sizeName } from '../../views/layout.js';
import { show, head, tabs, tag, pics, thumb, empty, area } from '../../views/admin.js';
import { returnItems } from './order.js';

const TONE = { requested: 'pink', approved: 'butter', refunded: 'moss', rejected: 'plain' };
export default function ({ get, post }, db) {
  get('money', '/admin/returns', (c) => {
    const s = oneOf(ask(c, 'show'), RETURN_STATUS), to = linker('/admin/returns', { show: s }), counts = Object.fromEntries(db.all('SELECT status, COUNT(*) n FROM returns GROUP BY status').map((x) => [x.status, x.n])), all = Object.values(counts).reduce((a, n) => a + n, 0);
    const [at, pages] = pageAt(c, s ? counts[s] || 0 : all, 25), rs = db.all("SELECT r.*, o.number, o.name FROM returns r JOIN orders o ON o.id = r.order_id WHERE (? = '' OR r.status = ?) ORDER BY r.status = 'requested' DESC, r.status = 'approved' DESC, r.created_at DESC LIMIT 25 OFFSET ?", s, s, (at - 1) * 25);
    show(c, 'คืนสินค้า', html`${head('คืนสินค้า')}<section class="card card--list">${tabs('สถานะคำขอคืน', [[to({ show: '' }), 'ทั้งหมด', all, !s], ...Object.entries(RETURN_STATUS).map(([k, n]) => [to({ show: k }), n, counts[k] || 0, k === s])])}
${rs.length ? html`<table class="list list--returns"><thead><tr><th>คำขอ</th><th>สินค้า</th><th>เหตุผล</th><th>สถานะ</th><th class="num">คืนเงิน</th></tr></thead><tbody>${rs.map((r) => { const items = returnItems(db, r.id); return html`<tr><td class="o-id"><a class="strong" href="/admin/returns/${r.id}">${r.number}</a><span class="muted">${r.name} ${ago(r.created_at)}</span></td><td class="o-pics">${items.length ? html`${pics(items)}<span class="muted">${num(items.reduce((a, i) => a + i.qty, 0))} ชิ้น</span>` : html`<span class="muted">คืนเงินอย่างเดียว</span>`}</td><td class="r-why">${REASONS[r.reason]}${r.note ? html`<span class="muted">${r.note}</span>` : ''}</td><td class="o-state">${tag(TONE[r.status], RETURN_STATUS[r.status])}</td><td class="num o-sum">${r.amount ? baht(r.amount) : ''}</td></tr>`; })}</tbody></table>${pager(c, at, pages)}` : empty('returns', s ? `ไม่มีคำขอที่ “${RETURN_STATUS[s]}”` : 'ยังไม่มีใครขอคืนสินค้า', 'ลูกค้ายื่นคำขอได้จากหน้าออเดอร์ หลังได้รับของแล้ว')}</section>`);
  });

  const load = (c) => { const r = db.get('SELECT r.*, o.number, o.name, o.email, o.phone FROM returns r JOIN orders o ON o.id = r.order_id WHERE r.id = ?', Number(c.params.id) || 0); if (!r) throw new HttpError(404, 'ไม่พบคำขอคืนนี้'); return r; };
  get('money', '/admin/returns/:id', (c) => {
    const r = load(c), o = db.get('SELECT * FROM orders WHERE id = ?', r.order_id), items = returnItems(db, r.id), goods = items.reduce((a, i) => a + i.price * i.qty, 0), value = refundValue(o, goods), open = ['requested', 'approved'].includes(r.status);
    const form = (path, body) => html`<form class="act" method="post" action="/admin/returns/${r.id}/${path}">${csrf(c)}${body}</form>`;
    const settle = html`${form('close', html`<ul class="goods goods--back">${items.map((i) => html`<li>${thumb(i.image)}<span class="goods__what"><b>${i.name}</b><span class="muted">${i.color}, ${sizeName(i.size)} ${num(i.qty)} ชิ้น</span></span><label class="check"><input type="checkbox" name="s${i.order_item_id}" value="1" ${r.reason === 'damaged' ? '' : 'checked'}> สภาพดี คืนเข้าสต็อก</label></li>`)}</ul>${field('amount', 'ยอดที่คืน (บาท)', { value: value, hint: `ราคาของที่คืน ${baht(goods)} ${o.discount ? 'หักส่วนลดท้ายบิลตามสัดส่วนแล้ว ' : ''}คืนได้ไม่เกิน ${baht(o.total - o.refunded)}`, attrs: 'inputmode="numeric"' })}<button class="btn btn--primary" type="submit">รับของแล้ว บันทึกการคืนเงิน</button>`)}`;
    const refuse = html`<details class="more"><summary>ไม่รับคืน</summary>${form('reject', html`${area('reply', 'เหตุผลที่ลูกค้าจะเห็น', { required: true, rows: 2, max: 500, id: 'f-no' })}<button class="btn btn--danger" type="submit">ยืนยันไม่รับคืน</button>`)}</details>`;
    show(c, `คืนสินค้า ${r.number}`, html`${head(`คืนสินค้า ${r.number}`, { back: ['/admin/returns', 'คำขอคืนทั้งหมด'], after: tag(TONE[r.status], RETURN_STATUS[r.status]), note: `ยื่นเมื่อ ${datetime(r.created_at)}` })}
<div class="split split--order"><div class="stack"><section class="card card--next">${r.status === 'requested' ? html`<h2>รับคืนไหม</h2><p>ถ้ารับ ลูกค้าจะเห็นข้อความของคุณและส่งของกลับมา ยังไม่มีการคืนเงินในขั้นนี้</p>${form('approve', html`${area('reply', 'ข้อความถึงลูกค้า', { rows: 2, max: 500, value: `ส่งกลับมาที่ ${c.cfg.address}`, id: 'f-yes' })}<button class="btn btn--primary" type="submit">รับคืน ให้ส่งของกลับมา</button>`)}${refuse}` : r.status === 'approved' ? html`<h2>ของกลับถึงร้านแล้ว</h2><p>ตรวจสภาพทีละชิ้น ชิ้นที่ขายต่อไม่ได้ให้เอาเครื่องหมายออก</p>${settle}${refuse}` : r.status === 'refunded' ? html`<h2>จบเรื่องแล้ว</h2><p>คืนเงิน <b>${baht(r.amount)}</b> เมื่อ ${date(r.closed_at)}</p>` : html`<h2>ไม่รับคืน</h2><p>${r.reply}</p>`}</section>
${open && r.status === 'requested' ? html`<section class="card card--quiet"><details class="more"><summary>ของอยู่ที่ร้านแล้ว คืนเงินเลย</summary>${settle}</details></section>` : ''}</div>
<div class="stack"><section class="card"><h2>ที่ลูกค้าแจ้ง</h2><p><b>${REASONS[r.reason]}</b></p>${r.note ? html`<p>${r.note}</p>` : ''}${items.length ? html`<ul class="goods goods--mini">${items.map((i) => html`<li>${thumb(i.image)}<span class="goods__what"><b>${i.name}</b><span class="muted">${i.color}, ${sizeName(i.size)}</span></span><span>${num(i.qty)} ชิ้น${r.status === 'refunded' ? html`<span class="muted">${i.restock ? 'เข้าสต็อกแล้ว' : 'ไม่เข้าสต็อก'}</span>` : ''}</span></li>`)}</ul>` : ''}</section>
<section class="card"><h2>ออเดอร์</h2><p><a class="strong" href="/admin/orders/${o.number}">${o.number}</a></p><p>${o.name}<br>${o.phone}</p><p>จ่ายมา ${baht(o.total)}${o.refunded ? ` คืนไปแล้ว ${baht(o.refunded)}` : ''}</p></section></div></div>`);
  });
  const done = (c, r, action, message) => { c.log(action, r.number, `/admin/returns/${r.id}`); c.flash(message); c.redirect(`/admin/returns/${r.id}`); };
  post('money', '/admin/returns/:id/approve', (c) => { const r = load(c); answerReturn(db, r.id, 'approved', { reply: c.f('reply', 500), userId: c.user.id }); done(c, r, 'รับคำขอคืน', 'รับคำขอแล้ว ลูกค้าเห็นข้อความของคุณในหน้าออเดอร์'); });
  post('money', '/admin/returns/:id/reject', (c) => { const r = load(c); answerReturn(db, r.id, 'rejected', { reply: c.f('reply', 500), userId: c.user.id }); done(c, r, 'ไม่รับคืนสินค้า', 'แจ้งลูกค้าแล้วว่าไม่รับคืน'); });
  post('money', '/admin/returns/:id/close', (c) => {
    const r = load(c), amount = int(c.f('amount'), 'ยอดที่คืน');
    closeReturn(db, r.id, { amount, restock: returnItems(db, r.id).filter((i) => c.f(`s${i.order_item_id}`)).map((i) => i.order_item_id), userId: c.user.id });
    done(c, r, `คืนเงิน ${baht(amount)}`, `บันทึกการคืนเงิน ${baht(amount)} แล้ว`);
  });
}
