import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb } from './lib/db.js';
import { createRouter, parseCookies, readForm, HttpError } from './lib/http.js';
import { createSession, findSession, cleanup } from './lib/auth.js';
import { cartCount, closeShipped, expirePending, ShopError } from './lib/store.js';
import { cfg } from './lib/settings.js';
import { mailer } from './lib/mail.js';
import { allowed, roleOf } from './lib/staff.js';
import { handoff, HostError, hosting, ipOf, lockDemoAccounts, ownPage, syncNow } from './lib/host.js';
import { page } from './views/layout.js';
import { adminOpts } from './views/admin.js';
import { html, datetime } from './lib/html.js';
import { seed } from './seed.js';
import shop from './routes/shop.js';
import checkout from './routes/checkout.js';
import account from './routes/account.js';
import admin from './routes/admin.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const HEADERS = {
  'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' https: data: blob:; media-src 'self' blob:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
};
const REVIEW_LIMIT = 40 * 1024 * 1024, CHUNK = 2 * 1024 * 1024;
const same = (a, b) => { const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? '')); return x.length === y.length && timingSafeEqual(x, y); };

export function createApp(db, { secure = false, ipHeaders = [], site = '', gate = null, notice = () => '', base = '', mail = null, lasting = true } = {}) {
  const router = createRouter();
  for (const register of [shop, checkout, account, admin]) register(router, db);

  return http.createServer(async (req, res) => {
    if (gate?.(req, res)) return;
    const url = new URL(req.url, 'http://localhost');
    for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
    res.setHeader('cache-control', 'private, no-store'); // มีตะกร้าและบัญชีของแต่ละคน ห้ามใครจำแทน รูปกับไฟล์หน้าตาเว็บตั้งค่าของตัวเองทับ
    const c = { req, res, url, db, query: url.searchParams, path: url.pathname, ip: ipOf(req, ipHeaders), from: ownPage(req, site), site, notice, lasting, base, mail: base ? mail : null, user: null, staff: null, session: null, cartCount: 0, cfg: cfg(db) };
    const send = (status, body, type = 'text/html; charset=utf-8', extra = {}) => {
      if (res.headersSent) return;
      res.writeHead(status, { 'content-type': type, ...extra });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    const setCookie = (token) => res.setHeader('set-cookie', `sid=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure ? '; Secure' : ''}`);
    Object.assign(c, {
      send,
      can: (area) => allowed(c.staff, area),
      // บันทึกการทำงาน: ใครทำอะไรกับอะไรในหลังร้าน
      log(action, target = '', href = '') { db.run('INSERT INTO activity (user_id,action,target,href,at) VALUES (?,?,?,?,?)', c.user.id, action, target, href, Date.now()); },
      use({ token, session }) { c.session = session; setCookie(token); },
      flash(message, kind = 'ok') { c.session.flash = JSON.stringify({ message, kind }); db.run('UPDATE sessions SET flash = ? WHERE id = ?', c.session.flash, c.session.id); },
      redirect(to) { send(303, '', 'text/plain', { location: to }); },
      render(opts, body, status = 200) {
        const flash = c.session?.flash ? JSON.parse(c.session.flash) : null;
        if (flash) db.run('UPDATE sessions SET flash = NULL WHERE id = ?', c.session.id);
        send(status, String(page(c, { ...opts, flash }, body)), undefined, { 'cache-control': 'no-store' });
      },
    });
    const fail = (status, title, message) => {
      const back = c.staff && c.path.startsWith('/admin');
      c.render({ title, ...(back ? adminOpts : {}) }, html`<div class="container notice"><h1 class="page-head">${title}</h1><p class="lead">${message}</p><p><a class="btn" href="${back ? '/admin' : '/shop'}">${back ? 'กลับไปงานวันนี้' : 'ดูสินค้าทั้งหมด'}</a></p></div>`, status);
    };

    // วิดีโอส่งทีละช่วงตามที่เบราว์เซอร์ขอ กดข้ามไปกลางคลิปได้ และไม่ต้องอ่านทั้งไฟล์เข้าหน่วยความจำ
    const sendClip = (id, { mime, size }) => {
      const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''), head = { 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=31536000, immutable' }, from = r ? (r[1] ? Number(r[1]) : Math.max(0, size - Number(r[2] || 0))) : 0, to = Math.min(size - 1, r?.[1] && r[2] ? Number(r[2]) : size - 1, r ? from + CHUNK - 1 : size - 1);
      if (from > to) return send(416, '', 'text/plain', { 'content-range': `bytes */${size}` });
      const data = Buffer.from(db.get('SELECT substr(data, ?, ?) part FROM media WHERE id = ?', from + 1, to - from + 1, id).part);
      return send(r ? 206 : 200, data, mime, { ...head, 'content-length': data.length, ...(r ? { 'content-range': `bytes ${from}-${to}/${size}` } : {}) });
    };
    try {
      if (c.path === '/healthz') return send(200, 'ok', 'text/plain', { 'cache-control': 'no-store' }); // โฮสต์ใช้ถามว่าร้านเปิดอยู่ไหม
      if (/^\/assets\/[\w.-]+$/.test(c.path)) {
        const file = path.join(root, 'public', path.basename(c.path)), type = TYPES[path.extname(file)];
        if (type && fs.existsSync(file)) return send(200, fs.readFileSync(file), type, { 'cache-control': 'no-cache' });
        return send(404, 'not found', 'text/plain');
      }
      // รูปที่อัปโหลดจากหลังร้าน ชื่อไฟล์มาจากเนื้อรูป จึงให้เบราว์เซอร์จำไว้ได้ยาว
      if (/^\/media\/[0-9a-f]{32}$/.test(c.path)) {
        const id = c.path.slice(7), clip = db.get("SELECT mime, LENGTH(data) size FROM media WHERE id = ? AND mime LIKE 'video/%'", id); if (clip) return sendClip(id, clip);
        const m = db.get('SELECT mime, data FROM media WHERE id = ?', id);
        return m ? send(200, Buffer.from(m.data), m.mime, { 'cache-control': 'public, max-age=31536000, immutable' }) : send(404, 'not found', 'text/plain');
      }
      const token = parseCookies(req.headers.cookie).sid;
      c.session = findSession(db, token);
      if (!c.session) c.use(createSession(db));
      c.user = c.session.user_id ? db.get('SELECT id, email, name, phone, role FROM users WHERE id = ?', c.session.user_id) : null;
      c.staff = roleOf(db, c.user);
      c.cartCount = cartCount(db, c.session.cart_id);
      const m = router.match(req.method === 'HEAD' ? 'GET' : req.method, c.path);
      if (!m) return fail(404, 'ไม่พบหน้านี้', 'ลิงก์อาจเปลี่ยนไป หรือสินค้าไม่ได้ขายแล้ว');
      c.params = m.params;
      if (req.method === 'POST') {
        c.form = await readForm(req, c.user && /^\/p\/[^/]+\/review$/.test(c.path) ? REVIEW_LIMIT : undefined); // รีวิวมีวิดีโอ จึงรับไฟล์ใหญ่กว่าฟอร์มอื่น เฉพาะสมาชิก
        if (!same(c.form.get('_csrf'), c.session.csrf)) throw new HttpError(403, 'หน้านี้เปิดค้างไว้นานเกินไป กลับไปโหลดหน้าใหม่แล้วลองอีกครั้ง');
        c.f = (k, max = 300) => { const v = c.form.get(k); return typeof v === 'string' ? v.trim().slice(0, max) : ''; };
      }
      for (const h of m.handlers) { await h(c); if (res.headersSent) return; }
    } catch (e) {
      if (res.headersSent) return;
      if (e instanceof ShopError) { c.flash(e.message, 'error'); return c.redirect(c.from ? c.from.pathname + c.from.search : '/cart'); }
      if (e instanceof HttpError) return c.session ? fail(e.status, 'ทำรายการไม่ได้', e.message) : send(e.status, e.message, 'text/plain; charset=utf-8');
      console.error(e);
      return c.session ? fail(500, 'ระบบขัดข้อง', 'ลองอีกครั้งในอีกสักครู่') : send(500, 'error', 'text/plain');
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const at = hosting(process.env, root), file = path.join(at.dir, 'shop.db'), db = openDb(file);
    if (!db.get('SELECT COUNT(*) n FROM products').n) await seed(db);
    if (at.open) await lockDemoAccounts(db, JSON.parse(fs.readFileSync(path.join(root, 'demo-accounts.json'), 'utf8')), process.env.ADMIN_PASSWORD);
    // ลบบัญชีที่ใช้ทดสอบบนเว็บจริงครั้งเดียว ลบเสร็จแล้วเอาสองบรรทัดนี้ออก
    if (db.run("DELETE FROM users WHERE email = 'keep-675957@example.com' AND role = 'customer' AND NOT EXISTS (SELECT 1 FROM orders WHERE user_id = users.id)").changes) console.log('ลบบัญชีทดสอบแล้ว');
    // ที่เก็บต้องเขียนได้จริงก่อนเปิดร้าน ไม่อย่างนั้นขายไปทั้งวันแล้วข้อมูลหายโดยไม่มีใครรู้
    let lost = 0; if (at.copies && !(await syncNow(file)) && !(await syncNow(file))) throw new HostError('ส่งข้อมูลไปที่เก็บสำเนาไม่ได้ จึงยังไม่เปิดร้าน ตรวจว่ากุญแจอนุญาตให้เขียนไฟล์ และที่เก็บยังไม่เต็ม แล้ว deploy ใหม่');
    if (at.copies) setInterval(async () => { if (await syncNow(file)) lost = 0; else if (!lost) { lost = Date.now(); console.error('ส่งข้อมูลไปที่เก็บสำเนาไม่ได้'); } }, 12e4).unref();
    at.notice = () => (!at.lasting ? 'ข้อมูลในร้านนี้เก็บชั่วคราว สิ่งที่แก้จะกลับเป็นข้อมูลตัวอย่างเมื่อร้านหลับหรืออัปเดต' : lost ? `ส่งข้อมูลไปเก็บไม่ได้ตั้งแต่ ${datetime(lost)} สิ่งที่แก้หลังจากนั้นจะหายถ้าร้านหลับ ดาวน์โหลดสำเนาไว้ก่อนที่ ตั้งค่าร้าน > สำรองข้อมูล` : '');
    const chores = () => { cleanup(db); expirePending(db); closeShipped(db); }; chores();
    const timer = setInterval(() => { try { chores(); } catch (e) { console.error(e); } }, 10 * 6e4); timer.unref();
    // เครื่องใหม่มารับช่วงแล้ว ถ้าโฮสต์ไม่ปิดเครื่องนี้ใน 5 นาที แปลว่าเครื่องใหม่เปิดไม่ขึ้น ให้ออกเพื่อเริ่มใหม่จากสำเนา
    let live = true; const close = () => { if (live) { live = false; clearInterval(timer); db.close(); } };
    at.gate = handoff(at.handKey, () => syncNow(file), () => { console.log('ส่งต่อให้เครื่องใหม่'); close(); setTimeout(() => process.exit(1), 3e5); });
    // เปิดเฉพาะในเครื่อง ตั้ง HOST=0.0.0.0 ถ้าต้องการให้เครื่องอื่นเข้าได้
    if (!at.lasting) console.log('ข้อมูลเก็บชั่วคราว ร้านจะกลับเป็นข้อมูลตัวอย่างทุกครั้งที่เครื่องรีสตาร์ต');
    at.mail = mailer(process.env, at);
    const srv = createApp(db, at).listen(at.port, at.host, () => console.log(at.open ? `ร้านเปิดแล้วที่พอร์ต ${at.port} ข้อมูลอยู่ที่ ${at.dir}` : `ร้านเปิดที่ http://localhost:${at.port}`));
    at.mail?.hello?.().then(() => console.log('ตัวส่งอีเมลพร้อม'), (e) => console.error('ตัวส่งอีเมลยังใช้ไม่ได้:', e.message));
    // โฮสต์สั่งปิดตอนอัปเดตร้าน ปิดฐานข้อมูลให้เรียบร้อยก่อนออก
    for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { srv.close(); srv.closeAllConnections(); close(); process.exit(0); });
  } catch (e) { if (!(e instanceof HostError)) throw e; console.error(e.message); process.exit(1); }
}
