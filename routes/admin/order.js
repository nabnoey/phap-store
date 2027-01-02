// หน้าออเดอร์เดียว: บอกขั้นต่อไปขั้นเดียวให้ชัด ข้อมูลอื่นอยู่รอบๆ
import { esc, html, raw, num, baht, date, datetime } from '../../lib/html.js';
import { bookParcel, mockTracking, mocksFor } from '../../lib/parcel.js';
import { HttpError } from '../../lib/http.js';
import { int } from '../../lib/input.js';
import { READY, shipBy } from '../../lib/work.js';
import { closesAt, moveOrder, setAddress, validateAddress, refundOrder, returnable, event, canMove, ShopError, METHODS, CHANNELS, EVENTS, SHIP, REASONS, RETURN_STATUS } from '../../lib/store.js';
import { csrf, field, sizeName } from '../../views/layout.js';
import { show, head, stateBadge, payBadge, tag, thumb, select, mail, NO_MAIL } from '../../views/admin.js';
import { icon } from '../../views/icons.js';
import { totals } from '../checkout.js';

const STEPS = [['paid', 'ชำระเงิน'], ['processing', 'เตรียมของ'], ['shipped', 'จัดส่ง'], ['delivered', 'ได้รับแล้ว']];
export const returnItems = (db, id) => db.all('SELECT x.*, i.name, i.size, i.color, i.image, i.price, i.variant_id FROM return_items x JOIN order_items i ON i.id = x.order_item_id WHERE x.return_id = ? ORDER BY i.id', id);

