// รันก่อนดึงสำเนาข้อมูล: ถ้ามีเครื่องเก่าเปิดอยู่ ขอให้หยุดและส่งข้อมูลให้ครบก่อน
import { handKey } from './host.js';
const url = process.env.RENDER_EXTERNAL_URL, headers = { 'x-handoff': handKey(process.env) };
const ask = (method, ms) => fetch(`${url}/handoff`, { method, headers, signal: AbortSignal.timeout(ms) }).then((r) => r.ok, () => false);
if (url && headers['x-handoff'] && await ask('GET', 4000)) {
  // เปิดต่อจากสำเนาเก่า ข้อมูลล่าสุดของเครื่องเก่าจะหาย จึงไม่เปิดดีกว่า เครื่องเก่ายังขายต่อได้
  if (!(await ask('POST', 60000))) { console.error('เครื่องเก่าส่งข้อมูลไปเก็บไม่สำเร็จ จึงยังไม่เปลี่ยนมาใช้เครื่องใหม่ ลอง deploy อีกครั้ง'); process.exit(1); }
  console.log('เครื่องเก่าส่งข้อมูลครบแล้ว');
}
