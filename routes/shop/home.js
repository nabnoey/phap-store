// หน้าแรก: แบนเนอร์ หมวดเป็นวงกลม ชุดแมตช์ตามกระแส แฟลชเซลคู่กับเทรนด์ แล้วเป็นสินค้ายาวลงไป
import { html, raw, baht, num, datetime } from '../../lib/html.js';
import { COLS, credit, liveDeal, styles, bestFirst } from '../../lib/catalog.js';
import { offers, worth } from '../../lib/store.js';
import { MOODS, looks } from '../../lib/looks.js';
import { outfit } from '../../views/looks.js';
import { card, cats, img, offOf, phrases, photo, round } from '../../views/layout.js';
import { icon } from '../../views/icons.js';
import { photos } from '../../seed.js';

const pad = (n) => String(n).padStart(2, '0');
// เวลาที่เหลือของดีล คิดจากเวลาจบจริง ปิด JavaScript ก็ยังเห็นเวลา ณ ตอนเปิดหน้า
export const timer = (ends, now = Date.now()) => { const s = Math.max(0, Math.floor((ends - now) / 1000)), d = Math.floor(s / 86400); return html`<span class="timer" data-ends="${ends}" role="timer" aria-label="จบ ${datetime(ends)}">จบใน <span data-d ${d ? '' : 'hidden'}><b>${num(d)}</b> วัน</span> <b data-h>${pad(Math.floor((s % 86400) / 3600))}</b>:<b data-m>${pad(Math.floor((s % 3600) / 60))}</b><span class="with-js">:<b data-s>${pad(s % 60)}</b></span></span>`; };
const FEED = { '': 'แนะนำ', new: 'มาใหม่', best: 'ขายดี', sale: 'ลดราคา' };

