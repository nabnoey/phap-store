// ส่วนเสริมของหลังร้าน ทุกหน้าใช้งานได้แม้ปิด JavaScript
document.documentElement.classList.add('js');
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const nf = new Intl.NumberFormat('th-TH'), baht = (n) => `฿${nf.format(n)}`, digits = (s) => String(s).replace(/[\s,]/g, '');
const make = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };

// ช่องค้นหารวม
addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { const f = $('#find'); if (f) { e.preventDefault(); f.focus(); f.select(); } } });
// เลือกแล้วค้นทันที ยกเว้นตัวเลือกที่อยู่ในแผงตัวกรอง ซึ่งมีปุ่มของตัวเอง
$$('[data-autosubmit]').forEach((f) => f.addEventListener('change', (e) => { if (e.target.matches('select, [type=checkbox]') && !e.target.closest('.pop__panel')) f.requestSubmit(); }));
// แผงที่กางออก ปิดเมื่อกดที่อื่นหรือกด Escape
const pops = $$('.pop, .dock__more');
document.addEventListener('click', (e) => pops.forEach((d) => { if (d.open && !d.contains(e.target)) d.open = false; }));
document.addEventListener('keydown', (e) => { const d = e.key === 'Escape' && pops.find((x) => x.open); if (d) { d.open = false; $('summary', d).focus(); } });

// เมนูจุดสามจุด: ใกล้ขอบล่างให้กางขึ้น เลือกแล้วหุบเอง
document.addEventListener('toggle', (e) => { const d = e.target; if (!d.matches?.('.rowmenu')) return; d.classList.remove('is-up'); const r = d.open && $('.rowmenu__list', d).getBoundingClientRect(), dock = $('.dock')?.offsetHeight || 0; if (r && r.bottom > innerHeight - dock - 8 && d.getBoundingClientRect().top > r.height + 80) d.classList.add('is-up'); }, true);
$$('.rowmenu__list').forEach((l) => l.addEventListener('click', (e) => { if (e.target.closest('a, button')) setTimeout(() => { l.parentElement.open = false; }); }));
// กดตรงไหนของแถวก็เข้ารายละเอียดได้ แต่ถ้าเมนูกางอยู่ การกดครั้งแรกแค่ปิดเมนู
let menuOpen = false; document.addEventListener('pointerdown', () => { menuOpen = pops.some((d) => d.open); }, true);
document.addEventListener('click', (e) => {
  const tr = e.target.closest('.list--orders tbody tr'), on = tr && e.target.closest('a, button, input, label, summary, details'); if (!tr) return;
  if (menuOpen && !e.target.closest('.rowmenu')) { if (on?.matches('a')) e.preventDefault(); return; }
  if (on || getSelection().toString()) return; const to = $('.o-id a', tr).href; if (e.ctrlKey || e.metaKey) open(to, '_blank'); else location.href = to;
});

// เลือกหลายแถวแล้วทำทีเดียว
$$('[data-bulk]').forEach((f) => {
  const picks = $$('[data-pick]', f), all = $('[data-all]', f), bar = $('.bulk', f), many = $$('[data-many]', f), count = $('[data-count]', f), idle = count?.textContent;
  const sync = () => {
    const n = picks.filter((p) => p.checked).length;
    if (count) count.textContent = n ? `เลือกไว้ ${nf.format(n)} รายการ` : idle; if (bar) bar.hidden = n === 0;
    many.forEach((p) => { p.hidden = n < 2 || !$('[data-pick]', p.closest('tr')).checked; p.textContent = `ทำกับที่เลือกไว้ ${nf.format(n)} ออเดอร์`; });
    if (all) { all.checked = n > 0 && n === picks.length; all.indeterminate = n > 0 && n < picks.length; }
  };
  let last = -1;
  f.addEventListener('click', (e) => { const i = picks.indexOf(e.target); if (i < 0) return; if (e.shiftKey && last >= 0) picks.slice(Math.min(i, last), Math.max(i, last) + 1).forEach((p) => { p.checked = e.target.checked; }); last = i; sync(); });
  all?.addEventListener('change', () => { picks.forEach((p) => { p.checked = all.checked; }); sync(); });
  try { const kept = JSON.parse(sessionStorage.getItem('ticks') || '[]'); sessionStorage.removeItem('ticks'); picks.forEach((p) => { if (kept.includes(p.value)) p.checked = true; }); } catch { /* จำไม่ได้ก็ติ๊กใหม่ */ }
  f.addEventListener('change', sync); addEventListener('pageshow', sync); sync();
  // Enter ในช่องกรอกให้ทำปุ่มที่อยู่ข้างกัน ไม่ใช่ปุ่มแรกของแถบ ส่วน Enter บนช่องเลือกไม่ต้องทำอะไร
  f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); e.target.closest('.inline')?.querySelector('[type=submit]')?.click(); } });
});

