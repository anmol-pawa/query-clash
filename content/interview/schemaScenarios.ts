import type { SchemaSpec } from "@/lib/dbms/schemaDesign";

const CONVERSATION = ["conversation_id", "chat_id", "thread_id", "channel_id"];
const SENDER = ["sender_id", "user_id", "author_id"];
const CLIENT_KEY = ["client_msg_id", "client_message_id", "idempotency_key", "request_id", "client_id"];
/** A retried send is deduplicated by the client's key, alone or scoped by conversation and/or sender. */
const DEDUPE_KEYS = CLIENT_KEY.flatMap((k) => [
  [k],
  ...SENDER.map((s) => [s, k]),
  ...CONVERSATION.map((c) => [c, k]),
  ...CONVERSATION.flatMap((c) => SENDER.map((s) => [c, s, k])),
]);

const ON_HAND = ["on_hand", "quantity", "qty", "stock"];
const RESERVED = ["reserved", "reserved_qty", "reserved_quantity", "allocated"];
const PRODUCT = ["product_id", "item_id", "sku_id", "sku"];
const WAREHOUSE = ["warehouse_id", "location_id", "store_id"];

/** Rule specs for the build-the-tables drills (graded by lib/dbms/schemaDesign.ts). */
export const SCHEMA_SPECS: SchemaSpec[] = [
  {
    id: "follows",
    tables: { users: ["users", "user", "accounts"], follows: ["follows", "follow", "followers", "user_follows"], posts: ["posts", "post", "tweets"] },
    checks: [
      { kind: "table", label: "A users table", names: ["users", "user", "accounts"] },
      { kind: "pk", label: "users has a primary key", table: "users" },
      { kind: "table", label: "A follows junction table (many-to-many)", names: ["follows", "follow", "followers", "user_follows"] },
      { kind: "junction", label: "follows is keyed by (follower, followee), so a pair cannot repeat", table: "follows", refs: ["users", "users"] },
      { kind: "index", label: "Reverse lookup: an index led by the followee column", table: "follows", leading: ["followee_id", "following_id", "followed_id", "target_id", "to_user_id"] },
      { kind: "table", label: "A posts table", names: ["posts", "post", "tweets"] },
      { kind: "fk", label: "posts references users", from: "posts", to: "users" },
      { kind: "index", label: "Timeline: an index led by posts' author", table: "posts", leading: ["user_id", "author_id"] },
    ],
  },
  {
    id: "bookings",
    tables: { rooms: ["rooms", "room"], guests: ["guests", "guest", "users", "customers"], bookings: ["bookings", "booking", "reservations", "reservation"] },
    checks: [
      { kind: "table", label: "A rooms table", names: ["rooms", "room"] },
      { kind: "table", label: "A bookings table", names: ["bookings", "booking", "reservations", "reservation"] },
      { kind: "pk", label: "bookings has a primary key", table: "bookings" },
      { kind: "fk", label: "bookings references rooms", from: "bookings", to: "rooms" },
      { kind: "fk", label: "bookings references guests", from: "bookings", to: "guests" },
      { kind: "exclusion", label: "An EXCLUDE constraint stops overlapping stays for one room", table: "bookings" },
      { kind: "index", label: "An index led by room_id for availability lookups", table: "bookings", leading: ["room_id"] },
    ],
  },
  {
    id: "url_shortener",
    tables: { links: ["links", "urls", "short_urls", "short_links"] },
    checks: [
      { kind: "table", label: "A table for short links", names: ["links", "urls", "short_urls", "short_links"] },
      { kind: "pk", label: "links has a primary key", table: "links" },
      { kind: "unique", label: "The short code is unique (it is the lookup key)", table: "links", columns: [["code"], ["short_code"], ["slug"], ["short_url"]] },
      { kind: "notNull", label: "The target URL is NOT NULL", table: "links", columns: [["url", "long_url", "target_url", "original_url"]] },
    ],
  },
  {
    id: "chat",
    tables: {
      users: ["users", "user", "accounts"],
      conversations: ["conversations", "conversation", "chats", "threads", "channels"],
      participants: ["participants", "conversation_members", "members", "memberships", "conversation_participants", "chat_members", "channel_members"],
      messages: ["messages", "message"],
    },
    checks: [
      { kind: "table", label: "A conversations table", names: ["conversations", "conversation", "chats", "threads", "channels"] },
      { kind: "table", label: "A participants (membership) table", names: ["participants", "conversation_members", "members", "memberships", "conversation_participants", "chat_members", "channel_members"] },
      { kind: "junction", label: "Membership is keyed by (conversation, user), so nobody joins twice", table: "participants", refs: ["conversations", "users"] },
      { kind: "index", label: "Inbox: an index led by the member, to list my conversations", table: "participants", leading: ["user_id", "member_id"] },
      { kind: "table", label: "A messages table", names: ["messages", "message"] },
      { kind: "pk", label: "messages has a primary key", table: "messages" },
      { kind: "fk", label: "messages references conversations", from: "messages", to: "conversations" },
      { kind: "fk", label: "messages references the sender", from: "messages", to: "users" },
      { kind: "index", label: "History: an index on (conversation, time or sequence) for paging", table: "messages", leading: CONVERSATION, then: ["id", "message_id", "seq", "seq_no", "created_at", "sent_at"] },
      { kind: "unique", label: "A retried send cannot store the message twice", table: "messages", columns: DEDUPE_KEYS },
      { kind: "notNull", label: "The client's send key is NOT NULL (NULLs would slip past UNIQUE)", table: "messages", columns: [CLIENT_KEY] },
    ],
  },
  {
    id: "inventory",
    tables: {
      products: ["products", "product", "items", "skus"],
      warehouses: ["warehouses", "warehouse", "locations", "stores"],
      stock: ["stock", "inventory", "stock_levels", "inventory_levels"],
      movements: ["stock_movements", "inventory_movements", "movements", "stock_ledger", "stock_events", "reservations"],
    },
    checks: [
      { kind: "table", label: "A products table", names: ["products", "product", "items", "skus"] },
      { kind: "table", label: "A warehouses table", names: ["warehouses", "warehouse", "locations", "stores"] },
      { kind: "table", label: "A stock-level table", names: ["stock", "inventory", "stock_levels", "inventory_levels"] },
      { kind: "junction", label: "One stock row per (product, warehouse)", table: "stock", refs: ["products", "warehouses"] },
      { kind: "index", label: "An index led by warehouse, to list what a site holds", table: "stock", leading: WAREHOUSE },
      { kind: "notNull", label: "On-hand and reserved counts are NOT NULL", table: "stock", columns: [ON_HAND, RESERVED] },
      { kind: "rejects", label: "The database refuses negative on-hand stock", table: "stock", columns: [ON_HAND, RESERVED], bad: [[-1, 0], [-1, -1]], good: [5, 0] },
      { kind: "rejects", label: "The database refuses reserving more than is on hand", table: "stock", columns: [ON_HAND, RESERVED], bad: [[3, 5]], good: [5, 3] },
      { kind: "table", label: "A stock movements (or reservations) table", names: ["stock_movements", "inventory_movements", "movements", "stock_ledger", "stock_events", "reservations"] },
      { kind: "fk", label: "Movements reference products", from: "movements", to: "products" },
      { kind: "unique", label: "A retried request cannot be applied twice (idempotency key)", table: "movements", columns: [["idempotency_key"], ["request_id"], ["order_id", "product_id"], ["order_id", "product_id", "warehouse_id"]] },
      { kind: "index", label: "History: an index led by product on movements", table: "movements", leading: PRODUCT },
    ],
  },
];

