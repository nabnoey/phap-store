// ชุดแมตช์: ชุดตั้งต้นตามกระแส หาของแทนเมื่อชิ้นในชุดหมด และจัดชุดให้สินค้าที่ยังไม่อยู่ในชุดไหน
import { COLS, toneOf, styles } from './catalog.js';

export const MOODS = { cute: 'น่ารัก', fierce: 'เฟียส', chic: 'เก๋' };
// หน้าที่ของแต่ละชิ้นในชุด เรียงตามที่วางบนหน้าเว็บ ตั้งให้แต่ละหมวดได้ที่หน้าหมวดสินค้า
export const ROLES = { outer: 'ตัวนอก', top: 'เสื้อ', dress: 'เดรส', bottom: 'ท่อนล่าง', shoes: 'รองเท้า', bag: 'กระเป๋า', extra: 'ของแต่ง' };
export const MAX_ITEMS = 7;

// ชุดตั้งต้นของระบบ จัดตามที่เห็นใน SHEIN, Lemon8 และรายงานเทรนด์ ดูที่มาแต่ละชุดใน TRENDS.md
export const TRENDS_SEEN = Date.UTC(2026, 11, 30);
const OOTD = ['Lemon8 #ootdวันนี้ ธันวาคม 2569', 'https://www.lemon8-app.com/topic/7147522147861250049?region=th'], DEPOP = 'https://wwdthailand.com/fashion/depop-fashion-trends-2027-personal-style/', SHEIN = ['แนวเสื้อผ้าในหน้า Women Clothing ของ SHEIN', 'https://th.shein.com/RecommendSelection/Women-Clothing-sc-017172961.html'], TIE = 'https://www.lemon8-app.com/experience/%E0%B8%98%E0%B8%B5%E0%B8%A1-y2k-%E0%B9%80%E0%B8%A3%E0%B9%87%E0%B8%84%E0%B9%84%E0%B8%97?region=th';
export const DEFAULT_LOOKS = [
  { slug: 'butter-halter-day', mood: 'cute', tag: 'คล้องคอ', name: 'คล้องคอสีเนย', note: 'เสื้อคล้องคอสีเหลืองเนยกับยีนส์ซีด เติมแฟลตติดโบว์กับกระเป๋าชมพูนู้ดให้หวานพอดี', items: ['butter-halter', 'ripped-wide-jeans', 'ballet-bow-flats', 'nude-pink-bag', 'gold-flower-clip'], from: SHEIN[0], url: SHEIN[1] },
  { slug: 'cocoa-night', mood: 'fierce', tag: 'โทนน้ำตาล', name: 'โกโก้ทั้งตัว', note: 'ซาตินคอถ่วงกับกระโปรงกระดุมหน้า ไล่น้ำตาลหลายเฉดแล้วจบที่กระเป๋าพู่', items: ['cocoa-cowl-cami', 'cocoa-button-skirt', 'platform-boots', 'fringe-hobo', 'western-belt'], from: SHEIN[0], url: SHEIN[1] },
  { slug: 'stripe-denim', mood: 'chic', tag: 'ลายทาง', name: 'ลายทางวินเทจ', note: 'โปโลลายทางแดงครีมกับยีนส์ทรงบอลลูน ผ้าใบพื้นหนาช่วยเก็บลุค', items: ['maroon-stripe-polo', 'balloon-jeans', 'chunky-sneakers', 'black-crossbody', 'heart-chain-necklace'], from: SHEIN[0], url: SHEIN[1] },
  { slug: 'dot-cafe', mood: 'cute', tag: 'ลายจุด', name: 'ลายจุดไปคาเฟ่', note: 'เสื้อลายจุดเนื้อบางกับกระโปรงดำ โลฟเฟอร์กับถุงเท้าลูกไม้ทำให้ดูตั้งใจ', items: ['dot-mesh-top', 'black-skater-skirt', 'heeled-loafers', 'satchel', 'lace-socks'], from: SHEIN[0], url: SHEIN[1] },
  { slug: 'y2k-tie', mood: 'fierce', tag: 'Y2K', name: 'Y2K ผูกเนกไท', note: 'เชิ้ตครอปกับกระโปรงยีนส์ แล้วให้เนกไทสีสดเป็นตัวเอก', items: ['white-crop-shirt', 'denim-mini-skirt', 'platform-boots', 'sky-necktie', 'star-stud-belt'], from: 'Lemon8 แต่งตัว Y2K กับเนกไท', url: TIE },
  { slug: 'bow-lady', mood: 'cute', tag: 'คุณหนูติดโบว์', name: 'คุณหนูติดโบว์', note: 'แขนพอง ระบายลูกไม้ และโบว์ ครบสามอย่างที่ลุคหวานต้องมี', items: ['puff-bow-blouse', 'tulle-tier-skirt', 'ballet-bow-flats', 'nude-pink-bag', 'gold-flower-clip'], from: 'Lemon8 แต่งตัวสไตล์น่ารักง่ายๆ', url: 'https://www.lemon8-app.com/experience/%E0%B8%AA%E0%B9%84%E0%B8%95%E0%B8%A5%E0%B9%8C%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B9%81%E0%B8%95%E0%B9%88%E0%B8%87%E0%B8%95%E0%B8%B1%E0%B8%A7%E0%B9%83%E0%B8%AB%E0%B9%89%E0%B8%99%E0%B9%88%E0%B8%B2%E0%B8%A3%E0%B8%B1%E0%B8%81?region=th' },
  { slug: 'garland-denim', mood: 'chic', tag: 'ไทยสตรีท', name: 'มาลัยผมกับยีนส์', note: 'มาลัยมะลิรัดมวยต่ำ คู่กับเสื้อขาวและยีนส์ ไทยแบบสตรีท', items: ['white-baby-tee', 'ripped-wide-jeans', 'ballet-bow-flats', 'black-crossbody', 'jasmine-garland'], from: '9Conversations มาลัยรัดเกล้ากับสตรีทแวร์', url: 'https://9conversations.co/creator-effect-2026' },
  { slug: 'leopard-night', mood: 'fierce', tag: 'ร็อก', name: 'ลายเสือกับหนังดำ', note: 'ลุคพังก์ที่ใส่ไปคอนเสิร์ตได้ทั้งคืน', items: ['biker-jacket', 'leopard-mesh-top', 'cargo-leather-mini', 'triple-strap-mary-janes', 'heart-chain-necklace'], from: 'Lemon8 ลุค Y2K Punk', url: TIE },
  { slug: 'sky-plaid', mood: 'cute', tag: 'ลายสก๊อต', name: 'ฟ้าใสกับลายสก๊อต', note: 'เสื้อฟ้าตัวเล็กกับกระโปรงสก๊อตจีบ เติมโลฟเฟอร์กับกระเป๋าดำให้ไม่หวานเกิน', items: ['sky-zip-top', 'blue-plaid-mini', 'heeled-loafers', 'black-crossbody', 'lace-socks'], from: OOTD[0], url: OOTD[1] },
  { slug: 'boho-crochet', mood: 'chic', tag: 'คาวบอย', name: 'โบโฮลูกไม้ถัก', note: 'เชิ้ตโกโก้ผูกเอวกับกางเกงลูกไม้ชายพู่ คู่กับบูตคาวบอยและกระเป๋าพู่', items: ['cocoa-tie-shirt', 'crochet-shorts', 'cowboy-boots', 'fringe-hobo', 'pink-lens-glasses'], from: SHEIN[0], url: SHEIN[1] },
  { slug: 'lace-low-jeans', mood: 'fierce', tag: 'Y2K', name: 'ลูกไม้กับยีนส์เอวต่ำ', note: 'สายเดี่ยวลูกไม้โผล่พ้นขอบยีนส์นิดเดียว คาดเข็มขัดหมุดแล้วจบ', items: ['lace-cami', 'double-waist-jeans', 'chunky-sneakers', 'y2k-buckle-bag', 'star-stud-belt'], from: OOTD[0], url: OOTD[1] },
  { slug: 'after-ballet', mood: 'cute', tag: 'บัลเลต์คอร์', name: 'บัลเลต์หลังเลิกซ้อม', note: 'คาร์ดิแกนซิปกับกระโปรงบาน เลกวอร์มเมอร์ย่นๆ และบัลเลต์แฟลต', items: ['pink-zip-cardigan', 'black-skater-skirt', 'bow-flats', 'leg-warmers', 'satin-scrunchies'], from: 'Depop บัลเลต์แฟลตถูกค้นหาเพิ่ม 186%', url: DEPOP },
  { slug: 'chocolate-bow', mood: 'chic', tag: 'ลูกไม้', name: 'เดรสช็อกโกแลตผูกโบว์', note: 'เดรสตัวเดียวเด่นพอ ที่เหลือให้เรียบไว้ แฟลตขาวกับสร้อยจี้หัวใจก็จบ', items: ['chocolate-babydoll', 'ballet-bow-flats', 'y2k-buckle-bag', 'heart-chain-necklace'], from: SHEIN[0], url: SHEIN[1] },
  { slug: 'strapless-baggy', mood: 'fierce', tag: 'คาวบอย', name: 'เกาะอกกับยีนส์บากกี้', note: 'บนพอดีตัว ล่างหลวม เข็มขัดกับบูตคาวบอยช่วยให้ดูตั้งใจ', items: ['lace-trim-tube', 'balloon-jeans', 'cowboy-boots', 'western-belt', 'pink-lens-glasses'], from: OOTD[0], url: OOTD[1] },
  { slug: 'matcha-run', mood: 'chic', tag: 'คาเฟ่', name: 'มัทฉะกับยีนส์สามส่วน', note: 'เขียวสดกับยีนส์สีซีด ใส่หมวกแก๊ปแล้วไปต่อคิวคาเฟ่', items: ['green-baby-tee', 'denim-jorts', 'chunky-sneakers', 'satchel', 'washed-cap'], from: OOTD[0], url: OOTD[1] },
];

