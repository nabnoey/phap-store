// เปิดบนโฮสต์: ข้อมูลอยู่บนดิสก์ถาวร รหัสผ่านทดลองใช้ไม่ได้ และสำรองข้อมูลได้เฉพาะเจ้าของร้าน
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { shop, acc } from './helpers.js';
import { handKey, handoff, hosting, ipOf, lockDemoAccounts, HostError } from '../lib/host.js';

const x = shop(), { client, as, count } = x, root = path.join(import.meta.dirname, '..'), GOOD = 'a-long-owner-pass';

test('ค่าจากโฮสต์: ในเครื่องเหมือนเดิม บน Render แบบฟรีรู้ว่าข้อมูลอยู่ไม่ถาวร', () => {
  const home = hosting({}, '/app'); assert.deepEqual([home.host, home.port, home.open, home.secure, home.dir, home.lasting, home.ipHeaders.length], ['127.0.0.1', 3000, false, false, path.join('/app', 'data'), true, 0]);
  const r = hosting({ RENDER: 'true', HOST: '0.0.0.0', PORT: '10000', SECURE_COOKIE: '1', SITE_URL: 'https://shop.example/x' }, '/app'); assert.deepEqual([r.host, r.port, r.open, r.secure, r.lasting, r.site, r.ipHeaders[0]], ['0.0.0.0', 10000, true, true, false, 'https://shop.example', 'x-vercel-forwarded-for']); assert.equal(hosting({ RENDER: 'true', DATA_DIR: '/disk' }, '/app').lasting, true); assert.equal(hosting({ RENDER: 'true', BACKUP_BUCKET: 'b' }, '/app').lasting, true); assert.equal(hosting({ SITE_URL: 'ผิด' }, '/app').site, '');
});
test('หมายเลขเครื่องลูกค้า: เชื่อหัวข้อของพร็อกซีเฉพาะตอนที่ตั้งไว้ และเรียงตามที่ใกล้ลูกค้าที่สุด', () => {
  const req = { headers: { 'cf-connecting-ip': '9.9.9.9', 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }, socket: { remoteAddress: '10.0.0.1' } }, all = hosting({ RENDER: 'true' }, '/').ipHeaders; assert.equal(ipOf(req), '10.0.0.1'); assert.equal(ipOf(req, all), '9.9.9.9'); assert.equal(ipOf({ ...req, headers: { ...req.headers, 'x-vercel-forwarded-for': '7.7.7.7' } }, all), '7.7.7.7'); assert.equal(ipOf(req, ['x-forwarded-for']), '2.2.2.2'); assert.equal(ipOf({ ...req, headers: {} }, all), '10.0.0.1');
});
test('เข้าผ่าน Vercel: กลับหน้าเดิมถูก ไม่พาออกนอกร้าน และหน้าที่มีข้อมูลส่วนตัวห้ามจำ', async () => {
  const c = client(), via = { 'x-forwarded-host': 'shop.vercel.app' }, back = async (referer, headers = via) => /<a class="back" href="([^"]+)"/.exec((await c.get('/p/jogger-cargo', { headers: { referer, ...headers } })).text)[1]; assert.equal(await back('https://shop.vercel.app/shop?page=2'), '/shop?page=2'); assert.equal(await back('https://evil.example/shop?page=2'), '/shop?category=pants'); assert.equal(await back('https://shop.vercel.app/shop?page=2', {}), '/shop?category=pants');
  for (const p of ['/', '/cart', '/login', '/account', '/nothing']) assert.match((await c.get(p)).headers.get('cache-control'), /no-store/, p); assert.match((await c.post('/cart/add', {})).headers.get('cache-control'), /no-store/); assert.equal((await c.get('/assets/site.css')).headers.get('cache-control'), 'no-cache');
  const v = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')), used = [...(await c.get('/')).text.matchAll(/\/assets\/([\w.-]+)/g)].map((m) => m[1]); assert.equal(v.outputDirectory, 'public'); for (const p of ['/', '/:path+']) assert.ok(v.rewrites.some((r) => r.source === p && r.destination.startsWith('https://')), `${p} ต้องมีกฎของตัวเอง Vercel ไม่นับหน้าแรกใน :path*`); assert.ok(v.redirects.some((r) => r.source === '/admin')); assert.ok(used.length > 2 && used.every((f) => fs.existsSync(path.join(root, 'public', f))), 'ไฟล์หน้าตาเว็บมีครบบน Vercel'); assert.ok(!fs.existsSync(path.join(root, 'public', 'index.html')));
});
test('สำรองข้อมูล: เจ้าของร้านได้ไฟล์ที่เปิดได้และครบ คนอื่นโหลดไม่ได้ และไม่ทิ้งสำเนาไว้', async () => {
  const left = () => fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('phap-') && fs.existsSync(path.join(os.tmpdir(), f, 'shop.db'))).length, was = left(), a = await as('admin'), page = (await a.get('/admin/settings?tab=backup')).text; assert.match(page, /ดาวน์โหลดสำเนา/); assert.doesNotMatch(page, /บันทึกการตั้งค่า/);
  const r = await a.post('/admin/settings/backup', {}); assert.equal(r.status, 200); assert.match(r.headers.get('content-disposition'), /shop-\d{4}-\d\d-\d\d-\d\d-\d\d\.db/); assert.match(r.headers.get('cache-control'), /no-store/);
  const file = path.join(os.tmpdir(), `test-backup-${process.pid}.db`); fs.writeFileSync(file, r.bytes); const d = new DatabaseSync(file, { readOnly: true }); assert.equal(d.prepare('PRAGMA integrity_check').get().integrity_check, 'ok'); for (const t of ['orders', 'products', 'users', 'stock_moves']) assert.equal(d.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n, count(t), t); d.close(); fs.rmSync(file);
  await new Promise((r2) => setTimeout(r2, 200)); assert.equal(left(), was); assert.equal(count("activity WHERE action = 'ดาวน์โหลดสำเนาข้อมูล'"), 1); for (const who of ['manager', 'packer']) { const m = await as(who); await m.get('/admin'); assert.equal((await m.post('/admin/settings/backup', {})).status, 403, who); }
  await a.get('/admin/settings?tab=backup'); assert.equal((await a.post('/admin/settings/backup', { _csrf: 'x' }, { csrf: 'x' })).status, 403); assert.equal((await client().get('/healthz')).text, 'ok');
});
test('รหัสผ่านทดลอง: ไม่ตั้งรหัสใหม่ไม่ยอมเปิด ตั้งแล้วรหัสเก่าใช้ไม่ได้ทุกบัญชี และไม่ทับรหัสที่เปลี่ยนเอง', async () => {
  for (const bad of [undefined, 'short', acc.admin.password]) await assert.rejects(lockDemoAccounts(x.db, acc, bad), HostError); assert.equal((await (await as('admin')).get('/admin')).status, 200, 'ไม่ผ่านต้องไม่เปลี่ยนอะไร');
  const old = await as('manager'), n = count('users'); assert.equal(await lockDemoAccounts(x.db, acc, GOOD), 4); assert.match((await old.get('/admin')).to, /^\/login/, 'คนที่ล็อกอินค้างไว้หลุดด้วย'); assert.equal(count('users'), n);
  const enter = async (email, password) => { const c = client(); await c.get('/login'); return (await c.post('/login', { email, password })).status; }; for (const k of ['admin', 'manager', 'packer', 'customer']) assert.equal(await enter(acc[k].email, acc[k].password), 401, k); assert.equal(await enter(acc.admin.email, GOOD), 303);
  assert.equal(await lockDemoAccounts(x.db, acc, 'another-long-pass'), 0); assert.equal(await enter(acc.admin.email, GOOD), 303, 'เปิดร้านรอบใหม่ไม่ทับรหัสเดิม');
});
test('เปิดจริงแบบบนโฮสต์: ไม่มีรหัสไม่เปิด มีแล้วเปิดได้ ข้อมูลอยู่ครบหลังเปิดใหม่', { timeout: 50000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phaphost-')), port = 20000 + (process.pid % 20000), run = (env) => { const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: root, env: { ...process.env, HOST: '127.0.0.2', PORT: String(port), SECURE_COOKIE: '1', DATA_DIR: dir, ...env } }); p.said = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { p.said += d; }); p.gone = new Promise((r) => { p.on('close', r); }); return p; };
  const weak = run({ DATA_DIR: path.join(dir, 'weak') }); assert.equal(await weak.gone, 1); assert.match(weak.said, /ADMIN_PASSWORD/); assert.doesNotMatch(weak.said, /at .*\.js:\d/, 'บอกเป็นภาษาคน ไม่ใช่ error ยาวๆ');
  const up = async (p) => { for (let i = 0; i < 150; i += 1) { try { if ((await fetch(`http://127.0.0.2:${port}/healthz`)).ok) return; } catch { /* ยังไม่เปิด */ } await new Promise((r) => setTimeout(r, 100)); } assert.fail(p.said); };
  let p = run({ ADMIN_PASSWORD: GOOD }); await up(p); const r = await fetch(`http://127.0.0.2:${port}/`); assert.equal(r.status, 200); assert.match(r.headers.get('set-cookie'), /; Secure/); assert.match(p.said, new RegExp(`พอร์ต ${port}`)); assert.ok(!p.said.includes(GOOD), 'ไม่พิมพ์รหัสลงบันทึก'); p.kill(); await p.gone; const read = () => { const d = new DatabaseSync(path.join(dir, 'shop.db')), n = d.prepare('SELECT MIN(created_at) a, COUNT(*) n FROM orders').get(); d.close(); return `${n.a} ${n.n}`; }, was = read();
  p = run({}); await up(p); p.kill(); await p.gone; assert.equal(read(), was, 'เปิดใหม่ใช้ข้อมูลเดิม และไม่ต้องมีรหัสในตัวแปรแล้วก็ได้'); fs.rmSync(dir, { recursive: true, force: true });
});
test('ส่งต่อให้เครื่องใหม่: ต้องมีกุญแจ หยุดก่อนแล้วค่อยตอบ และระหว่างนั้นไม่รับงาน', async () => {
  const key = handKey({ BACKUP_KEY: 'secret' }); assert.equal(key.length, 64); assert.equal(handKey({}), ''); let stopped = 0, saves = false; const gate = handoff(key, () => new Promise((r) => setTimeout(() => r(saves), 100)), () => { stopped += 1; }), srv = http.createServer((q, r) => { if (!gate(q, r)) r.end('shop'); }); await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${srv.address().port}`, go = async (p, method = 'GET', k = '') => { const r = await fetch(at + p, { method, headers: k ? { 'x-handoff': k } : {} }); return [r.status, await r.text()]; };
  assert.equal((await go('/handoff', 'POST'))[0], 404); assert.equal((await go('/handoff', 'POST', 'x'.repeat(64)))[0], 404); assert.equal(stopped, 0); assert.deepEqual(await go('/handoff', 'GET', key), [200, 'open']); assert.deepEqual(await go('/'), [200, 'shop']);
  assert.deepEqual(await go('/handoff', 'POST', key), [503, 'not saved']); assert.equal(stopped, 0); assert.deepEqual(await go('/'), [200, 'shop'], 'ส่งข้อมูลไม่สำเร็จ เครื่องเก่าขายต่อ'); saves = true;
  const ask = go('/handoff', 'POST', key); await new Promise((r) => setTimeout(r, 50)); const [busy, page] = await go('/cart'); assert.equal(busy, 503); assert.match(page, /กำลังอัปเดตร้าน/); assert.deepEqual(await go('/healthz'), [200, 'ok']); assert.equal(stopped, 0, 'ยังส่งไม่ครบ ยังไม่ปิดฐานข้อมูล'); assert.deepEqual(await ask, [200, 'saved']); assert.equal(stopped, 1); assert.equal((await go('/cart'))[0], 503); await go('/handoff', 'POST', key); assert.equal(stopped, 1, 'ขอซ้ำไม่หยุดซ้ำ'); srv.closeAllConnections(); srv.close();
  const off = handoff('', () => assert.fail(), () => assert.fail()); assert.equal(off({ url: '/handoff', method: 'POST', headers: {} }, {}), false, 'ไม่ได้ตั้งที่เก็บสำเนา ไม่มีช่องนี้');
});
