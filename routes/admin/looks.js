// ชุดแมตช์: จัดเอง ให้ระบบจัดจากสไตล์ หรือใช้ชุดตั้งต้นตามกระแสที่มากับระบบ
import { html, raw, num, baht, date } from '../../lib/html.js';
import { HttpError } from '../../lib/http.js';
import { ShopError } from '../../lib/store.js';
import { styles } from '../../lib/catalog.js';
import { DEFAULT_LOOKS, MAX_ITEMS, MOODS, TRENDS_SEEN, addDefaults, allLooks, matchTag, missingDefaults } from '../../lib/looks.js';
import { csrf, field } from '../../views/layout.js';
import { show, head, tag, pics, empty, select, area, picker, pickable } from '../../views/admin.js';
import { icon } from '../../views/icons.js';

const TONE = { cute: 'pink', fierce: 'ink', chic: 'butter' }, from = new Map(DEFAULT_LOOKS.map((d) => [d.slug, d]));
export default function ({ get, post }, db) {
  const find = (c) => { const l = db.get('SELECT * FROM looks WHERE id = ?', Number(c.params.id) || 0); if (!l) throw new HttpError(404, 'ไม่พบชุดนี้แล้ว'); return l; };
  get('marketing', '/admin/looks', (c) => {
    const ls = allLooks(db), miss = missingDefaults(db).length;
    const act = (l, go, name, o = {}) => html`<button class="${o.icon ? 'iconbtn' : 'link'}" name="do" value="${go}" type="submit" aria-label="${name} ${l.name}" ${o.off ? 'disabled' : ''}>${o.icon ? icon(o.icon) : name}</button>`;
    show(c, 'แมตช์ชุด', html`${head('แมตช์ชุด', { note: 'สี่ชุดแรกขึ้นหน้าแรก ทุกชุดอยู่ในหน้าแมตช์ชุด ชิ้นไหนหมด ระบบหยิบชิ้นใกล้เคียงมาแทนให้เอง', actions: html`${miss ? html`<form method="post" action="/admin/looks/restore">${csrf(c)}<button class="btn" type="submit">${icon('returns')}คืนชุดตั้งต้น ${num(miss)} ชุด</button></form>` : ''}<a class="btn btn--primary" href="/admin/looks/new">${icon('plus')}จัดชุดใหม่</a>` })}
${ls.length ? html`<section class="card card--list">${ls.map((l, i) => { const d = from.get(l.preset); return html`<div class="lookrow ${l.active ? '' : 'is-off'}">${pics(l.items, 5)}<div class="lookrow__what"><p><a class="strong" href="/admin/looks/${l.id}">${l.name}</a> ${tag(TONE[l.mood], MOODS[l.mood])}${l.active ? '' : tag('clay', 'ซ่อนอยู่')}</p><p class="muted">${num(l.items.length)} ชิ้น ${baht(l.total)}${l.added ? ` ลูกค้าใส่ทั้งชุดแล้ว ${num(l.added)} ครั้ง` : ''}</p>${l.gone.length ? html`<p class="late">${l.gone.map((g, n) => `${n ? ' ' : ''}${g.name}หมด ${g.alt ? `ใช้${g.alt}แทน` : 'ยังไม่มีของแทน'}`)}</p>` : ''}${l.items.length < 2 ? html`<p class="late">เหลือของไม่ถึง 2 ชิ้น หน้าร้านจึงยังไม่โชว์ชุดนี้</p>` : ''}${d ? html`<p class="muted">เทรนด์จาก <a href="${d.url}" rel="noreferrer noopener" target="_blank">${d.from}</a></p>` : ''}</div>
<form class="lookrow__act" method="post" action="/admin/looks/${l.id}">${csrf(c)}${act(l, 'up', 'เลื่อนขึ้น', { icon: 'up', off: !i })}${act(l, 'down', 'เลื่อนลง', { icon: 'down', off: i === ls.length - 1 })}${act(l, 'toggle', l.active ? 'ซ่อน' : 'แสดง')}<a class="link" href="/admin/looks/${l.id}" aria-label="แก้ ${l.name}">แก้</a></form></div>`; })}</section><p class="muted">ชุดตั้งต้นจัดตามเทรนด์ที่ดูเมื่อ ${date(TRENDS_SEEN)}</p>` : html`<section class="card">${empty('match', 'ยังไม่มีชุดที่จัดไว้', 'ระหว่างนี้หน้าร้านจะแมตช์ให้เองจากสไตล์ที่ติดไว้กับสินค้า', html`<a class="btn btn--primary" href="/admin/looks/new">จัดชุดแรก</a>`)}</section>`}`);
  });

  const page = (c, error) => {
    const isNew = c.params.id === 'new', l = isNew ? null : find(c), all = styles(db), want = isNew && !error ? all.find((t) => t.tag === c.query.get('style'))?.tag : '', auto = want ? matchTag(db, want) : null;
    const ids = error ? c.form.getAll('p').map(Number) : l ? db.all('SELECT product_id id FROM look_items WHERE look_id = ? ORDER BY sort', l.id).map((x) => x.id) : auto ? auto.items.map((p) => p.id) : (c.query.get('ids') || '').split(',').map(Number), on = new Set(ids);
    const v = error ? { name: c.f('name', 60), mood: c.f('mood', 10), tag: c.f('tag', 24), note: c.f('note', 140) } : l || { name: auto?.name || '', mood: 'cute', tag: want || '', note: '' };
    show(c, isNew ? 'จัดชุดใหม่' : l.name, html`${head(isNew ? 'จัดชุดใหม่' : l.name, { back: ['/admin/looks', 'ชุดทั้งหมด'], after: isNew ? '' : tag(l.active ? 'moss' : 'clay', l.active ? 'แสดงอยู่' : 'ซ่อนอยู่'), actions: l?.active ? html`<a class="btn" href="/looks/${l.slug}">${icon('eye')}ดูหน้าร้าน</a>` : '' })}${error ? html`<p class="alert" role="alert">${error}</p>` : ''}
${isNew && all.length ? html`<section class="card card--quiet"><h2>ให้ระบบจัดให้ก่อน</h2><p>เลือกสไตล์ แล้วระบบหยิบของที่มีพร้อมส่งมาให้ครบชุด แก้ต่อได้ทุกชิ้น</p><p class="chips">${all.slice(0, 12).map((t) => html`<a class="chip" href="/admin/looks/new?style=${encodeURIComponent(t.tag)}" ${t.tag === want ? raw('aria-current="true"') : ''}>#${t.tag}</a>`)}</p></section>` : ''}
<form method="post" action="/admin/looks/${isNew ? 'new' : l.id}" data-look="${MAX_ITEMS}">${csrf(c)}<div class="split split--order"><section class="card card--list"><div class="card__head"><h2>เลือกของในชุด</h2></div>${picker(pickable(db), on)}</section>
<div class="stack stack--stick"><section class="card"><h2>รายละเอียดชุด</h2>${field('name', 'ชื่อชุด', { value: v.name, attrs: 'maxlength="60"' })}${select('mood', 'มู้ด', Object.entries(MOODS), v.mood)}${select('tag', 'สไตล์', [['', 'ไม่ระบุ'], ...all.map((t) => [t.tag, `#${t.tag}`])], v.tag, { hint: 'ใช้เลือกของแทนเวลาชิ้นในชุดหมด' })}${area('note', 'คำแนะนำสั้นๆ', { value: v.note, rows: 2, max: 140 })}<div class="with-js"><p class="pics" data-lookpics></p><p class="strong" data-looksum></p></div></section></div></div>
${isNew ? '' : html`<section class="card card--quiet"><details class="more"><summary>ลบชุดนี้</summary><div class="act"><p>สินค้าในชุดยังอยู่ครบ หายเฉพาะชุดที่จัดไว้</p><button class="btn btn--danger" type="submit" form="remove">${icon('trash')}ยืนยันลบ</button></div></details></section>`}
<div class="savebar"><p data-chosen>เลือก 2 ถึง ${num(MAX_ITEMS)} ชิ้น</p><button class="btn btn--primary" type="submit">${icon('check')}${isNew ? 'เพิ่มชุด' : 'บันทึกชุด'}</button></div></form>${isNew ? '' : html`<form id="remove" method="post" action="/admin/looks/${l.id}">${csrf(c)}<input type="hidden" name="do" value="delete"></form>`}`, error ? 422 : 200);
  };
  get('marketing', '/admin/looks/:id', (c) => page(c));
  post('marketing', '/admin/looks/restore', (c) => { const n = db.tx(() => addDefaults(db)); if (n) c.log('คืนชุดตั้งต้น', `${num(n)} ชุด`, '/admin/looks'); c.flash(n ? `เพิ่มชุดตั้งต้นกลับมา ${num(n)} ชุดแล้ว` : 'มีชุดตั้งต้นครบแล้ว'); c.redirect('/admin/looks'); });
  post('marketing', '/admin/looks/:id', (c) => {
    const go = c.f('do', 8), isNew = c.params.id === 'new', l = isNew ? null : find(c), now = Date.now();
    if (l && go === 'delete') { db.run('DELETE FROM looks WHERE id = ?', l.id); c.log('ลบชุดแมตช์', l.name); c.flash(`ลบ “${l.name}” แล้ว`); return c.redirect('/admin/looks'); }
    if (l && go === 'toggle') { db.run('UPDATE looks SET active = 1 - active WHERE id = ?', l.id); c.log(l.active ? 'ซ่อนชุดแมตช์' : 'แสดงชุดแมตช์', l.name, `/admin/looks/${l.id}`); c.flash(l.active ? `ซ่อน “${l.name}” แล้ว` : `“${l.name}” ขึ้นหน้าร้านแล้ว`); return c.redirect('/admin/looks'); }
    if (l && (go === 'up' || go === 'down')) { const ids = db.all('SELECT id FROM looks ORDER BY sort, id').map((x) => x.id), i = ids.indexOf(l.id), j = i + (go === 'up' ? -1 : 1); if (ids[j]) { [ids[i], ids[j]] = [ids[j], ids[i]]; db.tx(() => ids.forEach((id, n) => db.run('UPDATE looks SET sort = ? WHERE id = ?', n, id))); } return c.redirect('/admin/looks'); }
    try {
      const name = c.f('name', 60), mood = c.f('mood', 10), t = c.f('tag', 24), note = c.f('note', 140), ids = [...new Set(c.form.getAll('p').map(Number))].filter((n) => Number.isInteger(n) && db.get('SELECT 1 x FROM products WHERE id = ?', n));
      if (name.length < 2) throw new ShopError('ตั้งชื่อชุด เช่น Y2K ผูกเนกไท'); if (!Object.hasOwn(MOODS, mood)) throw new ShopError('เลือกมู้ดของชุด'); if (t && !styles(db).some((x) => x.tag === t)) throw new ShopError('ไม่พบสไตล์นี้');
      if (ids.length < 2) throw new ShopError('ชุดหนึ่งต้องมีอย่างน้อย 2 ชิ้น'); if (ids.length > MAX_ITEMS) throw new ShopError(`ชุดหนึ่งมีได้ไม่เกิน ${num(MAX_ITEMS)} ชิ้น ตอนนี้เลือกไว้ ${num(ids.length)} ชิ้น`);
      const id = db.tx(() => {
        let k = l?.id; if (k) db.run('UPDATE looks SET name = ?, mood = ?, tag = ?, note = ? WHERE id = ?', name, mood, t, note, k);
        else { k = Number(db.run('INSERT INTO looks (slug,name,mood,tag,note,sort,created_at) VALUES (?,?,?,?,?,(SELECT COALESCE(MIN(sort), 0) - 1 FROM looks),?)', `new-${now.toString(36)}`, name, mood, t, note, now).lastInsertRowid); db.run('UPDATE looks SET slug = ? WHERE id = ?', `set-${k}`, k); }
        db.run('DELETE FROM look_items WHERE look_id = ?', k); ids.forEach((p, i) => db.run('INSERT INTO look_items VALUES (?,?,?)', k, p, i)); return k;
      });
      c.log(l ? 'แก้ชุดแมตช์' : 'จัดชุดแมตช์', name, `/admin/looks/${id}`); c.flash(l ? `บันทึก “${name}” แล้ว` : `เพิ่ม “${name}” ไว้บนสุดแล้ว`); c.redirect('/admin/looks');
    } catch (e) { if (!(e instanceof ShopError)) throw e; page(c, e.message); }
  });
}
