import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { CASE_STUDIES } from "@/content/cases/caseStudies";
import { gradeCase, parseEstimate, rememberSolved } from "@/lib/cases";
import { Column, closeTo, dataBytes, indexBytes, rowWritesPerSecond, rowsPerPage, tableBytes } from "@/lib/dbms/capacity";

let db: PGlite;
beforeAll(async () => {
  db = await PGlite.create();
});

const N = 50_000;
const size = async (rel: string) =>
  (await db.query<{ n: number }>(`SELECT pg_relation_size('${rel}')::float8 AS n`)).rows[0].n;

describe("capacity solver against real PostgreSQL relation sizes", () => {
  const links: Column[] = [
    { name: "code", type: "text", bytes: 7 },
    { name: "url", type: "text", bytes: 100 },
    { name: "created_at", type: "timestamptz" },
  ];
  const messages: Column[] = [
    { name: "conversation_id", type: "bigint" },
    { name: "message_id", type: "bigint" },
    { name: "sender_id", type: "bigint" },
    { name: "client_msg_id", type: "uuid" },
    { name: "sent_at", type: "timestamptz" },
    { name: "body", type: "text", bytes: 100 },
  ];

  it("lays out columns with alignment", () => {
    expect(dataBytes(links)).toBe(120);
    expect(rowsPerPage(links)).toBe(55);
    expect(dataBytes(messages)).toBe(149);
    expect(rowsPerPage(messages)).toBe(45);
    expect(dataBytes([{ name: "a", type: "int" }, { name: "b", type: "text", bytes: 200 }])).toBe(208);
  });

  it("predicts the link table and its index when keys only grow", async () => {
    await db.exec(`CREATE TABLE links (code text NOT NULL, url text NOT NULL, created_at timestamptz NOT NULL);
      INSERT INTO links SELECT lpad(g::text, 7, '0'), repeat('u', 100), now() FROM generate_series(1, ${N}) g;
      CREATE UNIQUE INDEX links_code ON links (code);`);
    expect(await size("links")).toBe(tableBytes(N, links));
    expect(closeTo(await size("links_code"), indexBytes(N, [links[0]], 0.9), 0.05)).toBe(true);
  });

  it("predicts random-order inserts at about 70% full", async () => {
    await db.exec(`CREATE TABLE rnd (code text NOT NULL); CREATE UNIQUE INDEX rnd_code ON rnd (code);
      INSERT INTO rnd SELECT lpad(g::text, 7, '0') FROM generate_series(1, ${N}) g ORDER BY md5(g::text);`);
    // Real fill after random inserts swings with the row count (about 65% to 80%), hence the wider band.
    expect(closeTo(await size("rnd_code"), indexBytes(N, [links[0]], 0.7), 0.15)).toBe(true);
  });

  it("predicts the message table and its composite indexes", async () => {
    await db.exec(`CREATE TABLE m (conversation_id bigint, message_id bigint, sender_id bigint, client_msg_id uuid, sent_at timestamptz, body text);
      INSERT INTO m SELECT g / 100, g, 1, md5(g::text)::uuid, now(), repeat('b', 100) FROM generate_series(1, ${N}) g;
      CREATE UNIQUE INDEX m_pk ON m (conversation_id, message_id);
      CREATE UNIQUE INDEX m_dedupe ON m (conversation_id, client_msg_id);`);
    expect(await size("m")).toBe(tableBytes(N, messages));
    expect(closeTo(await size("m_pk"), indexBytes(N, [messages[0], messages[1]], 0.9), 0.05)).toBe(true);
    expect(closeTo(await size("m_dedupe"), indexBytes(N, [messages[0], messages[3]], 0.9), 0.05)).toBe(true);
  });

  const positions: Column[] = [
    { name: "driver_id", type: "bigint" },
    { name: "cell", type: "bigint" },
    { name: "lat", type: "float8" },
    { name: "lon", type: "float8" },
    { name: "updated_at", type: "timestamptz" },
  ];

  it("predicts a double precision table with a lowered fillfactor, and a two-bigint feed table", async () => {
    await db.exec(`CREATE TABLE pos (driver_id bigint PRIMARY KEY, cell bigint, lat float8, lon float8, updated_at timestamptz) WITH (fillfactor = 70);
      INSERT INTO pos SELECT g, g / 50, 12.9, 77.5, now() FROM generate_series(1, ${N}) g;
      CREATE INDEX pos_cell ON pos (cell);
      CREATE TABLE feed_items (reader_id bigint, post_id bigint);
      INSERT INTO feed_items SELECT g % 100, g FROM generate_series(1, ${N}) g;`);
    expect(rowsPerPage(positions, 0.7)).toBe(83);
    expect(await size("pos")).toBe(tableBytes(N, positions, 0.7));
    expect(await size("feed_items")).toBe(tableBytes(N, [positions[0], positions[1]]));
  });

  it("predicts the ledger entry and analytics event tables", async () => {
    await db.exec(`CREATE TABLE le (entry_id bigint, transfer_id bigint, account_id bigint, amount_minor bigint, created_at timestamptz, currency text);
      INSERT INTO le SELECT g, g, g, -500, now(), 'INR' FROM generate_series(1, ${N}) g;
      CREATE TABLE ev (event_id uuid, source_id bigint, at timestamptz, name text, props jsonb);
      INSERT INTO ev SELECT md5(g::text)::uuid, 1, now(), repeat('n', 20), jsonb_build_object('k', repeat('v', 187)) FROM generate_series(1, ${N}) g;`);
    const entries: Column[] = [
      ...["entry_id", "transfer_id", "account_id", "amount_minor"].map((name) => ({ name, type: "bigint" as const })),
      { name: "created_at", type: "timestamptz" },
      { name: "currency", type: "text", bytes: 3 },
    ];
    const events: Column[] = [
      { name: "event_id", type: "uuid" },
      { name: "source_id", type: "bigint" },
      { name: "at", type: "timestamptz" },
      { name: "name", type: "text", bytes: 20 },
      { name: "props", type: "text", bytes: 200 },
    ];
    const stored = await db.query<{ n: number }>("SELECT pg_column_size(props)::int AS n FROM ev LIMIT 1");
    expect(stored.rows[0].n).toBe(204); // 200 bytes of value and a 4-byte header
    expect(await size("le")).toBe(tableBytes(N, entries));
    expect(await size("ev")).toBe(tableBytes(N, events));
  });

  /**
   * HOT and all updates made by one statement, then rolled back. The counters
   * can still hold earlier, unflushed work of this session, so take the difference.
   */
  const hotUpdates = async (sql: string, setup = "") => {
    const read = async () =>
      (await db.query<{ hot: number; all: number }>(
        "SELECT pg_stat_get_xact_tuples_hot_updated('pos'::regclass)::int AS hot, pg_stat_get_xact_tuples_updated('pos'::regclass)::int AS all",
      )).rows[0];
    await db.exec(`BEGIN; ${setup}`);
    const before = await read();
    await db.exec(sql);
    const after = await read();
    await db.exec("ROLLBACK");
    return { hot: after.hot - before.hot, all: after.all - before.all };
  };

  it("backs the driver case: updates are HOT only while no indexed value changes", async () => {
    const move = "UPDATE pos SET lat = lat + 0.001, updated_at = now() WHERE driver_id % 10 = 0";
    expect(await hotUpdates(move)).toEqual({ hot: N / 10, all: N / 10 });
    expect(await hotUpdates("UPDATE pos SET cell = cell + 1 WHERE driver_id % 10 = 0")).toEqual({ hot: 0, all: N / 10 });
    expect(await hotUpdates(move, "CREATE INDEX pos_point ON pos USING gist (point(lon, lat));")).toEqual({ hot: 0, all: N / 10 });
  });
});

