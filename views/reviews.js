// รีวิวในหน้าสินค้า: รายการที่ทุกคนเห็น และฟอร์มของคนที่ซื้อแล้ว รูปกับวิดีโอใช้ร่วมกับหลังร้าน
import { html, raw, num, date } from '../lib/html.js';
import { FITS } from '../lib/catalog.js';
import { CLIP_MB } from '../lib/media.js';
import { EDITS_MAX, PICS_MAX, SAY_MAX, isClip } from '../lib/reviews.js';
import { csrf, sizeName, stars } from './layout.js';
import { icon } from './icons.js';

const thumb = (x) => (isClip(x) ? html`<video src="/media/${x.id}#t=0.1" preload="metadata" muted playsinline tabindex="-1"></video><span class="shots__play">${icon('play')}</span>` : html`<img src="/media/${x.id}" alt="" loading="lazy" width="80" height="80">`);
// กดแล้วเปิดดูใหญ่ในหน้าเดิม ปิด JavaScript ก็เปิดเป็นแท็บใหม่
export const shots = (list, who) => (list?.length ? html`<ul class="shots">${list.map((x, i) => html`<li><a href="/media/${x.id}" target="_blank" rel="noopener" data-shot="${isClip(x) ? 'video' : 'image'}" aria-label="${isClip(x) ? 'วิดีโอ' : 'รูป'}ที่ ${num(i + 1)} จากรีวิวของ ${who}">${thumb(x)}</a></li>`)}</ul>` : '');

// แก้ได้อีกครั้งเดียว ใช้สิทธิ์แล้วปุ่มหายไป
const editButton = (mine) => (mine.edits < EDITS_MAX ? html`<button type="button" class="link reviews__fix" popovertarget="fix" data-dialog="fix">แก้ไข</button>` : '');
export const reviewList = (c, rows, media, mine) => html`<ul class="reviews__list">${rows.map((v) => { const [color, size] = (v.bought || '').split('|'), who = v.name.split(' ')[0]; return html`<li><p class="reviews__who">${v.rating ? stars(v.rating, `${v.rating} เต็ม 5`) : ''}<b>${who}</b>${v.id === mine?.id ? html`<span class="reviews__me">รีวิวของคุณ</span>${editButton(mine)}` : ''}<time class="muted">${date(v.created_at)}${v.edits ? ' แก้ไขแล้ว' : ''}</time></p>${color ? html`<p class="muted">${color}, ${sizeName(size)}${v.fit ? ` ไซซ์${FITS[v.fit]}` : ''}</p>` : ''}${v.body ? html`<p class="reviews__say">${v.body}</p>` : ''}${shots(media.get(v.id), who)}${v.reply ? html`<p class="reviews__reply"><b>${c.cfg.name}ตอบ</b> ${v.reply}</p>` : ''}</li>`; })}</ul>`;

// ส่งรีวิวแล้วไม่มีฟอร์มให้เขียนซ้ำ การแก้ไขอยู่ในหน้าต่างที่เปิดจากรีวิวของตัวเอง draft = ค่าที่พิมพ์ไว้ตอนส่งไม่ผ่าน
export function reviewForm(c, p, { mine, sized, had = [], draft, error }) {
  if (mine && mine.edits >= EDITS_MAX) return '';
  const v = draft || mine || {}, pick = (name, list) => list.map(([k, body]) => html`<input type="radio" name="${name}" id="${name}-${k}" value="${k}" ${String(v[name] || '') === String(k) ? 'checked' : ''}><label for="${name}-${k}">${body}</label>`);
  const file = (name, label, accept, hint, max) => html`<div class="field"><label for="r-${name}">${label} <span class="muted">(ไม่บังคับ)</span></label><input id="r-${name}" name="${name}" type="file" accept="${accept}" ${max > 1 ? 'multiple' : ''} data-files="${name}" data-max="${max}" data-mb="${CLIP_MB}" aria-describedby="h-r-${name}"><p class="field__hint" id="h-r-${name}">${hint}</p><ul class="shots" data-previews></ul></div>`;
  const form = html`<form class="form reviews__form" id="review" method="post" action="/p/${p.slug}/review" enctype="multipart/form-data" data-review>${csrf(c)}${mine && !draft ? '' : html`<h3>${mine ? 'แก้ไขรีวิวของคุณ' : 'เขียนรีวิว'}</h3>`}<p class="reviews__rule">${mine ? 'แก้ไขได้ครั้งเดียว ตรวจให้เรียบร้อยก่อนบันทึก' : 'ใส่อย่างไหนก็ได้ อย่างน้อยหนึ่งอย่าง รีวิวได้ครั้งเดียว และแก้ไขได้อีก 1 ครั้ง'}</p>
<p class="alert" role="alert" data-review-error ${error ? '' : 'hidden'}>${error || ''}</p>
<fieldset class="pick" data-clearable><legend>ให้ดาว <span class="muted">(ไม่บังคับ)</span></legend><div class="pick__row">${pick('rating', [5, 4, 3, 2, 1].map((n) => [n, html`${n}${icon('star')}`]))}</div></fieldset>${sized ? html`<fieldset class="pick" data-clearable><legend>ไซซ์เป็นอย่างไร <span class="muted">(ไม่บังคับ)</span></legend><div class="pick__row">${pick('fit', Object.entries(FITS))}</div></fieldset>` : ''}
<div class="field"><label for="body">คอมเมนต์ <span class="muted">(ไม่บังคับ)</span></label><textarea id="body" name="body" rows="3" maxlength="${SAY_MAX}" data-count aria-describedby="h-body">${v.body || ''}</textarea><p class="field__hint" id="h-body" ${(v.body || '').length > SAY_MAX ? raw('data-over') : ''}><span data-counted>${num((v.body || '').length)}</span>/${num(SAY_MAX)} ตัวอักษร</p></div>
${had.length ? html`<fieldset class="had"><legend>ที่แนบไว้แล้ว ติ๊กเพื่อเอาออก</legend><ul class="shots">${had.map((x, i) => html`<li><input type="checkbox" id="d${i}" name="drop" value="${x.id}"><label for="d${i}" aria-label="เอา${isClip(x) ? 'วิดีโอ' : 'รูป'}ที่ ${num(i + 1)} ออก">${thumb(x)}<span class="had__x">${icon('trash')}</span></label></li>`)}</ul></fieldset>` : ''}
${file('pics', 'รูป', 'image/jpeg,image/png,image/webp', `JPG PNG หรือ WebP ไม่เกิน ${PICS_MAX} รูป`, PICS_MAX)}${file('clip', 'วิดีโอ', 'video/mp4,video/webm,video/quicktime', `MP4 WebM หรือ MOV 1 คลิป ไม่เกิน ${CLIP_MB} MB`, 1)}
<button class="btn btn--primary" type="submit">${mine ? 'บันทึกการแก้ไข' : 'ส่งรีวิว'}</button></form>`;
  if (!mine || draft) return form;
  return html`${mine.hidden ? html`<p class="reviews__note">ร้านซ่อนรีวิวของคุณไว้ ${editButton(mine)}</p>` : ''}<dialog class="sheet sheet--review" id="fix" popover aria-labelledby="fix-t"><button type="button" class="sheet__x" popovertarget="fix" popovertargetaction="hide" data-close aria-label="ปิดหน้าต่างแก้ไขรีวิว">${icon('close')}</button><h2 id="fix-t">แก้ไขรีวิวของคุณ</h2>${form}</dialog>`;
}
