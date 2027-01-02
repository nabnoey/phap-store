// เปลี่ยนช่องพิมพ์ จังหวัด อำเภอ ตำบล เป็นช่องเลือกที่ต่อกัน โหลดอำเภอทีละจังหวัดเมื่อเลือก
const cache = new Map(), load = (p) => { if (!cache.has(p)) cache.set(p, fetch(`/places?p=${encodeURIComponent(p)}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).catch((e) => { cache.delete(p); throw e; })); return cache.get(p); };

export default async function places(box) {
  const get = (n) => box.querySelector(`[name=${n}]`), was = Object.fromEntries(['province', 'district', 'sub', 'postcode'].map((n) => [n, get(n).value]));
  const swap = (n) => { const i = get(n), s = document.createElement('select'); for (const a of ['id', 'name', 'autocomplete', 'aria-describedby', 'aria-invalid']) if (i.hasAttribute(a)) s.setAttribute(a, i.getAttribute(a)); s.required = i.required; i.replaceWith(s); return s; };
  const P = swap('province'), D = swap('district'), S = swap('sub'), Z = get('postcode'); let run = 0;
  const fill = (s, names, first, value = '') => { s.replaceChildren(new Option(first, ''), ...names.map((x) => new Option(x, x))); s.value = names.includes(value) ? value : ''; s.disabled = !names.length; };
  const subs = (ds, value) => { const list = ds.find(([d]) => d === D.value)?.[1] || []; fill(S, list.map(([x]) => x), D.value ? 'เลือกตำบลหรือแขวง' : 'เลือกอำเภอก่อน', value); return list; };
  const set = async (v) => {
    const mine = ++run; fill(P, JSON.parse(box.dataset.places), 'เลือกจังหวัด', v.province); let ds = [];
    if (P.value) { fill(D, [], 'กำลังโหลด'); try { ds = await load(P.value); } catch { if (mine === run) fill(D, [], 'โหลดไม่ได้ เลือกจังหวัดอีกครั้ง'); return; } if (mine !== run) return; }
    fill(D, ds.map(([d]) => d), P.value ? 'เลือกอำเภอหรือเขต' : 'เลือกจังหวัดก่อน', v.district); subs(ds, v.sub); Z.value = v.postcode || '';
  };
  const clean = (s) => { s.removeAttribute('aria-invalid'); const e = s.closest('.field')?.querySelector('.field__error'); if (e) e.remove(); };
  box.addEventListener('change', async (e) => {
    if (e.target === P) { clean(P); await set({ province: P.value }); D.focus(); }
    else if (e.target === D) { clean(D); subs(await load(P.value)); Z.value = ''; }
    else if (e.target === S) { clean(S); const zip = subs(await load(P.value), S.value).find(([x]) => x === S.value)?.[1]; Z.value = zip || ''; if (zip) clean(Z); }
  });
  box.setPlace = set; await set(was); box.classList.add('is-ready');
}
