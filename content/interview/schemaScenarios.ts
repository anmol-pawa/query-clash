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

const RIDER = ["rider_id", "passenger_id", "user_id"];
const DRIVER = ["driver_id"];
const STATUS = ["status", "state"];
const FARE = ["fare_cents", "fare", "fare_amount", "price_cents", "price"];
const ACCOUNT = ["account_id"];
const TXN = ["transaction_id", "txn_id", "transfer_id", "journal_id"];
const AMOUNT = ["amount", "amount_cents", "amount_minor"];
const LEDGER_KEY = ["idempotency_key", "request_id", "external_id", "reference"];

const TENANT = ["tenant_id", "org_id", "organization_id", "workspace_id", "account_id"];
const EMAIL = ["email", "email_address"];
const PROJECT_FK = ["project_id"];
const TENANTS = ["tenants", "tenant", "organizations", "organisations", "orgs", "workspaces", "accounts"];
const MEMBERS = ["users", "user", "members"];
const PROJECTS = ["projects", "project"];
const TASKS = ["tasks", "task", "issues", "tickets"];

const SOURCE = ["project_id", "tenant_id", "app_id", "site_id"];
const EVENT_ID = ["event_id", "id"];
const EVENT_TIME = ["occurred_at", "event_time", "event_ts", "ts", "created_at", "event_at"];
const EVENT_NAME = ["name", "event_name", "event_type", "type"];
const BUCKET = ["bucket", "hour", "day", "bucket_start", "period_start", "event_date", "event_hour"];
const COUNT = ["events", "event_count", "count", "total", "n", "cnt"];
const ROLLUPS = ["event_counts_hourly", "event_counts_daily", "event_counts", "hourly_counts", "daily_counts", "event_rollups", "rollups"];
/** A resent event is refused by (event id, event time), optionally scoped by the sending project. */
const EVENT_KEYS = EVENT_ID.flatMap((id) =>
  EVENT_TIME.flatMap((time) => [[id, time], ...SOURCE.map((s) => [s, id, time])]),
);
const ROLLUP_KEYS = SOURCE.flatMap((s) => EVENT_NAME.flatMap((n) => BUCKET.map((b) => [s, n, b])));

