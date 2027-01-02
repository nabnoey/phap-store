// ใบปะหน้าและใบแพ็กสินค้า พิมพ์ทีเดียวหลายออเดอร์
import { html, raw, num, baht, date, datetime } from '../../lib/html.js';
import { oneOf, DAY } from '../../lib/input.js';
import { barcodeSvg } from '../../lib/barcode.js';
import { isMock, mockTracking } from '../../lib/parcel.js';
import { qrSvg } from '../../lib/qr.js';
import { ShopError, SHIP, METHODS, PAYMENT } from '../../lib/store.js';
import { READY, shipBy } from '../../lib/work.js';
import { sizeName, img } from '../../views/layout.js';
import { icon } from '../../views/icons.js';
import { COD_DUE } from './orders.js';

const KIND = { label: ['ใบปะหน้า', 'สติกเกอร์ 100 x 150 มม. พิมพ์แนวนอน หนึ่งใบต่อออเดอร์ เลขพัสดุเป็นตัวอย่าง ส่งจริงต้องใช้ใบของบริษัทขนส่ง'], slip: ['ใบแพ็กสินค้า', 'กระดาษ A4 ใส่ไว้ในกล่องให้ลูกค้าตรวจของ ไม่มีราคาถ้าเป็นของขวัญ'] };
const SHOWN = 4; // รายการบนใบปะหน้า ที่เหลือบอกเป็นจำนวน
// โลโก้บนใบปะหน้าเป็นจุดเดียวที่มีสี ชื่อร้านอื่นใช้ชื่อที่ตั้งไว้ตรงๆ
const BAG = raw('<svg viewBox="0 0 24 26" aria-hidden="true"><path d="M8 10V6.5a4 4 0 0 1 8 0V10" fill="none" stroke="currentColor" stroke-width="2"/><path fill="currentColor" fill-rule="evenodd" d="M3.2 8h17.6L22.400 25H1.600zM12 20.600s-4.700-2.800-4.700-6a2.550 2.550 0 0 1 4.700-1.400 2.550 2.550 0 0 1 4.700 1.400c0 3.200-4.700 6-4.700 6z"/></svg>'), mark = (name) => (name === 'พับ' ? html`Phap<i>Store</i>` : name);
const tel = (s) => (/^0\d{9}$/.test(s) ? `${s.slice(0, 3)} ${s.slice(3, 6)} ${s.slice(6)}` : s);

