// ช่องที่อยู่แบบเลือกทีละขั้น จังหวัด > อำเภอ > ตำบล แล้วเติมรหัสไปรษณีย์ให้ ปิด JavaScript ยังพิมพ์เองได้
import { html } from '../lib/html.js';
import { PROVINCES } from '../lib/places.js';
import { field } from './layout.js';

export const placeFields = (v = {}, e = {}) => {
  const f = (n, label, o = {}) => field(n, label, { value: v[n] ?? '', error: e[n], ...o });
  return html`${f('line', 'บ้านเลขที่ ซอย ถนน', { attrs: 'autocomplete="address-line1" maxlength="200"' })}<div class="places" data-places="${JSON.stringify(PROVINCES)}"><div class="pair">${f('province', 'จังหวัด', { attrs: 'autocomplete="address-level1"' })}${f('district', 'อำเภอหรือเขต', { attrs: 'autocomplete="address-level2"' })}</div><div class="pair">${f('sub', 'ตำบลหรือแขวง', { attrs: 'autocomplete="address-level3"' })}${f('postcode', 'รหัสไปรษณีย์', { hint: 'เติมให้เองเมื่อเลือกตำบล', attrs: 'autocomplete="postal-code" inputmode="numeric" maxlength="5" data-digits' })}</div></div>`;
};
