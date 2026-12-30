import { html, raw, baht, date, num } from '../lib/html.js';
import { safePath } from '../lib/http.js';
import { csrf, field, card } from '../views/layout.js';
import { hashPassword, verifyPassword, login, createSession, limiter } from '../lib/auth.js';
import { validateAddress, ShopError, STATUS } from '../lib/store.js';
import { COLS, credit } from './shop.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const needUser = (c) => { if (!c.user) c.redirect(`/login?next=${encodeURIComponent(c.req.method === 'GET' ? c.path : '/account')}`); };

export default function (r, db) {
  const tries = limiter(8, 15 * 6e4);
  const next = (c) => safePath(c.query.get('next') || c.f?.('next'), '/account');
  const loginPage = (c, v = {}, error, status = 200) => c.render({ title: 'เข้าสู่ระบบ' }, html`<div class="container page narrow"><h1 class="page-head">เข้าสู่ระบบ</h1>${error ? html`<p class="alert" role="alert">${error}</p>` : ''}<form class="form" method="post" action="/login">${csrf(c)}<input type="hidden" name="next" value="${next(c)}">${field('email', 'อีเมล', { value: v.email, type: 'email', attrs: 'autocomplete="email"' })}${field('password', 'รหัสผ่าน', { type: 'password', attrs: 'autocomplete="current-password"' })}<button class="btn btn--primary" type="submit">เข้าสู่ระบบ</button></form><p>ยังไม่มีบัญชี <a href="/register?next=${encodeURIComponent(next(c))}">สมัครสมาชิก</a></p></div>`, status);
  r.get('/login', (c) => (c.user ? c.redirect(next(c)) : loginPage(c)));
  r.post('/login', async (c) => {
    const email = c.f('email').toLowerCase(), keys = [`e:${email}`, `i:${c.ip}`];
    if (keys.some((k) => tries.blocked(k))) return loginPage(c, { email }, 'ลองผิดหลายครั้งเกินไป รอ 15 นาทีแล้วลองใหม่', 429);
    const u = db.get('SELECT id, pass, role FROM users WHERE email = ?', email);
    if (!(await verifyPassword(c.f('password', 200), u?.pass))) { keys.forEach((k) => tries.fail(k)); return loginPage(c, { email }, 'อีเมลหรือรหัสผ่านไม่ถูกต้อง', 401); }
    keys.forEach((k) => tries.clear(k)); c.use(login(db, c.session, u.id));
    c.redirect(u.role === 'admin' && next(c) === '/account' ? '/admin' : next(c));
  });

  const regPage = (c, v = {}, errors = {}, status = 200) => c.render({ title: 'สมัครสมาชิก' }, html`<div class="container page narrow"><h1 class="page-head">สมัครสมาชิก</h1><form class="form" method="post" action="/register">${csrf(c)}<input type="hidden" name="next" value="${next(c)}">${field('name', 'ชื่อ', { value: v.name, error: errors.name, attrs: 'autocomplete="name"' })}${field('email', 'อีเมล', { value: v.email, error: errors.email, type: 'email', attrs: 'autocomplete="email"' })}${field('password', 'รหัสผ่าน', { type: 'password', error: errors.password, hint: 'อย่างน้อย 10 ตัวอักษร', attrs: 'autocomplete="new-password" minlength="10"' })}<button class="btn btn--primary" type="submit">สมัครสมาชิก</button></form><p>มีบัญชีแล้ว <a href="/login?next=${encodeURIComponent(next(c))}">เข้าสู่ระบบ</a></p></div>`, status);
  r.get('/register', (c) => (c.user ? c.redirect(next(c)) : regPage(c)));
  r.post('/register', async (c) => {
    const v = { name: c.f('name', 80), email: c.f('email').toLowerCase() }, pw = c.f('password', 200), e = {};
    if (v.name.length < 2) e.name = 'กรอกชื่ออย่างน้อย 2 ตัวอักษร';
    if (!EMAIL.test(v.email)) e.email = 'กรอกอีเมลให้ครบ เช่น name@example.com';
    else if (db.get('SELECT 1 x FROM users WHERE email = ?', v.email)) e.email = 'อีเมลนี้มีบัญชีแล้ว ลองเข้าสู่ระบบ';
    if (pw.length < 10) e.password = 'รหัสผ่านต้องยาวอย่างน้อย 10 ตัวอักษร';
    if (Object.keys(e).length) return regPage(c, v, e, 422);
    const pass = await hashPassword(pw);
    if (db.get('SELECT 1 x FROM users WHERE email = ?', v.email)) return regPage(c, v, { email: 'อีเมลนี้มีบัญชีแล้ว ลองเข้าสู่ระบบ' }, 422);
    const id = Number(db.run('INSERT INTO users (email,name,pass,created_at) VALUES (?,?,?,?)', v.email, v.name, pass, Date.now()).lastInsertRowid);
    c.use(login(db, c.session, id)); c.redirect(next(c));
  });
  r.post('/logout', (c) => { db.run('DELETE FROM sessions WHERE id = ?', c.session.id); c.use(createSession(db)); c.redirect('/'); });

  const shell = (c, title, body, o = {}) => c.render({ title, ...o }, html`<div class="container page"><h1 class="page-head">${title}</h1><div class="acct"><nav class="acct__nav" aria-label="บัญชี">${[['/account', 'ออเดอร์'], ['/account/wishlist', 'รายการที่ชอบ'], ['/account/addresses', 'ที่อยู่'], ['/account/profile', 'ข้อมูลส่วนตัว']].map(([h, n]) => html`<a href="${h}" ${c.path === h ? raw('aria-current="page"') : ''}>${n}</a>`)}<form method="post" action="/logout">${csrf(c)}<button class="link" type="submit">ออกจากระบบ</button></form></nav><div>${body}</div></div></div>`);

  r.get('/account', needUser, (c) => {
    const os = db.all('SELECT o.*, (SELECT SUM(qty) FROM order_items WHERE order_id = o.id) n FROM orders o WHERE user_id = ? ORDER BY created_at DESC', c.user.id);
    shell(c, 'ออเดอร์ของฉัน', os.length ? html`<ul class="olist">${os.map((o) => html`<li><a href="/order/${o.number}"><b class="num">${o.number}</b></a><span>${date(o.created_at)}</span><span>${num(o.n)} ชิ้น</span><span>${STATUS[o.status]}</span><span class="num">${baht(o.total)}</span></li>`)}</ul>` : html`<div class="empty"><h2>ยังไม่มีออเดอร์</h2><p>ออเดอร์ที่สั่งด้วยบัญชีนี้จะอยู่ที่นี่ พร้อมสถานะและเลขพัสดุ</p><a class="btn" href="/shop">ดูสินค้าทั้งหมด</a></div>`);
  });
  r.get('/account/wishlist', needUser, (c) => {
    const ps = db.all(`SELECT ${COLS} FROM products p JOIN wishlist w ON w.product_id = p.id WHERE w.user_id = ? AND p.active = 1 ORDER BY w.created_at DESC`, c.user.id);
    shell(c, 'รายการที่ชอบ', ps.length ? html`<ul class="grid grid--acct">${ps.map((p) => html`<li>${card(c, p)}</li>`)}</ul>` : html`<div class="empty"><h2>ยังไม่ได้เก็บอะไรไว้</h2><p>กดรูปหัวใจบนสินค้าตัวที่ชอบ แล้วกลับมาดูที่นี่</p><a class="btn" href="/shop">ดูสินค้าทั้งหมด</a></div>`, { credits: credit(ps) });
  });

  const addrPage = (c, v = {}, e = {}) => {
    const as = db.all('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id', c.user.id), f = (n, l, a = '') => field(n, l, { value: v[n], error: e[n], attrs: a });
    shell(c, 'ที่อยู่จัดส่ง', html`${as.length ? html`<ul class="addrs">${as.map((a) => html`<li><address><b>${a.name}</b>${a.is_default ? ' (ที่อยู่หลัก)' : ''}<br>${a.line}<br>${a.district} ${a.province} ${a.postcode}<br>${a.phone}</address><form method="post" action="/account/addresses/${a.id}">${csrf(c)}${a.is_default ? '' : html`<button class="link" name="do" value="default" type="submit">ใช้เป็นที่อยู่หลัก</button>`}<button class="link" name="do" value="delete" type="submit">ลบ</button></form></li>`)}</ul>` : html`<p>ยังไม่มีที่อยู่ เพิ่มไว้แล้วหน้าชำระเงินจะกรอกให้เอง</p>`}<form class="form" method="post" action="/account/addresses">${csrf(c)}<h2 class="sub-head">เพิ่มที่อยู่</h2><div class="pair">${f('name', 'ชื่อผู้รับ', 'autocomplete="name"')}${f('phone', 'เบอร์โทร', 'autocomplete="tel" inputmode="tel"')}</div>${f('line', 'บ้านเลขที่ ถนน แขวงหรือตำบล', 'autocomplete="street-address"')}<div class="pair pair--3">${f('district', 'เขตหรืออำเภอ')}${f('province', 'จังหวัด')}${f('postcode', 'รหัสไปรษณีย์', 'inputmode="numeric" maxlength="5"')}</div><button class="btn btn--primary" type="submit">บันทึกที่อยู่</button></form>`);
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

  r.get('/account/profile', needUser, (c) => shell(c, 'ข้อมูลส่วนตัว', html`<form class="form" method="post" action="/account/profile">${csrf(c)}<p>อีเมล ${c.user.email}</p>${field('name', 'ชื่อ', { value: c.user.name, attrs: 'autocomplete="name"' })}${field('phone', 'เบอร์โทร', { value: c.user.phone, required: false, attrs: 'autocomplete="tel" inputmode="tel"' })}<button class="btn btn--primary" type="submit">บันทึก</button></form><form class="form" method="post" action="/account/password">${csrf(c)}<h2 class="sub-head">เปลี่ยนรหัสผ่าน</h2>${field('current', 'รหัสผ่านปัจจุบัน', { type: 'password', attrs: 'autocomplete="current-password"' })}${field('password', 'รหัสผ่านใหม่', { type: 'password', hint: 'อย่างน้อย 10 ตัวอักษร', attrs: 'autocomplete="new-password" minlength="10"' })}<button class="btn" type="submit">เปลี่ยนรหัสผ่าน</button></form>`));
  r.post('/account/profile', needUser, (c) => { const name = c.f('name', 80); if (name.length < 2) throw new ShopError('กรอกชื่ออย่างน้อย 2 ตัวอักษร'); db.run('UPDATE users SET name = ?, phone = ? WHERE id = ?', name, c.f('phone', 20), c.user.id); c.flash('บันทึกข้อมูลแล้ว'); c.redirect('/account/profile'); });
  r.post('/account/password', needUser, async (c) => {
    const key = `p:${c.user.id}`;
    if (tries.blocked(key)) throw new ShopError('ลองผิดหลายครั้งเกินไป รอ 15 นาทีแล้วลองใหม่');
    if (!(await verifyPassword(c.f('current', 200), db.get('SELECT pass FROM users WHERE id = ?', c.user.id).pass))) { tries.fail(key); throw new ShopError('รหัสผ่านปัจจุบันไม่ถูกต้อง'); }
    if (c.f('password', 200).length < 10) throw new ShopError('รหัสผ่านใหม่ต้องยาวอย่างน้อย 10 ตัวอักษร');
    db.run('UPDATE users SET pass = ? WHERE id = ?', await hashPassword(c.f('password', 200)), c.user.id);
    db.run('DELETE FROM sessions WHERE user_id = ? AND id <> ?', c.user.id, c.session.id);
    c.flash('เปลี่ยนรหัสผ่านแล้ว อุปกรณ์อื่นถูกออกจากระบบ'); c.redirect('/account/profile');
  });
}
