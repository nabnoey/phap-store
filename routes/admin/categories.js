// หมวดสินค้าสองชั้น: หมวดหลักคือเมนูหน้าร้าน ประเภทคือวงกลมข้างใน
import { html, raw, num } from '../../lib/html.js';
import { ShopError } from '../../lib/store.js';
import { ROLES } from '../../lib/looks.js';
import { csrf, field } from '../../views/layout.js';
import { show, head, thumb, select } from '../../views/admin.js';
import { icon } from '../../views/icons.js';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export default function ({ get, post }, db) {
  const list = () => db.all("SELECT k.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = k.id) n, (SELECT image FROM products p WHERE p.category_id = k.id AND p.active = 1 AND p.image <> '' ORDER BY featured DESC, created_at DESC, id LIMIT 1) image FROM categories k ORDER BY sort, id");
  get('products', '/admin/categories', (c) => {
    const all = list(), mains = all.filter((k) => !k.parent_id), kidsOf = (k) => all.filter((x) => x.parent_id === k.id), opts = mains.map((k) => [k.id, k.name]);
    const row = (k, sibs, kids) => {
      const i = sibs.indexOf(k), n = k.n + (kids || []).reduce((a, x) => a + x.n, 0), locked = n || kids?.length, move = kids?.length ? null : k.parent_id ? opts : [['', 'เป็นหมวดหลัก'], ...opts.filter(([id]) => id !== k.id)];
      return html`<div class="cat ${k.parent_id ? 'cat--kid' : ''}">${thumb(k.image || kids?.find((x) => x.image)?.image, 'thumb--round')}<p class="cat__what"><b>${k.name}</b><span class="muted"><a href="/admin/products?category=${k.slug}">${num(n)} สินค้า</a>${kids ? ` ${kids.length ? `${num(kids.length)} ประเภท` : 'ยังไม่แบ่งประเภท'}` : ''}</span></p>
<form class="cat__move" method="post" action="/admin/categories/${k.id}">${csrf(c)}<button class="iconbtn" name="do" value="up" type="submit" aria-label="เลื่อน ${k.name} ขึ้น" ${i ? '' : 'disabled'}>${icon('up')}</button><button class="iconbtn" name="do" value="down" type="submit" aria-label="เลื่อน ${k.name} ลง" ${i < sibs.length - 1 ? '' : 'disabled'}>${icon('down')}</button></form>
<details class="cat__edit"><summary aria-label="แก้ ${k.name}">แก้</summary><form class="cat__form" method="post" action="/admin/categories/${k.id}">${csrf(c)}${field('name', 'ชื่อ', { value: k.name, id: `n${k.id}`, attrs: 'maxlength="40"' })}${field('slug', 'ที่อยู่หน้า', { value: k.slug, id: `s${k.id}`, attrs: 'maxlength="40" pattern="[a-z0-9]+(-[a-z0-9]+)*"' })}${move ? select('parent', 'อยู่ใต้หมวด', move, k.parent_id || '', { id: `m${k.id}` }) : ''}${select('role', 'ในชุดแมตช์ใช้เป็น', [['', k.parent_id ? 'เหมือนหมวดหลัก' : 'ยังไม่ระบุ'], ...Object.entries(ROLES)], k.role, { id: `r${k.id}` })}<div class="cat__save"><button class="btn btn--small btn--primary" name="do" value="save" type="submit">บันทึก</button><button class="link" name="do" value="delete" type="submit" aria-label="ลบ ${k.name}" ${locked ? raw('disabled title="ย้ายสินค้าและประเภทข้างในออกก่อน"') : ''}>ลบ</button></div></form></details></div>`;
    };
    show(c, 'หมวดสินค้า', html`${head('หมวดสินค้า', { note: 'หมวดหลักคือเมนูบนหน้าร้าน ประเภทคือวงกลมข้างใน รูปมาจากสินค้าแนะนำตัวแรกของประเภทนั้น' })}<div class="split split--order"><div class="stack">${mains.map((k) => { const kids = kidsOf(k); return html`<section class="card card--list card--cat" aria-label="${k.name}">${row(k, mains, kids)}${kids.map((x) => row(x, kids))}<details class="cat__add"><summary>${icon('plus')}เพิ่มประเภทใน${k.name}</summary><form class="cat__form" method="post" action="/admin/categories">${csrf(c)}<input type="hidden" name="parent" value="${k.id}">${field('name', 'ชื่อประเภท', { id: `an${k.id}`, attrs: 'maxlength="40"' })}${field('slug', 'ที่อยู่หน้า', { id: `as${k.id}`, required: false, attrs: 'maxlength="40" pattern="[a-z0-9]+(-[a-z0-9]+)*"' })}<div class="cat__save"><button class="btn btn--small btn--primary" type="submit">เพิ่ม</button></div></form></details></section>`; })}</div>
<section class="card"><h2>เพิ่มหมวดหลัก</h2><form class="act" method="post" action="/admin/categories">${csrf(c)}${field('name', 'ชื่อหมวด', { attrs: 'maxlength="40"', id: 'f-new' })}${field('slug', 'ที่อยู่หน้า', { required: false, hint: 'a-z ตัวเลข และขีดกลาง เว้นว่างให้ระบบตั้งให้', attrs: 'maxlength="40" pattern="[a-z0-9]+(-[a-z0-9]+)*"' })}${select('role', 'ในชุดแมตช์ใช้เป็น', [['', 'ยังไม่ระบุ'], ...Object.entries(ROLES)], '')}<button class="btn btn--primary" type="submit">${icon('plus')}เพิ่มหมวด</button></form></section></div>`);
  });
  const read = (c, k) => {
    const name = c.f('name', 40), slug = c.f('slug', 40).toLowerCase() || k?.slug || `c-${Date.now().toString(36)}`, parent = c.form.has('parent') ? Number(c.f('parent')) || null : k?.parent_id ?? null;
    if (name.length < 2) throw new ShopError('กรอกชื่อหมวด'); if (!SLUG.test(slug)) throw new ShopError('ที่อยู่หน้าใช้ได้เฉพาะ a-z ตัวเลข และขีดกลาง');
    if (db.get('SELECT 1 x FROM categories WHERE slug = ? AND id <> ?', slug, k?.id ?? 0)) throw new ShopError('ที่อยู่หน้านี้ถูกใช้แล้ว');
    if (parent && (parent === k?.id || !db.get('SELECT 1 x FROM categories WHERE id = ? AND parent_id IS NULL', parent))) throw new ShopError('เลือกหมวดหลักที่จะอยู่ข้างใน');
    if (parent && k && db.get('SELECT 1 x FROM categories WHERE parent_id = ?', k.id)) throw new ShopError('หมวดนี้มีประเภทข้างใน ย้ายไปอยู่ใต้หมวดอื่นไม่ได้');
    const role = c.form.has('role') ? c.f('role', 10) : k?.role ?? ''; if (role && !Object.hasOwn(ROLES, role)) throw new ShopError('เลือกว่าหมวดนี้ใช้เป็นอะไรในชุด');
    return { name, slug, parent, role };
  };
  post('products', '/admin/categories', (c) => { const v = read(c); db.run('INSERT INTO categories (name,slug,parent_id,role,sort) VALUES (?,?,?,?,(SELECT COALESCE(MAX(sort), 0) + 1 FROM categories))', v.name, v.slug, v.parent, v.role); c.log('เพิ่มหมวด', v.name, '/admin/categories'); c.flash(`เพิ่ม${v.parent ? 'ประเภท' : 'หมวด'} ${v.name} แล้ว หน้าร้านจะแสดงเมื่อมีสินค้าข้างใน`); c.redirect('/admin/categories'); });
  post('products', '/admin/categories/:id', (c) => {
    const all = list(), k = all.find((x) => x.id === Number(c.params.id)), go = c.f('do', 8); if (!k) throw new ShopError('ไม่พบหมวดนี้แล้ว');
    const sibs = all.filter((x) => (x.parent_id || 0) === (k.parent_id || 0)), i = sibs.indexOf(k);
    if (go === 'delete') { if (k.n || all.some((x) => x.parent_id === k.id)) throw new ShopError('ย้ายสินค้าและประเภทข้างในออกก่อนจึงลบได้'); db.run('DELETE FROM categories WHERE id = ?', k.id); c.log('ลบหมวด', k.name); c.flash(`ลบ ${k.name} แล้ว`); }
    else if (go === 'up' || go === 'down') { const j = i + (go === 'up' ? -1 : 1); if (sibs[j]) { [sibs[i], sibs[j]] = [sibs[j], sibs[i]]; db.tx(() => sibs.forEach((x, n) => db.run('UPDATE categories SET sort = ? WHERE id = ?', n, x.id))); } }
    else { const v = read(c, k); db.run('UPDATE categories SET name = ?, slug = ?, parent_id = ?, role = ? WHERE id = ?', v.name, v.slug, v.parent, v.role, k.id); c.log('แก้หมวด', v.name, '/admin/categories'); c.flash('บันทึกหมวดแล้ว'); }
    c.redirect('/admin/categories');
  });
}