export default function (r, db) {
  const bySlug = (list, max) => list.split(',').map((x) => x.trim()).filter(Boolean).map((x) => db.get(`SELECT ${COLS} FROM goods p WHERE slug = ? AND active = 1`, x)).filter(Boolean).slice(0, max);
  const feed = (tab) => db.all(`SELECT ${COLS} FROM goods p WHERE p.active = 1 ${tab === 'sale' ? 'AND p.compare_at > p.price' : ''} ORDER BY stock = 0, ${{ new: 'p.created_at DESC, p.id', best: bestFirst(), sale: '1 - p.price * 1.0 / p.compare_at DESC, p.id' }[tab] || 'p.featured DESC, p.created_at DESC, p.id'} LIMIT 25`);
  const trends = (s) => {
    const all = styles(db), want = s.trends.split(',').map((x) => x.trim()).filter(Boolean), pick = (want.length ? want.map((t) => all.find((x) => x.tag === t)).filter(Boolean) : all).slice(0, 4), used = new Set();
    return pick.map((t) => { const p = db.all('SELECT p.* FROM products p JOIN product_tags x ON x.product_id = p.id WHERE x.tag = ? AND p.active = 1 AND p.image <> \'\' ORDER BY p.featured DESC, p.id', t.tag).find((x) => !used.has(x.id)); if (p) used.add(p.id); return p && { ...t, p }; }).filter(Boolean);
  };

  r.get('/', (c) => {
    const s = c.cfg, h = photos.hero, hero = s.hero_image || h.src, tab = Object.hasOwn(FEED, c.query.get('tab') || '') ? c.query.get('tab') || '' : '', items = feed(tab);
    let banner = bySlug(s.banner, 4); if (banner.length < 4) banner = [...banner, ...db.all(`SELECT ${COLS} FROM goods p WHERE p.active = 1 AND p.image <> '' ORDER BY p.featured DESC, p.created_at DESC, p.id LIMIT 8`).filter((p) => p.stock && !banner.some((x) => x.id === p.id))].slice(0, 4);
    const deal = liveDeal(db), cuts = deal ? [] : feed('sale').slice(0, 4), sets = looks(db, { max: 8 }).slice(0, 4), hot = trends(s), types = cats(c).flatMap((k) => (k.kids.length ? k.kids : [k])).slice(0, 19), first = offers(db)[0];
    const mini = (p, note) => html`<li class="mini"><a href="/p/${p.slug}">${photo(p, { sizes: '(min-width: 64rem) 9.5rem, 34vw', alt: '' })}<span class="mini__price ${offOf(p) ? 'is-cut' : ''}">${baht(p.price)}${offOf(p) ? html`<i class="off">-${num(offOf(p))}%</i>` : ''}</span><span class="mini__name">${p.name}</span>${note ? html`<span class="mini__note">${note}</span>` : ''}</a></li>`;
    c.render({ bodyClass: 'home', credits: [...(s.hero_image ? [] : [{ text: h.by, url: h.page }]), ...credit([...items, ...banner, ...sets.flatMap((l) => l.items), ...types, ...(deal?.items || [])])] }, html`
<section class="hero container"><div class="promo"><div class="promo__pic" data-slot="hero"><img src="${img(hero, 1000)}" ${hero.includes('{w}') ? html`srcset="${[500, 800, 1200, 1600].map((w) => `${img(hero, w)} ${w}w`).join(', ')}" sizes="(min-width: 64rem) 34rem, 100vw"` : ''} width="1200" height="800" alt="${s.hero_image ? '' : 'เดรสซาตินสีช็อกโกแลต อกจับย่นผูกโบว์ กระโปรงบาน'}" fetchpriority="high"></div>
<div class="promo__text"><h1>${s.hero_title.split('\n').map((t, i) => html`${i ? raw('<br>') : ''}${t}`)}</h1><p>${phrases(s.hero_lead)}</p><p class="promo__go"><a class="btn btn--primary" href="/looks">ดูชุดแมตช์</a><a class="btn" href="/shop?sort=new">ของมาใหม่</a></p></div>
<ul class="promo__goods">${banner.map((p) => html`<li><a href="/p/${p.slug}" aria-label="${p.name} ${baht(p.price)}">${photo(p, { sizes: '(min-width: 64rem) 12rem, 38vw', alt: '' })}<span class="pill">${baht(p.price)}</span></a></li>`)}</ul></div>
${first ? html`<a class="codebar" href="/coupons">${icon('coupons')}<span>โค้ด <b>${first.code}</b> ${worth(first)}</span><span class="codebar__go">เก็บโค้ด${icon('right')}</span></a>` : ''}</section>
<section class="sec container" id="cats"><h2 class="visually-hidden">เลือกตามประเภท</h2><ul class="rounds rounds--home">${types.map((k) => html`<li>${round(k, `/shop?category=${encodeURIComponent(k.slug)}`)}</li>`)}<li><a class="round" href="/categories"><span class="photo photo--round round__all">${icon('categories')}</span><span>ดูทั้งหมด</span></a></li></ul></section>
${sets.length ? html`<section class="sec container" aria-labelledby="sets"><div class="panel__head"><h2 id="sets">แมตช์ชุดตามกระแส</h2><p class="looks__moods">${Object.entries(MOODS).map(([k, n]) => html`<a class="opt" href="/looks?mood=${k}">${n}</a>`)}</p><a class="panel__more" href="/looks">ดูทุกชุด${icon('right')}</a></div><ul class="outfits outfits--rail">${sets.map((l) => html`<li>${outfit(l)}</li>`)}</ul></section>` : ''}
<div class="sec container duo">${deal ? html`<section class="panel panel--deal" aria-labelledby="deal"><div class="panel__head"><h2 id="deal">${icon('bolt')}${deal.name}</h2>${timer(deal.ends_at)}<a class="panel__more" href="/shop?deal=1">ดูทั้งหมด${icon('right')}</a></div><ul class="minis">${deal.items.slice(0, 4).map((p) => mini(p, p.stock === 0 ? 'หมดแล้ว' : p.deal_sold ? `ขายแล้ว ${num(p.deal_sold)} ชิ้น` : ''))}</ul></section>` : cuts.length ? html`<section class="panel panel--deal" aria-labelledby="deal"><div class="panel__head"><h2 id="deal">ลดราคา</h2><a class="panel__more" href="/shop?sale=1">ดูทั้งหมด${icon('right')}</a></div><ul class="minis">${cuts.map((p) => mini(p))}</ul></section>` : ''}
${hot.length ? html`<section class="panel" aria-labelledby="trend"><div class="panel__head"><h2 id="trend">เทรนด์ตอนนี้</h2><a class="panel__more" href="/categories#styles">ดูทุกสไตล์${icon('right')}</a></div><ul class="minis">${hot.map((t) => html`<li class="mini"><a href="/shop?style=${encodeURIComponent(t.tag)}">${photo(t.p, { sizes: '(min-width: 64rem) 9.5rem, 34vw', alt: '' })}<span class="mini__tag">#${t.tag}</span><span class="mini__note">${num(t.n)} แบบ</span></a></li>`)}</ul></section>` : ''}</div>
<section class="sec container feed" id="feed" data-list><nav class="feed__tabs" aria-label="เลือกดูสินค้า" data-live="tabs">${Object.entries(FEED).map(([k, n]) => html`<a href="/${k ? `?tab=${k}` : ''}#feed" ${k === tab ? raw('aria-current="true"') : ''}>${n}</a>`)}</nav><h2 class="visually-hidden">${FEED[tab]}</h2><div data-live="results">${items.length ? html`<ul class="grid">${items.map((p) => html`<li>${card(c, p)}</li>`)}</ul>` : html`<p class="blank">ตอนนี้ยังไม่มีสินค้าในกลุ่มนี้</p>`}</div><p class="feed__more"><a class="btn" href="/shop">ดูสินค้าทั้งหมด</a></p></section>
<section class="sec container" data-seen hidden><h2 class="sub-head">เพิ่งดูไป</h2><div data-seen-list></div></section>`);
  });
}
