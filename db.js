// DB adapter: Postgres (DATABASE_URL) in production, embedded PGlite for local tests.
let impl;
async function init() {
  if (process.env.DATABASE_URL) {
    const { Pool } = require('pg');
    const ssl = /railway\.internal/.test(process.env.DATABASE_URL) ? false : (process.env.PGSSL === 'off' ? false : { rejectUnauthorized: false });
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl, max: 8 });
    impl = { query: (t, p) => pool.query(t, p), exec: (t) => pool.query(t) };
  } else {
    const { PGlite } = require('@electric-sql/pglite');
    const d = new PGlite(process.env.PGLITE_DIR || undefined);
    impl = { query: (t, p) => d.query(t, p), exec: (t) => d.exec(t) };
  }
  await impl.exec(SCHEMA);
}
async function q(t, p = []) { const r = await impl.query(t, p); return r.rows; }
async function one(t, p = []) { return (await q(t, p))[0] || null; }
const buf = (x) => (x == null ? null : Buffer.from(x));
const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings(key text PRIMARY KEY, value jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS users(id serial PRIMARY KEY, email text UNIQUE NOT NULL, name text, pass_hash text NOT NULL, role text NOT NULL DEFAULT 'staff', perms jsonb NOT NULL DEFAULT '[]', active boolean NOT NULL DEFAULT true, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS sessions(token text PRIMARY KEY, user_id int NOT NULL, csrf text NOT NULL, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS categories(id serial PRIMARY KEY, parent_id int, slug text UNIQUE NOT NULL, name_ar text NOT NULL, name_en text, position int DEFAULT 0, visible boolean DEFAULT true);
CREATE TABLE IF NOT EXISTS products(id serial PRIMARY KEY, sku text UNIQUE NOT NULL, slug text UNIQUE NOT NULL, name_ar text, name_en text, category_id int, brand text DEFAULT '', tool_type text, desc_ar text, desc_en text, specs jsonb DEFAULT '[]', variants jsonb DEFAULT '[]', pack text, size_text text, wholesale numeric, price numeric, sale_price numeric, show_price boolean DEFAULT true, stock_qty int, availability text, unavailable_msg text, weight text, dimensions text, catalog_page int, status text NOT NULL DEFAULT 'draft', needs_review boolean DEFAULT false, review_note text, featured boolean DEFAULT false, is_new boolean DEFAULT false, recommended boolean DEFAULT false, seo_title text, seo_desc text, related jsonb DEFAULT '[]', source text, orders_count int DEFAULT 0, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS products_status ON products(status);
CREATE TABLE IF NOT EXISTS product_images(id serial PRIMARY KEY, product_id int NOT NULL, mime text NOT NULL, data bytea NOT NULL, position int DEFAULT 0, is_main boolean DEFAULT false);
CREATE INDEX IF NOT EXISTS pimg_p ON product_images(product_id);
CREATE TABLE IF NOT EXISTS media(id serial PRIMARY KEY, mime text NOT NULL, data bytea NOT NULL, label text, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS price_history(id serial PRIMARY KEY, product_id int, sku text, field text, old_value text, new_value text, by_user text, at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS governorates(id serial PRIMARY KEY, name text UNIQUE NOT NULL, fee numeric, days_min int, days_max int, available boolean DEFAULT true, position int DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders(id serial PRIMARY KEY, number text UNIQUE NOT NULL, kind text NOT NULL DEFAULT 'order', status text NOT NULL DEFAULT 'new', name text, phone text, phone2 text, email text, governorate text, city text, street text, building text, apt text, address text, landmark text, notes text, delivery_notes text, payment_method text, payment_ref text, payment_verified boolean DEFAULT false, subtotal numeric, shipping numeric, shipping_known boolean DEFAULT true, discount numeric DEFAULT 0, coupon text, total numeric, ship_company text, tracking_no text, ship_status text, admin_notes text, consent boolean DEFAULT false, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS order_items(id serial PRIMARY KEY, order_id int NOT NULL, product_id int, sku text, name text, price numeric, qty int);
CREATE TABLE IF NOT EXISTS payment_proofs(id serial PRIMARY KEY, order_id int NOT NULL, mime text, data bytea, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS coupons(id serial PRIMARY KEY, code text UNIQUE NOT NULL, kind text NOT NULL, amount numeric NOT NULL, min_total numeric DEFAULT 0, active boolean DEFAULT true, expires_at date, uses int DEFAULT 0, max_uses int);
CREATE TABLE IF NOT EXISTS pages(slug text PRIMARY KEY, title text NOT NULL, body text NOT NULL DEFAULT '', visible boolean DEFAULT true, in_footer boolean DEFAULT true, position int DEFAULT 0);
CREATE TABLE IF NOT EXISTS faqs(id serial PRIMARY KEY, q text NOT NULL, a text NOT NULL, position int DEFAULT 0, visible boolean DEFAULT true);
CREATE TABLE IF NOT EXISTS banners(id serial PRIMARY KEY, title text, subtitle text, link text, btn text, media_id int, position int DEFAULT 0, visible boolean DEFAULT true);
CREATE TABLE IF NOT EXISTS quotes(id serial PRIMARY KEY, name text, phone text, company text, details text, status text DEFAULT 'new', created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS audit_log(id serial PRIMARY KEY, user_email text, action text, detail text, at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS import_batches(id serial PRIMARY KEY, filename text, by_user text, status text DEFAULT 'preview', created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS import_rows(id serial PRIMARY KEY, batch_id int NOT NULL, row_no int, data jsonb, problems jsonb DEFAULT '[]', is_dup boolean DEFAULT false, action text DEFAULT 'create');
CREATE TABLE IF NOT EXISTS carts_abandoned(id serial PRIMARY KEY, phone text, items jsonb, at timestamptz DEFAULT now());
`;
module.exports = { init, q, one, buf };
