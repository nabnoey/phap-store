// โครงหลังร้าน: เมนู ช่องค้นหา และชิ้นส่วนที่ทุกหน้าใช้ร่วมกัน
import { html, raw, num, baht } from '../lib/html.js';
import { ROLES } from '../lib/staff.js';
import { STATUS, PAYMENT } from '../lib/store.js';
import { isLate, work } from '../lib/work.js';
import { csrf, flashBar, img, leaveButton, leaveSheet } from './layout.js';
import { icon } from './icons.js';

// เรียงตามที่ใช้บ่อย หัวข้อบอกว่าเรื่องนั้นอยู่ตรงไหน
// [หัวข้อ, [สิทธิ์ที่ต้องมี, ลิงก์, ไอคอน, ชื่อ, ตัวเลขงานค้าง]...]
const MENU = [
  ['ภาพรวม', ['orders', '/admin', 'today', 'งานวันนี้'], ['reports', '/admin/reports', 'reports', 'รายงาน']],
  ['ขายและจัดส่ง', ['orders', '/admin/orders', 'orders', 'ออเดอร์', (w, c) => w.processing + (c.can('money') ? w.review : 0)], ['money', '/admin/returns', 'returns', 'คืนสินค้า', (w) => w.requested], ['customers', '/admin/customers', 'customers', 'ลูกค้า']],
  ['คลังสินค้า', ['stock', '/admin/stock', 'stock', 'เช็กสต็อก', (w) => w.low + w.out], ['stock', '/admin/stock?mode=count', 'count', 'นับสต็อก'], ['stock', '/admin/stock/history', 'log', 'ประวัติเข้าออก']],
  ['สินค้าหน้าร้าน', ['products', '/admin/products', 'products', 'สินค้า'], ['products', '/admin/categories', 'categories', 'หมวดสินค้า'], ['marketing', '/admin/reviews', 'reviews', 'รีวิว', (w) => w.reviews]],
  ['โปรโมชัน', ['marketing', '/admin/deals', 'bolt', 'แฟลชเซล'], ['marketing', '/admin/coupons', 'coupons', 'คูปอง'], ['marketing', '/admin/looks', 'match', 'แมตช์ชุด']],
  ['จัดการร้าน', ['settings', '/admin/settings', 'settings', 'ตั้งค่าร้าน'], ['team', '/admin/team', 'team', 'ทีมงาน'], ['team', '/admin/log', 'log', 'บันทึกการทำงาน']],
];
const DOCK = ['/admin', '/admin/orders', '/admin/products', '/admin/stock'];

function shell(c, { flash }, body) {
  const w = (c.work ??= work(c.db)), all = MENU.flatMap(([, ...g]) => g).filter(([area]) => c.can(area)), here = c.path === '/admin/stock' && c.query.get('mode') === 'count' ? '/admin/stock?mode=count' : c.path;
  // หน้าย่อยนับเป็นเมนูที่ลิงก์ตรงที่สุด เช่น ประวัติเข้าออก ไม่ใช่เช็กสต็อก
  const now = all.map((m) => m[1]).filter((href) => here === href || (href !== '/admin' && here.startsWith(`${href}/`))).sort((a, b) => b.length - a.length)[0], on = (href) => href === now;
  const link = ([, href, pic, name, count]) => { const n = count?.(w, c) || 0; return html`<a href="${href}" ${on(href) ? raw('aria-current="page"') : ''}>${icon(pic)}<span>${name}</span>${n ? html`<b class="side__n"><span class="visually-hidden">ค้าง </span>${num(n)}</b>` : ''}</a>`; };
  const nav = MENU.map(([name, ...g]) => [name, g.filter((m) => all.includes(m))]).filter(([, g]) => g.length).map(([name, g]) => html`<div class="side__group"><p class="side__name">${name}</p>${g.map(link)}</div>`);
  const me = html`<div class="side__me"><p><b>${c.user.name}</b><span class="muted">${ROLES[c.staff][0]}</span></p>${leaveButton(icon('exit'), 'class="iconbtn" aria-label="ออกจากระบบ" title="ออกจากระบบ"')}</div>`;
  const dock = DOCK.map((href) => all.find((m) => m[1] === href)).filter(Boolean);
  return html`<div class="app"><aside class="side"><a class="side__mark" href="/admin">${c.cfg.name}<span>หลังร้าน</span></a><nav class="side__nav" aria-label="เมนูหลังร้าน">${nav}</nav>${me}</aside>
<div class="work"><header class="top"><a class="top__mark" href="/admin">${c.cfg.name}</a><form class="top__find" method="get" action="/admin/search" role="search"><label class="visually-hidden" for="find">ค้นหาทั้งร้าน</label><input id="find" name="q" type="search" placeholder="ค้นหาออเดอร์ ลูกค้า สินค้า" value="${c.path === '/admin/search' ? c.query.get('q') || '' : ''}" autocomplete="off"><kbd class="with-js" aria-hidden="true">Ctrl K</kbd></form><a class="top__shop" href="${c.site}/">${icon('shop')}<span>ดูหน้าร้าน</span></a></header>
${c.cfg.open ? '' : html`<p class="shut">ร้านพักรับออเดอร์อยู่ ลูกค้าสั่งซื้อไม่ได้ ${c.can('settings') ? html`<a href="/admin/settings?tab=rules">เปิดรับออเดอร์</a>` : ''}</p>`}${c.notice() ? html`<p class="shut">${c.notice()}</p>` : ''}${flashBar(flash)}<main id="main" class="adm">${body}</main></div></div>
<nav class="dock" aria-label="เมนูลัด">${dock.map(link)}<details class="dock__more"><summary>${icon('menu')}<span>เมนู</span></summary><div class="dock__panel"><nav class="side__nav" aria-label="เมนูทั้งหมด">${nav}</nav>${me}</div></details></nav>${leaveSheet(c, 'สิ่งที่พิมพ์ค้างไว้ในหน้านี้และยังไม่ได้บันทึกจะหายไป')}`;
}
export const adminOpts = { shell, sheet: 'admin', script: 'admin' };
export const show = (c, title, body, status) => c.render({ title: `${title} หลังร้าน`, ...adminOpts }, body, status);

