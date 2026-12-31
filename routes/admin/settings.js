// ตั้งค่าร้าน: แยกเป็นเรื่องๆ บันทึกทีละเรื่อง หน้าร้านเปลี่ยนทันที
import { html } from '../../lib/html.js';
import { ask, oneOf, int } from '../../lib/input.js';
import { uploads, keep, sweepMedia, okSrc } from '../../lib/media.js';
import { cfg, saveSettings } from '../../lib/settings.js';
import { ShopError, METHODS } from '../../lib/store.js';
import { csrf, field, photo } from '../../views/layout.js';
import { styles } from '../../lib/catalog.js';
import { sendBackup } from '../../lib/host.js';
import { show, head, tabs, select, area, toggle } from '../../views/admin.js';
import { icon } from '../../views/icons.js';

const TABS = { shop: 'ข้อมูลร้าน', home: 'หน้าแรก', shipping: 'จัดส่ง', payment: 'รับชำระเงิน', rules: 'กติกาและปิดร้าน', backup: 'สำรองข้อมูล' };
export default function ({ get, post }, db) {
  const page = (c, tab, error) => {
    // บันทึกไม่ผ่าน: แสดงค่าที่เพิ่งพิมพ์ ไม่ใช่ค่าเดิม
    const s = cfg(db), v = (k) => (error && c.form.has(k) ? c.f(k, 2000) : s[k]), on = (k) => (error ? Boolean(c.f(k)) : s[k]), f = (k, l, o = {}) => field(k, l, { value: v(k), ...o }), n = (k, l, o = {}) => f(k, l, { ...o, attrs: 'inputmode="numeric" maxlength="6"' });
    const many = (k) => String(error && tab === 'home' ? c.form.getAll(k).join(',') : s[k]).split(',').map((x) => x.trim()), banner = many('banner'), hot = many('trends'), ps = tab === 'home' ? db.all('SELECT slug, name FROM products WHERE active = 1 ORDER BY name') : [];
    const body = {
      shop: () => html`<section class="card"><h2>ข้อมูลร้าน</h2>${f('name', 'ชื่อร้าน', { attrs: 'maxlength="40"' })}<div class="pair">${f('phone', 'เบอร์โทร')}${f('email', 'อีเมล', { type: 'email' })}</div>${area('address', 'ที่อยู่ร้าน', { value: v('address'), rows: 2, max: 300, required: true, hint: 'ขึ้นท้ายหน้าร้าน บนใบปะหน้า และเป็นที่อยู่รับของคืน' })}</section>`,
      home: () => html`<section class="card"><h2>แบนเนอร์หน้าแรก</h2><p class="muted">นี่คือแผ่นแรก แผ่นถัดไปเลื่อนให้เองจากแฟลชเซล ชุดแมตช์ และคูปองที่เปิดอยู่</p>${area('hero_title', 'พาดหัว', { value: v('hero_title'), rows: 2, max: 60, required: true, hint: 'ขึ้นบรรทัดใหม่ได้ สั้นไว้อ่านง่ายกว่า' })}${f('hero_lead', 'ประโยคใต้พาดหัว', { attrs: 'maxlength="140"' })}${s.hero_image ? html`<div class="heroset">${photo({ image: s.hero_image, name: '' }, { sizes: '320px', alt: 'รูปหน้าแรกตอนนี้' })}<label class="check"><input type="checkbox" name="hero_reset" value="1"> กลับไปใช้รูปเดิมของร้าน</label></div>` : ''}<div class="field"><label for="hero">เปลี่ยนรูปหน้าแรก <span class="muted">(ไม่บังคับ)</span></label><input id="hero" name="hero" type="file" accept="image/jpeg,image/png,image/webp" data-shrink><p class="field__hint" data-shrink-note>รูปแนวนอนกว้างอย่างน้อย 1,600 พิกเซล</p><ul class="album album--new" data-preview></ul></div><div class="pair">${[0, 1, 2, 3].map((i) => select('banner', `สินค้าบนลายตาราง ${i + 1}`, [['', 'ให้ระบบเลือก'], ...ps.map((p) => [p.slug, p.name])], banner[i], { id: `banner${i}` }))}</div>${f('announce', 'ข้อความแถบบนสุด', { required: false, hint: 'เว้นว่าง = ไม่แสดงแถบ', attrs: 'maxlength="100"' })}</section>
<section class="card"><h2>เทรนด์และคำค้น</h2><fieldset class="seg"><legend>สไตล์ที่โชว์หน้าแรก (ไม่เกิน 4)</legend>${styles(db).map((t, i) => html`<input type="checkbox" name="trends" id="tr${i}" value="${t.tag}" ${hot.includes(t.tag) ? 'checked' : ''}><label for="tr${i}">#${t.tag} <span class="muted">${t.n}</span></label>`)}</fieldset><p class="field__hint">ไม่เลือกเลย = ใช้สไตล์ที่มีของมากที่สุด เพิ่มสไตล์ใหม่ได้ในหน้าสินค้า</p>${area('hot_words', 'คำค้นแนะนำ', { value: v('hot_words'), rows: 5, max: 300, hint: 'บรรทัดละคำ ขึ้นใต้ช่องค้นหาของลูกค้า ไม่เกิน 10 คำ' })}</section>
<section class="card card--quiet"><h2>ชุดแมตช์บนหน้าแรก</h2><p>จัดชุด เรียงลำดับ และซ่อนได้ที่ <a href="/admin/looks">แมตช์ชุด</a></p></section>`,
      shipping: () => html`<section class="card"><h2>ค่าส่งและเวลา</h2><div class="pair">${n('standard_price', 'ส่งธรรมดา (บาท)')}${f('standard_eta', 'ใช้เวลา', { attrs: 'maxlength="40"' })}</div><div class="pair">${n('express_price', 'ส่งด่วน (บาท)')}${f('express_eta', 'ใช้เวลา', { attrs: 'maxlength="40"', id: 'f-express_eta' })}</div>${n('free_from', 'ส่งธรรมดาฟรีเมื่อซื้อครบ (บาท)', { hint: 'ใส่ 0 ถ้าไม่มีส่งฟรี' })}</section><section class="card"><h2>บริษัทขนส่ง</h2>${area('carriers', 'รายชื่อ', { value: v('carriers'), rows: 5, max: 500, required: true, hint: 'บรรทัดละหนึ่งเจ้า เจ้าแรกถูกเลือกให้ก่อนเสมอ' })}</section>`,
      payment: () => html`<section class="card"><h2>วิธีที่ลูกค้าเลือกจ่ายได้</h2>${Object.entries(METHODS).map(([k, name]) => toggle(k, name, on(k)))}</section><section class="card"><h2>บัญชีรับโอน</h2><p>ร้านนี้เป็นเดโม ใส่บัญชีจำลองไว้ก่อน อย่าใส่เลขบัญชีจริงจนกว่าจะพร้อมขายจริง</p>${f('bank', 'ธนาคาร', { attrs: 'maxlength="60"' })}<div class="pair">${f('bank_no', 'เลขบัญชี', { attrs: 'maxlength="30"' })}${f('bank_name', 'ชื่อบัญชี', { attrs: 'maxlength="80"' })}</div></section>`,
      rules: () => html`<section class="card"><h2>รับออเดอร์</h2>${toggle('open', 'ร้านเปิดรับออเดอร์', on('open'), 'ปิดเมื่อหยุดยาวหรือไปต่างจังหวัด ลูกค้ายังดูสินค้าได้แต่สั่งไม่ได้')}${f('closed_note', 'ข้อความตอนปิดร้าน', { attrs: 'maxlength="120"' })}</section><section class="card"><h2>กติกาของร้าน</h2><div class="pair">${n('ship_days', 'ส่งของภายใน (วัน)', { hint: 'เลยกำหนดแล้วขึ้นเตือนในงานวันนี้' })}${n('pay_hours', 'ให้เวลาชำระ (ชั่วโมง)', { hint: 'ครบแล้วยกเลิกและคืนสต็อกให้เอง' })}</div><div class="pair">${n('return_days', 'รับคืนภายใน (วัน)', { hint: 'ใส่ 0 ถ้าไม่รับคืน' })}${n('low_stock', 'เตือนเมื่อเหลือไม่เกิน (ชิ้น)', { hint: 'ต่อหนึ่งสีหนึ่งไซซ์' })}</div></section>`,
      backup: () => html`<section class="card"><h2>ดาวน์โหลดข้อมูลทั้งร้าน</h2><p>ได้ไฟล์เดียวที่มีครบทั้งสินค้า ออเดอร์ ลูกค้า สต็อก และรูปที่อัปโหลด ร้านเปิดขายต่อได้ตามปกติ เปิดดูได้ด้วยโปรแกรม DB Browser for SQLite</p><p><b>ในไฟล์มีชื่อ เบอร์ และที่อยู่ลูกค้า</b> เก็บไว้ในที่ที่คนอื่นเปิดไม่ได้</p><form method="post" action="/admin/settings/backup">${csrf(c)}<button class="btn btn--primary" type="submit">${icon('download')}ดาวน์โหลดสำเนา</button></form></section>`,
    }[tab]();
    show(c, 'ตั้งค่าร้าน', html`${head('ตั้งค่าร้าน')}${tabs('เรื่องที่ตั้งค่า', Object.entries(TABS).map(([k, name]) => [`/admin/settings?tab=${k}`, name, null, k === tab]))}${error ? html`<p class="alert" role="alert">${error}</p>` : ''}${tab === 'backup' ? body : html`<form class="stack stack--form" method="post" action="/admin/settings?tab=${tab}" enctype="multipart/form-data">${csrf(c)}${body}<div class="savebar"><p>หน้าร้านเปลี่ยนตามทันทีที่บันทึก</p><button class="btn btn--primary" type="submit">${icon('check')}บันทึกการตั้งค่า</button></div></form>`}`, error ? 422 : 200);
  };
  const tabOf = (c) => oneOf(ask(c, 'tab'), TABS, 'shop');
  get('settings', '/admin/settings', (c) => page(c, tabOf(c)));
  post('settings', '/admin/settings/backup', (c) => { c.log('ดาวน์โหลดสำเนาข้อมูล', 'ทั้งร้าน', '/admin/settings?tab=backup'); sendBackup(c, db); });
  post('settings', '/admin/settings', async (c) => { const tab = tabOf(c); if (tab === 'backup') return c.redirect('/admin/settings?tab=backup'); try { await save(c, tab); } catch (e) { if (!(e instanceof ShopError)) throw e; page(c, tab, e.message); } });

  async function save(c, tab) {
    const text = (k, name, max, min = 1) => { const v = c.f(k, max); if (v.length < min) throw new ShopError(`กรอก${name}`); return v; }, n = (k, name, max, min = 0) => int(c.f(k), name, { min, max });
    const patch = {
      shop: () => { const email = text('email', 'อีเมล', 120); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ShopError('อีเมลไม่ถูกต้อง'); return { name: text('name', 'ชื่อร้าน', 40), phone: text('phone', 'เบอร์โทร', 20, 9), email, address: text('address', 'ที่อยู่ร้าน', 300, 10) }; },
      home: () => {
        const list = (k, max) => [...new Set(c.form.getAll(k).map((x) => String(x).trim()).filter(Boolean))].slice(0, max), banner = list('banner', 4), trends = list('trends', 9), have = new Set(styles(db).map((t) => t.tag));
        for (const slug of banner) if (!db.get('SELECT 1 x FROM products WHERE slug = ?', slug)) throw new ShopError('ไม่พบสินค้าที่เลือกไว้');
        if (trends.length > 4) throw new ShopError('เลือกสไตล์โชว์หน้าแรกได้ไม่เกิน 4 แบบ'); if (trends.some((t) => !have.has(t))) throw new ShopError('ไม่พบสไตล์ที่เลือก');
        const words = [...new Set(c.f('hot_words', 300).split(/\r?\n/).map((x) => x.trim().slice(0, 30)).filter(Boolean))].slice(0, 10);
        return { hero_title: text('hero_title', 'พาดหัว', 60).replace(/\r\n?/g, '\n'), hero_lead: text('hero_lead', 'ประโยคใต้พาดหัว', 140), announce: c.f('announce', 100), banner: banner.join(','), trends: trends.join(','), hot_words: words.join('\n') };
      },
      shipping: () => { const carriers = c.f('carriers', 500).split(/\r?\n/).map((x) => x.trim().slice(0, 40)).filter(Boolean); if (!carriers.length) throw new ShopError('ใส่บริษัทขนส่งอย่างน้อยหนึ่งเจ้า'); return { standard_price: n('standard_price', 'ค่าส่งธรรมดา', 9999), standard_eta: text('standard_eta', 'เวลาส่งธรรมดา', 40), express_price: n('express_price', 'ค่าส่งด่วน', 9999), express_eta: text('express_eta', 'เวลาส่งด่วน', 40), free_from: n('free_from', 'ยอดส่งฟรี', 999999), carriers: [...new Set(carriers)].join('\n') }; },
      payment: () => { const m = Object.fromEntries(Object.keys(METHODS).map((k) => [k, Boolean(c.f(k))])); if (!Object.values(m).some(Boolean)) throw new ShopError('เปิดวิธีชำระเงินไว้อย่างน้อยหนึ่งวิธี'); return { ...m, bank: text('bank', 'ชื่อธนาคาร', 60), bank_no: text('bank_no', 'เลขบัญชี', 30), bank_name: text('bank_name', 'ชื่อบัญชี', 80) }; },
      rules: () => ({ open: Boolean(c.f('open')), closed_note: text('closed_note', 'ข้อความตอนปิดร้าน', 120), ship_days: n('ship_days', 'จำนวนวันส่งของ', 60, 1), pay_hours: n('pay_hours', 'เวลาชำระ', 720, 1), return_days: n('return_days', 'จำนวนวันรับคืน', 365), low_stock: n('low_stock', 'จำนวนที่เตือน', 9999) }),
    }[tab]();
    if (tab === 'home') {
      const [file] = await uploads(c.form, 'hero', 1);
      if (file) patch.hero_image = keep(db, file); else if (c.f('hero_reset')) patch.hero_image = '';
      if (patch.hero_image && !okSrc(patch.hero_image)) throw new ShopError('ใช้รูปนี้ไม่ได้');
    }
    const was = cfg(db).open; saveSettings(db, patch); if (tab === 'home') sweepMedia(db);
    c.cfg = cfg(db); c.log(tab === 'rules' && was !== patch.open ? (patch.open ? 'เปิดรับออเดอร์' : 'ปิดรับออเดอร์ชั่วคราว') : 'ตั้งค่าร้าน', TABS[tab], `/admin/settings?tab=${tab}`); c.flash(`บันทึก “${TABS[tab]}” แล้ว`); c.redirect(`/admin/settings?tab=${tab}`);
  }
}