// พิมพ์ชื่อสีแล้วช่องสีเปลี่ยนตาม จนกว่าจะเลือกสีเอง คำท้ายสุดชนะ เช่น เขียวมินต์ ได้สีมินต์
const HUES = { ขาว: '#ffffff', ครีม: '#f4ecd8', เบจ: '#e3d3b8', ดำ: '#1e1e1e', เทา: '#9a9a9a', ชมพู: '#f2b3c6', แดง: '#c8323a', ส้ม: '#f0904a', พีช: '#f7c2a2', เหลือง: '#f2d56b', เขียว: '#6f9a5b', เซจ: '#a9b98a', มินต์: '#a9d8c8', ฟ้า: '#a9cfe8', น้ำเงิน: '#2f4b8a', กรม: '#22304f', ยีน: '#6c8fb3', ม่วง: '#b79ad6', ลาเวนเดอร์: '#c9b8e8', น้ำตาล: '#8a5a3c' };
$$('.gen__colors .inline').forEach((row) => {
  const pick = $('[type=color]', row), name = $('input:not([type=color])', row); let own = Boolean(name.value);
  pick.addEventListener('input', () => { own = true; });
  name.addEventListener('input', () => { const best = Object.keys(HUES).map((k) => [name.value.lastIndexOf(k), k]).filter(([i]) => i >= 0).sort((a, b) => b[0] - a[0])[0]; if (!own && best) pick.value = HUES[best[1]]; });
});

// กราฟ: ชี้หรือใช้ลูกศรซ้ายขวาเพื่ออ่านทีละแท่ง
$$('[data-chart]').forEach((fig) => {
  const plot = $('.chart__plot', fig), slots = $$('.slot', plot), keys = $$('.key', fig).map((k) => k.textContent), tip = make('div', 'tip'), day = make('span'), now = make('b'), was = make('span'); let on = -1;
  tip.append(day, now, was); tip.hidden = true; tip.setAttribute('role', 'status'); fig.append(tip);
  const go = (i) => {
    slots[on]?.classList.remove('is-on'); on = i; tip.hidden = i < 0; if (i < 0) return;
    const s = slots[i]; s.classList.add('is-on'); day.textContent = s.dataset.name; now.textContent = s.dataset.now; was.textContent = `${keys[1]} ${s.dataset.was}`;
    const a = fig.getBoundingClientRect(), b = s.getBoundingClientRect(), w = tip.offsetWidth, x = Math.min(Math.max(0, b.left - a.left + b.width / 2 - w / 2), a.width - w);
    tip.style.translate = `${x}px ${b.top - a.top - tip.offsetHeight - 6}px`;
  };
  tip.style.inset = '0 auto auto 0';
  plot.addEventListener('pointermove', (e) => { const r = plot.getBoundingClientRect(); go(Math.min(slots.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * slots.length)))); });
  plot.addEventListener('pointerleave', () => { if (document.activeElement !== plot) go(-1); });
  plot.addEventListener('focus', () => { if (on < 0 && plot.matches(':focus-visible')) go(slots.length - 1); }); plot.addEventListener('blur', () => go(-1));
  plot.addEventListener('keydown', (e) => { const to = { ArrowLeft: on - 1, ArrowRight: on + 1, Home: 0, End: slots.length - 1 }[e.key]; if (to == null) return; e.preventDefault(); go(Math.min(slots.length - 1, Math.max(0, to))); });
});

// แจ้งเลขพัสดุ: วางสองคอลัมน์จาก Excel แล้วเติมให้ตรงแถว
$$('[data-ship]').forEach((f) => $('#paste', f).addEventListener('input', (e) => {
  const boxes = new Map($$('[data-track]', f).map((b) => [b.dataset.track, b])); let n = 0;
  for (const line of e.target.value.split(/\r?\n/)) { const m = /^\s*([A-Za-z0-9]{4,24})[\s,;]+([A-Za-z0-9-]{4,40})\s*$/.exec(line), b = m && boxes.get(m[1].toUpperCase()); if (b) { b.value = m[2].toUpperCase(); n += 1; } }
  e.target.closest('.field').querySelector('.field__hint').textContent = n ? `จับคู่ได้ ${nf.format(n)} ออเดอร์ ตรวจในตารางด้านล่างก่อนกดแจ้ง` : 'คัดลอกสองคอลัมน์มาวางได้เลย ระบบจับคู่ให้';
}));

