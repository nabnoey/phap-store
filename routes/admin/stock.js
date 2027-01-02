// สต็อกทุกตัวเลือกในหน้าเดียว: รับเข้า ตัดออก นับใหม่ และประวัติเข้าออก
import { html, raw, num, signed, datetime } from '../../lib/html.js';
import { HttpError } from '../../lib/http.js';
import { int, like, pageAt, DAY } from '../../lib/input.js';
import { sendCsv } from '../../lib/csv.js';
import { csrf, pager, sizeName, swatch } from '../../views/layout.js';
import { moveStock, ShopError, STOCK_REASONS } from '../../lib/store.js';
import { IN_CATEGORY } from '../../lib/catalog.js';
import { show, head, tabs, tag, thumb, empty, catOptions } from '../../views/admin.js';
import { icon } from '../../views/icons.js';

// รายการที่แอดมินบันทึกเองได้ คู่กับคำอธิบายใต้ปุ่มเลือก
const MODES = {
  receive: 'ใส่จำนวนที่รับมา ระบบบวกเพิ่มจากยอดเดิมให้',
  return: 'ใส่จำนวนที่คืนมาและขายต่อได้ ระบบบวกเพิ่มจากยอดเดิมให้',
  loss: 'ใส่จำนวนที่ต้องตัดทิ้ง ระบบหักจากยอดเดิมให้',
  count: 'นับของทั้งหมดบนชั้น รวมชิ้นที่จองไว้แต่ยังไม่ส่ง ระบบหักส่วนที่จองให้เอง',
};
const PER = 100;
// ชิ้นที่ลูกค้าสั่งแล้วแต่ยังไม่ส่ง ถูกหักจากยอดขายแล้ว แต่ตัวของยังอยู่บนชั้น
const HELD = "(SELECT COALESCE(SUM(i.qty), 0) FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.variant_id = v.id AND o.status IN ('pending', 'review', 'processing'))";
const digits = (s) => s.replace(/[\s,]/g, '');
// ขายไปกี่ชิ้นใน 30 วัน หักที่ยกเลิกแล้ว ใช้คาดว่าของที่เหลือพอขายอีกกี่วัน
const SOLD30 = "MAX(0, (SELECT COALESCE(SUM(-m.delta), 0) FROM stock_moves m WHERE m.variant_id = v.id AND m.reason IN ('order', 'cancel') AND m.created_at >= ?))";
const lasts = (v) => (v.sold ? Math.floor((v.stock / v.sold) * 30) : null);
const find = (hidden, q, placeholder, name, label, options) => html`<form class="tools find" method="get" data-autosubmit>${Object.entries(hidden).map(([k, v]) => (v ? html`<input type="hidden" name="${k}" value="${v}">` : ''))}<div class="tools__find"><label class="visually-hidden" for="q">ค้นหา</label><input id="q" name="q" type="search" value="${q}" placeholder="${placeholder}"></div><div class="field"><label class="visually-hidden" for="pick">${label}</label><select id="pick" name="${name}">${options}</select></div><button class="btn no-js" type="submit">ค้นหา</button></form>`;

