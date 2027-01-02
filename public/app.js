// ส่วนเสริมของหน้าร้าน ทุกหน้าใช้งานได้แม้ปิด JavaScript
document.documentElement.classList.add('js');
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const make = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* เก็บไม่ได้ก็ไม่เป็นไร */ } } };
const send = (form, extra) => fetch(form.action, { method: 'POST', body: new URLSearchParams([...new FormData(form), ...(extra || [])]), headers: { accept: 'application/json' } });

// แผ่นข้อความลอย
let gone; const toast = (el) => { $('.toast')?.remove(); clearTimeout(gone); el.classList.add('toast'); el.setAttribute('role', 'status'); ($$('dialog[open]').pop() || document.body).append(el); gone = setTimeout(() => el.remove(), 5000); };
const say = (text, bad) => toast(make('p', bad ? 'toast--plain toast--bad' : 'toast--plain', text));
const added = (r) => {
  const box = make('div'), what = make('p', 'toast__what'), pic = make('img'), go = make('p', 'toast__go'), cart = make('a', 'btn btn--small', 'ดูตะกร้า'), pay = make('a', 'btn btn--small btn--primary', 'ชำระเงิน');
  pic.src = r.image; pic.alt = ''; what.append(pic, make('b', '', 'ใส่ตะกร้าแล้ว'), make('span', '', `${r.name} ${r.kind}`)); cart.href = '/cart'; pay.href = '/checkout'; go.append(cart, pay); box.append(what); if (r.free) box.append(make('p', 'toast__free', r.free)); if (r.note) box.append(make('p', 'toast__note', r.note)); box.append(go); toast(box);
  $$('[data-cart-count]').forEach((b) => { b.textContent = r.count; b.hidden = !r.count; });
};

// ---- เลือกสี ไซซ์ จำนวน ใช้ทั้งหน้าสินค้าและหน้าต่างเลือกไซซ์ ----
const stepped = (box) => { const i = $('input', box), n = Math.min(Number(i.max), Math.max(1, Math.round(Number(i.value)) || 1)); i.value = n; $('[data-by="-1"]', box).disabled = n <= 1 && !box.dataset.ask; $('[data-by="1"]', box).disabled = n >= Number(i.max); };
const syncBuy = (f) => {
  const vs = JSON.parse(f.dataset.variants), val = (n) => $(`[name=${n}]:checked`, f).value, color = val('color'), size = val('size'), v = vs.find((x) => x[0] === size && x[1] === color), n = v ? v[2] : 0, note = $('[data-stock]', f), box = $('[data-step]', f);
  $$('[name=size]', f).forEach((r) => { const x = vs.find((y) => y[0] === r.value && y[1] === color); r.nextElementSibling.classList.toggle('is-out', !x || x[2] === 0); });
  $('[data-color]', f).textContent = color; note.textContent = !v ? 'ไม่มีไซซ์นี้ในสีที่เลือก' : n === 0 ? 'ไซซ์และสีนี้หมด' : n <= 5 ? `เหลือ ${n} ชิ้นสุดท้าย` : 'มีของพร้อมส่ง'; note.classList.toggle('is-low', n > 0 && n <= 5);
  $('input', box).max = Math.min(10, Math.max(1, n)); stepped(box); [...f.querySelectorAll('[type=submit]'), ...$$(`[form="${f.id}"]`)].forEach((b) => { b.disabled = n === 0; });
};
const wire = (root) => { $$('[data-buy]', root).forEach(syncBuy); $$('[data-step]', root).forEach(stepped); };
wire(document); addEventListener('pageshow', () => wire(document));

let wait; document.addEventListener('change', (e) => {
  const buy = e.target.closest('[data-buy]'), step = e.target.closest('[data-step]'); if (step) stepped(step); if (buy && !step) syncBuy(buy);
  if (step?.closest('.lines__qty')) { clearTimeout(wait); wait = setTimeout(() => step.closest('form').requestSubmit(), 450); }
});
document.addEventListener('click', (e) => {
  const by = e.target.closest('[data-by]'); if (!by) return;
  const box = by.closest('[data-step]'), i = $('input', box); if (box.dataset.ask && by.dataset.by === '-1' && Number(i.value) <= 1) return open($(`#${box.dataset.ask}`)); // ลดจากชิ้นสุดท้าย = ลบออก ถามก่อน
  i.value = Number(i.value) + Number(by.dataset.by); i.dispatchEvent(new Event('change', { bubbles: true }));
});

