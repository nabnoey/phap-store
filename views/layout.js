// โครงหน้าเว็บ และชิ้นส่วนที่ทั้งหน้าร้านกับหลังร้านใช้ร่วมกัน
import { html, raw, baht, num } from '../lib/html.js';
import { icon } from './icons.js';

export const csrf = (c) => html`<input type="hidden" name="_csrf" value="${c.session.csrf}">`;
export const sizeName = (s) => (s.startsWith('ฟรี') ? s : `ไซซ์ ${s}`);
export const hexOf = (h) => (/^#[0-9a-f]{6}$/i.test(h) ? h : '#888888');
// ภาษาไทยเว้นวรรคระหว่างวลี ให้ขึ้นบรรทัดใหม่ตรงช่องว่างก่อน ไม่ตัดกลางคำอย่าง “ใบ|เล็ก”
export const phrases = (t) => html`${String(t).split(/ +/).map((x, i) => html`${i ? ' ' : ''}<span class="ph">${x}</span>`)}`;
export const swatch = (hex) => html`<span class="swatch" style="--swatch:${hexOf(hex)}" aria-hidden="true"></span>`;
export const img = (tpl, w) => tpl.replaceAll('{w}', w);
export const photo = (p, { sizes = '(min-width: 75rem) 17rem, (min-width: 60rem) 23vw, (min-width: 40rem) 31vw, 46vw', cls = '', eager = false, alt } = {}) => html`<div class="photo ${cls}" data-slot="product">${p.image ? html`<img src="${img(p.image, 960)}" ${p.image.includes('{w}') ? html`srcset="${img(p.image, 330)} 330w, ${img(p.image, 500)} 500w, ${img(p.image, 960)} 960w, ${img(p.image, 1400)} 1400w" sizes="${sizes}"` : ''} width="960" height="1200" alt="${alt ?? p.name}" style="object-position:${p.position || '50% 50%'}${/^[\d.]+ [\d.]+% [\d.]+%$/.test(p.crop || '') ? `;transform:scale(${p.crop.split(' ')[0]});transform-origin:${p.crop.split(' ').slice(1).join(' ')}` : ''}" ${eager ? raw('fetchpriority="high"') : raw('loading="lazy"')}>` : html`<span class="photo__none">ยังไม่มีรูป</span>`}</div>`;
export const price = (p) => (p.compare_at > p.price ? html`<span class="price price--sale"><span class="visually-hidden">ราคาลด</span>${baht(p.price)} <s><span class="visually-hidden">ราคาเต็ม</span>${baht(p.compare_at)}</s></span>` : html`<span class="price">${baht(p.price)}</span>`);
const liked = (c) => (c.likes ??= new Set(c.user ? c.db.all('SELECT product_id id FROM wishlist WHERE user_id = ?', c.user.id).map((x) => x.id) : []));
export const likeButton = (c, p, back = c.path + c.url.search) => { const on = liked(c).has(p.id); return html`<form class="like" method="post" action="/wishlist/${p.id}">${csrf(c)}<input type="hidden" name="back" value="${back}"><button type="submit" ${on ? raw('class="is-on"') : ''} aria-label="${on ? `เอา${p.name}ออกจากรายการที่ชอบ` : `เก็บ${p.name}ไว้ในรายการที่ชอบ`}">${icon('heart')}</button></form>`; };
export const card = (c, p, o = {}) => {
  const hexes = [...new Set((p.hexes || '').split(',').filter(Boolean))];
  return html`<article class="card">${photo(p, { ...o, alt: '' })}${likeButton(c, p)}<h3 class="card__name"><a href="/p/${p.slug}">${p.name}</a></h3><p class="card__meta">${price(p)}${p.stock === 0 ? html`<span class="muted">หมด</span>` : hexes.length > 1 ? html`<span class="dots" role="img" aria-label="${hexes.length} สี">${hexes.slice(0, 5).map(swatch)}</span>` : ''}</p></article>`;
};
export const field = (name, label, { value = '', type = 'text', error, hint, attrs = '', required = true, quiet = false, id = `f-${name}` } = {}) => html`<div class="field"><label for="${id}">${label}${required || quiet ? '' : html` <span class="muted">(ไม่บังคับ)</span>`}</label><input id="${id}" name="${name}" type="${type}" value="${value}" ${required ? 'required' : ''} ${raw(attrs)} ${error ? raw('aria-invalid="true"') : ''} ${error || hint ? html`aria-describedby="h-${id}"` : ''}>${error ? html`<p class="field__error" id="h-${id}">${error}</p>` : hint ? html`<p class="field__hint" id="h-${id}">${hint}</p>` : ''}</div>`;
export const pager = (c, page, pages) => {
  if (pages < 2) return '';
  const link = (n, text, label) => { const q = new URLSearchParams(c.query); q.set('page', n); return html`<a href="?${q}" ${label ? html`aria-label="${label}"` : ''} ${n === page && !label ? raw('aria-current="page"') : ''}>${text}</a>`; };
  const near = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) < 2);
  return html`<nav class="pager" aria-label="หน้า">${near.map((n, i) => html`${i && n - near[i - 1] > 1 ? html`<span class="muted">…</span>` : ''}${link(n, num(n))}`)}</nav>`;
};

