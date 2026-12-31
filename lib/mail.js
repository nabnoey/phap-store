// ส่งอีเมลตั้งรหัสใหม่ผ่าน Gmail ของร้าน (mail/gmail.gs) โฮสต์แบบฟรีปิดช่องส่งอีเมลตรง จึงส่งต่อทาง HTTPS
// ในเครื่องที่ยังไม่ได้ตั้งค่า พิมพ์ลิงก์ในหน้าต่างที่เปิดร้านแทน บนโฮสต์ที่ยังไม่ได้ตั้งค่า คืน null แล้วหน้าเว็บบอกตามจริง
export function mailer(env, { open = false } = {}) {
  const { MAIL_URL: url, MAIL_KEY: key } = env;
  if (!url || !key) return open ? null : async ({ to, link }) => { console.log(`ยังไม่ได้ตั้งค่าอีเมล ลิงก์ตั้งรหัสใหม่ของ ${to}\n${link}`); };
  const post = async (what) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, ...what }), signal: AbortSignal.timeout(25000) }), text = await r.text();
    let said; try { said = JSON.parse(text); } catch { throw new Error('ตัวส่งอีเมลไม่ตอบเป็น JSON ตรวจว่า Deploy แบบ Web app และเลือก Who has access เป็น Anyone'); }
    if (said.ok !== true) throw new Error(`ตัวส่งอีเมลไม่ส่งให้: ${String(said.error || 'ไม่บอกเหตุผล').slice(0, 200)}`);
  };
  // hello = ทักตอนเปิดร้าน ครั้งแรกคือการจับคู่ ครั้งต่อไปคือการเช็กว่ายังใช้ได้
  return Object.assign(({ to, name, link }) => post({ to, name, link }), { hello: () => post({ hello: true }) });
}