// ---- หน้าต่าง ----
const open = (d) => { if (!d.open) d.showModal(); };
document.addEventListener('click', async (e) => {
  const help = e.target.closest('[data-dialog]'), shut = e.target.closest('[data-close]'); if (help) { e.preventDefault(); const m = help.closest('details[data-drop]'); if (m) { m.open = false; $('summary', m).focus(); } return open($(`#${help.dataset.dialog}`)); } if (shut) { e.preventDefault(); return shut.closest('dialog').close(); }
  if (e.target.matches('dialog.sheet, dialog.leave')) { const r = e.target.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close(); return; } // กดนอกหน้าต่างถึงจะปิด
  const quick = e.target.closest('[data-quick]'); if (!quick || e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault();
  let d = $('#quick'); if (!d) { d = make('dialog', 'sheet'); d.id = 'quick'; d.setAttribute('aria-labelledby', 'quick-t'); document.body.append(d); }
  try {
    const r = await fetch(`/quick/${encodeURIComponent(quick.dataset.quick)}`); if (!r.ok) throw new Error(r.status);
    const x = make('button', 'sheet__x', '×'); x.type = 'button'; x.dataset.close = ''; x.setAttribute('aria-label', 'ปิด'); d.innerHTML = await r.text(); d.prepend(x); wire(d); open(d); $('[name=color]:checked', d)?.focus({ preventScroll: true });
  } catch { location.href = quick.href; }
});

// ---- แมตช์ชุด: ยอดตามชิ้นที่ติ๊ก ตั้งไซซ์ทีเดียวทั้งชุด จำไซซ์ไว้ในเครื่องนี้ และสลับชิ้นโดยไม่โหลดหน้า ----
const mine = () => { const m = store.get('sizes'); return Array.isArray(m) ? {} : m; }, keep = (s) => { const v = s.selectedOptions[0]?.dataset.size; if (v && !v.startsWith('ฟรี')) store.set('sizes', { ...mine(), [s.dataset.kind]: v }); };
const choose = (s, size) => { const o = [...s.options].find((x) => x.dataset.size === size && !x.disabled); if (o) { s.value = o.value; s.removeAttribute('aria-invalid'); } return Boolean(o); };
const sized = (f) => { const li = $$('[data-item]', f).find((x) => $('[name=on]', x).checked && $('select', x)?.value === ''); if (!li) return true; const s = $('select', li); s.setAttribute('aria-invalid', 'true'); s.scrollIntoView({ block: 'center' }); s.focus({ preventScroll: true }); say(`เลือกไซซ์ของ${li.dataset.name}ก่อน`, true); return false; };
const fitting = (first) => {
  const f = $('[data-fit]'); if (!f) return; let n = 0, sum = 0; const my = mine(); if (first) $$('select', f).forEach((s) => { if (!s.value && my[s.dataset.kind]) choose(s, my[s.dataset.kind]); });
  $$('[data-item]', f).forEach((li) => { const on = $('[name=on]', li).checked; li.classList.toggle('is-off', !on); if (on) { n += 1; sum += Number(li.dataset.price); } });
  $$('[data-fit-n]').forEach((b) => { b.textContent = n; }); $$('[data-fit-total]').forEach((b) => { b.textContent = `฿${sum.toLocaleString('en-US')}`; }); $$('[data-fit-go]').forEach((b) => { b.disabled = !n; b.textContent = n === $$('[data-item]', f).length ? 'ใส่ตะกร้าทั้งชุด' : `ใส่ตะกร้า ${n} ชิ้น`; });
};
fitting(true); addEventListener('pageshow', () => fitting(true));
document.addEventListener('change', (e) => { const f = e.target.closest('[data-fit]'); if (!f) return; if (e.target.matches('select')) { e.target.removeAttribute('aria-invalid'); keep(e.target); } fitting(); });
document.addEventListener('click', async (e) => {
  const all = e.target.closest('[data-all]'); if (all) { const f = all.closest('[data-fit]'), miss = $$('select[data-kind=cloth]', f).filter((s) => [...s.options].some((o) => o.dataset.size && !o.dataset.size.startsWith('ฟรี')) && !choose(s, all.dataset.all)); store.set('sizes', { ...mine(), cloth: all.dataset.all }); say(miss.length ? `ตั้งไซซ์ ${all.dataset.all} แล้ว เหลือ ${miss.length} ชิ้นที่ไม่มีไซซ์นี้` : `ตั้งไซซ์ ${all.dataset.all} ให้เสื้อผ้าทั้งชุดแล้ว`, miss.length > 0); return; }
  const a = e.target.closest('[data-swap]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); const box = $('[data-outfit]'), was = new Map($$('select', box).map((s) => [s.name, s.value])), off = $$('[name=on]', box).filter((x) => !x.checked).map((x) => x.value);
  try {
    const r = await fetch(a.href); if (!r.ok) throw new Error(r.status); const next = $('[data-outfit]', new DOMParser().parseFromString(await r.text(), 'text/html')); box.innerHTML = next.innerHTML; history.replaceState(history.state, '', a.href);
    $$('select', box).forEach((s) => { if (was.get(s.name) && [...s.options].some((o) => o.value === was.get(s.name))) s.value = was.get(s.name); }); $$('[name=on]', box).forEach((x) => { if (off.includes(x.value)) x.checked = false; }); fitting(true);
    const li = $(`[data-item="${a.dataset.swap}"]`, box); $('summary', li || box)?.focus({ preventScroll: true }); say(li ? `สลับเป็น${li.dataset.name}แล้ว` : 'กลับเป็นชุดเดิมแล้ว');
  } catch { location.href = a.href; }
});

// ออกจากหน้าสรุปคำสั่งซื้อไปเก็บโค้ด กลับมาแล้วที่อยู่ที่พิมพ์ค้างไว้ต้องไม่หาย
const keepDraft = () => { const f = $('[data-checkout]'); if (f) try { sessionStorage.setItem('draft', JSON.stringify([...new FormData(f)].filter(([k]) => k !== '_csrf' && k !== 'items' && !k.startsWith('expect_')))); } catch { /* เก็บไม่ได้ก็พิมพ์ใหม่ */ } };
document.addEventListener('click', (e) => { if (e.target.closest('[data-draft]')) keepDraft(); });
// เลือกโค้ดแล้วยอดเปลี่ยนทันที หน้าต่างยังเปิดอยู่จนกว่าลูกค้าจะกดปิด
const recount = async () => {
  const r = await fetch(location.pathname, { headers: { 'cache-control': 'no-store' } }); if (!r.ok || r.redirected) return location.reload(); const next = new DOMParser().parseFromString(await r.text(), 'text/html');
  $$('[data-re]').forEach((x) => { const y = $(`[data-re="${x.dataset.re}"]`, next); if (!y) return; x.innerHTML = y.innerHTML; x.className = y.className; });
  const f = $('[data-checkout]'), g = $('[data-checkout]', next); if (f && g) { f.dataset.totals = g.dataset.totals; $$('[name^=expect_]', f).forEach((x) => { x.value = $(`[name=${x.name}]`, g).value; }); $$('.choice', f).forEach((x, n) => { const a = $('.num', x), b = $('.num', $$('.choice', g)[n]); if (a && b) a.textContent = b.textContent; }); $('[name=ship]:checked', f).dispatchEvent(new Event('change', { bubbles: true })); }
  else { const a = $('.buybar [data-total]'), b = $('.buybar [data-total]', next); if (a && b) a.textContent = b.textContent; }
};
// ---- ช่องที่รับเฉพาะตัวเลข: ตัวอักษร เครื่องหมาย และค่าติดลบพิมพ์ไม่ติด วางมาก็เหลือแต่ตัวเลข ----
document.addEventListener('beforeinput', (e) => { if (e.target.matches?.('[data-digits]') && e.data && /[^0-9]/.test(e.data) && e.inputType === 'insertText') e.preventDefault(); });
document.addEventListener('input', (e) => { const i = e.target; if (i.matches?.('[data-digits]') && /[^0-9]/.test(i.value)) i.value = i.value.replace(/[^0-9]/g, ''); if (i.matches?.('[data-count]')) { const b = $('[data-counted]', i.form); b.textContent = i.value.length; b.parentElement.toggleAttribute('data-over', i.value.length > i.maxLength); } });

// ---- รีวิว: ดูรูปที่เลือกก่อนส่ง ย่อรูปในเครื่อง (ข้อมูลตำแหน่งในรูปหายไปด้วย) และบอกทันทีเมื่อไฟล์ใหญ่เกิน ----
const shrink = async (file) => {
  try { const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), cv = make('canvas'); cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k)); const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(bmp, 0, 0, cv.width, cv.height); const b = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.86)); return b ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file; } catch { return file; }
};
document.addEventListener('change', async (e) => {
  const i = e.target; if (!i.matches('[data-files]')) return; const video = i.dataset.files === 'clip', max = Number(i.dataset.max), mb = Number(i.dataset.mb), list = $('[data-previews]', i.closest('.field')), go = $('[type=submit]', i.form); let files = [...i.files];
  if (files.length > max) { say(`เลือกได้ ${max} รูป ใช้ ${max} รูปแรก`, true); files = files.slice(0, max); } if (video && files[0]?.size > mb * 1048576) { say(`วิดีโอใหญ่เกินไป ใช้ได้ไม่เกิน ${mb} MB`, true); files = []; }
  go.disabled = true; try { if (!video) files = await Promise.all(files.map(shrink)); const dt = new DataTransfer(); files.forEach((f) => dt.items.add(f)); i.files = dt.files; } finally { go.disabled = false; }
  $$('img, video', list).forEach((x) => { x.onerror = null; URL.revokeObjectURL(x.src); }); list.replaceChildren(...files.map((f) => { const li = make('li'), x = make(video ? 'video' : 'img'); x.src = URL.createObjectURL(f); if (video) { x.muted = true; x.controls = true; x.playsInline = true; x.onerror = () => { i.value = ''; li.remove(); say('เปิดวิดีโอนี้ไม่ได้ ลองบันทึกเป็น MP4 แล้วเลือกใหม่', true); }; } else x.alt = f.name; li.append(x); return li; }));
});
// กดดาวหรือไซซ์ที่เลือกไว้ซ้ำ = ไม่เลือก
const clearable = (root) => $$('[data-clearable]', root).forEach((f) => { let was = $(':checked', f); f.addEventListener('click', (e) => { if (!e.target.matches('input')) return; if (was === e.target) { e.target.checked = false; was = null; } else was = e.target; }); }); clearable(document);
// แก้รีวิวจากหน้าบัญชี: หยิบหน้าต่างแก้ไขของสินค้านั้นมาเปิดตรงนี้เลย
document.addEventListener('click', async (e) => {
  const a = e.target.closest('[data-fix]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault();
  try { const r = await fetch(new URL(a.href).pathname), d = r.ok && $('#fix', new DOMParser().parseFromString(await r.text(), 'text/html')), was = $('#fix'); if (!d) throw new Error(r.status); if (was) was.replaceWith(d); else document.body.append(d); clearable(d); open(d); } catch { location.href = a.href; }
});
// ปุ่มย้อนกลับ: กลับไปตำแหน่งเดิมที่เลื่อนไว้ ถ้าประวัติพากลับไม่ได้ก็ไปตามลิงก์
document.addEventListener('click', (e) => { const a = e.target.closest('[data-back]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey || history.length < 2) return; e.preventDefault(); const here = location.pathname; history.back(); setTimeout(() => { if (location.pathname === here) location.href = a.href; }, 500); });
document.addEventListener('submit', async (e) => {
  const f = e.target; if (!f.matches('[data-review]')) return; e.preventDefault(); const go = $('[type=submit]', f), text = go.textContent, bad = $('[data-review-error]', f); if (go.disabled) return; go.disabled = true; go.textContent = 'กำลังส่ง'; bad.hidden = true;
  const fail = (t) => { bad.textContent = t; bad.hidden = false; bad.scrollIntoView({ block: 'center' }); go.disabled = false; go.textContent = text; };
  try { const r = await fetch(f.action, { method: 'POST', body: new FormData(f), headers: { accept: 'application/json' } }); if (r.ok) { if ($('#reviews')) location.hash = 'reviews'; return location.reload(); } fail(r.status === 413 ? 'ไฟล์รวมกันใหญ่เกินไป ลดจำนวนรูปหรือใช้คลิปที่สั้นลง' : r.status === 422 ? (await r.json()).error : 'ส่งรีวิวไม่ได้ โหลดหน้าใหม่แล้วลองอีกครั้ง'); } catch { fail('ส่งไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วลองอีกครั้ง'); }
});
// กดรูปหรือวิดีโอในรีวิวแล้วเปิดดูใหญ่
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-shot]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault();
  let d = $('#shot'); if (!d) { d = make('dialog', 'shot'); d.id = 'shot'; d.addEventListener('close', () => d.replaceChildren()); d.addEventListener('click', (x) => { if (x.target === d) d.close(); }); document.body.append(d); }
  const v = a.dataset.shot === 'video', x = make('button', 'sheet__x', '×'), el = make(v ? 'video' : 'img'); x.type = 'button'; x.dataset.close = ''; x.setAttribute('aria-label', 'ปิด'); el.src = a.href; if (v) { el.controls = true; el.autoplay = true; el.playsInline = true; el.onerror = () => el.replaceWith(make('p', 'shot__bad', 'เบราว์เซอร์นี้เปิดวิดีโอนี้ไม่ได้')); } else el.alt = a.getAttribute('aria-label'); d.setAttribute('aria-label', a.getAttribute('aria-label')); d.replaceChildren(x, el); open(d);
});

// ---- ส่งฟอร์มเบื้องหลัง: ใส่ตะกร้าและหัวใจ ----
document.addEventListener('submit', async (e) => {
  const f = e.target; if (f.method !== 'post' || f.matches('[data-review]')) return;
  if (f.matches('[data-fit]') && !sized(f)) return e.preventDefault();
  if (f.matches('[data-buy], [data-like], [data-fit], [data-keep], [data-coupon]')) {
    e.preventDefault(); if (f.dataset.sent) return; f.dataset.sent = '1';
    try {
      const r = await send(f), out = await r.json(); if (out.login) { location.href = out.login; return; }
      if (f.matches('[data-like]')) { const b = $('button', f); b.classList.toggle('is-on', out.on); b.setAttribute('aria-pressed', String(out.on)); say(out.on ? 'เก็บไว้ในรายการที่ชอบแล้ว' : 'เอาออกจากรายการที่ชอบแล้ว'); }
      else if (f.matches('[data-coupon]')) { const p = $('[data-coupon-error]', f.closest('dialog')); p.hidden = r.ok; if (!r.ok) { p.textContent = out.error; return; } const code = f.elements.code; if (code?.type !== 'hidden' && code) code.value = ''; await recount(); $('.sheet__x', f.closest('dialog') || $('#coupon'))?.focus({ preventScroll: true }); }
      else if (f.matches('[data-keep]') && r.ok) { f.closest('[data-codes]').outerHTML = out.html; say(out.text); }
      else if (r.ok) { f.closest('dialog')?.close(); added(out); } else say(out.error, true);
    } catch { delete f.dataset.sent; f.submit(); return; } finally { delete f.dataset.sent; }
    return;
  }
  if (f.dataset.sent) return e.preventDefault(); f.dataset.sent = '1'; // กันกดส่งซ้ำ
});
addEventListener('pageshow', () => $$('form[data-sent]').forEach((f) => delete f.dataset.sent));

// ---- รายการสินค้า: กดตัวกรองแล้วผลเปลี่ยนทันที ปุ่มย้อนกลับของเบราว์เซอร์พาไปตัวกรองก่อนหน้า ----
$$('[data-list]').forEach((box) => {
  const range = $('[data-range]', box), key = () => (range ? `${range.elements.min.value}|${range.elements.max.value}` : ''); let run, was = key();
  const load = async (url, push = true) => {
    const typed = key();
    run?.abort(); const mine = run = new AbortController(), at = new URL(url, location.href);
    try {
      const r = await fetch(at.pathname + at.search, { signal: mine.signal }); if (!r.ok) throw new Error(r.status);
      const doc = new DOMParser().parseFromString(await r.text(), 'text/html'), next = $('[data-list]', doc); if (mine !== run) return;
      $$('[data-live]', box).forEach((el) => { const n = $(`[data-live="${el.dataset.live}"]`, next); if (n) el.innerHTML = n.innerHTML; });
      if (range && key() === typed) { for (const n of ['min', 'max']) range.elements[n].value = $(`#${n}`, next)?.value || ''; was = key(); } // กำลังพิมพ์เลขใหม่อยู่ ไม่เขียนทับ
      document.title = doc.title; if (push) history.pushState({ list: true }, '', at.pathname + at.search);
    } catch (e) { if (e.name !== 'AbortError') location.href = url; }
  };
  box.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey || a.closest('.card, .outfit, .crumbs, .empty, .rounds') || a.matches('[data-open], [data-shut]')) return;
    if (a.closest('[data-live], [data-clear]')) { e.preventDefault(); load(a.href); if (a.closest('.pager')) box.scrollIntoView(); }
  });
  box.addEventListener('submit', (e) => { const f = e.target.closest('[data-range]'); if (!f) return; e.preventDefault(); const u = new URLSearchParams([...new FormData(f)].filter(([, v]) => v !== '')), to = `/shop${u.size ? `?${u}` : ''}`; if (key() === was) return; was = key(); load(to); });
  // พิมพ์เสร็จแล้วกด Enter หรือแตะที่อื่น คีย์แพดตัวเลขของ iPhone ไม่มีปุ่ม Enter
  range?.addEventListener('focusout', (e) => { if (!range.contains(e.relatedTarget) && key() !== was) range.requestSubmit(); }); // ข้ามจากช่องต่ำสุดไปช่องสูงสุดยังไม่กรอง
  addEventListener('popstate', () => { if (!location.hash) load(location.href, false); });
});

