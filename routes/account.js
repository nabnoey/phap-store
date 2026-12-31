import { html, raw, baht, date, num } from '../lib/html.js';
import { COLS } from '../lib/catalog.js';
import { safePath } from '../lib/http.js';
import { landing, roleOf } from '../lib/staff.js';
import { back, csrf, field, card, from, leaveButton, photo, sizeName, stars } from '../views/layout.js';
import { shots } from '../views/reviews.js';
import { EDITS_MAX, shotsOf } from '../lib/reviews.js';
import { icon } from '../views/icons.js';
import { gotIt } from './checkout.js';
import { PASS_HINT, PASS_RULES, passMisses, RESET_MIN, DAY, makeReset, findReset, useReset, hashPassword, verifyPassword, login, createSession, limiter } from '../lib/auth.js';
import { validateAddress, phoneOf, PHONE_HELP, ShopError, STATUS } from '../lib/store.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const needUser = (c) => { if (!c.user) c.redirect(`/login?next=${encodeURIComponent(c.req.method === 'GET' ? c.path : '/account')}`); };

// ตั้งรหัสใหม่: บอกกติกาบรรทัดเดียว ขาดอะไรค่อยเตือนเฉพาะข้อนั้น และช่องพิมพ์ซ้ำกันพิมพ์ผิด
const RULES = JSON.stringify({ hint: PASS_HINT, rules: PASS_RULES }), PASS_ATTRS = 'autocomplete="new-password" maxlength="200"';
const newPass = (label, e = {}) => html`${field('password', label, { type: 'password', error: e.password, hint: PASS_HINT, attrs: PASS_ATTRS })}${field('confirm', `ยืนยัน${label}`, { type: 'password', error: e.confirm, about: 'passmatch', attrs: PASS_ATTRS })}<p class="passmatch" id="passmatch" role="status" data-match hidden></p>`;
const checkPass = (c) => { const pw = c.f('password', 200), miss = passMisses(pw), e = {}; if (miss.length) e.password = `รหัสผ่านควรมี${miss.join(' และ')}`; if (pw !== c.f('confirm', 200)) e.confirm = 'รหัสผ่านสองช่องไม่ตรงกัน'; return e; };

// ร้านเดโมบนโฮสต์ฟรีล้างข้อมูลเมื่อหลับ คนที่เคยสมัครไว้จะงงว่าบัญชีหายไปไหน
const wiped = (c) => (c.lasting ? '' : ' ร้านนี้เป็นเดโม บัญชีที่สมัครไว้ถูกล้างเมื่อร้านหลับหรืออัปเดต ถ้าเคยสมัครแล้ว สมัครใหม่ได้เลย');

