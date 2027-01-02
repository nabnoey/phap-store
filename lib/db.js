import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { mockTracking } from './parcel.js';

const SCHEMA = `
PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', pass TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','admin')), created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS carts (id INTEGER PRIMARY KEY, user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE, coupon TEXT);
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, cart_id INTEGER NOT NULL REFERENCES carts(id), csrf TEXT NOT NULL, flash TEXT, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS resets (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, category_id INTEGER NOT NULL REFERENCES categories(id), price INTEGER NOT NULL CHECK (price >= 0), compare_at INTEGER, description TEXT NOT NULL DEFAULT '', material TEXT NOT NULL DEFAULT '', care TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', position TEXT NOT NULL DEFAULT '50% 50%', crop TEXT NOT NULL DEFAULT '', credit TEXT NOT NULL DEFAULT '', credit_url TEXT NOT NULL DEFAULT '', featured INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS variants (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, size TEXT NOT NULL, color TEXT NOT NULL, hex TEXT NOT NULL DEFAULT '#888888', sku TEXT NOT NULL UNIQUE, stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0), active INTEGER NOT NULL DEFAULT 1, UNIQUE (product_id, size, color));
CREATE TABLE IF NOT EXISTS cart_items (cart_id INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE, variant_id INTEGER NOT NULL REFERENCES variants(id) ON DELETE CASCADE, qty INTEGER NOT NULL CHECK (qty > 0), PRIMARY KEY (cart_id, variant_id));
CREATE TABLE IF NOT EXISTS wallet (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, coupon TEXT NOT NULL COLLATE NOCASE, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, coupon));
CREATE TABLE IF NOT EXISTS wishlist (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, product_id));
CREATE TABLE IF NOT EXISTS addresses (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, phone TEXT NOT NULL, line TEXT NOT NULL, district TEXT NOT NULL, province TEXT NOT NULL, postcode TEXT NOT NULL, is_default INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS coupons (code TEXT PRIMARY KEY COLLATE NOCASE, type TEXT NOT NULL CHECK (type IN ('percent','fixed','shipping')), value INTEGER NOT NULL DEFAULT 0, min_total INTEGER NOT NULL DEFAULT 0, max_uses INTEGER, used INTEGER NOT NULL DEFAULT 0, expires_at INTEGER, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, number TEXT NOT NULL UNIQUE, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, session_id TEXT, email TEXT NOT NULL, status TEXT NOT NULL, method TEXT NOT NULL, payment TEXT NOT NULL DEFAULT 'unpaid', card_last4 TEXT, subtotal INTEGER NOT NULL, discount INTEGER NOT NULL, shipping INTEGER NOT NULL, total INTEGER NOT NULL, coupon TEXT, ship_method TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, line TEXT NOT NULL, district TEXT NOT NULL, province TEXT NOT NULL, postcode TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', tracking TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS order_items (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, product_id INTEGER REFERENCES products(id) ON DELETE SET NULL, variant_id INTEGER REFERENCES variants(id) ON DELETE SET NULL, name TEXT NOT NULL, size TEXT NOT NULL, color TEXT NOT NULL, image TEXT NOT NULL, price INTEGER NOT NULL, qty INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS order_events (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS order_access (order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, session_id TEXT NOT NULL, PRIMARY KEY (order_id, session_id));
CREATE TABLE IF NOT EXISTS slips (order_id INTEGER PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE, mime TEXT NOT NULL, data BLOB NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, rating INTEGER CHECK (rating BETWEEN 1 AND 5), body TEXT NOT NULL DEFAULT '', hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, reply TEXT NOT NULL DEFAULT '', replied_at INTEGER, fit TEXT NOT NULL DEFAULT '', edits INTEGER NOT NULL DEFAULT 0, UNIQUE (product_id, user_id));
CREATE TABLE IF NOT EXISTS stock_moves (id INTEGER PRIMARY KEY, variant_id INTEGER NOT NULL REFERENCES variants(id) ON DELETE CASCADE, delta INTEGER NOT NULL, balance INTEGER NOT NULL CHECK (balance >= 0), reason TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS staff (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL CHECK (role IN ('owner','manager','packer')));
CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, action TEXT NOT NULL, target TEXT NOT NULL DEFAULT '', href TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS order_tags (order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, tag TEXT NOT NULL, PRIMARY KEY (order_id, tag));
CREATE TABLE IF NOT EXISTS order_notes (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, body TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS returns (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, status TEXT NOT NULL CHECK (status IN ('requested','approved','refunded','rejected')), reason TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', reply TEXT NOT NULL DEFAULT '', amount INTEGER NOT NULL DEFAULT 0 CHECK (amount >= 0), created_at INTEGER NOT NULL, closed_at INTEGER);
CREATE TABLE IF NOT EXISTS return_items (return_id INTEGER NOT NULL REFERENCES returns(id) ON DELETE CASCADE, order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE, qty INTEGER NOT NULL CHECK (qty > 0), restock INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (return_id, order_item_id));
CREATE TABLE IF NOT EXISTS customer_notes (email TEXT PRIMARY KEY COLLATE NOCASE, note TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, mime TEXT NOT NULL, data BLOB NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS review_media (review_id INTEGER NOT NULL REFERENCES reviews(id) ON DELETE CASCADE, media_id TEXT NOT NULL REFERENCES media(id), sort INTEGER NOT NULL, PRIMARY KEY (review_id, media_id));
CREATE TABLE IF NOT EXISTS product_photos (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, src TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS product_tags (product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, tag TEXT NOT NULL, PRIMARY KEY (product_id, tag));
CREATE TABLE IF NOT EXISTS deals (id INTEGER PRIMARY KEY, name TEXT NOT NULL, percent INTEGER NOT NULL CHECK (percent BETWEEN 1 AND 90), starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, created_at INTEGER NOT NULL, CHECK (ends_at > starts_at));
CREATE TABLE IF NOT EXISTS deal_items (deal_id INTEGER NOT NULL REFERENCES deals(id) ON DELETE CASCADE, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, PRIMARY KEY (deal_id, product_id));
CREATE TABLE IF NOT EXISTS looks (id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, mood TEXT NOT NULL CHECK (mood IN ('cute','fierce','chic')), tag TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', preset TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, added INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS look_items (look_id INTEGER NOT NULL REFERENCES looks(id) ON DELETE CASCADE, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, sort INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (look_id, product_id));
CREATE INDEX IF NOT EXISTS ix_look_items_product ON look_items(product_id);
CREATE INDEX IF NOT EXISTS ix_deal_items_product ON deal_items(product_id);
CREATE INDEX IF NOT EXISTS ix_tags_tag ON product_tags(tag);
CREATE INDEX IF NOT EXISTS ix_returns_order ON returns(order_id, status);
CREATE INDEX IF NOT EXISTS ix_events_order ON order_events(order_id, status);
CREATE INDEX IF NOT EXISTS ix_orders_email ON orders(email COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS ix_moves_variant ON stock_moves(variant_id, created_at);
CREATE INDEX IF NOT EXISTS ix_products_cat ON products(category_id, active);
CREATE INDEX IF NOT EXISTS ix_orders_status ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS ix_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS ix_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS ix_items_variant ON order_items(variant_id);
`;