// ---- เมนูที่กางออก: ชี้หรือกดก็เปิด กดที่อื่นหรือ Escape แล้วปิด ----
const drop = (d) => {
  let t; if (matchMedia('(hover: hover)').matches) { d.addEventListener('pointerenter', () => { clearTimeout(t); t = setTimeout(() => { d.open = true; }, 90); }); d.addEventListener('pointerleave', () => { clearTimeout(t); t = setTimeout(() => { d.open = false; }, 220); }); $('summary', d).addEventListener('click', (e) => { if (e.detail && d.open) e.preventDefault(); }); }
  document.addEventListener('click', (e) => { if (!d.contains(e.target)) d.open = false; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && d.open) { d.open = false; $('summary', d).focus(); } });
};
$$('[data-drop]').forEach(drop);
// ---- เมนูหมวด: ชี้แล้วเปลี่ยนประเภทด้านขวา ----
$$('[data-mega]').forEach((d) => {
  const show = (a) => { $$('[data-rail]', d).forEach((x) => x.classList.toggle('is-on', x === a)); $$('[data-pane]', d).forEach((p) => p.classList.toggle('is-on', p.dataset.pane === a.dataset.rail)); };
  $$('[data-rail]', d).forEach((a) => { a.addEventListener('pointerenter', () => show(a)); a.addEventListener('focus', () => show(a)); });
  drop(d);
});

