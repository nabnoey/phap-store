// ส่วนเสริมเท่านั้น ทุกหน้าใช้งานได้แม้ปิด JavaScript
document.documentElement.classList.add('js');
document.querySelectorAll('[data-buy]').forEach((f) => {
  const vs = JSON.parse(f.dataset.variants), note = f.querySelector('[data-stock]'), btn = f.querySelector('[type=submit]'), qty = f.elements.qty;
  const sync = () => {
    const color = f.elements.color.value ?? f.querySelector('[name=color]:checked').value;
    f.querySelectorAll('[name=size]').forEach((r) => { const v = vs.find((x) => x[0] === r.value && x[1] === color); r.nextElementSibling.classList.toggle('is-out', !v || v[2] === 0); });
    const size = f.querySelector('[name=size]:checked').value, v = vs.find((x) => x[0] === size && x[1] === color), n = v ? v[2] : 0;
    note.textContent = !v ? 'ไม่มีไซซ์นี้ในสีที่เลือก' : n === 0 ? 'ไซซ์และสีนี้หมด' : n <= 3 ? `เหลือ ${n} ชิ้น` : `มีของ ${n} ชิ้น`;
    btn.disabled = n === 0;
    [...qty.options].forEach((o, i) => { o.disabled = i + 1 > n; });
    if (Number(qty.value) > n) qty.value = '1';
  };
  f.addEventListener('change', sync); sync();
});
document.querySelectorAll('[data-autosubmit]').forEach((f) => f.addEventListener('change', (e) => { if (e.target.matches('select, [type=checkbox]')) f.requestSubmit(); }));
// ตัวกรองหน้ารายการสินค้า: เปลี่ยนแล้วผลอัปเดตทันที กล่องตัวเลือกไม่ปิด
document.querySelectorAll('[data-filters]').forEach((f) => {
  const drops = [...f.querySelectorAll('.drop')], shut = (but) => drops.forEach((d) => { if (d !== but) d.open = false; });
  let run;
  const update = async () => {
    f.elements.min.value = f.elements.min.value.replace(/\D/g, ''); f.elements.max.value = f.elements.max.value.replace(/\D/g, '');
    const qs = new URLSearchParams([...new FormData(f)].filter(([, v]) => v !== '')), url = `/shop${qs.size ? `?${qs}` : ''}`;
    run?.abort(); const mine = run = new AbortController();
    try {
      const res = await fetch(url, { signal: mine.signal }); if (!res.ok) throw new Error(res.status);
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      if (mine !== run) return;
      document.querySelectorAll('[data-live]').forEach((el) => { const next = doc.querySelector(`[data-live="${el.dataset.live}"]`); if (next) el.innerHTML = next.innerHTML; });
      document.title = doc.title; history.replaceState(null, '', url);
    } catch (e) { if (e.name !== 'AbortError') location.href = url; }
  };
  f.addEventListener('change', update);
  f.elements.q.addEventListener('search', () => { if (!f.elements.q.value) update(); });
  f.addEventListener('submit', (e) => { e.preventDefault(); update(); shut(); });
  drops.forEach((d) => d.addEventListener('toggle', () => { if (d.open) shut(d); }));
  document.addEventListener('click', (e) => { if (!e.target.closest('.drop__panel, .drop__btn')) shut(); });
  document.addEventListener('keydown', (e) => { const d = drops.find((x) => x.open); if (e.key === 'Escape' && d) { d.open = false; d.querySelector('summary').focus(); } });
});
document.querySelectorAll('[data-checkout]').forEach((f) => {
  const t = JSON.parse(f.dataset.totals);
  f.addEventListener('change', (e) => { if (e.target.name === 'ship') { document.querySelector('[data-ship]').textContent = t[e.target.value][0]; document.querySelector('[data-total]').textContent = t[e.target.value][1]; } });
  f.querySelector('[data-saved]')?.addEventListener('change', (e) => { const v = JSON.parse(e.target.value); ['name', 'phone', 'line', 'district', 'province', 'postcode'].forEach((k, i) => { f.elements[k].value = v[i]; }); });
});
// กันกดส่งซ้ำ
document.querySelectorAll('form[method=post]').forEach((f) => f.addEventListener('submit', (e) => { if (f.dataset.sent) return e.preventDefault(); f.dataset.sent = '1'; }));
addEventListener('pageshow', () => document.querySelectorAll('form[data-sent]').forEach((f) => delete f.dataset.sent));
document.querySelector('[aria-invalid=true]')?.focus();
