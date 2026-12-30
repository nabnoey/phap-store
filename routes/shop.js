import { html, raw, baht, num, date } from '../lib/html.js';
import { HttpError, safePath } from '../lib/http.js';
import { csrf, photo, price, card, img, pager, phrases, sizeName, swatch } from '../views/layout.js';
import { icon } from '../views/icons.js';
import { addToCart, setQty, getCart, couponProblem, ShopError, shipping, openMethods, MAX_QTY } from '../lib/store.js';
import { photos } from '../seed.js';

export const COLS = 'p.*, (SELECT COALESCE(SUM(stock),0) FROM variants v WHERE v.product_id = p.id AND v.active = 1) stock, (SELECT GROUP_CONCAT(v.hex) FROM variants v WHERE v.product_id = p.id AND v.active = 1) hexes';
export const credit = (list) => [...new Map(list.filter((p) => p.credit_url).map((p) => [p.credit_url, { text: p.credit, url: p.credit_url }])).values()];
export function buyForm(c, p, variants) {
  const colors = [...new Map(variants.map((v) => [v.color, v])).values()], sizes = [...new Set(variants.map((v) => v.size))];
  const first = variants.find((v) => v.stock > 0) || variants[0];
  if (!first) return html`<p>สินค้านี้ยังไม่เปิดขาย</p>`;
  const max = Math.min(MAX_QTY, Math.max(1, ...variants.map((v) => v.stock)));
  return html`<form class="buy" method="post" action="/cart/add" data-buy data-variants="${JSON.stringify(variants.map((v) => [v.size, v.color, v.stock]))}">${csrf(c)}<input type="hidden" name="product" value="${p.id}">
    <fieldset class="seg"><legend>สี</legend>${colors.map((v, i) => html`<input type="radio" name="color" id="c${p.id}-${i}" value="${v.color}" ${v.color === first.color ? 'checked' : ''}><label for="c${p.id}-${i}">${swatch(v.hex)}${v.color}</label>`)}</fieldset>
    <fieldset class="seg"><legend>ไซซ์</legend>${sizes.map((s, i) => html`<input type="radio" name="size" id="s${p.id}-${i}" value="${s}" ${s === first.size ? 'checked' : ''}><label for="s${p.id}-${i}">${s}</label>`)}</fieldset>
    <div class="buy__row"><div class="field field--qty"><label for="q${p.id}">จำนวน</label><select id="q${p.id}" name="qty">${Array.from({ length: max }, (_, i) => html`<option>${i + 1}</option>`)}</select></div><button class="btn btn--primary" type="submit">${icon('orders')}ใส่ตะกร้า</button></div>
    <p class="buy__stock" data-stock aria-live="polite">${first.stock ? `มีของ ${num(first.stock)} ชิ้น` : 'ไซซ์และสีนี้หมด'}</p></form>`;
}
const variantsOf = (db, id) => db.all('SELECT * FROM variants WHERE product_id = ? AND active = 1 ORDER BY id', id);