// ---- ช่องค้นหา: คำล่าสุด คำแนะนำของร้าน และผลระหว่างพิมพ์ ----
$$('[data-find]').forEach((f) => {
  const box = $('input', f), panel = $('[data-panel]', f), hits = $('[data-hits]', f), old = $('[data-recent]', f), hot = $('[data-hot]', f); let run, t, on = -1;
  const recent = () => { const list = store.get('finds'); old.hidden = !list.length || Boolean(box.value.trim()); $('ul', old).replaceChildren(...list.map((w) => { const li = make('li'), a = make('a', '', w); a.href = `/shop?q=${encodeURIComponent(w)}`; li.append(a); return li; })); if (hot) hot.hidden = Boolean(box.value.trim()); };
  const show = () => { recent(); panel.hidden = old.hidden && (!hot || hot.hidden) && !hits.childElementCount; };
  const look = async () => {
    const q = box.value.trim(); on = -1; run?.abort(); if (!q) { hits.replaceChildren(); return show(); }
    const mine = run = new AbortController();
    try {
      const r = await (await fetch(`/suggest?q=${encodeURIComponent(q)}`, { signal: mine.signal })).json(); if (mine !== run) return;
      const ul = make('ul', 'hits'), row = (href, first, text, end) => { const li = make('li'), a = make('a'); a.href = href; a.append(first, make('span', '', text), make('span', 'muted', end)); li.append(a); ul.append(li); };
      for (const w of r.words) row(w.href, make('span', 'muted', '›'), w.text, w.note); for (const p of r.goods) { const i = make('img'); i.src = p.image; i.alt = ''; row(p.href, i, p.name, p.price); }
      hits.replaceChildren(...(ul.childElementCount ? [ul] : [make('p', 'muted', 'ไม่มีคำที่ตรง กดค้นหาเพื่อดูผลทั้งหมด')])); show();
    } catch { /* พิมพ์ต่อแล้ว หรือเน็ตหลุด */ }
  };
  box.addEventListener('focus', show); box.addEventListener('input', () => { clearTimeout(t); t = setTimeout(look, 140); });
  f.addEventListener('submit', () => { const q = box.value.trim(); if (q) store.set('finds', [q, ...store.get('finds').filter((x) => x !== q)].slice(0, 6)); });
  $('[data-forget]', f).addEventListener('click', () => { store.set('finds', []); show(); box.focus(); });
  f.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { panel.hidden = true; return; } if (!['ArrowDown', 'ArrowUp'].includes(e.key) || panel.hidden) return;
    const links = $$('a', panel).filter((a) => a.checkVisibility()); if (!links.length) return; e.preventDefault(); on = links.indexOf(document.activeElement); const to = on + (e.key === 'ArrowDown' ? 1 : -1); (to < 0 ? box : links[Math.min(to, links.length - 1)]).focus();
  });
  document.addEventListener('click', (e) => { if (!f.contains(e.target)) panel.hidden = true; }); f.addEventListener('focusout', (e) => { if (e.relatedTarget && !f.contains(e.relatedTarget)) panel.hidden = true; });
});

