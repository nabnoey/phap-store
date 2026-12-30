// หน้าสินค้า: รูปเลื่อนได้ ราคาพร้อมเวลาดีล เลือกสีไซซ์ ความพอดีจากรีวิว และของที่ใส่คู่กัน
import { html, raw, baht, num, date } from '../../lib/html.js';
import { HttpError, safePath } from '../../lib/http.js';
import { COLS, credit, FITS } from '../../lib/catalog.js';
import { ShopError, shipping, openMethods, MAX_QTY } from '../../lib/store.js';
import { csrf, card, offOf, photo, price, rankOf, sizeName, stars, swatch } from '../../views/layout.js';
import { looksWith } from '../../lib/looks.js';
import { strip } from '../../views/looks.js';
import { codesBox } from '../../views/coupons.js';
import { icon } from '../../views/icons.js';
import { timer } from './home.js';
import { sizeButton, sizeSheet } from '../../views/sizes.js';

const variantsOf = (db, id) => db.all('SELECT * FROM variants WHERE product_id = ? AND active = 1 ORDER BY id', id);
// ask = หน้าต่างที่ถามเมื่อลดจากชิ้นสุดท้าย ใช้ในตะกร้า
export const stepper = (name, value, max, label, id, ask = '') => html`<div class="step" data-step ${ask ? html`data-ask="${ask}"` : ''}><button type="button" class="with-js" data-by="-1" aria-label="ลดจำนวน">${icon('minus')}</button><input id="${id}" name="${name}" type="number" min="1" max="${max}" value="${value}" inputmode="numeric" aria-label="${label}"><button type="button" class="with-js" data-by="1" aria-label="เพิ่มจำนวน">${icon('plus')}</button></div>`;
// ใช้ทั้งในหน้าสินค้าและหน้าต่างเลือกไซซ์จากการ์ด
export function buyForm(c, p, variants, { quick = false } = {}) {
  const colors = [...new Map(variants.map((v) => [v.color, v])).values()], sizes = [...new Set(variants.map((v) => v.size))], asked = variants.find((v) => v.size === c.query.get('size') && v.color === c.query.get('color')), first = asked || variants.find((v) => v.stock > 0) || variants[0], qty = asked ? Math.min(MAX_QTY, Math.max(1, Number.parseInt(c.query.get('qty'), 10) || 1)) : 1, k = quick ? 'q' : 'b', chart = sizes.some((s) => !s.startsWith('ฟรี'));
  if (!first) return html`<p class="alert">สินค้านี้ยังไม่เปิดขาย</p>`;
  const note = first.stock === 0 ? 'ไซซ์และสีนี้หมด' : first.stock <= 5 ? `เหลือ ${num(first.stock)} ชิ้นสุดท้าย` : 'มีของพร้อมส่ง';
  return html`<form class="buy" id="${quick ? 'quickbuy' : 'buy'}" method="post" action="/cart/add" data-buy data-variants="${JSON.stringify(variants.map((v) => [v.size, v.color, v.stock]))}">${csrf(c)}<input type="hidden" name="product" value="${p.id}">
<fieldset class="pick"><legend>สี <b data-color>${first.color}</b></legend><div class="pick__row">${colors.map((v, i) => html`<input type="radio" name="color" id="${k}c${i}" value="${v.color}" ${v.color === first.color ? 'checked' : ''}><label for="${k}c${i}" class="pick__tone">${swatch(v.hex)}${v.color}</label>`)}</div></fieldset>
<fieldset class="pick"><legend>ไซซ์</legend>${chart ? sizeButton(`${k}sizes`) : ''}<div class="pick__row">${sizes.map((s, i) => html`<input type="radio" name="size" id="${k}s${i}" value="${s}" ${s === first.size ? 'checked' : ''}><label for="${k}s${i}">${s}</label>`)}</div></fieldset>
<div class="buy__qty"><span class="pick__name" id="${k}ql">จำนวน</span>${stepper('qty', qty, Math.min(MAX_QTY, Math.max(1, ...variants.map((v) => v.stock))), 'จำนวน', `${k}qty`)}<p class="buy__stock ${first.stock && first.stock <= 5 ? 'is-low' : ''}" data-stock aria-live="polite">${note}</p></div>
<div class="buy__go"><button class="btn btn--primary btn--big" type="submit">ใส่ตะกร้า</button></div></form>${chart ? sizeSheet(`${k}sizes`, { roles: [p.role], sizes }) : ''}`;
}

