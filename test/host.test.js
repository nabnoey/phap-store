// เปิดบนโฮสต์: ข้อมูลอยู่บนดิสก์ถาวร รหัสผ่านทดลองใช้ไม่ได้ และสำรองข้อมูลได้เฉพาะเจ้าของร้าน
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { shop, acc } from './helpers.js';
import { hosting, ipOf, lockDemoAccounts, HostError } from '../lib/host.js';

const x = shop(), { client, as, count } = x, root = path.join(import.meta.dirname, '..'), rail = { RAILWAY_PROJECT_ID: 'p', HOST: '0.0.0.0', PORT: '8080' }, GOOD = 'a-long-owner-pass';

test('ค่าจากโฮสต์: ในเครื่องเหมือนเดิม บน Railway ใช้ Volume เสมอ ไม่มี Volume ไม่เปิดร้าน', () => {
  const home = hosting({}, '/app'); assert.deepEqual([home.host, home.port, home.open, home.secure, home.dir, home.ipHeader], ['127.0.0.1', 3000, false, false, path.join('/app', 'data'), '']);
  const r = hosting({ ...rail, SECURE_COOKIE: '1', RAILWAY_VOLUME_MOUNT_PATH: '/data' }, '/app'); assert.deepEqual([r.host, r.port, r.open, r.secure, r.dir, r.ipHeader], ['0.0.0.0', 8080, true, true, '/data', 'x-real-ip']); assert.throws(() => hosting(rail, '/app'), HostError); assert.equal(hosting({ DATA_DIR: '/disk' }, '/app').dir, '/disk');
});
test('หมายเลขเครื่องลูกค้า: เชื่อหัวข้อของพร็อกซีเฉพาะตอนที่ตั้งไว้', () => {
  const req = { headers: { 'x-real-ip': '9.9.9.9', 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }, socket: { remoteAddress: '10.0.0.1' } }; assert.equal(ipOf(req, ''), '10.0.0.1'); assert.equal(ipOf(req, 'x-real-ip'), '9.9.9.9'); assert.equal(ipOf(req, 'x-forwarded-for'), '2.2.2.2'); assert.equal(ipOf({ ...req, headers: {} }, 'x-real-ip'), '10.0.0.1');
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phaphost-')), port = 20000 + (process.pid % 20000), run = (env) => { const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: root, env: { ...process.env, HOST: '127.0.0.2', PORT: String(port), SECURE_COOKIE: '1', RAILWAY_PROJECT_ID: 'p', RAILWAY_VOLUME_MOUNT_PATH: dir, ...env } }); p.said = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { p.said += d; }); p.gone = new Promise((r) => { p.on('close', r); }); return p; };
  const none = run({ RAILWAY_VOLUME_MOUNT_PATH: '' }), weak = run({ RAILWAY_VOLUME_MOUNT_PATH: path.join(dir, 'weak') }); assert.equal(await none.gone, 1); assert.match(none.said, /Volume/); assert.equal(await weak.gone, 1); assert.match(weak.said, /ADMIN_PASSWORD/); assert.doesNotMatch(weak.said, /at .*\.js:\d/, 'บอกเป็นภาษาคน ไม่ใช่ error ยาวๆ');
  const up = async (p) => { for (let i = 0; i < 150; i += 1) { try { if ((await fetch(`http://127.0.0.2:${port}/healthz`)).ok) return; } catch { /* ยังไม่เปิด */ } await new Promise((r) => setTimeout(r, 100)); } assert.fail(p.said); };
  let p = run({ ADMIN_PASSWORD: GOOD }); await up(p); const r = await fetch(`http://127.0.0.2:${port}/`); assert.equal(r.status, 200); assert.match(r.headers.get('set-cookie'), /; Secure/); assert.match(p.said, new RegExp(`พอร์ต ${port}`)); assert.ok(!p.said.includes(GOOD), 'ไม่พิมพ์รหัสลงบันทึก'); p.kill(); await p.gone; const read = () => { const d = new DatabaseSync(path.join(dir, 'shop.db')), n = d.prepare('SELECT MIN(created_at) a, COUNT(*) n FROM orders').get(); d.close(); return `${n.a} ${n.n}`; }, was = read();
  p = run({}); await up(p); p.kill(); await p.gone; assert.equal(read(), was, 'เปิดใหม่ใช้ข้อมูลเดิม และไม่ต้องมีรหัสในตัวแปรแล้วก็ได้'); fs.rmSync(dir, { recursive: true, force: true });
});