// ---- เวลานับถอยหลังของแฟลชเซล จบแล้วโหลดหน้าใหม่ให้เห็นราคาปกติ ----
const pad = (n) => String(n).padStart(2, '0'); let over = false;
const tick = () => $$('.timer').forEach((t) => { const s = Math.max(0, Math.floor((Number(t.dataset.ends) - Date.now()) / 1000)), d = Math.floor(s / 86400), set = (k, v) => { const b = $(`[data-${k}]`, t); if (b && b.textContent !== v) b.textContent = v; }; const day = $('[data-d]', t); day.hidden = !d; $('b', day).textContent = d; set('h', pad(Math.floor((s % 86400) / 3600))); set('m', pad(Math.floor((s % 3600) / 60))); set('s', pad(s % 60)); if (!s && !over) { over = true; setTimeout(() => location.reload(), 1500); } });
if ($('.timer')) { tick(); setInterval(tick, 1000); }

// ---- รูป: ชี้การ์ดแล้วเห็นภาพใกล้ และเลื่อนรูปในหน้าสินค้า ----
document.addEventListener('pointerover', (e) => { const p = e.pointerType === 'mouse' && e.target.closest('.card')?.querySelector('[data-alt]'); if (!p) return; const i = make('img', 'card__alt'); i.alt = ''; i.onload = () => i.classList.add('is-ready'); i.src = p.dataset.alt; p.removeAttribute('data-alt'); $('.photo', p).after(i); });
$$('[data-gallery]').forEach((g) => {
  const main = $('.gallery__main', g), links = $$('.gallery__thumbs a', g), at = $('[data-at]', g), go = (i) => main.scrollTo({ left: i * main.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  links.forEach((a, i) => { a.addEventListener('click', (e) => { e.preventDefault(); go(i); }); a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') go(i); }); });
  main.addEventListener('scroll', () => { const i = Math.round(main.scrollLeft / main.clientWidth); links.forEach((a, n) => (n === i ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'))); if (at) at.textContent = i + 1; }, { passive: true });
  main.addEventListener('keydown', (e) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by) { e.preventDefault(); go(Math.round(main.scrollLeft / main.clientWidth) + by); } });
});

// ---- เพิ่งดูไป เก็บไว้ในเบราว์เซอร์นี้เท่านั้น ----
{
  const me = Number($('[data-seen-id]')?.dataset.seenId), ids = store.get('seen').filter((x) => Number.isInteger(x) && x !== me), box = $('[data-seen]'); if (me) store.set('seen', [me, ...ids].slice(0, 12));
  if (box && ids.length) fetch(`/seen?ids=${ids.slice(0, 6).join(',')}`).then((r) => (r.ok ? r.text() : '')).then((t) => { if (t) { $('[data-seen-list]', box).innerHTML = t; box.hidden = false; } }).catch(() => {});
}

// หน้าหมวดทั้งหมด: เลื่อนแล้วเมนูซ้ายตามไปด้วย
$$('[data-spy]').forEach((nav) => { const links = $$('a', nav), secs = links.map((a) => $(a.getAttribute('href'))), sync = () => { const y = innerHeight * 0.35; let i = secs.findLastIndex((s) => s.getBoundingClientRect().top < y); if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) i = secs.length - 1; links.forEach((a, n) => a.classList.toggle('is-on', n === Math.max(0, i))); }; addEventListener('scroll', sync, { passive: true }); sync(); });
$$('[data-checkout]').forEach((f) => {
  f.addEventListener('change', (e) => { if (e.target.name === 'ship') { const t = JSON.parse(f.dataset.totals); $('[data-ship]').textContent = t[e.target.value][0]; $$('[data-total]').forEach((b) => { b.textContent = t[e.target.value][1]; }); } });
  $('[data-saved]', f)?.addEventListener('change', (e) => { const v = JSON.parse(e.target.value); ['name', 'phone', 'line'].forEach((k, i) => { f.elements[k].value = v[i]; }); const p = { district: v[3], province: v[4], postcode: v[5], sub: v[6] }, box = $('[data-places]', f); if (box.setPlace) box.setPlace(p); else Object.entries(p).forEach(([k, x]) => { f.elements[k].value = x; }); });
  try { for (const [k, v] of JSON.parse(sessionStorage.getItem('draft')) || []) { const el = f.elements[k]; if (!el) continue; if (el.type === 'checkbox') el.checked = true; else el.value = v; } if (sessionStorage.getItem('draft')) { sessionStorage.removeItem('draft'); $('[name=ship]:checked', f).dispatchEvent(new Event('change', { bubbles: true })); } } catch { /* ไม่มีที่พิมพ์ค้างไว้ */ }
});
// แท็บที่เลือกอยู่ต้องมองเห็น แม้แถวจะเลื่อนได้
$$('.bar__links, .sorts, .rounds--row').forEach((row) => { const on = $('[aria-current], .is-on', row); if (on) row.scrollLeft = on.offsetLeft - row.clientWidth / 2 + on.offsetWidth / 2; });
$('[aria-invalid=true]')?.focus();

// ลูกตา: กดดูรหัสที่พิมพ์ ตอนส่งฟอร์มซ่อนกลับ เบราว์เซอร์จะได้จำเป็นรหัสผ่าน
document.addEventListener('click', (e) => { const b = e.target.closest('[data-reveal]'); if (!b) return; const i = b.previousElementSibling, on = i.type === 'password'; i.type = on ? 'text' : 'password'; b.setAttribute('aria-pressed', String(on)); });
document.addEventListener('submit', (e) => $$('[data-reveal][aria-pressed=true]', e.target).forEach((b) => b.click()));
// ตั้งรหัสใหม่: ขาดอะไรเตือนแทนบรรทัดกติกา เตือนเมื่อพิมพ์ยาวพอหรือออกจากช่องแล้ว ครบเมื่อไรบรรทัดนี้หายไป
$$('[data-newpass]').forEach((f) => {
  const { hint, rules } = JSON.parse(f.dataset.newpass), a = f.elements.password, b = f.elements.confirm, line = $('#h-f-password', f), note = $('[data-match]', f); let left = false; line.setAttribute('aria-live', 'polite');
  const sync = () => {
    const miss = rules.filter(([, re]) => !new RegExp(re, 'su').test(a.value.trim())).map(([text]) => text), say = a.value && miss.length ? `รหัสผ่านควรมี${miss.join(' และ')}` : '', warn = say && (left || a.value.length > 8), same = a.value === b.value, late = b.value.length >= a.value.length || document.activeElement !== b;
    a.setCustomValidity(say); b.setCustomValidity(b.value && !same ? 'รหัสผ่านสองช่องไม่ตรงกัน' : '');
    line.hidden = Boolean(a.value && !miss.length);
    if (a.value) { const text = warn ? say : hint; if (line.textContent !== text) line.textContent = text; line.className = warn ? 'field__error' : 'field__hint'; if (warn) a.setAttribute('aria-invalid', 'true'); else a.removeAttribute('aria-invalid'); }
    note.hidden = !b.value || (!same && !late); note.textContent = same ? 'รหัสผ่านตรงกันแล้ว' : 'รหัสผ่านสองช่องยังไม่ตรงกัน'; note.classList.toggle('is-ok', same);
  };
  f.addEventListener('input', sync); f.addEventListener('focusout', (e) => { if (e.target === a && a.value) left = true; sync(); }); f.addEventListener('invalid', () => { left = true; sync(); }, true); addEventListener('pageshow', sync); sync();
});

// ---- แบนเนอร์เลื่อน: เลื่อนเองทุก 6 วินาที ชี้ค้าง โฟกัส หรือเลื่อนพ้นจอแล้วหยุด กดหรือปัดเองแล้วรอให้ดูนานขึ้น ----
$$('[data-slides]').forEach((box) => {
  const track = $('.slides__track', box), slides = [...track.children], still = matchMedia('(prefers-reduced-motion: reduce)'); let at = 0, glide, busy, timer, away = false;
  const wait = (ms = 6000) => { clearTimeout(timer); if (!still.matches) timer = setTimeout(() => { if (away || document.hidden || box.matches(':hover, :focus-within')) wait(2500); else go(at + 1); }, ms); };
  const mark = (i) => { if (i === at) return; at = i; slides.forEach((s, n) => { s.classList.toggle('is-on', n === i); s.inert = n !== i; }); };
  // เครื่องช้าเลื่อนนานกว่าปกติ รอจนหยุดจริงก่อนค่อยดูว่าอยู่แผ่นไหน
  const rest = () => { clearTimeout(busy); busy = null; const i = Math.round(track.scrollLeft / track.clientWidth); if (i !== at) { mark(i); wait(12000); } };
  const go = (to, ms) => { const i = (to + slides.length) % slides.length; clearTimeout(glide); clearTimeout(busy); if (!still.matches) box.classList.add('is-gliding'); mark(i); track.scrollTo({ left: i * track.clientWidth, behavior: still.matches ? 'instant' : 'smooth' }); glide = setTimeout(() => box.classList.remove('is-gliding'), 950); busy = setTimeout(rest, 3000); wait(ms); };
  slides.forEach((s, n) => { s.inert = n > 0; });
  $$('[data-slide-by]', box).forEach((b) => b.addEventListener('click', () => go(at + Number(b.dataset.slideBy), 12000)));
  track.addEventListener('scroll', () => { if (!busy) rest(); }, { passive: true }); track.addEventListener('scrollend', rest);
  new IntersectionObserver(([x]) => { away = !x.isIntersecting; }, { threshold: 0.4 }).observe(box);
  addEventListener('resize', () => track.scrollTo({ left: at * track.clientWidth, behavior: 'instant' })); wait();
});

// ---- ที่อยู่: เลือกจังหวัด อำเภอ ตำบล แล้วเติมรหัสไปรษณีย์ให้ ----
if ($('[data-places]')) import('/assets/places.js').then((m) => $$('[data-places]').forEach((x) => m.default(x)));
// กดสั่งซื้อทั้งที่ยังไม่ครบ: บอกเป็นประโยคเดียวด้านบน แล้วพาไปช่องแรกที่ขาด
$$('[data-checkout]').forEach((f) => { const note = $('[data-need]'); let told = 0; f.addEventListener('invalid', (e) => { e.preventDefault(); e.target.setAttribute('aria-invalid', 'true'); if (told) return; told = 1; setTimeout(() => { told = 0; const bad = $$(':invalid', f).filter((x) => x.matches('input, select')), place = bad.some((x) => ['phone', 'line', 'province', 'district', 'sub', 'postcode'].includes(x.name)); note.textContent = place ? note.dataset.need : 'ยังกรอกข้อมูลไม่ครบ ดูช่องที่เน้นไว้'; note.hidden = false; note.scrollIntoView({ block: 'center' }); bad[0]?.focus({ preventScroll: true }); }); }, true); f.addEventListener('input', (e) => { if (e.target.validity?.valid) e.target.removeAttribute('aria-invalid'); }); });
