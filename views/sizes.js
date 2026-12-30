// ตารางไซซ์: หน้าต่างเปิดทับหน้าเดิม บอกเฉพาะไซซ์ที่สินค้าชิ้นนั้นมี ปิด JavaScript ก็เปิดได้ด้วย popover ของเบราว์เซอร์
import { html, raw } from '../lib/html.js';
import { icon } from './icons.js';

const CLOTH = [['เสื้อผ้า', 'รอบอก', 'รอบเอว', 'รอบสะโพก'], [['S', '80 ถึง 85', '62 ถึง 67', '86 ถึง 91'], ['M', '86 ถึง 91', '68 ถึง 73', '92 ถึง 97'], ['L', '92 ถึง 98', '74 ถึง 80', '98 ถึง 103'], ['XL', '99 ถึง 105', '81 ถึง 87', '104 ถึง 110']]];
const SHOES = [['รองเท้า', 'ความยาวเท้า'], [['36', '22.5'], ['37', '23'], ['38', '23.5'], ['39', '24.5'], ['40', '25']]];
const table = ([head, rows], sizes) => { const own = rows.filter((x) => sizes.includes(x[0])); return html`<div class="scroll"><table class="facts"><thead><tr>${head.map((h, i) => html`<th ${i ? raw('class="num"') : ''}>${h}</th>`)}</tr></thead><tbody>${(own.length ? own : rows).map((x) => html`<tr><th scope="row">${x[0]}</th>${x.slice(1).map((y) => html`<td class="num">${y}</td>`)}</tr>`)}</tbody></table></div>`; };

export const sizeButton = (id) => html`<button type="button" class="link sizes-open" popovertarget="${id}" data-dialog="${id}">${icon('ruler')}ตารางไซซ์</button>`;
export const sizeSheet = (id, { roles = [], sizes = [] } = {}) => html`<dialog class="sheet sheet--sizes" id="${id}" popover aria-labelledby="${id}-t"><button type="button" class="sheet__x" popovertarget="${id}" popovertargetaction="hide" data-close aria-label="ปิดตารางไซซ์">${icon('close')}</button><h2 id="${id}-t">ตารางไซซ์</h2><div class="prose"><p>ขนาดโดยประมาณ วัดเป็นเซนติเมตร ถ้าอยู่ระหว่างสองไซซ์ ให้เลือกตัวที่ใหญ่กว่า</p>${roles.some((r) => r !== 'shoes') ? table(CLOTH, sizes) : ''}${roles.includes('shoes') ? table(SHOES, sizes) : ''}</div></dialog>`;
