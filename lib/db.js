import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', pass TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','admin')), created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS carts (id INTEGER PRIMARY KEY, user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE, coupon TEXT);
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, cart_id INTEGER NOT NULL REFERENCES carts(id), csrf TEXT NOT NULL, flash TEXT, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, category_id INTEGER NOT NULL REFERENCES categories(id), price INTEGER NOT NULL CHECK (price >= 0), compare_at INTEGER, description TEXT NOT NULL DEFAULT '', material TEXT NOT NULL DEFAULT '', care TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', position TEXT NOT NULL DEFAULT '50% 50%', crop TEXT NOT NULL DEFAULT '', credit TEXT NOT NULL DEFAULT '', credit_url TEXT NOT NULL DEFAULT '', featured INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS variants (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, size TEXT NOT NULL, color TEXT NOT NULL, hex TEXT NOT NULL DEFAULT '#888888', sku TEXT NOT NULL UNIQUE, stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0), active INTEGER NOT NULL DEFAULT 1, UNIQUE (product_id, size, color));
CREATE TABLE IF NOT EXISTS cart_items (cart_id INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE, variant_id INTEGER NOT NULL REFERENCES variants(id) ON DELETE CASCADE, qty INTEGER NOT NULL CHECK (qty > 0), PRIMARY KEY (cart_id, variant_id));
CREATE TABLE IF NOT EXISTS wishlist (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, product_id));
CREATE TABLE IF NOT EXISTS addresses (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, phone TEXT NOT NULL, line TEXT NOT NULL, district TEXT NOT NULL, province TEXT NOT NULL, postcode TEXT NOT NULL, is_default INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS coupons (code TEXT PRIMARY KEY COLLATE NOCASE, type TEXT NOT NULL CHECK (type IN ('percent','fixed','shipping')), value INTEGER NOT NULL DEFAULT 0, min_total INTEGER NOT NULL DEFAULT 0, max_uses INTEGER, used INTEGER NOT NULL DEFAULT 0, expires_at INTEGER, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, number TEXT NOT NULL UNIQUE, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, session_id TEXT, email TEXT NOT NULL, status TEXT NOT NULL, method TEXT NOT NULL, payment TEXT NOT NULL DEFAULT 'unpaid', card_last4 TEXT, subtotal INTEGER NOT NULL, discount INTEGER NOT NULL, shipping INTEGER NOT NULL, total INTEGER NOT NULL, coupon TEXT, ship_method TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, line TEXT NOT NULL, district TEXT NOT NULL, province TEXT NOT NULL, postcode TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', tracking TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS order_items (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, product_id INTEGER REFERENCES products(id) ON DELETE SET NULL, variant_id INTEGER REFERENCES variants(id) ON DELETE SET NULL, name TEXT NOT NULL, size TEXT NOT NULL, color TEXT NOT NULL, image TEXT NOT NULL, price INTEGER NOT NULL, qty INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS order_events (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS order_access (order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, session_id TEXT NOT NULL, PRIMARY KEY (order_id, session_id));
CREATE TABLE IF NOT EXISTS slips (order_id INTEGER PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE, mime TEXT NOT NULL, data BLOB NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5), body TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, UNIQUE (product_id, user_id));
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
CREATE TABLE IF NOT EXISTS product_photos (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, src TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0);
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
  order_items: { cost: 'INTEGER' },
  order_events: { user_id: 'INTEGER REFERENCES users(id) ON DELETE SET NULL' },
  reviews: { reply: "TEXT NOT NULL DEFAULT ''", replied_at: 'INTEGER' },
  coupons: { starts_at: 'INTEGER', once: 'INTEGER NOT NULL DEFAULT 0' },
  orders: { refunded: 'INTEGER NOT NULL DEFAULT 0', printed_at: 'INTEGER', carrier: "TEXT NOT NULL DEFAULT ''", channel: "TEXT NOT NULL DEFAULT 'web'" },
};
function upgrade(raw) {
  for (const [table, cols] of Object.entries(COLUMNS)) {
    const have = new Set(raw.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
    for (const [name, type] of Object.entries(cols)) if (!have.has(name)) {
      raw.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
      if (name === 'refunded') raw.exec("UPDATE orders SET refunded = total WHERE payment = 'refunded'");
    }
  }
}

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

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true }); // โฟลเดอร์ data ไม่ได้มากับ git
  const raw = new DatabaseSync(file);
  raw.exec(SCHEMA);
  upgrade(raw);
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
  backfillMoves(db);
  return db;
}
