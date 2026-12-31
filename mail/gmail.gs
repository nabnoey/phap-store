// วางทั้งไฟล์นี้ใน script.google.com แล้ว Deploy เป็น Web app ดูวิธีใน DEPLOY.md ข้อ "ลืมรหัสผ่าน"
const SHOP = 'https://phap-store.onrender.com';

// ส่งได้แค่อีเมลตั้งรหัสใหม่ที่ลิงก์กลับมาร้านนี้ ต่อให้กุญแจหลุด ก็เอา Gmail ไปส่งเรื่องอื่นไม่ได้
function doPost(e) {
  try {
    const m = JSON.parse(e.postData.contents);
    if (!paired(m.key)) return reply({ ok: false, error: 'กุญแจไม่ตรง ถ้าเปลี่ยน MAIL_KEY ให้กด Run ฟังก์ชัน forgetKey หนึ่งครั้ง' });
    if (m.hello) return reply({ ok: true });
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(m.to || '')) return reply({ ok: false, error: 'อีเมลไม่ถูกต้อง' });
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(String(m.link || '').replace(SHOP + '/reset/', ''))) return reply({ ok: false, error: 'ลิงก์ไม่ใช่ของร้านนี้ ตรวจบรรทัด SHOP' });
    if (MailApp.getRemainingDailyQuota() < 1) return reply({ ok: false, error: 'วันนี้ส่งครบโควตา Gmail แล้ว' });
    const name = String(m.name || '').slice(0, 80).replace(/[&<>"']/g, ' ');
    MailApp.sendEmail({
      to: m.to, name: 'พับ', subject: 'ตั้งรหัสผ่านใหม่ของร้านพับ',
      body: 'สวัสดี ' + name + '\n\nมีคนขอตั้งรหัสผ่านใหม่ของบัญชีนี้ ถ้าเป็นคุณ เปิดลิงก์นี้ภายใน 30 นาที\n' + m.link + '\n\nถ้าไม่ได้ขอ ไม่ต้องทำอะไร รหัสเดิมยังใช้ได้ และอย่าส่งลิงก์นี้ให้ใคร',
      htmlBody: '<div style="max-width:480px;margin:0 auto;padding:24px;font:16px/1.7 sans-serif;color:#2b1d20"><p style="margin:0 0 16px;font-size:24px;font-weight:700">พับ</p><p>สวัสดี ' + name + '</p><p>มีคนขอตั้งรหัสผ่านใหม่ของบัญชีนี้ ถ้าเป็นคุณ กดปุ่มด้านล่างภายใน <b>30 นาที</b></p><p style="margin:24px 0"><a href="' + m.link + '" style="display:inline-block;padding:12px 28px;border-radius:999px;background:#1f1517;color:#fff;font-weight:700;text-decoration:none">ตั้งรหัสผ่านใหม่</a></p><p style="font-size:14px;color:#6b5b5f">ถ้าไม่ได้ขอ ไม่ต้องทำอะไร รหัสเดิมยังใช้ได้ และอย่าส่งลิงก์นี้ให้ใคร</p></div>',
    });
    return reply({ ok: true });
  } catch (err) { return reply({ ok: false, error: String(err).slice(0, 200) }); }
}
function reply(x) { return ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON); }

// จับคู่กับร้านที่ทักมาครั้งแรก หลังจากนั้นต้องใช้กุญแจเดิมเท่านั้น จึงไม่ต้องคัดลอกกุญแจเอง
function paired(key) {
  if (typeof key !== 'string' || key.length < 16) return false;
  const lock = LockService.getScriptLock(); lock.waitLock(5000);
  try {
    const props = PropertiesService.getScriptProperties(), mine = props.getProperty('KEY');
    if (!mine) props.setProperty('KEY', key);
    return !mine || mine === key;
  } finally { lock.releaseLock(); }
}
function forgetKey() { PropertiesService.getScriptProperties().deleteProperty('KEY'); }
