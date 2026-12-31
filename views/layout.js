// โครงหน้าเว็บ และชิ้นส่วนที่ทั้งหน้าร้านกับหลังร้านใช้ร่วมกัน
import { html, raw, baht, num } from '../lib/html.js';
import { tree, ranks, DAY } from '../lib/catalog.js';
import { icon } from './icons.js';

export const csrf = (c) => html`<input type="hidden" name="_csrf" value="${c.session.csrf}">`;
export const sizeName = (s) => (s.startsWith('ฟรี') ? s : `ไซซ์ ${s}`);
export const hexOf = (h) => (/^#[0-9a-f]{6}$/i.test(h) ? h : '#888888');
// ภาษาไทยเว้นวรรคระหว่างวลี ให้ขึ้นบรรทัดใหม่ตรงช่องว่างก่อน ไม่ตัดกลางคำอย่าง “ใบ|เล็ก”
export const phrases = (t) => html`${String(t).split(/ +/).map((x, i) => html`${i ? ' ' : ''}<span class="ph">${x}</span>`)}`;
export const swatch = (hex) => html`<span class="swatch" style="--swatch:${hexOf(hex)}" aria-hidden="true"></span>`;
export const img = (tpl, w) => tpl.replaceAll('{w}', w);
export const photo = (p, { sizes = '(min-width: 80rem) 17rem, (min-width: 64rem) 22vw, (min-width: 40rem) 31vw, 46vw', cls = '', eager = false, alt } = {}) => html`<div class="photo ${cls}" data-slot="product">${p.image ? html`<img src="${img(p.image, 960)}" ${p.image.includes('{w}') ? html`srcset="${[160, 330, 500, 960, 1400].map((w) => `${img(p.image, w)} ${w}w`).join(', ')}" sizes="${sizes}"` : ''} width="960" height="1200" alt="${alt ?? p.name}" style="object-position:${p.position || '50% 50%'}${/^[\d.]+ [\d.]+% [\d.]+%$/.test(p.crop || '') ? `;transform:scale(${p.crop.split(' ')[0]});transform-origin:${p.crop.split(' ').slice(1).join(' ')}` : ''}" ${eager ? raw('fetchpriority="high"') : raw('loading="lazy"')}>` : html`<span class="photo__none">ยังไม่มีรูป</span>`}</div>`;
export const offOf = (p) => (p.compare_at > p.price ? Math.round((1 - p.price / p.compare_at) * 100) : 0);
export const price = (p) => (p.compare_at > p.price ? html`<span class="price price--sale"><span class="visually-hidden">ราคาลด</span>${baht(p.price)} <s><span class="visually-hidden">ราคาเต็ม</span>${baht(p.compare_at)}</s></span>` : html`<span class="price">${baht(p.price)}</span>`);
export const stars = (n, label = `${n.toFixed(1)} เต็ม 5`) => html`<span class="stars" role="img" aria-label="${label}" style="--n:${(n / 5) * 100}%">★★★★★</span>`;

const liked = (c) => (c.likes ??= new Set(c.user ? c.db.all('SELECT product_id id FROM wishlist WHERE user_id = ?', c.user.id).map((x) => x.id) : []));
export const likeButton = (c, p, back = c.path + c.url.search) => { const on = liked(c).has(p.id); return html`<form class="like" method="post" action="/wishlist/${p.id}" data-like>${csrf(c)}<input type="hidden" name="back" value="${back}"><button type="submit" ${on ? raw('class="is-on" aria-pressed="true"') : raw('aria-pressed="false"')} aria-label="เก็บ${p.name}ไว้ในรายการที่ชอบ">${icon('heart')}</button></form>`; };
export const rankOf = (c, id) => (c.ranks ??= ranks(c.db)).get(id);
// อันดับและยอดขายมาจากออเดอร์จริง 30 วัน ไม่มีคือไม่โชว์
export const sellNote = (c, p) => { const r = rankOf(c, p.id); return !r ? '' : r.rank <= 3 && r.sold >= 3 ? html`<span class="rank">ขายดีอันดับ ${num(r.rank)} ใน${r.name}</span>` : `ขาย ${num(r.sold)} ชิ้นใน 30 วัน`; };
export const flag = (p) => { const off = offOf(p); return p.stock === 0 ? html`<span class="flag flag--out">หมด</span>` : p.deal_id ? html`<span class="flag flag--deal">${icon('bolt')}<span class="visually-hidden">แฟลชเซล ลด </span>-${num(off)}%</span>` : off ? html`<span class="flag"><span class="visually-hidden">ลด </span>-${num(off)}%</span>` : Date.now() - p.created_at < 14 * DAY ? html`<span class="flag flag--new">ใหม่</span>` : ''; };
export const card = (c, p, o = {}) => {
  const hexes = [...new Set((p.hexes || '').split(',').filter(Boolean))];
  return html`<article class="card"><div class="card__pic" ${p.image2 ? html`data-alt="${img(p.image2, 500)}"` : ''}>${photo(p, { ...o, alt: '' })}${flag(p)}${hexes.length > 1 ? html`<span class="dots" role="img" aria-label="${hexes.length} สี">${hexes.slice(0, 4).map(swatch)}</span>` : ''}</div>${likeButton(c, p)}
<div class="card__row">${price(p)}${p.stock ? html`<a class="card__add" href="/p/${p.slug}#buy" data-quick="${p.slug}" aria-label="เลือกไซซ์และใส่ตะกร้า ${p.name}">${icon('orders')}${icon('plus')}</a>` : ''}</div><h3 class="card__name"><a href="/p/${p.slug}">${p.name}</a></h3><p class="card__note">${sellNote(c, p)}</p></article>`;
};
export const field = (name, label, { value = '', type = 'text', error, hint, attrs = '', required = true, quiet = false, about = '', id = `f-${name}` } = {}) => {
  const tied = [error || hint ? `h-${id}` : '', about].filter(Boolean).join(' '), input = html`<input id="${id}" name="${name}" type="${type}" value="${value}" ${required ? 'required' : ''} ${raw(attrs)} ${error ? raw('aria-invalid="true"') : ''} ${tied ? html`aria-describedby="${tied}"` : ''}>`;
  return html`<div class="field"><label for="${id}">${label}${required || quiet ? '' : html` <span class="muted">(ไม่บังคับ)</span>`}</label>${type === 'password' ? html`<span class="secret">${input}<button type="button" class="with-js" data-reveal aria-pressed="false" aria-label="แสดง${label}" aria-controls="${id}">${icon('eye')}${icon('eyeoff')}</button></span>` : input}${error ? html`<p class="field__error" id="h-${id}">${error}</p>` : hint ? html`<p class="field__hint" id="h-${id}">${hint}</p>` : ''}</div>`;
};
export const pager = (c, page, pages) => {
  if (pages < 2) return '';
  const link = (n, text, label) => { const q = new URLSearchParams(c.query); q.set('page', n); return html`<a href="?${q}" ${label ? html`aria-label="${label}"` : ''} ${n === page && !label ? raw('aria-current="page"') : ''}>${text}</a>`; };
  const near = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) < 2);
  return html`<nav class="pager" aria-label="หน้า">${near.map((n, i) => html`${i && n - near[i - 1] > 1 ? html`<span class="muted">…</span>` : ''}${link(n, num(n))}`)}</nav>`;
};