const FEED_OWNER = ["user_id", "owner_id", "viewer_id", "follower_id", "reader_id", "recipient_id"];
const AUTHOR = ["author_id", "user_id"];
const POST = ["post_id"];
const POST_TIME = ["created_at", "posted_at", "post_created_at", "published_at", "post_time"];
const FOLLOWER = ["follower_id"];
const FOLLOWEE = ["followee_id", "following_id", "followed_id", "author_id", "target_id"];
const PULL_MARK = ["follower_count", "followers_count", "is_celebrity", "is_high_fanout", "fanout_on_read", "pull_based"];
const LIKE_COUNT = ["like_count", "likes_count", "num_likes", "likes"];
const USERS = ["users", "user", "accounts"];
const FOLLOWS = ["follows", "follow", "followers", "user_follows"];
const POSTS = ["posts", "post"];
const FEED = ["feed_items", "feed_entries", "feed", "feeds", "user_feed", "timeline", "timelines", "timeline_entries", "home_timeline"];
const LIKES = ["likes", "post_likes", "reactions"];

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
  {
    id: "rides",
    tables: {
      riders: ["riders", "rider", "users", "passengers"],
      drivers: ["drivers", "driver"],
      rides: ["rides", "ride", "trips", "trip"],
      driver_locations: ["driver_locations", "driver_location", "driver_positions", "locations"],
    },
    checks: [
      { kind: "table", label: "A drivers table", names: ["drivers", "driver"] },
      { kind: "table", label: "A rides table", names: ["rides", "ride", "trips", "trip"] },
      { kind: "pk", label: "rides has a primary key", table: "rides" },
      { kind: "fk", label: "rides references the rider", from: "rides", to: "riders" },
      { kind: "fk", label: "rides references the driver", from: "rides", to: "drivers" },
      { kind: "nullable", label: "A requested ride has no driver yet (driver_id allows NULL)", table: "rides", columns: DRIVER },
      { kind: "notNull", label: "Ride status is NOT NULL (a NULL status escapes the partial indexes)", table: "rides", columns: [STATUS] },
      { kind: "onePer", label: "A driver cannot be on two live rides", table: "rides", key: DRIVER, status: STATUS, live: ["accepted", "in_progress"], done: ["completed", "cancelled"] },
      { kind: "onePer", label: "A rider cannot have two open requests", table: "rides", key: RIDER, status: STATUS, live: ["requested", "accepted", "in_progress"], done: ["completed", "cancelled"] },
      { kind: "exact", label: "The fare is exact (never floating point)", table: "rides", columns: FARE },
      { kind: "index", label: "Rider history: an index on (rider, time)", table: "rides", leading: RIDER, then: ["requested_at", "created_at", "id", "ride_id", "started_at"] },
      { kind: "index", label: "Driver history: a full index led by driver (the partial one only covers live rides)", table: "rides", leading: DRIVER },
      { kind: "unique", label: "One current position per driver", table: "driver_locations", columns: [["driver_id"]] },
      { kind: "spatial", label: "Nearby drivers: a spatial or grid-cell index on positions", table: "driver_locations", cells: ["geohash", "cell_id", "geo_cell", "h3_index", "h3_cell"] },
    ],
  },
  {
    id: "ledger",
    tables: {
      accounts: ["accounts", "account", "ledger_accounts"],
      transactions: ["transactions", "transaction", "transfers", "journals", "ledger_transactions"],
      entries: ["entries", "ledger_entries", "postings", "ledger_lines", "journal_lines", "transaction_lines"],
    },
    checks: [
      { kind: "table", label: "An accounts table", names: ["accounts", "account", "ledger_accounts"] },
      { kind: "table", label: "A transactions (journal header) table", names: ["transactions", "transaction", "transfers", "journals", "ledger_transactions"] },
      { kind: "table", label: "A ledger entries table", names: ["entries", "ledger_entries", "postings", "ledger_lines", "journal_lines", "transaction_lines"] },
      { kind: "fk", label: "Entries reference their transaction", from: "entries", to: "transactions" },
      { kind: "fk", label: "Entries reference an account", from: "entries", to: "accounts" },
      { kind: "notNull", label: "An entry's transaction, account and amount are NOT NULL", table: "entries", columns: [TXN, ACCOUNT, AMOUNT] },
      { kind: "exact", label: "Money is exact (never floating point)", table: "entries", columns: AMOUNT },
      { kind: "rejects", label: "The database refuses a zero-amount entry", table: "entries", columns: [AMOUNT], bad: [[0]], good: [5] },
      { kind: "notNull", label: "Every account has a currency", table: "accounts", columns: [["currency", "currency_code"]] },
      { kind: "unique", label: "A retried payment cannot post twice (idempotency key)", table: "transactions", columns: LEDGER_KEY.map((k) => [k]) },
      { kind: "notNull", label: "The idempotency key is NOT NULL", table: "transactions", columns: [LEDGER_KEY] },
      { kind: "index", label: "Statement: an index on (account, time or id)", table: "entries", leading: ACCOUNT, then: ["created_at", "posted_at", "id", "entry_id"] },
      { kind: "index", label: "An index led by the transaction, to read all its lines", table: "entries", leading: TXN },
      { kind: "deferredTrigger", label: "A deferred constraint trigger checks the balance at COMMIT", table: "entries" },
      { kind: "appendOnly", label: "Posted entries cannot be updated or deleted (trigger)", table: "entries" },
    ],
  },
  {
    id: "saas",
    tables: { tenants: TENANTS, users: MEMBERS, projects: PROJECTS, tasks: TASKS },
    checks: [
      { kind: "table", label: "A tenants table", names: TENANTS },
      { kind: "fk", label: "projects belong to a tenant", from: "projects", to: "tenants" },
      { kind: "notNull", label: "Every user row carries a NOT NULL tenant", table: "users", columns: [TENANT] },
      { kind: "notNull", label: "Every project row carries a NOT NULL tenant", table: "projects", columns: [TENANT] },
      { kind: "notNull", label: "Every task carries a NOT NULL tenant and project", table: "tasks", columns: [TENANT, PROJECT_FK] },
      { kind: "unique", label: "An email is unique within a tenant, not across the product", table: "users", columns: TENANT.flatMap((t) => EMAIL.map((e) => [t, e])), not: EMAIL.map((e) => [e]) },
      { kind: "tenantFk", label: "A task cannot sit in another tenant's project", from: "tasks", to: "projects", tenant: TENANT },
      { kind: "tenantFk", label: "A task cannot be assigned to another tenant's user", from: "tasks", to: "users", tenant: TENANT },
      { kind: "index", label: "A project's task list: an index on (tenant, project)", table: "tasks", leading: TENANT, then: PROJECT_FK },
      { kind: "rls", label: "users are isolated by row-level security", table: "users", tenant: TENANT },
      { kind: "rls", label: "projects are isolated by row-level security", table: "projects", tenant: TENANT },
      { kind: "rls", label: "tasks are isolated by row-level security", table: "tasks", tenant: TENANT },
    ],
  },
  {
    id: "analytics",
    tables: { events: ["events", "event", "analytics_events", "tracking_events"], rollup: ROLLUPS },
    checks: [
      { kind: "table", label: "An events table", names: ["events", "event", "analytics_events", "tracking_events"] },
      { kind: "notNull", label: "Source, event id, name and time are NOT NULL", table: "events", columns: [SOURCE, EVENT_ID, EVENT_NAME, EVENT_TIME] },
      { kind: "typed", label: "Event time is an instant (timestamptz)", table: "events", columns: EVENT_TIME, type: "timestamp with time zone" },
      { kind: "typed", label: "Free-form properties are jsonb", table: "events", columns: ["properties", "props", "payload", "attributes", "data"], type: "jsonb" },
      { kind: "rangePartitioned", label: "events is range-partitioned by event time", table: "events", columns: EVENT_TIME },
      { kind: "hasPartition", label: "At least one partition exists to receive rows", table: "events" },
      { kind: "unique", label: "A resent event is stored once (event id plus the partition key)", table: "events", columns: EVENT_KEYS },
      { kind: "index", label: "Recent activity: an index on (source, time)", table: "events", leading: SOURCE, then: EVENT_TIME },
      { kind: "table", label: "A pre-aggregated rollup table for dashboards", names: ROLLUPS },
      { kind: "unique", label: "One rollup row per (source, event name, time bucket), so it can be upserted", table: "rollup", columns: ROLLUP_KEYS },
      { kind: "exact", label: "The rollup count is an integer or numeric", table: "rollup", columns: COUNT },
    ],
  },
  {
    id: "social_feed",
    tables: { users: USERS, follows: FOLLOWS, posts: POSTS, feed: FEED, likes: LIKES },
    checks: [
      { kind: "junction", label: "follows is keyed by (follower, followee), so a pair cannot repeat", table: "follows", refs: ["users", "users"] },
      { kind: "rejects", label: "Nobody can follow themselves", table: "follows", columns: [FOLLOWER, FOLLOWEE], bad: [[1, 1]], good: [1, 2] },
      { kind: "index", label: "Fan-out: find an author's followers by an index led by the followee", table: "follows", leading: FOLLOWEE },
      { kind: "notNull", label: "Every user is marked for push or pull (follower count or a flag)", table: "users", columns: [PULL_MARK] },
      { kind: "fk", label: "posts references users", from: "posts", to: "users" },
      { kind: "index", label: "An author's posts by time: the profile page and the pull side of the feed", table: "posts", leading: AUTHOR, then: POST_TIME },
      { kind: "table", label: "A precomputed feed table (one row per reader and post)", names: FEED },
      { kind: "fk", label: "feed rows point at real posts", from: "feed", to: "posts" },
      { kind: "unique", label: "Re-running a fan-out cannot show a post twice", table: "feed", columns: FEED_OWNER.flatMap((u) => POST.map((p) => [u, p])) },
      { kind: "index", label: "Reading a feed page: an index on (reader, post time)", table: "feed", leading: FEED_OWNER, then: POST_TIME },
      { kind: "junction", label: "A user likes a post at most once", table: "likes", refs: ["users", "posts"] },
      { kind: "index", label: "Who liked this post: an index led by the post", table: "likes", leading: POST },
      { kind: "notNull", label: "The like count is stored on the post, so a feed page does not count rows", table: "posts", columns: [LIKE_COUNT] },
      { kind: "exact", label: "The like count is an integer or numeric", table: "posts", columns: LIKE_COUNT },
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
  {
    id: "rides",
    title: "Ride hailing",
    icon: "🚕",
    brief: "Riders request rides and drivers accept them. A ride's status is one of 'requested', 'accepted', 'in_progress', 'completed' or 'cancelled', and it has a fare. The database itself must stop a driver being on two live rides and a rider having two open requests. Both sides page through their history, and matching needs the drivers nearest a pickup point from their latest positions.",
    hint: "A UNIQUE index with a WHERE clause enforces a rule over only some rows: one on rides (driver_id) for live statuses, one on rides (rider_id) for open ones. History needs its own full indexes. Keep one position row per driver (upsert it) with a GiST index on a point column; production systems use PostGIS or grid cells such as geohash or H3. Accept a ride with UPDATE ... WHERE id = $1 AND status = 'requested' and check the row count.",
    starter: "CREATE TABLE riders (\n  id bigint PRIMARY KEY,\n  name text NOT NULL\n);\n\n-- add drivers, rides and driver_locations\n",
    solution: `CREATE TABLE riders (id bigint PRIMARY KEY, name text NOT NULL);
CREATE TABLE drivers (id bigint PRIMARY KEY, name text NOT NULL);
CREATE TABLE rides (
  id bigint PRIMARY KEY,
  rider_id bigint NOT NULL REFERENCES riders(id),
  driver_id bigint REFERENCES drivers(id),
  status text NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested','accepted','in_progress','completed','cancelled')),
  fare_cents bigint CHECK (fare_cents >= 0),
  requested_at timestamptz NOT NULL DEFAULT now(),
  CHECK (driver_id IS NOT NULL OR status IN ('requested','cancelled'))
);
CREATE UNIQUE INDEX one_live_ride_per_driver ON rides (driver_id)
  WHERE status IN ('accepted','in_progress');
CREATE UNIQUE INDEX one_open_ride_per_rider ON rides (rider_id)
  WHERE status IN ('requested','accepted','in_progress');
CREATE INDEX rides_rider_history ON rides (rider_id, requested_at);
CREATE INDEX rides_driver_history ON rides (driver_id, requested_at);
CREATE TABLE driver_locations (
  driver_id bigint PRIMARY KEY REFERENCES drivers(id),
  position point NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX driver_locations_position ON driver_locations USING gist (position);`,
  },
  {
    id: "ledger",
    title: "Money ledger",
    icon: "💰",
    brief: "Build a double-entry ledger. Each account has a currency. A transaction has two or more entries with signed amounts (positive is a debit, negative a credit) that must sum to zero in each currency. A client may retry a payment with the same key. Posted entries are never edited: mistakes are fixed by a reversing transaction. Enforce these rules in the database.",
    hint: "A CHECK sees one row, so it cannot compare the lines of a transaction. Use CREATE CONSTRAINT TRIGGER ... AFTER INSERT ... DEFERRABLE INITIALLY DEFERRED, which runs at COMMIT when every line is in. Block UPDATE and DELETE with a second trigger (and revoke TRUNCATE from the application role). Put a UNIQUE key on the transaction, keep money in integer minor units or numeric, and index entries by (account_id, id) for statements.",
    starter: "CREATE TABLE accounts (\n  id bigint PRIMARY KEY,\n  currency text NOT NULL\n);\n\n-- add transactions, entries and the rules\n",
    solution: `CREATE TABLE accounts (id bigint PRIMARY KEY, currency text NOT NULL);
CREATE TABLE transactions (
  id bigint PRIMARY KEY,
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE entries (
  id bigint PRIMARY KEY,
  transaction_id bigint NOT NULL REFERENCES transactions(id),
  account_id bigint NOT NULL REFERENCES accounts(id),
  amount bigint NOT NULL CHECK (amount <> 0)
);
CREATE INDEX entries_account_idx ON entries (account_id, id);
CREATE INDEX entries_transaction_idx ON entries (transaction_id);

CREATE FUNCTION assert_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM entries e JOIN accounts a ON a.id = e.account_id
    WHERE e.transaction_id = NEW.transaction_id
    GROUP BY a.currency HAVING sum(e.amount) <> 0
  ) THEN
    RAISE EXCEPTION 'transaction % does not balance', NEW.transaction_id;
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER entries_balanced AFTER INSERT ON entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION assert_balanced();

CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ledger entries are append-only';
END $$;
CREATE TRIGGER entries_append_only BEFORE UPDATE OR DELETE ON entries
  FOR EACH ROW EXECUTE FUNCTION forbid_change();`,
  },
  {
    id: "saas",
    title: "Multi-tenant SaaS",
    icon: "🏢",
    brief: "A project tracker is sold to many companies (tenants) that share one database. Each tenant has users, projects and tasks; a task is in a project and may be assigned to a user. One person's email may be registered at two companies. A forgotten WHERE clause in the application must not leak another tenant's rows, and no row may point at another tenant's data.",
    hint: "Put a NOT NULL tenant_id on every tenant-owned table and lead keys with it: PRIMARY KEY (tenant_id, id). Foreign keys then carry the tenant too, (tenant_id, project_id) REFERENCES projects (tenant_id, id); this matters because referential integrity checks bypass row-level security. ENABLE and FORCE ROW LEVEL SECURITY, with a policy such as USING (tenant_id = current_setting('app.tenant_id')::bigint), and set it with SET LOCAL in each transaction so a pooled connection cannot keep it. The application must not connect as a superuser or a BYPASSRLS role, which skip policies.",
    starter: "CREATE TABLE tenants (\n  id bigint PRIMARY KEY,\n  name text NOT NULL\n);\n\n-- add users, projects, tasks and the isolation rules\n",
    solution: `CREATE TABLE tenants (id bigint PRIMARY KEY, name text NOT NULL);
CREATE TABLE users (
  tenant_id bigint NOT NULL REFERENCES tenants(id),
  id bigint NOT NULL,
  email text NOT NULL,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, email)
);
CREATE TABLE projects (
  tenant_id bigint NOT NULL REFERENCES tenants(id),
  id bigint NOT NULL,
  name text NOT NULL,
  PRIMARY KEY (tenant_id, id)
);
CREATE TABLE tasks (
  tenant_id bigint NOT NULL,
  id bigint NOT NULL,
  project_id bigint NOT NULL,
  assignee_id bigint,
  title text NOT NULL,
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id),
  FOREIGN KEY (tenant_id, assignee_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX tasks_project_idx ON tasks (tenant_id, project_id, id);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON users
  USING (tenant_id = current_setting('app.tenant_id')::bigint);
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON projects
  USING (tenant_id = current_setting('app.tenant_id')::bigint);
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tasks
  USING (tenant_id = current_setting('app.tenant_id')::bigint);`,
  },
  {
    id: "analytics",
    title: "Analytics events",
    icon: "📈",
    brief: "Many projects send product events (a client-generated event id, a name, the time it happened and free-form properties). Writes are heavy and clients resend batches. Dashboards show counts per event name per hour, one screen shows a project's latest events, and data older than 13 months is removed every month without a huge DELETE.",
    hint: "PARTITION BY RANGE (occurred_at) with monthly partitions, so retention detaches and drops a whole partition. A primary key or unique constraint on a partitioned table must include the partition key, so dedupe on (project_id, event_id, occurred_at): a resend has to carry the same time. Index (project_id, occurred_at). Keep hourly counts in a rollup table and upsert only the rows that were really inserted, so a retry is not counted twice.",
    starter: "CREATE TABLE events (\n  project_id bigint NOT NULL,\n  event_id uuid NOT NULL,\n  -- the rest of the columns\n  PRIMARY KEY (event_id)\n);\n",
    solution: `CREATE TABLE events (
  project_id bigint NOT NULL,
  event_id uuid NOT NULL,
  name text NOT NULL,
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  properties jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (project_id, event_id, occurred_at)
) PARTITION BY RANGE (occurred_at);
CREATE TABLE events_2027_01 PARTITION OF events
  FOR VALUES FROM ('2027-01-01 00:00+00') TO ('2027-02-01 00:00+00');
CREATE INDEX events_project_time_idx ON events (project_id, occurred_at);
CREATE TABLE event_counts_hourly (
  project_id bigint NOT NULL,
  name text NOT NULL,
  bucket timestamptz NOT NULL,
  events bigint NOT NULL,
  PRIMARY KEY (project_id, name, bucket)
);`,
  },
  {
    id: "social_feed",
    title: "Social feed",
    icon: "📰",
    brief: "Design the data behind a home feed. Users follow each other (never themselves), publish posts and like them. Opening the app must show the newest posts from followed accounts in one cheap indexed read, one page at a time. Most accounts have few followers, but some have millions, and copying each of their posts into every follower's feed is too slow. Each card shows its like count. Post ids are random, so they say nothing about time, and background jobs may be retried.",
    hint: "Fan out on write for ordinary authors: insert one feed row per follower, keyed (user_id, post_id) so a retried job can use ON CONFLICT DO NOTHING. Copy the post's time into the feed row and index (user_id, created_at, post_id), then page by keyset: WHERE user_id = $1 AND (created_at, post_id) < ($2, $3) ORDER BY created_at DESC, post_id DESC LIMIT 20. For huge accounts, skip the fan-out (mark them by follower_count) and merge their posts in at read time from an (author_id, created_at) index. Bump like_count in the same transaction as the like, only when a row was really inserted; a viral post makes that row a hot spot, which sharded counters relieve.",
    starter: "CREATE TABLE users (\n  id bigint PRIMARY KEY,\n  handle text NOT NULL UNIQUE\n);\n\n-- add follows, posts, the feed and likes\n",
    solution: `CREATE TABLE users (
  id bigint PRIMARY KEY,
  handle text NOT NULL UNIQUE,
  follower_count bigint NOT NULL DEFAULT 0
);
CREATE TABLE follows (
  follower_id bigint NOT NULL REFERENCES users(id),
  followee_id bigint NOT NULL REFERENCES users(id),
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
);
CREATE INDEX follows_followee_idx ON follows (followee_id, follower_id);
CREATE TABLE posts (
  id uuid PRIMARY KEY,
  author_id bigint NOT NULL REFERENCES users(id),
  body text NOT NULL,
  like_count bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX posts_author_time_idx ON posts (author_id, created_at);
CREATE TABLE feed_items (
  user_id bigint NOT NULL REFERENCES users(id),
  post_id uuid NOT NULL REFERENCES posts(id),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX feed_items_page_idx ON feed_items (user_id, created_at, post_id);
CREATE TABLE likes (
  user_id bigint NOT NULL REFERENCES users(id),
  post_id uuid NOT NULL REFERENCES posts(id),
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX likes_post_idx ON likes (post_id);`,
  },
];
