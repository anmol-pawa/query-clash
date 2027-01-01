# Query Clash roadmap

The routine (daily since 2026-10-28) works top to bottom: take the first unchecked box. Split big items into sub-boxes when you start them.

## A. Creature-battler art overhaul (original, Pokémon-*style*)

- [x] A1. Pixel-sprite system: define sprites as palette + character-grid strings in code (e.g. 64×64), render them to Pixi textures with nearest-neighbour scaling, and support a 2–4 frame idle animation. Include a unit test that every sprite map is rectangular and uses only palette keys.
- [x] A2. Redraw the player as a creature trainer team. The player owns a starter creature (an original "data sprite" monster). Redraw the 10 bosses as original pixel monsters, keeping each one's theme (null ghost, chain golem, block golem, ice wraith, reaper, clockwork knight, forge giant, wind spirit, hydra, eye core).
  - [x] A2a. BYTEBAT back sprite plus hurt/faint animations; NULLOTH (null ghost) as the first 96×96 boss with idle/attack/hurt/faint.
  - [x] A2b. Bosses 2–4: chain golem (Joinmaster), block golem (Aggregon), ice wraith — 96×96, idle/attack/hurt/faint.
  - [x] A2c. Bosses 5–7: reaper, clockwork knight, forge giant.
  - [x] A2d. Bosses 8–10: wind spirit, hydra, eye core.
  - [x] A2e. Map each `BossId` to its sprite (`subzero` → `frostnest`; the starter to BYTEBAT) in a lookup with a test that every boss has one; add evolve frames for BYTEBAT.
- [x] A3. GBA-style battle layout: foe front-sprite top-right on an elliptical platform, player back-sprite bottom-left, HP boxes with name / Lv / HP bar / XP bar, and a bottom text box that types out messages ("Wild NULLOTH appeared!", "BYTEBAT used JOIN CHAIN! It's super effective!"). Keep the existing spell effects, restyled to suit pixel art.
  - [x] A3a. Battle stage uses the pixel creatures: foe front sprite top-right and BYTEBAT's back sprite bottom-left, each on a grassy stone platform, sliding in at battle start; attack/hurt/faint frames drive the existing spell and counter effects.
  - [x] A3b. Handheld-style HP boxes (name / Lv / HP bar / XP bar) replacing the "Data Mage" header bars, foe box top-left and player box bottom-right of the stage.
  - [x] A3c. Bottom text box that types out battle messages ("Wild NULLOTH appeared!", "BYTEBAT used JOIN CHAIN!"; "It's super effective!" arrives with A4).
  - [x] A3d. Restyle the spell and counter effects for pixel art: sprite-based projectiles, impact sparks, beams and slashes with frame animation (particles only as extras).
    - [x] A3d1. Pixel FX sprite library (orb, impact spark, slash, shock ring, tileable beam; 4 frames each, colour ramp from the spell colour) and the shared helpers (projectile, beam, slash, ring, impact spark on every hit) drawn with it; shown in /dev/sprites.
    - [x] A3d2. Bespoke pixel art for the spells that still draw vector shapes.
      - [x] A3d2a. Chain links, meteor, summon minions, shield dome, bricks and lance.
      - [x] A3d2b. Portals (mirror), join frame (blade), surge wave and vortex (storm bolts go with the pixel lightning in A3d3).
    - [x] A3d3. Bespoke pixel art for the boss counters (gear, wind blades, breath, quake rocks, ice shards) and a pixel lightning bolt.
      - [x] A3d3a. Gear (Transactor), wind blades (Galeframe) and ice shards (Frostnest).
      - [x] A3d3b. Breath (Recursa), quake rocks (Schemaforge) and a pixel lightning bolt (storm spell).