export const cats = (c) => (c.cats ??= tree(c.db));
export const round = (k, href, o = {}) => html`<a class="round" href="${href}">${photo({ ...k, name: '' }, { sizes: '110px', alt: '', cls: 'photo--round', ...o })}<span>${k.name}</span></a>`;
// ปุ่มย้อนกลับ: from() พากลับหน้าที่เพิ่งมา ถ้าไม่ได้มาจากในเว็บให้ไปหน้าสำรอง ส่วน back() ไปหน้าที่กำหนดเสมอ
export const back = (href, label, attrs = '') => html`<a class="back" href="${href}" ${raw(attrs)}>${icon('left')}${label}</a>`;
export function from(c, spare, label = 'ย้อนกลับ') {
  const u = c.from, ok = u && u.pathname !== c.path && !/^\/(login|register|logout|admin)/.test(u.pathname);
  return back(ok ? u.pathname + u.search : spare, label, ok ? 'data-back' : '');
}
const shopUrl = (slug) => `/shop?category=${encodeURIComponent(slug)}`;
const hot = (c) => c.cfg.hot_words.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 10);

// ออกจากระบบต้องยืนยันก่อนเสมอ ใช้ popover ของเบราว์เซอร์ จึงถามได้แม้ปิด JavaScript
export const leaveButton = (body, attrs = '') => html`<button type="button" popovertarget="leave" data-dialog="leave" ${raw(attrs)}>${body}</button>`;
// หน้าต่างถามให้แน่ใจ ใช้กับออกจากระบบและลบของในตะกร้า
export const confirmSheet = (id, title, note, stay, go) => html`<dialog class="leave" id="${id}" popover aria-labelledby="${id}-t"><h2 id="${id}-t">${title}</h2><p>${note}</p><div class="leave__go"><button type="button" class="btn" popovertarget="${id}" popovertargetaction="hide" data-close autofocus>${stay}</button>${go}</div></dialog>`;
export const leaveSheet = (c, note) => confirmSheet('leave', 'ออกจากระบบไหม', note, 'ยังไม่ออก', html`<form method="post" action="/logout">${csrf(c)}<button class="btn btn--alert" type="submit">ออกจากระบบ</button></form>`);

