// สินค้า: รายการ แก้ทีเดียวหลายชิ้น และหน้าแก้ไขที่มีรูป ราคา ต้นทุน และตัวเลือกครบในหน้าเดียว
import { html, num, baht } from '../../lib/html.js';
import { HttpError } from '../../lib/http.js';
import { ask, oneOf, like, pageAt, linker, int, DAY } from '../../lib/input.js';
import { uploads, keep, sweepMedia, okSrc } from '../../lib/media.js';
import { sendCsv } from '../../lib/csv.js';
import { SOLD } from '../../lib/work.js';
import { IN_CATEGORY, FITS, styles } from '../../lib/catalog.js';
import { moveStock, ShopError, PAID } from '../../lib/store.js';
import { csrf, field, pager, photo, price, sizeName, hexOf } from '../../views/layout.js';
import { show, head, tabs, tag, thumb, empty, select, catSelect, area, toggle } from '../../views/admin.js';
import { icon } from '../../views/icons.js';

const SHOW = { '': ['ทั้งหมด', '1'], on: ['ขายอยู่', 'p.active = 1'], off: ['ซ่อนอยู่', 'p.active = 0'], out: ['หมดสต็อก', 'p.active = 1 AND p.stock = 0'], sale: ['ลดราคา', 'p.compare_at > p.price'], deal: ['ในแฟลชเซล', 'p.deal_id IS NOT NULL'] };
const SORT = { '': ['ตามหมวด', 'COALESCE(m.sort, k.sort), k.sort, p.name'], new: ['ใหม่สุด', 'p.created_at DESC, p.id DESC'], sold: ['ขายดี 30 วัน', 'p.sold DESC, p.name'], stock: ['เหลือน้อยสุด', 'p.stock, p.name'], price: ['ราคาสูงสุด', 'p.price DESC, p.name'] };
const ALL = `(SELECT p.*, (SELECT COALESCE(SUM(stock), 0) FROM variants v WHERE v.product_id = p.id AND v.active = 1) stock, (SELECT COUNT(*) FROM variants v WHERE v.product_id = p.id) kinds,
  (SELECT COALESCE(SUM(${SOLD}), 0) FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.product_id = p.id AND ${PAID} AND o.created_at >= ?) sold, (SELECT g.deal_id FROM goods g WHERE g.id = p.id) deal_id, (SELECT g.price FROM goods g WHERE g.id = p.id) deal_price, (SELECT GROUP_CONCAT(t.tag, ', ') FROM product_tags t WHERE t.product_id = p.id) tags FROM products p) p JOIN categories k ON k.id = p.category_id LEFT JOIN categories m ON m.id = k.parent_id`;
