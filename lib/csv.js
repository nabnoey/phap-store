// ไฟล์ CSV ที่ Excel เปิดแล้วอ่านภาษาไทยได้ทันที (ขึ้นต้นด้วย BOM)
// ข้อความที่ขึ้นต้นด้วย = + - @ ถูกเติม ' ไว้ข้างหน้า กันไม่ให้ Excel รันเป็นสูตรจากชื่อหรือหมายเหตุที่ลูกค้าพิมพ์มา
const cell = (v) => {
  if (v == null) return '';
  if (typeof v === 'number') return String(v);
  // เบอร์โทรกับเลขพัสดุเป็นตัวเลขล้วน ถ้าไม่บอกว่าเป็นข้อความ Excel จะตัดศูนย์ตัวหน้าหรือปัดเลขยาวทิ้ง
  if (/^(0\d+|\d{12,})$/.test(v)) return `"=""${v}"""`;
  const s = /^[=+\-@\t\r]/.test(String(v)) ? `'${v}` : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
export const toCsv = (head, rows) => '\ufeff' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
export const sendCsv = (c, name, head, rows) => c.send(200, toCsv(head, rows), 'text/csv; charset=utf-8', { 'content-disposition': `attachment; filename="${name}-${new Date(Date.now() + 252e5).toISOString().slice(0, 10)}.csv"`, 'cache-control': 'private, no-store' });