function bar(c) {
  const at = c.path === '/shop' ? c.query : new URLSearchParams(), cat = at.get('category') || '', sort = at.get('sort') || '', words = hot(c), ks = cats(c);
  const here = (on) => (on ? raw('aria-current="page"') : ''), plain = c.path === '/shop' && !cat && !at.get('q') && !at.get('style');
  const quick = [['/shop?sort=new', 'มาใหม่', plain && sort === 'new'], ['/looks', 'แมตช์ชุด', /^\/(looks|match)/.test(c.path)], ['/shop?sort=best', 'ขายดี', plain && sort === 'best'], ['/shop?sale=1', 'ลดราคา', plain && at.get('sale'), 'is-sale']];
  const me = c.user ? [['/account', 'ออเดอร์ของฉัน'], ['/account/profile', 'ข้อมูลส่วนตัว']] : [['/login', 'เข้าสู่ระบบ'], ['/register', 'สมัครสมาชิก'], ['/track', 'ติดตามออเดอร์']];
  return html`<header class="bar"><div class="container bar__top">
<a class="mark" href="/" aria-label="${c.cfg.name} หน้าแรก">${c.cfg.name}</a>
<form class="find" method="get" action="/shop" role="search" data-find><label class="visually-hidden" for="find">ค้นหาสินค้า</label><input id="find" name="q" type="search" value="${at.get('q') || ''}" placeholder="${words[0] ? `ลองค้นหา ${words[0]}` : 'ค้นหาสินค้า'}" autocomplete="off" maxlength="80"><button class="find__go" type="submit" aria-label="ค้นหา">${icon('search')}</button>
<div class="find__panel" data-panel hidden><div data-recent hidden><p class="find__head">ค้นหาล่าสุด<button class="link" type="button" data-forget>ล้าง</button></p><ul class="words"></ul></div>${words.length ? html`<div data-hot><p class="find__head">คำค้นแนะนำ</p><ul class="words">${words.map((w) => html`<li><a href="/shop?q=${encodeURIComponent(w)}">${w}</a></li>`)}</ul></div>` : ''}<div data-hits></div></div></form>
<div class="bar__icons">${c.staff ? html`<a class="bar__admin" href="/admin">หลังร้าน</a>` : ''}<details class="me" data-drop><summary class="ic" aria-label="เมนูบัญชี">${icon('user')}</summary><ul class="me__menu">${me.map(([h, n]) => html`<li><a href="${h}">${n}</a></li>`)}${c.user ? html`<li class="me__out">${leaveButton(html`${icon('exit')}ออกจากระบบ`)}</li>` : ''}</ul></details><a class="ic ic--like" href="/account/wishlist" aria-label="รายการที่ชอบ">${icon('heart')}</a><a class="ic ic--cart" href="/cart" aria-label="ตะกร้า">${icon('orders')}<b class="ic__n" data-cart-count ${c.cartCount ? '' : 'hidden'}>${num(c.cartCount)}</b></a></div></div>
<div class="bar__nav"><div class="container bar__navin"><details class="mega" data-mega><summary>${icon('menu')}หมวดทั้งหมด</summary><div class="mega__panel"><ul class="mega__rail">${ks.map((k, i) => html`<li><a href="${shopUrl(k.slug)}" data-rail="${k.slug}" ${i ? '' : raw('class="is-on"')}>${k.name}${icon('right')}</a></li>`)}</ul><div class="mega__panes">${ks.map((k, i) => html`<div class="mega__pane ${i ? '' : 'is-on'}" data-pane="${k.slug}"><p class="mega__head"><a href="${shopUrl(k.slug)}">ดู${k.name}ทั้งหมด</a></p><div class="rounds">${(k.kids.length ? k.kids : [k]).map((x) => round(x, shopUrl(x.slug)))}</div></div>`)}</div></div></details>
<nav class="bar__links" aria-label="หมวดสินค้า">${quick.map(([h, n, on, cls = '']) => html`<a class="${cls}" href="${h}" ${here(on)}>${n}</a>`)}${ks.map((k) => html`<a href="${shopUrl(k.slug)}" ${here(cat === k.slug || k.kids.some((x) => x.slug === cat))}>${k.name}</a>`)}</nav></div></div></header>`;
}
// แถบเมนูล่างของมือถือ หน้าที่มีปุ่มซื้อหรือปุ่มสั่งของตัวเองจะซ่อนแถบนี้
const tabbar = (c) => {
  return html`<nav class="tabbar" aria-label="เมนูลัด">${[['/', 'home', 'หน้าแรก', c.path === '/'], ['/categories', 'categories', 'หมวด', c.path === '/categories' || c.path === '/shop'], ['/looks', 'match', 'แมตช์ชุด', /^\/(looks|match)/.test(c.path)], ['/cart', 'orders', 'ตะกร้า', c.path === '/cart'], ['/account', 'user', 'ฉัน', /^\/(account|login|register|order)/.test(c.path)]].map(([h, pic, n, on]) => html`<a href="${h}" ${on ? raw('aria-current="page"') : ''}>${icon(pic)}<span>${n}</span>${pic === 'orders' ? html`<b class="ic__n" data-cart-count ${c.cartCount ? '' : 'hidden'}>${num(c.cartCount)}</b>` : ''}</a>`)}</nav>`;
};
const footer = (c) => html`<footer class="foot"><div class="container"><div class="foot__cols">
<div class="foot__shop"><p class="mark">${c.cfg.name}</p><p>${c.cfg.address}</p><p>${c.cfg.phone}<br>${c.cfg.email}</p></div>
<nav aria-label="ช่วยเหลือ"><h2>ช่วยเหลือ</h2><a href="/track">ติดตามออเดอร์</a><a href="/help#shipping">การจัดส่ง</a><a href="/help#payment">การชำระเงิน</a><a href="/help#returns">การคืนสินค้า</a></nav>
<nav aria-label="บัญชี"><h2>บัญชี</h2><a href="/account">ออเดอร์ของฉัน</a><a href="/account/wishlist">รายการที่ชอบ</a><a href="/account/addresses">ที่อยู่จัดส่ง</a><a href="/coupons">โค้ดส่วนลด</a></nav>
</div></div></footer>`;