export default function ({ get, post }, db) {
  // error มีค่าเมื่อบันทึกไม่ผ่าน จะเติมตัวเลขที่กรอกไว้กลับเข้าฟอร์ม
  const list = (c, error) => {
    const g = (k) => (c.query.get(k) || '').trim().slice(0, 80);
    const q = { q: g('q'), category: g('category'), status: ['low', 'out'].includes(g('status')) ? g('status') : '', product: /^\d{1,9}$/.test(g('product')) ? g('product') : '', mode: Object.hasOwn(MODES, g('mode')) && g('mode') !== 'receive' ? g('mode') : '' };
    const link = (over) => { const u = new URLSearchParams(Object.entries({ ...q, ...over }).filter(([, v]) => v)); return `/admin/stock${u.size ? `?${u}` : ''}`; };
    const where = ['1'], args = [];
    if (q.q) { where.push("(p.name LIKE ? ESCAPE '\\' OR v.sku LIKE ? ESCAPE '\\' OR v.color LIKE ? ESCAPE '\\')"); args.push(like(q.q), like(q.q), like(q.q)); }
    if (q.category) { where.push(IN_CATEGORY); args.push(q.category, q.category); }
    if (q.product) { where.push('p.id = ?'); args.push(Number(q.product)); }
    const from = `FROM variants v JOIN products p ON p.id = v.product_id JOIN categories k ON k.id = p.category_id LEFT JOIN categories m ON m.id = k.parent_id WHERE ${where.join(' AND ')}`;
    const LOW = c.cfg.low_stock, LEVELS = { '': ['ทั้งหมด', ''], low: ['ใกล้หมด', ` AND v.active AND p.active AND v.stock BETWEEN 1 AND ${LOW}`], out: ['หมด', ' AND v.active AND p.active AND v.stock = 0'] };
    const count = (sql) => db.get(`SELECT COUNT(*) n ${from}${sql}`, ...args).n;
    const total = count(LEVELS[q.status][1]), [at, pages] = pageAt(c, total, PER);
    const rows = db.all(`SELECT v.*, p.name, p.image, p.active on_sale, k.name cat, ${HELD} held, ${SOLD30} sold
      ${from}${LEVELS[q.status][1]} ORDER BY COALESCE(m.sort, k.sort), k.sort, p.name, p.id, v.id LIMIT ? OFFSET ?`, Date.now() - 30 * DAY, ...args, PER, (at - 1) * PER);
    const groups = [...Map.groupBy(rows, (v) => v.product_id).values()];
    const only = q.product ? db.get('SELECT name FROM products WHERE id = ?', Number(q.product)) : null;
    const mode = error && Object.hasOwn(MODES, c.f('mode')) ? c.f('mode') : q.mode || 'receive';
    const typed = (v, k) => (error ? c.f(`${k}${v.id}`, 20) : '');
    const row = (v) => {
      const again = error?.moved?.includes(v.id), qty = again ? '' : typed(v, 'q'), seen = qty && /^\d+$/.test(typed(v, 's')) ? typed(v, 's') : v.stock + v.held, label = `${v.name} ${v.color} ${sizeName(v.size)}`, live = v.active && v.on_sale;
      const days = lasts(v), soon = live && days != null && days < 14, state = !live ? tag('plain', 'ปิดขาย') : v.stock === 0 ? tag('pink', 'หมด') : v.stock <= LOW ? tag('butter', 'ใกล้หมด') : tag('ok', 'ปกติ');
      return html`<tr><td><span class="stock__v">${swatch(v.hex)}<span>${v.color}, ${sizeName(v.size)}${v.active ? '' : html` <span class="muted">ปิดขาย</span>`}</span></span><span class="stock__sub">${v.sku}${v.held ? ` จองไว้ ${num(v.held)}` : ''}${soon ? ` พอขายอีก ${num(days)} วัน` : ''} <a href="/admin/stock/history?v=${v.id}" aria-label="ประวัติ ${label}">ประวัติ</a></span></td><td class="stock__wide muted">${v.sku}</td><td class="num stock__wide">${num(v.sold)}</td><td class="num stock__wide">${days == null ? html`<span class="muted">ไม่มียอดขาย</span>` : html`<span class="${soon ? 'late' : ''}">${days > 365 ? 'เกินปี' : `${num(days)} วัน`}</span>`}</td><td class="num stock__wide">${num(v.held)}</td>
<td class="stock__wide stock__state">${state}</td><td class="num">${live && v.stock <= LOW ? html`<span class="stock__narrow">${state} </span>` : ''}<b class="stock__left" data-now="${v.stock}">${num(v.stock)}</b></td>
<td class="num stock__cell"><input class="stock__qty" name="q${v.id}" value="${qty}" inputmode="numeric" maxlength="7" aria-label="จำนวน ${label}" ${again || error?.variant === v.id ? raw('aria-invalid="true"') : ''} data-qty><input type="hidden" name="s${v.id}" value="${seen}" data-seen></td><td class="num with-js"><output data-next class="${again ? 'is-bad' : ''}">${again ? 'นับใหม่' : ''}</output></td><td class="num stock__wide"><a href="/admin/stock/history?v=${v.id}" aria-label="ประวัติ ${label}">ประวัติ</a></td></tr>`;
    };
    const title = q.mode === 'count' ? 'นับสต็อก' : 'เช็กสต็อก';
    show(c, title, html`${head(title, { actions: html`<a class="btn" href="/admin/stock.csv">${icon('download')}ส่งออก CSV</a><a class="btn" href="/admin/stock/history">${icon('log')}ประวัติเข้าออก</a>` })}<section class="card card--list">
${tabs('กรองตามยอดคงเหลือ', Object.entries(LEVELS).map(([key, [name, sql]]) => [link({ status: key }), name, count(sql), key === q.status]))}
${find({ status: q.status, product: q.product, mode: q.mode || 'receive' }, q.q, 'ชื่อสินค้า สี หรือ SKU', 'category', 'หมวด', html`<option value="">ทุกหมวด</option>${catOptions(db, q.category)}`)}
${only ? html`<p class="tools__note">แสดงเฉพาะ <b>${only.name}</b> <a href="${link({ product: '' })}">ดูทุกสินค้า</a></p>` : ''}${error ? html`<p class="alert" role="alert">${error.message} ยังไม่ได้บันทึกแถวไหนเลย แก้แล้วกดบันทึกอีกครั้ง</p>` : ''}
${rows.length ? html`<form class="stock" method="post" action="/admin/stock${c.url.search}" autocomplete="off" data-stockform>${csrf(c)}
<div class="stock__head"><div><fieldset class="seg"><legend>จะบันทึกอะไร</legend>${Object.keys(MODES).map((k) => html`<input type="radio" name="mode" id="m-${k}" value="${k}" ${k === mode ? 'checked' : ''}><label for="m-${k}">${STOCK_REASONS[k]}</label>`)}</fieldset><p class="muted stock__hint">${Object.entries(MODES).map(([k, t]) => html`<span class="is-${k}">${t}</span>`)}</p></div>
<div class="field"><label for="note">หมายเหตุ <span class="muted">(ไม่บังคับ)</span></label><input id="note" name="note" maxlength="120" value="${error ? c.f('note', 120) : ''}" placeholder="เช่น เลขใบส่งของ"></div></div>
<table class="list"><thead><tr><th>ตัวเลือก</th><th class="stock__wide">SKU</th><th class="num stock__wide">ขาย 30 วัน</th><th class="num stock__wide">พอขายอีก</th><th class="num stock__wide">จองไว้</th><th class="stock__wide stock__state">สถานะ</th><th class="num">พร้อมขาย</th><th class="num">จำนวน</th><th class="num with-js">ยอดใหม่</th><th class="stock__wide"><span class="visually-hidden">ประวัติ</span></th></tr></thead>
${groups.map((vs) => html`<tbody><tr class="stock__group"><th colspan="10" scope="rowgroup"><span class="who2">${thumb(vs[0].image, 'thumb--small')}${c.can('products') ? html`<a class="strong" href="/admin/products/${vs[0].product_id}">${vs[0].name}</a>` : html`<b>${vs[0].name}</b>`}<span class="muted">${vs[0].cat}${vs[0].on_sale ? '' : ', ซ่อนจากหน้าร้าน'}</span></span></th></tr>${vs.map(row)}</tbody>`)}</table>
<div class="stock__bar"><p role="status" data-sum>กรอกเฉพาะแถวที่เปลี่ยน แถวที่เว้นว่างไม่ถูกแตะ</p><button class="btn btn--primary" type="submit" data-save>${icon('check')}บันทึกสต็อก</button></div></form>${pager(c, at, pages)}` : empty('stock', q.status === 'low' ? 'ไม่มีตัวเลือกที่ใกล้หมด' : q.status === 'out' ? 'ไม่มีตัวเลือกที่หมด' : 'ไม่มีตัวเลือกที่ตรงกับเงื่อนไข', '', html`<a class="btn" href="/admin/stock">ดูทั้งหมด</a>`)}</section>`, error ? 422 : 200);
  };
  get('stock', '/admin/stock', (c) => list(c));
  get('stock', '/admin/stock.csv', (c) => {
    const vs = db.all(`SELECT v.*, p.name, k.name cat, p.active on_sale, ${HELD} held, ${SOLD30} sold FROM variants v JOIN products p ON p.id = v.product_id JOIN categories k ON k.id = p.category_id ORDER BY k.sort, p.name, v.id`, Date.now() - 30 * DAY);
    c.log('ส่งออกสต็อก', `${num(vs.length)} ตัวเลือก`);
    sendCsv(c, 'stock', ['สินค้า', 'หมวด', 'SKU', 'สี', 'ไซซ์', 'พร้อมขาย', 'จองไว้', 'บนชั้น', 'ขาย 30 วัน', 'พอขายอีก (วัน)', 'สถานะ'], vs.map((v) => [v.name, v.cat, v.sku, v.color, v.size, v.stock, v.held, v.stock + v.held, v.sold, lasts(v), v.active && v.on_sale ? 'ขายอยู่' : 'ซ่อนอยู่']));
  });

  // บันทึกทีเดียวหลายแถว แถวใดผิดจะไม่บันทึกเลยทั้งชุด
  post('stock', '/admin/stock', (c) => {
    const mode = c.f('mode'), note = c.f('note', 120), done = { n: 0, net: 0 };
    try {
      if (!Object.hasOwn(MODES, mode)) throw new ShopError('เลือกก่อนว่าจะบันทึกอะไร');
      const ids = [...new Set(c.form.keys())].filter((k) => /^q\d{1,9}$/.test(k)).map((k) => Number(k.slice(1))).filter((id) => { const v = digits(c.f(`q${id}`)); return v !== '' && (mode === 'count' || Number(v) !== 0); });
      if (!ids.length) throw new ShopError('ยังไม่ได้กรอกจำนวนในแถวไหน');
      db.tx(() => {
        const vs = ids.map((id) => db.get(`SELECT v.id, v.sku, v.stock, ${HELD} held FROM variants v WHERE v.id = ?`, id));
        if (vs.includes(undefined)) throw new ShopError('มีตัวเลือกที่ไม่อยู่ในระบบแล้ว');
        // ของบนชั้น = พร้อมขาย + จองไว้ ลูกค้าสั่งหรือยกเลิกไม่ทำให้ค่านี้เปลี่ยน แต่ถ้ามีการส่งหรือรับของหลังเปิดหน้า
        // จะบอกไม่ได้ว่านับก่อนหรือหลังของขยับ ต้องนับแถวนั้นใหม่ ไม่อย่างนั้นของที่ส่งไปแล้วจะถูกบันทึกว่าหาย
        const moved = mode === 'count' ? vs.filter((v) => int(c.f(`s${v.id}`), `ยอดเดิมของ ${v.sku} `) !== v.stock + v.held) : [];
        if (moved.length) throw Object.assign(new ShopError(`มี ${num(moved.length)} ตัวเลือกที่ถูกส่งออกหรือรับเข้าระหว่างที่นับ นับเฉพาะแถวที่เน้นสีแดงใหม่`), { moved: moved.map((v) => v.id) });
        for (const v of vs) {
          const { id } = v;
          try {
            const n = int(digits(c.f(`q${id}`)), `จำนวนของ ${v.sku} `, { max: 1e5 });
            const delta = mode === 'count' ? n - v.stock - v.held : mode === 'loss' ? -n : n;
            if (mode === 'count' && v.stock + delta < 0) throw new ShopError(`${v.sku} นับได้น้อยกว่าที่ลูกค้าจองไว้ ${num(v.held)} ชิ้น ยกเลิกออเดอร์ที่ส่งไม่ได้ก่อน แล้วนับใหม่`);
            moveStock(db, id, delta, mode, { note, userId: c.user.id, name: v.sku });
            done.n += 1; done.net += delta;
          } catch (e) { if (e instanceof ShopError) e.variant = id; throw e; }
        }
      });
    } catch (e) { if (!(e instanceof ShopError)) throw e; return list(c, e); }
    c.log(STOCK_REASONS[mode], `${num(done.n)} ตัวเลือก ${signed(done.net)} ชิ้น`, `/admin/stock/history?reason=${mode}`);
    c.flash(`บันทึก${STOCK_REASONS[mode]}แล้ว ${num(done.n)} ตัวเลือก ${mode === 'count' ? `ส่วนต่างรวม ${signed(done.net)}` : `รวม ${num(Math.abs(done.net))}`} ชิ้น`);
    // จำโหมดไว้ คนที่นับทีละหมวดจะได้ไม่เผลอกรอกยอดนับลงในโหมดรับของเข้า
    const back = new URLSearchParams(c.query); if (mode === 'receive') back.delete('mode'); else back.set('mode', mode);
    c.redirect(`/admin/stock${back.size ? `?${back}` : ''}`);
  });

  get('stock', '/admin/stock/history', (c) => {
    const id = Number(c.query.get('v')) || 0, q = (c.query.get('q') || '').trim().slice(0, 80), reason = Object.hasOwn(STOCK_REASONS, c.query.get('reason') || '') ? c.query.get('reason') : '';
    const one = id ? db.get('SELECT v.*, p.name FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?', id) : null;
    if (id && !one) throw new HttpError(404, 'ไม่พบตัวเลือกสินค้านี้');
    const from = `FROM stock_moves m JOIN variants v ON v.id = m.variant_id JOIN products p ON p.id = v.product_id LEFT JOIN orders o ON o.id = m.order_id LEFT JOIN users u ON u.id = m.user_id
      WHERE (? = 0 OR m.variant_id = ?) AND (? = '' OR m.reason = ?) AND (? = '' OR p.name LIKE ? ESCAPE '\\' OR v.sku LIKE ? ESCAPE '\\' OR v.color LIKE ? ESCAPE '\\' OR o.number LIKE ? ESCAPE '\\' OR m.note LIKE ? ESCAPE '\\')`;
    const args = [id, id, reason, reason, q, ...Array(5).fill(like(q))];
    const [at, pages] = pageAt(c, db.get(`SELECT COUNT(*) n ${from}`, ...args).n, 50);
    const ms = db.all(`SELECT m.*, v.size, v.color, v.sku, p.name, o.number, u.name who ${from} ORDER BY m.id DESC LIMIT 50 OFFSET ?`, ...args, (at - 1) * 50);
    show(c, 'ประวัติเข้าออก', html`${head('ประวัติเข้าออก', { back: [`/admin/stock${one ? `?product=${one.product_id}` : ''}`, 'สต็อก'] })}<section class="card card--list">
${one ? html`<p class="tools__note"><b>${one.name}</b> ${one.color}, ${sizeName(one.size)} <span class="muted">${one.sku}</span> พร้อมขาย <b>${num(one.stock)}</b> ชิ้น <a href="/admin/stock/history">ดูทุกตัวเลือก</a></p>` : ''}
${find({ v: one ? id : '' }, q, 'สินค้า SKU เลขออเดอร์ หรือหมายเหตุ', 'reason', 'รายการ', html`<option value="">ทุกรายการ</option>${Object.entries(STOCK_REASONS).map(([k, n]) => html`<option value="${k}" ${k === reason ? 'selected' : ''}>${n}</option>`)}`)}
${ms.length ? html`<table class="list log ${one ? 'log--one' : ''}"><thead><tr><th>เวลา</th>${one ? '' : html`<th>สินค้า</th>`}<th>รายการ</th><th class="log__move">สต็อกเปลี่ยน</th><th class="num">จาก → เหลือ</th><th class="log__by">โดย</th></tr></thead><tbody>${ms.map((m) => html`<tr><td class="log__at">${datetime(m.created_at)}</td>${one ? '' : html`<td class="log__item"><a href="/admin/stock/history?v=${m.variant_id}">${m.name}</a><br><span class="muted">${m.color}, ${sizeName(m.size)}, ${m.sku}</span></td>`}<td class="log__what">${STOCK_REASONS[m.reason]}${m.number ? html` <a href="/admin/orders/${m.number}">${m.number}</a>` : ''}${m.note ? html`<br><span class="muted">${m.note}</span>` : ''}</td><td class="log__move">${m.delta ? tag(m.delta > 0 ? 'moss' : 'clay', `${m.delta > 0 ? 'เข้า' : 'ออก'} ${num(Math.abs(m.delta))} ชิ้น`) : tag('plain', 'ไม่เปลี่ยน')}</td><td class="num log__left"><span class="muted">${num(m.balance - m.delta)}</span> → <b>${num(m.balance)}</b></td><td class="log__by">${m.who || 'ระบบ'}</td></tr>`)}</tbody></table>${pager(c, at, pages)}` : empty('log', one && !q && !reason ? 'ตัวเลือกนี้ยังไม่เคยมีของเข้าหรือออก' : 'ไม่มีรายการที่ตรงกับเงื่อนไข', '', html`<a class="btn" href="/admin/stock/history">ดูทั้งหมด</a>`)}</section>`);
  });
}
