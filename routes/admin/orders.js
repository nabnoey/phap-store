// รายการออเดอร์ งานทีละหลายออเดอร์ และการแจ้งเลขพัสดุทีเดียว
import { html, raw, num, baht, datetime } from '../../lib/html.js';
import { sendCsv } from '../../lib/csv.js';
import { ask, oneOf, like, pageAt, linker, fromIso } from '../../lib/input.js';
import { READY } from '../../lib/work.js';
import { bookParcel, mocksFor, TRACKING } from '../../lib/parcel.js';
import { moveOrder, ShopError, STATUS, METHODS, PAYMENT, CHANNELS, SHIP } from '../../lib/store.js';
import { csrf, pager, sizeName } from '../../views/layout.js';
import { show, head, tabs, stateBadge, payBadge, tag, pics, empty, select, mail } from '../../views/admin.js';
import { icon } from '../../views/icons.js';

const STAGES = { '': 'ทั้งหมด', review: 'ตรวจสลิป', processing: 'ต้องส่ง', pending: 'รอชำระ', shipped: 'ส่งแล้ว', delivered: 'ได้รับแล้ว', cancelled: 'ยกเลิก' };
export const printed = (name, at) => html`<span class="tag ${at ? 'tag--moss' : 'tag--todo'}">${at ? icon('check') : ''}${name}<span class="visually-hidden"> ${at ? 'พิมพ์แล้ว' : 'ยังไม่พิมพ์'}</span></span>`;
const QUEUE = ['pending', 'review', 'processing'];
export const COD_DUE = (o) => (o.method === 'cod' && o.payment === 'unpaid' ? o.total : 0);

