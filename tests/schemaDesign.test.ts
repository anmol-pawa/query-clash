import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { beforeAll, describe, expect, it } from "vitest";
import { SCHEMA_DRILLS, SCHEMA_SPECS } from "@/content/interview/schemaScenarios";
import { gradeSchema, introspect } from "@/lib/dbms/schemaDesign";

let db: PGlite;
beforeAll(async () => {
  db = await PGlite.create({ extensions: { btree_gist } });
});
const spec = (id: string) => SCHEMA_SPECS.find((s) => s.id === id)!;
const failed = (g: Awaited<ReturnType<typeof gradeSchema>>) => g.results.filter((r) => !r.ok).map((r) => r.label);

const FOLLOWS_GOOD = `
CREATE TABLE users (id bigint PRIMARY KEY, handle text NOT NULL UNIQUE);
CREATE TABLE follows (
  follower_id bigint NOT NULL REFERENCES users(id),
  followee_id bigint NOT NULL REFERENCES users(id),
  PRIMARY KEY (follower_id, followee_id));
CREATE INDEX follows_followee ON follows (followee_id);
CREATE TABLE posts (id bigint PRIMARY KEY, user_id bigint NOT NULL REFERENCES users(id), body text);
CREATE INDEX posts_user_time ON posts (user_id, id DESC);`;

describe("introspect", () => {
  it("reads keys, foreign keys and index column order, and cleans up", async () => {
    const info = await introspect(db, FOLLOWS_GOOD);
    const f = info.tables.find((t) => t.name === "follows")!;
    expect(f.pk).toEqual(["follower_id", "followee_id"]);
    expect(f.fks.map((x) => x.refTable)).toEqual(["users", "users"]);
    expect(f.indexes.map((i) => i.columns[0]).sort()).toEqual(["followee_id", "follower_id"]);
    expect(info.tables.find((t) => t.name === "users")!.uniques).toEqual([["handle"]]);
    const left = await db.query(`SELECT 1 FROM pg_namespace WHERE nspname LIKE 'sd\\_%'`);
    expect(left.rows).toHaveLength(0);
  });
});

describe("follows", () => {
  it("accepts a good design", async () => {
    const g = await gradeSchema(db, FOLLOWS_GOOD, spec("follows"));
    expect(failed(g)).toEqual([]);
    expect(g.ok).toBe(true);
  });
  it("rejects a junction without a composite key and without the reverse index", async () => {
    const bad = FOLLOWS_GOOD.replace("PRIMARY KEY (follower_id, followee_id)", "id serial PRIMARY KEY").replace(/CREATE INDEX follows_followee[^;]*;/, "");
    const g = await gradeSchema(db, bad, spec("follows"));
    expect(failed(g)).toEqual([
      "follows is keyed by (follower, followee), so a pair cannot repeat",
      "Reverse lookup: an index led by the followee column",
    ]);
  });
  it("rejects missing foreign keys and a missing timeline index", async () => {
    const bad = `CREATE TABLE users (id int PRIMARY KEY);
      CREATE TABLE follows (follower_id int, followee_id int, PRIMARY KEY (follower_id, followee_id));
      CREATE TABLE posts (id int PRIMARY KEY, user_id int);`;
    const g = await gradeSchema(db, bad, spec("follows"));
    expect(failed(g)).toContain("posts references users");
    expect(failed(g)).toContain("Timeline: an index led by posts' author");
    expect(failed(g)).toContain("follows is keyed by (follower, followee), so a pair cannot repeat");
  });
  it("reports SQL errors instead of throwing, and leaves the db usable", async () => {
    const g = await gradeSchema(db, "CREATE TABLE users (id int PRIMARY KEY", spec("follows"));
    expect(g.ok).toBe(false);
    expect(g.error).toBeTruthy();
    expect((await gradeSchema(db, FOLLOWS_GOOD, spec("follows"))).ok).toBe(true);
  });
});

describe("bookings", () => {
  const good = `
    CREATE EXTENSION IF NOT EXISTS btree_gist;
    CREATE TABLE rooms (id int PRIMARY KEY, name text NOT NULL);
    CREATE TABLE guests (id int PRIMARY KEY, name text NOT NULL);
    CREATE TABLE bookings (
      id int PRIMARY KEY,
      room_id int NOT NULL REFERENCES rooms(id),
      guest_id int NOT NULL REFERENCES guests(id),
      stay daterange NOT NULL,
      EXCLUDE USING gist (room_id WITH =, stay WITH &&));`;
  it("accepts an exclusion-constraint design (the GiST index leads with room_id)", async () => {
    const g = await gradeSchema(db, good, spec("bookings"));
    expect(g.error).toBeUndefined();
    expect(failed(g)).toEqual([]);
  });
  it("rejects a design with no overlap protection", async () => {
    const g = await gradeSchema(
      db,
      `CREATE TABLE rooms (id int PRIMARY KEY); CREATE TABLE guests (id int PRIMARY KEY);
       CREATE TABLE bookings (id int PRIMARY KEY, room_id int REFERENCES rooms(id), guest_id int REFERENCES guests(id), check_in date, check_out date);`,
      spec("bookings"),
    );
    expect(failed(g)).toEqual([
      "An EXCLUDE constraint stops overlapping stays for one room",
      "An index led by room_id for availability lookups",
    ]);
  });
});