// Enter ในรายการที่กรอกหลายแถวให้ไปช่องถัดไป เครื่องยิงบาร์โค้ดส่ง Enter ตามท้ายทุกครั้ง
$$('[data-ship]').forEach((f) => f.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || !e.target.matches('[data-track]')) return; e.preventDefault(); const b = $$('[data-track]', f); (b[b.indexOf(e.target) + 1] || $('.savebar .btn', f)).focus(); }));
$$('[data-manual]').forEach((f) => f.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || !e.target.matches('[data-lines] input')) return; e.preventDefault(); const b = $$('[data-lines] input', f); b[b.indexOf(e.target) + 1]?.focus(); }));

// คืนเงิน: เลือกจำนวนที่รับคืนแล้วคิดยอดให้ แก้เองได้
$$('[data-amount]').forEach((box) => { const f = box.form; let own = false; box.addEventListener('input', () => { own = box.value !== ''; }); f.addEventListener('change', (e) => { if (!e.target.matches('[data-back]') || own) return; const goods = $$('[data-back]', f).reduce((a, s) => a + Number(s.dataset.back) * Number(s.value), 0); box.value = goods ? Math.min(Number(box.dataset.max), Math.round(goods * Number(box.dataset.rate))) : ''; }); });

// เปิดออเดอร์เอง: ราคา สต็อก และยอดรวมขึ้นทันทีที่เลือกสินค้า
$$('[data-manual]').forEach((f) => {
  const goods = new Map(JSON.parse($('[data-goods-list]', f).textContent).map(([k, price, stock, image]) => [k, { price, stock, image }])), ship = JSON.parse(f.dataset.fees), free = Number(f.dataset.free), list = $('[data-lines]', f), total = $('[data-total]', f);
  const sync = () => {
    let sum = 0;
    for (const li of $$('[data-line]', list)) {
      const g = goods.get($('[name=item]', li).value.trim()), n = Number(digits($('[name=qty]', li).value)) || 0, out = $('[data-sum]', li), pic = $('[data-pic]', li);
      out.replaceChildren(); if (pic.dataset.src !== (g?.image || '')) { pic.dataset.src = g?.image || ''; pic.replaceChildren(); if (g?.image) { const i = make('img'); i.src = g.image; i.alt = ''; pic.append(i); } }
      if (!g) { if ($('[name=item]', li).value.trim()) out.append(make('span', 'muted', 'เลือกจากรายการ')); continue; }
      sum += g.price * n; out.append(baht(g.price * n), n > g.stock ? make('span', 'late', `มีแค่ ${nf.format(g.stock)}`) : make('span', 'muted', `เหลือ ${nf.format(g.stock)}`));
    }
    const way = f.elements.ship.value, fee = way === 'standard' && free && sum >= free ? 0 : ship[way] || 0; total.hidden = !sum;
    $('[data-goods]', total).textContent = baht(sum); $('[data-shipping]', total).textContent = fee ? baht(fee) : 'ฟรี'; $('[data-all]', total).textContent = baht(sum + fee);
    const last = list.lastElementChild; if ($('[name=item]', last).value && list.children.length < 30) { const li = last.cloneNode(true), i = list.children.length; for (const el of $$('input, label', li)) { if (el.id) el.id = el.id.replace(/\d+$/, i); if (el.htmlFor) el.htmlFor = el.htmlFor.replace(/\d+$/, i); if (el.name === 'item') el.value = ''; if (el.name === 'qty') el.value = '1'; } $('[data-sum]', li).replaceChildren(); $('[data-pic]', li).replaceChildren(); delete $('[data-pic]', li).dataset.src; list.append(li); }
  };
  f.addEventListener('input', sync); f.addEventListener('change', sync); addEventListener('pageshow', sync); sync();
});