export default function (r, db) {
  const tries = limiter(8, 15 * 6e4);
  const next = (c) => safePath(c.query.get('next') || c.f?.('next'), '/'), enter = (c, role, text) => { const to = landing(role, next(c)); if (to === '/' && text) c.flash(text); c.redirect(to); };
  const loginPage = (c, v = {}, error, status = 200) => c.render({ title: 'เข้าสู่ระบบ' }, html`<div class="container page narrow box">${from(c, '/')}<h1 class="page-head">เข้าสู่ระบบ</h1>${error ? html`<p class="alert" role="alert">${error}</p>` : ''}<form class="form" method="post" action="/login">${csrf(c)}<input type="hidden" name="next" value="${next(c)}">${field('email', 'อีเมล', { value: v.email, type: 'email', attrs: 'autocomplete="email"' })}${field('password', 'รหัสผ่าน', { type: 'password', attrs: 'autocomplete="current-password"' })}<p class="forgot"><a href="/forgot">ลืมรหัสผ่าน</a></p><button class="btn btn--primary" type="submit">เข้าสู่ระบบ</button></form><p>ยังไม่มีบัญชี <a href="/register?next=${encodeURIComponent(next(c))}">สมัครสมาชิก</a></p></div>`, status);
  r.get('/login', (c) => (c.user ? enter(c, c.staff) : loginPage(c)));
  r.post('/login', async (c) => {
    const email = c.f('email').toLowerCase(), keys = [`e:${email}`, `i:${c.ip}`];
    if (keys.some((k) => tries.blocked(k))) return loginPage(c, { email }, 'ลองผิดหลายครั้งเกินไป รอ 15 นาทีแล้วลองใหม่', 429);
    const u = db.get('SELECT id, name, pass, role FROM users WHERE email = ?', email);
    if (!(await verifyPassword(c.f('password', 200), u?.pass))) { keys.forEach((k) => tries.fail(k)); return loginPage(c, { email }, `อีเมลหรือรหัสผ่านไม่ถูกต้อง${wiped(c)}`, 401); }
    keys.forEach((k) => tries.clear(k)); c.use(login(db, c.session, u.id));
    enter(c, roleOf(db, u), `เข้าสู่ระบบแล้ว สวัสดี ${u.name}`);
  });

  const regPage = (c, v = {}, errors = {}, status = 200) => c.render({ title: 'สมัครสมาชิก' }, html`<div class="container page narrow box">${from(c, '/')}<h1 class="page-head">สมัครสมาชิก</h1><form class="form" method="post" action="/register" data-newpass="${RULES}">${csrf(c)}<input type="hidden" name="next" value="${next(c)}">${field('name', 'ชื่อ', { value: v.name, error: errors.name, attrs: 'autocomplete="name"' })}${field('email', 'อีเมล', { value: v.email, error: errors.email, type: 'email', attrs: 'autocomplete="email"' })}${newPass('รหัสผ่าน', errors)}<button class="btn btn--primary" type="submit">สมัครสมาชิก</button></form><p>มีบัญชีแล้ว <a href="/login?next=${encodeURIComponent(next(c))}">เข้าสู่ระบบ</a></p></div>`, status);
  r.get('/register', (c) => (c.user ? enter(c, c.staff) : regPage(c)));
  r.post('/register', async (c) => {
    const v = { name: c.f('name', 80), email: c.f('email').toLowerCase() }, pw = c.f('password', 200), e = checkPass(c);
    if (v.name.length < 2) e.name = 'กรอกชื่ออย่างน้อย 2 ตัวอักษร';
    if (!EMAIL.test(v.email)) e.email = 'กรอกอีเมลให้ครบ เช่น name@example.com';
    else if (db.get('SELECT 1 x FROM users WHERE email = ?', v.email)) e.email = 'อีเมลนี้มีบัญชีแล้ว ลองเข้าสู่ระบบ';
    if (Object.keys(e).length) return regPage(c, v, e, 422);
    const pass = await hashPassword(pw);
    if (db.get('SELECT 1 x FROM users WHERE email = ?', v.email)) return regPage(c, v, { email: 'อีเมลนี้มีบัญชีแล้ว ลองเข้าสู่ระบบ' }, 422);
    const id = Number(db.run('INSERT INTO users (email,name,pass,created_at) VALUES (?,?,?,?)', v.email, v.name, pass, Date.now()).lastInsertRowid);
    c.use(login(db, c.session, id)); enter(c, null, `สมัครสมาชิกแล้ว ยินดีต้อนรับ ${v.name}`);
  });
  // ลืมรหัสผ่าน: บอกตรงๆ ว่าไม่มีบัญชีหรือส่งไม่สำเร็จ (หน้าสมัครก็บอกอยู่แล้วว่าอีเมลไหนมีบัญชี) และจำกัดจำนวนกันคนเอา Gmail ของร้านไปรบกวนคนอื่น
  const asked = limiter(4, 36e5), fromIp = limiter(12, 36e5), daily = limiter(40, DAY), plain = (c, title, body, status = 200) => { c.res.setHeader('referrer-policy', 'no-referrer'); c.render({ title }, html`<div class="container page narrow box">${body}</div>`, status); };
  const forgotPage = (c, email = '', error, status = 200) => plain(c, 'ลืมรหัสผ่าน', html`${back('/login', 'เข้าสู่ระบบ')}<h1 class="page-head">ลืมรหัสผ่าน</h1>${c.mail ? html`<p>ใส่อีเมลที่ใช้สมัคร เราจะส่งลิงก์ไปให้ตั้งรหัสใหม่</p><form class="form" method="post" action="/forgot">${csrf(c)}${field('email', 'อีเมล', { value: email, error, type: 'email', attrs: 'autocomplete="email"' })}<button class="btn btn--primary" type="submit">ส่งลิงก์</button></form>` : html`<p>ร้านนี้ยังส่งอีเมลไม่ได้ ติดต่อร้านที่ ${c.cfg.phone} หรือ ${c.cfg.email}</p>`}`, status);
  r.get('/forgot', (c) => forgotPage(c));
  r.post('/forgot', async (c) => {
    if (!c.mail) return forgotPage(c);
    const email = c.f('email').toLowerCase(); if (!EMAIL.test(email)) return forgotPage(c, email, 'กรอกอีเมลให้ครบ เช่น name@example.com', 422);
    if (fromIp.blocked(c.ip) || asked.blocked(email)) return forgotPage(c, email, 'ขอลิงก์หลายครั้งเกินไป รอ 1 ชั่วโมงแล้วลองใหม่', 429);
    fromIp.fail(c.ip); const u = db.get('SELECT id, email, name FROM users WHERE email = ?', email);
    if (!u) return forgotPage(c, email, html`ไม่พบบัญชีที่ใช้อีเมลนี้${wiped(c)} <a href="/register">สมัครสมาชิก</a>`, 404);
    if (daily.blocked('all')) return forgotPage(c, email, `วันนี้ร้านส่งอีเมลครบจำนวนแล้ว ลองใหม่พรุ่งนี้ หรือติดต่อร้านที่ ${c.cfg.phone}`, 429);
    asked.fail(email); daily.fail('all');
    try { await c.mail({ to: u.email, name: u.name, link: `${c.base}/reset/${makeReset(db, u.id)}` }); } catch (e) { console.error('ส่งอีเมลตั้งรหัสใหม่ไม่สำเร็จ:', e.message); return forgotPage(c, email, 'ส่งอีเมลไม่สำเร็จ ลองใหม่อีกครั้งในอีกสักครู่', 502); }
    plain(c, 'ดูอีเมลของคุณ', html`${back('/login', 'เข้าสู่ระบบ')}<h1 class="page-head">ดูอีเมลของคุณ</h1><p>ส่งลิงก์ตั้งรหัสใหม่ไปที่ <b>${email}</b> แล้ว ใช้ได้ภายใน ${RESET_MIN} นาที</p><p class="muted">ไม่เจออีเมลใน 5 นาที ลองดูในกล่องสแปม</p>`);
  });
  const resetPage = (c, u, e = {}, status = 200) => plain(c, 'ตั้งรหัสผ่านใหม่', html`<h1 class="page-head">ตั้งรหัสผ่านใหม่</h1><p>ของบัญชี <b>${u.email}</b></p><form class="form" method="post" action="/reset/${c.params.token}" data-newpass="${RULES}">${csrf(c)}<input type="hidden" name="username" value="${u.email}" autocomplete="username">${newPass('รหัสผ่านใหม่', e)}<button class="btn btn--primary" type="submit">บันทึกรหัสใหม่</button></form>`, status);
  const deadLink = (c) => plain(c, 'ลิงก์ใช้ไม่ได้แล้ว', html`<h1 class="page-head">ลิงก์นี้ใช้ไม่ได้แล้ว</h1><p>ลิงก์ใช้ได้ครั้งเดียวและภายใน ${RESET_MIN} นาที ขอลิงก์ใหม่ได้เลย</p><p><a class="btn btn--primary" href="/forgot">ขอลิงก์ใหม่</a></p>`, 410);
  // เปิดลิงก์เฉยๆ ยังไม่ถือว่าใช้ เพราะโปรแกรมอีเมลบางตัวเปิดลิงก์ตรวจให้ก่อน
  r.get('/reset/:token', (c) => { const u = findReset(db, c.params.token); return u ? resetPage(c, u) : deadLink(c); });
  r.post('/reset/:token', async (c) => {
    const u = findReset(db, c.params.token); if (!u) return deadLink(c); const e = checkPass(c); if (e.password || e.confirm) return resetPage(c, u, e, 422);
    if (!useReset(db, c.params.token, await hashPassword(c.f('password', 200)))) return deadLink(c);
    tries.clear(`e:${u.email.toLowerCase()}`); if (c.session.user_id === u.id) c.use(createSession(db)); c.flash('ตั้งรหัสใหม่แล้ว เข้าสู่ระบบด้วยรหัสใหม่ได้เลย'); c.redirect('/login');
  });
  r.post('/logout', (c) => { db.run('DELETE FROM sessions WHERE id = ?', c.session.id); c.use(createSession(db)); c.redirect('/'); });

  const MENU = [['/account', 'ออเดอร์ของฉัน', 'orders'], ['/account/wishlist', 'รายการที่ชอบ', 'heart'], ['/account/addresses', 'ที่อยู่จัดส่ง', 'truck'], ['/account/profile', 'ข้อมูลส่วนตัว', 'user']];
// จอคอมมีเมนูด้านข้าง จอมือถือหน้าฉันมีรายการเมนูเรียงลงมา หน้าย่อยมีแค่ปุ่มกลับ
  const rows = (c) => [...MENU.slice(1), ['/help', 'ช่วยเหลือ', 'chat'], ...(c.staff ? [['/admin', 'หลังร้าน', 'shop']] : [])];
  const shell = (c, title, body, { top = html`<span class="acct__small">${back('/account', 'บัญชีของฉัน')}</span>`, home = false, ...o } = {}, status = 200) => c.render({ title, ...o }, html`<div class="container page acct"><nav class="acct__nav" aria-label="บัญชี"><p class="acct__hi"><span>สวัสดี</span><b>${c.user.name}</b></p>${[MENU[0], ...rows(c)].map(([h, n, pic]) => html`<a href="${h}" ${c.path === h ? raw('aria-current="page"') : ''}>${icon(pic)}${n}</a>`)}</nav><div class="acct__main">${home ? html`<a class="acct__card" href="/account/profile"><span class="acct__face">${icon('user')}</span><span class="acct__who"><b>${c.user.name}</b><span class="muted">${c.user.email}</span></span>${icon('right')}</a>` : top}<h1 class="page-head">${title}</h1>${body}${home ? leaveButton(html`${icon('exit')}ออกจากระบบ`, 'class="acct__out"') : ''}</div></div>`, status);
  const menuList = (c) => html`<nav class="acct__list" aria-label="เมนูบัญชี">${rows(c).map(([h, n, pic]) => html`<a href="${h}">${icon(pic)}<span>${n}</span>${icon('right')}</a>`)}</nav>`;

  // กลุ่มออเดอร์ตามสิ่งที่ลูกค้าต้องรู้ ตัวเลขบนไอคอนคือที่ยังค้างอยู่
  const GROUP = { '': ['ทั้งหมด', '', '1'], all: ['ออเดอร์ทั้งหมด', '', '1'], pay: ['รอชำระ', 'cash', "o.status IN ('pending', 'review')"], pack: ['เตรียมส่ง', 'stock', "o.status = 'processing'"], ship: ['กำลังส่ง', 'truck', "o.status = 'shipped'"], done: ['ได้รับแล้ว', 'check', "o.status = 'delivered'"], back: ['คืนสินค้า', 'returns', 'EXISTS (SELECT 1 FROM returns r WHERE r.order_id = o.id)'] };
  const TO_REVIEW = "FROM order_items i JOIN orders o ON o.id = i.order_id JOIN products p ON p.id = i.product_id WHERE o.user_id = ? AND o.status = 'delivered' AND p.active = 1 AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.user_id = o.user_id AND r.product_id = p.id)";
  // ยังไม่ได้เข้าสู่ระบบ ให้เลือกเองว่าจะไปทางไหน
  const gate = (c) => { if (!c.user) c.render({ title: 'บัญชีของฉัน' }, html`<div class="container page narrow box"><h1 class="page-head">บัญชีของฉัน</h1><ul class="gate">${[['/login', 'user', 'เข้าสู่ระบบ', 'ดูออเดอร์ ใส่ตะกร้า และเก็บรายการที่ชอบ'], ['/register', 'heart', 'สมัครสมาชิก', 'ใช้แค่ชื่อ อีเมล และรหัสผ่าน'], ['/track', 'truck', 'ติดตามออเดอร์', 'ใช้เลขออเดอร์กับอีเมล ไม่ต้องเข้าสู่ระบบ']].map(([h, pic, n, d]) => html`<li><a href="${h}">${icon(pic)}<span><b>${n}</b><span class="muted">${d}</span></span>${icon('right')}</a></li>`)}</ul></div>`); };
  r.get('/account', gate, (c) => {
    const s = c.query.get('s') || '', at = Object.hasOwn(GROUP, s) || s === 'review' || s === 'success' ? s : '', id = c.user.id, count = (k) => db.get(`SELECT COUNT(*) n FROM orders o WHERE o.user_id = ? AND ${GROUP[k][2]}`, id).n;
    const todo = db.get(`SELECT COUNT(DISTINCT p.id) n ${TO_REVIEW}`, id).n, badge = (n) => (n ? html`<b class="ic__n">${num(n)}</b>` : '');
    const row = html`<nav class="states" aria-label="สถานะออเดอร์">${['pay', 'pack', 'ship'].map((k) => html`<a href="/account?s=${k}" ${at === k ? raw('aria-current="true"') : ''}><span class="states__pic">${icon(GROUP[k][1])}${badge(count(k))}</span>${GROUP[k][0]}</a>`)}<a href="/account?s=review" ${at === 'review' ? raw('aria-current="true"') : ''}><span class="states__pic">${icon('star')}${badge(todo)}</span>รอรีวิว</a><a href="/account?s=success" ${at === 'success' ? raw('aria-current="true"') : ''}><span class="states__pic">${icon('check')}</span>สำเร็จ</a><a href="/account?s=back" ${at === 'back' ? raw('aria-current="true"') : ''}><span class="states__pic">${icon('returns')}</span>คืนสินค้า</a></nav>`;
    const top = back('/account', 'บัญชีของฉัน'), RECENT = 5;
    if (at === 'review') {
      const items = db.all(`SELECT p.id, p.slug, p.name, p.image, p.position, p.crop, i.color, i.size, MAX(o.created_at) at ${TO_REVIEW} GROUP BY p.id ORDER BY at DESC`, id);
      return shell(c, 'รอรีวิว', html`${row}${items.length ? html`<ul class="box lines lines--order">${items.map((i) => html`<li>${photo(i, { sizes: '96px', cls: 'photo--line', alt: '' })}<div class="lines__what"><p class="lines__name">${i.name}</p><p class="muted">${i.color}, ${sizeName(i.size)}</p></div><a class="btn btn--small" href="/p/${i.slug}#reviews">เขียนรีวิว</a></li>`)}</ul>` : html`<div class="empty"><h2>รีวิวครบแล้ว</h2><p>ได้รับของชิ้นใหม่เมื่อไร จะมารอที่นี่</p><a class="btn" href="/account?s=success">ดูที่รีวิวแล้ว</a></div>`}`, { top });
    }
    // รีวิวแล้ว = จบงานของชิ้นนั้น ซื้อซ้ำได้ไซซ์และสีเดิม และแก้รีวิวได้อีกครั้งเดียว
    if (at === 'success') {
      const items = db.all("SELECT r.*, p.slug, p.name, p.image, p.position, p.crop, p.active, (SELECT i.color || '|' || i.size FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.user_id = r.user_id AND i.product_id = p.id AND o.status = 'delivered' ORDER BY o.created_at DESC LIMIT 1) bought FROM reviews r JOIN products p ON p.id = r.product_id WHERE r.user_id = ? ORDER BY r.created_at DESC, r.id DESC", id), media = shotsOf(db, items.map((x) => x.id));
      return shell(c, 'สำเร็จ', html`${row}${items.length ? html`<ul class="wins">${items.map((r) => { const [color, size] = (r.bought || '').split('|'), href = `/p/${r.slug}`; return html`<li class="box win">${photo(r, { sizes: '96px', cls: 'photo--line', alt: '' })}<div class="win__what"><p class="lines__name">${r.name}</p>${color ? html`<p class="muted">${color}, ${sizeName(size)}</p>` : ''}${r.rating ? stars(r.rating, `${r.rating} เต็ม 5`) : ''}${r.body ? html`<p class="win__say">${r.body}</p>` : ''}${shots(media.get(r.id), 'คุณ')}${r.hidden ? html`<p class="muted">ร้านซ่อนรีวิวนี้ไว้</p>` : ''}</div>
<p class="win__fix">${r.edits < EDITS_MAX && r.active ? html`<a href="${href}?fix=1#reviews" data-fix aria-label="แก้ไขรีวิว ${r.name}">แก้ไข</a>` : r.edits ? html`<span class="muted">แก้ไขแล้ว</span>` : ''}</p><p class="win__go">${r.active ? html`<a class="btn btn--small" href="${href}${color ? `?${new URLSearchParams({ size, color })}` : ''}" aria-label="ซื้อซ้ำ ${r.name}">ซื้อซ้ำ</a>` : html`<span class="muted">เลิกขายแล้ว</span>`}</p></li>`; })}</ul>` : html`<div class="empty"><h2>ยังไม่มีรายการที่สำเร็จ</h2><p>ได้รับของแล้วเขียนรีวิว สินค้าชิ้นนั้นจะย้ายมาที่นี่</p>${todo ? html`<a class="btn" href="/account?s=review">ไปเขียนรีวิว</a>` : ''}</div>`}`, { top });
    }
    const os = db.all(`SELECT o.*, (SELECT SUM(qty) FROM order_items WHERE order_id = o.id) n FROM orders o WHERE o.user_id = ? AND ${GROUP[at][2]} ORDER BY o.created_at DESC${at ? '' : ` LIMIT ${RECENT}`}`, id), pics = Map.groupBy(db.all(`SELECT order_id, image, name FROM order_items WHERE order_id IN (${os.map((o) => o.id).join(',') || 0})`), (x) => x.order_id);
    const go = (o) => ({ pending: 'ชำระเงิน', review: 'ดูสถานะ', processing: 'ดูสถานะ', shipped: 'ดูเลขพัสดุ', delivered: 'ดูออเดอร์', cancelled: 'ดูออเดอร์' })[o.status];
    const n = at ? 0 : count(''), recent = at || !os.length ? '' : html`<div class="acct__head"><h2>ออเดอร์ล่าสุด</h2>${n > RECENT ? html`<a href="/account?s=all">ดูทั้งหมด ${num(n)}</a>` : ''}</div>`;
    shell(c, at ? GROUP[at][0] : 'ออเดอร์ของฉัน', html`${row}${at ? '' : menuList(c)}${recent}${os.length ? html`<ul class="olist">${os.map((o) => html`<li class="box"><p class="olist__top"><a href="/order/${o.number}"><b class="num">${o.number}</b></a><span class="muted">${date(o.created_at)}</span><span class="olist__state is-${o.status}">${STATUS[o.status]}</span></p><div class="olist__mid"><span class="olist__pics">${(pics.get(o.id) || []).slice(0, 4).map((i) => photo(i, { sizes: '72px', alt: '' }))}</span><p><b class="num">${baht(o.total)}</b><span class="muted">${num(o.n)} ชิ้น</span></p><span class="olist__go"><a class="btn btn--small ${o.status === 'pending' ? 'btn--primary' : ''}" href="/order/${o.number}" aria-label="${go(o)} ${o.number}">${go(o)}</a>${o.status === 'shipped' ? gotIt(c, o) : ''}</span></div></li>`)}</ul>` : html`<div class="empty"><h2>${at ? 'ไม่มีออเดอร์ในกลุ่มนี้' : 'ยังไม่มีออเดอร์'}</h2><p>${at ? 'ดูออเดอร์ทั้งหมดได้จากเมนูออเดอร์ของฉัน' : 'ออเดอร์ที่สั่งด้วยบัญชีนี้จะอยู่ที่นี่ พร้อมสถานะและเลขพัสดุ'}</p><a class="btn" href="${at ? '/account' : '/shop'}">${at ? 'ดูทั้งหมด' : 'ดูสินค้าทั้งหมด'}</a></div>`}`, at ? { top } : { home: true });
  });
  r.get('/account/wishlist', needUser, (c) => {
    const ps = db.all(`SELECT ${COLS} FROM goods p JOIN wishlist w ON w.product_id = p.id WHERE w.user_id = ? AND p.active = 1 ORDER BY w.created_at DESC`, c.user.id);
    shell(c, 'รายการที่ชอบ', ps.length ? html`<ul class="grid grid--acct">${ps.map((p) => html`<li>${card(c, p)}</li>`)}</ul>` : html`<div class="empty"><h2>ยังไม่ได้เก็บอะไรไว้</h2><p>กดรูปหัวใจบนสินค้าตัวที่ชอบ แล้วกลับมาดูที่นี่</p><a class="btn" href="/shop">ดูสินค้าทั้งหมด</a></div>`);
  });

  const addrPage = (c, v = {}, e = {}) => {
    const as = db.all('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id', c.user.id), f = (n, l, a = '') => field(n, l, { value: v[n], error: e[n], attrs: a });
    shell(c, 'ที่อยู่จัดส่ง', html`${as.length ? html`<ul class="addrs">${as.map((a) => html`<li class="box"><address><b>${a.name}</b>${a.is_default ? ' (ที่อยู่หลัก)' : ''}<br>${a.line}<br>${a.district} ${a.province} ${a.postcode}<br>${a.phone}</address><form method="post" action="/account/addresses/${a.id}">${csrf(c)}${a.is_default ? '' : html`<button class="link" name="do" value="default" type="submit">ใช้เป็นที่อยู่หลัก</button>`}<button class="link" name="do" value="delete" type="submit">ลบ</button></form></li>`)}</ul>` : html`<p>ยังไม่มีที่อยู่ เพิ่มไว้แล้วหน้าชำระเงินจะกรอกให้เอง</p>`}<form class="form box" method="post" action="/account/addresses">${csrf(c)}<h2 class="sub-head">เพิ่มที่อยู่</h2><div class="pair">${f('name', 'ชื่อผู้รับ', 'autocomplete="name"')}${f('phone', 'เบอร์โทร', 'autocomplete="tel" inputmode="tel"')}</div>${f('line', 'บ้านเลขที่ ถนน แขวงหรือตำบล', 'autocomplete="street-address"')}<div class="pair pair--3">${f('district', 'เขตหรืออำเภอ')}${f('province', 'จังหวัด')}${f('postcode', 'รหัสไปรษณีย์', 'inputmode="numeric" maxlength="5"')}</div><button class="btn btn--primary" type="submit">บันทึกที่อยู่</button></form>`);
  };
  r.get('/account/addresses', needUser, (c) => addrPage(c));
  r.post('/account/addresses', needUser, (c) => {
    const v = Object.fromEntries(['name', 'phone', 'line', 'district', 'province', 'postcode'].map((k) => [k, c.f(k)])), e = validateAddress(v);
    if (Object.keys(e).length) return addrPage(c, v, e);
    db.run('INSERT INTO addresses (user_id,name,phone,line,district,province,postcode,is_default) VALUES (?,?,?,?,?,?,?,(SELECT COUNT(*) = 0 FROM addresses WHERE user_id = ?))', c.user.id, v.name, v.phone, v.line, v.district, v.province, v.postcode, c.user.id);
    c.redirect('/account/addresses');
  });
  r.post('/account/addresses/:id', needUser, (c) => {
    const id = Number(c.params.id);
    db.tx(() => {
      const a = db.get('SELECT * FROM addresses WHERE id = ? AND user_id = ?', id, c.user.id);
      if (!a) throw new ShopError('ไม่พบที่อยู่นี้');
      if (c.f('do') === 'delete') { db.run('DELETE FROM addresses WHERE id = ?', id); if (a.is_default) db.run('UPDATE addresses SET is_default = 1 WHERE id = (SELECT MIN(id) FROM addresses WHERE user_id = ?)', c.user.id); }
      else db.run('UPDATE addresses SET is_default = (id = ?) WHERE user_id = ?', id, c.user.id);
    });
    c.redirect('/account/addresses');
  });

  // อีเมลใช้เข้าสู่ระบบและผูกกับออเดอร์ จึงแสดงให้เห็นแต่แก้ไม่ได้
  const profPage = (c, v = c.user, e = {}, status = 200) => shell(c, 'ข้อมูลส่วนตัว', html`<form class="form box" method="post" action="/account/profile">${csrf(c)}${field('name', 'ชื่อ', { value: v.name, error: e.name, attrs: 'autocomplete="name" minlength="2" maxlength="80"' })}${field('email', 'อีเมล', { value: c.user.email, type: 'email', hint: 'ใช้เข้าสู่ระบบ เปลี่ยนไม่ได้', attrs: 'readonly autocomplete="username"' })}${field('phone', 'เบอร์โทร', { value: v.phone, error: e.phone, type: 'tel', hint: 'ใช้ยืนยันบัญชีและติดต่อเรื่องจัดส่ง', attrs: 'autocomplete="tel" inputmode="tel" maxlength="20"' })}<button class="btn btn--primary" type="submit">บันทึก</button></form><form class="form box" method="post" action="/account/password" data-newpass="${RULES}">${csrf(c)}<h2 class="sub-head">เปลี่ยนรหัสผ่าน</h2>${field('current', 'รหัสผ่านปัจจุบัน', { type: 'password', attrs: 'autocomplete="current-password"' })}${newPass('รหัสผ่านใหม่')}<button class="btn" type="submit">เปลี่ยนรหัสผ่าน</button></form>`, {}, status);
  r.get('/account/profile', needUser, (c) => profPage(c));
  r.post('/account/profile', needUser, (c) => {
    const v = { name: c.f('name', 80), phone: c.f('phone', 20) }, phone = phoneOf(v.phone), e = {};
    if (v.name.length < 2) e.name = 'กรอกชื่ออย่างน้อย 2 ตัวอักษร'; if (!phone) e.phone = PHONE_HELP;
    if (Object.keys(e).length) return profPage(c, v, e, 422);
    db.run('UPDATE users SET name = ?, phone = ? WHERE id = ?', v.name, phone, c.user.id); c.flash('บันทึกข้อมูลแล้ว'); c.redirect('/account/profile');
  });
  r.post('/account/password', needUser, async (c) => {
    const key = `p:${c.user.id}`;
    if (tries.blocked(key)) throw new ShopError('ลองผิดหลายครั้งเกินไป รอ 15 นาทีแล้วลองใหม่');
    if (!(await verifyPassword(c.f('current', 200), db.get('SELECT pass FROM users WHERE id = ?', c.user.id).pass))) { tries.fail(key); throw new ShopError('รหัสผ่านปัจจุบันไม่ถูกต้อง'); }
    const e = checkPass(c); if (e.password || e.confirm) throw new ShopError(e.password || e.confirm);
    db.run('UPDATE users SET pass = ? WHERE id = ?', await hashPassword(c.f('password', 200)), c.user.id);
    db.run('DELETE FROM sessions WHERE user_id = ? AND id <> ?', c.user.id, c.session.id);
    c.flash('เปลี่ยนรหัสผ่านแล้ว อุปกรณ์อื่นถูกออกจากระบบ'); c.redirect('/account/profile');
  });
}