export interface SchemaDrill {
  /** Matches a `SchemaSpec.id`. */
  id: string;
  title: string;
  icon: string;
  brief: string;
  /** What to think about, shown behind a button. */
  hint: string;
  /** Pre-filled editor text. */
  starter: string;
  /** A design that passes every check (tested). */
  solution: string;
}

export const SCHEMA_DRILLS: SchemaDrill[] = [
  {
    id: "follows",
    title: "Follow graph",
    icon: "🐦",
    brief: "Design the tables for a small social network: users, a follow relationship (a user follows many users and is followed by many), and posts written by users. The home timeline shows a user's followees' posts, and \"who follows me?\" must be fast too.",
    hint: "Many-to-many needs a junction table. Its composite primary key (follower_id, followee_id) already serves \"who do I follow?\" but not the reverse lookup: add an index led by followee_id. Posts need an index led by the author for timelines.",
    starter: "CREATE TABLE users (\n  id bigint PRIMARY KEY,\n  handle text NOT NULL\n);\n\n-- add follows and posts\n",
    solution: `CREATE TABLE users (id bigint PRIMARY KEY, handle text NOT NULL UNIQUE);
CREATE TABLE follows (
  follower_id bigint NOT NULL REFERENCES users(id),
  followee_id bigint NOT NULL REFERENCES users(id),
  PRIMARY KEY (follower_id, followee_id)
);
CREATE INDEX follows_followee_idx ON follows (followee_id, follower_id);
CREATE TABLE posts (
  id bigint PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX posts_user_idx ON posts (user_id, created_at DESC);`,
  },
  {
    id: "bookings",
    title: "Room bookings",
    icon: "🏨",
    brief: "A hotel needs rooms, guests and bookings (a room is booked for a stay from check-in to check-out). Two stays for the same room must never overlap, and the database itself must enforce that, not application code.",
    hint: "A UNIQUE constraint cannot express overlap. Use a daterange column and EXCLUDE USING gist (room_id WITH =, stay WITH &&). Mixing = on an integer with && on a range needs the btree_gist extension: CREATE EXTENSION btree_gist.",
    starter: "CREATE EXTENSION IF NOT EXISTS btree_gist;\n\nCREATE TABLE rooms (\n  id int PRIMARY KEY,\n  label text NOT NULL\n);\n\n-- add guests and bookings\n",
    solution: `CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE rooms (id int PRIMARY KEY, label text NOT NULL);
CREATE TABLE guests (id int PRIMARY KEY, name text NOT NULL);
CREATE TABLE bookings (
  id int PRIMARY KEY,
  room_id int NOT NULL REFERENCES rooms(id),
  guest_id int NOT NULL REFERENCES guests(id),
  stay daterange NOT NULL,
  EXCLUDE USING gist (room_id WITH =, stay WITH &&)
);
CREATE INDEX bookings_room_idx ON bookings (room_id);`,
  },
  {
    id: "url_shortener",
    title: "URL shortener",
    icon: "🔗",
    brief: "Store short links: each has a short code that visitors type (looked up on every redirect) and the long URL it points to. Codes must never collide.",
    hint: "The lookup key is the short code, so it needs a UNIQUE constraint (which also creates the index). The target URL must be NOT NULL, and a surrogate primary key is fine.",
    starter: "CREATE TABLE links (\n  -- your columns\n);\n",
    solution: `CREATE TABLE links (
  id bigint PRIMARY KEY,
  code text NOT NULL UNIQUE,
  url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);`,
  },
  {
    id: "chat",
    title: "Chat app",
    icon: "💬",
    brief: "Design one-to-one and group chat: users, conversations, who is in each, and messages. Opening the app lists my conversations, opening one pages back through its history newest first, and a phone on a bad network may resend the same message (it sends the same client-generated key each time). Store it once.",
    hint: "Membership is many-to-many: key it (conversation_id, user_id) and add an index led by user_id for the inbox. Page history by keyset on an index of (conversation_id, id). For resends, make the client's key NOT NULL and UNIQUE per sender, then insert with ON CONFLICT DO NOTHING. A read marker (last_read_message_id) on the membership row is cheaper than a row per message per reader.",
    starter: "CREATE TABLE users (\n  id bigint PRIMARY KEY,\n  handle text NOT NULL UNIQUE\n);\n\n-- add conversations, participants and messages\n",
    solution: `CREATE TABLE users (id bigint PRIMARY KEY, handle text NOT NULL UNIQUE);
CREATE TABLE conversations (id bigint PRIMARY KEY, title text);
CREATE TABLE participants (
  conversation_id bigint NOT NULL REFERENCES conversations(id),
  user_id bigint NOT NULL REFERENCES users(id),
  last_read_message_id bigint,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX participants_user_idx ON participants (user_id);
CREATE TABLE messages (
  id bigint PRIMARY KEY,
  conversation_id bigint NOT NULL REFERENCES conversations(id),
  sender_id bigint NOT NULL REFERENCES users(id),
  client_msg_id uuid NOT NULL,
  body text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sender_id, client_msg_id)
);
CREATE INDEX messages_history_idx ON messages (conversation_id, id);`,
  },
  {
    id: "inventory",
    title: "Warehouse stock",
    icon: "📦",
    brief: "A shop keeps stock of each product in several warehouses, tracking units on hand and units reserved for open orders. Two checkouts may race for the last unit: the database must never oversell. Every change is recorded in a movements table, and a retried request must not count twice.",
    hint: "Key the stock row by (product_id, warehouse_id) and add CHECK (on_hand >= 0) and CHECK (reserved BETWEEN 0 AND on_hand) on NOT NULL columns (a CHECK lets NULL through). Reserve with one conditional update: UPDATE stock SET reserved = reserved + 1 WHERE ... AND on_hand - reserved >= 1, then check the row count. Put a UNIQUE idempotency key on movements.",
    starter: "CREATE TABLE products (\n  id bigint PRIMARY KEY,\n  sku text NOT NULL UNIQUE\n);\n\n-- add warehouses, stock and stock_movements\n",
    solution: `CREATE TABLE products (id bigint PRIMARY KEY, sku text NOT NULL UNIQUE);
CREATE TABLE warehouses (id bigint PRIMARY KEY, name text NOT NULL);
CREATE TABLE stock (
  product_id bigint NOT NULL REFERENCES products(id),
  warehouse_id bigint NOT NULL REFERENCES warehouses(id),
  on_hand integer NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved integer NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, warehouse_id),
  CHECK (reserved >= 0 AND reserved <= on_hand)
);
CREATE INDEX stock_warehouse_idx ON stock (warehouse_id);
CREATE TABLE stock_movements (
  id bigint PRIMARY KEY,
  product_id bigint NOT NULL REFERENCES products(id),
  warehouse_id bigint NOT NULL REFERENCES warehouses(id),
  delta integer NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_movements_product_idx ON stock_movements (product_id, created_at);`,
  },
];