const cats = (c) => (c.cats ??= c.db.all('SELECT slug, name FROM categories k WHERE EXISTS (SELECT 1 FROM products p WHERE p.category_id = k.id AND p.active = 1) ORDER BY sort, id'));
function bar(c) {
  const cat = c.path === '/shop' ? c.query.get('category') || 'all' : '';
  const link = (slug, name) => html`<a href="/shop${slug === 'all' ? '' : `?category=${encodeURIComponent(slug)}`}" ${cat === slug ? raw('aria-current="page"') : ''}>${name}</a>`;
  const links = cats(c).map((k) => link(k.slug, k.name));
  return html`<header class="bar"><div class="container bar__in">
    <a class="mark" href="/" aria-label="${c.cfg.name} หน้าแรก">${c.cfg.name}</a>
    <nav class="bar__cats" aria-label="หมวดสินค้า">${links}</nav>
    <div class="bar__end">${c.staff ? html`<a class="bar__wide" href="/admin">หลังร้าน</a>` : ''}<a class="bar__icon" href="/shop#q" aria-label="ค้นหา">${icon('search')}</a><a class="bar__icon bar__wide" href="${c.user ? '/account' : '/login'}" aria-label="${c.user ? 'บัญชีของฉัน' : 'เข้าสู่ระบบ'}">${icon('user')}</a><a class="bar__cart" href="/cart">${icon('orders')}<span class="bar__word">ตะกร้า</span> <span class="num" aria-label="${c.cartCount} ชิ้น">${num(c.cartCount)}</span></a>
    <details class="menu"><summary aria-label="เมนู">${icon('menu')}</summary><nav class="menu__panel" aria-label="เมนูมือถือ">${link('all', 'สินค้าทั้งหมด')}${links}<span class="menu__more">${c.staff ? html`<a href="/admin">หลังร้าน</a>` : ''}<a href="${c.user ? '/account' : '/login'}">${c.user ? 'บัญชีของฉัน' : 'เข้าสู่ระบบ'}</a><a href="/track">ติดตามออเดอร์</a><a href="/help">ช่วยเหลือ</a></span></nav></details></div>
  </div></header>`;
}
const footer = (c, credits) => html`<footer class="foot"><div class="container"><div class="foot__cols">
    <div class="foot__shop"><p class="mark">${c.cfg.name}</p><p>${c.cfg.address}</p><p>${c.cfg.phone}<br>${c.cfg.email}</p></div>
    <nav aria-label="เลือกซื้อ"><h2>เลือกซื้อ</h2><a href="/shop">สินค้าทั้งหมด</a>${cats(c).map((k) => html`<a href="/shop?category=${encodeURIComponent(k.slug)}">${k.name}</a>`)}</nav>
    <nav aria-label="ช่วยเหลือ"><h2>ช่วยเหลือ</h2><a href="/track">ติดตามออเดอร์</a><a href="/help#shipping">การจัดส่ง</a><a href="/help#sizes">ตารางไซซ์</a><a href="/help#payment">การชำระเงิน</a><a href="/help#returns">การคืนสินค้า</a></nav>
    <nav aria-label="บัญชี"><h2>บัญชี</h2><a href="/account">ออเดอร์ของฉัน</a><a href="/account/wishlist">รายการที่ชอบ</a><a href="/account/addresses">ที่อยู่จัดส่ง</a></nav>
  </div><p class="foot__legal">ร้านสมมติสำหรับสาธิตระบบ ไม่มีการขาย เก็บเงิน หรือส่งของจริง</p>${credits?.length ? html`<p class="foot__legal" data-credits>ภาพถ่ายจาก Unsplash โดย ${credits.map((k, i) => html`${i ? ', ' : ''}<a href="${k.url}">${k.text}</a>`)}</p>` : ''}</div></footer>`;

export const flashBar = (flash) => (flash ? html`<div class="flash flash--${flash.kind}" role="status"><div class="container">${flash.message}</div></div>` : '');
function shopShell(c, { flash, credits }, body) {
  const s = c.cfg, band = !s.open ? s.closed_note : s.announce || (s.free_from ? `ส่งฟรีเมื่อซื้อครบ ${baht(s.free_from)}` : '');
  return html`${band ? html`<p class="band ${s.open ? '' : 'band--closed'}"><a href="/help#shipping">${band}</a></p>` : ''}${bar(c)}${flashBar(flash)}<main id="main">${body}</main>${footer(c, credits)}`;
}

export const FONTS = 'https://fonts.googleapis.com/css2?family=Anuphan:wght@400..700&family=Maitree:wght@600;700&display=swap';
// shell = โครงรอบเนื้อหา หลังร้านส่งโครงของตัวเองเข้ามา (views/admin.js)
export function page(c, { title, description = 'เสื้อผ้าน่ารักๆ สำหรับวัยรุ่น ร้านออนไลน์ตัวอย่าง', bodyClass = '', shell = shopShell, sheet = 'site', script = 'app', ...rest }, body) {
  return html`<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title ? `${title} | ${c.cfg.name}` : `${c.cfg.name} เสื้อผ้าน่ารักๆ สำหรับวันธรรมดา`}</title><meta name="description" content="${description}"><meta name="theme-color" content="#f7f1df">
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="/assets/${sheet}.css"><script src="/assets/${script}.js" defer></script></head>
<body class="${bodyClass}"><a class="skip" href="#main">ข้ามไปเนื้อหา</a>${shell(c, rest, body)}</body></html>`;
}
