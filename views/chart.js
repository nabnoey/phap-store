// กราฟด้วย HTML ล้วน ตัวหนังสือจึงไม่หดตามจอ ทุกกราฟมีตารางตัวเลขคู่กัน
import { html, num, baht } from '../lib/html.js';

const top = (max) => { const p = 10 ** Math.floor(Math.log10(Math.max(1, max))), m = max / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 4 ? 4 : m <= 6 ? 6 : m <= 8 ? 8 : 10) * p; };
const pct = (v, max) => `${Math.max(0, Math.round((v / max) * 1000) / 10)}%`;

// แท่ง = ช่วงนี้ ขีด = ช่วงก่อนหน้า ใช้แกนเดียวกัน rows: [{ name, short, now, was }]
export function columns(rows, { title, now, was }) {
  const high = Math.max(...rows.map((r) => Math.max(r.now, r.was))), max = Math.max(4, top(high)), peak = rows.reduce((a, r) => (r.now > a.now ? r : a), rows[0]);
  const step = Math.ceil(rows.length / 7), dense = rows.length > 16;
  return html`<figure class="chart" data-chart><figcaption class="chart__keys"><span class="key"><i class="key__bar"></i>${now}</span><span class="key"><i class="key__was"></i>${was}</span></figcaption>
<div class="chart__frame"><div class="chart__y" aria-hidden="true">${[max, max / 2, 0].map((v) => html`<span>${num(v)}</span>`)}</div>
<div class="chart__plot" role="img" tabindex="0" aria-label="${title} ${now} เทียบกับ${was}${peak.now ? ` สูงสุด ${peak.name} ${baht(peak.now)}` : ''}">${rows.map((r) => html`<div class="slot" data-name="${r.name}" data-now="${baht(r.now)}" data-was="${baht(r.was)}">${r.now ? html`<i class="slot__bar" style="height:${pct(r.now, max)}"></i>` : ''}${r.was ? html`<i class="slot__was" style="bottom:${pct(r.was, max)}"></i>` : ''}${r === peak && r.now ? html`<span class="slot__peak" style="bottom:${pct(Math.max(r.now, r.was), max)}">${baht(r.now)}</span>` : ''}</div>`)}</div>
<div class="chart__x" aria-hidden="true">${rows.map((r, i) => html`<span>${!dense || (rows.length - 1 - i) % step === 0 ? r.short : ''}</span>`)}</div></div>
<details class="chart__table"><summary>ดูเป็นตาราง</summary><div class="scroll"><table><thead><tr><th>วันที่</th><th class="num">${now}</th><th class="num">${was}</th></tr></thead><tbody>${rows.map((r) => html`<tr><td>${r.name}</td><td class="num">${baht(r.now)}</td><td class="num">${baht(r.was)}</td></tr>`)}</tbody></table></div></details></figure>`;
}

// แท่งนอนเรียงจากมากไปน้อย มีตัวเลขทุกแถว จึงไม่ต้องมีตารางแยก rows: [{ name, value, href, image, note }]
export const bars = (rows, { show = baht, head } = {}) => { const max = Math.max(1, ...rows.map((r) => r.value)); return html`<ol class="bars">${rows.map((r) => html`<li>${head ? head(r) : ''}<span class="bars__name">${r.href ? html`<a href="${r.href}">${r.name}</a>` : r.name}${r.note ? html` <span class="muted">${r.note}</span>` : ''}</span><b class="num">${show(r.value)}</b><span class="bars__track" aria-hidden="true"><i style="width:${pct(r.value, max)}"></i></span></li>`)}</ol>`; };
