// เรื่องที่ต่างกันระหว่างเปิดในเครื่องกับเปิดบนโฮสต์: ข้อมูลเก็บไหน ใครเข้าได้ และหมายเลขเครื่องของลูกค้า
import { execFile } from 'node:child_process';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hashPassword, verifyPassword } from './auth.js';

export const PASS_MIN = 12;
const LOCAL = ['127.0.0.1', 'localhost', '::1'];
export class HostError extends Error {}

const originOf = (x) => (x && URL.canParse(x) ? new URL(x).origin : '');
// อ่านค่าจากโฮสต์ครั้งเดียวตอนเปิดร้าน
// base = ที่อยู่ร้านในลิงก์ที่ส่งทางอีเมล มาจากการตั้งค่าเท่านั้น ห้ามเชื่อหัวข้อที่เบราว์เซอร์ส่งมา
// lasting = ข้อมูลยังอยู่หลังเครื่องรีสตาร์ตไหม Render แบบฟรีล้างดิสก์ทุกครั้งที่ร้านหลับหรืออัปเดต
export function hosting(env, root) {
  const render = env.RENDER === 'true', host = env.HOST || '127.0.0.1';
  return { host, port: Number(env.PORT) || 3000, open: !LOCAL.includes(host), secure: env.SECURE_COOKIE === '1', dir: env.DATA_DIR || path.join(root, 'data'), lasting: !render || Boolean(env.DATA_DIR || env.BACKUP_BUCKET), copies: Boolean(env.BACKUP_BUCKET), handKey: handKey(env), site: originOf(env.SITE_URL), base: originOf(env.SITE_URL) || originOf(env.RENDER_EXTERNAL_URL) || (LOCAL.includes(host) ? `http://localhost:${Number(env.PORT) || 3000}` : ''), ipHeaders: (env.IP_HEADER || (render ? 'x-vercel-forwarded-for,cf-connecting-ip,x-forwarded-for' : '')).toLowerCase().split(',').map((x) => x.trim()).filter(Boolean) };
}

// ส่งข้อมูลล่าสุดไปที่เก็บเดี๋ยวนี้ ตอบ true เมื่อไปถึงจริง
export const syncNow = (file) => new Promise((done) => { execFile('litestream', ['sync', '-wait', '-timeout', '20', '-socket', '/tmp/litestream.sock', file], { timeout: 25000 }, (e) => done(!e)); });

// ตอนอัปเดตร้าน โฮสต์เปิดเครื่องใหม่ก่อนปิดเครื่องเก่า ถ้าเขียนข้อมูลพร้อมกันสองเครื่อง สำเนาที่เก็บไว้จะเสีย
// เครื่องใหม่จึงขอให้เครื่องเก่าหยุดรับงานและส่งข้อมูลให้ครบก่อน แล้วค่อยดึงมาเปิดต่อ
export const handKey = (env) => (env.BACKUP_KEY ? createHmac('sha256', env.BACKUP_KEY).update('handoff').digest('hex') : '');
const WAIT = `<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="8"><title>กำลังอัปเดตร้าน</title><body style="font:1.125rem/1.7 system-ui;display:grid;place-content:center;min-height:90vh;margin:0;padding:1rem;text-align:center"><h1 style="font-size:1.5rem">กำลังอัปเดตร้าน</h1><p>อีกไม่กี่วินาทีหน้านี้จะโหลดใหม่ให้เอง</p>`;
export function handoff(key, save, stop) {
  let paused = false; const same = (v) => { const a = Buffer.from(String(v || '')), b = Buffer.from(key); return a.length === b.length && timingSafeEqual(a, b); };
  const give = async (say) => { paused = true; await new Promise((r) => setTimeout(r, 300)); const saved = await save(); if (saved) stop(); else paused = false; say(saved ? 200 : 503, saved ? 'saved' : 'not saved'); };
  return (req, res) => {
    const at = req.url.split('?')[0], say = (status, body, type = 'text/plain; charset=utf-8') => { res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...(status === 503 ? { 'retry-after': '10' } : {}) }); res.end(body); return true; };
    if (at === '/handoff' && key) {
      if (!same(req.headers['x-handoff'])) return say(404, 'not found');
      if (req.method !== 'POST' || paused) return say(200, paused ? 'paused' : 'open');
      give(say); return true;
    }
    if (!paused) return false;
    return at === '/healthz' ? say(200, 'ok') : say(503, WAIT, 'text/html; charset=utf-8');
  };
}

