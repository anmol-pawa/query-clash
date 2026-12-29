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

describe("ride hailing", () => {
  const good = drill("rides").solution;
  const grade = async (ddl: string) => failed(await gradeSchema(db, ddl, spec("rides")));
  const DRIVER_LIVE = "A driver cannot be on two live rides";
  const RIDER_LIVE = "A rider cannot have two open requests";
  const driverIndex = (def: string) => good.replace(/CREATE UNIQUE INDEX one_live_ride_per_driver[^;]*;/, def);
  it("rejects a driver rule that is missing, unfiltered, not unique or filtered on the wrong statuses", async () => {
    expect(await grade(driverIndex(""))).toEqual([DRIVER_LIVE]);
    expect(await grade(driverIndex("CREATE UNIQUE INDEX d ON rides (driver_id);"))).toContain(DRIVER_LIVE);
    expect(await grade(driverIndex("CREATE INDEX d ON rides (driver_id) WHERE status IN ('accepted','in_progress');"))).toEqual([DRIVER_LIVE]);
    expect(await grade(driverIndex("CREATE UNIQUE INDEX d ON rides (driver_id) WHERE status = 'in_progress';"))).toEqual([DRIVER_LIVE]);
    expect(await grade(driverIndex("CREATE UNIQUE INDEX d ON rides (driver_id) WHERE status <> 'cancelled';"))).toEqual([DRIVER_LIVE]);
  });
  it("accepts other spellings of the predicate, including an enum status", async () => {
    expect(await grade(driverIndex("CREATE UNIQUE INDEX d ON rides (driver_id) WHERE driver_id IS NOT NULL AND status NOT IN ('requested','completed','cancelled');"))).toEqual([]);
    const enumed = good
      .replace("CREATE TABLE rides (", "CREATE TYPE ride_status AS ENUM ('requested','accepted','in_progress','completed','cancelled');\nCREATE TABLE rides (")
      .replace(/status text NOT NULL[^\n]*\n\s*CHECK \(status IN [^\n]*,/, "status ride_status NOT NULL DEFAULT 'requested',");
    expect(enumed).not.toContain("status text");
    expect(await grade(enumed)).toEqual([]);
  });
  it("rejects a floating-point fare, a mandatory driver and a full scan for nearby drivers", async () => {
    expect(await grade(good.replace("fare_cents bigint", "fare_cents double precision"))).toEqual(["The fare is exact (never floating point)"]);
    expect(await grade(good.replace("driver_id bigint REFERENCES", "driver_id bigint NOT NULL REFERENCES"))).toEqual([
      "A requested ride has no driver yet (driver_id allows NULL)",
    ]);
    expect(await grade(good.replace(/CREATE INDEX driver_locations_position[^;]*;/, ""))).toEqual([
      "Nearby drivers: a spatial or grid-cell index on positions",
    ]);
    expect(await grade(good.replace(/CREATE INDEX driver_locations_position[^;]*;/, "CREATE INDEX g ON driver_locations (geohash);").replace("position point NOT NULL,", "position point NOT NULL, geohash text,"))).toEqual([]);
  });
  it("the reference design really blocks double booking, and frees the driver afterwards", async () => {
    await db.exec("BEGIN");
    try {
      await db.exec(good);
      await db.exec(`INSERT INTO riders VALUES (1,'a'),(2,'b'); INSERT INTO drivers VALUES (9,'d');
        INSERT INTO rides (id, rider_id, driver_id, status) VALUES (1,1,9,'accepted')`);
      for (const bad of ["(2,2,9,'in_progress')", "(3,1,NULL,'requested')"]) {
        await db.exec("SAVEPOINT s");
        await expect(db.exec(`INSERT INTO rides (id, rider_id, driver_id, status) VALUES ${bad}`)).rejects.toThrow(/unique/);
        await db.exec("ROLLBACK TO SAVEPOINT s");
      }
      await db.exec("UPDATE rides SET status = 'completed' WHERE id = 1");
      await db.exec("INSERT INTO rides (id, rider_id, driver_id, status) VALUES (4,2,9,'accepted')");
      await db.exec("INSERT INTO driver_locations (driver_id, position) VALUES (9, point(1,1))");
      const near = await db.query<{ driver_id: number }>("SELECT driver_id FROM driver_locations ORDER BY position <-> point(0,0) LIMIT 1");
      expect(Number(near.rows[0].driver_id)).toBe(9);
    } finally {
      await db.exec("ROLLBACK");
    }
  });
});

describe("ledger", () => {
  const good = drill("ledger").solution;
  const grade = async (ddl: string) => failed(await gradeSchema(db, ddl, spec("ledger")));
  const BALANCE = "A deferred constraint trigger checks the balance at COMMIT";
  it("rejects float money, zero entries and a retriable transaction", async () => {
    expect(await grade(good.replace("amount bigint", "amount real"))).toEqual(["Money is exact (never floating point)"]);
    expect(await grade(good.replace(" CHECK (amount <> 0)", ""))).toEqual(["The database refuses a zero-amount entry"]);
    expect(await grade(good.replace("idempotency_key text NOT NULL UNIQUE", "idempotency_key text NOT NULL"))).toEqual([
      "A retried payment cannot post twice (idempotency key)",
    ]);
  });
  it("rejects a balance check that runs per statement or row immediately, and mutable entries", async () => {
    const immediate = good.replace("CREATE CONSTRAINT TRIGGER", "CREATE TRIGGER").replace("  DEFERRABLE INITIALLY DEFERRED\n", "");
    expect(await grade(immediate)).toEqual([BALANCE]);
    expect(await grade(good.replace("  DEFERRABLE INITIALLY DEFERRED\n", ""))).toEqual([BALANCE]);
    expect(await grade(good.replace("BEFORE UPDATE OR DELETE", "BEFORE UPDATE"))).toEqual(["Posted entries cannot be updated or deleted (trigger)"]);
  });
  it("the reference design really enforces balance per currency and immutability", async () => {
    await db.exec("CREATE SCHEMA led; SET search_path TO led");
    try {
      await db.exec(good);
      await db.exec("INSERT INTO accounts VALUES (1,'USD'),(2,'USD'),(3,'EUR')");
      const post = (id: number, lines: string) =>
        db.transaction(async (tx) => {
          await tx.exec(`INSERT INTO transactions (id, idempotency_key) VALUES (${id}, 'k${id}'); INSERT INTO entries VALUES ${lines}`);
        });
      await post(1, "(1,1,1,500),(2,1,2,-500)");
      await expect(post(2, "(3,2,1,500),(4,2,2,-400)")).rejects.toThrow(/does not balance/);
      await expect(post(3, "(5,3,1,500),(6,3,3,-500)")).rejects.toThrow(/does not balance/);
      await expect(db.exec("UPDATE entries SET amount = 1")).rejects.toThrow(/append-only/);
      await expect(db.exec("DELETE FROM entries")).rejects.toThrow(/append-only/);
      const n = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM entries");
      expect(n.rows[0].n).toBe(2);
    } finally {
      await db.exec("RESET search_path; DROP SCHEMA led CASCADE");
    }
  });
});

describe("multi-tenant SaaS", () => {
  const good = drill("saas").solution;
  const grade = async (ddl: string) => failed(await gradeSchema(db, ddl, spec("saas")));
  const PROJECTS_RLS = "projects are isolated by row-level security";
  const policy = /CREATE POLICY tenant_isolation ON projects\n[^;]*;/;
  it("rejects a global email key and single-column foreign keys", async () => {
    expect(await grade(good.replace("UNIQUE (tenant_id, email)", "UNIQUE (tenant_id, email),\n  UNIQUE (email)"))).toEqual([
      "An email is unique within a tenant, not across the product",
    ]);
    const loose = good
      .replace("PRIMARY KEY (tenant_id, id),\n  FOREIGN", "PRIMARY KEY (tenant_id, id),\n  UNIQUE (id),\n  FOREIGN")
      .replace("name text NOT NULL,\n  PRIMARY KEY (tenant_id, id)", "name text NOT NULL,\n  PRIMARY KEY (tenant_id, id),\n  UNIQUE (id)")
      .replace("FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id)", "FOREIGN KEY (project_id) REFERENCES projects (id)");
    expect(await grade(loose)).toEqual(["A task cannot sit in another tenant's project"]);
  });
  it("rejects row-level security that is off, not forced, without a policy or wide open", async () => {
    for (const bad of [
      good.replace("ALTER TABLE projects ENABLE ROW LEVEL SECURITY;", ""),
      good.replace("ALTER TABLE projects FORCE ROW LEVEL SECURITY;", ""),
      good.replace(policy, ""),
      good.replace(policy, "CREATE POLICY p ON projects USING (true);"),
      good.replace(policy, "CREATE POLICY p ON projects USING (tenant_id IS NOT NULL);"),
      good.replace(policy, "CREATE POLICY p ON projects USING (current_setting('app.tenant_id') <> '');"),
      `${good}\nCREATE POLICY oops ON projects FOR SELECT USING (true);`,
    ])
      expect(await grade(bad)).toEqual([PROJECTS_RLS]);
  });
  it("the reference design really isolates tenants, even for the table owner", async () => {
    await db.exec("BEGIN");
    try {
      await db.exec(good);
      await db.exec(`INSERT INTO tenants VALUES (1,'a'),(2,'b');
        INSERT INTO users VALUES (1,1,'x@y.z'),(2,2,'x@y.z'); INSERT INTO projects VALUES (1,10,'one'),(2,20,'two')`);
      await db.exec("SAVEPOINT s");
      await expect(db.exec("INSERT INTO tasks VALUES (1,1,20,NULL,'cross')")).rejects.toThrow(/foreign key/);
      await db.exec("ROLLBACK TO SAVEPOINT s");
      await db.exec("CREATE ROLE saas_app; GRANT CREATE, USAGE ON SCHEMA public TO saas_app; ALTER TABLE projects OWNER TO saas_app");
      await db.exec("SET LOCAL ROLE saas_app; SET LOCAL app.tenant_id = '1'");
      const seen = await db.query<{ name: string }>("SELECT name FROM projects");
      expect(seen.rows.map((r) => r.name)).toEqual(["one"]);
      await expect(db.exec("INSERT INTO projects VALUES (2,21,'sneaky')")).rejects.toThrow(/row-level security/);
    } finally {
      await db.exec("ROLLBACK");
    }
  });
});

describe("analytics events", () => {
  const good = drill("analytics").solution;
  const grade = async (ddl: string) => failed(await gradeSchema(db, ddl, spec("analytics")));
  const unpartitioned = good.replace(" PARTITION BY RANGE (occurred_at)", "").replace(/CREATE TABLE events_2027_01[^;]*;/, "");
  it("rejects an unpartitioned table, a parent with no partition and a naive timestamp", async () => {
    expect(await grade(unpartitioned)).toEqual(["events is range-partitioned by event time", "At least one partition exists to receive rows"]);
    expect(await grade(good.replace(/CREATE TABLE events_2027_01[^;]*;/, ""))).toEqual(["At least one partition exists to receive rows"]);
    expect(await grade(unpartitioned.replace("occurred_at timestamptz", "occurred_at timestamp"))).toContain("Event time is an instant (timestamptz)");
  });
  it("PostgreSQL refuses a unique key on a partitioned table that omits the partition key", async () => {
    const g = await gradeSchema(db, good.replace("PRIMARY KEY (project_id, event_id, occurred_at)", "PRIMARY KEY (project_id, event_id)"), spec("analytics"));
    expect(g.error).toMatch(/partition/);
  });
  it("the reference design stores a resend once, prunes to one month and refuses rows with no partition", async () => {
    await db.exec("BEGIN");
    try {
      await db.exec(good);
      await db.exec("CREATE TABLE events_2027_02 PARTITION OF events FOR VALUES FROM ('2027-02-01 00:00+00') TO ('2027-03-01 00:00+00')");
      const insert = `INSERT INTO events (project_id, event_id, name, occurred_at)
        VALUES (1, '00000000-0000-0000-0000-000000000001', 'click', '2027-01-05 10:00+00') ON CONFLICT DO NOTHING`;
      expect((await db.query(insert)).affectedRows).toBe(1);
      expect((await db.query(insert)).affectedRows).toBe(0);
      const plan = await db.query<{ "QUERY PLAN": string }>(
        "EXPLAIN SELECT * FROM events WHERE project_id = 1 AND occurred_at >= '2027-02-02 00:00+00' AND occurred_at < '2027-02-03 00:00+00'",
      );
      const text = plan.rows.map((r) => r["QUERY PLAN"]).join("\n");
      expect(text).toContain("events_2027_02");
      expect(text).not.toContain("events_2027_01");
      await expect(db.exec(insert.replace("2027-01-05", "2027-06-05"))).rejects.toThrow(/no partition/);
    } finally {
      await db.exec("ROLLBACK");
    }
  });
});

describe("social feed", () => {
  const good = drill("social_feed").solution;
  const grade = async (ddl: string) => failed(await gradeSchema(db, ddl, spec("social_feed")));
  const without = (piece: string, to = "") => {
    expect(good).toContain(piece);
    return good.replace(piece, to);
  };

  it.each([
    [",\n  CHECK (follower_id <> followee_id)", "", "Nobody can follow themselves"],
    ["CREATE INDEX follows_followee_idx ON follows (followee_id, follower_id);", "", "Fan-out: find an author's followers by an index led by the followee"],
    [",\n  follower_count bigint NOT NULL DEFAULT 0", "", "Every user is marked for push or pull (follower count or a flag)"],
    ["ON posts (author_id, created_at)", "ON posts (author_id)", "An author's posts by time: the profile page and the pull side of the feed"],
    ["post_id uuid NOT NULL REFERENCES posts(id),\n  created_at", "post_id uuid NOT NULL,\n  created_at", "feed rows point at real posts"],
    ["created_at timestamptz NOT NULL,\n  PRIMARY KEY (user_id, post_id)", "created_at timestamptz NOT NULL", "Re-running a fan-out cannot show a post twice"],
    ["CREATE INDEX feed_items_page_idx ON feed_items (user_id, created_at, post_id);", "", "Reading a feed page: an index on (reader, post time)"],
    ["CREATE INDEX likes_post_idx ON likes (post_id);", "", "Who liked this post: an index led by the post"],
    ["like_count bigint", "like_count real", "The like count is an integer or numeric"],
  ])("fails a design without %s", async (piece, to, label) => {
    expect(await grade(without(piece, to))).toEqual([label]);
  });

  it("fails a likes table that lets one user like a post twice", async () => {
    const bad = without("post_id uuid NOT NULL REFERENCES posts(id),\n  PRIMARY KEY (user_id, post_id)\n);\nCREATE INDEX likes", "post_id uuid NOT NULL REFERENCES posts(id)\n);\nCREATE INDEX likes");
    expect(await grade(bad)).toEqual(["A user likes a post at most once"]);
  });

  it("probes the self-follow rule on uuid user ids too", async () => {
    const uuids = good.replace(/\b(id|follower_id|followee_id|author_id|user_id) bigint/g, "$1 uuid");
    expect(await grade(uuids)).toEqual([]);
  });

  it("serves a retried fan-out once and pages the feed by keyset", async () => {
    await db.exec("BEGIN; CREATE SCHEMA feed_t; SET LOCAL search_path TO feed_t");
    try {
      await db.exec(good);
      await db.exec(`
        INSERT INTO users (id, handle) VALUES (1, 'reader'), (2, 'author');
        INSERT INTO follows VALUES (1, 2);
        INSERT INTO posts (id, author_id, body, created_at)
          SELECT ('00000000-0000-0000-0000-' || lpad((10 - n)::text, 12, '0'))::uuid, 2, 'p' || n,
                 timestamptz '2027-01-01 00:00+00' + n * interval '1 minute'
          FROM generate_series(1, 5) AS n;`);
      const fanOut = `INSERT INTO feed_items
        SELECT f.follower_id, p.id, p.created_at FROM posts p JOIN follows f ON f.followee_id = p.author_id
        ON CONFLICT DO NOTHING`;
      await db.exec(fanOut);
      await db.exec(fanOut);
      const page = (after: string) =>
        db.query<{ body: string; created_at: Date; post_id: string }>(
          `SELECT p.body, i.created_at, i.post_id FROM feed_items i JOIN posts p ON p.id = i.post_id
           WHERE i.user_id = 1 ${after} ORDER BY i.created_at DESC, i.post_id DESC LIMIT 2`,
        );
      const first = (await page("")).rows;
      expect(first.map((r) => r.body)).toEqual(["p5", "p4"]);
      const last = first[1];
      const next = await page(`AND (i.created_at, i.post_id) < ('${last.created_at.toISOString()}', '${last.post_id}')`);
      expect(next.rows.map((r) => r.body)).toEqual(["p3", "p2"]);
      await expect(db.exec("INSERT INTO follows VALUES (1, 1)")).rejects.toThrow(/check/);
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
