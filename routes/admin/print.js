// ใบปะหน้าและใบแพ็กสินค้า พิมพ์ทีเดียวหลายออเดอร์
import { html, raw, num, baht, datetime } from '../../lib/html.js';
import { oneOf } from '../../lib/input.js';
import { qrSvg } from '../../lib/qr.js';
import { ShopError, SHIP, METHODS, PAYMENT } from '../../lib/store.js';
import { sizeName, img } from '../../views/layout.js';
import { icon } from '../../views/icons.js';
import { COD_DUE } from './orders.js';

const KIND = { label: ['ใบปะหน้า', 'กระดาษ 100 x 150 มม. หนึ่งใบต่อออเดอร์ เป็นใบของร้าน ใช้แทนใบของบริษัทขนส่งไม่ได้'], slip: ['ใบแพ็กสินค้า', 'กระดาษ A4 ใส่ไว้ในกล่องให้ลูกค้าตรวจของ ไม่มีราคาถ้าเป็นของขวัญ'] };
const SHOWN = 4; // รายการบนใบปะหน้า ที่เหลือบอกเป็นจำนวน
const tel = (s) => (/^0\d{9}$/.test(s) ? `${s.slice(0, 3)} ${s.slice(3, 6)} ${s.slice(6)}` : s);

export default function ({ get }, db) {
  get('orders', '/admin/orders/print', (c) => {
    const type = oneOf(c.query.get('type'), KIND, 'label'), ns = [...new Set(c.query.getAll('n'))].filter((x) => /^[A-Z0-9]{4,24}$/.test(x)).slice(0, 200), s = c.cfg;
    const os = ns.length ? db.all(`SELECT * FROM orders WHERE number IN (${ns.map(() => '?').join(',')}) ORDER BY created_at`, ...ns) : []; if (!os.length) throw new ShopError('เลือกออเดอร์ที่จะพิมพ์ก่อน');
    const items = Map.groupBy(db.all(`SELECT i.*, v.sku, EXISTS (SELECT 1 FROM order_tags t WHERE t.order_id = i.order_id AND t.tag LIKE '%ของขวัญ%') gift FROM order_items i LEFT JOIN variants v ON v.id = i.variant_id WHERE i.order_id IN (${os.map((o) => o.id).join(',')}) ORDER BY i.id`), (i) => i.order_id);
    const count = (o) => items.get(o.id).reduce((a, i) => a + i.qty, 0), what = (i) => `${i.color}, ${sizeName(i.size)}`;

    // ชื่อหรือที่อยู่ยาวย่อตัวอักษรลง ที่อยู่บนกล่องต้องอ่านได้ครบเสมอ
    const label = (o) => { const its = items.get(o.id), due = COD_DUE(o), long = o.line.length + o.district.length > 110 || o.name.length > 40; return html`<article class="label"><header class="label__top"><b>${s.name}</b><span>${SHIP[o.ship_method]}</span></header>
<section class="label__from"><h2>ผู้ส่ง</h2><p><b>${s.name}</b> ${tel(s.phone)}</p><p>${s.address}</p></section>
<section class="label__to ${long ? 'label__to--long' : ''}"><h2>ผู้รับ</h2><p class="label__name">${o.name}</p><p class="label__tel">${tel(o.phone)}</p><p class="label__addr">${o.line}<br>${o.district}</p><div class="label__zone"><b>${o.province}</b><p class="label__zip" role="img" aria-label="รหัสไปรษณีย์ ${o.postcode}">${[...o.postcode].map((d) => html`<span>${d}</span>`)}</p></div></section>
${due ? html`<p class="label__cod"><span>เก็บเงินปลายทาง</span><b>${baht(due)}</b></p>` : html`<p class="label__cod label__cod--no">ชำระแล้ว ไม่ต้องเก็บเงิน</p>`}
<footer class="label__foot"><div><p class="label__no">${o.number}</p>${o.tracking ? html`<p>พัสดุ <b>${o.tracking}</b></p>` : ''}<p>รวม ${num(count(o))} ชิ้น</p><ul>${its.slice(0, SHOWN).map((i) => html`<li><span>${i.name} ${what(i)}</span><b>x${num(i.qty)}</b></li>`)}${its.length > SHOWN ? html`<li>และอีก ${num(its.length - SHOWN)} รายการ</li>` : ''}</ul></div>${raw(qrSvg(o.number, `QR เลขออเดอร์ ${o.number}`))}</footer></article>`; };

    const slip = (o) => { const its = items.get(o.id), gift = its.some((i) => i.gift); return html`<article class="slip"><header class="slip__head"><div><b class="slip__brand">${s.name}</b><p>${s.address}<br>${tel(s.phone)} ${s.email}</p></div><div class="slip__doc"><h2>ใบแพ็กสินค้า</h2><p class="slip__no">${o.number}</p><p>สั่งเมื่อ ${datetime(o.created_at)}</p></div></header>
<div class="slip__info"><section><h3>ส่งถึง</h3><p><b>${o.name}</b><br>${tel(o.phone)}<br>${o.line}<br>${o.district} ${o.province} ${o.postcode}</p></section><section><h3>การจัดส่ง</h3><p><b>${SHIP[o.ship_method]}</b>${o.tracking ? html`<br>${o.carrier || 'ขนส่ง'}<br>${o.tracking}` : ''}</p></section>${gift ? '' : html`<section><h3>การชำระเงิน</h3><p><b>${METHODS[o.method]}</b><br>${PAYMENT[o.payment]}</p></section>`}</div>
<table><thead><tr><th>สินค้า</th><th>SKU</th><th class="num">จำนวน</th>${gift ? '' : html`<th class="num">ราคา</th><th class="num">รวม</th>`}</tr></thead><tbody>${its.map((i) => html`<tr><td><div class="slip__item">${i.image ? html`<img src="${img(i.image, 330)}" alt="" width="48" height="60">` : ''}<p><b>${i.name}</b><br>${what(i)}</p></div></td><td>${i.sku || ''}</td><td class="num"><b>${num(i.qty)}</b></td>${gift ? '' : html`<td class="num">${baht(i.price)}</td><td class="num">${baht(i.price * i.qty)}</td>`}</tr>`)}</tbody></table>
<div class="slip__end"><div>${o.note ? html`<p class="slip__note"><b>ลูกค้าฝากไว้</b><br>${o.note}</p>` : ''}<p><b>ขอบคุณที่อุดหนุน${s.name}</b>${s.return_days ? html`<br>ใส่ไม่ได้หรือของไม่ตรง ขอคืนได้ใน ${num(s.return_days)} วันหลังกดยืนยันรับสินค้า ที่หน้าออเดอร์ของคุณ` : ''}</p></div>${gift ? html`<p class="slip__count">รวม <b>${num(count(o))} ชิ้น</b></p>` : html`<dl class="slip__sum"><div><dt>สินค้า ${num(count(o))} ชิ้น</dt><dd>${baht(o.subtotal)}</dd></div>${o.discount ? html`<div><dt>ส่วนลด</dt><dd>-${baht(o.discount)}</dd></div>` : ''}<div><dt>ค่าส่ง</dt><dd>${o.shipping ? baht(o.shipping) : 'ฟรี'}</dd></div><div><dt>รวมทั้งหมด</dt><dd>${baht(o.total)}</dd></div></dl>`}</div></article>`; };

    const [name, about] = KIND[type];
    c.render({ title: `${name} ${num(os.length)} ออเดอร์`, bodyClass: `sheet sheet--${type}`, sheet: 'print', script: 'print', shell: (_, __, body) => body }, html`<header class="bar"><div><h1>${name} ${num(os.length)} ออเดอร์</h1><p>${about}</p></div><button class="btn btn--primary with-js" type="button" data-print>${icon('print')}พิมพ์</button><p class="no-js">กด Ctrl และ P เพื่อพิมพ์</p></header><main id="main" class="pages">${os.map(type === 'label' ? label : slip)}</main>`);
  });
}