- [x] A4. Types and effectiveness: give SQL concept types (Filter, Join, Aggregate, Window, Recursive, Transaction, Schema, Index…) a type chart against boss types. Show "super effective" / "not very effective" and fold the multiplier into damage. Add tests for the chart.
- [x] A5. Collection: defeated bosses can be "captured" into a party/box screen (Querydex) with stats, and the starter evolves at chapter milestones (an evolution animation). Saved in localStorage.
  - [x] A5a. Querydex: a campaign win captures the boss (saved with date and win count; old saves migrate from chapter stars), a `/querydex` party + box screen with animated sprites, silhouettes for unmet bosses, and a stats card (No., type, Lv, HP, wins, stars, weaknesses/resists), plus a capture note on the victory card.
  - [x] A5b. Starter evolution: BYTEBAT evolves at chapter milestones (e.g. after chapters 3 and 7) with a white-silhouette morph animation on the victory screen; the evolved form shows in battle, the HP box and the Querydex party.
    - [x] A5b1. KILOBAT (BYTEBAT's first evolution) front + back sprites with idle/attack/hurt/faint/evolve, the `STARTER_LINE` and a staged `starterSprite`, and the pure `starterStage` / `evolvedBy` milestone logic (after chapters 3 and 7), with tests.
    - [x] A5b2. Wire the stage in: the evolved form in battle (back sprite, HP box name), the Querydex party panel and the main menu; an evolution scene on the victory card when a capture evolves the starter (BYTEBAT's evolve frames morphing into KILOBAT, then "BYTEBAT evolved into KILOBAT!").
    - [x] A5b3. The final form (after chapter 7): a third original 64×64 front + back sprite with all animations, added to `STARTER_LINE`.
- [x] A6. Pixel UI pass: pixel font (an OFL font via next/font, e.g. Press Start 2P / Pixelify Sans), menus restyled as handheld-console menus, and transitions (screen wipe on battle start). Must stay readable and touch-friendly on iPhone.
  - [x] A6a. Pixel font (Tiny5, OFL, via next/font) for every display face and the Pixi stage text; the UI kit (buttons, modals, chips, HP bars, dialect toggle, panels) restyled as handheld-console windows with hard outlines and press ledges; the main menu as a handheld menu (pixel title, colour tabs, blinking ▸ cursor).
  - [x] A6b. Battle-start transition: a pixel screen wipe (e.g. diagonal block wipe or flash bands) into every battle (campaign, arena, versus), skipped under reduced motion.
  - [x] A6c. Restyle the remaining screens' bespoke menus (campaign map nodes, battle command bar and result tabs, codex and bestiary lists, victory/defeat cards) to the handheld style.
    - [x] A6c1. Campaign map as a pixel overworld: a generated pixel map (a biome per chapter, a road, a river with a bridge, trees/rocks/crystals, stone platforms, fog over locked chapters), boss sprites on the nodes (silhouettes when locked), the starter by the newest node, a blinking cursor, and the side panel's boss portrait.
    - [x] A6c2. Battle command bar and result tabs.
    - [x] A6c3. Codex and bestiary lists.
    - [x] A6c4. Victory/defeat cards.

## B. DBMS Interview mode (`/interview`)

A full DBMS curriculum for placement and system-design interviews, played as creature battles. Correct answer = your attack. Wrong answer = the foe's attack, plus an explanation.

- [x] B1. Engine: question types MCQ, multi-select, true/false, order-the-steps, numeric/short answer, and generated problems. Questions live in `content/interview/*.ts` with explanation, difficulty, tags and an "asked at" note (e.g. common in product-company interviews). Add the route, a topic picker and a battle wrapper that reuses the battle screen.
  - [x] B1a. Question engine: the question model and grading for every type (MCQ, multi-select, true/false, order, numeric, short answer), seeded generated problems, a deck builder, the topic list, and a first content file (DBMS fundamentals) with a test for every answer.
  - [x] B1b. `/interview` route with a handheld-style topic picker (per-topic progress, difficulty filter).
  - [x] B1c. Battle wrapper: the interview battle reuses the battle stage, HP boxes and text box; an answer panel per question type; correct = attack, wrong = the foe's attack plus the explanation.
- [x] B2. ER modelling and relational model: entities, weak entities, cardinality and participation, ER→relational mapping, keys (super/candidate/primary/foreign/composite), relational algebra (σ, π, ⋈, ÷) with small evaluable examples.
- [x] B3. Functional dependencies and normalization: an attribute-closure solver, candidate-key finder, minimal cover, and a normal-form classifier (1NF–BCNF, plus 4NF/5NF notes). Generated "find the keys / highest NF / decompose" problems, solver-checked against textbook examples. Cover lossless join and dependency preservation.
  - [x] B3a. FD solvers (closure, candidate keys, minimal cover, projection, NF classifier, binary and chase lossless tests, dependency preservation), fixed questions (FDs, Armstrong, keys, 1NF–BCNF, 4NF/5NF notes, lossless join, preservation) and generated closure / key-count / highest-NF / lossless / preservation problems.
  - [x] B3b. Decomposition: BCNF decomposition and 3NF synthesis algorithms with generated "decompose this" problems (pick the right decomposition), checked lossless (chase) and, for 3NF, dependency-preserving.
- [x] B4. Transactions: ACID, schedules, conflict/view serializability (precedence-graph builder with drawn graph), recoverable/cascadeless/strict schedules, and isolation anomalies (dirty read, non-repeatable read, phantom, lost update, write skew) per isolation level.
  - [x] B4a. Schedule solvers (conflicts, precedence graph, topological serial orders, view equivalence, reads-from, strict/cascadeless/recoverable classification), fixed questions (ACID, states, conflicts, conflict vs view serializability, recoverability, cascading rollback, isolation anomalies and levels, PostgreSQL/Oracle specifics) and generated serial-order / edge-count / conflict-serializable / recoverability / view-serializable problems.
  - [x] B4b. A drawn precedence graph (pixel SVG) under schedule prompts and in explanations, plus generated isolation-level anomaly problems ("which anomaly does this interleaving show, and which lowest level prevents it?").
- [x] B5. Concurrency control and recovery: 2PL/strict 2PL, lock compatibility, deadlock detection and prevention (wait-die, wound-wait), timestamp ordering, MVCC, WAL, undo/redo, checkpoints, ARIES overview.
  - [x] B5a. Concurrency control: lock compatibility (S/X and multiple granularity), the 2PL family (basic, strict, rigorous, conservative), wait-for graphs and deadlock detection, wait-die / wound-wait, timestamp ordering with Thomas' write rule, validation; generated "strongest locking protocol", "which transactions are deadlocked?" (drawn wait-for graph), "wait-die / wound-wait outcome" and "first rejected operation under timestamp ordering" problems.
  - [x] B5b. Recovery and MVCC: WAL, undo/redo logging, checkpoints, ARIES (analysis/redo/undo, LSNs, CLRs), MVCC snapshots and visibility, with generated "which transactions are redone/undone after this crash?" log problems.
    - [x] B5b1. Recovery: WAL, steal/force, immediate (undo/redo) and deferred (redo-only) logging, checkpoints, ARIES (analysis/redo/undo, LSNs, pageLSN, CLRs, fuzzy checkpoints), shadow paging; generated "which transactions are redone/undone?", "value after recovery", ARIES "where does redo start?" and "which transactions are losers?" problems.
    - [x] B5b2. MVCC: snapshots and visibility rules (PostgreSQL xmin/xmax, Oracle undo-based read consistency), snapshot isolation vs serializable, with generated "which row version does this transaction see?" problems.
- [x] B6. Storage and indexing: file organization, B-tree vs B+ tree (an interactive insert/split visualizer with generated "tree after inserting…" questions), hashing (static/extendible/linear), clustered vs non-clustered, covering indexes, cost of index lookups.
  - [x] B6a. B+ tree insert simulator (`lib/dbms/btree.ts`), 18 fixed storage and indexing questions (pages, B vs B+, splits, fan-out, clustered, covering, composite prefix, selectivity), generated "leaves / levels after inserting", "which keys are in the root?" and "levels from block/key/pointer sizes" problems.
  - [x] B6b. Hashing and the visualizer.
    - [x] B6b1. Hashing (static, extendible, linear) solvers, 9 fixed questions and generated problems.
    - [x] B6b2. An interactive insert/split B+ tree visualizer (type a key, watch the split), shown in the Storage battle's explanations or on a topic page.
- [x] B7. Query processing and optimization: join algorithms (nested loop, block nested loop, sort-merge, hash) with I/O-cost problems, selectivity, join ordering, reading EXPLAIN plans (linked to the SQL battles).
- [x] B8. Distributed and NoSQL: CAP/PACELC, replication, sharding/partitioning, consistency models, 2PC, document/key-value/column/graph stores, when to pick SQL vs NoSQL.
- [x] B9. (first slice: 14 questions, new "write the SQL" question kind graded on PGlite in both dialects; more questions can be added to `content/interview/sql.ts`) Classic interview SQL: the standard question bank (Nth highest salary, duplicates, running totals, gaps and islands, top-N per group, self-joins, pivots, date bucketing) as SQL battles running on PGlite, in both dialects.
- [x] B10. Spaced repetition: a Leitner box per question, a "daily interview drill" (10 mixed questions), a weak-topic report, and a mock interview (timed, 20 questions, scorecard).
  - [x] B10a. Leitner engine (`lib/leitner.ts`: five boxes, due days, daily drill builder, weak-topic stats), answers recorded from every interview battle, and a Daily drill + weak-topic panel on `/interview`.
  - [x] B10b. Mock interview: timed, 20 questions mixed across topics, no explanations until the end, a scorecard (per-topic breakdown, time, grade) saved to the save file.

## C. Polish

- [x] C1. Two more SQL chapters: indexing deep-dive and SQL anti-patterns (N+1, implicit conversions, `SELECT *`, `OR` defeating indexes).
  - [x] C1a. Chapter 11 "indexing deep-dive" missions (`content/chapters/part3.ts`: composite, expression, sorted, covering, redundant-index defense) and three codex entries, tested; not yet in `CHAPTERS`.
  - [x] C1b. Boss for chapter 11 (original 96×96 pixel monster with idle/attack/hurt/faint, type, biome, map node), then wire `INDEXING_MISSIONS` into a `Chapter`.
    - [x] C1b1. Boss art: ARBORIX (`scripts/art/arborix.mjs` → `game/sprites/creatures/arborix.ts`), a bark golem crowned with a B+ tree; registered in `SPRITES` and tested; the `/dev/sprites` Pixi previews now mount lazily (17 sprites exceeded the browser's WebGL context limit).
    - [x] C1b2. Wiring: add a `BossId` for it (`BOSS_SPRITE`, `BOSS_TYPE` = index, `BOSS_GLYPH`, the unused vector-rig `REGISTRY`), an 11th `BossAttackStyle` (new case in `game/render/attacks.ts`, since tests need distinct styles), an 11th overworld `MAP_NODES` / `BIOMES` entry, `Chapter` 11 in `CHAPTERS`, and fix the "10 bosses/chapters" assumptions in tests, Querydex, campaign page and save.
  - [x] C1c. Chapter 12 "SQL anti-patterns" missions (N+1 as a join, `SELECT *`, `OR` as `UNION`, implicit conversions, `NOT IN` with NULL), three new codex entries, tested, not yet in `CHAPTERS`.
  - [x] C1d. Boss for chapter 12 and its wiring (same checklist as C1b2: `BossId`, `BOSS_SPRITE`, `BOSS_TYPE`, `BOSS_GLYPH`, `REGISTRY`, a 12th attack style, `MAP_NODES`/`BIOMES`, `CHAPTERS`, the hard-coded `11` in `lib/save.ts` and `app/sandbox/page.tsx`, test counts).
    - [x] C1d1. Boss art: HYDRAX (`scripts/art/hydrax.mjs` → `game/sprites/creatures/hydrax.ts`), the N+1 hydra, registered in `SPRITES` and tested.
    - [x] C1d2. Wiring (checklist above).
- [x] C2. Daily challenge seeded by date, plus a streak counter (`lib/daily.ts`, panel on `/interview`; five questions from five topics, same for everyone each UTC day; a win extends the streak).
- [x] C3. Accessibility: keyboard navigation for every screen, ARIA live region for battle text, colour-blind-safe type colours.
  - [x] C3a. ARIA live region for battle text (`BattleTextBox`, whole message announced at once) and a distinct shape symbol on every type tag (`TYPE_INFO.symbol`, tested).
  - [x] C3b. Keyboard navigation: a global visible focus ring, Esc closes dialogs (`Modal` is now `role=dialog`), number / letter / T-F shortcuts for interview answer choices (map nodes and menu tiles were already focusable).
- [x] C4. Performance pass on mobile GPUs (texture atlases, fewer redraws), and a lighter first load (lazy-load PGlite after the menu).
  - [x] C4a. PGlite worker boots on browser idle (`warmupWhenIdle`) instead of during first paint, on the menu and campaign pages.
  - [x] C4b. Pixi battle stage: `antialias: false` for pixel art; moon + skyline rasterised once with `cacheAsTexture` (resolution 1); the scrolling floor lines are 12 pre-drawn Graphics whose y moves per frame, instead of clearing and re-stroking a Graphics every frame.

## D. Next ideas (added when A-C were all done)

- [x] D1. Spell-deck keyboard shortcuts in the campaign battle (1-4 to pick a spell), the item C3b skipped.
- [x] D2. Refresh `docs/bosses.png` (README screenshot) so it shows all twelve bosses.
- [x] D3. More interview questions per topic (aim for 30+ each), each with a test for its answer.
  - [x] D3a. Fundamentals (`basics`): 12 → 34 questions (`content/interview/basicsMore.ts`, keyed in `tests/interviewBasicsMore.test.ts`).
  - [x] D3b. Top the remaining topics up to 30+ static questions.
    - [x] D3b1. Recovery: 16 → 31 (`content/interview/recoveryMore.ts`, keyed in `tests/interviewRecoveryMore.test.ts`).
    - [x] D3b2. MVCC 19 → 31, ER 20 → 32, Query 22 → 33 (`content/interview/{mvccMore,erMore,queryMore}.ts`, keyed in `tests/interviewMoreTopics.test.ts`).
    - [x] D3b3a. Transactions 24 → 33, Distributed 24 → 32 (`content/interview/{transactionsMore,distributedMore}.ts`, keyed in `tests/interviewTxDistMore.test.ts`).
    - [x] D3b3b. Storage 26 → 36 (`content/interview/storageMore.ts`, keyed in `tests/interviewStorageMore.test.ts`).
    - [x] D3b3c. SQL bank: 14 → 30 (new entries in `content/interview/sql.ts`; the SQL test checks both dialects, plus known answers).
- [x] D4. A third dialect note set (MySQL differences) as codex-only entries (`content/codexMysql.ts`, keyed in `tests/codexMysql.test.ts`).
- [x] D5. SQL interview bank 30 -> 38: managers with 2+ reports, second order per customer, products with 3+ distinct buyers, orders with 3+ lines, status shares, top-2 products per category, first-to-last order span, above-average budgets (both dialects agree, known answers recomputed in `tests/interviewSql.test.ts`).
- [x] D6. Ideas for the next run: MySQL as a sandbox dialect; more art polish (battle backgrounds per biome check in `/dev/sprites`).
  - [x] D6a. "Codex ▸" links under interview explanations (battle and mock review) that open the matching entry in `/codex?entry=<id>` in study mode (`content/interview/codexLinks.ts`, `tests/codexLinks.test.ts`).
  - [x] D6b. Illustrated battle backdrops per biome (`game/render/scenery.ts`): sky bands, sun/moon, clouds/stars/ash, two ridge silhouettes, speckled ground and horizon props, one scene per chapter's boss; gallery in `/dev/sprites`, `tests/scenery.test.ts`.
  - [x] D6c. Scope decided: no MySQL engine runs in-browser (no WASM build is bundled) and a translation layer would teach wrong behaviour, so MySQL stays codex-only. The sandbox links to the MySQL Codex tab via `/codex?cat=MySQL` (preselects the tab, study mode on).

## E. Polish

- [x] E1. Scroll the Codex tab bar to the selected tab (deep links like `/codex?cat=MySQL` on phones).
- [x] E2. Ideas: more interview topics, evolve/faint frame polish.
  - [x] E2a. Concurrency 26 → 32 static questions (`content/interview/concurrencyMore.ts`, keyed in `tests/interviewConcurrencyMore.test.ts`).
  - [x] E2b. Evolve/faint polish: orbiting pixel sparkles in the evolution scene, flash + blink + dust on faint.
- [x] E3. Faint preview on `/dev/sprites`: a Faint button replays the in-battle faint (white flash, stepped blink, sink, fade) so it can be screenshot-checked.
- [x] F1. Normalization: 6 more static questions (`content/interview/normalizationMore.ts`, keyed and recomputed with the FD solvers in `tests/interviewNormalizationMore.test.ts`).
- [x] F2. Distributed: 6 more static questions (`content/interview/distributedMore2.ts`, keyed and recomputed in `tests/interviewDistributedMore2.test.ts`).
- [x] G1. Cost-estimate questions (`content/interview/costsMore.ts`): B+ tree levels, block nested-loop both orders, external sort passes, Grace hash join, hash index vs range; keyed and recomputed in `tests/interviewCostsMore.test.ts`.
- [x] H1. Schedule counting and locking details (`content/interview/schedulesMore.ts`): interleavings, serial orders, rigorous 2PL, upgrade deadlock, recoverable commit order, view vs conflict serializability; keyed in `tests/interviewSchedulesMore.test.ts`.
- [x] I1. Isolation levels and recovery basics (`content/interview/isolationMore.ts`): READ COMMITTED anomalies, phantoms at REPEATABLE READ, level phenomena, loser count, WAL flush rule, NO-FORCE; keyed in `tests/interviewIsolationMore.test.ts`.
- [x] J1. Keys and relational fine print (`content/interview/keysMore.ts`): superkey count, nullable FK, natural join without common attributes, minimum union size, weak entity key, M:N table count; keyed in `tests/interviewKeysMore.test.ts`.
- [x] K1. Query semantics (`content/interview/querySemanticsMore.ts`): NOT IN with NULL, COUNT(col), UNION size, LEFT JOIN + WHERE, LEFT JOIN row count, HAVING; keyed and recomputed in `tests/interviewQuerySemanticsMore.test.ts`.
- [x] L1. Storage fine print (`content/interview/storageFine.ts`): blocking factor, heap blocks, sparse index size, extendible-hash directory, one clustered index, leftmost-prefix rule; keyed and recomputed in `tests/interviewStorageFine.test.ts`.
- [x] M1. Oracle vs PostgreSQL dialect fine print (`content/interview/dialectsMore.ts`): empty string as NULL, transactional DDL, FETCH FIRST, sequences, NULL ordering, MINUS vs EXCEPT; keyed in `tests/interviewDialectsMore.test.ts`.
- [x] N1. Integrity-constraint fine print (`content/interview/constraintsMore.ts`): CHECK and UNIQUE with NULL, cascade count, FK targets, deferred constraints, empty cross join; keyed in `tests/interviewConstraintsMore.test.ts`.
- [x] O1. Locking fine print (`content/interview/lockingFine.ts`): S vs X conflict, deadlock cycle victims, timestamp-ordering write rule, intention-lock chain, NOWAIT, rollback dead tuples; keyed in `tests/interviewLockingFine.test.ts`.
- [x] P1. Relational algebra / ER mapping fine print (`content/interview/algebraFine.ts`): projection duplicates, division, product size, difference order, selection commuting, 1:N foreign-key side; keyed and recomputed in `tests/interviewAlgebraFine.test.ts`.
- [x] Q1. Transaction and recovery fine print (`content/interview/txFine.ts`): WAL durability, undo/redo from a checkpoint log, cascading rollback, strict 2PL, write skew, recoverable vs cascadeless; keyed and recomputed in `tests/interviewTxFine.test.ts`.
- [x] R1. Normalization fine print (`content/interview/normalizationFine.ts`): closure size, two-attribute BCNF, BCNF vs dependency preservation, lossless shared key, cyclic keys, partial dependency; keyed and recomputed in `tests/interviewNormalizationFine.test.ts`.
- [x] S1. Query optimizer fine print (`content/interview/optimizerFine.ts`): selectivity, covering index, selection pushdown, LIKE prefix, left-deep join orders, index nested-loop cost; keyed and recomputed in `tests/interviewOptimizerFine.test.ts`.
- [x] T1. Indexing fine print (`content/interview/indexFine.ts`): B+ tree fanout and occupancy, leaf chaining, dense secondary index, hash collisions, why wide nodes; keyed and recomputed in `tests/interviewIndexFine.test.ts`.
- [x] U1. MVCC fine print (`content/interview/mvccFine.ts`): instant rollback, vacuum survivors, tuple visibility, disjoint writers under SI, stable REPEATABLE READ count, where old versions live; keyed and recomputed in `tests/interviewMvccFine.test.ts`.
- [x] V1. Distributed fine print (`content/interview/distributedFine.ts`): R+W overlap, 2PC message count, hot range shard, consistent-hash removal, vector clocks, Lamport clock; keyed and recomputed in `tests/interviewDistributedFine.test.ts`.
- [x] W1. DBMS basics fine print (`content/interview/basicsFine.ts`): cell counts, UNIQUE with NULL, COUNT(DISTINCT), physical data independence, duplicate rows, INTERSECT; keyed and recomputed in `tests/interviewBasicsFine.test.ts`.
- [x] X1. ER modelling fine print (`content/interview/erFine.ts`): table counts for ER→relational, multivalued attributes, total participation, superkey counts, relationship-set bounds, 1:N tables; keyed and recomputed in `tests/interviewErFine.test.ts`.
- [x] Y1. Window and aggregate fine print (`content/interview/windowFine.ts`): DENSE_RANK, default window frame, AVG with NULL, GROUP BY row bound, WHERE vs HAVING, ROW_NUMBER ties; keyed and recomputed in `tests/interviewWindowFine.test.ts`.
- [x] Z1. Join fine print (`content/interview/joinFine.ts`): FULL OUTER JOIN size, NULL keys, self-join pairs, EXISTS vs JOIN, anti-join, foreign-key join size; keyed and recomputed in `tests/interviewJoinFine.test.ts`.
- [x] AA1. Subquery and set-operation fine print (`content/interview/subqueryFine.ts`): NOT IN with NULL, UNION vs UNION ALL, EXCEPT ALL, scalar subquery errors, empty aggregates, DISTINCT on pairs; keyed and recomputed in `tests/interviewSubqueryFine.test.ts`.
- [x] AB1. SQL fundamentals fine print (`content/interview/sqlFine.ts`): Oracle TRUNCATE rollback, plain views, row order without ORDER BY, LIMIT/OFFSET, COALESCE, logical clause order; keyed and recomputed in `tests/interviewSqlFine.test.ts`.
- [x] AC1. Transaction basics fine print (`content/interview/txBasicsFine.ts`): durability vs data-file writes, atomicity, serial orders, interleavings, SERIALIZABLE retries, conflict pairs; keyed and recomputed in `tests/interviewTxBasicsFine.test.ts`.
- [x] AD1. Recovery fine print (`content/interview/recoveryFine.ts`): commit durability, CLR counts, group commit, redo vs pageLSN, repeating history, checkpoint contents; keyed and recomputed in `tests/interviewRecoveryFine.test.ts`.
- [x] AE1. Buffer pool fine print (`content/interview/bufferFine.ts`): records per page, scan page counts, LRU hits, sequential flooding, dirty eviction, pin counts; keyed and recomputed in `tests/interviewBufferFine.test.ts`.
- [x] AF1. Query execution fine print (`content/interview/execFine.ts`): external sort runs and I/O, merge join with duplicate keys, hash join equality only, blocking operators, interesting orders; keyed and recomputed in `tests/interviewExecFine.test.ts`.
- [x] AG1. Schedule fine print (`content/interview/schedFine.ts`): timestamp-ordering write rule, Thomas write rule, recoverability, cascading aborts, deadlock cycles, what strict 2PL guarantees; keyed and recomputed in `tests/interviewSchedFine.test.ts`.
- [x] AH1. Isolation-level fine print (`content/interview/isolationFine.ts`): dirty-read level, PostgreSQL READ UNCOMMITTED and REPEATABLE READ, lost update, Oracle SERIALIZABLE write skew, no Oracle READ UNCOMMITTED; keyed and recomputed in `tests/interviewIsolationFine.test.ts`.
- [x] AI1. Engine internals fine print (`content/interview/engineFine.ts`): PostgreSQL TOAST, XID wraparound and HOT updates, Oracle snapshot-too-old and redo vs undo, page counts; keyed and recomputed in `tests/interviewEngineFine.test.ts`.
- [x] AJ1. B+ tree and hashing fine print (`content/interview/treeHashFine.ts`): leaf minimum, three-level capacity, leaf split, extendible directory size, hash index ranges, leaf chain; keyed and recomputed in `tests/interviewTreeHashFine.test.ts`.
- [x] AK1. NULL and set-operation fine print (`content/interview/nullSetFine.ts`): NULL = NULL, NOT IN with a NULL, COUNT(DISTINCT), UNION vs UNION ALL, INTERSECT with NULLs; keyed and recomputed in `tests/interviewNullSetFine.test.ts`.
- [x] AL1. Programmable-database fine print (`content/interview/programmableFine.ts`): materialized view staleness, trigger firing counts, updatable views, procedure vs function COMMIT, cursor position, WITH CHECK OPTION; keyed and recomputed in `tests/interviewProgrammableFine.test.ts`.

## F. FAANG SDE interview coverage (gap analysis, 2026-10-25)

Coverage today: theory is deep (about 600 questions across basics, ER, normalization, transactions, concurrency, storage, query, distributed). Thin or missing for FAANG-level SDE loops, which test (1) SQL coding rounds, (2) schema design, (3) performance diagnosis, (4) data-store choice and distributed-systems depth. Do these in order, one per run; each ends with keyed/recomputed tests and, for SQL, a PGlite-checked solution.

- [x] F1. (done: the classic missions already existed in `content/interview/sql.ts`; added hidden edge-case test data via `Mission.hidden`, graded in `lib/db/engine.ts`, with an expected-vs-yours diff in the failure reason, on 5 missions; naive wrong answers are tested to fail it.) SQL coding round: classic problems as playable missions (checked by running the player's query against PGlite): Nth highest salary, top-N per group, duplicates removal, running total, consecutive-days / gaps-and-islands, month-over-month growth, self-join managers, pivot with conditional aggregation. 3 per run, with a hidden-test dataset and an expected-result diff.
- [x] F2. (part 1 done: recursive CTE management chain, LAG sessionization into bursts, LATERAL top-2 orders; see `content/interview/sql.ts`, checked in `tests/interviewSql.test.ts`.)
- [x] F2b. SQL coding round, part 2: retention, percentiles, anti-join vs NOT EXISTS with NULL trap, date series (recursive CTE / generate_series).
- [x] F2c. (done: bill-of-materials explosion with `Mission.setup`, customer funnel, JSON fragile-shipments-per-hub with Oracle JSON_VALUE/JSON_EXISTS form.) Was: remaining F2 missions: bill of materials / graph reachability (needs a small setup table via `Mission.setup`), funnel queries, JSON operators (PostgreSQL) and Oracle equivalents.
- [x] F3. Schema design drills: "design the schema for Twitter / Uber / bookings / inventory / chat / URL shortener" as a build-the-tables mission graded by rules (keys, FKs, normalization, needed indexes, many-to-many handling), plus questions on soft deletes, audit tables, multi-tenancy, and ID choice (serial vs UUID vs ULID/snowflake).
  - [x] F3a. Question bank: soft deletes, audit tables, multi-tenancy, ID choice, and design-the-schema scenarios (follows, e-commerce, bookings, URL shortener) in `schemaDesignFine.ts`.
  - [x] F3b. (done: `lib/dbms/schemaDesign.ts` + specs in `content/interview/schemaScenarios.ts`, tests in `tests/schemaDesign.test.ts`.) Rule-based schema grader (`lib/dbms/schemaDesign.ts`): parse a player's CREATE TABLE set on PGlite's catalog and check PKs, FKs, junction tables, needed indexes, with unit tests on good and bad designs.
  - [x] F3c. Build-the-tables mission UI for 3 scenarios (follows, bookings, URL shortener) using the grader (`/interview/schema`).
- [x] F4. (done: 15 questions in `content/interview/explainPlans.ts`, new optional `plan` field rendered by `PlanBlock`.) Reading EXPLAIN / EXPLAIN ANALYZE: Seq Scan vs Index Scan vs Index Only vs Bitmap, nested loop vs hash vs merge, row-estimate misses, why an index is ignored (functions on columns, type casts, leading wildcard, low selectivity), composite index order, covering indexes, partial indexes. Questions with real plan text shown in the prompt.
- [x] F5. (done: 15 questions in `content/interview/scaleFine.ts`.) Pagination and query patterns at scale: OFFSET vs keyset pagination, N+1 queries, batching, bulk insert/upsert (ON CONFLICT / MERGE), count(*) cost, hot-row counters, top-K leaderboards.
- [x] F6. Transactions in application code: optimistic vs pessimistic locking, SELECT FOR UPDATE / SKIP LOCKED job queues, retry on serialization failure and deadlock, idempotency keys, double-spend and inventory-oversell scenarios, lost-update fixes, connection pooling (PgBouncer modes) and long-transaction hazards.
- [x] F7. Data-store choice and NoSQL: SQL vs document vs key-value vs wide-column vs graph vs time-series, LSM trees vs B-trees (memtable, SSTable, compaction, write amplification), Bloom filters, DynamoDB/Cassandra partition and sort keys, hot partitions, denormalization trade-offs, secondary index cost.
- [x] F8. (done: 15 questions in `content/interview/distributedDepth.ts`.) Distributed data depth: replication (sync/async, lag, read-your-writes, failover), leader election and Raft/Paxos basics, quorum math (extend V1), sharding strategies and rebalancing, cross-shard transactions, 2PC vs saga vs outbox pattern, CDC, exactly-once vs at-least-once, CAP/PACELC with concrete examples, consistency models (linearizable, sequential, causal, eventual).
- [x] F9. Caching and scale: cache-aside / write-through / write-behind, invalidation, stampede, TTLs, Redis data structures, read replicas, capacity estimation questions (QPS, storage per row, index size) with computed answers.
- [x] F10. (done: 16 questions in `content/interview/opsMigrations.ts`.) Operations and migrations: zero-downtime schema changes (expand/contract, backfills, adding NOT NULL / indexes concurrently), backups and PITR, vacuum/bloat, table partitioning, monitoring slow queries, locking during DDL.
- [x] F11. (done: F11a logic in `lib/loop.ts`, F11b screen `LoopInterview` + `/interview` card.) Mock "loop" mode: timed 45-minute FAANG-style session mixing one SQL coding mission, one schema-design mission, one EXPLAIN reading and two theory/system-design questions, with a scorecard by topic and a weak-spot review list.
  - [x] F11a. (done: pure logic in `lib/loop.ts` - `buildLoop` picks the five rounds, `loopScorecard` scores out of 100 with per-topic points and a weak-spot list, saved-result helpers; tests in `tests/loop.test.ts`.)
  - [x] F11b. (done: `LoopInterview` + `/interview` card.) Loop screen: 45-minute timer, round-by-round flow (SQL mission via the mission runner, schema via SchemaLab grading, EXPLAIN and theory via AnswerPanel, no feedback until the end), scorecard with topic bars and weak-spot links, `loopResults` in `lib/save.ts` and a "Mock loop" card on `/interview`.

## G. Next ideas (added when A-F were all done, 2026-10-27)

- [x] G1. Loop replay: keep the last 5 loop questions' answers in the save so the scorecard can be revisited from `/interview`, with a "retry weak spots" button that builds a drill from the ranked weak topics.
- [x] G2. Art pass: review `/dev/sprites` screenshots for every creature at desktop and iPhone 14 and fix any sprite whose silhouette, outline or idle frames read poorly.
- [x] G3. (done: loop live region + spoken timer, scorecard focus, OS reduced-motion in `StageView` via `lib/useOsReducedMotion.ts`.) Accessibility pass: keyboard focus order and visible focus rings on `/interview` screens, `aria-live` for scorecard and timer, reduced-motion respect in battle tweens.
- [x] G4. (done: `iq-rank-ties-podium` and `iq-commission-nulls-last`, each with hidden data and a naive query.) More hidden-test SQL missions (windowing edge cases, ties in RANK vs DENSE_RANK, NULL ordering) with Oracle-form hints.
- [x] G5. (done: `iq-order-gap-lag-default`; gaps-and-islands ties and a content audit of the oldest banks remain for G6.) Pick the next idea: more hidden-test missions (gaps-and-islands ties, DISTINCT vs NULL in COUNT, LAG default values) or a content audit of the oldest interview banks.
- [x] G6. Content audit of the oldest interview banks (re-read explanations for correctness against PostgreSQL/Oracle docs) and a gaps-and-islands tie mission.
  - [x] G6a. Gaps-and-islands tie mission (`iq-login-streaks-dupes`: repeat visits on one day break ROW_NUMBER, DENSE_RANK survives; hidden data and a naive query).
  - [x] G6b. (done: audited `basics.ts`, `sql.ts`, `transactions.ts`, `storage.ts`; three `sql.ts` explanations tightened.)

## H. Next ideas (added 2026-10-27)

- [x] H1. Audit the next-oldest banks (`concurrency.ts`, `mvcc.ts`, `recovery.ts`, `normalization.ts`, `query.ts`, `er.ts`, `distributed.ts`) the same way: re-read explanations for correctness.
  - [x] H1a. (done: `concurrency.ts`, `mvcc.ts`; one Thomas-write-rule explanation tightened.)
  - [x] H1b. (done: `recovery.ts`, `normalization.ts`; shadow-paging and 5NF explanations tightened.)
  - [x] H1c. (done: `query.ts`, `er.ts`, `distributed.ts`; 2PC coordinator-crash-with-NO-vote explanation tightened.)

## I. Correctness and coverage gate (added 2026-10-28; runs are daily now, so each box is one meaningful slice)

- [x] I1. Whole-bank audit test (`tests/bankAudit.test.ts`), as Kernel Clash did: unique ids across every `content/interview/*.ts` bank, every keyed answer valid, every explanation present, tags/topics valid, and **answer-position balance** (no bank where the correct MCQ slot is predictable). Fix every bank the test flags.
- [x] I2. (done: `lib/coverage.ts` + `tests/coverage.test.ts` + `docs/COVERAGE.md`; holes assigned to J1-J3 and I2b.) `docs/COVERAGE.md`: a matrix of typical SDE / data-engineer / DBA interview topics (SQL coding, schema design, indexing, query plans, transactions, isolation, locking, replication, sharding, caching, NoSQL, migrations) against the missions, lessons and questions that cover them. Fill any hole the matrix shows (add new boxes below if a hole needs more than one run).
- [x] I2b. (done: `iq-set-intersect-signups`, `iq-set-except-never-sold` in `content/interview/sql.ts`.) Set-operation missions: two PGlite missions with hidden data and a naive wrong query (`INTERSECT` / `EXCEPT` vs `UNION ALL` duplicates, `EXCEPT ALL` multiplicity; Oracle `MINUS` in the Oracle form), plus a codex entry if one is missing. Raises the `sql-sets` row in `lib/coverage.ts` to `minHandsOn: 3`.
- [x] I3. (done: docs/VERSIONS.md, codex MERGE/SELECT notes stamped, tests/versions.test.ts.) Freshness pass (web-check, stamp "as of October 2026"): current PostgreSQL and Oracle releases and the features interviews now mention (PostgreSQL `MERGE` and `RETURNING` on `MERGE`, `JSON_TABLE`, virtual generated columns, UUIDv7, async I/O; Oracle JSON relational duality, boolean type, `IF [NOT] EXISTS`, `SELECT` without `FROM`). Update the dialect notes and codex, never state a version fact without the stamp.

## J. SQL depth: chapters 13-16 (same recipe as C1: missions + codex, then boss art, then wiring)

Each chapter is three or four boxes: (a) 5-6 missions with hidden edge-case data and a naive wrong query that must fail, both dialects where applicable, plus 3 codex entries, tested, not yet in `CHAPTERS`; (b) the boss (original 96×96 pixel monster, idle/attack/hurt/faint, `/dev/sprites`); (c) wiring, using the checklist of C1d2 and fixing every hard-coded chapter or boss count.

- [x] J1. Chapter 13 "Window functions mastery".
  - [x] J1a. (done: `content/chapters/part4.ts` `WINDOW_MISSIONS`, 3 codex entries, `tests/windowMissions.test.ts`.) Missions and codex: ROWS vs RANGE vs GROUPS frames, the `LAST_VALUE` default-frame trap, moving averages, `NTILE`, `PERCENT_RANK` / `CUME_DIST`, `LEAD`/`LAG` with defaults, top-N-per-group with ties.
  - [x] J1b. (done: `scripts/art/panewarden.mjs` -> `game/sprites/creatures/panewarden.ts`, registered in `SPRITES`; not yet a `BossId`, that is J1c.) Boss art.
  - [x] J1c. (done: `BossId` panewarden, WINDOW type, `panes` attack, 13th map node/biome/scene, `CHAPTERS_13`, save and sandbox caps.) Wiring.
- [x] J2. Chapter 14 "Recursive CTEs and graphs".
  - [x] J2a. (done: `RECURSIVE_MISSIONS` in `content/chapters/part4.ts`, 4 codex entries, `tests/recursiveMissions.test.ts`; not yet in `CHAPTERS`, that is J2c.) Missions and codex: org-chart paths, bill-of-materials roll-up, cycle guards, shortest path in a small graph, date-series generation, transitive closure; Oracle `CONNECT BY` forms in the hints.
  - [x] J2b. (done: `scripts/art/loopwyrm.mjs` -> `game/sprites/creatures/loopwyrm.ts`, registered in `SPRITES`; not yet a `BossId`, that is J2c.) Boss art.
  - [x] J2c. (done: `BossId` loopwyrm, RECURSIVE type, `coil` attack, 14th map node/biome/scene, `CHAPTERS_14`, save and sandbox caps.) Wiring.
- [x] J3. Chapter 15 "Query tuning with EXPLAIN".
  - [x] J3a. (done: `Mission.plan` + `lib/db/planRules.ts`, engine grading, `tests/planGrading.test.ts`.) Engine: plan-based grading. `Mission` may require a plan property (an index scan on table X, no sequential scan above N rows, no sort node) checked from `EXPLAIN (FORMAT JSON)` on PGlite, over a seeded larger dataset (`Mission.setup`). Unit tests with good and bad queries.
  - [x] J3b. (done: `content/chapters/tuning.ts` `TUNING_MISSIONS` (5, plan-graded) + `TUNING_NAIVE`, codex `keyset-pagination` and `or-and-indexes`, `tests/tuningMissions.test.ts`; not yet in `CHAPTERS`, that is J3d. The covering-index mission was dropped: after setup the visibility map is empty so PostgreSQL will not pick an `Index Only Scan` reliably. Needs a VACUUM-capable setup path.) Missions and codex: make a predicate sargable, add the right composite index, covering index, rewrite `OR` to `UNION ALL`, avoid a function on an indexed column, keyset pagination.
  - [x] J3c. (done: `scripts/art/costarab.mjs` -> `game/sprites/creatures/costarab.ts`, registered in `SPRITES`; not yet a `BossId`, that is J3d.) Boss art.
  - [x] J3d. (done: `BossId` costarab, INDEX type, `scan` attack, 15th map node/biome `costworks`/scene, `CHAPTERS_15` in `CHAPTERS`, save and sandbox caps.) Wiring.
- [x] J4. Chapter 16 "Writes, integrity and transactions in SQL".
  - [x] J4a. (done: `content/chapters/writes.ts` `WRITES_MISSIONS` (6) + `WRITES_NAIVE`, 6 codex entries, `tests/writesMissions.test.ts`; not yet in `CHAPTERS`, that is J4c.) Missions and codex: upsert (`ON CONFLICT` / `MERGE`), `RETURNING`, multi-row updates with joins, constraints and deferred checks, savepoints, `SELECT ... FOR UPDATE SKIP LOCKED` queue claim, soft delete with a partial unique index.
  - [x] J4b. (done: `scripts/art/ledgeroth.mjs` -> `game/sprites/creatures/ledgeroth.ts`, registered in `SPRITES`; not yet a `BossId`, that is J4c.) Boss art.
  - [x] J4c. (done: `BossId` ledgeroth, WRITE type, `stamp` attack, 16th map node/biome `ledgerhall`/scene, `CHAPTERS_16` in `CHAPTERS`, save and sandbox caps.) Wiring.

## K. SQL practice modes and dialect depth

- [x] K1. "Fix the query" mode: a buggy query plus the expected result, the player repairs it (wrong join type, fan-out double counting, `HAVING` vs `WHERE`, `NULL` logic, off-by-one date ranges, missing `GROUP BY` column). 10 missions in batches of 5, each with a hidden dataset that exposes the bug.
  - [x] K1a. (done: `content/chapters/fix.ts` `FIX_MISSIONS` (5: inner vs left join, fan-out double count, WHERE vs HAVING, NULL comparison, BETWEEN on timestamps), buggy query in `starter`, `tests/fixMissions.test.ts`; not wired into any mode yet.)
  - [x] K1b. (done: `app/fix/page.tsx`, `lib/fix.ts`, `save.fixed`, menu card, worker lookup.) `/fix` route: a handheld-style list of fix missions, editor pre-filled with the buggy query, run against visible and hidden data, hints, per-mission progress in the save, linked from the main menu.
  - [x] K1c. (done: `fix-group-col`, `fix-count-distinct`, `fix-not-in-null`, `fix-int-division`, `fix-left-filter`; `FIX_MISSIONS` is now 10.) Five more fix missions (missing `GROUP BY` column, `COUNT(DISTINCT)` vs `COUNT`, `NOT IN` with NULL, integer division, `LEFT JOIN` filter in `WHERE` turning it inner) with the same tests.
- [x] K2. Mission count push: grow the playable SQL missions to 120+ across chapters, 6 per box, balanced across easy/medium/hard (K2a, K2b, …). Each new mission needs hidden data and a naive wrong query that fails. Prefer patterns real screens use (dedupe, sessionization, funnel, retention cohorts, running balance, interval overlap, top-N, pivot, anti-join, rolling windows).
  - [x] K2a. (done: `content/chapters/practice.ts` `PRACTICE_MISSIONS` (6: dedupe, running balance, top-2 per dept, funnel, lapsed clients, rolling RANGE window) + `PRACTICE_NAIVE`, `tests/practiceMissions.test.ts`; not wired into a chapter or mode yet.)
  - [x] K2b. (done: `pr-retention`, `pr-sessions`, `pr-overlap`, `pr-pivot`, `pr-median`, `pr-islands` in `practice.ts`; `PRACTICE_MISSIONS` is now 12.) Next 6 missions (retention cohort, sessionization, interval overlap, pivot, median/percentile, gaps-and-islands), same tests.
  - [x] K2z. (done: `/practice` route, shared `components/missions/MissionDesk.tsx` (also used by `/fix`), `save.solved`, menu card "Practice Desk", worker lookup.) Wire `PRACTICE_MISSIONS` into a playable mode (route like `/fix`, progress in the save).
  - [x] K2c. (done: `pr-second-pay`, `pr-never-ordered`, `pr-paid-more`, `pr-latest-status`, `pr-mom`, `pr-share` in `practice.ts`; `PRACTICE_MISSIONS` is now 18, auto-listed in `/practice`.) Next batch K2d onwards: 6 per box toward 120+ (the playable total across fix, practice and chapters is the count to track).
  - [x] K2d. (done: `pr-mutual`, `pr-low-bonus`, `pr-bought-all`, `pr-asof`, `pr-merge`, `pr-peak`; `PRACTICE_MISSIONS` is 24 and the playable total is 130: 96 chapter, 10 fix, 24 practice. Target met and held by `tests/practiceMode.test.ts`.)
- [x] K3. Oracle track: 15 dialect-pair missions (`ROWNUM` vs `FETCH FIRST`, `CONNECT BY`, `PIVOT`/`UNPIVOT`, `MERGE`, `NVL`/`NVL2`/`DECODE`, date arithmetic, `DUAL`, analytic functions, hierarchical `LEVEL`). Reuse the existing Oracle-form mechanism, and never claim a query was executed on Oracle unless it was.
  - [x] K3a. (done: `content/chapters/dialects.ts` `DIALECT_MISSIONS` (5: `DECODE`/`NULL`, `ROWNUM`, `ADD_MONTHS`, `CONNECT BY`, `DUAL` row generator) + `DIALECT_NAIVE`, `/dialects` route "Dialect Dojo", menu card, `tests/dialectMissions.test.ts`.)
  - [x] K3b. (done: `dx-pivot`, `dx-merge`, `dx-nvl2`, `dx-with-ties`, `dx-date-math`; `UNPIVOT` is not emulated, so it has no mission.) Five more pairs: `PIVOT`/`UNPIVOT`, `MERGE`, `NVL`/`NVL2`, `FETCH FIRST ... WITH TIES`, date arithmetic (only forms the transpiler runs faithfully).
  - [x] K3c. (done: `dx-latest-reading`, `dx-listagg`, `dx-minus`, `dx-path`, `dx-plus-join`; 15 pairs in total.) Last five pairs: analytic functions, `LISTAGG`, `MINUS`, hierarchical path (`SYS_CONNECT_BY_PATH`), `(+)` outer join reading.
- [x] K4. PL/pgSQL and PL/SQL: functions, triggers, cursors and exception handling as codex entries and 12 questions; 5 missions that run PL/pgSQL on PGlite.
  - [x] K4a. (done: `content/chapters/plpgsql.ts`, `/procedures` "Stored Code Lab", `Procedural` codex category, `tests/plpgsqlMissions.test.ts`.) Five PL/pgSQL missions (function, exception handling, audit trigger, cursor procedure, guard trigger) that run on PGlite, graded on hidden data, with a PL/SQL counterpart to read (not executed), four codex entries, and a playable route.
  - [x] K4b. (done: `content/interview/proceduralFine.ts`, `tests/interviewProceduralFine.test.ts`.) Twelve interview questions on functions, triggers, cursors and exceptions (PostgreSQL and Oracle), keys checked by tests.

## L. Interview readiness

- [x] L1. Schema-design scenarios 3 → 10 (chat, inventory, ride hailing, double-entry ledger, multi-tenant SaaS, analytics events, social feed): each a spec for `lib/dbms/schemaDesign.ts` with good and bad designs in tests. Two per box.
  - [x] L1a. (done: `chat` (11 checks) and `inventory` (12 checks) drills in `content/interview/schemaScenarios.ts`; new `rejects` check that probes CHECK constraints with values, and a `then` column for composite indexes.)
  - [x] L1b. (done: `rides` (14 checks) and `ledger` (15 checks) drills; new checks `onePer` (probes a partial unique index's predicate), `nullable`, `exact`, `spatial`, `deferredTrigger`, `appendOnly`.) Ride hailing and double-entry ledger.
  - [x] L1c. (done: `saas` (12 checks) and `analytics` (11 checks) drills; new checks `tenantFk`, `rls`, `rangePartitioned`, `hasPartition`, `typed`, and `unique.not`.) Multi-tenant SaaS and analytics events.
  - [x] L1d. (done: `social_feed` drill (14 checks): hybrid fan-out feed, keyset page index, one like per user, stored like count; `rejects` probes now work on uuid columns.) Social feed.
- [x] L2. Data-layer case studies ("design the data layer for X"): 8 scenarios asking for partition key, index set, read and write path, and capacity numbers computed by solver code (rows, bytes, QPS, index size), with trade-offs stated both ways.
  - [x] L2a. (done: `lib/dbms/capacity.ts` page and B-tree sizing checked against PGlite, `content/cases/caseStudies.ts` with link shortener and chat history, `lib/cases.ts`, `/interview/cases`, `tests/capacity.test.ts`.) Capacity solver, playable page and the first two cases.
  - [x] L2b. (done: `feed` and `drivers` cases; `lib/dbms/capacity.ts` gains `float8` and a table fillfactor; the HOT-update claim is tested on PGlite.) Two more cases: news feed and ride-hailing driver locations.
  - [x] L2c. (done: `ledger` and `events` cases; row layouts, including jsonb, matched against PGlite.) Two more cases: payments ledger and product analytics events.
  - [x] L2d. (done: `flashsale` and `leaderboard` cases, `rowWritesPerSecond`, `save.cases`; 8 case files in total.) Two more cases: flash-sale inventory and leaderboard; remember a solved case in the save (migrate, never wipe).
- [ ] L3. Query-performance lab: "make it fast" missions over generated datasets, graded by plan shape and rows examined (builds on J3a).
  - [x] L3a. (done: `rowsExamined` / `buffersTouched` and `maxExamined` / `maxBuffers` in `lib/db/planRules.ts`, `EXPLAIN (ANALYZE, BUFFERS)` for read-only final statements, `Verdict.work`, `tests/rowsExamined.test.ts`.)
  - [x] L3b. (done: `content/chapters/lab.ts` `LAB_MISSIONS` (5: cast on a column, EXISTS, latest row per group, queue index, first-page counts), `/tune`, work budget panel in `MissionDesk`, `save.solved`, menu card, `tests/labMissions.test.ts`.)
  - [ ] L3c. Five more lab missions (join order with a missing FK index, anti-join, `ORDER BY ... LIMIT` over a join, pre-filter before aggregation, leading-wildcard search), same tests.
- [ ] L4. Communication layer in the Loop: before the SQL round the player chooses the approach, states complexity and edge cases (structured prompts), scored on the four loop dimensions (problem solving, coding, verification, communication) like real rubrics.
- [ ] L5. Readiness report: per loop type (backend SDE, data engineer, DBA) a readiness % from Leitner boxes, loop scorecards and topic coverage, a ranked weak-area plan linking to missions and lessons.

## M. Game depth and post-game

- [ ] M1. Champion's League, unlocked after chapter 16: four elite bosses (Optimizer, Architect, Transactionist, Distributor) and a champion, each a multi-phase mixed battle (SQL mission → interview questions → plan reading).
  - [ ] M1a. Data, gating, flow and ending scene (pure logic tested).
  - [ ] M1b-e. One elite boss per box (original 96×96 art, full animation set).
  - [ ] M1f. The champion boss, credits and a "Hall of Fame" screen.
- [ ] M2. Battle depth: learning-linked status effects and combos (a no-hint streak builds a critical, repeated wrong topic applies a visible "Rust" debuff that Leitner review cures), with balance tests.
- [ ] M3. Interview difficulty toggle for chapter rematches: hidden tests only, no hints, a timer; best times saved.
- [ ] M4. Trainer card and achievements (stats, streaks, titles), saved and shown in the Querydex.
- [ ] M5. Audio: synthesised looping music per biome and an SFX audit (mute persists, respects reduced-motion and silent-mode expectations on iPhone).
- [ ] M6. Story beats: short pixel-portrait dialogues at the start and end of each chapter explaining why the topic matters in production.

## N. Quality and maintenance

- [ ] N1. Commit a Playwright smoke script (`scripts/smoke.mjs`) that visits every route at desktop and iPhone 14 and fails on console errors or horizontal overflow; document it in the README.
- [ ] N2. Save export/import plus migration tests with fixtures of every older save shape.
- [ ] N3. Offline check: after one online load every route (including PGlite) reloads with the network off; add an update prompt for new service-worker versions.
- [ ] N4. Performance budget: measure first-load JS per route and battle frame cost on a throttled iPhone profile; record numbers in PROGRESS.
- [ ] N5. README refresh with new screenshots and a section on how to add a mission, a question and a boss.

## When every box above is checked

Run a gap analysis from `docs/COVERAGE.md`, the weakest Leitner topics and the mission-count targets, then append a new lettered section of 5-8 run-sized boxes, tick nothing in it, and do the first one.
