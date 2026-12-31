// รายการสินค้า: ตัวกรองทุกตัวเป็นลิงก์ กดแล้วได้ผลทันที ปิด JavaScript ก็ใช้ได้ และหน้าหมวดทั้งหมด
import { html, raw, baht, num } from '../../lib/html.js';
import { COLS, tones, TONES, styles, bestFirst, IN_CATEGORY, liveDeal } from '../../lib/catalog.js';
import { card, cats, pager, photo, round, sizeName } from '../../views/layout.js';
import { icon } from '../../views/icons.js';
import { timer } from './home.js';

const SORTS = { '': 'แนะนำ', best: 'ขายดี', new: 'มาใหม่', low: 'ราคาต่ำก่อน', high: 'ราคาสูงก่อน' };
const RANGES = [['', '200'], ['200', '400'], ['400', '700'], ['700', '']];
const like = (q) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;
// คำค้นเดียวหาได้ทั้งชื่อ คำอธิบาย เนื้อผ้า หมวด สไตล์ และชื่อสี
const MATCH = `(p.name LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\' OR p.material LIKE ? ESCAPE '\\' OR k.name LIKE ? ESCAPE '\\' OR m.name LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM product_tags t WHERE t.product_id = p.id AND t.tag LIKE ? ESCAPE '\\') OR EXISTS (SELECT 1 FROM variants v WHERE v.product_id = p.id AND v.active = 1 AND v.color LIKE ? ESCAPE '\\'))`;
const FROM = 'FROM goods p JOIN categories k ON k.id = p.category_id JOIN categories m ON m.id = COALESCE(k.parent_id, k.id)';

