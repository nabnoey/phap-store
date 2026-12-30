// หมวดสินค้า: ชื่อ ลำดับในเมนูหน้าร้าน และที่อยู่หน้า
import { html, raw, num } from '../../lib/html.js';
import { ShopError } from '../../lib/store.js';
import { csrf, field } from '../../views/layout.js';
import { show, head, thumb } from '../../views/admin.js';
import { icon } from '../../views/icons.js';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export default function ({ get, post }, db) {
  const list = () => db.all("SELECT k.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = k.id) n, (SELECT image FROM products p WHERE p.category_id = k.id AND p.active = 1 AND p.image <> '' ORDER BY featured DESC, created_at DESC, id LIMIT 1) image FROM categories k ORDER BY sort, id");
  get('products', '/admin/categories', (c) => {
    const ks = list();
    show(c, 'หมวดสินค้า', html`${head('หมวดสินค้า', { note: 'ลำดับในหน้านี้คือลำดับในเมนูหน้าร้าน รูปประจำหมวดมาจากสินค้าแนะนำตัวแรก' })}<div class="split split--order"><section class="card card--list"><ul class="cats">${ks.map((k, i) => html`<li>${thumb(k.image)}<form class="cats__form" method="post" action="/admin/categories/${k.id}">${csrf(c)}<span class="field"><label for="n${k.id}">ชื่อหมวด</label><input id="n${k.id}" name="name" value="${k.name}" maxlength="40" required></span><span class="field"><label for="s${k.id}">ที่อยู่หน้า</label><input id="s${k.id}" name="slug" value="${k.slug}" maxlength="40" required pattern="[a-z0-9]+(-[a-z0-9]+)*"></span><button class="btn btn--small" name="do" value="save" type="submit">บันทึก</button></form>
<form class="cats__act" method="post" action="/admin/categories/${k.id}">${csrf(c)}<a href="/admin/products?category=${k.slug}">${num(k.n)} สินค้า</a><button class="iconbtn" name="do" value="up" type="submit" aria-label="เลื่อน ${k.name} ขึ้น" ${i ? '' : 'disabled'}>${icon('up')}</button><button class="iconbtn" name="do" value="down" type="submit" aria-label="เลื่อน ${k.name} ลง" ${i < ks.length - 1 ? '' : 'disabled'}>${icon('down')}</button><button class="iconbtn" name="do" value="delete" type="submit" aria-label="ลบหมวด ${k.name}" ${k.n ? raw('disabled title="ย้ายสินค้าออกก่อนจึงลบได้"') : ''}>${icon('trash')}</button></form></li>`)}</ul></section>
<section class="card"><h2>เพิ่มหมวด</h2><form class="act" method="post" action="/admin/categories">${csrf(c)}${field('name', 'ชื่อหมวด', { attrs: 'maxlength="40"', id: 'f-new' })}${field('slug', 'ที่อยู่หน้า', { hint: 'a-z ตัวเลข และขีดกลาง เช่น summer', attrs: 'maxlength="40" pattern="[a-z0-9]+(-[a-z0-9]+)*"' })}<button class="btn btn--primary" type="submit">${icon('plus')}เพิ่มหมวด</button></form></section></div>`);
  });
  const read = (c, id = 0) => {
    const name = c.f('name', 40), slug = c.f('slug', 40).toLowerCase();
    if (name.length < 2) throw new ShopError('กรอกชื่อหมวด'); if (!SLUG.test(slug)) throw new ShopError('ที่อยู่หน้าใช้ได้เฉพาะ a-z ตัวเลข และขีดกลาง');
    if (db.get('SELECT 1 x FROM categories WHERE slug = ? AND id <> ?', slug, id)) throw new ShopError('ที่อยู่หน้านี้ถูกใช้แล้ว'); return [name, slug];
  };
  post('products', '/admin/categories', (c) => { const v = read(c); db.run('INSERT INTO categories (name,slug,sort) VALUES (?,?,(SELECT COALESCE(MAX(sort), 0) + 1 FROM categories))', ...v); c.log('เพิ่มหมวด', v[0], '/admin/categories'); c.flash(`เพิ่มหมวด ${v[0]} แล้ว หน้าร้านจะแสดงเมื่อมีสินค้าในหมวด`); c.redirect('/admin/categories'); });
  post('products', '/admin/categories/:id', (c) => {
    const ks = list(), i = ks.findIndex((k) => k.id === Number(c.params.id)), k = ks[i], go = c.f('do', 8); if (!k) throw new ShopError('ไม่พบหมวดนี้แล้ว');
    if (go === 'delete') { if (k.n) throw new ShopError('ย้ายสินค้าออกจากหมวดนี้ก่อน'); db.run('DELETE FROM categories WHERE id = ?', k.id); c.log('ลบหมวด', k.name); c.flash(`ลบหมวด ${k.name} แล้ว`); }
    else if (go === 'up' || go === 'down') { const j = i + (go === 'up' ? -1 : 1); if (ks[j]) { [ks[i], ks[j]] = [ks[j], ks[i]]; db.tx(() => ks.forEach((x, n) => db.run('UPDATE categories SET sort = ? WHERE id = ?', n, x.id))); } }
    else { const v = read(c, k.id); db.run('UPDATE categories SET name = ?, slug = ? WHERE id = ?', ...v, k.id); c.log('แก้หมวด', v[0], '/admin/categories'); c.flash('บันทึกหมวดแล้ว'); }
    c.redirect('/admin/categories');
  });
}