const margin = (p) => (p.cost == null || !p.price ? null : Math.round(((p.price - p.cost) / p.price) * 100));
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const tagsOf = (s) => [...new Set(s.split(/[,،#\n]/).map((x) => x.trim().replace(/\s+/g, ' ').slice(0, 24)).filter((x) => x.length > 1))].slice(0, 8);

export default function ({ get, post }, db) {
  const filter = (c) => {
    const q = { show: oneOf(ask(c, 'show'), SHOW), q: ask(c, 'q'), category: ask(c, 'category'), sort: oneOf(ask(c, 'sort'), SORT) }, w = ['1'], a = [Date.now() - 30 * DAY];
    if (q.q) { w.push("(p.name LIKE ? ESCAPE '\\' OR p.tags LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM variants v WHERE v.product_id = p.id AND v.sku LIKE ? ESCAPE '\\'))"); a.push(like(q.q), like(q.q), like(q.q)); }
    if (q.category) { w.push(IN_CATEGORY); a.push(q.category, q.category); }
    return { q, from: `FROM ${ALL} WHERE ${w.join(' AND ')}`, each: `FROM ${ALL} JOIN variants v ON v.product_id = p.id WHERE ${w.join(' AND ')}`, args: a };
  };
  get('products', '/admin/products', (c) => {
    const { q, from, args } = filter(c), to = linker('/admin/products', q), count = (k) => db.get(`SELECT COUNT(*) n ${from} AND ${SHOW[k][1]}`, ...args).n, total = count(q.show), [at, pages] = pageAt(c, total, 40);
    const ps = db.all(`SELECT p.*, k.name cat, m.name main ${from} AND ${SHOW[q.show][1]} ORDER BY ${SORT[q.sort][1]} LIMIT 40 OFFSET ?`, ...args, (at - 1) * 40);
    const act = (go, text, pic) => html`<button class="btn btn--small" name="do" value="${go}" type="submit">${pic ? icon(pic) : ''}${text}</button>`;
    show(c, 'สินค้า', html`${head('สินค้า', { actions: html`<a class="btn" href="${linker('/admin/products.csv', q)()}">${icon('download')}ส่งออก CSV</a><a class="btn btn--primary" href="/admin/products/new">${icon('plus')}เพิ่มสินค้า</a>` })}<section class="card card--list">${tabs('กลุ่มสินค้า', Object.entries(SHOW).map(([k, [name]]) => [to({ show: k }), name, count(k), k === q.show]))}
<form class="tools" method="get" action="/admin/products" data-autosubmit>${q.show ? html`<input type="hidden" name="show" value="${q.show}">` : ''}<div class="tools__find"><label class="visually-hidden" for="q">ค้นหาสินค้า</label><input id="q" name="q" type="search" value="${q.q}" placeholder="ชื่อสินค้าหรือ SKU"></div>${catSelect(db, 'category', 'หมวด', q.category, { first: 'ทุกหมวด', hide: true })}${select('sort', 'เรียงตาม', Object.entries(SORT).map(([k, [n]]) => [k, `เรียง: ${n}`]), q.sort, { hide: true })}<button class="btn no-js" type="submit">ค้นหา</button></form>
${ps.length ? html`<form method="post" action="/admin/products/bulk" data-bulk>${csrf(c)}<input type="hidden" name="back" value="${c.path}${c.url.search}"><table class="list list--products"><thead><tr><th class="pick"><label class="with-js"><input type="checkbox" data-all><span class="all__t">เลือกทั้งหน้า</span></label></th><th>สินค้า</th><th class="num">ราคา</th><th class="num">กำไรต่อชิ้น</th><th class="num">ขาย 30 วัน</th><th class="num">เหลือ</th><th>หน้าร้าน</th></tr></thead><tbody>${ps.map((p) => { const m = margin(p); return html`<tr><td class="pick"><label><input type="checkbox" name="id" value="${p.id}" data-pick><span class="visually-hidden">เลือก ${p.name}</span></label></td><td class="p-name"><span class="who2">${thumb(p.image)}<span><a class="strong" href="/admin/products/${p.id}">${p.name}</a><span class="muted">${p.main ? `${p.main}, ` : ''}${p.cat}</span></span></span></td><td class="num p-price">${price(p)}${p.deal_id ? html`<span class="muted p-deal">ตอนนี้ ${baht(p.deal_price)}</span>` : ''}</td><td class="num p-margin">${m == null ? html`<span class="muted">ยังไม่ใส่ต้นทุน</span>` : html`${baht(p.price - p.cost)}<span class="muted">${num(m)}%</span>`}</td><td class="num p-sold">${num(p.sold)}</td><td class="num p-stock"><a href="/admin/stock?product=${p.id}" aria-label="ดูสต็อก ${p.name} เหลือ ${num(p.stock)} ชิ้น">${p.stock ? num(p.stock) : 'หมด'}</a></td><td class="p-state"><span class="tags">${p.active ? tag('moss', 'ขายอยู่') : tag('plain', 'ซ่อนอยู่')}${p.featured ? tag('butter', 'แนะนำ') : ''}${p.deal_id ? tag('pink', 'แฟลชเซล') : ''}</span></td></tr>`; })}</tbody></table>
<div class="bulk"><p role="status"><b data-count>เลือกสินค้าแล้วทำทีเดียว</b></p><div class="bulk__act">${act('on', 'เปิดขาย', 'eye')}${act('off', 'ซ่อน')}${act('feature', 'ตั้งเป็นแนะนำ')}${act('unfeature', 'เลิกแนะนำ')}${act('look', 'จัดเป็นชุด', 'match')}${act('deal', 'จัดแฟลชเซล', 'bolt')}<details class="pop pop--up"><summary class="btn btn--small">ย้ายหมวด ติดสไตล์ ลดราคา</summary><div class="pop__panel"><div class="inline inline--end">${catSelect(db, 'to', 'ย้ายไปประเภท', '')}<button class="btn btn--small" name="do" value="move" type="submit">ย้าย</button></div><div class="inline inline--end">${field('tag', 'ติดสไตล์', { required: false, attrs: 'maxlength="24" list="tags" autocomplete="off"' })}<button class="btn btn--small" name="do" value="tag" type="submit">ติด</button></div><datalist id="tags">${styles(db).map((t) => html`<option value="${t.tag}">`)}</datalist><div class="inline inline--end">${field('percent', 'ลดราคา (%)', { required: false, attrs: 'inputmode="numeric" maxlength="2"' })}<button class="btn btn--small" name="do" value="cut" type="submit">ลดราคา</button></div><button class="btn btn--small" name="do" value="uncut" type="submit">กลับไปราคาเต็ม</button></div></details></div></div></form>${pager(c, at, pages)}` : empty('products', q.q || q.category || q.show ? 'ไม่มีสินค้าที่ตรงกับเงื่อนไข' : 'ยังไม่มีสินค้า', '', q.q || q.category || q.show ? html`<a class="btn" href="/admin/products">ดูทั้งหมด</a>` : html`<a class="btn btn--primary" href="/admin/products/new">เพิ่มสินค้าชิ้นแรก</a>`)}</section>`);
  });
  get('products', '/admin/products.csv', (c) => {
    const { q, each, args } = filter(c), vs = db.all(`SELECT p.name, COALESCE(m.name, k.name) main, k.name cat, p.tags, p.price, p.compare_at, p.cost, p.active, p.slug, v.sku, v.color, v.size, v.stock, v.active on_sale ${each} AND ${SHOW[q.show][1]} ORDER BY COALESCE(m.sort, k.sort), k.sort, p.name, v.id`, ...args);
    c.log('ส่งออกสินค้า', `${num(vs.length)} ตัวเลือก`);
    sendCsv(c, 'products', ['สินค้า', 'หมวด', 'ประเภท', 'สไตล์', 'SKU', 'สี', 'ไซซ์', 'ราคา', 'ราคาเต็ม', 'ต้นทุน', 'พร้อมขาย', 'สถานะ', 'ที่อยู่หน้า'], vs.map((v) => [v.name, v.main, v.cat, v.tags, v.sku, v.color, v.size, v.price, v.compare_at, v.cost, v.stock, v.active && v.on_sale ? 'ขายอยู่' : 'ซ่อนอยู่', `/p/${v.slug}`]));
  });
  post('products', '/admin/products/bulk', (c) => {
    const ids = [...new Set(c.form.getAll('id').map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, 200), go = c.f('do', 12); if (!ids.length) throw new ShopError('เลือกสินค้าก่อนอย่างน้อย 1 ชิ้น');
    if (go === 'look') return c.redirect(c.can('marketing') ? `/admin/looks/new?ids=${ids.join(',')}` : '/admin/products');
    if (go === 'deal') return c.redirect(c.can('marketing') ? `/admin/deals/new?ids=${ids.join(',')}` : '/admin/products');
    const each = (sql, ...a) => db.tx(() => ids.reduce((n, id) => n + db.run(sql, ...a, id).changes, 0)); let n = 0, did = '';
    if (go === 'on' || go === 'off') { n = each('UPDATE products SET active = ? WHERE id = ?', go === 'on' ? 1 : 0); did = go === 'on' ? 'เปิดขาย' : 'ซ่อนสินค้า'; }
    else if (go === 'feature' || go === 'unfeature') { n = each('UPDATE products SET featured = ? WHERE id = ?', go === 'feature' ? 1 : 0); did = go === 'feature' ? 'ตั้งเป็นสินค้าแนะนำ' : 'เลิกแนะนำสินค้า'; }
    else if (go === 'move') { const k = db.get('SELECT * FROM categories WHERE slug = ?', c.f('to')); if (!k) throw new ShopError('เลือกหมวดปลายทาง'); n = each('UPDATE products SET category_id = ? WHERE id = ?', k.id); did = `ย้ายไปหมวด${k.name}`; }
    else if (go === 'tag') { const [t] = tagsOf(c.f('tag', 24)); if (!t) throw new ShopError('พิมพ์ชื่อสไตล์ก่อน'); n = each('INSERT OR IGNORE INTO product_tags (tag, product_id) VALUES (?,?)', t); did = `ติดสไตล์ #${t}`; }
    // ลดจากราคาเต็มเสมอ กดซ้ำจึงไม่ลดทบ
    else if (go === 'cut') { const p = int(c.f('percent'), 'เปอร์เซ็นต์ที่ลด', { min: 1, max: 90 }); n = each('UPDATE products SET compare_at = MAX(COALESCE(compare_at, 0), price), price = MAX(1, CAST(ROUND(MAX(COALESCE(compare_at, 0), price) * (100 - ?) / 100.0) AS INTEGER)) WHERE id = ?', p); did = `ลดราคา ${p}%`; }
    else if (go === 'uncut') { n = each('UPDATE products SET price = compare_at, compare_at = NULL WHERE compare_at > price AND id = ?'); did = 'กลับไปราคาเต็ม'; }
    else throw new ShopError('เลือกสิ่งที่จะทำกับสินค้า');
    c.log(did, `${num(n)} สินค้า`, '/admin/products'); c.flash(`${did}แล้ว ${num(n)} สินค้า`); const back = c.f('back', 500); c.redirect(/^\/admin\/products(\?|$)/.test(back) ? back : '/admin/products');
  });

  const find = (c) => { const p = db.get('SELECT * FROM products WHERE id = ?', Number(c.params.id) || 0); if (!p) throw new HttpError(404, 'ไม่พบสินค้านี้'); return p; };
  // error มีค่าเมื่อบันทึกไม่ผ่าน จะเติมค่าที่กรอกกลับเข้าฟอร์ม ไม่ต้องพิมพ์ใหม่
  const page = (c, error) => {
    const isNew = c.params.id === 'new', saved = isNew ? { active: 1, name: '', image: '' } : find(c), p = { ...saved };
    if (error) Object.assign(p, Object.fromEntries(['name', 'slug', 'price', 'compare_at', 'cost', 'material', 'care', 'credit', 'credit_url'].map((k) => [k, c.f(k, 1000)])), { description: c.f('description', 2000), tags: c.f('tags', 200), category_id: Number(c.f('category')), active: c.f('active') ? 1 : 0, featured: c.f('featured') ? 1 : 0 });
    const typed = (k, n, other) => (error && c.form.has(`v${k}_size`) ? c.f(`v${k}_${n}`, 60) : other), t = (k) => (error ? c.f(k, 200) : '');
    if (!error) p.tags = isNew ? '' : db.all('SELECT tag FROM product_tags WHERE product_id = ? ORDER BY tag', p.id).map((x) => x.tag).join(', ');
    const fit = isNew ? {} : db.get("SELECT SUM(fit = 'small') small, SUM(fit = 'true') \"true\", SUM(fit = 'large') large FROM reviews WHERE product_id = ? AND hidden = 0", p.id), fits = Object.keys(FITS).filter((k) => fit[k]);
    const vs = isNew ? [] : db.all('SELECT * FROM variants WHERE product_id = ? ORDER BY id', p.id), more = isNew ? [] : db.all('SELECT * FROM product_photos WHERE product_id = ? ORDER BY sort, id', p.id), sold = isNew ? 0 : db.get('SELECT COUNT(*) n FROM order_items WHERE product_id = ?', p.id).n;
    const row = (v) => html`<tr><td class="v-color"><span class="inline"><input type="color" name="v${v.id}_hex" value="${hexOf(typed(v.id, 'hex', v.hex))}" aria-label="สีของ ${v.color}"><input name="v${v.id}_color" value="${typed(v.id, 'color', v.color)}" aria-label="ชื่อสี" maxlength="40" required></span></td><td class="v-size"><input name="v${v.id}_size" value="${typed(v.id, 'size', v.size)}" aria-label="ไซซ์ของ ${v.color}" maxlength="20" required></td><td class="v-sku"><input name="v${v.id}_sku" value="${typed(v.id, 'sku', v.sku)}" aria-label="SKU ของ ${v.color} ${v.size}" maxlength="40" required></td><td class="num v-stock"><a href="/admin/stock?product=${p.id}" aria-label="สต็อก ${v.color} ${sizeName(v.size)} ${num(v.stock)} ชิ้น">${num(v.stock)}</a></td><td class="v-on"><label class="check"><input type="checkbox" name="v${v.id}_active" value="1" ${typed(v.id, 'active', v.active ? '1' : '') ? 'checked' : ''}><span>ขาย</span></label></td></tr>`;
    const pic = (src, key, main) => html`<li>${photo({ ...(main ? saved : {}), image: src, name: '' }, { sizes: '160px', alt: '' })}<label class="check"><input type="radio" name="main" value="${key}" ${main ? 'checked' : ''}> รูปหลัก</label><label class="check"><input type="checkbox" name="drop" value="${key}"> ลบ</label></li>`;
    const inLooks = isNew ? [] : db.all('SELECT l.id, l.name FROM looks l JOIN look_items i ON i.look_id = l.id WHERE i.product_id = ? ORDER BY l.sort, l.id', saved.id);
    show(c, isNew ? 'เพิ่มสินค้า' : saved.name, html`${head(isNew ? 'เพิ่มสินค้า' : saved.name, { back: ['/admin/products', 'สินค้าทั้งหมด'], after: isNew ? '' : saved.active ? tag('moss', 'ขายอยู่') : tag('plain', 'ซ่อนอยู่'), actions: isNew ? '' : html`${saved.active ? html`<a class="btn" href="/p/${saved.slug}">${icon('eye')}ดูหน้าร้าน</a>` : ''}<button class="btn" type="submit" form="copy">${icon('copy')}ทำสำเนา</button>` })}${error ? html`<p class="alert" role="alert">${error}${c.form.getAll('photos').some((f) => f?.size) ? ' รูปที่แนบไว้ต้องเลือกใหม่อีกครั้ง' : ''}</p>` : ''}
<form id="product" method="post" action="/admin/products/${isNew ? 'new' : saved.id}" enctype="multipart/form-data" data-product>${csrf(c)}<div class="split split--order"><div class="stack"><section class="card"><h2>ข้อมูลสินค้า</h2>${field('name', 'ชื่อสินค้า', { value: p.name, attrs: 'maxlength="120"' })}${area('description', 'คำอธิบาย', { value: p.description, hint: 'บอกทรง เนื้อผ้า และใส่กับอะไรแล้วสวย' })}<div class="pair">${field('material', 'เนื้อผ้า', { value: p.material, required: false })}${field('care', 'การดูแล', { value: p.care, required: false })}</div></section>
<section class="card"><h2>รูป</h2>${saved.image || more.length ? html`<ul class="album">${saved.image ? pic(saved.image, 'main', true) : ''}${more.map((x) => pic(x.src, x.id, false))}</ul>` : ''}<div class="field"><label for="photos">เพิ่มรูปจากเครื่อง</label><input id="photos" name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple data-shrink><p class="field__hint" data-shrink-note>รูปแนวตั้ง 4 ต่อ 5 พอดีกับหน้าร้านที่สุด รวมกันไม่เกิน 4 MB</p><ul class="album album--new" data-preview></ul></div><details class="more"><summary>ใช้ลิงก์รูปหรือใส่เครดิตภาพ</summary><div class="act">${field('link', 'ลิงก์รูป (https)', { value: t('link'), required: false, hint: 'ใส่ {w} ตรงความกว้างได้ ถ้าเว็บรูปย่อขนาดให้' })}<div class="pair">${field('credit', 'ชื่อช่างภาพ', { value: p.credit, required: false })}${field('credit_url', 'ลิงก์ของช่างภาพ', { value: p.credit_url, required: false })}</div></div></details></section>
<section class="card"><h2>สีและไซซ์</h2>${fits.length ? html`<p class="quote">รีวิวบอกว่าไซซ์: ${fits.map((k, i) => html`${i ? ', ' : ''}${FITS[k]} ${num(fit[k])} คน`)}</p>` : ''}${vs.length ? html`<table class="list list--variants"><thead><tr><th>สี</th><th>ไซซ์</th><th>SKU</th><th class="num">เหลือ</th><th>เปิดขาย</th></tr></thead><tbody>${vs.map(row)}</tbody></table>` : html`<p>ใส่ไซซ์กับสีด้านล่าง ระบบสร้างทุกคู่ให้พร้อม SKU</p>`}<fieldset class="gen"><legend>${vs.length ? 'เพิ่มไซซ์หรือสี' : 'สร้างตัวเลือก'}</legend>${field('sizes', 'ไซซ์', { value: t('sizes'), required: false, hint: vs.length ? 'คั่นด้วยจุลภาค เว้นว่างได้ถ้าเพิ่มแค่สี' : 'คั่นด้วยจุลภาค เช่น S, M, L', attrs: 'maxlength="200" data-sizes' })}<p class="chips with-js">${[['S, M, L', 'S ถึง L'], ['S, M, L, XL', 'S ถึง XL'], ['36, 37, 38, 39, 40', 'รองเท้า 36 ถึง 40'], ['ฟรีไซซ์', 'ฟรีไซซ์']].map(([v, n]) => html`<button class="chip" type="button" data-fill="${v}">${n}</button>`)}</p><div class="gen__colors">${[1, 2, 3, 4].map((n) => html`<span class="inline"><input type="color" name="hex${n}" value="${hexOf(t(`hex${n}`) || ['#a9b98a', '#e9a7bf', '#a9d8c8', '#f4efe6'][n - 1])}" aria-label="สีที่ ${n}"><input name="color${n}" value="${t(`color${n}`)}" placeholder="ชื่อสีที่ ${n}" aria-label="ชื่อสีที่ ${n}" maxlength="40"></span>`)}</div>${field('first', 'สต็อกเริ่มต้นต่อตัวเลือก', { value: t('first'), required: false, hint: 'เว้นว่าง = 0 แล้วค่อยรับของเข้าที่หน้าสต็อก', attrs: 'inputmode="numeric" maxlength="6"' })}</fieldset></section></div>
<div class="stack"><section class="card"><h2>หน้าร้าน</h2>${toggle('active', 'เปิดขาย', p.active, 'ปิดไว้ก่อนได้ถ้ายังไม่พร้อม')}${toggle('featured', 'สินค้าแนะนำ', p.featured, 'ขึ้นก่อนในหน้าแรกและหน้าสินค้า')}${catSelect(db, 'category', 'ประเภท', p.category_id, { key: 'id' })}${field('tags', 'สไตล์', { value: p.tags, required: false, hint: 'คั่นด้วยจุลภาค ใช้เป็นเทรนด์หน้าแรกและตัวกรอง', attrs: 'maxlength="200" autocomplete="off" data-tags' })}<p class="chips with-js">${styles(db).slice(0, 8).map((t) => html`<button class="chip" type="button" data-tag="${t.tag}">#${t.tag}</button>`)}</p>${field('slug', 'ที่อยู่หน้า', { value: p.slug, required: false, hint: 'a-z ตัวเลข และขีดกลาง เว้นว่างให้ระบบตั้งให้', attrs: 'maxlength="80"' })}${inLooks.length ? html`<p class="muted">อยู่ในชุดแมตช์ ${inLooks.map((l, i) => html`${i ? ', ' : ''}<a href="/admin/looks/${l.id}">${l.name}</a>`)}</p>` : ''}</section>
<section class="card" data-money><h2>ราคา</h2>${field('price', 'ราคาขาย (บาท)', { value: p.price, attrs: 'inputmode="numeric" maxlength="8"' })}${field('compare_at', 'ราคาเต็มก่อนลด', { value: p.compare_at, required: false, hint: 'ใส่เมื่อลดราคา หน้าร้านจะขีดฆ่าราคานี้', attrs: 'inputmode="numeric" maxlength="8"' })}${field('cost', 'ต้นทุนต่อชิ้น', { value: p.cost, required: false, hint: 'ลูกค้าไม่เห็น ใช้คิดกำไรในรายงาน', attrs: 'inputmode="numeric" maxlength="8"' })}<p class="profit" data-profit role="status">${margin(saved) == null ? '' : `กำไรชิ้นละ ${baht(saved.price - saved.cost)} (${num(margin(saved))}%)`}</p></section>
${isNew ? '' : html`<section class="card card--quiet">${sold ? html`<p class="muted">สินค้านี้มีคนสั่งแล้ว จึงลบไม่ได้ ปิด “เปิดขาย” เพื่อซ่อนแทน</p>` : html`<details class="more"><summary>ลบสินค้า</summary><div class="act"><p>ลบรูป ตัวเลือก และประวัติสต็อกของสินค้านี้ กู้คืนไม่ได้</p><button class="btn btn--danger" type="submit" form="remove">${icon('trash')}ยืนยันลบ ${saved.name}</button></div></details>`}</section>`}</div></div>
<div class="savebar"><p data-dirty>${isNew ? 'บันทึกแล้วเพิ่มรูปหรือแก้ทีหลังได้' : 'แก้แล้วกดบันทึก หน้าร้านเปลี่ยนทันที'}</p><button class="btn btn--primary" type="submit">${icon('check')}บันทึกสินค้า</button></div></form>
${/* แยกฟอร์มไว้ เบราว์เซอร์จะได้ไม่เลือกสองปุ่มนี้เมื่อกด Enter ในช่องกรอก */ isNew ? '' : html`<form id="copy" method="post" action="/admin/products/${saved.id}/copy">${csrf(c)}</form>${sold ? '' : html`<form id="remove" method="post" action="/admin/products/${saved.id}/delete">${csrf(c)}</form>`}`}`, error ? 422 : 200);
  };
  get('products', '/admin/products/:id', (c) => page(c));
  post('products', '/admin/products/:id', async (c) => { try { await save(c); } catch (e) { if (!(e instanceof ShopError)) throw e; page(c, e.message); } });

  async function save(c) {
    const isNew = c.params.id === 'new', old = isNew ? null : find(c), files = await uploads(c.form, 'photos');
    const name = c.f('name', 120), slug = c.f('slug', 80).toLowerCase() || old?.slug || `item-${Date.now().toString(36)}`, link = c.f('link', 1000), credit_url = c.f('credit_url', 1000), cat = Number(c.f('category'));
    if (name.length < 2) throw new ShopError('กรอกชื่อสินค้า');
    if (!SLUG.test(slug)) throw new ShopError('ที่อยู่หน้าใช้ได้เฉพาะ a-z ตัวเลข และขีดกลาง');
    if ((link && !/^https:/.test(link)) || (link && !okSrc(link)) || (credit_url && !okSrc(credit_url))) throw new ShopError('ลิงก์ต้องขึ้นต้นด้วย https:// และไม่มีช่องว่าง');
    if (!db.get('SELECT 1 x FROM categories WHERE id = ?', cat)) throw new ShopError('เลือกหมวด');
    if (db.get('SELECT 1 x FROM products WHERE slug = ? AND id <> ?', slug, old?.id ?? 0)) throw new ShopError('ที่อยู่หน้านี้ถูกใช้แล้ว');
    const cost = int(c.f('cost'), 'ต้นทุน', { empty: 'null' }), pay = int(c.f('price'), 'ราคาขาย', { min: 1 }), full = int(c.f('compare_at'), 'ราคาเต็ม', { empty: 'null' });
    if (full != null && full <= pay) throw new ShopError('ราคาเต็มต้องมากกว่าราคาขาย ถ้าไม่ได้ลดราคาให้เว้นว่าง');
    let id = old?.id;
    try {
      db.tx(() => {
        const cols = [slug, name, cat, pay, full, cost, c.f('description', 2000), c.f('material'), c.f('care'), c.f('credit', 80), credit_url, c.f('featured') ? 1 : 0, c.f('active') ? 1 : 0];
        if (isNew) id = Number(db.run('INSERT INTO products (slug,name,category_id,price,compare_at,cost,description,material,care,credit,credit_url,featured,active,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)', ...cols, Date.now()).lastInsertRowid);
        else db.run('UPDATE products SET slug=?,name=?,category_id=?,price=?,compare_at=?,cost=?,description=?,material=?,care=?,credit=?,credit_url=?,featured=?,active=? WHERE id=?', ...cols, id);
        album(c, id, files, link); kinds(c, id, isNew);
        if (c.form.has('tags')) { db.run('DELETE FROM product_tags WHERE product_id = ?', id); for (const t of tagsOf(c.f('tags', 200))) db.run('INSERT INTO product_tags VALUES (?,?)', id, t); }
      });
    } catch (e) { if (/UNIQUE/.test(e.message)) throw new ShopError('มี SKU ซ้ำ หรือมีสีกับไซซ์ซ้ำกันในสินค้านี้'); throw e; }
    sweepMedia(db);
    c.log(isNew ? 'เพิ่มสินค้า' : 'แก้สินค้า', name, `/admin/products/${id}`); c.flash(db.get('SELECT 1 x FROM variants WHERE product_id = ?', id) ? 'บันทึกสินค้าแล้ว' : 'บันทึกแล้ว แต่ยังไม่มีสีและไซซ์ ลูกค้าจึงยังซื้อไม่ได้'); c.redirect(`/admin/products/${id}`);
  }
  // รูปหลักอยู่ใน products.image รูปเสริมอยู่ใน product_photos
  function album(c, id, files, link) {
    const p = db.get('SELECT image FROM products WHERE id = ?', id), extra = db.all('SELECT id, src FROM product_photos WHERE product_id = ? ORDER BY sort, id', id), drop = new Set(c.form.getAll('drop'));
    const now = [...(p.image ? [{ key: 'main', src: p.image }] : []), ...extra.map((x) => ({ key: String(x.id), src: x.src }))].filter((x) => !drop.has(x.key)), list = [...now, ...files.map((f) => ({ key: '', src: keep(db, f) })), ...(link ? [{ key: '', src: link }] : [])];
    if (list.length > 9) throw new ShopError('เก็บได้ไม่เกิน 9 รูปต่อสินค้า ลบรูปเก่าออกก่อน');
    const main = list.find((x) => x.key && x.key === c.f('main', 20)) || list[0], rest = [...new Set(list.filter((x) => x !== main).map((x) => x.src))];
    if ((main?.src || '') !== p.image) db.run("UPDATE products SET image = ?, position = '50% 50%', crop = '' WHERE id = ?", main?.src || '', id);
    if (rest.join('\n') !== extra.map((x) => x.src).join('\n')) { db.run('DELETE FROM product_photos WHERE product_id = ?', id); rest.forEach((src, i) => db.run('INSERT INTO product_photos (product_id,src,sort) VALUES (?,?,?)', id, src, i)); }
  }
  function kinds(c, id, isNew) {
    const vs = isNew ? [] : db.all('SELECT * FROM variants WHERE product_id = ? ORDER BY id', id);
    for (const v of vs) {
      if (!c.form.has(`v${v.id}_size`)) continue;
      const g = (n) => c.f(`v${v.id}_${n}`, 60);
      if (!g('size') || !g('color') || !g('sku')) throw new ShopError('ทุกตัวเลือกต้องมีสี ไซซ์ และ SKU');
      // ยอดสต็อกแก้ที่หน้าสต็อกเท่านั้น ถ้าบันทึกจากหน้านี้ด้วย ยอดที่ลูกค้าเพิ่งสั่งไปจะถูกเขียนทับ
      db.run('UPDATE variants SET size=?,color=?,hex=?,sku=?,active=? WHERE id=?', g('size'), g('color'), hexOf(g('hex')), g('sku'), g('active') ? 1 : 0, v.id);
    }
    const now = db.all('SELECT size, color, hex FROM variants WHERE product_id = ? ORDER BY id', id), uniq = (list, by) => [...new Map(list.map((x) => [by(x), x])).values()];
    let sizes = uniq(c.f('sizes', 200).split(/[,،、]/).map((s) => s.trim().slice(0, 20)).filter(Boolean), (s) => s.toLowerCase()), colors = uniq([1, 2, 3, 4].map((n) => ({ color: c.f(`color${n}`, 40), hex: hexOf(c.f(`hex${n}`, 7)) })).filter((x) => x.color), (x) => x.color);
    if (!sizes.length && !colors.length) return;
    // เพิ่มแค่ไซซ์หรือแค่สี ให้จับคู่กับของเดิม
    if (!sizes.length) sizes = uniq(now.map((v) => v.size), (s) => s); if (!colors.length) colors = uniq(now.map(({ color, hex }) => ({ color, hex })), (x) => x.color);
    if (!sizes.length || !colors.length) throw new ShopError('ใส่ทั้งไซซ์และชื่อสีอย่างน้อยอย่างละหนึ่ง');
    if (sizes.length * colors.length > 60) throw new ShopError('สร้างได้ครั้งละไม่เกิน 60 ตัวเลือก');
    const first = int(c.f('first'), 'สต็อกเริ่มต้น', { empty: 0, max: 1e5 }), have = new Set(now.map((v) => `${v.size}|${v.color}`)); let k = now.length;
    for (const { color, hex } of colors) for (const size of sizes) {
      if (have.has(`${size}|${color}`)) continue;
      let sku; do sku = `P${String(id).padStart(3, '0')}-${String((k += 1)).padStart(3, '0')}`; while (db.get('SELECT 1 x FROM variants WHERE sku = ?', sku));
      const v = Number(db.run('INSERT INTO variants (product_id,size,color,hex,sku) VALUES (?,?,?,?,?)', id, size, color, hex, sku).lastInsertRowid);
      moveStock(db, v, first, 'open', { userId: c.user.id });
    }
  }
  post('products', '/admin/products/:id/copy', (c) => {
    const p = find(c);
    const id = db.tx(() => {
      let slug = `${p.slug}-copy`.slice(0, 74), n = 1; while (db.get('SELECT 1 x FROM products WHERE slug = ?', n > 1 ? `${slug}-${n}` : slug)) n += 1; if (n > 1) slug += `-${n}`;
      const id = Number(db.run('INSERT INTO products (slug,name,category_id,price,compare_at,cost,description,material,care,image,position,crop,credit,credit_url,featured,active,created_at) SELECT ?, name || \' (สำเนา)\', category_id,price,compare_at,cost,description,material,care,image,position,crop,credit,credit_url,0,0,? FROM products WHERE id = ?', slug, Date.now(), p.id).lastInsertRowid);
      db.run('INSERT INTO product_photos (product_id,src,sort) SELECT ?, src, sort FROM product_photos WHERE product_id = ?', id, p.id); db.run('INSERT INTO product_tags SELECT ?, tag FROM product_tags WHERE product_id = ?', id, p.id);
      db.all('SELECT * FROM variants WHERE product_id = ? ORDER BY id', p.id).forEach((v, i) => { let k = i + 1, sku; do sku = `P${String(id).padStart(3, '0')}-${String(k++).padStart(3, '0')}`; while (db.get('SELECT 1 x FROM variants WHERE sku = ?', sku)); db.run('INSERT INTO variants (product_id,size,color,hex,sku,active) VALUES (?,?,?,?,?,?)', id, v.size, v.color, v.hex, sku, v.active); });
      return id;
    });
    c.log('ทำสำเนาสินค้า', p.name, `/admin/products/${id}`); c.flash('ทำสำเนาแล้ว ยังซ่อนจากหน้าร้านและสต็อกเป็น 0 แก้ให้เรียบร้อยแล้วค่อยเปิดขาย'); c.redirect(`/admin/products/${id}`);
  });
  post('products', '/admin/products/:id/delete', (c) => {
    const p = find(c); if (db.get('SELECT 1 x FROM order_items WHERE product_id = ?', p.id)) throw new ShopError('สินค้านี้มีคนสั่งแล้ว ลบไม่ได้ ซ่อนจากหน้าร้านแทน');
    db.run('DELETE FROM products WHERE id = ?', p.id); sweepMedia(db); c.log('ลบสินค้า', p.name); c.flash(`ลบ ${p.name} แล้ว`); c.redirect('/admin/products');
  });
}