export default function (r, db) {
  r.get('/', (c) => {
    const s = c.cfg, ship = shipping(db);
    // รูปประจำหมวดคือสินค้าแนะนำตัวแรกของหมวดนั้น
    const tiles = db.all(`SELECT k.slug, k.name, p.id, p.image, p.position, p.crop, p.credit, p.credit_url FROM categories k JOIN products p ON p.id = (SELECT x.id FROM products x WHERE x.category_id = k.id AND x.active = 1 AND x.image <> '' ORDER BY x.featured DESC, x.created_at DESC, x.id LIMIT 1) ORDER BY k.sort, k.id`);
    const look = s.look.split(',').map((slug) => db.get(`SELECT ${COLS} FROM products p WHERE slug = ? AND active = 1`, slug.trim())).filter(Boolean);
    // ตัวที่โชว์ในรูปหมวดหรือในชุดแล้ว ไม่ต้องขึ้นซ้ำในรายการ
    const shown = [...tiles, ...look].map((p) => p.id), pick = (skip) => db.all(`SELECT ${COLS} FROM products p WHERE active = 1 AND id NOT IN (${skip.map(() => '?').join(',') || '0'}) ORDER BY featured DESC, created_at DESC, id LIMIT 10`, ...skip);
    const others = pick(shown), fresh = others.length >= 5 ? others : pick([]);
    const h = photos.hero, hero = s.hero_image || h.src;
    c.render({ bodyClass: 'home', credits: [...(s.hero_image ? [] : [{ text: h.by, url: h.page }]), ...credit([...fresh, ...tiles, ...look])] }, html`
<section class="hero"><div class="hero__text"><h1>${s.hero_title.split('\n').map((t, i) => html`${i ? raw('<br>') : ''}${t}`)}</h1><p class="lead">${phrases(s.hero_lead)}</p><p class="actions"><a class="btn btn--primary" href="/shop?sort=new">ดูของมาใหม่</a><a class="btn" href="#cats">เลือกตามหมวด</a></p></div>
  <div class="hero__photo" data-slot="hero"><img src="${img(hero, 1400)}" ${hero.includes('{w}') ? html`srcset="${[700, 1000, 1400, 2000].map((w) => `${img(hero, w)} ${w}w`).join(', ')}" sizes="(min-width: 60rem) 56vw, 100vw"` : ''} width="1400" height="1000" alt="${s.hero_image ? '' : 'หมวกสานคาดริบบิ้นวางบนผ้าปูปิกนิกลายตารางแดง'}" fetchpriority="high"></div></section>
<section class="sec" id="cats"><div class="container"><h2 class="visually-hidden">เลือกตามหมวด</h2><ul class="arches">${tiles.map((k) => html`<li><a href="/shop?category=${encodeURIComponent(k.slug)}">${photo({ ...k, name: '' }, { sizes: '(min-width: 60rem) 13vw, 40vw', alt: '' })}<span>${k.name}</span></a></li>`)}</ul></div></section>
<section class="sec"><div class="container"><div class="split-head"><h2>น่ารักทั้งตู้ เลือกตัวไหนก่อนดี</h2><a href="/shop">ดูสินค้าทั้งหมด</a></div><ul class="grid">${fresh.map((p) => html`<li>${card(c, p)}</li>`)}</ul></div></section>
${look.length > 1 ? html`<section class="look"><div class="container look__in"><div><h2>${s.look_title}</h2><p class="lead">${num(look.length)} ชิ้นนี้ใส่ด้วยกันได้เลย<br>ทั้งชุด ${baht(look.reduce((a, p) => a + p.price, 0))}</p></div><ul class="look__list">${look.map((p) => html`<li><a href="/p/${p.slug}">${photo(p, { sizes: '112px', alt: '' })}<span class="look__name">${p.name}</span><span class="num">${p.stock ? baht(p.price) : 'หมด'}</span></a></li>`)}</ul></div></section>` : ''}
<section class="sec sec--last"><div class="container know"><h2>รู้ไว้ก่อนกดสั่ง</h2><dl class="rows"><div><dt>ค่าส่ง</dt><dd>${baht(ship.standard.price)}${s.free_from ? ` ส่งฟรีเมื่อครบ ${baht(s.free_from)}` : ''}</dd></div><div><dt>ได้ของเมื่อไร</dt><dd>${ship.standard.eta} รีบใช้เลือก${ship.express.name}ได้</dd></div><div><dt>จ่ายยังไง</dt><dd>${Object.values(openMethods(db)).join(', ')}</dd></div><div><dt>ใส่ไม่ได้</dt><dd>${s.return_days ? `ขอคืนได้ใน ${num(s.return_days)} วันหลังรับของ` : 'ดูตารางไซซ์ก่อนสั่ง ร้านไม่รับคืนสินค้า'}</dd></div></dl></div></section>`);
  });

  r.get('/shop', (c) => {
    const g = (k) => (c.query.get(k) || '').trim().slice(0, 80);
    const q = { category: g('category'), q: g('q'), min: g('min'), max: g('max'), sort: g('sort'), stock: g('stock') };
    const many = (k) => [...new Set(c.query.getAll(k).map((v) => v.trim().slice(0, 80)).filter(Boolean))].slice(0, 30);
    const sizes = many('size'), colors = many('color');
    for (const k of ['min', 'max']) if (!/^\d{1,7}$/.test(q[k])) q[k] = '';
    if (q.min && q.max && Number(q.min) > Number(q.max)) [q.min, q.max] = [q.max, q.min];
    const where = ['p.active = 1'], args = [];
    if (q.category) { where.push('c.slug = ?'); args.push(q.category); }
    if (q.q) { const like = `%${q.q.replace(/[\\%_]/g, '\\$&')}%`; where.push("(p.name LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\' OR p.material LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\')"); args.push(like, like, like, like); }
    const oneOf = (col, vs) => vs.length ? ` AND v.${col} IN (${vs.map(() => '?').join(',')})` : '';
    if (sizes.length || colors.length || q.stock) { where.push(`EXISTS (SELECT 1 FROM variants v WHERE v.product_id = p.id AND v.active = 1${oneOf('size', sizes)}${oneOf('color', colors)}${q.stock ? ' AND v.stock > 0' : ''})`); args.push(...sizes, ...colors); }
    for (const [k, op] of [['min', '>='], ['max', '<=']]) if (q[k]) { where.push(`p.price ${op} ?`); args.push(Number(q[k])); }
    const from = `FROM products p JOIN categories c ON c.id = p.category_id WHERE ${where.join(' AND ')}`;
    const order = { new: 'p.created_at DESC', low: 'p.price, p.id', high: 'p.price DESC, p.id' }[q.sort] || 'p.featured DESC, p.created_at DESC';
    const total = db.get(`SELECT COUNT(*) n ${from}`, ...args).n, per = 20, pages = Math.max(1, Math.ceil(total / per));
    const at = Math.min(pages, Math.max(1, Number.parseInt(g('page'), 10) || 1));
    const items = db.all(`SELECT ${COLS} ${from} ORDER BY ${order} LIMIT ? OFFSET ?`, ...args, per, (at - 1) * per);
    const cat = db.get('SELECT name FROM categories WHERE slug = ?', q.category);
    const scope = "FROM variants v JOIN products p ON p.id = v.product_id JOIN categories c ON c.id = p.category_id WHERE v.active = 1 AND p.active = 1 AND (? = '' OR c.slug = ?)";
    const allSizes = db.all(`SELECT v.size v ${scope} GROUP BY v.size ORDER BY v.size GLOB '[0-9]*', CAST(v.size AS INTEGER), MIN(v.id)`, q.category, q.category);
    const allColors = db.all(`SELECT v.color v, MIN(v.hex) hex ${scope} GROUP BY v.color ORDER BY v.color`, q.category, q.category);
    // ลิงก์ที่คงตัวกรองเดิมไว้ แล้วเปลี่ยนเฉพาะค่าที่ส่งเข้ามา
    const link = (over = {}) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ ...q, size: sizes, color: colors, ...over })) for (const x of [v].flat()) if (x) u.append(k, x); return `/shop${u.size ? `?${u}` : ''}`; };
    const range = (min, max) => min && max ? `${baht(min)} ถึง ${baht(max)}` : min ? `${baht(min)} ขึ้นไป` : `ไม่เกิน ${baht(max)}`;
    const chips = [
      ...(q.q ? [[`“${q.q}”`, { q: '' }]] : []),
      ...sizes.map((v) => [sizeName(v), { size: sizes.filter((x) => x !== v) }]),
      ...colors.map((v) => [v, { color: colors.filter((x) => x !== v) }]),
      ...(q.min || q.max ? [[range(q.min, q.max), { min: '', max: '' }]] : []),
    ];
    const SORTS = [['', 'แนะนำ'], ['new', 'มาใหม่'], ['low', 'ราคาต่ำไปสูง'], ['high', 'ราคาสูงไปต่ำ']];
    const sortName = (SORTS.find(([v]) => v === q.sort) || SORTS[0])[1];
    const drop = (key, text, on, body, cls = '') => html`<details class="drop ${cls}" name="filter"><summary class="drop__btn"><span data-live="b-${key}"><span class="${on ? 'is-on' : ''}">${text}</span></span></summary><div class="drop__panel">${body}</div></details>`;
    const go = (key) => html`<button class="btn btn--primary btn--wide" type="submit"><span class="no-js">ใช้ตัวกรอง</span><span class="with-js" data-live="go-${key}">${total ? `ดู ${num(total)} แบบ` : 'ไม่มีแบบที่ตรง'}</span></button>`;
    const picks = (key, legend, rows, sel, face) => html`<fieldset class="seg"><legend>${legend}</legend>${rows.map((x, i) => html`<input type="checkbox" id="${key}-${i}" name="${key}" value="${x.v}" ${sel.includes(x.v) ? 'checked' : ''}><label for="${key}-${i}">${face(x)}</label>`)}</fieldset>${go(key)}`;
    const menu = (key, rows) => html`<ul class="drop__list" data-live="l-${key}">${rows.map(([text, href, on]) => html`<li><a href="${href}" ${on ? raw('aria-current="true"') : ''}>${text}</a></li>`)}</ul>`;
    const label = (name, sel) => sel.length === 0 ? name : sel.length === 1 ? `${name} ${sel[0].replace(/^ไซซ์ /, '')}` : `${name} (${num(sel.length)})`;
    const title = q.q ? `ผลค้นหา “${q.q}”` : cat?.name || 'สินค้าทั้งหมด';
    c.render({ title: q.q ? `ค้นหา ${q.q}` : cat?.name || 'สินค้าทั้งหมด', credits: credit(items) }, html`<div class="container page page--list">
<div class="split-head"><h1 class="page-head" data-live="title">${title}</h1><p class="muted" role="status" data-live="count">${num(total)} แบบ</p></div>
<form class="filters" method="get" action="/shop" autocomplete="off" data-filters>${q.category ? html`<input type="hidden" name="category" value="${q.category}">` : ''}${q.sort ? html`<input type="hidden" name="sort" value="${q.sort}">` : ''}
  <div class="filters__search"><label class="visually-hidden" for="q">ค้นหาสินค้า</label><input id="q" name="q" type="search" value="${q.q}" placeholder="ค้นหา เช่น โบว์ ยีนส์ สีเซจ"></div>
  ${drop('size', label('ไซซ์', sizes), sizes.length, picks('size', 'เลือกได้หลายไซซ์', allSizes, sizes, (x) => x.v))}
  ${drop('color', label('สี', colors), colors.length, picks('color', 'เลือกได้หลายสี', allColors, colors, (x) => html`${swatch(x.hex)}${x.v}`), 'drop--wide')}
  ${drop('price', q.min || q.max ? range(q.min, q.max) : 'ราคา', q.min || q.max, html`${menu('price', [['ทุกราคา', '', ''], ...[['', '300'], ['300', '600'], ['600', '']].map(([a, b]) => [range(a, b), a, b])].map(([t, a, b]) => [t, link({ min: a, max: b }), q.min === a && q.max === b]))}
  <div class="drop__range"><div class="field"><label for="min">ต่ำสุด (บาท)</label><input id="min" name="min" inputmode="numeric" pattern="[0-9]*" maxlength="7" value="${q.min}"></div><div class="field"><label for="max">สูงสุด (บาท)</label><input id="max" name="max" inputmode="numeric" pattern="[0-9]*" maxlength="7" value="${q.max}"></div></div>${go('price')}`)}
  <span class="filters__stock"><input type="checkbox" id="stock" name="stock" value="1" ${q.stock ? 'checked' : ''}><label for="stock">มีของเท่านั้น</label></span>
  ${drop('sort', html`<span class="drop__pre">เรียง: </span>${sortName}`, false, menu('sort', SORTS.map(([v, n]) => [n, link({ sort: v }), v === q.sort || (!v && sortName === n)])), 'drop--end')}
  <button class="btn no-js" type="submit">ค้นหา</button></form>
<div data-live="chips">${chips.length ? html`<ul class="chips" aria-label="ตัวกรองที่ใช้อยู่">${chips.map(([t, over]) => html`<li><a class="chip" href="${link(over)}" aria-label="เอาตัวกรอง ${t} ออก">${t}<span aria-hidden="true">×</span></a></li>`)}<li><a class="chips__clear" href="/shop${q.category ? `?category=${encodeURIComponent(q.category)}` : ''}">ล้างทั้งหมด</a></li></ul>` : ''}</div>
<div class="results" data-live="results">${items.length ? html`<ul class="grid">${items.map((p) => html`<li>${card(c, p)}</li>`)}</ul>${pager(c, at, pages)}` : html`<div class="empty"><h2>ไม่มีสินค้าที่ตรงกับตัวกรองนี้</h2><p>ลองลดเงื่อนไข หรือดูสินค้าทั้งหมด</p><a class="btn" href="/shop">ดูสินค้าทั้งหมด</a></div>`}</div></div>`);
  });

  const find = (slug) => { const p = db.get(`SELECT ${COLS}, c.name cat, c.slug cat_slug FROM products p JOIN categories c ON c.id = p.category_id WHERE p.slug = ? AND p.active = 1`, slug); if (!p) throw new HttpError(404, 'ไม่พบสินค้านี้ หรือไม่ได้ขายแล้ว'); return p; };
  const canReview = (c, p) => c.user && db.get("SELECT 1 x FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.user_id = ? AND i.product_id = ? AND o.status = 'delivered'", c.user.id, p.id);

  r.get('/p/:slug', (c) => {
    const p = find(c.params.slug), variants = variantsOf(db, p.id);
    const liked = c.user && db.get('SELECT 1 x FROM wishlist WHERE user_id = ? AND product_id = ?', c.user.id, p.id);
    const reviews = db.all('SELECT r.*, u.name FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.product_id = ? AND r.hidden = 0 ORDER BY r.created_at DESC LIMIT 20', p.id);
    const avg = db.get('SELECT AVG(rating) a, COUNT(*) n FROM reviews WHERE product_id = ? AND hidden = 0', p.id);
    const mine = c.user && db.get('SELECT * FROM reviews WHERE product_id = ? AND user_id = ?', p.id, c.user.id);
    const more = db.all('SELECT src FROM product_photos WHERE product_id = ? ORDER BY sort, id', p.id);
    // ใส่คู่กัน: หยิบจากหมวดอื่น หมวดละหนึ่งชิ้น
    const pairs = db.all(`SELECT * FROM (SELECT ${COLS}, ROW_NUMBER() OVER (PARTITION BY p.category_id ORDER BY p.featured DESC, (p.id * 7 + ?) % 11, p.id) rank FROM products p WHERE p.active = 1 AND p.category_id <> ?) WHERE rank = 1 LIMIT 5`, p.id, p.category_id);
    const related = pairs.length ? pairs : db.all(`SELECT ${COLS} FROM products p WHERE active = 1 AND id <> ? ORDER BY featured DESC, id LIMIT 5`, p.id);
    const s = c.cfg, ship = shipping(db);
    c.render({ title: p.name, description: p.description, credits: credit([p, ...related]) }, html`<div class="container page">
<nav class="crumbs" aria-label="ตำแหน่ง"><a href="/shop">สินค้าทั้งหมด</a><a href="/shop?category=${encodeURIComponent(p.cat_slug)}">${p.cat}</a></nav>
<div class="product"><figure class="product__fig">${photo(p, { sizes: '(min-width: 60rem) 45vw, 100vw', eager: true })}${more.length ? html`<div class="product__more">${more.map((x, i) => photo({ image: x.src, name: `${p.name} รูปที่ ${i + 2}` }, { sizes: '(min-width: 60rem) 22vw, 50vw' }))}</div>` : ''}${new Set(variants.map((v) => v.color)).size > 1 && !more.length ? html`<figcaption>รูปนี้ใช้แทนทุกสีในรุ่นเดียวกัน</figcaption>` : ''}</figure>
<div class="product__info"><h1 class="product__name">${p.name}</h1><p class="product__price">${price(p)}</p>${avg.n ? html`<p><a href="#reviews">${avg.a.toFixed(1)} เต็ม 5 จาก ${num(avg.n)} รีวิว</a></p>` : ''}<p class="product__desc">${p.description}</p>${buyForm(c, p, variants)}
<form method="post" action="/wishlist/${p.id}">${csrf(c)}<input type="hidden" name="back" value="/p/${p.slug}"><button class="link link--icon ${liked ? 'is-on' : ''}" type="submit">${icon('heart')}${liked ? 'อยู่ในรายการที่ชอบแล้ว กดเพื่อเอาออก' : 'เก็บไว้ในรายการที่ชอบ'}</button></form>
<dl class="rows rows--small">${p.material ? html`<div><dt>เนื้อผ้า</dt><dd>${p.material}</dd></div>` : ''}${p.care ? html`<div><dt>การดูแล</dt><dd>${p.care}</dd></div>` : ''}<div><dt>การจัดส่ง</dt><dd>${ship.standard.eta}${s.free_from ? ` ส่งฟรีเมื่อครบ ${baht(s.free_from)}` : ''}</dd></div><div><dt>เทียบขนาด</dt><dd><a href="/help#sizes">เปิดตารางไซซ์</a></dd></div></dl></div></div>
<section class="reviews" id="reviews"><h2 class="sub-head">รีวิวจากผู้ซื้อ</h2><div class="reviews__body">${avg.n ? html`<ul>${reviews.map((v) => html`<li><p><b>${v.rating} จาก 5</b> ${v.name.split(' ')[0]} <time class="muted">${date(v.created_at)}</time></p><p>${v.body}</p>${v.reply ? html`<p class="reviews__reply"><b>${s.name}ตอบ</b> ${v.reply}</p>` : ''}</li>`)}</ul>` : html`<p>ยังไม่มีรีวิว ผู้ที่ได้รับสินค้าแล้วเขียนรีวิวแรกได้จากหน้านี้</p>`}
${canReview(c, p) ? html`<form class="form" method="post" action="/p/${p.slug}/review">${csrf(c)}<div class="field field--short"><label for="rating">คะแนน</label><select id="rating" name="rating">${[5, 4, 3, 2, 1].map((n) => html`<option ${mine?.rating === n ? 'selected' : ''}>${n}</option>`)}</select></div><div class="field"><label for="body">รีวิวของคุณ</label><textarea id="body" name="body" rows="3" required minlength="5" maxlength="1000">${mine?.body || ''}</textarea></div><button class="btn" type="submit">${mine ? 'แก้ไขรีวิว' : 'ส่งรีวิว'}</button></form>` : ''}</div></section>
<section class="related"><h2 class="sub-head">ใส่คู่กันได้</h2><ul class="grid">${related.map((x) => html`<li>${card(c, x)}</li>`)}</ul></section></div>`);
  });

  r.post('/p/:slug/review', (c) => {
    const p = find(c.params.slug), rating = Number(c.f('rating')), body = c.f('body', 1000);
    if (!canReview(c, p)) throw new HttpError(403, 'เขียนรีวิวได้หลังจากได้รับสินค้าแล้ว');
    if (![1, 2, 3, 4, 5].includes(rating) || body.length < 5) throw new ShopError('ให้คะแนนและเขียนรีวิวอย่างน้อย 5 ตัวอักษร');
    db.run('INSERT INTO reviews (product_id,user_id,rating,body,created_at) VALUES (?,?,?,?,?) ON CONFLICT (product_id,user_id) DO UPDATE SET rating = excluded.rating, body = excluded.body', p.id, c.user.id, rating, body, Date.now());
    c.flash('บันทึกรีวิวแล้ว'); c.redirect(`/p/${p.slug}`);
  });

  r.post('/wishlist/:id', (c) => {
    if (!c.user) { c.flash('เข้าสู่ระบบก่อนเก็บรายการที่ชอบ', 'error'); return c.redirect(`/login?next=${encodeURIComponent(safePath(c.f('back')))}`); }
    const id = Number(c.params.id);
    if (!db.get('SELECT 1 x FROM products WHERE id = ?', id)) throw new HttpError(404, 'ไม่พบสินค้า');
    if (!db.run('DELETE FROM wishlist WHERE user_id = ? AND product_id = ?', c.user.id, id).changes) db.run('INSERT INTO wishlist VALUES (?,?,?)', c.user.id, id, Date.now());
    c.redirect(safePath(c.f('back'), '/account/wishlist'));
  });

  r.post('/cart/add', (c) => {
    const v = db.get('SELECT id FROM variants WHERE product_id = ? AND size = ? AND color = ? AND active = 1', Number(c.f('product')) || 0, c.f('size'), c.f('color'));
    if (!v) throw new ShopError('เลือกไซซ์และสีก่อน');
    addToCart(db, c.session.cart_id, v.id, Number(c.f('qty')));
    c.redirect('/cart');
  });
  r.post('/cart/update', (c) => { setQty(db, c.session.cart_id, Number(c.f('variant')) || 0, Number(c.f('qty'))); c.redirect('/cart'); });
  r.post('/cart/coupon', (c) => {
    const code = c.f('code', 40).toUpperCase();
    if (code) { const p = couponProblem(db.get('SELECT * FROM coupons WHERE code = ?', code), getCart(db, c.session.cart_id).subtotal); if (p) throw new ShopError(p); }
    db.run('UPDATE carts SET coupon = ? WHERE id = ?', code || null, c.session.cart_id);
    c.redirect(safePath(c.f('back'), '/cart'));
  });

  r.get('/cart', (c) => {
    const k = getCart(db, c.session.cart_id);
    if (!k.lines.length) return c.render({ title: 'ตะกร้า' }, html`<div class="container notice"><h1 class="page-head">ตะกร้ายังว่าง</h1><p class="lead">หยิบตัวที่ชอบใส่ไว้ แล้วกลับมาสั่งซื้อที่นี่</p><p><a class="btn btn--primary" href="/shop">ดูสินค้าทั้งหมด</a></p></div>`);
    c.render({ title: 'ตะกร้า', credits: credit(db.all('SELECT p.* FROM products p JOIN variants v ON v.product_id = p.id JOIN cart_items ci ON ci.variant_id = v.id WHERE ci.cart_id = ?', c.session.cart_id)) }, html`<div class="container page"><h1 class="page-head">ตะกร้า</h1><div class="two">
<ul class="lines">${k.lines.map((l) => html`<li>${photo(l, { sizes: '110px', cls: 'photo--line', alt: '' })}<div class="lines__what"><h2 class="lines__name"><a href="/p/${l.slug}">${l.name}</a></h2><p class="muted">${l.color}, ${sizeName(l.size)}</p>${l.problem ? html`<p class="field__error">${l.problem}</p>` : ''}</div>
<form class="lines__qty" method="post" action="/cart/update" data-autosubmit>${csrf(c)}<input type="hidden" name="variant" value="${l.variant_id}"><label class="visually-hidden" for="n${l.variant_id}">จำนวน ${l.name}</label><select id="n${l.variant_id}" name="qty">${Array.from({ length: Math.max(l.qty, Math.min(MAX_QTY, l.stock)) }, (_, i) => html`<option ${i + 1 === l.qty ? 'selected' : ''}>${i + 1}</option>`)}</select><button class="btn btn--small" type="submit">ปรับ</button></form>
<p class="lines__total num">${baht(l.total)}</p><form class="lines__del" method="post" action="/cart/update">${csrf(c)}<input type="hidden" name="variant" value="${l.variant_id}"><input type="hidden" name="qty" value="0"><button class="link" type="submit" aria-label="เอา ${l.name} ออก">เอาออก</button></form></li>`)}</ul>
<aside class="sum">${k.toFree ? html`<div class="tofree"><p>อีก ${baht(k.toFree)} ได้ส่งฟรี</p><progress max="${c.cfg.free_from}" value="${c.cfg.free_from - k.toFree}" aria-label="ยอดสะสมไปถึงส่งฟรี"></progress></div>` : ''}${summary(k)}${couponForm(c, k, '/cart')}<a class="btn btn--primary btn--wide" href="/checkout" ${k.blocked || !c.cfg.open ? raw('aria-disabled="true"') : ''}>ไปชำระเงิน</a>${c.cfg.open ? '' : html`<p class="alert">${c.cfg.closed_note}</p>`}</aside></div></div>`);
  });

  r.get('/help', (c) => {
    const s = c.cfg, size = (head, rows) => html`<div class="scroll"><table class="facts"><thead><tr>${head.map((h, i) => html`<th ${i ? raw('class="num"') : ''}>${h}</th>`)}</tr></thead><tbody>${rows.map((x) => html`<tr><th scope="row">${x[0]}</th>${x.slice(1).map((y) => html`<td class="num">${y}</td>`)}</tr>`)}</tbody></table></div>`;
    c.render({ title: 'ช่วยเหลือ' }, html`<div class="container page help"><h1 class="page-head">ช่วยเหลือ</h1>
<section id="shipping"><h2 class="sub-head">การจัดส่ง</h2><div><table class="facts"><tbody>${Object.values(shipping(db)).map((x) => html`<tr><th scope="row">${x.name}</th><td>${x.eta}</td><td class="num">${baht(x.price)}</td></tr>`)}</tbody></table>${s.free_from ? html`<p>ส่งธรรมดาฟรีเมื่อยอดหลังหักส่วนลดครบ ${baht(s.free_from)}</p>` : ''}</div></section>
<section id="sizes"><h2 class="sub-head">ตารางไซซ์</h2><div class="prose"><p>ขนาดโดยประมาณ วัดเป็นเซนติเมตร ถ้าอยู่ระหว่างสองไซซ์ ให้เลือกตัวที่ใหญ่กว่า</p>${size(['เสื้อผ้า', 'รอบอก', 'รอบเอว', 'รอบสะโพก'], [['S', '80 ถึง 85', '62 ถึง 67', '86 ถึง 91'], ['M', '86 ถึง 91', '68 ถึง 73', '92 ถึง 97'], ['L', '92 ถึง 98', '74 ถึง 80', '98 ถึง 103'], ['XL', '99 ถึง 105', '81 ถึง 87', '104 ถึง 110']])}${size(['รองเท้า', 'ความยาวเท้า'], [['36', '22.5'], ['37', '23'], ['38', '23.5'], ['39', '24.5'], ['40', '25']])}</div></section>
<section id="payment"><h2 class="sub-head">การชำระเงิน</h2><div class="prose"><p>${Object.values(openMethods(db)).join(', ')}</p><p>ร้านนี้เป็นเดโม ทุกวิธีชำระเป็นการจำลอง ไม่มีเงินจริงเคลื่อนไหว อย่ากรอกเลขบัตรจริง</p><p>ออเดอร์ที่ยังไม่ชำระภายใน ${num(s.pay_hours)} ชั่วโมงจะถูกยกเลิก และสินค้ากลับเข้าสต็อก</p></div></section>
<section id="returns"><h2 class="sub-head">การคืนสินค้า</h2><div class="prose">${s.return_days ? html`<p>ขอคืนได้ภายใน ${num(s.return_days)} วันหลังได้รับของ เปิดหน้าออเดอร์ของคุณแล้วกด “ขอคืนสินค้า” เลือกชิ้นที่จะคืนและบอกเหตุผล</p><p>ร้านจะตอบกลับในหน้าเดียวกัน เมื่อของกลับถึงร้านและตรวจแล้ว จะคืนเงินให้ตามยอดที่จ่ายจริง</p>` : html`<p>ร้านไม่รับคืนสินค้า ถ้าได้ของชำรุดหรือไม่ตรงที่สั่ง ติดต่อร้านได้ที่ ${s.phone}</p>`}</div></section></div>`);
  });
}

export const summary = (k) => html`<h2 class="sum__head">สรุปยอด</h2><dl class="sum__rows"><div><dt>สินค้า ${num(k.count)} ชิ้น</dt><dd>${baht(k.subtotal)}</dd></div>${k.discount ? html`<div><dt>ส่วนลด ${k.code}</dt><dd>-${baht(k.discount)}</dd></div>` : ''}<div><dt>ค่าส่ง</dt><dd data-ship>${k.shipping ? baht(k.shipping) : 'ฟรี'}</dd></div><div class="sum__total"><dt>รวม</dt><dd data-total>${baht(k.total)}</dd></div></dl>`;
export const couponForm = (c, k, back) => html`<form class="coupon" method="post" action="/cart/coupon">${csrf(c)}<input type="hidden" name="back" value="${back}">${k.code ? html`<p>ใช้โค้ด ${k.code} <button class="link" type="submit" name="code" value="">เอาโค้ดออก</button></p>${k.couponError ? html`<p class="field__error">${k.couponError}</p>` : ''}` : html`<label for="code">โค้ดส่วนลด</label><div class="coupon__row"><input id="code" name="code" autocomplete="off" required maxlength="40"><button class="btn" type="submit">ใช้โค้ด</button></div>`}</form>`;