export default function (r, db) {
  r.get('/shop', (c) => {
    const g = (k) => (c.query.get(k) || '').trim().slice(0, 80), many = (k) => [...new Set(c.query.getAll(k).map((v) => v.trim().slice(0, 80)).filter(Boolean))].slice(0, 30);
    const q = { category: g('category'), q: g('q'), style: g('style'), min: g('min'), max: g('max'), sort: Object.hasOwn(SORTS, g('sort')) ? g('sort') : '', stock: g('stock') ? '1' : '', sale: g('sale') ? '1' : '', deal: g('deal') ? '1' : '' };
    const sizes = many('size'), have = tones(db), pickTones = many('tone').filter((t) => Object.hasOwn(have, t));
    for (const k of ['min', 'max']) if (!/^\d{1,7}$/.test(q[k])) q[k] = '';
    if (q.min && q.max && Number(q.min) > Number(q.max)) [q.min, q.max] = [q.max, q.min];
    const where = ['p.active = 1'], args = [], add = (sql, ...a) => { where.push(sql); args.push(...a); };
    if (q.category) add(IN_CATEGORY, q.category, q.category);
    if (q.q) add(MATCH, ...Array(7).fill(like(q.q)));
    if (q.style) add('EXISTS (SELECT 1 FROM product_tags t WHERE t.product_id = p.id AND t.tag = ?)', q.style);
    if (q.sale) add('p.compare_at > p.price'); if (q.deal) add('p.deal_id IS NOT NULL');
    const hexes = pickTones.flatMap((t) => have[t]), inn = (col, vs) => (vs.length ? ` AND v.${col} IN (${vs.map(() => '?').join(',')})` : '');
    if (sizes.length || hexes.length || q.stock) add(`EXISTS (SELECT 1 FROM variants v WHERE v.product_id = p.id AND v.active = 1${inn('size', sizes)}${inn('hex', hexes)}${q.stock ? ' AND v.stock > 0' : ''})`, ...sizes, ...hexes);
    if (q.min) add('p.price >= ?', Number(q.min)); if (q.max) add('p.price <= ?', Number(q.max));
    const from = `${FROM} WHERE ${where.join(' AND ')}`, order = { best: bestFirst(), new: 'p.created_at DESC, p.id', low: 'p.price, p.id', high: 'p.price DESC, p.id' }[q.sort] || 'p.featured DESC, p.created_at DESC, p.id';
    const total = db.get(`SELECT COUNT(*) n ${from}`, ...args).n, per = 24, pages = Math.max(1, Math.ceil(total / per)), at = Math.min(pages, Math.max(1, Number.parseInt(g('page'), 10) || 1));
    const items = db.all(`SELECT ${COLS} ${from} ORDER BY stock = 0, ${order} LIMIT ? OFFSET ?`, ...args, per, (at - 1) * per);

    const ks = cats(c), main = ks.find((k) => k.slug === q.category || k.kids.some((x) => x.slug === q.category)), type = main?.kids.find((x) => x.slug === q.category), scope = `FROM variants v JOIN goods p ON p.id = v.product_id JOIN categories k ON k.id = p.category_id WHERE v.active = 1 AND p.active = 1 ${q.category ? `AND ${IN_CATEGORY}` : ''}`, sa = q.category ? [q.category, q.category] : [];
    const allSizes = db.all(`SELECT v.size ${scope} GROUP BY v.size ORDER BY v.size GLOB '[0-9]*', CAST(v.size AS INTEGER), MIN(v.id)`, ...sa).map((x) => x.size), inScope = new Set(db.all(`SELECT DISTINCT v.hex ${scope}`, ...sa).map((x) => x.hex)), allTones = Object.keys(TONES).filter((t) => have[t]?.some((x) => inScope.has(x)));
    // ลิงก์ที่คงตัวกรองเดิมไว้ แล้วเปลี่ยนเฉพาะค่าที่ส่งเข้ามา
    const link = (over = {}) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ ...q, size: sizes, tone: pickTones, ...over })) for (const x of [v].flat()) if (x) u.append(k, x); return `/shop${u.size ? `?${u}` : ''}`; };
    const flip = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]), range = (a, b) => (a && b ? `${baht(a)} ถึง ${baht(b)}` : a ? `${baht(a)} ขึ้นไป` : `ไม่เกิน ${baht(b)}`);
    const chips = [...(q.q ? [[`“${q.q}”`, { q: '' }]] : []), ...(q.style ? [[`#${q.style}`, { style: '' }]] : []), ...(q.deal ? [['แฟลชเซล', { deal: '' }]] : []), ...(q.sale ? [['ลดราคา', { sale: '' }]] : []), ...sizes.map((v) => [sizeName(v), { size: flip(sizes, v) }]), ...pickTones.map((v) => [TONES[v][0], { tone: flip(pickTones, v) }]), ...(q.min || q.max ? [[range(q.min, q.max), { min: '', max: '' }]] : []), ...(q.stock ? [['มีของ', { stock: '' }]] : [])];
    const on = (yes) => (yes ? raw('aria-current="true"') : ''), group = (id, name, body, open = true) => html`<details class="facet" id="f-${id}" ${open ? 'open' : ''}><summary>${name}</summary>${body}</details>`;
    const dealNow = q.deal && liveDeal(db), title = q.q ? `ผลค้นหา “${q.q}”` : type?.name || main?.name || (q.style ? `#${q.style}` : q.deal ? dealNow?.name || 'แฟลชเซล' : q.sale ? 'ลดราคา' : q.sort === 'new' ? 'มาใหม่' : q.sort === 'best' ? 'ขายดี' : 'สินค้าทั้งหมด');
    const faces = q.q ? [] : main ? main.kids : ks, chosen = sizes.length + pickTones.length + (q.min || q.max ? 1 : 0) + (q.stock ? 1 : 0) + (q.style && main ? 1 : 0);
    c.render({ title: q.q ? `ค้นหา ${q.q}` : title }, html`<div class="container page page--list" data-list>
<nav class="crumbs" aria-label="ตำแหน่ง"><a href="/">หน้าแรก</a><a href="/shop">สินค้าทั้งหมด</a>${main ? html`<a href="/shop?category=${encodeURIComponent(main.slug)}">${main.name}</a>` : ''}</nav>
<div class="list-head"><h1 class="page-head" data-live="title">${title}</h1><p class="muted" role="status" data-live="count">${num(total)} แบบ</p>${dealNow ? timer(dealNow.ends_at) : ''}</div>
${faces.length > 1 ? html`<ul class="rounds rounds--row">${faces.map((k) => html`<li ${k.slug === q.category ? raw('class="is-on"') : ''}>${round(k, link({ category: k.slug === q.category && main ? main.slug : k.slug, size: [], page: '' }))}</li>`)}</ul>` : ''}
<div class="browse"><aside class="side" id="filters" aria-label="ตัวกรอง"><div class="side__head"><h2>ตัวกรอง</h2><a class="side__close" href="#list" aria-label="ปิดตัวกรอง" data-shut>${icon('close')}</a></div><div class="side__body">
${group('cat', 'หมวด', html`<ul class="treelist" data-live="f-cat"><li><a href="${link({ category: '', size: [] })}" ${on(!q.category)}>ทุกหมวด</a></li>${ks.map((k) => html`<li><a href="${link({ category: k.slug, size: [] })}" ${on(k.slug === q.category)}>${k.name}<span class="muted">${num(k.n)}</span></a>${k === main && k.kids.length ? html`<ul>${k.kids.map((x) => html`<li><a href="${link({ category: x.slug, size: [] })}" ${on(x.slug === q.category)}>${x.name}<span class="muted">${num(x.n)}</span></a></li>`)}</ul>` : ''}</li>`)}</ul>`)}
${allSizes.length ? group('size', 'ไซซ์', html`<div class="opts" data-live="f-size">${allSizes.map((v) => html`<a class="opt" href="${link({ size: flip(sizes, v) })}" ${on(sizes.includes(v))}>${v}</a>`)}</div>`) : ''}
${allTones.length ? group('tone', 'สี', html`<div class="opts opts--tone" data-live="f-tone">${allTones.map((t) => html`<a class="tone" href="${link({ tone: flip(pickTones, t) })}" ${on(pickTones.includes(t))}><span class="swatch" style="--swatch:${TONES[t][1]}"></span>${TONES[t][0]}</a>`)}</div>`) : ''}
${group('price', 'ราคา', html`<div class="opts opts--price" data-live="f-price">${RANGES.map(([a, b]) => { const yes = q.min === a && q.max === b; return html`<a class="opt" href="${link(yes ? { min: '', max: '' } : { min: a, max: b })}" ${on(yes)}>${range(a, b)}</a>`; })}</div><form class="range" method="get" action="/shop" data-range><span data-live="f-hidden">${Object.entries({ ...q, min: '', max: '', size: sizes, tone: pickTones }).flatMap(([k, v]) => [v].flat().filter(Boolean).map((x) => html`<input type="hidden" name="${k}" value="${x}">`))}</span><label class="visually-hidden" for="min">ราคาต่ำสุด</label><input id="min" name="min" inputmode="numeric" enterkeyhint="search" autocomplete="off" data-digits pattern="[0-9]*" title="ใส่ตัวเลขเท่านั้น" maxlength="7" placeholder="ต่ำสุด" value="${q.min}"><span aria-hidden="true">–</span><label class="visually-hidden" for="max">ราคาสูงสุด</label><input id="max" name="max" inputmode="numeric" enterkeyhint="search" autocomplete="off" data-digits pattern="[0-9]*" title="ใส่ตัวเลขเท่านั้น" maxlength="7" placeholder="สูงสุด" value="${q.max}"><button class="visually-hidden" type="submit" tabindex="-1">กรองราคา</button></form>`)}
${group('style', 'สไตล์', html`<div class="opts" data-live="f-style">${styles(db).map((t) => html`<a class="opt" href="${link({ style: q.style === t.tag ? '' : t.tag })}" ${on(q.style === t.tag)}>#${t.tag}</a>`)}</div>`)}
${group('more', 'อื่นๆ', html`<div class="opts" data-live="f-more"><a class="opt" href="${link({ deal: q.deal ? '' : '1' })}" ${on(q.deal)}>แฟลชเซล</a><a class="opt" href="${link({ sale: q.sale ? '' : '1' })}" ${on(q.sale)}>ลดราคา</a><a class="opt" href="${link({ stock: q.stock ? '' : '1' })}" ${on(q.stock)}>มีของเท่านั้น</a></div>`)}
</div><div class="side__foot"><a class="btn" href="${link({ size: [], tone: [], min: '', max: '', stock: '', style: '', sale: '', deal: '' })}" data-clear>ล้าง</a><a class="btn btn--primary" href="#list" data-shut><span data-live="go">${total ? `ดู ${num(total)} แบบ` : 'ไม่มีแบบที่ตรง'}</span></a></div></aside>
<div class="browse__main" id="list"><div class="sortbar"><nav class="sorts" aria-label="เรียงตาม" data-live="sorts">${Object.entries(SORTS).map(([k, n]) => html`<a href="${link({ sort: k })}" ${on(q.sort === k)}>${n}</a>`)}</nav><a class="btn btn--small sortbar__open" href="#filters" data-open>${icon('filter')}ตัวกรอง<span data-live="chosen">${chosen ? html`<b class="ic__n">${num(chosen)}</b>` : ''}</span></a></div>
<div data-live="chips">${chips.length ? html`<ul class="chips" aria-label="ตัวกรองที่ใช้อยู่">${chips.map(([t, over]) => html`<li><a class="chip" href="${link(over)}" aria-label="เอาตัวกรอง ${t} ออก">${t}${icon('close')}</a></li>`)}<li><a class="chips__clear" href="${q.category ? `/shop?category=${encodeURIComponent(q.category)}` : '/shop'}">ล้างทั้งหมด</a></li></ul>` : ''}</div>
<div class="results" data-live="results">${items.length ? html`<ul class="grid grid--list">${items.map((p) => html`<li>${card(c, p, { sizes: '(min-width: 80rem) 16rem, (min-width: 64rem) 22vw, (min-width: 40rem) 31vw, 46vw' })}</li>`)}</ul>${pager(c, at, pages)}` : html`<div class="empty"><h2>ไม่มีสินค้าที่ตรงกับตัวกรองนี้</h2><p>${q.deal && !dealNow ? 'ตอนนี้ไม่มีแฟลชเซล ลองดูของลดราคาแทน' : 'ลองเอาตัวกรองออกบางอัน หรือค้นด้วยคำที่สั้นลง'}</p><a class="btn" href="${q.deal && !dealNow ? '/shop?sale=1' : '/shop'}">${q.deal && !dealNow ? 'ดูของลดราคา' : 'ดูสินค้าทั้งหมด'}</a></div>`}</div></div></div></div>`);
  });

  r.get('/categories', (c) => {
    const ks = cats(c), tags = styles(db);
    c.render({ title: 'หมวดทั้งหมด', bodyClass: 'cats-page' }, html`<div class="container page cats"><h1 class="page-head">หมวดทั้งหมด</h1><div class="cats__in"><nav class="cats__rail" aria-label="หมวดหลัก" data-spy>${ks.map((k) => html`<a href="#${k.slug}">${k.name}</a>`)}${tags.length ? html`<a href="#styles">สไตล์</a>` : ''}</nav><div class="cats__main">${ks.map((k) => html`<section id="${k.slug}"><div class="split-head"><h2>${k.name}</h2><a href="/shop?category=${encodeURIComponent(k.slug)}">ดูทั้งหมด ${num(k.n)} แบบ</a></div><ul class="rounds">${(k.kids.length ? k.kids : [k]).map((x) => html`<li>${round(x, `/shop?category=${encodeURIComponent(x.slug)}`)}</li>`)}</ul></section>`)}
${tags.length ? html`<section id="styles"><h2>สไตล์</h2><ul class="words words--big">${tags.map((t) => html`<li><a href="/shop?style=${encodeURIComponent(t.tag)}">#${t.tag} <span class="muted">${num(t.n)}</span></a></li>`)}</ul></section>` : ''}</div></div></div>`);
  });

  // คำแนะนำระหว่างพิมพ์ในช่องค้นหา
  r.get('/suggest', (c) => {
    const q = (c.query.get('q') || '').trim().slice(0, 40), L = like(q); if (!q) return c.send(200, '{"words":[],"goods":[]}', 'application/json; charset=utf-8');
    const words = [...db.all("SELECT k.name text, k.slug, m.name parent FROM categories k LEFT JOIN categories m ON m.id = k.parent_id WHERE k.name LIKE ? ESCAPE '\\' AND EXISTS (SELECT 1 FROM products p JOIN categories x ON x.id = p.category_id WHERE p.active = 1 AND (x.id = k.id OR x.parent_id = k.id)) ORDER BY k.parent_id IS NULL, k.sort LIMIT 4", L).map((k) => ({ text: k.text, note: k.parent ? `ใน${k.parent}` : 'หมวด', href: `/shop?category=${encodeURIComponent(k.slug)}` })), ...db.all("SELECT name, slug FROM looks WHERE active = 1 AND (name LIKE ? ESCAPE '\\' OR tag LIKE ? ESCAPE '\\') ORDER BY sort LIMIT 2", L, L).map((l) => ({ text: l.name, note: 'ชุดแมตช์', href: `/looks/${l.slug}` })), ...styles(db).filter((t) => t.tag.includes(q)).slice(0, 2).map((t) => ({ text: `#${t.tag}`, note: 'สไตล์', href: `/shop?style=${encodeURIComponent(t.tag)}` }))];
    const goods = db.all(`SELECT p.name, p.slug, p.price, p.image ${FROM} WHERE p.active = 1 AND ${MATCH} ORDER BY p.name LIKE ? ESCAPE '\\' DESC, p.featured DESC, p.id LIMIT 5`, ...Array(7).fill(L), L).map((p) => ({ name: p.name, href: `/p/${p.slug}`, price: baht(p.price), image: p.image.replaceAll('{w}', '160') }));
    c.send(200, JSON.stringify({ words, goods }), 'application/json; charset=utf-8', { 'cache-control': 'no-store' });
  });
  // เพิ่งดูไป: เบราว์เซอร์จำรหัสสินค้าไว้เอง ร้านไม่ได้เก็บ
  r.get('/seen', (c) => {
    const ids = [...new Set((c.query.get('ids') || '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 10), by = new Map(ids.length ? db.all(`SELECT ${COLS} FROM goods p WHERE p.active = 1 AND p.id IN (${ids.map(() => '?').join(',')})`, ...ids).map((p) => [p.id, p]) : []);
    const ps = ids.map((i) => by.get(i)).filter(Boolean); c.send(200, String(ps.length ? html`<ul class="grid grid--rail">${ps.map((p) => html`<li>${card(c, p)}</li>`)}</ul>` : ''), undefined, { 'cache-control': 'no-store' });
  });
}