export default function ({ get }, db) {
  get('orders', '/admin/orders/print', (c) => {
    const type = oneOf(c.query.get('type'), KIND, 'label'), ns = [...new Set(c.query.getAll('n'))].filter((x) => /^[A-Z0-9]{4,24}$/.test(x)).slice(0, 200), s = c.cfg;
    const os = ns.length ? db.all(`SELECT o.*, ${READY} ready FROM orders o WHERE number IN (${ns.map(() => '?').join(',')}) ORDER BY created_at`, ...ns) : []; if (!os.length) throw new ShopError('เลือกออเดอร์ที่จะพิมพ์ก่อน');
    const items = Map.groupBy(db.all(`SELECT i.*, v.sku, EXISTS (SELECT 1 FROM order_tags t WHERE t.order_id = i.order_id AND t.tag LIKE '%ของขวัญ%') gift FROM order_items i LEFT JOIN variants v ON v.id = i.variant_id WHERE i.order_id IN (${os.map((o) => o.id).join(',')}) ORDER BY i.id`), (i) => i.order_id);
    const count = (o) => items.get(o.id).reduce((a, i) => a + i.qty, 0), what = (i) => `${i.color}, ${sizeName(i.size)}`;

    // คิวแพ็ก: ลำดับของออเดอร์ในวันนั้น A ส่งธรรมดา E ส่งด่วน ใช้จับคู่กล่องกับใบ
    const day = (t) => Math.floor((t + 252e5) / DAY) * DAY - 252e5, queue = (o) => `${o.ship_method === 'express' ? 'E' : 'A'}${String(db.get('SELECT COUNT(*) n FROM orders WHERE created_at >= ? AND id <= ? AND created_at < ?', day(o.created_at), o.id, day(o.created_at) + DAY).n).padStart(2, '0')}`;
    // รหัสเส้นทางจำลองจากรหัสไปรษณีย์ บริษัทขนส่งจริงกำหนดเอง
    const route = (o) => { const sum = [...o.district].reduce((a, x) => a + x.charCodeAt(0), 0); return [`${o.postcode.slice(0, 2)}${'ABCDEF'[sum % 6]}`, o.postcode, String(1 + (sum % 24)).padStart(2, '0')]; };
    // ชื่อหรือที่อยู่ยาวย่อตัวอักษรลง ที่อยู่บนกล่องต้องอ่านได้ครบเสมอ
    const label = (at) => { const carrier = at.carrier || s.carrierList[0], o = { ...at, carrier, tracking: at.tracking || mockTracking(carrier, at.id) }, its = items.get(o.id), due = COD_DUE(o), size = o.line.length + o.district.length, long = size > 70 || o.name.length > 34, max = size > 150, [hub, zone, run] = route(o), shown = its.length > SHOWN ? its.slice(0, SHOWN - 1) : its; return html`<article class="label">
<header class="label__top"><p class="label__logo">${BAG}<b>${mark(s.name)}</b></p><div>${raw(barcodeSvg(o.tracking, `บาร์โค้ดเลขพัสดุ ${o.tracking}`))}<p class="label__track">${o.tracking}</p></div></header>
<section class="label__from"><h2>ผู้ส่ง (FROM)</h2><div><p><b>${s.name}</b> ${tel(s.phone)}</p><p>${s.address}</p></div></section>
<section class="label__to ${long ? 'label__to--long' : ''} ${max ? 'label__to--max' : ''}"><h2>ผู้รับ (TO)</h2><div><p class="label__name">${o.name}</p><p class="label__tel">${tel(o.phone)}</p><p class="label__addr">${o.line} ${o.district}</p><div class="label__zone"><b>${o.province}</b><p class="label__zip" role="img" aria-label="รหัสไปรษณีย์ ${o.postcode}">${[...o.postcode].map((d) => html`<span>${d}</span>`)}</p></div></div></section>
<div class="label__side"><p class="label__by"><b>${o.carrier}</b><span>${SHIP[o.ship_method]}</span></p><p class="label__sort">${hub}-<b>${zone}</b>-${run}</p>${due ? html`<p class="label__cod"><span>เก็บเงินปลายทาง</span><b>${baht(due)}</b></p>` : html`<p class="label__cod label__cod--no"><span>ชำระแล้ว</span><b>ไม่ต้องเก็บเงิน</b></p>`}<p class="label__queue"><b>${queue(o)}</b><span>1/1</span></p></div>
<section class="label__order"><div>${raw(barcodeSvg(o.number, `บาร์โค้ดเลขออเดอร์ ${o.number}`))}<p>เลขออเดอร์ <b class="label__no">${o.number}</b></p></div><dl><div><dt>วันที่สั่งซื้อ</dt><dd>${date(o.created_at)}</dd></div><div><dt>ส่งภายใน</dt><dd>${o.ready ? date(shipBy(db, o.ready)) : '-'}</dd></div><div><dt>หมายเหตุ</dt><dd>${o.note || '-'}</dd></div></dl></section>
<footer class="label__foot"><div><h2>สินค้าในคำสั่งซื้อ <span>รวม ${num(count(o))} ชิ้น</span></h2><ul>${shown.map((i) => html`<li><span>${i.name} ${what(i)}</span><b>x${num(i.qty)}</b></li>`)}${its.length > SHOWN ? html`<li><span>และอีก ${num(its.length - shown.length)} รายการ</span></li>` : ''}</ul></div>${raw(qrSvg(o.number, `QR เลขออเดอร์ ${o.number}`))}<p class="label__pick"><b>PICK UP</b><span>ขนส่งเข้ารับที่ร้าน</span></p></footer>
<p class="label__meta"><span>พิมพ์ ${datetime(Date.now())}</span>${isMock(o) ? html`<span>เลขพัสดุตัวอย่าง ใช้ส่งจริงไม่ได้</span>` : ''}</p></article>`; };

    const slip = (o) => { const its = items.get(o.id), gift = its.some((i) => i.gift); return html`<article class="slip"><header class="slip__head"><div><b class="slip__brand">${s.name}</b><p>${s.address}<br>${tel(s.phone)} ${s.email}</p></div><div class="slip__doc"><h2>ใบแพ็กสินค้า</h2><p class="slip__no">${o.number}</p><p>สั่งเมื่อ ${datetime(o.created_at)}</p></div></header>
<div class="slip__info"><section><h3>ส่งถึง</h3><p><b>${o.name}</b><br>${tel(o.phone)}<br>${o.line}<br>${o.district} ${o.province} ${o.postcode}</p></section><section><h3>การจัดส่ง</h3><p><b>${SHIP[o.ship_method]}</b>${o.tracking ? html`<br>${o.carrier || 'ขนส่ง'}<br>${o.tracking}` : ''}</p></section>${gift ? '' : html`<section><h3>การชำระเงิน</h3><p><b>${METHODS[o.method]}</b><br>${PAYMENT[o.payment]}</p></section>`}</div>
<table><thead><tr><th>สินค้า</th><th>SKU</th><th class="num">จำนวน</th>${gift ? '' : html`<th class="num">ราคา</th><th class="num">รวม</th>`}</tr></thead><tbody>${its.map((i) => html`<tr><td><div class="slip__item">${i.image ? html`<img src="${img(i.image, 330)}" alt="" width="48" height="60">` : ''}<p><b>${i.name}</b><br>${what(i)}</p></div></td><td>${i.sku || ''}</td><td class="num"><b>${num(i.qty)}</b></td>${gift ? '' : html`<td class="num">${baht(i.price)}</td><td class="num">${baht(i.price * i.qty)}</td>`}</tr>`)}</tbody></table>
<div class="slip__end"><div>${o.note ? html`<p class="slip__note"><b>ลูกค้าฝากไว้</b><br>${o.note}</p>` : ''}<p><b>ขอบคุณที่อุดหนุน${s.name}</b>${s.return_days ? html`<br>ใส่ไม่ได้หรือของไม่ตรง ขอคืนได้ใน ${num(s.return_days)} วันหลังกดยืนยันรับสินค้า ที่หน้าออเดอร์ของคุณ` : ''}</p></div>${gift ? html`<p class="slip__count">รวม <b>${num(count(o))} ชิ้น</b></p>` : html`<dl class="slip__sum"><div><dt>สินค้า ${num(count(o))} ชิ้น</dt><dd>${baht(o.subtotal)}</dd></div>${o.discount ? html`<div><dt>ส่วนลด</dt><dd>-${baht(o.discount)}</dd></div>` : ''}<div><dt>ค่าส่ง</dt><dd>${o.shipping ? baht(o.shipping) : 'ฟรี'}</dd></div><div><dt>รวมทั้งหมด</dt><dd>${baht(o.total)}</dd></div></dl>`}</div></article>`; };

    const [name, about] = KIND[type];
    c.render({ title: `${name} ${num(os.length)} ออเดอร์`, bodyClass: `sheet sheet--${type}`, sheet: 'print', script: 'print', shell: (_, __, body) => body }, html`<header class="bar"><div><h1>${name} ${num(os.length)} ออเดอร์</h1><p>${about}</p></div><button class="btn btn--primary with-js" type="button" data-print>${icon('print')}พิมพ์</button><p class="no-js">กด Ctrl และ P เพื่อพิมพ์</p></header><main id="main" class="pages">${os.map(type === 'label' ? label : slip)}</main>`);
  });
}
