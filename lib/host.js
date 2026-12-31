// เรื่องที่ต่างกันระหว่างเปิดในเครื่องกับเปิดบนโฮสต์: ข้อมูลเก็บไหน ใครเข้าได้ และหมายเลขเครื่องของลูกค้า
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hashPassword, verifyPassword } from './auth.js';

export const PASS_MIN = 12;
const LOCAL = ['127.0.0.1', 'localhost', '::1'];
export class HostError extends Error {}

// อ่านค่าจากโฮสต์ครั้งเดียวตอนเปิดร้าน
export function hosting(env, root) {
  const railway = Boolean(env.RAILWAY_PROJECT_ID), host = env.HOST || '127.0.0.1';
  // ไม่มีดิสก์ถาวร ออเดอร์จะหายทุกครั้งที่อัปเดตร้าน จึงไม่เปิดร้านดีกว่าเปิดแล้วข้อมูลหาย
  if (railway && !env.RAILWAY_VOLUME_MOUNT_PATH) throw new HostError('ยังไม่ได้ผูก Volume กับร้านนี้ ข้อมูลจะหายทุกครั้งที่ deploy ให้เพิ่ม Volume ใน Railway ก่อน แล้ว deploy ใหม่');
  return { host, port: Number(env.PORT) || 3000, open: !LOCAL.includes(host), secure: env.SECURE_COOKIE === '1', dir: env.DATA_DIR || env.RAILWAY_VOLUME_MOUNT_PATH || path.join(root, 'data'), ipHeader: (env.IP_HEADER || (railway ? 'x-real-ip' : '')).toLowerCase() };
}

// อยู่หลังพร็อกซีของโฮสต์ ทุกคนจะมาจากหมายเลขเดียวกัน ต้องอ่านหมายเลขจริงจากหัวข้อที่พร็อกซีใส่มา
export const ipOf = (req, header) => (header && String(req.headers[header] || '').split(',').at(-1).trim()) || req.socket.remoteAddress;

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