export default function ({ get, post }, db) {
  // เลขออเดอร์ที่เลือกมา ทั้งจากฟอร์มและจาก URL
  const picked = (list) => { const ns = [...new Set(list.filter((x) => typeof x === 'string' && /^[A-Z0-9]{4,24}$/.test(x)))].slice(0, 200); return ns.length ? db.all(`SELECT o.*, ${READY} ready FROM orders o WHERE number IN (${ns.map(() => '?').join(',')}) ORDER BY ready, created_at`, ...ns) : []; };

  const filter = (c) => {
    const q = { stage: oneOf(ask(c, 'stage'), STAGES), q: ask(c, 'q'), method: oneOf(ask(c, 'method'), METHODS), channel: oneOf(ask(c, 'channel'), CHANNELS), tag: ask(c, 'tag', 30), from: ask(c, 'from', 10), to: ask(c, 'to', 10), late: ask(c, 'late', 1) === '1' ? '1' : '' };
    const w = ['1'], a = [], add = (sql, ...v) => { w.push(sql); a.push(...v); };
    if (q.q) { const L = like(q.q); add("(o.number LIKE ? ESCAPE '\\' OR o.name LIKE ? ESCAPE '\\' OR o.email LIKE ? ESCAPE '\\' OR o.phone LIKE ? ESCAPE '\\' OR o.tracking LIKE ? ESCAPE '\\')", L, L, L, L, L); }
    if (q.method) add('o.method = ?', q.method);
    if (q.channel) add('o.channel = ?', q.channel);
    if (q.tag) add('EXISTS (SELECT 1 FROM order_tags t WHERE t.order_id = o.id AND t.tag = ?)', q.tag);
    const from = fromIso(q.from), to = fromIso(q.to, true);
    if (from) add('o.created_at >= ?', from); else q.from = '';
    if (to) add('o.created_at <= ?', to); else q.to = '';
    if (q.late) add(`o.status = 'processing' AND ${READY} < ?`, Date.now() - c.cfg.ship_days * 864e5);
    return { q, where: `WHERE ${w.join(' AND ')}`, args: a, stage: q.stage ? ' AND o.status = ?' : '', stageArgs: q.stage ? [q.stage] : [] };
  };
  // งานที่ค้างเรียงจากเก่าสุด ใครรอนานได้ก่อน ที่เหลือเรียงใหม่สุดก่อน
  const order = (stage) => (QUEUE.includes(stage) ? `COALESCE(${READY}, o.created_at), o.id` : 'o.created_at DESC, o.id DESC');

  get('orders', '/admin/orders', (c) => {
    const f = filter(c), { q } = f, to = linker('/admin/orders', q);
    const counts = Object.fromEntries(db.all(`SELECT o.status, COUNT(*) n FROM orders o ${f.where} GROUP BY o.status`, ...f.args).map((x) => [x.status, x.n]));
    const total = q.stage ? counts[q.stage] || 0 : Object.values(counts).reduce((a, n) => a + n, 0), [at, pages] = pageAt(c, total, 30);
    const os = db.all(`SELECT o.*, ${READY} ready FROM orders o ${f.where}${f.stage} ORDER BY ${order(q.stage)} LIMIT 30 OFFSET ?`, ...f.args, ...f.stageArgs, (at - 1) * 30);
    const ids = os.map((o) => o.id).join(',') || 0, items = Map.groupBy(db.all(`SELECT order_id, image, qty FROM order_items WHERE order_id IN (${ids}) ORDER BY id`), (i) => i.order_id), tags = Map.groupBy(db.all(`SELECT * FROM order_tags WHERE order_id IN (${ids}) ORDER BY tag`), (t) => t.order_id);
    const allTags = db.all('SELECT tag, COUNT(*) n FROM order_tags GROUP BY tag ORDER BY n DESC, tag LIMIT 40').map((t) => [t.tag, t.tag]);
    const more = [q.method, q.channel, q.tag, q.from, q.to].filter(Boolean).length;
    // จุดสามจุดท้ายแถว: แถวที่ไม่ได้ติ๊กทำแค่ใบนั้น แถวที่ติ๊กไว้ทำกับทุกใบที่ติ๊ก (คำบอกจำนวนขึ้นใน data-many)
    const press = (go, o, pic, text, attrs = '') => html`<button name="do" value="${go}:${o.number}" type="submit" ${raw(attrs)}>${icon(pic)}${text}</button>`, blank = 'formtarget="_blank"', dots = (o) => `ทำรายการกับ ${o.number}`;
    // พิมพ์ได้เฉพาะออเดอร์ที่กำลังเตรียมของ ใบที่พิมพ์แล้วบอกว่าเสร็จแทนปุ่ม (ยังกดได้เมื่อติ๊กหลายแถว ระบบข้ามใบที่พิมพ์แล้วให้)
    const paper = (o, go, pic, name, at) => html`${at ? html`<span class="rowmenu__done">${icon('check')}พิมพ์${name}แล้ว</span>` : ''}${press(go, o, pic, `พิมพ์${name}`, `${blank}${at ? ' class="is-printed"' : ''}`)}`;
    const rowMenu = (o) => html`<details class="pop rowmenu"><summary aria-label="${dots(o)}" title="${dots(o)}">${icon('more')}</summary><div class="rowmenu__list"><a href="/admin/orders/${o.number}">${icon('eye')}ดูรายละเอียด</a>${o.status === 'processing' ? html`<p data-many hidden></p>${paper(o, 'slip', 'orders', 'ใบแพ็กสินค้า', o.slip_at)}${paper(o, 'label', 'print', 'ใบปะหน้า', o.printed_at)}` : ''}${o.status === 'processing' ? press('ship', o, 'truck', 'แจ้งเลขพัสดุ') : ''}</div></details>`;
    const row = (o) => { const its = items.get(o.id) || [], n = its.reduce((a, i) => a + i.qty, 0); return html`<tr><td class="pick">${o.status === 'processing' ? html`<label><input type="checkbox" name="n" value="${o.number}" data-pick><span class="visually-hidden">เลือก ${o.number}</span></label>` : ''}</td>
<td class="o-id"><a class="strong" href="/admin/orders/${o.number}">${o.number}</a><span class="muted">${datetime(o.created_at)}${o.channel === 'web' ? '' : ` จาก ${CHANNELS[o.channel]}`}</span></td><td class="o-pics">${pics(its)}<span class="muted">${num(n)} ชิ้น</span></td><td class="o-who">${o.name}<span class="muted">${o.province}</span></td><td class="o-pay">${payBadge(o.payment)}</td>
<td class="o-state"><span class="tags">${stateBadge(db, o)}${o.status === 'processing' ? html`${printed('ใบแพ็ก', o.slip_at)}${printed('ใบปะหน้า', o.printed_at)}` : ''}${(tags.get(o.id) || []).map((t) => tag('label', t.tag))}</span></td><td class="num o-sum">${baht(o.total)}</td><td class="o-more">${rowMenu(o)}</td></tr>`; };
    show(c, 'ออเดอร์', html`${head('ออเดอร์', { actions: c.can('money') ? html`<a class="btn" href="${linker('/admin/orders.csv', q)()}">${icon('download')}ส่งออก CSV</a><a class="btn btn--primary" href="/admin/orders/new">${icon('plus')}เปิดออเดอร์เอง</a>` : '' })}
<section class="card card--list">${tabs('ขั้นตอนของออเดอร์', Object.entries(STAGES).map(([k, name]) => [to({ stage: k, late: '' }), name, k ? counts[k] || 0 : Object.values(counts).reduce((a, n) => a + n, 0), k === q.stage]))}
<form class="tools" method="get" action="/admin/orders" data-autosubmit>${q.stage ? html`<input type="hidden" name="stage" value="${q.stage}">` : ''}<div class="tools__find"><label class="visually-hidden" for="q">ค้นหาออเดอร์</label><input id="q" name="q" type="search" value="${q.q}" placeholder="เลขออเดอร์ ชื่อ เบอร์โทร หรือเลขพัสดุ"></div>
<details class="pop" ${more ? 'data-on' : ''}><summary class="btn">${icon('filter')}ตัวกรอง${more ? html` <span class="tabs__n">${num(more)}</span>` : ''}</summary><div class="pop__panel">${select('method', 'ชำระโดย', [['', 'ทุกวิธี'], ...Object.entries(METHODS)], q.method)}${select('channel', 'ช่องทางขาย', [['', 'ทุกช่องทาง'], ...Object.entries(CHANNELS)], q.channel)}${allTags.length ? select('tag', 'ป้าย', [['', 'ทุกป้าย'], ...allTags], q.tag) : ''}<div class="pair"><div class="field"><label for="from">ตั้งแต่วันที่</label><input id="from" name="from" type="date" value="${q.from}"></div><div class="field"><label for="to">ถึงวันที่</label><input id="to" name="to" type="date" value="${q.to}"></div></div><div class="pop__act"><a href="${to({ method: '', channel: '', tag: '', from: '', to: '' })}">ล้างตัวกรอง</a><button class="btn btn--primary btn--small" type="submit">ดูผลลัพธ์</button></div></div></details><button class="btn no-js" type="submit">ค้นหา</button></form>
${q.late ? html`<p class="tools__note">แสดงเฉพาะออเดอร์ที่เลยกำหนดส่ง <a href="${to({ late: '' })}">ดูทั้งหมด</a></p>` : ''}
${os.length ? html`<form method="post" action="/admin/orders/bulk" data-bulk>${csrf(c)}<table class="list list--orders"><thead><tr><th class="pick">${os.some((o) => o.status === 'processing') ? html`<label class="with-js"><input type="checkbox" data-all><span class="all__t">เลือกทั้งหน้า</span></label>` : ''}</th><th>ออเดอร์</th><th>สินค้า</th><th>ลูกค้า</th><th>การชำระ</th><th>สถานะ</th><th class="num">ยอด</th><th class="o-more"><span class="visually-hidden">ทำรายการ</span></th></tr></thead><tbody>${os.map(row)}</tbody></table></form>${pager(c, at, pages)}` : q.q || more || q.late ? empty('search', 'ไม่มีออเดอร์ที่ตรงกับเงื่อนไข', 'ลองลบตัวกรองบางอย่างออก', html`<a class="btn" href="${to({ q: '', method: '', channel: '', tag: '', from: '', to: '', late: '' })}">ล้างตัวกรอง</a>`) : empty('orders', q.stage ? `ไม่มีออเดอร์ในขั้น “${STAGES[q.stage]}”` : 'ยังไม่มีออเดอร์', 'ออเดอร์ใหม่จากหน้าร้านจะขึ้นที่นี่เอง')}</section>`);
  });

  get('money', '/admin/orders.csv', (c) => {
    const f = filter(c), os = db.all(`SELECT o.*, (SELECT GROUP_CONCAT(tag, ' ') FROM order_tags t WHERE t.order_id = o.id) tags FROM orders o ${f.where}${f.stage} ORDER BY o.created_at DESC`, ...f.args, ...f.stageArgs);
    const items = db.all('SELECT order_id, name, color, size, qty FROM order_items ORDER BY id'), by = Map.groupBy(items, (i) => i.order_id);
    c.log('ส่งออกออเดอร์', `${num(os.length)} รายการ`);
    sendCsv(c, 'orders', ['เลขออเดอร์', 'วันที่', 'สถานะ', 'การชำระ', 'วิธีชำระ', 'ช่องทาง', 'ชื่อ', 'โทร', 'อีเมล', 'ที่อยู่', 'เขต/อำเภอ', 'จังหวัด', 'รหัสไปรษณีย์', 'รายการ', 'ค่าสินค้า', 'ส่วนลด', 'โค้ด', 'ค่าส่ง', 'รวม', 'คืนเงิน', 'วิธีส่ง', 'ขนส่ง', 'เลขพัสดุ', 'ป้าย', 'หมายเหตุลูกค้า'],
      os.map((o) => [o.number, datetime(o.created_at), STATUS[o.status], PAYMENT[o.payment], METHODS[o.method], CHANNELS[o.channel], o.name, o.phone, mail(o.email), o.line, o.district, o.province, o.postcode, (by.get(o.id) || []).map((i) => `${i.name} ${i.color} ${sizeName(i.size)} x${i.qty}`).join('; '), o.subtotal, o.discount, [o.coupon, o.ship_code].filter(Boolean).join(' + '), o.shipping, o.total, o.refunded, SHIP[o.ship_method], o.carrier, o.tracking, o.tags, o.note]));
  });

  get('money', '/admin/orders/next-slip', (c) => { const o = db.get(`SELECT o.number FROM orders o WHERE o.status = 'review' ORDER BY ${order('review')} LIMIT 1`); c.redirect(o ? `/admin/orders/${o.number}` : '/admin/orders?stage=review'); });

  post('orders', '/admin/orders/bulk', (c) => {
    const [go, only] = c.f('do', 40).split(':'), ticked = c.form.getAll('n'), os = picked(only && !ticked.includes(only) ? [only] : ticked), qs = os.map((o) => `n=${o.number}`).join('&');
    if (!os.length) throw new ShopError('เลือกออเดอร์ก่อนอย่างน้อย 1 รายการ');
    if (['label', 'slip'].includes(go)) {
      const col = go === 'label' ? 'printed_at' : 'slip_at', ready = os.filter((o) => o.status === 'processing'), todo = ready.filter((o) => !o[col]);
      if (!ready.length) throw new ShopError('พิมพ์ได้เฉพาะออเดอร์ที่กำลังเตรียมของ'); if (!todo.length) throw new ShopError(`พิมพ์${go === 'label' ? 'ใบปะหน้า' : 'ใบแพ็กสินค้า'}ไปแล้วทุกใบ แก้ที่อยู่หรือเปลี่ยนขนส่งก่อนจึงพิมพ์ใหม่ได้`);
      db.tx(() => { for (const o of todo) { bookParcel(db, o, c.cfg.carrierList); db.run(`UPDATE orders SET ${col} = ? WHERE id = ?`, Date.now(), o.id); } });
      return c.redirect(`/admin/orders/print?type=${go}&${todo.map((o) => `n=${o.number}`).join('&')}`);
    }
    if (go === 'ship') {
      if (!os.some((o) => o.status === 'processing')) throw new ShopError('ออเดอร์ที่เลือกยังไม่พร้อมส่ง หรือส่งไปแล้ว');
      return c.redirect(`/admin/orders/ship?${qs}`);
    }
    throw new ShopError('เลือกสิ่งที่จะทำกับออเดอร์');
  });

  // แจ้งเลขพัสดุหลายออเดอร์: พิมพ์ทีละช่อง หรือวางสองคอลัมน์จาก Excel
  const shipPage = (c, os, errors = {}, status = 200) => {
    const typed = (o, k) => (c.f ? c.f(`${k}_${o.number}`, 40) : ''), list = c.cfg.carrierList, first = c.f ? c.f('carrier', 40) : '', own = (o) => typed(o, 'c') || (o.carrier && o.carrier !== list[0] ? o.carrier : '');
    const pickCarrier = (id, name, now, any) => html`<select id="${id}" name="${name}">${any ? html`<option value="">ตามด้านบน</option>` : ''}${list.map((x) => html`<option ${x === now ? 'selected' : ''}>${x}</option>`)}</select>`;
    show(c, 'แจ้งเลขพัสดุ', html`${head('แจ้งเลขพัสดุ', { back: ['/admin/orders?stage=processing', 'ออเดอร์ที่ต้องส่ง'], note: 'กรอกเฉพาะที่ส่งแล้ว แถวที่เว้นว่างจะยังรอส่งเหมือนเดิม' })}
${os.length ? html`<form class="stack" method="post" action="/admin/orders/ship" data-ship>${csrf(c)}${os.map((o) => html`<input type="hidden" name="n" value="${o.number}">`)}<section class="card"><div class="pair pair--even"><div class="field"><label for="carrier">ขนส่ง (ใช้กับทุกแถว)</label>${pickCarrier('carrier', 'carrier', first)}</div>
<div class="field"><label for="paste">วางจาก Excel <span class="muted">(ไม่บังคับ)</span></label><textarea id="paste" name="paste" rows="2" placeholder="เลขออเดอร์ แล้วตามด้วยเลขพัสดุ บรรทัดละหนึ่งออเดอร์">${c.f ? c.f('paste', 20000) : ''}</textarea><p class="field__hint">คัดลอกสองคอลัมน์มาวางได้เลย ระบบจับคู่ให้</p></div></div><p class="with-js shipfill"><button class="btn" type="button" data-fill>เติมเลขพัสดุตัวอย่างทุกแถว</button><span class="muted">เลขเปลี่ยนตามขนส่งของแต่ละแถว</span></p></section>
<section class="card card--list"><table class="list list--ship"><thead><tr><th>ออเดอร์</th><th>ลูกค้า</th><th>เลขพัสดุ</th><th>ขนส่ง</th></tr></thead><tbody>${os.map((o) => html`<tr><td class="o-id"><a class="strong" href="/admin/orders/${o.number}">${o.number}</a><span class="muted">${SHIP[o.ship_method]}${COD_DUE(o) ? ` เก็บปลายทาง ${baht(COD_DUE(o))}` : ''}</span></td><td>${o.name}<span class="muted">${o.province}</span></td><td><label class="visually-hidden" for="t-${o.number}">เลขพัสดุของ ${o.number}</label><input id="t-${o.number}" name="t_${o.number}" value="${typed(o, 't')}" maxlength="40" autocomplete="off" data-track="${o.number}" data-mocks="${JSON.stringify(mocksFor(list, o.id))}" ${errors[o.number] ? raw('aria-invalid="true"') : ''}>${errors[o.number] ? html`<p class="field__error">${errors[o.number]}</p>` : ''}</td><td><label class="visually-hidden" for="c-${o.number}">ขนส่งของ ${o.number}</label>${pickCarrier(`c-${o.number}`, `c_${o.number}`, own(o), true)}</td></tr>`)}</tbody></table></section>
<div class="savebar"><p>ลูกค้าจะเห็นเลขพัสดุในหน้าติดตามออเดอร์ทันที</p><button class="btn btn--primary" type="submit">${icon('truck')}แจ้งจัดส่ง</button></div></form>` : html`<section class="card">${empty('truck', 'ไม่มีออเดอร์ที่รอส่ง', 'ออเดอร์ที่ชำระแล้วจะขึ้นที่นี่')}</section>`}`, status);
  };
  get('orders', '/admin/orders/ship', (c) => {
    const ns = c.query.getAll('n');
    shipPage(c, (ns.length ? picked(ns) : db.all(`SELECT o.*, ${READY} ready FROM orders o WHERE o.status = 'processing' ORDER BY ready LIMIT 100`)).filter((o) => o.status === 'processing'));
  });
  post('orders', '/admin/orders/ship', (c) => {
    const os = picked(c.form.getAll('n')), codes = new Map(), errors = {}; let done = 0;
    for (const line of c.f('paste', 20000).split(/\r?\n/)) { const m = /^\s*([A-Za-z0-9]{4,24})[\s,;]+([A-Za-z0-9-]{4,40})\s*$/.exec(line); if (m) codes.set(m[1].toUpperCase(), m[2]); }
    for (const o of os) {
      const code = c.f(`t_${o.number}`, 40) || codes.get(o.number); if (!code) continue;
      const own = c.f(`c_${o.number}`, 40) || c.f('carrier', 40), carrier = c.cfg.carrierList.includes(own) ? own : '';
      try {
        if (!TRACKING.test(code)) throw new ShopError('เลขพัสดุใช้ได้เฉพาะ A-Z ตัวเลข และขีดกลาง');
        moveOrder(db, o.id, 'shipped', { tracking: code.toUpperCase(), carrier, userId: c.user.id }); c.log('แจ้งจัดส่ง', o.number, `/admin/orders/${o.number}`); done += 1;
      } catch (e) { if (!(e instanceof ShopError)) throw e; errors[o.number] = e.message; }
    }
    if (Object.keys(errors).length) { if (done) c.flash(`แจ้งจัดส่งแล้ว ${num(done)} ออเดอร์ เหลือที่ต้องแก้ด้านล่าง`, 'error'); c.work = null; return shipPage(c, picked(Object.keys(errors)), errors, 422); }
    if (!done) throw new ShopError('ยังไม่ได้กรอกเลขพัสดุของออเดอร์ไหน');
    c.flash(`แจ้งจัดส่งแล้ว ${num(done)} ออเดอร์`); c.redirect('/admin/orders?stage=processing');
  });
}