describe("flash sale and leaderboard claims on PGlite", () => {
  const one = async <T>(sql: string) => (await db.query<T>(sql)).rows;
  const hot = async (sql: string, table: string) => {
    const read = async () =>
      (await one<{ n: number }>(`SELECT pg_stat_get_xact_tuples_hot_updated('${table}'::regclass)::int AS n`))[0].n;
    await db.exec("BEGIN");
    const before = await read();
    await db.exec(sql);
    const n = (await read()) - before;
    await db.exec("ROLLBACK");
    return n;
  };

  it("takes one unit per customer and never goes below zero", async () => {
    await db.exec(`CREATE TABLE stock (product_id bigint, bucket int, available int NOT NULL CHECK (available >= 0), PRIMARY KEY (product_id, bucket)) WITH (fillfactor = 50);
      CREATE TABLE holds (product_id bigint, bucket int, customer_id bigint, expires_at timestamptz, UNIQUE (product_id, bucket, customer_id));
      INSERT INTO stock VALUES (1, 0, 1);`);
    const reserve = async (customer: number) => {
      await db.exec("BEGIN");
      const held = await one(`INSERT INTO holds VALUES (1, 0, ${customer}, now()) ON CONFLICT DO NOTHING RETURNING 1`);
      const taken = held.length
        ? await one("UPDATE stock SET available = available - 1 WHERE product_id = 1 AND bucket = 0 AND available > 0 RETURNING 1")
        : [];
      await db.exec(taken.length ? "COMMIT" : "ROLLBACK");
      return taken.length === 1;
    };
    expect(await reserve(7)).toBe(true);
    expect(await reserve(7)).toBe(false); // the same customer again
    expect(await reserve(8)).toBe(false); // sold out
    expect(await one("SELECT available FROM stock")).toEqual([{ available: 0 }]);
    expect(await one("SELECT customer_id::int AS c FROM holds")).toEqual([{ c: 7 }]);
  });

  it("loses HOT updates once the changing column is indexed", async () => {
    await db.exec("UPDATE stock SET available = 100");
    expect(await hot("UPDATE stock SET available = available - 1", "stock")).toBe(1);
    await db.exec("CREATE INDEX stock_available ON stock (available)");
    expect(await hot("UPDATE stock SET available = available - 1", "stock")).toBe(0);
  });

  const scores: Column[] = [
    { name: "season_id", type: "int" },
    { name: "player_id", type: "bigint" },
    { name: "score", type: "bigint" },
    { name: "updated_at", type: "timestamptz" },
  ];

  it("sizes the score table and both indexes, and reads the top 100 without sorting", async () => {
    await db.exec(`CREATE TABLE scores (season_id int, player_id bigint, score bigint, updated_at timestamptz, PRIMARY KEY (season_id, player_id));
      INSERT INTO scores SELECT 1, g, g % 1000, now() FROM generate_series(1, ${N}) g;
      REINDEX TABLE scores;
      CREATE INDEX scores_rank ON scores (season_id, score DESC, player_id);
      ANALYZE scores;`);
    expect(await size("scores")).toBe(tableBytes(N, scores));
    expect(closeTo(await size("scores_pkey"), indexBytes(N, [scores[0], scores[1]], 0.9), 0.05)).toBe(true);
    expect(closeTo(await size("scores_rank"), indexBytes(N, [scores[0], scores[2], scores[1]], 0.9), 0.05)).toBe(true);
    const plan = JSON.stringify(await one("EXPLAIN (FORMAT JSON) SELECT player_id FROM scores WHERE season_id = 1 ORDER BY score DESC, player_id LIMIT 100"));
    expect(plan).toContain("scores_rank");
    expect(plan).not.toContain("Sort");
    expect(await hot("UPDATE scores SET score = score + 1 WHERE player_id <= 100", "scores")).toBe(0);
  });

  it("adds a resent match report only once", async () => {
    await db.exec("CREATE TABLE results (match_id bigint, player_id bigint, points int, PRIMARY KEY (match_id, player_id))");
    const report = `WITH fresh AS (INSERT INTO results VALUES (9, 1, 30) ON CONFLICT DO NOTHING RETURNING player_id, points)
      INSERT INTO scores AS s SELECT 2, player_id, points, now() FROM fresh
      ON CONFLICT (season_id, player_id) DO UPDATE SET score = s.score + EXCLUDED.score`;
    await db.exec(report);
    await db.exec(report);
    expect(await one("SELECT score::int AS score FROM scores WHERE season_id = 2")).toEqual([{ score: 30 }]);
  });
});