export default function ({ get, post }, db) {
  const load = (c) => { const o = db.get(`SELECT o.*, ${READY} ready FROM orders o WHERE o.number = ?`, c.params.number); if (!o) throw new HttpError(404, 'ไม่พบออเดอร์นี้'); return o; };
  const noMail = (o) => o.email.endsWith(NO_MAIL);
  const url = (o, tail = '') => `/admin/orders/${o.number}${tail}`;

  // bad: ค่าที่กรอกผิดในฟอร์มที่อยู่ จะเปิดฟอร์มค้างไว้พร้อมค่าที่พิมพ์
  const page = (c, bad, status = 200) => {
    const o = load(c), money = c.can('money'), items = db.all('SELECT i.*, v.sku FROM order_items i LEFT JOIN variants v ON v.id = i.variant_id WHERE order_id = ? ORDER BY i.id', o.id), slip = db.get('SELECT at FROM slips WHERE order_id = ?', o.id);
    const tags = db.all('SELECT tag FROM order_tags WHERE order_id = ? ORDER BY tag', o.id), known = db.all('SELECT DISTINCT tag FROM order_tags ORDER BY tag LIMIT 40'), rets = db.all('SELECT * FROM returns WHERE order_id = ? ORDER BY id DESC', o.id);
    const before = db.get("SELECT COUNT(*) n FROM orders WHERE email = ? COLLATE NOCASE AND status <> 'cancelled' AND id < ?", o.email, o.id).n, waiting = db.get("SELECT COUNT(*) n FROM orders WHERE status = 'review' AND id <> ?", o.id).n;
    const form = (path, body, cls = 'act', attrs = '') => html`<form class="${cls}" method="post" action="${url(o, path)}" ${raw(attrs)}>${csrf(c)}${body}</form>`;
    const step = { processing: 1, shipped: 3, delivered: 4 }[o.status] ?? 0;
    const steps = o.status === 'cancelled' ? '' : html`<ol class="steps" aria-label="ความคืบหน้า">${STEPS.map(([, name], i) => html`<li class="${i < step ? 'is-done' : i === step ? 'is-now' : ''}" ${i === step ? raw('aria-current="step"') : ''}><span class="steps__dot">${i < step ? icon('check') : num(i + 1)}</span>${i === 0 && o.method === 'cod' ? 'เก็บปลายทาง' : name}${i < step ? html`<span class="visually-hidden"> เสร็จแล้ว</span>` : ''}</li>`)}</ol>`;
    const carriers = c.cfg.carrierList.map((x) => [x, x]);
    // พิมพ์ทีละขั้น ใบที่พิมพ์แล้วไม่มีปุ่มให้กดซ้ำ จนกว่าจะแก้ที่อยู่หรือเปลี่ยนขนส่ง (ปุ่มพิมพ์ต้องอยู่หลังปุ่มแจ้งส่งใน form= เพื่อให้ Enter ยังเป็นแจ้งส่ง)
    const sheet = (o, type, name, where, at) => html`<li class="${at ? 'is-done' : ''}"><span class="prints__what"><b>${name}</b><span class="muted">${where}</span></span>${at ? html`<span class="tag tag--moss prints__ok">${icon('check')}พิมพ์${name}เรียบร้อยแล้ว</span>` : ''}<button class="btn" name="type" value="${type}" type="submit" formaction="${url(o, '/print')}" formtarget="_blank">${icon('print')}พิมพ์${name}</button></li>`;
    const next = {
      pending: () => html`<h2>รอลูกค้าชำระเงิน</h2><p>${METHODS[o.method]} ยอด <b>${baht(o.total)}</b> ถ้าไม่ชำระในเวลาที่กำหนด ระบบยกเลิกและคืนของเข้าสต็อกให้เอง</p>${money ? form('/status', html`<input type="hidden" name="paid" value="1"><button class="btn" name="to" value="processing" type="submit">ได้รับเงินแล้ว บันทึกเอง</button>`) : ''}`,
      review: () => html`<h2>ตรวจสลิป${waiting ? html` <span class="muted">เหลืออีก ${num(waiting)} ใบหลังจากนี้</span>` : ''}</h2><div class="slipcheck">${slip ? html`<a class="slipcheck__pic" href="${url(o, '/slip')}" target="_blank" rel="noopener"><img src="${url(o, '/slip')}" alt="สลิปที่ลูกค้าแนบมา กดเพื่อดูขนาดเต็ม"></a>` : ''}<div class="slipcheck__do"><dl class="facts2"><div><dt>ยอดที่ต้องได้รับ</dt><dd class="big">${baht(o.total)}</dd></div><div><dt>เข้าบัญชี</dt><dd>${c.cfg.bank} ${c.cfg.bank_no}<br>${c.cfg.bank_name}</dd></div>${slip ? html`<div><dt>ส่งมาเมื่อ</dt><dd>${datetime(slip.at)}</dd></div>` : ''}</dl><p class="muted">เปิดแอปธนาคารเทียบยอดก่อนยืนยัน รูปสลิปปลอมกันได้ยาก</p>${money ? form('/status', html`<button class="btn btn--primary" name="to" value="processing" type="submit">${icon('check')}เงินเข้าแล้ว ยืนยันสลิป</button><button class="btn" name="to" value="pending" type="submit">สลิปไม่ถูกต้อง ให้ส่งใหม่</button>`) : html`<p>รอผู้จัดการตรวจสลิป</p>`}</div></div>`,
      processing: () => html`<h2>แพ็กและส่ง</h2><p>${shipBy(db, o.ready) < Date.now() ? html`<b class="late">เลยกำหนดส่งแล้ว ควรส่งตั้งแต่ ${date(shipBy(db, o.ready))}</b>` : html`ส่งภายใน <b>${date(shipBy(db, o.ready))}</b>`}${o.method === 'cod' ? html` เก็บเงินปลายทาง <b>${baht(o.total)}</b>` : ''}</p>${form('/status', html`<button class="visually-hidden" name="to" value="shipped" type="submit" tabindex="-1" aria-hidden="true"></button><div class="pair">${select('carrier', 'ขนส่ง', carriers, o.carrier || carriers[0][0])}${field('tracking', 'เลขพัสดุ', { value: o.tracking || mockTracking(carriers[0][0], o.id), hint: `เลขตัวอย่างสำหรับเดโม เปลี่ยนตามขนส่งที่เลือก${o.printed_at || o.slip_at ? ' ถ้าเปลี่ยน ต้องพิมพ์ใหม่ทั้งสองใบ' : ''}`, attrs: 'maxlength="40" autocomplete="off"' })}</div><ol class="prints" data-prints>${sheet(o, 'slip', 'ใบแพ็กสินค้า', 'ใส่ไว้ในกล่อง', o.slip_at)}${sheet(o, 'label', 'ใบปะหน้า', 'ติดนอกกล่อง', o.printed_at)}</ol><div class="act act--ship"><button class="btn btn--primary" name="to" value="shipped" type="submit">${icon('truck')}แจ้งจัดส่ง</button></div>`, 'act', `data-mocks="${esc(JSON.stringify(mocksFor(c.cfg.carrierList, o.id)))}"`)}`,
      shipped: () => html`<h2>ของอยู่ระหว่างทาง</h2><p>${o.carrier || 'ขนส่ง'} เลขพัสดุ <b class="num">${o.tracking}</b></p>${noMail(o) ? html`<p>ออเดอร์นี้ไม่มีอีเมล ลูกค้าเข้ามายืนยันเองไม่ได้ เมื่อลูกค้าแจ้งว่าได้ของแล้วให้ร้านบันทึกแทน</p>${form('/status', html`<button class="btn btn--primary" name="to" value="delivered" type="submit">${icon('check')}ลูกค้าแจ้งว่าได้รับแล้ว${o.method === 'cod' ? ' และจ่ายเงินแล้ว' : ''}</button>`)}` : html`<p>รอลูกค้ากด “ได้รับสินค้าแล้ว” ในหน้าออเดอร์${o.method === 'cod' ? ' แล้วระบบจะบันทึกว่าเก็บเงินปลายทางแล้วให้' : ''}</p>`}<p class="muted">ถ้าไม่มีใครกด ระบบปิดออเดอร์ให้เองวันที่ ${date(closesAt(db, o.id))} ถ้าพัสดุตีกลับให้ยกเลิกก่อนวันนั้น</p>`,
      delivered: () => html`<h2>ส่งถึงลูกค้าแล้ว</h2><p>${o.carrier || 'ขนส่ง'} เลขพัสดุ <b class="num">${o.tracking || 'ไม่ระบุ'}</b> ออเดอร์นี้เสร็จเรียบร้อย</p>`,
      cancelled: () => html`<h2>ออเดอร์นี้ถูกยกเลิก</h2><p>ของกลับเข้าสต็อกแล้ว${o.refunded ? ` และบันทึกว่าคืนเงิน ${baht(o.refunded)}` : ''}</p>`,
    }[o.status]();
    const events = [...db.all('SELECT e.*, u.name who, u.role FROM order_events e LEFT JOIN users u ON u.id = e.user_id WHERE order_id = ?', o.id).map((e, i) => ({ ...e, title: e.status === 'pending' && i === 0 ? 'ลูกค้าสั่งซื้อ' : EVENTS[e.status] || e.status })), ...db.all('SELECT n.*, u.name who FROM order_notes n LEFT JOIN users u ON u.id = n.user_id WHERE order_id = ?', o.id).map((n) => ({ ...n, title: 'โน้ตในร้าน', note: n.body, team: true }))].sort((a, b) => b.at - a.at || b.id - a.id);
    const canRefund = money && ['shipped', 'delivered'].includes(o.status) && ['paid', 'partial'].includes(o.payment), left = canRefund ? returnable(db, o.id) : [], editable = ['pending', 'review', 'processing'].includes(o.status);
    const a = bad?.v || o, f = (n, l, x = {}) => field(n, l, { value: a[n], error: bad?.errors[n], ...x });
    show(c, o.number, html`${head(o.number, { back: ['/admin/orders', 'ออเดอร์ทั้งหมด'], after: html`<span class="tags">${stateBadge(db, o)}${payBadge(o.payment)}</span>`, note: `${datetime(o.created_at)} จาก ${CHANNELS[o.channel]}` })}${steps}
<div class="split split--order"><div class="stack"><section class="card card--next">${next}</section>
${rets.length ? html`<section class="card"><h2>คืนสินค้า</h2><ul class="mini">${rets.map((r) => html`<li><span class="mini__what">${money ? html`<a href="/admin/returns/${r.id}">${REASONS[r.reason]}</a>` : REASONS[r.reason]}<span class="muted">${date(r.created_at)}</span></span>${tag({ requested: 'pink', approved: 'butter', refunded: 'moss', rejected: 'plain' }[r.status], RETURN_STATUS[r.status])}<b class="num">${r.amount ? baht(r.amount) : ''}</b></li>`)}</ul></section>` : ''}
<section class="card"><h2>สินค้า</h2><ul class="goods">${items.map((i) => html`<li>${thumb(i.image, 'thumb--big')}<span class="goods__what">${i.product_id && c.can('products') ? html`<a href="/admin/products/${i.product_id}">${i.name}</a>` : html`<b>${i.name}</b>`}<span class="muted">${i.color}, ${sizeName(i.size)}${i.sku ? `, ${i.sku}` : ''}</span></span><span class="num">${baht(i.price)} x ${num(i.qty)}</span><b class="num">${baht(i.price * i.qty)}</b></li>`)}</ul><div class="goods__sum">${totals(o)}</div>${o.note ? html`<p class="quote"><b>ลูกค้าฝากไว้</b> ${o.note}</p>` : ''}
${canRefund ? html`<details class="more"><summary>คืนเงินหรือรับของคืน</summary>${form('/refund', html`<p>คืนได้อีกไม่เกิน <b>${baht(o.total - o.refunded)}</b> ระบบจดยอดไว้ให้ ส่วนการโอนเงินคืนต้องทำเองผ่านช่องทางที่ลูกค้าจ่ายมา</p>${left.some((i) => i.rest > 0) ? html`<ul class="goods goods--back">${left.filter((i) => i.rest > 0).map((i) => html`<li>${thumb(i.image)}<span class="goods__what"><b>${i.name}</b><span class="muted">${i.color}, ${sizeName(i.size)}</span></span><span class="field"><label for="b${i.id}">รับคืน</label><select id="b${i.id}" name="b${i.id}" data-back="${i.price}">${Array.from({ length: i.rest + 1 }, (_, n) => html`<option>${n}</option>`)}</select></span><label class="check"><input type="checkbox" name="s${i.id}" value="1" checked> คืนเข้าสต็อก</label></li>`)}</ul>` : ''}<div class="pair">${field('amount', 'ยอดที่คืน (บาท)', { attrs: `inputmode="numeric" data-amount data-rate="${o.subtotal ? (o.subtotal - o.discount) / o.subtotal : 0}" data-max="${o.total - o.refunded}"` })}${select('reason', 'เหตุผล', Object.entries(REASONS), 'damaged')}</div>${field('note', 'บันทึกเพิ่ม', { required: false, id: 'f-rnote', attrs: 'maxlength="300"' })}<button class="btn btn--primary" type="submit">บันทึกการคืนเงิน</button>`)}</details>` : ''}</section>
<section class="card" id="log"><h2>บันทึกและประวัติ</h2>${form('/note', html`<label class="visually-hidden" for="body">ข้อความ</label><textarea id="body" name="body" rows="2" maxlength="1000" required placeholder="จดอะไรไว้เกี่ยวกับออเดอร์นี้"></textarea><div class="act act--row"><button class="btn btn--small" name="to" value="team" type="submit">${icon('note')}จดไว้ให้ทีมเห็น</button><button class="btn btn--small" name="to" value="customer" type="submit">${icon('chat')}ส่งให้ลูกค้าเห็น</button></div>`)}
<ol class="trail">${events.map((e) => html`<li class="${e.team ? 'is-team' : ''}"><p><b>${e.title}</b>${e.team ? html` <span class="muted">เห็นเฉพาะทีม</span>` : ''}</p>${e.note ? html`<p>${e.note}</p>` : ''}<p class="muted">${datetime(e.at)}${e.who ? ` โดย ${e.who}` : ''}</p></li>`)}</ol></section></div>
<div class="stack"><section class="card"><h2>ลูกค้า</h2><p class="who">${c.can('customers') ? html`<a class="strong" href="/admin/customers/view?email=${encodeURIComponent(o.email)}">${o.name}</a>` : html`<b>${o.name}</b>`}<span class="muted">${before ? `สั่งเป็นครั้งที่ ${num(before + 1)}` : 'สั่งครั้งแรก'}</span></p><p>${o.phone}<br>${mail(o.email)}</p></section>
<section class="card"><h2>ส่งไปที่</h2><address>${o.name}<br>${o.line}<br>${o.district} ${o.province} ${o.postcode}</address><p class="muted">${SHIP[o.ship_method]}</p>${editable ? html`<details class="more" ${bad ? 'open' : ''}><summary>แก้ที่อยู่</summary>${form('/address', html`${f('name', 'ชื่อผู้รับ')}${f('phone', 'เบอร์โทร', { attrs: 'inputmode="tel"' })}${f('line', 'บ้านเลขที่ ถนน แขวงหรือตำบล')}<div class="pair">${f('district', 'เขตหรืออำเภอ')}${f('province', 'จังหวัด')}</div>${f('postcode', 'รหัสไปรษณีย์', { attrs: 'inputmode="numeric" maxlength="5"' })}<button class="btn btn--primary" type="submit">บันทึกที่อยู่</button>`)}</details>` : ''}</section>
<section class="card"><h2>การชำระเงิน</h2><p>${METHODS[o.method]}${o.card_last4 ? ` ลงท้าย ${o.card_last4}` : ''}</p><p class="tags">${payBadge(o.payment)}${o.refunded ? html`<span>คืนไปแล้ว ${baht(o.refunded)}</span>` : ''}</p>${slip && o.status !== 'review' ? html`<p><a href="${url(o, '/slip')}" target="_blank" rel="noopener">ดูสลิป</a></p>` : ''}</section>
<section class="card"><h2>ป้าย</h2>${tags.length ? form('/tags', html`<div class="tags">${tags.map((t) => html`<button class="chip" name="remove" value="${t.tag}" type="submit" aria-label="เอาป้าย ${t.tag} ออก">${t.tag}${icon('close')}</button>`)}</div>`) : ''}${form('/tags', html`<div class="inline"><label class="visually-hidden" for="add">เพิ่มป้าย</label><input id="add" name="add" list="known" maxlength="30" required placeholder="เช่น ห่อของขวัญ" autocomplete="off"><button class="btn btn--small" type="submit">เพิ่ม</button></div><datalist id="known">${known.map((t) => html`<option value="${t.tag}">`)}</datalist>`)}</section>
${money && canMove(o.status, 'cancelled') ? html`<section class="card card--quiet"><details class="more"><summary>${o.status === 'shipped' ? 'พัสดุตีกลับ ยกเลิกออเดอร์' : 'ยกเลิกออเดอร์'}</summary>${form('/status', html`<p>ของทุกชิ้นกลับเข้าสต็อก${o.payment === 'paid' ? ' และบันทึกว่าคืนเงินเต็มจำนวน' : ''} ย้อนกลับไม่ได้</p>${field('note', 'เหตุผลที่ลูกค้าจะเห็น', { required: false, id: 'f-cnote', attrs: 'maxlength="200"' })}<button class="btn btn--danger" name="to" value="cancelled" type="submit">ยืนยันยกเลิก</button>`)}</details></section>` : ''}</div></div>`, status);
  };
  get('orders', '/admin/orders/:number', (c) => page(c));

  post('orders', '/admin/orders/:number/status', (c) => {
    const o = load(c), to = c.f('to', 12), was = o.status, byHand = to === 'processing' && was === 'pending';
    // ลูกค้าเป็นคนยืนยันรับของเอง ยกเว้นออเดอร์ที่ไม่มีอีเมล ซึ่งลูกค้าเปิดหน้าออเดอร์ไม่ได้
    if (to === 'delivered' && !noMail(o)) throw new ShopError('รอลูกค้ากดยืนยันรับสินค้าเอง ร้านกดแทนไม่ได้');
    // คนแพ็กแจ้งส่งได้ เรื่องเงินต้องเป็นผู้จัดการขึ้นไป
    if (!['shipped', 'delivered'].includes(to) && !c.can('money')) throw new HttpError(403, 'การยืนยันเงินและยกเลิกออเดอร์ ให้ผู้จัดการเป็นคนทำ');
    if (byHand && c.f('paid') !== '1') throw new ShopError('ออเดอร์นี้ยังรอลูกค้าชำระเงิน');
    const note = { processing: byHand ? 'ร้านได้รับเงินแล้ว' : 'ร้านตรวจสลิปแล้ว', pending: 'สลิปไม่ถูกต้อง กรุณาส่งใหม่', cancelled: c.f('note', 200) || (was === 'shipped' ? 'พัสดุตีกลับ' : 'ร้านยกเลิก') }[to] || '';
    const carrier = c.f('carrier', 40);
    moveOrder(db, o.id, to, { note: to === 'delivered' ? 'ลูกค้าแจ้งร้านว่าได้รับแล้ว' : note, userId: c.user.id, ...(to === 'shipped' ? { tracking: c.f('tracking', 40).toUpperCase(), carrier: c.cfg.carrierList.includes(carrier) ? carrier : '' } : {}) });
    c.log({ processing: byHand ? 'บันทึกว่าได้รับเงิน' : 'ยืนยันสลิป', pending: 'ตีกลับสลิป', shipped: 'แจ้งจัดส่ง', delivered: 'บันทึกว่าลูกค้าได้รับแล้ว', cancelled: 'ยกเลิกออเดอร์' }[to], o.number, url(o));
    if (was === 'review' && to !== 'cancelled') {
      const next = db.get("SELECT number FROM orders o WHERE status = 'review' ORDER BY created_at, id LIMIT 1");
      c.flash(`${to === 'processing' ? 'ยืนยันสลิป' : 'ให้ลูกค้าส่งสลิปใหม่'} ${o.number} แล้ว${next ? '' : ' ตรวจครบทุกใบแล้ว'}`);
      return c.redirect(next ? `/admin/orders/${next.number}` : '/admin/orders?stage=processing');
    }
    c.flash({ processing: 'บันทึกว่าได้รับเงินแล้ว', shipped: 'แจ้งจัดส่งแล้ว ลูกค้าเห็นเลขพัสดุได้เลย', delivered: 'บันทึกว่าลูกค้าได้รับแล้ว', cancelled: 'ยกเลิกออเดอร์แล้ว' }[to] || 'บันทึกแล้ว'); c.redirect(url(o));
  });
  post('orders', '/admin/orders/:number/print', (c) => { const o = load(c), type = c.f('type') === 'slip' ? 'slip' : 'label'; if (o.status !== 'processing') throw new ShopError('พิมพ์ได้เฉพาะออเดอร์ที่กำลังเตรียมของ');
    const col = type === 'label' ? 'printed_at' : 'slip_at', now = bookParcel(db, o, c.cfg.carrierList, { carrier: c.f('carrier', 40), tracking: c.f('tracking', 40) });
    if (now[col]) throw new ShopError(`พิมพ์${type === 'label' ? 'ใบปะหน้า' : 'ใบแพ็กสินค้า'}เรียบร้อยแล้ว แก้ที่อยู่หรือเปลี่ยนขนส่งก่อนจึงพิมพ์ใหม่ได้`);
    db.run(`UPDATE orders SET ${col} = ? WHERE id = ?`, Date.now(), o.id); c.redirect(`/admin/orders/print?type=${type}&n=${o.number}`);
  });
  post('orders', '/admin/orders/:number/address', (c) => {
    const o = load(c), v = Object.fromEntries(['name', 'phone', 'line', 'district', 'province', 'postcode'].map((k) => [k, c.f(k, k === 'line' ? 300 : 120)])), errors = validateAddress(v);
    if (Object.keys(errors).length) return page(c, { v, errors }, 422);
    setAddress(db, o.id, v, c.user.id); c.log('แก้ที่อยู่จัดส่ง', o.number, url(o)); c.flash(o.printed_at || o.slip_at ? 'แก้ที่อยู่แล้ว พิมพ์ใบแพ็กสินค้าและใบปะหน้าใหม่ด้วย' : 'แก้ที่อยู่แล้ว'); c.redirect(url(o));
  });
  post('orders', '/admin/orders/:number/note', (c) => {
    const o = load(c), body = c.f('body', 1000); if (!body) throw new ShopError('พิมพ์ข้อความก่อน');
    if (c.f('to') === 'customer') { event(db, o.id, 'note', body, c.user.id); c.log('ส่งข้อความถึงลูกค้า', o.number, url(o)); c.flash('ลูกค้าเห็นข้อความนี้ในหน้าออเดอร์แล้ว'); }
    else { db.run('INSERT INTO order_notes (order_id,user_id,body,at) VALUES (?,?,?,?)', o.id, c.user.id, body, Date.now()); c.flash('จดไว้แล้ว ลูกค้าไม่เห็นข้อความนี้'); }
    c.redirect(url(o, '#log'));
  });
  post('orders', '/admin/orders/:number/tags', (c) => {
    const o = load(c), add = c.f('add', 30).replace(/\s+/g, ' '), remove = c.f('remove', 30);
    if (remove) db.run('DELETE FROM order_tags WHERE order_id = ? AND tag = ?', o.id, remove);
    else if (!add) throw new ShopError('พิมพ์ชื่อป้ายก่อน');
    else { if (db.get('SELECT COUNT(*) n FROM order_tags WHERE order_id = ?', o.id).n >= 8) throw new ShopError('ติดได้ไม่เกิน 8 ป้ายต่อออเดอร์'); db.run('INSERT OR IGNORE INTO order_tags VALUES (?,?)', o.id, add); }
    c.redirect(url(o));
  });
  post('money', '/admin/orders/:number/refund', (c) => {
    const o = load(c), items = returnable(db, o.id).map((i) => ({ id: i.id, qty: int(c.f(`b${i.id}`), 'จำนวนที่รับคืน', { empty: 0, max: 999 }) }));
    const amount = int(c.f('amount'), 'ยอดที่คืน');
    refundOrder(db, o.id, { items, reason: c.f('reason', 20), note: c.f('note', 300), amount, restock: items.filter((i) => c.f(`s${i.id}`)).map((i) => i.id), userId: c.user.id });
    c.log(amount ? `คืนเงิน ${baht(amount)}` : 'รับของคืน', o.number, url(o)); c.flash(amount ? `บันทึกการคืนเงิน ${baht(amount)} แล้ว` : 'รับของคืนแล้ว'); c.redirect(url(o));
  });
  get('orders', '/admin/orders/:number/slip', (c) => { const s = db.get('SELECT mime, data FROM slips WHERE order_id = ?', load(c).id); if (!s) throw new HttpError(404, 'ออเดอร์นี้ไม่มีสลิป'); c.send(200, Buffer.from(s.data), s.mime, { 'cache-control': 'private, no-store' }); });
}