// รูปจากมือถือใหญ่หลาย MB ย่อด้านยาวเหลือ 1,600 พิกเซลก่อนส่ง และให้ดูตัวอย่างก่อน
$$('[data-shrink]').forEach((box) => {
  const show = $('[data-preview]', box.closest('.field')), note = $('[data-shrink-note]', box.closest('.field')), idle = note.textContent; let turn = 0;
  box.addEventListener('change', async () => {
    const mine = turn += 1, out = new DataTransfer(), pics = []; note.textContent = 'กำลังเตรียมรูป';
    for (const file of box.files) {
      try {
        const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), cv = make('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k); const x = cv.getContext('2d'); x.drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close();
        const blob = await new Promise((r) => cv.toBlob(r, 'image/webp', 0.86)), small = k < 1 || file.size > 6e5;
        out.items.add(small && blob && blob.size < file.size ? new File([blob], 'photo.webp', { type: blob.type }) : file);
        const t = make('canvas'), s = 320 / Math.max(cv.width, cv.height); t.width = Math.max(1, Math.round(cv.width * s)); t.height = Math.max(1, Math.round(cv.height * s)); t.getContext('2d').drawImage(cv, 0, 0, t.width, t.height); pics.push(t.toDataURL('image/jpeg', 0.8));
      } catch { out.items.add(file); pics.push(''); }
    }
    if (mine !== turn) return;
    box.files = out.files; const size = [...out.files].reduce((a, f) => a + f.size, 0);
    show.replaceChildren(...pics.filter(Boolean).map((src) => { const li = make('li'), d = make('div', 'photo'), i = make('img'); i.src = src; i.alt = 'รูปที่จะอัปโหลด'; d.append(i); li.append(d); return li; }));
    note.textContent = size > 3.8e6 ? 'รูปรวมกันยังเกิน 4 MB ลองเลือกครั้งละน้อยลง' : pics.includes('') ? 'มีไฟล์ที่เปิดเป็นรูปไม่ได้' : idle;
  });
});

// หน้าแก้สินค้า: คิดกำไรให้ เติมชุดไซซ์ และเตือนก่อนออกถ้ายังไม่บันทึก
$$('[data-product]').forEach((f) => {
  const out = $('[data-profit]', f), v = (k) => Number(digits(f.elements[k].value)), dirty = $('[data-dirty]', f); let changed = false;
  const money = () => { const p = v('price'), c = v('cost'); out.textContent = !f.elements.cost.value || !p ? '' : c > p ? `ขาดทุนชิ้นละ ${baht(c - p)}` : `กำไรชิ้นละ ${baht(p - c)} (${Math.round(((p - c) / p) * 100)}%)`; };
  $('[data-money]', f).addEventListener('input', money);
  f.addEventListener('click', (e) => { const b = e.target.closest('[data-fill]'); if (b) { f.elements.sizes.value = b.dataset.fill; f.elements.sizes.focus(); f.dispatchEvent(new Event('input')); } });
  f.addEventListener('input', () => { changed = true; dirty.textContent = 'มีการแก้ไขที่ยังไม่ได้บันทึก'; }); f.addEventListener('submit', () => { changed = false; });
  addEventListener('beforeunload', (e) => { if (changed) e.preventDefault(); });
});