describe("case studies", () => {
  const study = (id: string) => CASE_STUDIES.find((c) => c.id === id)!;
  const expected = (id: string, e: string) => study(id).estimates.find((x) => x.id === e)!.expected;

  it("computes the hand-worked numbers", () => {
    expect(expected("shortener", "writes")).toBeCloseTo(115.74, 1);
    expect(expected("shortener", "reads")).toBeCloseTo(34_722, 0);
    expect(expected("shortener", "rows")).toBeCloseTo(18.25, 5);
    expect(closeTo(expected("shortener", "size"), 3.2, 0.05)).toBe(true);
    expect(expected("chat", "writes")).toBeCloseTo(23_148, 0);
    expect(expected("chat", "reads")).toBeCloseTo(173_611, 0);
    expect(expected("chat", "rows")).toBe(730);
    expect(closeTo(expected("chat", "size"), 200, 0.05)).toBe(true);
    expect(closeTo(expected("chat", "nodes"), 101, 0.05)).toBe(true);
    expect(expected("feed", "writes")).toBeCloseTo(578.7, 0);
    expect(expected("feed", "fanout")).toBeCloseTo(115_741, 0);
    expect(expected("feed", "reads")).toBeCloseTo(34_722, 0);
    expect(expected("feed", "rows")).toBe(50);
    expect(closeTo(expected("feed", "size"), 4.23, 0.02)).toBe(true);
    expect(expected("drivers", "writes")).toBe(250_000);
    expect(closeTo(expected("drivers", "live"), 98.7, 0.02)).toBe(true);
    expect(expected("drivers", "daily")).toBeCloseTo(8.64, 5);
    expect(closeTo(expected("drivers", "size"), 3.64, 0.02)).toBe(true);
    expect(expected("ledger", "writes")).toBeCloseTo(115.74, 1);
    expect(expected("ledger", "peak")).toBeCloseTo(694.4, 0);
    expect(expected("ledger", "rows")).toBeCloseTo(51.1, 5);
    expect(closeTo(expected("ledger", "size"), 7.1, 0.02)).toBe(true);
    expect(expected("events", "writes")).toBeCloseTo(69_444, 0);
    expect(closeTo(expected("events", "daily"), 0.607, 0.02)).toBe(true);
    expect(closeTo(expected("events", "size"), 54.6, 0.02)).toBe(true);
    expect(expected("events", "rollup")).toBe(12);
  });

  it("computes the flash sale and leaderboard numbers", () => {
    expect(CASE_STUDIES).toHaveLength(8);
    expect(rowWritesPerSecond(4)).toBe(250);
    expect(expected("flashsale", "writes")).toBe(100_000);
    expect(expected("flashsale", "rowrate")).toBe(250);
    expect(expected("flashsale", "drain")).toBe(40);
    expect(expected("flashsale", "buckets")).toBe(20);
    expect(expected("leaderboard", "writes")).toBeCloseTo(3472, 0);
    expect(expected("leaderboard", "reads")).toBeCloseTo(1736, 0);
    expect(expected("leaderboard", "counted")).toBe(10);
    // 20 M rows: 136 per page = 1.205 GB; indexes 0.813 GB and 1.044 GB
    expect(closeTo(expected("leaderboard", "size"), 3.06, 0.01)).toBe(true);
  });

  it("remembers a case only on full marks, and only once", () => {
    expect(rememberSolved([], "chat", { score: 8, total: 9 })).toEqual([]);
    expect(rememberSolved([], "chat", { score: 9, total: 9 })).toEqual(["chat"]);
    expect(rememberSolved(["chat"], "chat", { score: 9, total: 9 })).toEqual(["chat"]);
  });

  it("has four decisions per case, one best choice each, not always in the same place", () => {
    const places = new Set<number>();
    for (const c of CASE_STUDIES) {
      expect(c.decisions.map((d) => d.id)).toEqual(["partition", "indexes", "read", "write"]);
      for (const d of c.decisions) {
        expect(d.choices.filter((x) => x.correct)).toHaveLength(1);
        for (const x of d.choices) expect(x.why.length).toBeGreaterThan(40);
        places.add(d.choices.findIndex((x) => x.correct));
      }
    }
    expect(places.size).toBe(3);
  });

  it.each(CASE_STUDIES.map((c) => c.id))("%s: full marks for the best design and rounded numbers, none for blanks", (id) => {
    const c = study(id);
    const picks = Object.fromEntries(c.decisions.map((d) => [d.id, d.choices.findIndex((x) => x.correct)]));
    const numbers = Object.fromEntries(c.estimates.map((e) => [e.id, String(Number(e.expected.toPrecision(2)))]));
    const g = gradeCase(c, { picks, numbers });
    expect(g.score).toBe(g.total);
    expect(gradeCase(c, { picks: {}, numbers: {} }).score).toBe(0);
  });

  it("fails the usual sizing slips", () => {
    const c = study("chat");
    const g = gradeCase(c, {
      picks: {},
      // average instead of peak; the table without its indexes
      numbers: { reads: "57,870", size: "133" },
    });
    expect(g.estimates).toMatchObject({ reads: false, size: false });
  });

  it("parses typed numbers", () => {
    expect(parseEstimate("34,700")).toBe(34700);
    expect(parseEstimate(" 3.2 ")).toBe(3.2);
    expect(parseEstimate("3e4")).toBeNaN();
    expect(parseEstimate("-5")).toBeNaN();
    expect(parseEstimate(undefined)).toBeNaN();
  });
});