// คอลัมน์ที่เพิ่มทีหลัง ฐานข้อมูลเดิมจะได้คอลัมน์เหล่านี้เองตอนเปิดครั้งแรก ข้อมูลเก่าอยู่ครบ
const COLUMNS = {
  products: { cost: 'INTEGER' },
  categories: { parent_id: 'INTEGER REFERENCES categories(id)', role: "TEXT NOT NULL DEFAULT ''" },
  cart_items: { picked: 'INTEGER NOT NULL DEFAULT 1', held: 'INTEGER NOT NULL DEFAULT 0' },
  order_items: { cost: 'INTEGER' },
  order_events: { user_id: 'INTEGER REFERENCES users(id) ON DELETE SET NULL' },
  reviews: { reply: "TEXT NOT NULL DEFAULT ''", replied_at: 'INTEGER', fit: "TEXT NOT NULL DEFAULT ''", edits: 'INTEGER NOT NULL DEFAULT 0' },
  coupons: { starts_at: 'INTEGER', once: 'INTEGER NOT NULL DEFAULT 0', shown: 'INTEGER NOT NULL DEFAULT 0' },
  carts: { ship_code: 'TEXT' },
  addresses: { sub: "TEXT NOT NULL DEFAULT ''" },
  orders: { slip_at: 'INTEGER', ship_code: 'TEXT', refunded: 'INTEGER NOT NULL DEFAULT 0', printed_at: 'INTEGER', carrier: "TEXT NOT NULL DEFAULT ''", channel: "TEXT NOT NULL DEFAULT 'web'" },
};
// หมวดของรุ่นก่อนที่รู้ว่าอยู่ส่วนไหนของชุด หมวดอื่นเจ้าของร้านเลือกเองได้ที่หน้าหมวดสินค้า
const KNOWN = { top: ['tops', 'tees', 'shirts'], outer: ['knits', 'outerwear', 'jackets'], bottom: ['bottoms', 'skirts', 'pants', 'trousers'], dress: ['dresses'], shoes: ['shoes'], bag: ['bags'], extra: ['hair', 'socks', 'accessories'] };
function upgrade(raw) {
  for (const [table, cols] of Object.entries(COLUMNS)) {
    const have = new Set(raw.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
    for (const [name, type] of Object.entries(cols)) if (!have.has(name)) {
      raw.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
      // โค้ดส่งฟรีแยกช่องจากโค้ดส่วนลด ใช้พร้อมกันได้
      if (name === 'ship_code') raw.exec(`UPDATE ${table} SET ship_code = coupon, coupon = NULL WHERE coupon IN (SELECT code FROM coupons WHERE type = 'shipping')`);
      if (name === 'refunded') raw.exec("UPDATE orders SET refunded = total WHERE payment = 'refunded'");
      if (name === 'role') for (const [role, slugs] of Object.entries(KNOWN)) raw.exec(`UPDATE categories SET role = '${role}' WHERE slug IN (${slugs.map((x) => `'${x}'`).join(',')})`);
    }
  }
}

// รีวิวรุ่นก่อนบังคับให้ดาว ตอนนี้ส่งแค่รูปหรือคอมเมนต์ก็ได้ SQLite แก้เงื่อนไขของคอลัมน์ไม่ได้ จึงย้ายไปตารางใหม่ ข้อมูลเดิมอยู่ครบ
function freeStars(raw) {
  if (!/rating INTEGER NOT NULL/.test(raw.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'reviews'").get().sql)) return;
  const cols = 'id, product_id, user_id, rating, body, hidden, created_at, reply, replied_at, fit, edits', make = /CREATE TABLE IF NOT EXISTS reviews (\(.*\));/.exec(SCHEMA)[1];
  raw.exec('PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE'); try { raw.exec(`CREATE TABLE reviews_next ${make}; INSERT INTO reviews_next (${cols}) SELECT ${cols} FROM reviews; DROP TABLE reviews; ALTER TABLE reviews_next RENAME TO reviews; COMMIT`); } catch (e) { raw.exec('ROLLBACK'); throw e; } finally { raw.exec('PRAGMA foreign_keys = ON'); }
}

// goods = สินค้าตามราคาที่ลูกค้าจ่ายตอนนี้ ถ้ากำลังอยู่ในแฟลชเซล price คือราคาดีล และ compare_at คือราคาเต็ม
// ดีลคิดจากราคาเต็มเสมอ และไม่ทำให้แพงกว่าราคาปกติ หมดเวลาแล้วราคากลับเองโดยไม่ต้องมีใครกด
const NOW = "CAST(unixepoch('subsec') * 1000 AS INTEGER)";
const GOODS = `DROP VIEW IF EXISTS goods; CREATE VIEW goods AS SELECT p.id, p.slug, p.name, p.category_id,
  CASE WHEN d.id IS NULL THEN p.price ELSE MIN(p.price, MAX(1, CAST(ROUND(MAX(p.price, COALESCE(p.compare_at, 0)) * (100 - d.percent) / 100.0) AS INTEGER))) END price,
  CASE WHEN d.id IS NULL THEN p.compare_at ELSE MAX(p.price, COALESCE(p.compare_at, 0)) END compare_at,
  p.description, p.material, p.care, p.image, p.position, p.crop, p.credit, p.credit_url, p.featured, p.active, p.created_at, d.id deal_id, d.ends_at deal_ends
  FROM products p LEFT JOIN deals d ON d.id = (SELECT x.id FROM deals x JOIN deal_items i ON i.deal_id = x.id WHERE i.product_id = p.id AND x.starts_at <= ${NOW} AND x.ends_at > ${NOW} ORDER BY x.percent DESC, x.id LIMIT 1);`;

// ตัวเลือกที่ยังไม่มีประวัติสต็อก (ฐานข้อมูลรุ่นก่อน หรือข้อมูลตัวอย่าง): สร้างยอดเริ่มต้นกับรายการขายจากออเดอร์ที่มีอยู่
// ให้รวมแล้วเท่ากับสต็อกปัจจุบันพอดี ออเดอร์ที่ยกเลิกไม่นับ เพราะตัดแล้วคืนเท่ากัน
export function backfillMoves(db) {
  db.run(`INSERT INTO stock_moves (variant_id, delta, balance, reason, order_id, created_at)
    WITH fresh AS (SELECT v.id, v.stock, p.created_at FROM variants v JOIN products p ON p.id = v.product_id WHERE NOT EXISTS (SELECT 1 FROM stock_moves m WHERE m.variant_id = v.id)),
    sold AS (SELECT i.variant_id, i.qty, o.id order_id, o.created_at FROM order_items i JOIN orders o ON o.id = i.order_id JOIN fresh f ON f.id = i.variant_id WHERE o.status <> 'cancelled'),
    moves AS (
      SELECT f.id variant_id, f.stock + COALESCE((SELECT SUM(s.qty) FROM sold s WHERE s.variant_id = f.id), 0) delta, 'open' reason, NULL order_id,
        MIN(f.created_at, COALESCE((SELECT MIN(s.created_at) - 1 FROM sold s WHERE s.variant_id = f.id), f.created_at)) at FROM fresh f
      UNION ALL SELECT variant_id, -qty, 'order', order_id, created_at FROM sold)
    SELECT variant_id, delta, SUM(delta) OVER (PARTITION BY variant_id ORDER BY at, COALESCE(order_id, 0)), reason, order_id, at
    FROM moves WHERE delta <> 0 ORDER BY at, COALESCE(order_id, 0), variant_id`);
}

// รุ่นก่อนมี “ชุดที่จับคู่ให้” ชุดเดียวเก็บไว้ในตั้งค่าร้าน ย้ายมาเป็นชุดแมตช์ชุดแรก
function moveOldLook(db) {
  const get = (key) => db.get('SELECT value FROM settings WHERE key = ?', key)?.value, old = get('look'); if (old === undefined) return;
  db.tx(() => {
    const ids = old.split(',').map((x) => db.get('SELECT id FROM products WHERE slug = ?', x.trim())?.id).filter(Boolean);
    if (ids.length > 1) { const id = Number(db.run("INSERT INTO looks (slug,name,mood,note,created_at) VALUES ('first-look',?,'cute','',?) ON CONFLICT DO NOTHING", get('look_title') || 'จับคู่ให้แล้ว', Date.now()).lastInsertRowid); ids.forEach((p, i) => db.run('INSERT OR IGNORE INTO look_items VALUES (?,?,?)', id, p, i)); }
    db.run("DELETE FROM settings WHERE key IN ('look', 'look_title')");
  });
}

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true }); // โฟลเดอร์ data ไม่ได้มากับ git
  const raw = new DatabaseSync(file);
  raw.exec(SCHEMA);
  upgrade(raw); freeStars(raw); raw.exec(GOODS);
  // โค้ดที่ใส่ไว้ในตะกร้าตั้งแต่ก่อนมีการเก็บโค้ด ถือว่าเก็บแล้ว
  raw.exec('INSERT OR IGNORE INTO wallet (user_id,coupon,created_at) SELECT user_id, coupon, unixepoch() * 1000 FROM carts WHERE user_id IS NOT NULL AND coupon IS NOT NULL UNION SELECT user_id, ship_code, unixepoch() * 1000 FROM carts WHERE user_id IS NOT NULL AND ship_code IS NOT NULL');
  const cache = new Map();
  const st = (sql) => { let s = cache.get(sql); if (!s) cache.set(sql, (s = raw.prepare(sql))); return s; };
  const db = {
    get: (sql, ...a) => st(sql).get(...a),
    all: (sql, ...a) => st(sql).all(...a),
    run: (sql, ...a) => st(sql).run(...a),
    tx(fn) {
      raw.exec('BEGIN IMMEDIATE');
      try { const r = fn(); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
    close: () => raw.close(),
  };
  moveOldLook(db); backfillMoves(db);
  // เลขพัสดุตัวอย่างรุ่นก่อนขึ้นต้นด้วย DEMO เปลี่ยนเป็นหน้าตาของแต่ละขนส่ง
  for (const o of db.all("SELECT id, carrier FROM orders WHERE tracking GLOB 'DEMO[0-9]*TH'")) db.run('UPDATE orders SET tracking = ? WHERE id = ?', mockTracking(o.carrier, o.id), o.id);
  return db;
}