// พิมพ์หาในตารางเลือกสินค้า ใช้ทั้งแฟลชเซลและชุดแมตช์
$$('[data-pickfind]').forEach((find) => {
  const f = find.closest('form');
  find.addEventListener('input', () => { const q = find.value.trim().toLowerCase(); $$('[data-name]', f).forEach((li) => { li.hidden = q !== '' && !li.dataset.name.toLowerCase().includes(q); }); $$('.picks', f).forEach((g) => { g.hidden = !$$('li', g).some((li) => !li.hidden); }); });
  find.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
});
// จัดชุดแมตช์: เห็นรูปและราคารวมของชิ้นที่ติ๊กไว้
$$('[data-look]').forEach((f) => {
  const rows = $$('[name=p]', f), max = Number(f.dataset.look), pics = $('[data-lookpics]', f), sum = $('[data-looksum]', f), chosen = $('[data-chosen]', f);
  const sync = () => { const on = rows.filter((r) => r.checked), n = on.length; chosen.textContent = n < 2 ? `เลือกแล้ว ${n} ชิ้น ต้องมีอย่างน้อย 2 ชิ้น` : n > max ? `เลือกไว้ ${n} ชิ้น เอาออกให้เหลือไม่เกิน ${max} ชิ้น` : `เลือกแล้ว ${n} ชิ้น`; pics.replaceChildren(...on.slice(0, 8).map((r) => $('.thumb', r.closest('label')).cloneNode(true))); sum.textContent = n ? `รวมราคาปกติ ${baht(on.reduce((a, r) => a + Number(r.dataset.now), 0))}` : ''; };
  f.addEventListener('change', sync); sync();
});
// จัดแฟลชเซล: เห็นราคาดีลของทุกชิ้นทันทีที่เปลี่ยนเปอร์เซ็นต์ และเตือนถ้าต่ำกว่าทุน
$$('[data-deal]').forEach((f) => {
  const rows = $$('[name=p]', f), chosen = $('[data-chosen]', f);
  const sync = () => {
    const off = Number(digits(f.elements.percent.value)), ok = off >= 1 && off <= 90;
    for (const r of rows) { const full = Number(r.dataset.full), deal = Math.min(Number(r.dataset.now), Math.max(1, Math.round((full * (100 - off)) / 100))), out = $('[data-price]', r.closest('label')); out.replaceChildren(); if (ok && r.checked) { out.append(baht(deal)); if (r.dataset.cost && deal < Number(r.dataset.cost)) out.append(make('span', 'late', 'ต่ำกว่าทุน')); } }
    const n = rows.filter((r) => r.checked).length; chosen.textContent = n ? `เลือกแล้ว ${nf.format(n)} ชิ้น` : 'ยังไม่ได้เลือก';
  };
  $('[data-start]', f).addEventListener('click', () => { f.elements.from.value = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 16); });
  f.addEventListener('click', (e) => { const b = e.target.closest('[data-last]'); if (!b || !f.elements.from.value) return; const at = new Date(`${f.elements.from.value}:00Z`); f.elements.to.value = new Date(at.getTime() + Number(b.dataset.last) * 36e5).toISOString().slice(0, 16); });
  f.addEventListener('input', sync); f.addEventListener('change', sync); sync();
});
// กดชื่อสไตล์เพื่อติดหรือเอาออก
$$('[data-tag]').forEach((b) => b.addEventListener('click', () => { const box = $('[data-tags]'), list = box.value.split(',').map((x) => x.trim()).filter(Boolean), t = b.dataset.tag; box.value = (list.includes(t) ? list.filter((x) => x !== t) : [...list, t]).join(', '); box.dispatchEvent(new Event('input', { bubbles: true })); }));

// หน้าสต็อก: แสดงยอดใหม่ก่อนกดบันทึก และเตือนถ้าจะออกทั้งที่กรอกค้างไว้
$$('[data-stockform]').forEach((f) => {
  const sum = $('[data-sum]', f), idle = sum.textContent, btn = $('[data-save]', f);
  const rows = $$('[data-qty]', f).map((box) => { const tr = box.closest('tr'), next = $('[data-next]', tr); return { box, next, again: next.textContent, now: Number($('[data-now]', tr).dataset.now), seen: Number($('[data-seen]', tr).value) }; });
  const text = (r) => digits(r.box.value);
  const sync = () => {
    const mode = f.elements.mode.value, name = $('[name=mode]:checked + label', f).textContent; let n = 0, net = 0, bad = 0;
    for (const r of rows) {
      const v = text(r), x = Number(v), on = v !== '' && (mode === 'count' || x !== 0), delta = mode === 'count' ? x - r.seen : mode === 'loss' ? -x : x;
      const wrong = on && (!/^\d+$/.test(v) || r.now + delta < 0), mark = wrong || (!on && r.again !== '');
      r.next.textContent = !on ? r.again : !wrong ? nf.format(r.now + delta) : !/^\d+$/.test(v) ? 'ไม่ใช่ตัวเลข' : mode === 'count' ? 'น้อยกว่าที่จอง' : 'เกินที่มี';
      r.next.classList.toggle('is-bad', mark); if (mark) r.box.setAttribute('aria-invalid', 'true'); else r.box.removeAttribute('aria-invalid');
      if (wrong) bad += 1; else if (on) { n += 1; net += delta; }
    }
    sum.textContent = bad ? `มี ${nf.format(bad)} แถวที่ต้องแก้ก่อน` : !n ? idle : `${name} ${nf.format(n)} ตัวเลือก ${mode === 'count' ? `ส่วนต่างรวม ${net > 0 ? '+' : net < 0 ? '−' : ''}` : 'รวม '}${nf.format(Math.abs(net))} ชิ้น`;
    btn.disabled = bad > 0 || !n;
  };
  let leaving = false;
  // เปลี่ยนโหมดแล้วกดกรองต่อ โหมดต้องไม่หาย
  const keepMode = () => { const m = f.elements.mode.value; $('.find [name=mode]').value = m; $$('.tabs a, .pager a').forEach((a) => { const u = new URL(a.href); u.searchParams.set('mode', m); a.href = u.href; }); };
  f.addEventListener('input', sync); f.addEventListener('change', (e) => { if (e.target.name === 'mode') keepMode(); sync(); });
  f.addEventListener('submit', () => { leaving = true; });
  f.addEventListener('keydown', (e) => { const i = rows.findIndex((r) => r.box === e.target); if (e.key === 'Enter' && i >= 0) { e.preventDefault(); rows[i + 1]?.box.focus(); } });
  addEventListener('beforeunload', (e) => { if (!leaving && rows.some((r) => text(r) !== '')) e.preventDefault(); });
  addEventListener('pageshow', () => { leaving = false; sync(); }); sync();
});