describe("url shortener", () => {
  it("accepts a unique code and NOT NULL url", async () => {
    const g = await gradeSchema(db, `CREATE TABLE links (id bigserial PRIMARY KEY, code text NOT NULL UNIQUE, long_url text NOT NULL);`, spec("url_shortener"));
    expect(failed(g)).toEqual([]);
  });
  it("accepts the code itself as primary key", async () => {
    const g = await gradeSchema(db, `CREATE TABLE urls (code text PRIMARY KEY, url text NOT NULL);`, spec("url_shortener"));
    expect(failed(g)).toEqual([]);
  });
  it("rejects a non-unique code and a nullable url", async () => {
    const g = await gradeSchema(db, `CREATE TABLE links (id serial PRIMARY KEY, code text, url text);`, spec("url_shortener"));
    expect(failed(g)).toEqual(["The short code is unique (it is the lookup key)", "The target URL is NOT NULL"]);
  });
});

const drill = (id: string) => SCHEMA_DRILLS.find((d) => d.id === id)!;

describe("chat", () => {
  const good = drill("chat").solution;
  const grade = async (ddl: string) => failed(await gradeSchema(db, ddl, spec("chat")));
  it("rejects history indexed by conversation alone", async () => {
    expect(await grade(good.replace("ON messages (conversation_id, id)", "ON messages (conversation_id)"))).toEqual([
      "History: an index on (conversation, time or sequence) for paging",
    ]);
  });
  it("rejects a design that stores a resent message twice", async () => {
    expect(await grade(good.replace(",\n  UNIQUE (sender_id, client_msg_id)", ""))).toEqual(["A retried send cannot store the message twice"]);
    expect(await grade(good.replace("client_msg_id uuid NOT NULL", "client_msg_id uuid"))).toEqual([
      "The client's send key is NOT NULL (NULLs would slip past UNIQUE)",
    ]);
  });
  it("rejects a membership table that allows joining twice and has no inbox index", async () => {
    const bad = good.replace("PRIMARY KEY (conversation_id, user_id)", "id serial PRIMARY KEY").replace(/CREATE INDEX participants_user_idx[^;]*;/, "");
    expect(await grade(bad)).toEqual([
      "Membership is keyed by (conversation, user), so nobody joins twice",
      "Inbox: an index led by the member, to list my conversations",
    ]);
  });
});

describe("inventory", () => {
  const good = drill("inventory").solution;
  const NEG = "The database refuses negative on-hand stock";
  const OVER = "The database refuses reserving more than is on hand";
  const grade = async (ddl: string) => failed(await gradeSchema(db, ddl, spec("inventory")));
  const withRules = (rules: string) =>
    good.replace(" CHECK (on_hand >= 0)", "").replace(",\n  CHECK (reserved >= 0 AND reserved <= on_hand)", rules ? `,\n  ${rules}` : "");
  it("fails both value rules without CHECK constraints", async () => {
    expect(await grade(withRules(""))).toEqual([NEG, OVER]);
  });
  it("accepts other spellings of the same rules", async () => {
    expect(await grade(withRules("CHECK (on_hand - reserved >= 0), CHECK (reserved >= 0), CHECK (NOT on_hand < 0)"))).toEqual([]);
  });
  it("accepts non-negative stock implied by two constraints together", async () => {
    expect(await grade(withRules("CHECK (reserved >= 0), CHECK (reserved <= on_hand)"))).toEqual([]);
    expect(await grade(withRules("CHECK (reserved <= on_hand)"))).toEqual([NEG]);
  });
  it("is not fooled by constraints that do not protect the value", async () => {
    expect(await grade(withRules("CHECK (on_hand IS NOT NULL), CHECK (reserved >= 0)"))).toEqual([NEG, OVER]);
    expect(await grade(withRules("CHECK (on_hand < 0), CHECK (reserved <= on_hand)"))).toContain(NEG);
  });
  it("rejects movements with no idempotency key", async () => {
    expect(await grade(good.replace("idempotency_key text NOT NULL UNIQUE", "idempotency_key text"))).toEqual([
      "A retried request cannot be applied twice (idempotency key)",
    ]);
  });
  it("the reference design really stops an oversell, and the hinted reserve updates no row when sold out", async () => {
    await db.exec("BEGIN");
    try {
      await db.exec(good);
      await db.exec("INSERT INTO products VALUES (1, 'a'); INSERT INTO warehouses VALUES (1, 'w'); INSERT INTO stock VALUES (1, 1, 1, 1)");
      const r = await db.query("UPDATE stock SET reserved = reserved + 1 WHERE product_id = 1 AND on_hand - reserved >= 1");
      expect(r.affectedRows).toBe(0);
      await expect(db.exec("UPDATE stock SET reserved = reserved + 1")).rejects.toThrow(/check constraint/);
    } finally {
      await db.exec("ROLLBACK");
    }
  });
});

describe("schema drills", () => {
  it("has one drill per spec", () => {
    expect(SCHEMA_DRILLS.map((d) => d.id).sort()).toEqual(SCHEMA_SPECS.map((s) => s.id).sort());
  });
  for (const d of SCHEMA_DRILLS) {
    it(`${d.id}: the reference solution passes every check`, async () => {
      const g = await gradeSchema(db, d.solution, spec(d.id));
      expect(g.error).toBeUndefined();
      expect(failed(g)).toEqual([]);
    });
    it(`${d.id}: the starter does not pass yet`, async () => {
      const g = await gradeSchema(db, d.starter, spec(d.id));
      expect(g.ok).toBe(false);
    });
  }
});