const COL = `${COLS}, k.slug type, COALESCE(k.parent_id, k.id) main, COALESCE(NULLIF(k.role, ''), NULLIF(m.role, ''), 'extra') role, (SELECT GROUP_CONCAT(t.tag, char(10)) FROM product_tags t WHERE t.product_id = p.id) tagged`, FROM = 'FROM goods p JOIN categories k ON k.id = p.category_id LEFT JOIN categories m ON m.id = k.parent_id';
const read = (p) => { const hex = (p.hexes || '').split(',')[0]; return { ...p, tags: p.tagged ? p.tagged.split('\n') : [], tone: /^#[0-9a-f]{6}$/i.test(hex) ? toneOf(hex) : '' }; };
const goods = (db, where, ...a) => db.all(`SELECT ${COL} ${FROM} WHERE ${where}`, ...a).map(read);
const PLACE = Object.keys(ROLES), place = (items) => items.map((p, i) => [PLACE.indexOf(p.role), i, p]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
const sum = (items) => items.reduce((a, p) => a + p.price, 0), marks = (list) => list.map(() => '?').join(',');
export const byIds = (db, ids) => { const by = new Map(ids.length ? goods(db, `p.active = 1 AND p.id IN (${marks(ids)})`, ...ids).map((p) => [p.id, p]) : []); return ids.map((i) => by.get(i)).filter(Boolean); };

// ของที่ใช้แทนกันได้: ประเภทเดียวกันมาก่อน แล้วดูสไตล์ของชุด สไตล์ที่มีร่วมกัน และโทนสี
export function swaps(db, want, { tag = '', not = [], max = 8 } = {}) {
  const skip = new Set([want.id, ...not]), near = (x) => (x.type === want.type ? 8 : 0) + (tag && x.tags.includes(tag) ? 5 : 0) + 2 * want.tags.filter((t) => x.tags.includes(t)).length + (x.tone === want.tone ? 1 : 0) + (x.featured ? 0.5 : 0);
  return goods(db, 'p.active = 1 AND COALESCE(k.parent_id, k.id) = ?', want.main).filter((x) => x.stock > 0 && x.role === want.role && !skip.has(x.id) && (want.role !== 'extra' || x.type === want.type)).map((x) => [near(x), x]).sort((a, b) => b[0] - a[0] || a[1].id - b[1].id).slice(0, max).map((x) => x[1]);
}
// ชิ้นที่หมดหรือเลิกขายถูกแทนด้วยชิ้นที่ใกล้ที่สุด ชุดจึงสั่งได้เสมอ gone บอกเจ้าของร้านว่าแทนอะไรไป
function fill(db, look, items) {
  const out = [], gone = [];
  for (const p of items) {
    if (p.active && p.stock > 0) { out.push(p); continue; }
    const alt = swaps(db, p, { tag: look.tag, not: [...items, ...out].map((x) => x.id), max: 1 })[0]; gone.push({ name: p.name, alt: alt?.name }); if (alt) out.push({ ...alt, instead: p.name });
  }
  const list = place(out); return { ...look, items: list, gone, total: sum(list), href: `/looks/${look.slug}` };
}
function load(db, ls) {
  if (!ls.length) return []; const by = Map.groupBy(db.all(`SELECT ${COL}, i.look_id ${FROM} JOIN look_items i ON i.product_id = p.id WHERE i.look_id IN (${marks(ls)}) ORDER BY i.sort, p.id`, ...ls.map((l) => l.id)).map(read), (p) => p.look_id);
  return ls.map((l) => fill(db, l, by.get(l.id) || []));
}
export const allLooks = (db) => load(db, db.all('SELECT * FROM looks ORDER BY sort, id'));
export const lookBy = (db, slug) => load(db, db.all('SELECT * FROM looks WHERE slug = ? AND active = 1', slug)).find((l) => l.items.length > 1);
// ชุดที่ลูกค้าเห็น ร้านที่ยังไม่ได้จัดชุดเอง ระบบจัดให้จากสไตล์ที่มีของ หรือจากสินค้าแนะนำถ้ายังไม่ได้ติดสไตล์
export function looks(db, { mood = '', max = 60 } = {}) {
  const ls = db.all(`SELECT * FROM looks WHERE active = 1 ${mood ? 'AND mood = ?' : ''} ORDER BY sort, id LIMIT ?`, ...(mood ? [mood] : []), max);
  if (ls.length || db.get('SELECT 1 x FROM looks')) return load(db, ls).filter((l) => l.items.length > 1);
  if (mood) return []; const n = Math.min(max, 8), by = styles(db).slice(0, n).map((t) => matchTag(db, t.tag)).filter(Boolean);
  return by.length ? by : goods(db, 'p.active = 1 ORDER BY p.featured DESC, p.created_at DESC, p.id').filter((p) => p.stock > 0 && ['top', 'dress', 'outer', 'bottom'].includes(p.role)).slice(0, n).map((p) => matchFor(db, p)).filter((l) => l.items.length > 1);
}

// จัดชุดรอบสินค้าหนึ่งชิ้น: เติมหน้าที่ที่ขาด เลือกของที่สไตล์เดียวกันก่อน และเลี่ยงสีซ้ำ
const NEEDS = { outer: ['top', 'bottom', 'shoes', 'bag'], top: ['bottom', 'shoes', 'bag', 'extra'], dress: ['shoes', 'bag', 'extra'], bottom: ['top', 'shoes', 'bag', 'extra'], shoes: ['top', 'bottom', 'bag'], bag: ['top', 'bottom', 'shoes'], extra: ['top', 'bottom', 'shoes'] };
export function matchFor(db, p, tag = p.tags[0] || '') {
  if (!p.stock) { const alt = swaps(db, p, { tag, max: 1 })[0]; return alt ? { ...matchFor(db, { ...alt, instead: p.name }, tag), name: `แมตช์กับ${p.name}`, href: `/match/${p.slug}` } : null; }
  const pool = goods(db, 'p.active = 1 AND p.id <> ?', p.id).filter((x) => x.stock > 0), out = [p];
  const fit = (x) => (tag && x.tags.includes(tag) ? 6 : 0) + 2 * p.tags.filter((t) => x.tags.includes(t)).length + (x.featured ? 1 : 0) - (!['white', 'black', ''].includes(x.tone) && out.some((y) => y.tone === x.tone) ? 1 : 0);
  for (const role of NEEDS[p.role]) { const best = pool.filter((x) => x.role === role).map((x) => [fit(x), (x.id * 7 + p.id) % 13, x]).sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2].id - b[2].id)[0]; if (best) out.push(best[2]); }
  const items = place(out); return { slug: '', mood: '', tag, name: `แมตช์กับ${p.name}`, note: tag ? `จัดให้จากของสไตล์ #${tag} ที่มีพร้อมส่ง` : 'จัดให้จากของที่มีพร้อมส่ง', auto: true, items, gone: [], total: sum(items), href: `/match/${p.slug}` };
}
export function matchTag(db, tag) {
  const p = goods(db, 'p.active = 1 AND EXISTS (SELECT 1 FROM product_tags t WHERE t.product_id = p.id AND t.tag = ?) ORDER BY p.featured DESC, p.id', tag).filter((x) => x.stock > 0).sort((a, b) => ['top', 'dress', 'outer', 'bottom', 'shoes', 'bag', 'extra'].indexOf(a.role) - ['top', 'dress', 'outer', 'bottom', 'shoes', 'bag', 'extra'].indexOf(b.role))[0];
  const m = p && matchFor(db, p, tag); return m && m.items.length > 1 ? { ...m, name: `ลุค${tag}` } : null;
}
// ชุดที่มีสินค้าชิ้นนี้อยู่ ถ้ายังไม่มีชุดไหนใช้ ระบบจัดให้หนึ่งชุด
export function looksWith(db, id, max = 2) {
  const ls = load(db, db.all('SELECT l.* FROM looks l JOIN look_items i ON i.look_id = l.id WHERE i.product_id = ? AND l.active = 1 ORDER BY l.sort, l.id', id)).filter((l) => l.items.length > 1).slice(0, max);
  if (ls.length) return ls; const [p] = byIds(db, [id]), m = p && matchFor(db, p); return m && m.items.length > 1 ? [m] : [];
}

const usable = (db, d) => d.items.map((slug) => db.get('SELECT id FROM products WHERE slug = ?', slug)?.id).filter(Boolean);
export const missingDefaults = (db) => { const have = new Set(db.all("SELECT preset FROM looks WHERE preset <> ''").map((x) => x.preset)); return DEFAULT_LOOKS.filter((d) => !have.has(d.slug) && usable(db, d).length > 1); };
// เติมเฉพาะชุดตั้งต้นที่ยังไม่มี ชุดที่ร้านแก้ไปแล้วไม่ถูกแตะ เรียกใน db.tx
export function addDefaults(db, now = Date.now()) {
  const list = missingDefaults(db); let sort = db.get('SELECT COALESCE(MAX(sort), -1) n FROM looks').n;
  for (const d of list) {
    const slug = db.get('SELECT 1 x FROM looks WHERE slug = ?', d.slug) ? `${d.slug}-${now.toString(36)}` : d.slug, id = Number(db.run('INSERT INTO looks (slug,name,mood,tag,note,preset,sort,created_at) VALUES (?,?,?,?,?,?,?,?)', slug, d.name, d.mood, d.tag, d.note, d.slug, sort += 1, now).lastInsertRowid);
    usable(db, d).forEach((p, i) => db.run('INSERT INTO look_items VALUES (?,?,?)', id, p, i));
  }
  return list.length;
}