// อยู่หลังพร็อกซีของโฮสต์ ทุกคนจะมาจากหมายเลขเดียวกัน ต้องอ่านหมายเลขจริงจากหัวข้อที่พร็อกซีใส่มา
export const ipOf = (req, headers = []) => { for (const h of headers) { const ip = String(req.headers[h] || '').split(',').at(-1).trim(); if (ip) return ip; } return req.socket.remoteAddress; };

// มาจากหน้าของร้านเองไหม ลูกค้าเข้าผ่าน Vercel แต่ร้านรันอยู่บน Render ชื่อเว็บสองฝั่งจึงไม่ตรงกัน
export const ownPage = (req, site = '') => { const ref = req.headers.referer, u = ref && URL.canParse(ref) ? new URL(ref) : null; return u && [req.headers.host, req.headers['x-forwarded-host'], site && new URL(site).host].includes(u.host) ? u : null; };

// รหัสผ่านทดลองอยู่ใน GitHub ใครก็อ่านได้ ก่อนเปิดให้คนอื่นเข้าจึงต้องเปลี่ยนทุกบัญชีที่ยังใช้รหัสนั้น
// เจ้าของร้านใช้ ADMIN_PASSWORD จากโฮสต์ บัญชีทดลองที่เหลือได้รหัสสุ่มที่ไม่มีใครรู้
export async function lockDemoAccounts(db, accounts, password = '') {
  const weak = [];
  for (const key of ['admin', 'manager', 'packer', 'customer']) {
    const a = accounts[key], u = a && db.get('SELECT id, pass FROM users WHERE email = ?', a.email);
    if (u && await verifyPassword(a.password, u.pass)) weak.push([key, u.id]);
  }
  const owner = weak.some(([k]) => k === 'admin'), known = Object.values(accounts).some((a) => a?.password === password);
  if (owner && (password.length < PASS_MIN || known)) throw new HostError(`ตั้งรหัสผ่านเจ้าของร้านก่อน: เพิ่มตัวแปร ADMIN_PASSWORD ยาวอย่างน้อย ${PASS_MIN} ตัวอักษร และห้ามใช้รหัสทดลอง`);
  const next = await Promise.all(weak.map(async ([k, id]) => [id, await hashPassword(k === 'admin' ? password : randomBytes(24).toString('base64url'))]));
  db.tx(() => { for (const [id, pass] of next) { db.run('UPDATE users SET pass = ? WHERE id = ?', pass, id); db.run('DELETE FROM sessions WHERE user_id = ?', id); } });
  return weak.length;
}

// สำเนาฐานข้อมูลไฟล์เดียวที่ครบ ทำได้ขณะร้านเปิดอยู่ ส่งเสร็จแล้วลบสำเนาทิ้ง
export function sendBackup(c, db) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phap-')), file = path.join(dir, 'shop.db'), drop = () => fs.rmSync(dir, { recursive: true, force: true });
  try { db.run('VACUUM INTO ?', file); } catch (e) { drop(); throw e; }
  const name = `shop-${new Date(Date.now() + 252e5).toISOString().slice(0, 16).replace(/[T:]/g, '-')}.db`;
  c.res.writeHead(200, { 'content-type': 'application/vnd.sqlite3', 'content-length': fs.statSync(file).size, 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'private, no-store' });
  const out = fs.createReadStream(file); c.res.on('close', () => { out.destroy(); }); out.on('close', drop); out.on('error', () => c.res.destroy()); out.pipe(c.res);
}
