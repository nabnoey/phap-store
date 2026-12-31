// เราเตอร์และตัวช่วย HTTP ขนาดเล็ก
export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

export function createRouter() {
  const routes = [];
  const add = (method) => (path, ...handlers) => {
    const keys = [];
    const re = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
    routes.push({ method, re, keys, handlers });
  };
  return {
    get: add('GET'), post: add('POST'),
    match(method, pathname) {
      let other = false;
      for (const r of routes) {
        const m = r.re.exec(pathname);
        if (!m) continue;
        if (r.method !== method) { other = true; continue; }
        let params;
        try { params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])); } catch { return null; }
        return { handlers: r.handlers, params };
      }
      if (other) throw new HttpError(405, 'วิธีเรียกหน้านี้ไม่ถูกต้อง');
      return null;
    },
  };
}

export const parseCookies = (h = '') => Object.fromEntries(h.split(';').map((p) => p.trim().split('=')).filter((p) => p.length === 2));

const LIMIT = 4 * 1024 * 1024;
export async function readForm(req, limit = LIMIT) {
  const type = req.headers['content-type'] || '';
  if (!/^(application\/x-www-form-urlencoded|multipart\/form-data)/i.test(type)) throw new HttpError(415, 'รูปแบบข้อมูลไม่รองรับ');
  if (Number(req.headers['content-length']) > limit) { req.resume(); throw new HttpError(413, 'ไฟล์ใหญ่เกินไป'); }
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) throw new HttpError(413, 'ไฟล์ใหญ่เกินไป'); chunks.push(c); }
  try { return await new Response(Buffer.concat(chunks), { headers: { 'content-type': type } }).formData(); }
  catch { throw new HttpError(400, 'อ่านข้อมูลในฟอร์มไม่ได้'); }
}

// อนุญาตเฉพาะ path ภายในเว็บ กัน open redirect
export const safePath = (p, fallback = '/') => (typeof p === 'string' && /^\/(?![/\\])[^\r\n\\]*$/.test(p) ? p : fallback);