export const head = (title, { back, actions = '', after = '', note = '' } = {}) => html`<header class="head">${back ? html`<a class="head__back" href="${back[0]}">${icon('left')}${back[1]}</a>` : ''}<div class="head__row"><div class="head__text"><div class="head__title"><h1>${title}</h1>${after}</div>${note ? html`<p class="head__note">${note}</p>` : ''}</div>${actions ? html`<div class="head__act">${actions}</div>` : ''}</div></header>`;
// list: [ลิงก์, ชื่อ, จำนวน, อยู่หน้านี้ไหม]
export const tabs = (label, list) => html`<nav class="tabs" aria-label="${label}">${list.map(([href, name, n, on]) => html`<a href="${href}" ${on ? raw('aria-current="page"') : ''}>${name}${n == null ? '' : html` <span class="tabs__n">${num(n)}</span>`}</a>`)}</nav>`;
export const tag = (tone, text) => html`<span class="tag tag--${tone}">${text}</span>`;
const TONE = { pending: 'butter', review: 'pink', processing: 'sky', shipped: 'moss', delivered: 'plain', cancelled: 'clay' };
export const badge = (s) => tag(TONE[s], STATUS[s]);
// ป้ายสถานะมีป้ายเดียวเสมอ เรื่องที่ด่วนกว่าขึ้นแทน: เลยกำหนดส่งมาก่อนกำลังเตรียมของ
export const stateBadge = (db, o) => (isLate(db, o) ? tag('late', 'เลยกำหนดส่ง') : badge(o.status));
export const payBadge = (p) => tag({ unpaid: 'butter', paid: 'moss', partial: 'clay', refunded: 'clay' }[p], PAYMENT[p]);
export const thumb = (image, cls = '') => (image ? html`<img class="thumb ${cls}" src="${img(image, 330)}" alt="" loading="lazy" width="48" height="60">` : html`<span class="thumb thumb--none ${cls}">${icon('image')}</span>`);
export const pics = (items, max = 3) => html`<span class="pics">${items.slice(0, max).map((i) => thumb(i.image))}${items.length > max ? html`<span class="pics__more">+${num(items.length - max)}</span>` : ''}</span>`;
export const empty = (pic, title, text = '', action = '') => html`<div class="none"><span class="none__pic">${icon(pic)}</span><h2>${title}</h2>${text ? html`<p>${text}</p>` : ''}${action}</div>`;
export const select = (name, label, options, now, { hint, id = `f-${name}`, attrs = '', hide = false } = {}) => html`<div class="field"><label for="${id}" ${hide ? raw('class="visually-hidden"') : ''}>${label}</label><select id="${id}" name="${name}" ${raw(attrs)}>${options.map(([v, text]) => html`<option value="${v}" ${String(v) === String(now ?? '') ? 'selected' : ''}>${text}</option>`)}</select>${hint ? html`<p class="field__hint">${hint}</p>` : ''}</div>`;
// หมวดสองชั้น: key คือค่าที่ส่ง (slug ใช้กรอง ได้ทั้งหมวดหลัก / id ใช้เลือกว่าสินค้าอยู่ประเภทไหน)
export function catOptions(db, now, key = 'slug') {
  const all = db.all('SELECT * FROM categories ORDER BY sort, id'), opt = (k, text) => html`<option value="${k[key]}" ${String(k[key]) === String(now ?? '') ? 'selected' : ''}>${text}</option>`;
  return all.filter((k) => !k.parent_id).map((k) => { const kids = all.filter((x) => x.parent_id === k.id); return kids.length ? html`<optgroup label="${k.name}">${key === 'slug' || k.id === Number(now) ? opt(k, `${k.name}ทั้งหมด`) : ''}${kids.map((x) => opt(x, x.name))}</optgroup>` : opt(k, k.name); });
}
export const catSelect = (db, name, label, now, { key = 'slug', first = '', hide = false, id = `f-${name}` } = {}) => html`<div class="field"><label for="${id}" ${hide ? raw('class="visually-hidden"') : ''}>${label}</label><select id="${id}" name="${name}">${first ? html`<option value="">${first}</option>` : ''}${catOptions(db, now, key)}</select></div>`;
// ติ๊กเลือกสินค้า แยกตามหมวดหลัก พิมพ์ชื่อเพื่อหาได้ ใช้ในแฟลชเซลและชุดแมตช์
export const pickable = (db) => db.all('SELECT p.*, COALESCE(m.name, k.name) main, (SELECT COALESCE(SUM(stock), 0) FROM variants v WHERE v.product_id = p.id AND v.active = 1) stock FROM products p JOIN categories k ON k.id = p.category_id LEFT JOIN categories m ON m.id = k.parent_id WHERE p.active = 1 ORDER BY COALESCE(m.sort, k.sort), k.sort, p.name');
export const picker = (ps, on) => html`<div class="tools"><div class="tools__find"><label class="visually-hidden" for="q">หาสินค้า</label><input id="q" type="search" placeholder="พิมพ์ชื่อเพื่อหา" data-pickfind autocomplete="off"></div></div>
${[...Map.groupBy(ps, (p) => p.main)].map(([name, list]) => html`<fieldset class="picks"><legend>${name}</legend><ul>${list.map((p) => { const full = Math.max(p.price, p.compare_at || 0); return html`<li data-name="${p.name}"><label class="pickrow"><input type="checkbox" name="p" value="${p.id}" ${on.has(p.id) ? 'checked' : ''} data-full="${full}" data-now="${p.price}" data-cost="${p.cost ?? ''}">${thumb(p.image)}<span class="pickrow__what"><b>${p.name}</b><span class="muted">${baht(p.price)}${p.compare_at > p.price ? ` จาก ${baht(p.compare_at)}` : ''} เหลือ ${num(p.stock)}</span></span><span class="pickrow__deal with-js" data-price></span></label></li>`; })}</ul></fieldset>`)}`;
export const area = (name, label, { value = '', rows = 3, max = 2000, hint, required = false, id = `f-${name}`, attrs = '' } = {}) => html`<div class="field"><label for="${id}">${label}${required ? '' : html` <span class="muted">(ไม่บังคับ)</span>`}</label><textarea id="${id}" name="${name}" rows="${rows}" maxlength="${max}" ${required ? 'required' : ''} ${raw(attrs)}>${value}</textarea>${hint ? html`<p class="field__hint">${hint}</p>` : ''}</div>`;
export const toggle = (name, text, on, hint = '') => html`<label class="toggle"><input type="checkbox" role="switch" name="${name}" value="1" ${on ? 'checked' : ''}><span><b>${text}</b>${hint ? html`<span class="muted">${hint}</span>` : ''}</span></label>`;
// เทียบกับช่วงก่อนหน้า บอกทั้งลูกศรและคำ ไม่พึ่งสีอย่างเดียว
export const delta = (now, was, goodUp = true) => {
  if (!was) return html`<span class="delta">${now ? 'ช่วงก่อนหน้าไม่มียอด' : 'ยังไม่มียอด'}</span>`;
  const p = Math.round(((now - was) / was) * 100);
  return p === 0 ? html`<span class="delta">เท่าช่วงก่อนหน้า</span>` : html`<span class="delta ${(p > 0) === goodUp ? 'delta--good' : 'delta--bad'}">${icon(p > 0 ? 'up' : 'down')}${p > 0 ? 'เพิ่มขึ้น' : 'ลดลง'} ${num(Math.abs(p))}%</span>`;
};
// ออเดอร์ที่ร้านคีย์เองโดยไม่มีอีเมล ใช้ที่อยู่สมมตินี้แทนตัวลูกค้า จึงไม่แสดงให้เห็น
export const NO_MAIL = '@no-email.invalid';
export const mail = (e) => (e.endsWith(NO_MAIL) ? 'ไม่มีอีเมล' : e);
export const stat = (label, value, foot = '') => html`<div class="stat"><dt>${label}</dt><dd>${value}</dd>${foot}</div>`;
