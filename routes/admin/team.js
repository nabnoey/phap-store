// ทีมงานและบันทึกการทำงาน: ใครเข้าหลังร้านได้ ทำอะไรได้ และทำอะไรไปแล้ว
import { html, datetime } from '../../lib/html.js';
import { ask, pageAt } from '../../lib/input.js';
import { ROLES } from '../../lib/staff.js';
import { ShopError } from '../../lib/store.js';
import { csrf, field, pager } from '../../views/layout.js';
import { show, head, empty, select } from '../../views/admin.js';
import { icon } from '../../views/icons.js';

const NAMES = Object.entries(ROLES).map(([k, [n]]) => [k, n]);
export default function ({ get, post }, db) {
  const people = () => db.all("SELECT u.id, u.name, u.email, COALESCE(s.role, 'owner') role, (SELECT MAX(at) FROM activity a WHERE a.user_id = u.id) last FROM users u LEFT JOIN staff s ON s.user_id = u.id WHERE u.role = 'admin' ORDER BY CASE COALESCE(s.role, 'owner') WHEN 'owner' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END, u.name");
  get('team', '/admin/team', (c) => show(c, 'ทีมงาน', html`${head('ทีมงาน')}<div class="split split--order"><section class="card card--list"><ul class="people">${people().map((p) => html`<li><span class="people__who"><b>${p.name}</b><span class="muted">${p.email}${p.id === c.user.id ? ' (คุณ)' : ''}</span><span class="muted">${p.last ? `ใช้งานล่าสุด ${datetime(p.last)}` : 'ยังไม่มีบันทึกการทำงาน'}</span></span><form class="inline" method="post" action="/admin/team/${p.id}">${csrf(c)}${select('role', `หน้าที่ของ ${p.name}`, NAMES, p.role, { hide: true, id: `role${p.id}` })}<button class="btn btn--small" name="do" value="save" type="submit">บันทึก</button><button class="iconbtn" name="do" value="remove" type="submit" aria-label="เอา ${p.name} ออกจากทีม" title="เอาออกจากทีม">${icon('trash')}</button></form></li>`)}</ul></section>
<div class="stack"><section class="card"><h2>เพิ่มคนในทีม</h2><p>ให้เจ้าตัวสมัครสมาชิกที่หน้าร้านก่อน แล้วใส่อีเมลที่ใช้สมัครตรงนี้</p><form class="act" method="post" action="/admin/team">${csrf(c)}${field('email', 'อีเมล', { type: 'email', attrs: 'autocomplete="off"' })}${select('role', 'หน้าที่', NAMES, 'packer')}<button class="btn btn--primary" type="submit">${icon('plus')}เพิ่มเข้าทีม</button></form></section>
<section class="card"><h2>แต่ละหน้าที่ทำอะไรได้</h2><dl class="facts2">${Object.values(ROLES).map(([n, about]) => html`<div><dt>${n}</dt><dd>${about}</dd></div>`)}</dl></section></div></div>`));
  // ต้องเหลือเจ้าของร้านอย่างน้อยหนึ่งคนเสมอ ไม่อย่างนั้นจะไม่มีใครแก้สิทธิ์ได้อีก
  const lastOwner = (id) => { const owners = people().filter((p) => p.role === 'owner'); return owners.length === 1 && owners[0].id === id; };
  const roleOf = (c) => { const r = c.f('role', 10); if (!Object.hasOwn(ROLES, r)) throw new ShopError('เลือกหน้าที่'); return r; };
  const put = (id, role) => db.tx(() => { db.run("UPDATE users SET role = 'admin' WHERE id = ?", id); db.run('INSERT INTO staff (user_id, role) VALUES (?,?) ON CONFLICT (user_id) DO UPDATE SET role = excluded.role', id, role); });
  post('team', '/admin/team', (c) => {
    const role = roleOf(c), u = db.get('SELECT * FROM users WHERE email = ?', c.f('email', 200)); if (!u) throw new ShopError('ยังไม่มีบัญชีที่ใช้อีเมลนี้ ให้เจ้าตัวสมัครสมาชิกที่หน้าร้านก่อน'); if (u.role === 'admin') throw new ShopError('คนนี้อยู่ในทีมแล้ว เปลี่ยนหน้าที่ได้จากรายชื่อ');
    put(u.id, role); c.log('เพิ่มคนในทีม', `${u.name} เป็น${ROLES[role][0]}`, '/admin/team'); c.flash(`เพิ่ม ${u.name} เป็น${ROLES[role][0]}แล้ว`); c.redirect('/admin/team');
  });
  post('team', '/admin/team/:id', (c) => {
    const p = people().find((x) => x.id === Number(c.params.id)); if (!p) throw new ShopError('ไม่พบคนนี้ในทีมแล้ว');
    if (c.f('do') === 'remove') {
      if (lastOwner(p.id)) throw new ShopError('ร้านต้องมีเจ้าของอย่างน้อยหนึ่งคน ตั้งคนอื่นเป็นเจ้าของก่อน');
      db.tx(() => { db.run("UPDATE users SET role = 'customer' WHERE id = ?", p.id); db.run('DELETE FROM staff WHERE user_id = ?', p.id); }); c.log('เอาออกจากทีม', p.name, '/admin/team'); c.flash(`${p.name} เข้าหลังร้านไม่ได้แล้ว บัญชีลูกค้ายังใช้ได้ตามปกติ`);
    } else {
      const role = roleOf(c); if (role !== 'owner' && lastOwner(p.id)) throw new ShopError('ร้านต้องมีเจ้าของอย่างน้อยหนึ่งคน ตั้งคนอื่นเป็นเจ้าของก่อน');
      put(p.id, role); c.log('เปลี่ยนหน้าที่', `${p.name} เป็น${ROLES[role][0]}`, '/admin/team'); c.flash(`${p.name} เป็น${ROLES[role][0]}แล้ว`);
    }
    c.redirect(p.id === c.user.id ? '/admin' : '/admin/team');
  });

  get('team', '/admin/log', (c) => {
    const who = Number(ask(c, 'who')) || 0, [at, pages] = pageAt(c, db.get('SELECT COUNT(*) n FROM activity WHERE (? = 0 OR user_id = ?)', who, who).n, 50);
    const rows = db.all('SELECT a.*, u.name FROM activity a LEFT JOIN users u ON u.id = a.user_id WHERE (? = 0 OR a.user_id = ?) ORDER BY a.at DESC, a.id DESC LIMIT 50 OFFSET ?', who, who, (at - 1) * 50), all = db.all('SELECT DISTINCT u.id, u.name FROM activity a JOIN users u ON u.id = a.user_id ORDER BY u.name');
    show(c, 'บันทึกการทำงาน', html`${head('บันทึกการทำงาน', { note: 'ทุกการเปลี่ยนแปลงในหลังร้าน ใครทำ เมื่อไร แก้หรือลบไม่ได้' })}<section class="card card--list"><form class="tools" method="get" action="/admin/log" data-autosubmit>${select('who', 'ดูเฉพาะ', [['', 'ทุกคนในทีม'], ...all.map((u) => [u.id, u.name])], who || '')}<button class="btn no-js" type="submit">ดู</button></form>
${rows.length ? html`<table class="list list--log"><thead><tr><th>เวลา</th><th>ใคร</th><th>ทำอะไร</th><th>กับอะไร</th></tr></thead><tbody>${rows.map((a) => html`<tr><td class="g-at">${datetime(a.at)}</td><td class="g-who">${a.name || 'บัญชีที่ลบแล้ว'}</td><td class="g-act"><b>${a.action}</b></td><td class="g-to">${a.href ? html`<a href="${a.href}">${a.target}</a>` : a.target}</td></tr>`)}</tbody></table>${pager(c, at, pages)}` : empty('log', 'ยังไม่มีบันทึก')}</section>`);
  });
}