// กันกดส่งซ้ำ ยกเว้นปุ่มที่เปิดหน้าพิมพ์ในแท็บใหม่ ซึ่งกดซ้ำได้
$$('form[method=post]').forEach((f) => f.addEventListener('submit', (e) => { if (e.submitter?.formTarget === '_blank') return; if (f.dataset.sent) return e.preventDefault(); f.dataset.sent = '1'; }));
addEventListener('pageshow', () => $$('form[data-sent]').forEach((f) => delete f.dataset.sent));
$('[aria-invalid=true]')?.focus();

// เลขพัสดุตัวอย่างเปลี่ยนตามขนส่งที่เลือก เลขที่พิมพ์เองไม่ถูกแตะ
const swapMock = (box, mocks, carrier) => { if (!box.value.trim() || Object.values(mocks).includes(box.value.trim().toUpperCase())) box.value = mocks[carrier] || box.value; };
$$('form[data-mocks]').forEach((f) => f.elements.carrier.addEventListener('change', (e) => swapMock(f.elements.tracking, JSON.parse(f.dataset.mocks), e.target.value)));
$$('[data-ship]').forEach((f) => {
  const all = f.elements.carrier, rows = $$('[data-track]', f), by = (b) => f.elements[`c_${b.dataset.track}`].value || all.value, put = (b) => swapMock(b, JSON.parse(b.dataset.mocks), by(b));
  $('[data-fill]', f)?.addEventListener('click', () => rows.forEach(put));
  f.addEventListener('change', (e) => { if (e.target.matches('select')) rows.filter((b) => b.value.trim() && (e.target === all || e.target.name === `c_${b.dataset.track}`)).forEach(put); });
});
// เมนูยาวกว่าจอ เปิดหน้าใหม่แล้วยังเห็นว่าอยู่ตรงไหน
$('.side [aria-current]')?.scrollIntoView({ block: 'nearest' });

if ($('[data-places]')) import('/assets/places.js').then((m) => $$('[data-places]').forEach((x) => m.default(x)));
// พิมพ์เปิดในแท็บใหม่ กลับมาแล้วสถานะการพิมพ์ต้องเป็นปัจจุบัน และแถวที่ติ๊กไว้ยังติ๊กอยู่
{ let sent = false; const again = () => { if (!sent) return; try { sessionStorage.setItem('ticks', JSON.stringify($$('[data-pick]:checked').map((x) => x.value))); } catch { /* ติ๊กใหม่ได้ */ } location.reload(); }; document.addEventListener('submit', (e) => { if (e.submitter?.formTarget === '_blank') sent = true; }); addEventListener('focus', again); document.addEventListener('visibilitychange', () => { if (!document.hidden) again(); }); }
// เปลี่ยนขนส่งหรือเลขหลังพิมพ์แล้ว ใบเดิมใช้ไม่ได้ ปุ่มพิมพ์กลับมา
$$('form[data-mocks]').forEach((f) => { const list = $('[data-prints]', f), key = () => `${f.elements.carrier.value}|${f.elements.tracking.value.trim().toUpperCase()}`, was = key(); if (list) for (const t of ['change', 'input']) f.addEventListener(t, () => setTimeout(() => list.classList.toggle('is-stale', key() !== was))); });
