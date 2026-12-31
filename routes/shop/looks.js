// แมตช์ชุด: รวมชุดตามกระแส สลับชิ้น เลือกไซซ์ แล้วใส่ตะกร้าทั้งชุดในครั้งเดียว
import { html, raw, baht, num } from '../../lib/html.js';
import { HttpError } from '../../lib/http.js';
import { askLogin } from '../../lib/auth.js';
import { MOODS, ROLES, MAX_ITEMS, byIds, looks, lookBy, matchFor, swaps } from '../../lib/looks.js';
import { ShopError, addToCart, getCart, cartCount, setAside } from '../../lib/store.js';
import { asideNote } from './cart.js';
import { csrf, from, img, photo, price } from '../../views/layout.js';
import { mood, outfit } from '../../views/looks.js';
import { sizeButton, sizeSheet } from '../../views/sizes.js';
import { icon } from '../../views/icons.js';

const free = (s) => s.startsWith('ฟรี');
export default function (r, db) {
  r.get('/looks', (c) => {
    const at = Object.hasOwn(MOODS, c.query.get('mood') || '') ? c.query.get('mood') : '', ls = looks(db, { mood: at });
    c.render({ title: `แมตช์ชุด${at ? MOODS[at] : 'ตามกระแส'}`, description: 'ชุดที่แมตช์ไว้ให้ตามกระแส สลับชิ้นและเลือกไซซ์เองได้ แล้วใส่ตะกร้าทั้งชุดในครั้งเดียว' }, html`<div class="container page" data-list><header class="looks__head"><h1 class="page-head">แมตช์ชุดตามกระแส</h1><p>หยิบไปทั้งชุดก็ได้ หรือสลับทีละชิ้นจนเป็นแบบของเรา</p></header>
<nav class="feed__tabs" aria-label="เลือกมู้ด" data-live="tabs">${Object.entries({ '': 'ทั้งหมด', ...MOODS }).map(([k, n]) => html`<a href="/looks${k ? `?mood=${k}` : ''}" ${k === at ? raw('aria-current="true"') : ''}>${n}</a>`)}</nav>
<div data-live="results">${ls.length ? html`<ul class="outfits">${ls.map((l) => html`<li>${outfit(l)}</li>`)}</ul>` : html`<p class="blank">${at ? 'ยังไม่มีชุดในมู้ดนี้ ลองดูมู้ดอื่น' : html`ยังไม่มีชุดให้แมตช์ตอนนี้ <a href="/shop">ดูสินค้าทั้งหมด</a>`}</p>`}</div></div>`);
  });

  // items = ของในชุดตอนนี้ picks = ไซซ์ที่เลือกไว้ off = ชิ้นที่ติ๊กออก (ใช้ตอนส่งฟอร์มแล้วต้องแก้)
  function fit(c, look, items, { picks = {}, off = new Set(), error = '', status = 200 } = {}) {
    const ids = items.map((p) => p.id), url = (list) => `${look.href}?i=${list.join(',')}`, same = ids.join() === look.items.map((p) => p.id).join();
    const vs = Map.groupBy(ids.length ? db.all(`SELECT * FROM variants WHERE active = 1 AND product_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`, ...ids) : [], (v) => v.product_id), on = items.filter((p) => !off.has(p.id)), total = on.reduce((a, p) => a + p.price, 0), full = on.reduce((a, p) => a + Math.max(p.price, p.compare_at || 0), 0);
    const pick = (p) => {
      const list = vs.get(p.id) || [], many = new Set(list.map((v) => v.color)).size > 1, sized = list.some((v) => !free(v.size)), now = Number(picks[p.id]) || (sized ? 0 : list.find((v) => v.stock > 0)?.id);
      if (list.length === 1) return html`<input type="hidden" name="v${p.id}" value="${list[0].id}"><p class="muted">${free(list[0].size) ? 'ฟรีไซซ์' : `ไซซ์ ${list[0].size}`}</p>`;
      return html`<select name="v${p.id}" aria-label="${sized ? 'ไซซ์' : 'สี'} ${p.name}" data-kind="${/^\d+$/.test(list[0]?.size) ? 'shoe' : 'cloth'}">${sized ? html`<option value="">เลือกไซซ์</option>` : ''}${list.map((v) => html`<option value="${v.id}" data-size="${v.size}" ${v.id === now ? 'selected' : ''} ${v.stock ? '' : 'disabled'}>${[many ? v.color : '', free(v.size) ? '' : v.size].filter(Boolean).join(', ')}${v.stock ? '' : ' (หมด)'}</option>`)}</select>`;
    };
    const row = (p, n) => {
      const alts = swaps(db, p, { tag: look.tag, not: ids, max: 6 });
      return html`<li class="combo__item ${off.has(p.id) ? 'is-off' : ''}" data-item="${p.id}" data-price="${p.price}" data-name="${p.name}"><label class="combo__tick"><input type="checkbox" name="on" value="${p.id}" ${off.has(p.id) ? '' : 'checked'}><span class="visually-hidden">เอา ${p.name}</span></label><a class="combo__pic" href="/p/${p.slug}" tabindex="-1" aria-hidden="true">${photo(p, { sizes: '88px', cls: 'photo--line', alt: '' })}</a>
<div class="combo__what"><p class="muted">${ROLES[p.role]}</p><h2><a href="/p/${p.slug}">${p.name}</a></h2><p>${price(p)}</p>${p.instead ? html`<p class="combo__note">แทน${p.instead}ที่หมด</p>` : ''}</div><div class="combo__pick">${pick(p)}</div>
${alts.length ? html`<details class="swap"><summary>${icon('returns')}สลับ</summary><ul class="swap__list">${alts.map((x) => html`<li><a href="${url(ids.map((i, k) => (k === n ? x.id : i)))}" data-swap="${x.id}">${photo(x, { sizes: '96px', alt: '' })}<span>${x.name}</span><b class="num">${baht(x.price)}</b></a></li>`)}</ul></details>` : ''}</li>`;
    };
    const sizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL'].filter((s) => items.some((p) => (vs.get(p.id) || []).some((v) => v.size === s && v.stock))), rest = looks(db, { mood: look.mood }).filter((l) => l.slug !== look.slug).slice(0, 4), others = rest.length ? rest : looks(db, { max: 5 }).filter((l) => l.href !== look.href).slice(0, 4);
    c.render({ title: look.name, description: look.note }, html`<div class="container page">${from(c, '/looks')}<nav class="crumbs" aria-label="ตำแหน่ง"><a href="/">หน้าแรก</a><a href="/looks">แมตช์ชุด</a>${look.mood ? html`<a href="/looks?mood=${look.mood}">${MOODS[look.mood]}</a>` : ''}</nav>
<div class="fitting" data-outfit><ul class="board board--${items.length}" aria-label="ภาพรวมของชุด">${items.map((p) => html`<li><a href="/p/${p.slug}" aria-label="${p.name}">${photo(p, { sizes: '(min-width: 64rem) 20rem, 46vw', alt: '', eager: true })}</a></li>`)}</ul>
<form class="combo" id="fit" method="post" action="/looks/add" data-fit>${csrf(c)}<input type="hidden" name="${look.auto ? 'with' : 'look'}" value="${look.auto ? look.href.split('/').pop() : look.slug}"><input type="hidden" name="i" value="${ids.join(',')}">
<header class="combo__head">${mood(look)}<h1>${look.name}</h1><p>${look.note}</p>${same ? '' : html`<p><a href="${look.href}" data-swap="reset">กลับไปชุดเดิม</a></p>`}</header>${error ? html`<p class="alert" role="alert">${error}</p>` : ''}
<div class="sizebar">${sizes.length > 1 ? html`<p class="combo__sizes with-js"><span>ตั้งไซซ์เสื้อผ้าทั้งชุด</span>${sizes.map((s) => html`<button class="opt" type="button" data-all="${s}">${s}</button>`)}</p>` : ''}${sizeButton('sizes')}</div>
<ul class="combo__list">${items.map(row)}</ul>
<div class="combo__sum"><p>รวม <span data-fit-n>${num(on.length)}</span> ชิ้น</p><p class="combo__total"><b class="num" data-fit-total>${baht(total)}</b>${full > total ? html` <s class="num">${baht(full)}</s>` : ''}</p></div><button class="btn btn--primary btn--big btn--wide combo__go" type="submit" data-fit-go ${on.length ? '' : 'disabled'}>ใส่ตะกร้าทั้งชุด</button></form>${sizeSheet('sizes', { roles: items.map((p) => p.role).filter((x) => !['bag', 'extra'].includes(x)) })}</div>
<div class="buybar buybar--sum"><p><span class="muted">รวม <span data-fit-n>${num(on.length)}</span> ชิ้น</span><b class="num" data-fit-total>${baht(total)}</b></p><button class="btn btn--primary buybar__go" type="submit" form="fit" data-fit-go ${on.length ? '' : 'disabled'}>ใส่ตะกร้าทั้งชุด</button></div>
${others.length ? html`<section class="sec"><h2 class="sub-head">${rest.length && look.mood ? `ชุดแนว${MOODS[look.mood]}ชุดอื่น` : 'ชุดตามกระแส'}</h2><ul class="outfits outfits--rail">${others.map((l) => html`<li>${outfit(l)}</li>`)}</ul></section>` : ''}</div>`, status);
  }
  const chosen = (text, fallback) => { const ids = [...new Set(String(text || '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, MAX_ITEMS), items = ids.length ? byIds(db, ids).filter((p) => p.stock > 0) : []; return items.length ? items : fallback; };
  const base = (slug, auto) => {
    if (!auto) { const l = lookBy(db, slug); if (!l) throw new HttpError(404, 'ไม่พบชุดนี้ หรือร้านซ่อนไว้แล้ว'); return l; }
    const id = db.get('SELECT id FROM products WHERE slug = ? AND active = 1', slug)?.id, [p] = id ? byIds(db, [id]) : []; if (!p) throw new HttpError(404, 'ไม่พบสินค้านี้ หรือไม่ได้ขายแล้ว'); const m = matchFor(db, p); if (!m) throw new HttpError(404, 'ยังไม่มีของพอจะแมตช์กับสินค้านี้'); return m;
  };
  r.get('/looks/:slug', (c) => { const l = base(c.params.slug); fit(c, l, chosen(c.query.get('i'), l.items)); });
  r.get('/match/:slug', (c) => { const l = base(c.params.slug, true); fit(c, l, chosen(c.query.get('i'), l.items)); });

  r.post('/looks/add', (c) => {
    const json = (c.req.headers.accept || '').includes('application/json'), auto = !c.f('look', 60), slug = c.f(auto ? 'with' : 'look', 80), all = String(c.f('i', 200)).split(',').map(Number), ids = [...new Set(c.form.getAll('on').map(Number))].slice(0, MAX_ITEMS), picks = Object.fromEntries(all.map((i) => [i, c.f(`v${i}`, 12)]));
    try {
      if (!ids.length) throw new ShopError('เลือกอย่างน้อย 1 ชิ้น');
      const lines = ids.map((id) => {
        const p = db.get('SELECT id, name, image FROM goods WHERE id = ? AND active = 1', id); if (!p) throw new ShopError('มีชิ้นที่ร้านไม่ได้ขายแล้ว สลับเป็นชิ้นอื่นก่อน');
        const v = db.get('SELECT id FROM variants WHERE id = ? AND product_id = ? AND active = 1', Number(c.f(`v${id}`, 12)) || 0, id); if (!v) throw new ShopError(`เลือกไซซ์ของ${p.name}ก่อน`); return { ...p, v: v.id };
      });
      if (!c.user) return askLogin(c, `/${auto ? 'match' : 'looks'}/${encodeURIComponent(slug)}?i=${all.filter(Number.isInteger).join(',')}`, json);
      // ใส่ได้ทุกชิ้นหรือไม่ใส่เลย จะได้ไม่ต้องไล่ดูว่าชิ้นไหนเข้าแล้วบ้าง
      const aside = db.tx(() => { const n = setAside(db, c.session.cart_id); for (const l of lines) { try { addToCart(db, c.session.cart_id, l.v, 1); } catch (e) { throw e instanceof ShopError ? new ShopError(`${l.name}: ${e.message}`) : e; } } if (!auto) db.run('UPDATE looks SET added = added + 1 WHERE slug = ?', slug); return n; }), note = asideNote(aside);
      const k = getCart(db, c.session.cart_id), n = `${num(lines.length)} ชิ้น`; if (!json) { c.flash(`ใส่ตะกร้าแล้ว ${n}${note ? ` ${note}` : ''}`); return c.redirect('/cart'); }
      return c.send(200, JSON.stringify({ count: cartCount(db, c.session.cart_id), name: 'ชุดที่แมตช์ไว้', kind: n, image: img(lines[0].image, 160), total: baht(k.subtotal), note, free: !c.cfg.free_from ? '' : k.toFree ? `ซื้ออีก ${baht(k.toFree)} ได้ส่งฟรี` : k.shipping ? '' : 'ได้ส่งฟรีแล้ว' }), 'application/json; charset=utf-8');
    } catch (e) {
      if (!(e instanceof ShopError)) throw e; if (json) return c.send(422, JSON.stringify({ error: e.message }), 'application/json; charset=utf-8');
      const l = base(slug, auto); return fit(c, l, chosen(c.f('i', 200), l.items), { picks, off: new Set(all.filter((i) => !ids.includes(i))), error: e.message, status: 422 });
    }
  });
}