export const flashBar = (flash) => (flash ? html`<div class="flash flash--${flash.kind}" role="status"><div class="container">${flash.message}</div></div>` : '');
function shopShell(c, { flash }, body) {
  const s = c.cfg, band = s.open ? s.announce : s.closed_note;
  return html`${band ? html`<p class="band ${s.open ? '' : 'band--closed'}"><a href="/help#shipping">${band}</a></p>` : ''}${bar(c)}${flashBar(flash)}<main id="main">${body}</main>${footer(c)}${tabbar(c)}${c.user ? leaveSheet(c, 'ของในตะกร้ายังอยู่ เข้าสู่ระบบครั้งหน้าก็ซื้อต่อได้') : ''}`;
}

export const FONTS = 'https://fonts.googleapis.com/css2?family=Anuphan:wght@400..700&family=Maitree:wght@600;700&display=swap';
// shell = โครงรอบเนื้อหา หลังร้านส่งโครงของตัวเองเข้ามา (views/admin.js)
export function page(c, { title, description = 'เสื้อผ้าวัยรุ่นแนวน่ารัก เฟียส เก๋ แมตช์ไว้ให้ทั้งชุดตามกระแส ร้านออนไลน์ตัวอย่าง', bodyClass = '', shell = shopShell, sheet = 'site', script = 'app', ...rest }, body) {
  return html`<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${title ? `${title} | ${c.cfg.name}` : `${c.cfg.name} เสื้อผ้าวัยรุ่น น่ารัก เฟียส เก๋`}</title><meta name="description" content="${description}"><meta name="theme-color" content="#ffffff">
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="/assets/${sheet}.css"><script src="/assets/${script}.js" defer></script></head>
<body class="${bodyClass}"><a class="skip" href="#main">ข้ามไปเนื้อหา</a>${shell(c, rest, body)}</body></html>`;
}
