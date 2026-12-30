// รายงาน: เลือกช่วงเดียว ทุกตัวเลขในหน้าคิดจากช่วงนั้น และเทียบกับช่วงก่อนหน้าที่ยาวเท่ากัน
import { html, raw, num, baht, date } from '../../lib/html.js';
import { sendCsv } from '../../lib/csv.js';
import { ask, dayStart, fromIso, isoDay, DAY } from '../../lib/input.js';
import { sales, daily, SOLD } from '../../lib/work.js';
import { NET, PAID, METHODS, CHANNELS } from '../../lib/store.js';
import { show, head, thumb, empty, delta, stat } from '../../views/admin.js';
import { icon } from '../../views/icons.js';
import { columns, bars } from '../../views/chart.js';
import { dayRows } from './home.js';

const DAYS = { 7: '7 วัน', 30: '30 วัน', 90: '90 วัน' };
export default function ({ get }, db) {
  const range = (c) => {
    const from = fromIso(ask(c, 'from', 10)), to = fromIso(ask(c, 'to', 10)), today = dayStart();
    if (from && to && from <= to && to <= today) { const days = Math.min(366, Math.round((to - from) / DAY) + 1); return { from: to + DAY - days * DAY, days, custom: true }; }
    const days = Object.hasOwn(DAYS, ask(c, 'days')) ? Number(ask(c, 'days')) : 30; return { from: today - (days - 1) * DAY, days, custom: false };
  };
  // ช่วงยาวเกิน 45 วันรวมเป็นรายสัปดาห์ แท่งจะได้ไม่ถี่จนอ่านไม่ออก
  const buckets = (now, was) => {
    if (now.length <= 45) return dayRows(now, was);
    const out = [], first = now.length % 7; const cut = [...(first ? [first] : []), ...Array(Math.floor(now.length / 7)).fill(7)]; let i = 0;
    for (const n of cut) { const add = (l) => l.slice(i, i + n).reduce((a, d) => a + d.total, 0); const d = new Date(now[i].at + 7 * 36e5); out.push({ name: `${date(now[i].at)} ถึง ${date(now[i + n - 1].at)}`, short: `${d.getUTCDate()}/${d.getUTCMonth() + 1}`, now: add(now), was: add(was) }); i += n; }
    return out;
  };
  const group = (key, from, to) => db.all(`SELECT ${key} k, SUM(${NET}) v, COUNT(*) n FROM orders o WHERE ${PAID} AND o.created_at >= ? AND o.created_at < ? AND ${key} IS NOT NULL AND ${key} <> '' GROUP BY 1 ORDER BY v DESC LIMIT 8`, from, to);
  const items = (from, to) => db.all(`SELECT i.product_id id, i.name, MAX(COALESCE(p.image, i.image)) image, MAX(k.name) cat, MAX(COALESCE(m.name, k.name)) main, SUM(${SOLD}) qty, SUM(${SOLD} * i.price) total, SUM(CASE WHEN i.cost IS NOT NULL THEN ${SOLD} * (i.price - i.cost) END) profit FROM order_items i JOIN orders o ON o.id = i.order_id LEFT JOIN products p ON p.id = i.product_id LEFT JOIN categories k ON k.id = p.category_id LEFT JOIN categories m ON m.id = k.parent_id WHERE ${PAID} AND o.created_at >= ? AND o.created_at < ? GROUP BY COALESCE(i.product_id, i.name) HAVING qty > 0 ORDER BY total DESC, i.name`, from, to);
  // กำไรขั้นต้น = เงินที่ได้จากค่าสินค้า (หักส่วนลดและที่คืน ไม่รวมค่าส่ง) ลบต้นทุนของชิ้นที่ไม่ได้กลับเข้าสต็อก
  const profit = (from, to) => db.get(`SELECT COALESCE(SUM(${NET} - o.shipping), 0) - COALESCE(SUM((SELECT SUM(COALESCE(i.cost, 0) * (i.qty - COALESCE((SELECT SUM(x.qty) FROM return_items x JOIN returns r ON r.id = x.return_id WHERE x.order_item_id = i.id AND r.status = 'refunded' AND x.restock = 1), 0))) FROM order_items i WHERE i.order_id = o.id)), 0) v, COALESCE(SUM((SELECT SUM(i.qty) FROM order_items i WHERE i.order_id = o.id AND i.cost IS NULL)), 0) unknown FROM orders o WHERE ${PAID} AND o.created_at >= ? AND o.created_at < ?`, from, to);

  get('reports', '/admin/reports', (c) => {
    const { from, days, custom } = range(c), to = from + days * DAY, before = from - days * DAY, now = sales(db, from, to), was = sales(db, before, from), gain = profit(from, to), gainWas = profit(before, from), list = items(from, to);
    const avg = (s) => (s.orders ? Math.round(s.total / s.orders) : 0), qs = `from=${isoDay(from)}&to=${isoDay(to - DAY)}`, label = custom ? 'ช่วงที่เลือก' : `${num(days)} วันนี้`;
    const sums = (key) => [...Map.groupBy(list, (i) => i[key] || 'สินค้าที่ลบแล้ว')].map(([name, l]) => ({ name, value: l.reduce((a, i) => a + i.total, 0) })).sort((a, b) => b.value - a.value).slice(0, 8);
    const look = db.all(`SELECT t.tag name, SUM(${SOLD} * i.price) value FROM order_items i JOIN orders o ON o.id = i.order_id JOIN product_tags t ON t.product_id = i.product_id WHERE ${PAID} AND o.created_at >= ? AND o.created_at < ? GROUP BY t.tag HAVING value > 0 ORDER BY value DESC LIMIT 8`, from, to).map((t) => ({ ...t, name: `#${t.name}` }));
    const part = (title, rows, opt) => html`<section class="card"><h2>${title}</h2>${rows.length ? bars(rows, opt) : html`<p>ไม่มียอดในช่วงนี้</p>`}</section>`, by = (key, names) => group(key, from, to).map((g) => ({ name: names?.[g.k] || g.k, value: g.v, note: `${num(g.n)} ออเดอร์` }));
    const buyers = db.get(`WITH b AS (SELECT DISTINCT LOWER(o.email) e FROM orders o WHERE ${PAID} AND o.created_at >= ? AND o.created_at < ?) SELECT COUNT(*) n, COALESCE(SUM(EXISTS (SELECT 1 FROM orders o WHERE LOWER(o.email) = b.e AND o.status <> 'cancelled' AND o.created_at < ?)), 0) old FROM b`, from, to, from);
    show(c, 'รายงาน', html`${head('รายงาน', { note: `${date(from)} ถึง ${date(to - DAY)} เทียบกับ ${num(days)} วันก่อนหน้า`, actions: html`<a class="btn" href="/admin/reports.csv?kind=days&${qs}">${icon('download')}ยอดรายวัน</a><a class="btn" href="/admin/reports.csv?kind=products&${qs}">${icon('download')}ยอดรายสินค้า</a>` })}
<form class="tools tools--range" method="get" action="/admin/reports"><nav class="seglinks" aria-label="ช่วงเวลา">${Object.entries(DAYS).map(([k, n]) => html`<a href="/admin/reports?days=${k}" ${!custom && Number(k) === days ? raw('aria-current="page"') : ''}>${n}</a>`)}</nav><div class="field"><label for="from">ตั้งแต่</label><input id="from" name="from" type="date" value="${isoDay(from)}" max="${isoDay(Date.now())}" required></div><div class="field"><label for="to">ถึง</label><input id="to" name="to" type="date" value="${isoDay(to - DAY)}" max="${isoDay(Date.now())}" required></div><button class="btn" type="submit">ดูช่วงนี้</button></form>
<section class="card"><dl class="stats">${stat('ยอดขายสุทธิ', baht(now.total), delta(now.total, was.total))}${stat('ออเดอร์', num(now.orders), delta(now.orders, was.orders))}${stat('เฉลี่ยต่อออเดอร์', baht(avg(now)), delta(avg(now), avg(was)))}${stat('กำไรขั้นต้น', baht(gain.v), gain.unknown ? html`<span class="delta">ยังไม่รวมต้นทุนของ ${num(gain.unknown)} ชิ้น</span>` : delta(gain.v, gainWas.v))}</dl>
${columns(buckets(daily(db, from, days), daily(db, before, days)), { title: days > 45 ? 'ยอดขายรายสัปดาห์' : 'ยอดขายรายวัน', now: label, was: 'ช่วงก่อนหน้า' })}<p class="card__foot">ยอดขายสุทธิคือเงินที่ลูกค้าจ่ายแล้วรวมค่าส่ง หักยอดที่คืน ช่วงนี้ให้ส่วนลดไป ${baht(now.discount)} และคืนเงิน ${baht(now.refunded)}</p></section>
<section class="card card--list" id="products"><div class="card__head"><h2>สินค้าที่ขายได้</h2><span class="muted">ก่อนหักส่วนลดท้ายบิล</span></div>${list.length ? html`<table class="list list--sold"><thead><tr><th>สินค้า</th><th class="num">ขายได้</th><th class="num">ยอดขาย</th><th class="num">กำไร</th></tr></thead><tbody>${list.slice(0, 12).map((i) => html`<tr><td class="s-name"><span class="who2">${thumb(i.image)}<span>${i.id && c.can('products') ? html`<a class="strong" href="/admin/products/${i.id}">${i.name}</a>` : html`<b>${i.name}</b>`}<span class="muted">${i.cat || ''}</span></span></span></td><td class="num s-qty">${num(i.qty)} ชิ้น</td><td class="num s-sum">${baht(i.total)}</td><td class="num s-gain">${i.profit == null ? html`<span class="muted">ไม่มีต้นทุน</span>` : baht(i.profit)}</td></tr>`)}</tbody></table>${list.length > 12 ? html`<p class="card__foot">แสดง 12 อันดับแรกจาก ${num(list.length)} สินค้า <a href="/admin/reports.csv?kind=products&${qs}">ดาวน์โหลดทั้งหมด</a></p>` : ''}` : empty('reports', 'ช่วงนี้ยังไม่มียอดขาย', 'ลองเลือกช่วงที่ยาวขึ้น')}</section>
<div class="thirds">${part('ขายดีตามหมวด', sums('main'))}${part('ขายดีตามประเภท', sums('cat'))}${part('สไตล์ที่ขายได้', look)}${part('วิธีชำระเงิน', by('o.method', METHODS))}${part('ช่องทางขาย', by('o.channel', CHANNELS))}${part('จังหวัดที่ส่ง', by('o.province'))}${part('คูปองที่ใช้', by('o.coupon'))}${part('ลูกค้า', buyers.n ? [{ name: 'เคยซื้อมาก่อน', value: buyers.old }, { name: 'ซื้อครั้งแรก', value: buyers.n - buyers.old }] : [], { show: (n) => `${num(n)} คน` })}</div>`);
  });
  get('reports', '/admin/reports.csv', (c) => {
    const { from, days } = range(c), to = from + days * DAY;
    c.log('ส่งออกรายงาน', `${date(from)} ถึง ${date(to - DAY)}`);
    if (ask(c, 'kind') === 'products') return sendCsv(c, 'sales-by-product', ['สินค้า', 'หมวด', 'ประเภท', 'ขายได้ (ชิ้น)', 'ยอดขาย', 'กำไร'], items(from, to).map((i) => [i.name, i.main, i.cat, i.qty, i.total, i.profit]));
    sendCsv(c, 'sales-by-day', ['วันที่', 'ออเดอร์', 'ยอดขายสุทธิ'], daily(db, from, days).map((d) => [isoDay(d.at), d.orders, d.total]));
  });
}