export default function (r, db) {
  const find = (slug) => { const p = db.get(`SELECT ${COLS}, k.name type, k.slug type_slug, m.name cat, m.slug cat_slug, m.id main, COALESCE(NULLIF(k.role, ''), m.role) role FROM goods p JOIN categories k ON k.id = p.category_id JOIN categories m ON m.id = COALESCE(k.parent_id, k.id) WHERE p.slug = ? AND p.active = 1`, slug); if (!p) throw new HttpError(404, 'ไม่พบสินค้านี้ หรือไม่ได้ขายแล้ว'); return p; };
  const canReview = (c, p) => c.user && db.get("SELECT 1 x FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.user_id = ? AND i.product_id = ? AND o.status = 'delivered'", c.user.id, p.id);
  const hasSize = (vs) => vs.some((v) => !v.size.startsWith('ฟรี'));

  r.get('/p/:slug', (c) => {
    const p = find(c.params.slug), vs = variantsOf(db, p.id), s = c.cfg, ship = shipping(db), pays = openMethods(db), best = rankOf(c, p.id), sized = hasSize(vs);
    const liked = c.user && db.get('SELECT 1 x FROM wishlist WHERE user_id = ? AND product_id = ?', c.user.id, p.id), tags = db.all('SELECT tag FROM product_tags WHERE product_id = ? ORDER BY tag', p.id).map((x) => x.tag);
    const reviews = db.all("SELECT r.*, u.name, (SELECT i.color || '|' || i.size FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.user_id = r.user_id AND i.product_id = r.product_id ORDER BY o.created_at DESC LIMIT 1) bought FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.product_id = ? AND r.hidden = 0 ORDER BY r.created_at DESC LIMIT 20", p.id);
    const sum = db.get("SELECT AVG(rating) a, COUNT(*) n, SUM(fit = 'small') small, SUM(fit = 'true') \"true\", SUM(fit = 'large') large FROM reviews WHERE product_id = ? AND hidden = 0", p.id), fits = (sum.small || 0) + (sum.true || 0) + (sum.large || 0), mine = c.user && db.get('SELECT * FROM reviews WHERE product_id = ? AND user_id = ?', p.id, c.user.id);
    const pics = [p.image, ...db.all('SELECT src FROM product_photos WHERE product_id = ? ORDER BY sort, id', p.id).map((x) => x.src)].filter(Boolean);
    const sets = looksWith(db, p.id);
    const same = db.all(`SELECT ${COLS} FROM goods p JOIN categories k ON k.id = p.category_id WHERE p.active = 1 AND p.id <> ? AND COALESCE(k.parent_id, k.id) = ? ORDER BY stock = 0, k.id = ? DESC, p.featured DESC, p.id LIMIT 6`, p.id, p.main, p.category_id);
    const rail = (title, list) => (list.length ? html`<section class="sec"><h2 class="sub-head">${title}</h2><ul class="grid grid--rail">${list.map((x) => html`<li>${card(c, x)}</li>`)}</ul></section>` : ''), fact = (k, v) => (v ? html`<div><dt>${k}</dt><dd>${v}</dd></div>` : '');
    c.render({ title: p.name, description: p.description, credits: credit([p, ...sets.flatMap((l) => l.items), ...same]) }, html`<div class="container page" data-seen-id="${p.id}">
<nav class="crumbs" aria-label="ตำแหน่ง"><a href="/">หน้าแรก</a><a href="/shop?category=${encodeURIComponent(p.cat_slug)}">${p.cat}</a>${p.type_slug === p.cat_slug ? '' : html`<a href="/shop?category=${encodeURIComponent(p.type_slug)}">${p.type}</a>`}</nav>
<div class="product"><div class="gallery" data-gallery>${pics.length > 1 ? html`<ol class="gallery__thumbs">${pics.map((src, i) => html`<li><a href="#g${i + 1}" ${i ? '' : raw('aria-current="true"')} aria-label="รูปที่ ${i + 1}">${photo({ ...(i ? {} : p), image: src, name: '' }, { sizes: '72px', alt: '' })}</a></li>`)}</ol>` : ''}<div class="gallery__main" tabindex="0" aria-label="รูปสินค้า ${num(pics.length)} รูป">${(pics.length ? pics : ['']).map((src, i) => html`<div class="gallery__one" id="g${i + 1}">${photo({ ...(i ? {} : p), image: src, name: i ? `${p.name} ภาพใกล้` : p.name }, { sizes: '(min-width: 64rem) 38rem, 100vw', eager: i === 0 })}</div>`)}</div>${pics.length > 1 ? html`<span class="gallery__n with-js" aria-hidden="true"><b data-at>1</b>/${num(pics.length)}</span>` : ''}</div>
<div class="product__info"><div class="product__top"><h1 class="product__name">${p.name}</h1><p class="product__sub">${sum.n ? html`<a href="#reviews">${stars(sum.a)}<b>${sum.a.toFixed(1)}</b> ${num(sum.n)} รีวิว</a>` : html`<span>ยังไม่มีรีวิว</span>`}${best ? html`<span>ขาย ${num(best.sold)} ชิ้นใน 30 วัน</span>` : ''}</p></div>
<div class="product__money ${p.deal_id ? 'is-deal' : ''}"><p class="product__price">${price(p)}${offOf(p) ? html`<i class="off">-${num(offOf(p))}%</i>` : ''}</p>${p.deal_id ? html`<p class="product__deal">${icon('bolt')}แฟลชเซล ${timer(p.deal_ends)}</p>` : ''}</div>
${best?.rank <= 3 && best.sold >= 3 ? html`<a class="product__rank" href="/shop?category=${encodeURIComponent(best.slug)}&amp;sort=best"><span class="rank">อันดับ ${num(best.rank)}</span>ขายดีใน${best.name}${icon('right')}</a>` : ''}
${codesBox(c, p)}
${buyForm(c, p, vs)}
<div class="buybar"><form method="post" action="/wishlist/${p.id}" data-like>${csrf(c)}<input type="hidden" name="back" value="/p/${p.slug}"><button class="btn btn--like ${liked ? 'is-on' : ''}" type="submit" aria-pressed="${liked ? 'true' : 'false'}" aria-label="เก็บ${p.name}ไว้ในรายการที่ชอบ">${icon('heart')}</button></form><button class="btn btn--primary buybar__go" type="submit" form="buy">ใส่ตะกร้า</button></div>
<ul class="sure"><li>${icon('truck')}<span><b>${ship.standard.eta}</b>${s.free_from ? ` ส่งฟรีเมื่อครบ ${baht(s.free_from)}` : ` ค่าส่ง ${baht(ship.standard.price)}`}</span></li><li>${icon('returns')}<span>${s.return_days ? html`<b>คืนได้ใน ${num(s.return_days)} วัน</b> หลังได้รับของ` : 'ร้านไม่รับคืน ดูตารางไซซ์ก่อนสั่ง'}</span></li>${pays.cod ? html`<li>${icon('cash')}<span><b>เก็บเงินปลายทางได้</b></span></li>` : ''}</ul>
<details class="facet" open><summary>รายละเอียด</summary><p>${p.description}</p><dl class="facts2">${fact('เนื้อผ้า', p.material)}${fact('การดูแล', p.care)}${fact('ประเภท', p.type)}</dl>${tags.length ? html`<p class="opts">${tags.map((t) => html`<a class="opt" href="/shop?style=${encodeURIComponent(t)}">#${t}</a>`)}</p>` : ''}</details>
${fits ? html`<details class="facet" open><summary>คนที่ซื้อบอกว่าไซซ์</summary><ul class="fit">${Object.entries(FITS).map(([k, n]) => html`<li><span>${n}</span><span class="fit__bar" aria-hidden="true"><i style="width:${Math.round(((sum[k] || 0) / fits) * 100)}%"></i></span><b>${num(Math.round(((sum[k] || 0) / fits) * 100))}%</b></li>`)}</ul></details>` : ''}</div></div>
${sets.length ? html`<section class="sec matches" aria-labelledby="match"><h2 class="sub-head" id="match">แมตช์กับตัวนี้</h2>${sets.map((l) => strip(l, p.id))}</section>` : ''}
<section class="sec reviews" id="reviews"><h2 class="sub-head">รีวิวจากผู้ซื้อ ${sum.n ? html`<span class="muted">(${num(sum.n)})</span>` : ''}</h2>${sum.n ? html`<ul class="reviews__list">${reviews.map((v) => { const [color, size] = (v.bought || '').split('|'); return html`<li><p class="reviews__who">${stars(v.rating, `${v.rating} เต็ม 5`)}<b>${v.name.split(' ')[0]}</b><time class="muted">${date(v.created_at)}</time></p>${color ? html`<p class="muted">${color}, ${sizeName(size)}${v.fit ? ` ไซซ์${FITS[v.fit]}` : ''}</p>` : ''}<p>${v.body}</p>${v.reply ? html`<p class="reviews__reply"><b>${s.name}ตอบ</b> ${v.reply}</p>` : ''}</li>`; })}</ul>` : html`<p>ยังไม่มีรีวิว ผู้ที่ได้รับสินค้าแล้วเขียนรีวิวแรกได้จากหน้านี้</p>`}
${canReview(c, p) ? html`<form class="form reviews__form" method="post" action="/p/${p.slug}/review">${csrf(c)}<h3>${mine ? 'แก้รีวิวของคุณ' : 'เขียนรีวิว'}</h3><fieldset class="pick"><legend>คะแนน</legend><div class="pick__row">${[5, 4, 3, 2, 1].map((n) => html`<input type="radio" name="rating" id="r${n}" value="${n}" ${(mine?.rating || 5) === n ? 'checked' : ''}><label for="r${n}">${n}${icon('star')}</label>`)}</div></fieldset>${sized ? html`<fieldset class="pick"><legend>ไซซ์เป็นอย่างไร</legend><div class="pick__row">${Object.entries(FITS).map(([k, n]) => html`<input type="radio" name="fit" id="fit-${k}" value="${k}" ${(mine?.fit || 'true') === k ? 'checked' : ''}><label for="fit-${k}">${n}</label>`)}</div></fieldset>` : ''}<div class="field"><label for="body">เล่าให้คนอื่นฟัง</label><textarea id="body" name="body" rows="3" required minlength="5" maxlength="1000">${mine?.body || ''}</textarea></div><button class="btn btn--primary" type="submit">${mine ? 'แก้ไขรีวิว' : 'ส่งรีวิว'}</button></form>` : ''}</section>
${rail(`${p.cat}แบบอื่น`, same)}
<section class="sec" data-seen hidden><h2 class="sub-head">เพิ่งดูไป</h2><div data-seen-list></div></section></div>`);
  });

  // ชิ้นส่วนของหน้าต่างเลือกไซซ์ที่เปิดจากการ์ด
  r.get('/quick/:slug', (c) => { const p = find(c.params.slug); c.send(200, String(html`<div class="quick"><div class="quick__pic">${photo(p, { sizes: '(min-width: 40rem) 16rem, 8rem', eager: true, alt: '' })}<a class="quick__more" href="/p/${p.slug}">ดูรายละเอียดทั้งหมด</a></div><div class="quick__info"><h2 id="quick-t">${p.name}</h2><p class="product__price">${price(p)}${offOf(p) ? html`<i class="off">-${num(offOf(p))}%</i>` : ''}</p>${codesBox(c, p)}${buyForm(c, p, variantsOf(db, p.id), { quick: true })}</div></div>`), undefined, { 'cache-control': 'no-store' }); });

  r.post('/p/:slug/review', (c) => {
    const p = find(c.params.slug), rating = Number(c.f('rating')), body = c.f('body', 1000), fit = Object.hasOwn(FITS, c.f('fit')) && hasSize(variantsOf(db, p.id)) ? c.f('fit') : '';
    if (!canReview(c, p)) throw new HttpError(403, 'เขียนรีวิวได้หลังจากได้รับสินค้าแล้ว');
    if (![1, 2, 3, 4, 5].includes(rating) || body.length < 5) throw new ShopError('ให้คะแนนและเขียนรีวิวอย่างน้อย 5 ตัวอักษร');
    db.run('INSERT INTO reviews (product_id,user_id,rating,fit,body,created_at) VALUES (?,?,?,?,?,?) ON CONFLICT (product_id,user_id) DO UPDATE SET rating = excluded.rating, fit = excluded.fit, body = excluded.body', p.id, c.user.id, rating, fit, body, Date.now());
    c.flash('บันทึกรีวิวแล้ว ขอบคุณนะคะ'); c.redirect(`/p/${p.slug}#reviews`);
  });

  r.post('/wishlist/:id', (c) => {
    const json = (c.req.headers.accept || '').includes('application/json'), id = Number(c.params.id), say = (status, o) => c.send(status, JSON.stringify(o), 'application/json; charset=utf-8');
    if (!c.user) { const to = `/login?next=${encodeURIComponent(safePath(c.f('back')))}`; if (json) return say(401, { login: to }); c.flash('เข้าสู่ระบบก่อนเก็บรายการที่ชอบ', 'error'); return c.redirect(to); }
    if (!db.get('SELECT 1 x FROM products WHERE id = ?', id)) throw new HttpError(404, 'ไม่พบสินค้า');
    const off = db.run('DELETE FROM wishlist WHERE user_id = ? AND product_id = ?', c.user.id, id).changes; if (!off) db.run('INSERT INTO wishlist VALUES (?,?,?)', c.user.id, id, Date.now());
    return json ? say(200, { on: !off }) : c.redirect(safePath(c.f('back'), '/account/wishlist'));
  });
}
