// ช่วยเหลือ: การส่ง การจ่าย และการคืน ตัวเลขทุกตัวมาจากตั้งค่าร้าน
import { html, baht, num } from '../../lib/html.js';
import { districtsOf } from '../../lib/places.js';
import { CLOSE_DAYS, shipping, openMethods } from '../../lib/store.js';
import { from } from '../../views/layout.js';

export default function (r, db) {
  // อำเภอ ตำบล และรหัสไปรษณีย์ของจังหวัดที่เลือก ใช้กับช่องที่อยู่
  r.get('/places', (c) => { const ds = districtsOf(c.query.get('p') || ''); c.res.setHeader('cache-control', 'public, max-age=86400'); c.send(ds.length ? 200 : 404, JSON.stringify(ds), 'application/json; charset=utf-8'); });
  r.get('/help', (c) => {
    const s = c.cfg;
    c.render({ title: 'ช่วยเหลือ' }, html`<div class="container page help">${from(c, '/')}<h1 class="page-head">ช่วยเหลือ</h1>
<section id="shipping"><h2 class="sub-head">การจัดส่ง</h2><div><table class="facts"><tbody>${Object.values(shipping(db)).map((x) => html`<tr><th scope="row">${x.name}</th><td>${x.eta}</td><td class="num">${baht(x.price)}</td></tr>`)}</tbody></table>${s.free_from ? html`<p>ส่งธรรมดาฟรีเมื่อยอดหลังหักส่วนลดครบ ${baht(s.free_from)}</p>` : ''}</div></section>
<section id="payment"><h2 class="sub-head">การชำระเงิน</h2><div class="prose"><p>${Object.values(openMethods(db)).join(', ')}</p><p>ร้านนี้เป็นเดโม ทุกวิธีชำระเป็นการจำลอง ไม่มีเงินจริงเคลื่อนไหว อย่ากรอกเลขบัตรจริง</p><p>ออเดอร์ที่ยังไม่ชำระภายใน ${num(s.pay_hours)} ชั่วโมงจะถูกยกเลิก และสินค้ากลับเข้าสต็อก</p></div></section>
<section id="returns"><h2 class="sub-head">การคืนสินค้า</h2><div class="prose">${s.return_days ? html`<p>ขอคืนได้ภายใน ${num(s.return_days)} วันหลังกดยืนยันรับสินค้า เปิดหน้าออเดอร์ของคุณ กด “ได้รับสินค้าแล้ว” แล้วกด “ขอคืนสินค้า” เลือกชิ้นที่จะคืนและบอกเหตุผล</p><p>ถ้าไม่ได้กด ระบบจะยืนยันรับสินค้าให้เองเมื่อครบ ${num(CLOSE_DAYS)} วันหลังจัดส่ง ถ้ายังไม่ได้ของ โทรหาร้านก่อนวันนั้นที่ ${s.phone}</p><p>ร้านจะตอบกลับในหน้าเดียวกัน เมื่อของกลับถึงร้านและตรวจแล้ว จะคืนเงินให้ตามยอดที่จ่ายจริง</p>` : html`<p>ร้านไม่รับคืนสินค้า ถ้าได้ของชำรุดหรือไม่ตรงที่สั่ง ติดต่อร้านได้ที่ ${s.phone}</p>`}</div></section></div>`);
  });
}
