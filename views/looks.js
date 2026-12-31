// ชิ้นส่วนของชุดแมตช์ที่หน้าแรก หน้ารวมชุด และหน้าสินค้าใช้ร่วมกัน
import { html, raw, baht, num } from '../lib/html.js';
import { MOODS } from '../lib/looks.js';
import { photo } from './layout.js';
import { icon } from './icons.js';

export const mood = (l) => (l.mood ? html`<span class="mood mood--${l.mood}">${MOODS[l.mood]}</span>` : html`<span class="mood">${l.tag ? `#${l.tag}` : 'แมตช์ให้'}</span>`);
// ตัวเด่นของชุดคือเสื้อหรือเดรส ใช้รูปใหญ่
export const lead = (items) => { const first = ['dress', 'top', 'outer', 'bottom'].map((r) => items.find((p) => p.role === r)).find(Boolean) || items[0]; return [first, ...items.filter((p) => p !== first)]; };
export const outfit = (l) => {
  const [big, ...rest] = lead(l.items), side = rest.slice(0, 3), more = rest.length - side.length;
  return html`<article class="outfit"><div class="outfit__pics">${photo(big, { sizes: '(min-width: 64rem) 14rem, 45vw', alt: '' })}<span class="outfit__side">${side.map((p) => photo(p, { sizes: '(min-width: 64rem) 9rem, 28vw', alt: '' }))}</span>${more > 0 ? html`<b class="outfit__more">+${num(more)}</b>` : ''}</div>
<div class="outfit__text"><p>${mood(l)}</p><h3 class="outfit__name"><a href="${l.href}">${l.name}</a></h3><p class="outfit__sum"><b class="num">${baht(l.total)}</b> <span class="muted">ทั้งชุด ${num(l.items.length)} ชิ้น</span></p></div></article>`;
};
// แถบชุดในหน้าสินค้า ชิ้นที่กำลังดูอยู่มีป้ายบอก
export const strip = (l, here) => html`<div class="look"><div class="look__text">${mood(l)}<h3>${l.name}</h3><p>${l.note}</p><p class="look__sum">ทั้งชุด <b>${baht(l.total)}</b></p><a class="btn btn--primary btn--small" href="${l.href}">เลือกไซซ์ทั้งชุด${icon('right')}</a></div><ul class="look__list">${l.items.map((p) => html`<li><a href="/p/${p.slug}" ${p.id === here ? raw('aria-current="true"') : ''}>${photo(p, { sizes: '(min-width: 64rem) 11rem, 34vw', alt: '' })}<span>${p.name}</span><b>${p.id === here ? 'ตัวที่ดูอยู่' : baht(p.price)}</b></a></li>`)}</ul></div>`;
