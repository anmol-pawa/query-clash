import type { CodexEntry } from "./types";
import { MYSQL_CODEX } from "./codexMysql";

/**
 * The Codex: the game's reference book. Entries unlock as missions are won;
 * every entry gives a definition, syntax in both dialects, how the feature is
 * used in real enterprise systems, common pitfalls, and a quick quiz.
 */
export const CODEX: CodexEntry[] = [
  /* ------------------------------------------------------------ Basics */
  {
    id: "select",
    title: "SELECT … FROM",
    category: "Basics",
    definition:
      "SELECT retrieves data. You list the columns (or expressions) you want and, in FROM, the table(s) they come from. The result is itself a table (a result set) with no guaranteed row order.",
    syntax: { postgres: "SELECT first_name, last_name\nFROM employees;", oracle: "SELECT first_name, last_name\nFROM employees;" },
    enterprise:
      "Most production SQL is reads: reports, APIs and dashboards. Teams avoid SELECT * in application code, because a new column can break consumers or waste network and memory. Explicit column lists are also what let the planner use covering indexes.",
    pitfalls: ["SELECT * in production code couples you to the table layout.", "Rows come back in no particular order unless you add ORDER BY."],
    dialectNotes: "Oracle before 23ai needs a FROM clause even for constants (SELECT 1 FROM dual). PostgreSQL lets you write SELECT 1. (As of November 2026: 23ai features reached on-premises as Oracle AI Database 26ai, release update 23.26.1, January 2026.)",
    quiz: {
      q: "Without ORDER BY, in which order are rows returned?",
      options: ["Insertion order", "Primary key order", "No guaranteed order", "Alphabetical"],
      answer: 2,
      why: "SQL tables are unordered sets. Order depends on the execution plan and can change between runs.",
    },
  },
  {
    id: "where",
    title: "WHERE",
    category: "Basics",
    definition:
      "WHERE filters rows before they reach the result. Only rows for which the condition evaluates to TRUE are kept; rows where it is FALSE or UNKNOWN (because of NULL) are discarded.",
    syntax: { postgres: "SELECT * FROM employees\nWHERE salary > 120000 AND dept_id = 20;", oracle: "SELECT * FROM employees\nWHERE salary > 120000 AND dept_id = 20;" },
    enterprise:
      "Filters decide how much data the database has to read. On large OLTP tables every API query should filter on indexed columns (a customer id, a date range) so it touches a few rows instead of millions.",
    pitfalls: ["AND binds tighter than OR, so use parentheses: a OR b AND c means a OR (b AND c).", "A column alias from SELECT can't be used in WHERE, because WHERE is evaluated first."],
    quiz: { q: "Which runs first logically?", options: ["SELECT", "WHERE", "ORDER BY", "HAVING"], answer: 1, why: "Logical order: FROM → WHERE → GROUP BY → HAVING → SELECT → ORDER BY." },
  },
  {
    id: "order-by",
    title: "ORDER BY",
    category: "Basics",
    definition:
      "ORDER BY sorts the final result by one or more expressions, each ASC (default) or DESC. Later keys break ties in earlier ones. You can also control where NULLs go with NULLS FIRST / NULLS LAST.",
    syntax: { postgres: "SELECT last_name, salary FROM employees\nORDER BY salary DESC, last_name;", oracle: "SELECT last_name, salary FROM employees\nORDER BY salary DESC, last_name;" },
    enterprise:
      "Pagination (page 3 of the orders list) needs a deterministic sort, so always end with a unique tie-breaker such as the primary key. Otherwise rows can appear on two pages or on none.",
    pitfalls: ["Sorting large results is expensive; an index on the sort key can avoid the sort step.", "NULLs sort last in ascending order in both Oracle and PostgreSQL (they're treated as larger than any value)."],
    quiz: { q: "ORDER BY salary DESC puts NULL salaries where (Oracle & PostgreSQL)?", options: ["Last", "First", "Removed", "Random"], answer: 1, why: "NULL counts as larger than any value, so DESC puts it first. Add NULLS LAST to change that." },
  },
  {
    id: "distinct",
    title: "DISTINCT",
    category: "Basics",
    definition: "SELECT DISTINCT removes duplicate rows from the result. It compares entire rows, not a single column.",
    syntax: { postgres: "SELECT DISTINCT job_title FROM employees;", oracle: "SELECT DISTINCT job_title FROM employees;" },
    enterprise:
      "DISTINCT often hides a join that multiplies rows. Before adding it, check whether the join is the real problem; EXISTS is usually the correct and cheaper fix.",
    pitfalls: ["DISTINCT forces a sort or hash of the whole result.", "PostgreSQL's DISTINCT ON (col) keeps the first row per value; Oracle has no equivalent, so you use ROW_NUMBER()."],
  },
  {
    id: "null",
    title: "NULL & three-valued logic",
    category: "Basics",
    definition:
      "NULL means 'unknown or missing'. Any comparison with NULL yields UNKNOWN, a third truth value, so col = NULL is never true. Test with IS NULL / IS NOT NULL.",
    syntax: { postgres: "SELECT name FROM customers WHERE email IS NULL;", oracle: "SELECT name FROM customers WHERE email IS NULL;" },
    enterprise:
      "NULL-handling bugs are among the most common reporting defects: totals that silently drop rows, or NOT IN returning nothing. Data teams define NOT NULL constraints aggressively and COALESCE at the edges.",
    pitfalls: ["WHERE col <> 'X' also excludes NULL rows.", "In Oracle the empty string '' IS NULL. In PostgreSQL '' is a real, non-NULL value."],
    dialectNotes: "Oracle treats '' as NULL, and 'a' || NULL gives 'a'. In PostgreSQL 'a' || NULL gives NULL (use CONCAT or COALESCE).",
    quiz: { q: "NULL = NULL evaluates to…", options: ["TRUE", "FALSE", "UNKNOWN", "Error"], answer: 2, why: "Two unknown values can't be known to be equal. Use IS NOT DISTINCT FROM for NULL-safe equality." },
  },
  {
    id: "predicates",
    title: "IN, BETWEEN, LIKE",
    category: "Basics",
    definition:
      "Shorthand predicates. x IN (a, b) means x = a OR x = b. x BETWEEN lo AND hi is inclusive at both ends. LIKE matches patterns: % is any number of characters, _ is exactly one.",
    syntax: {
      postgres: "WHERE category_id IN (5, 7)\n  AND price BETWEEN 80 AND 500\n  AND name LIKE '%Monitor%'   -- or ILIKE for case-insensitive",
      oracle: "WHERE category_id IN (5, 7)\n  AND price BETWEEN 80 AND 500\n  AND UPPER(name) LIKE '%MONITOR%'",
    },
    enterprise:
      "LIKE 'abc%' (a prefix) can use a B-tree index; LIKE '%abc' can't. For real search at scale, enterprises use full-text indexes (Oracle Text, PostgreSQL tsvector) or a search engine.",
    pitfalls: ["BETWEEN with timestamps: BETWEEN '2024-01-01' AND '2024-01-31' misses 31 Jan after midnight. Use >= and <.", "Oracle has no ILIKE; compare UPPER() of both sides."],
  },
  {
    id: "expressions",
    title: "Expressions & aliases",
    category: "Basics",
    definition:
      "SELECT can compute values: arithmetic, function calls, CASE. AS gives an output column a name (an alias). Aliases can be used in ORDER BY, but not in WHERE or GROUP BY (except in PostgreSQL and Oracle 23ai, which allow GROUP BY alias).",
    syntax: { postgres: "SELECT last_name, ROUND(salary / 12, 2) AS monthly\nFROM employees ORDER BY monthly DESC;", oracle: "SELECT last_name, ROUND(salary / 12, 2) AS monthly\nFROM employees ORDER BY monthly DESC;" },
    enterprise: "Computed columns in views and reports keep business rules (tax, margin, FX conversion) in one place instead of copied into every client application.",
    pitfalls: ["Integer division: in PostgreSQL 7 / 2 = 3. Use 7 / 2.0 or cast to NUMERIC.", "Oracle table aliases must not use AS (FROM employees e); column aliases may."],
  },
  {
    id: "top-n",
    title: "Top-N: FETCH FIRST, LIMIT, ROWNUM",
    category: "Basics",
    definition:
      "Return only the first n rows of an ordered result. The SQL standard form is FETCH FIRST n ROWS ONLY (Oracle 12c+, PostgreSQL). PostgreSQL also has LIMIT; classic Oracle uses the ROWNUM pseudo-column.",
    syntax: {
      postgres: "SELECT * FROM employees ORDER BY salary DESC\nLIMIT 3;  -- or FETCH FIRST 3 ROWS ONLY",
      oracle: "SELECT * FROM employees ORDER BY salary DESC\nFETCH FIRST 3 ROWS ONLY;\n-- pre-12c:\nSELECT * FROM (SELECT * FROM employees ORDER BY salary DESC)\nWHERE ROWNUM <= 3;",
    },
    enterprise: "Paginated APIs use OFFSET/FETCH or, better at scale, keyset pagination (WHERE id > :last_seen ORDER BY id FETCH FIRST 50 ROWS ONLY), which stays fast on deep pages.",
    pitfalls: ["Oracle assigns ROWNUM before ORDER BY runs, so WHERE ROWNUM <= 3 ORDER BY x gives 3 arbitrary rows, sorted.", "FETCH FIRST 3 ROWS WITH TIES includes rows that tie with the last one."],
  },
  {
    id: "date-literals",
    title: "Dates & date literals",
    category: "Basics",
    definition:
      "Use ANSI date literals, DATE 'YYYY-MM-DD'. They are unambiguous in both databases. Range filters on dates should be half-open: >= start AND < next_start.",
    syntax: {
      postgres: "WHERE order_date >= DATE '2024-01-01'\n  AND order_date <  DATE '2024-04-01'\n-- arithmetic: order_date + INTERVAL '7 days'",
      oracle: "WHERE order_date >= DATE '2024-01-01'\n  AND order_date <  DATE '2024-04-01'\n-- arithmetic: order_date + 7, ADD_MONTHS(order_date, 1)",
    },
    enterprise: "Financial and regulatory reporting depends on exact period boundaries and time zones. Warehouses usually keep a calendar/date dimension table with fiscal periods, holidays and week numbers.",
    pitfalls: ["Oracle DATE includes a time of day; PostgreSQL DATE doesn't.", "Relying on implicit string→date conversion (NLS_DATE_FORMAT) breaks when session settings change."],
    dialectNotes: "Oracle: date + 1 adds a day, TRUNC(d, 'MM') gives the month start. PostgreSQL: d + INTERVAL '1 day', DATE_TRUNC('month', d).",
  },

  /* ------------------------------------------------------------- Joins */
  {
    id: "inner-join",
    title: "INNER JOIN",
    category: "Joins",
    definition:
      "An inner join combines rows from two tables where the ON condition is true. Rows with no match on the other side are dropped. JOIN on its own means INNER JOIN.",
    syntax: { postgres: "SELECT e.last_name, d.dept_name\nFROM employees e\nJOIN departments d ON d.dept_id = e.dept_id;", oracle: "SELECT e.last_name, d.dept_name\nFROM employees e\nJOIN departments d ON d.dept_id = e.dept_id;" },
    enterprise:
      "Normalized OLTP schemas spread each business object across many tables, so almost every read joins along foreign keys. Index those foreign-key columns — Oracle and PostgreSQL don't do it for you automatically.",
    pitfalls: ["Forgetting the ON condition (or a comma join without WHERE) gives a Cartesian product: every row × every row.", "Joining on non-unique keys multiplies rows and inflates SUMs."],
    dialectNotes: "Legacy Oracle code joins with commas and puts the join in WHERE: FROM employees e, departments d WHERE d.dept_id = e.dept_id.",
    quiz: { q: "An employee with dept_id NULL appears in an INNER JOIN to departments?", options: ["Yes, with NULLs", "No", "Only if ON uses IS NULL", "Error"], answer: 1, why: "NULL = anything is UNKNOWN, so the row has no match and is dropped." },
  },
  {
    id: "outer-join",
    title: "LEFT / RIGHT OUTER JOIN",
    category: "Joins",
    definition:
      "An outer join keeps every row of one side even when nothing matches; the missing side's columns are filled with NULL. LEFT keeps the left table, RIGHT keeps the right table.",
    syntax: {
      postgres: "SELECT d.dept_name, e.last_name\nFROM departments d\nLEFT JOIN employees e ON e.dept_id = d.dept_id;",
      oracle: "SELECT d.dept_name, e.last_name\nFROM departments d\nLEFT JOIN employees e ON e.dept_id = d.dept_id;\n-- legacy: WHERE d.dept_id = e.dept_id(+)",
    },
    enterprise: "Reports must show zeros, not missing rows: 'sales per region' should list regions with no sales. Outer joins from a dimension or master table make that happen.",
    pitfalls: [
      "A WHERE filter on the optional table (WHERE e.salary > 0) removes the NULL rows and silently turns it back into an inner join. Put such filters in ON.",
      "Oracle's (+) marker goes on the optional side and can't be combined with OR or IN.",
    ],
  },
  {
    id: "self-join",
    title: "Self join",
    category: "Joins",
    definition: "A self join joins a table to itself using two aliases. It's the classic way to relate rows in the same table, such as an employee and their manager.",
    syntax: { postgres: "SELECT e.last_name AS employee, m.last_name AS manager\nFROM employees e\nJOIN employees m ON m.emp_id = e.manager_id;", oracle: "SELECT e.last_name AS employee, m.last_name AS manager\nFROM employees e\nJOIN employees m ON m.emp_id = e.manager_id;" },
    enterprise: "Org charts, bill-of-materials, 'previous version' links and fraud checks (two transactions from the same card within minutes) all compare a table with itself.",
    pitfalls: ["An inner self join drops the top of the hierarchy (the CEO has no manager); use LEFT JOIN to keep it.", "For comparisons with the previous row, LAG() is often simpler than a self join."],
  },
  {
    id: "anti-join",
    title: "Anti-join (find the missing)",
    category: "Joins",
    definition: "An anti-join returns rows of A that have no match in B. Write it as LEFT JOIN … WHERE b.key IS NULL, or as NOT EXISTS.",
    syntax: {
      postgres: "SELECT c.name FROM customers c\nLEFT JOIN orders o ON o.customer_id = c.customer_id\nWHERE o.order_id IS NULL;",
      oracle: "SELECT c.name FROM customers c\nWHERE NOT EXISTS (SELECT 1 FROM orders o\n                  WHERE o.customer_id = c.customer_id);",
    },
    enterprise: "Data-quality and reconciliation jobs are anti-joins: invoices without payments, accounts without KYC records, records present in the source system but missing in the warehouse.",
    pitfalls: ["Test IS NULL on a column that can't be NULL in B (its primary key). Otherwise real NULLs look like 'no match'."],
  },
  {
    id: "full-join",
    title: "FULL OUTER JOIN & CROSS JOIN",
    category: "Joins",
    definition: "FULL OUTER JOIN keeps unmatched rows from both sides. CROSS JOIN pairs every row with every row (a Cartesian product) on purpose.",
    syntax: { postgres: "SELECT d.dept_name, e.last_name\nFROM departments d\nFULL OUTER JOIN employees e ON e.dept_id = d.dept_id;", oracle: "SELECT d.dept_name, e.last_name\nFROM departments d\nFULL OUTER JOIN employees e ON e.dept_id = d.dept_id;" },
    enterprise:
      "FULL JOIN is the core of reconciliation: compare yesterday's snapshot with today's, or ledger A with ledger B, and flag rows missing on either side. CROSS JOIN builds scaffolds, such as every store × every day.",
    pitfalls: ["Oracle's (+) syntax cannot express a full outer join; use the ANSI form."],
  },

  /* ------------------------------------------------------- Aggregation */
  {
    id: "aggregates",
    title: "Aggregate functions",
    category: "Aggregation",
    definition:
      "COUNT, SUM, AVG, MIN and MAX reduce many rows to one value. COUNT(*) counts rows; COUNT(col) counts non-NULL values. All the others ignore NULLs.",
    syntax: { postgres: "SELECT COUNT(*), SUM(salary), AVG(salary), MAX(hire_date)\nFROM employees;", oracle: "SELECT COUNT(*), SUM(salary), AVG(salary), MAX(hire_date)\nFROM employees;" },
    enterprise: "KPIs (revenue, active users, average basket size) are aggregates. Warehouses precompute them into summary tables and materialized views so dashboards don't rescan billions of rows.",
    pitfalls: ["SUM over zero rows returns NULL, not 0; wrap it in COALESCE/NVL.", "AVG of integers in PostgreSQL returns NUMERIC; in Oracle everything is NUMBER."],
    quiz: { q: "COUNT(commission_pct) on 10 rows where 7 are NULL returns…", options: ["10", "7", "3", "NULL"], answer: 2, why: "COUNT(col) only counts non-NULL values." },
  },
  {
    id: "group-by",
    title: "GROUP BY",
    category: "Aggregation",
    definition:
      "GROUP BY splits rows into groups that share the same values in the listed columns, then computes one output row per group. Every selected column must be grouped or aggregated.",
    syntax: { postgres: "SELECT dept_id, COUNT(*) AS headcount\nFROM employees\nGROUP BY dept_id;", oracle: "SELECT dept_id, COUNT(*) AS headcount\nFROM employees\nGROUP BY dept_id;" },
    enterprise:
      "Every 'per X' question (revenue per region, tickets per agent, errors per service) is a GROUP BY. ROLLUP and CUBE add subtotals and grand totals for finance-style reports.",
    pitfalls: ["ORA-00979 / 'must appear in the GROUP BY clause': you selected a column that is neither grouped nor aggregated.", "Grouping by a high-cardinality column (like an id) usually means the grouping key is wrong."],
    dialectNotes: "Oracle before 23ai can't GROUP BY a column alias; repeat the expression. PostgreSQL accepts aliases and ordinal positions.",
  },
  {
    id: "having",
    title: "HAVING",
    category: "Aggregation",
    definition: "HAVING filters groups after aggregation, the way WHERE filters rows before it. Conditions on aggregates (COUNT(*) > 3) must go in HAVING.",
    syntax: { postgres: "SELECT dept_id, COUNT(*) FROM employees\nGROUP BY dept_id\nHAVING COUNT(*) > 3;", oracle: "SELECT dept_id, COUNT(*) FROM employees\nGROUP BY dept_id\nHAVING COUNT(*) > 3;" },
    enterprise: "Threshold alerts ('customers with more than 5 failed payments this week', 'SKUs with fewer than 10 sales') are GROUP BY … HAVING queries run on a schedule.",
    pitfalls: ["Put row-level filters in WHERE, not HAVING. It is faster because fewer rows get grouped."],
    quiz: { q: "Where do you filter on SUM(amount) > 1000?", options: ["WHERE", "HAVING", "ON", "ORDER BY"], answer: 1, why: "Aggregates don't exist yet when WHERE runs." },
  },
  {
    id: "case",
    title: "CASE expressions",
    category: "Aggregation",
    definition:
      "CASE is SQL's if/else, returning a value. The searched form, CASE WHEN cond THEN … ELSE … END, checks conditions in order. The simple form, CASE x WHEN 1 THEN …, compares one value against each option.",
    syntax: {
      postgres: "SELECT CASE WHEN salary >= 150000 THEN 'HIGH'\n            WHEN salary >= 90000  THEN 'MID'\n            ELSE 'ENTRY' END AS band\nFROM employees;",
      oracle: "SELECT CASE WHEN salary >= 150000 THEN 'HIGH'\n            WHEN salary >= 90000  THEN 'MID'\n            ELSE 'ENTRY' END AS band\nFROM employees;\n-- legacy: DECODE(dept_id, 20, 'ENG', 'OTHER')",
    },
    enterprise: "Bucketing (age bands, risk tiers), mapping codes to labels, and conditional sums (SUM(CASE WHEN status = 'PAID' THEN amount END)) are everyday reporting patterns.",
    pitfalls: ["Without ELSE, unmatched rows return NULL.", "All branches must return compatible types."],
  },
  {
    id: "null-functions",
    title: "COALESCE, NVL, NULLIF",
    category: "Aggregation",
    definition:
      "COALESCE(a, b, …) returns the first non-NULL argument. It's ANSI SQL and works in both databases. Oracle also has NVL(a, b) and NVL2(x, a, b). NULLIF(a, b) returns NULL when a = b, which is handy for avoiding division by zero.",
    syntax: { postgres: "SELECT COALESCE(commission_pct, 0),\n       revenue / NULLIF(orders, 0)\nFROM …;", oracle: "SELECT NVL(commission_pct, 0),\n       revenue / NULLIF(orders, 0)\nFROM …;" },
    enterprise: "Default values for display, NULL-safe math in financial calculations, and merging values from several sources in priority order (COALESCE(manual_override, system_value)).",
    pitfalls: ["NVL evaluates both arguments; COALESCE stops at the first non-NULL (short-circuit).", "AVG(COALESCE(x,0)) and AVG(x) give different answers: decide which one the business means."],
  },

  /* -------------------------------------------------------- Subqueries */
  {
    id: "scalar-subquery",
    title: "Scalar subquery",
    category: "Subqueries",
    definition: "A subquery that returns exactly one row and one column can be used anywhere a single value can, such as in WHERE comparisons or in the SELECT list.",
    syntax: { postgres: "SELECT last_name FROM employees\nWHERE salary > (SELECT AVG(salary) FROM employees);", oracle: "SELECT last_name FROM employees\nWHERE salary > (SELECT AVG(salary) FROM employees);" },
    enterprise: "Comparing against a benchmark (the company average, last year's total, a configured threshold) without a separate round trip from the application.",
    pitfalls: ["If it returns more than one row: ORA-01427 / 'more than one row returned by a subquery used as an expression'."],
  },
  {
    id: "in-subquery",
    title: "IN (subquery)",
    category: "Subqueries",
    definition: "x IN (SELECT …) is true when x equals any value the subquery returns. Unlike a join, it never duplicates outer rows (it is a semi-join).",
    syntax: { postgres: "SELECT name FROM customers\nWHERE customer_id IN (SELECT customer_id FROM orders);", oracle: "SELECT name FROM customers\nWHERE customer_id IN (SELECT customer_id FROM orders);" },
    enterprise: "Selecting entities by membership: customers in a campaign segment, accounts on a watch-list, products in an active promotion.",
    pitfalls: ["NOT IN with a subquery that can return NULL returns no rows at all (see 'The NOT IN trap')."],
  },
  {
    id: "correlated-subquery",
    title: "Correlated subquery",
    category: "Subqueries",
    definition:
      "A correlated subquery references columns of the outer query, so it is logically re-evaluated for every outer row. Modern optimizers often rewrite it as a join.",
    syntax: {
      postgres: "SELECT e.last_name FROM employees e\nWHERE e.salary > (SELECT AVG(x.salary) FROM employees x\n                  WHERE x.dept_id = e.dept_id);",
      oracle: "SELECT e.last_name FROM employees e\nWHERE e.salary > (SELECT AVG(x.salary) FROM employees x\n                  WHERE x.dept_id = e.dept_id);",
    },
    enterprise: "'Compared to their peers' logic: prices above the category average, response times above the team median. Window functions (AVG() OVER (PARTITION BY …)) are often the faster rewrite.",
    pitfalls: ["It can be slow on large tables if the optimizer can't decorrelate it. Check the plan."],
  },
  {
    id: "exists",
    title: "EXISTS / NOT EXISTS",
    category: "Subqueries",
    definition:
      "EXISTS (subquery) is true if the subquery returns at least one row. The database can stop at the first match. What the subquery SELECTs is irrelevant; SELECT 1 is idiomatic.",
    syntax: { postgres: "SELECT d.dept_name FROM departments d\nWHERE EXISTS (SELECT 1 FROM employees e\n              WHERE e.dept_id = d.dept_id);", oracle: "SELECT d.dept_name FROM departments d\nWHERE EXISTS (SELECT 1 FROM employees e\n              WHERE e.dept_id = d.dept_id);" },
    enterprise: "The standard, NULL-safe way to write 'has any' and 'has none' checks, such as orders without invoices or users without MFA. Planners turn them into efficient semi-joins and anti-joins.",
    pitfalls: ["Forgetting the correlation (e.dept_id = d.dept_id) makes EXISTS true for every row."],
    quiz: { q: "Which is NULL-safe for 'products never ordered'?", options: ["NOT IN (subquery)", "NOT EXISTS (subquery)", "<> ALL (subquery)", "All of them"], answer: 1, why: "NOT IN and <> ALL return nothing if the subquery yields a NULL." },
  },
  {
    id: "not-in-null",
    title: "The NOT IN + NULL trap",
    category: "Subqueries",
    definition:
      "x NOT IN (1, 2, NULL) means x <> 1 AND x <> 2 AND x <> NULL. The last comparison is UNKNOWN, so the whole condition is never TRUE and the query returns zero rows.",
    syntax: {
      postgres: "-- dangerous if orders.customer_id can be NULL:\nSELECT * FROM customers\nWHERE customer_id NOT IN (SELECT customer_id FROM orders);",
      oracle: "-- safe:\nSELECT * FROM customers c\nWHERE NOT EXISTS (SELECT 1 FROM orders o\n                  WHERE o.customer_id = c.customer_id);",
    },
    enterprise: "A classic production incident: a nightly 'unmatched records' report suddenly returns nothing because one NULL slipped into the lookup table. Teams ban NOT IN (subquery) in code review for this reason.",
    pitfalls: ["It fails silently: there's no error, just an empty result."],
  },
  {
    id: "inline-view",
    title: "Inline views (derived tables)",
    category: "Subqueries",
    definition: "A subquery in the FROM clause acts as a temporary, unnamed table. It lets you aggregate first and then join or filter on the aggregate.",
    syntax: {
      postgres: "SELECT c.name, t.total\nFROM customers c\nJOIN (SELECT customer_id, SUM(amount) AS total\n      FROM payments GROUP BY customer_id) t\n  ON t.customer_id = c.customer_id;",
      oracle: "SELECT c.name, t.total\nFROM customers c\nJOIN (SELECT customer_id, SUM(amount) AS total\n      FROM payments GROUP BY customer_id) t\n  ON t.customer_id = c.customer_id;",
    },
    enterprise: "Pre-aggregating before joining is a key performance habit. It avoids joining millions of detail rows only to collapse them afterwards.",
    pitfalls: ["Oracle: no AS before the alias. PostgreSQL before v16 required an alias on every derived table."],
  },
  {
    id: "set-operators",
    title: "UNION, INTERSECT, EXCEPT/MINUS",
    category: "Subqueries",
    definition:
      "Set operators combine the results of two queries with the same number and types of columns. UNION removes duplicates, UNION ALL keeps them. INTERSECT keeps rows present in both. EXCEPT (Oracle: MINUS) keeps rows of the first query that aren't in the second.",
    syntax: {
      postgres: "SELECT customer_id FROM customers\nEXCEPT\nSELECT customer_id FROM orders;",
      oracle: "SELECT customer_id FROM customers\nMINUS\nSELECT customer_id FROM orders;",
    },
    enterprise: "Merging feeds from different systems (UNION ALL), and quick data diffs between environments or snapshots (EXCEPT / MINUS in both directions).",
    pitfalls: ["UNION costs a sort/dedup. Use UNION ALL when duplicates are impossible or wanted.", "Columns are matched by position, not by name."],
  },

  /* --------------------------------------------------------------- DML */
  {
    id: "insert",
    title: "INSERT",
    category: "DML",
    definition: "INSERT adds rows. Always list the target columns explicitly; columns you omit get their DEFAULT (or NULL).",
    syntax: {
      postgres: "INSERT INTO locations (location_id, city, country)\nVALUES (6, 'Toronto', 'Canada'), (7, 'Oslo', 'Norway');",
      oracle: "INSERT INTO locations (location_id, city, country)\nVALUES (6, 'Toronto', 'Canada');\n-- multi-row VALUES needs Oracle 23ai",
    },
    enterprise:
      "High-volume ingestion uses bulk paths instead of row-by-row inserts: COPY in PostgreSQL, direct-path INSERT /*+ APPEND */ or SQL*Loader in Oracle, or array binding from the application.",
    pitfalls: ["INSERT without a column list breaks as soon as someone adds a column.", "In Oracle the row isn't visible to other sessions until you COMMIT."],
  },
  {
    id: "insert-select",
    title: "INSERT … SELECT",
    category: "DML",
    definition: "Inserts the entire result of a query in one set-based statement. It's the backbone of ETL and data migration.",
    syntax: {
      postgres: "INSERT INTO accounts (account_id, customer_id, balance)\nSELECT 100 + customer_id, customer_id, 0\nFROM customers c\nWHERE NOT EXISTS (SELECT 1 FROM accounts a\n                  WHERE a.customer_id = c.customer_id);",
      oracle: "INSERT INTO accounts (account_id, customer_id, balance)\nSELECT 100 + customer_id, customer_id, 0\nFROM customers c\nWHERE NOT EXISTS (SELECT 1 FROM accounts a\n                  WHERE a.customer_id = c.customer_id);",
    },
    enterprise: "Loading staging tables into the warehouse, archiving old rows into history tables, and backfilling new features are all INSERT … SELECT, often orders of magnitude faster than application loops.",
    pitfalls: ["Re-running a non-idempotent INSERT … SELECT duplicates data. Guard it with NOT EXISTS or use MERGE."],
  },
  {
    id: "update",
    title: "UPDATE",
    category: "DML",
    definition: "UPDATE changes column values in existing rows. The WHERE clause decides which rows change, and it may contain subqueries.",
    syntax: { postgres: "UPDATE employees\nSET salary = salary * 1.05\nWHERE dept_id = 50;", oracle: "UPDATE employees\nSET salary = salary * 1.05\nWHERE dept_id = 50;" },
    enterprise: "Mass updates on hot tables lock many rows and generate lots of redo (Oracle) or WAL (PostgreSQL). Production teams batch them (for example 10k rows per commit) and run them off-peak.",
    pitfalls: ["No WHERE = every row. Run the WHERE as a SELECT first.", "PostgreSQL doesn't allow an alias on the SET target (SET e.salary = …); Oracle does."],
  },
  {
    id: "delete",
    title: "DELETE & referential integrity",
    category: "DML",
    definition:
      "DELETE removes rows that match WHERE. Foreign keys stop you from deleting parents that still have children, unless the key was declared ON DELETE CASCADE or SET NULL.",
    syntax: {
      postgres: "DELETE FROM order_items WHERE order_id IN (…);\nDELETE FROM orders WHERE status = 'CANCELLED';",
      oracle: "DELETE FROM order_items WHERE order_id IN (…);\nDELETE FROM orders WHERE status = 'CANCELLED';\nCOMMIT;",
    },
    enterprise: "Many enterprises never hard-delete business data. They soft-delete (a deleted_at column) for audit and legal retention, and purge in scheduled jobs, often by dropping whole partitions.",
    pitfalls: ["TRUNCATE is DDL: it's fast, can't have a WHERE, and in Oracle can't be rolled back.", "ON DELETE CASCADE can wipe far more than you meant."],
  },
  {
    id: "merge",
    title: "MERGE / UPSERT",
    category: "DML",
    definition:
      "An upsert inserts rows that don't exist and updates rows that do, atomically. Oracle uses MERGE (SQL:2003). PostgreSQL has INSERT … ON CONFLICT … DO UPDATE and, since v15, MERGE as well (as of November 2026: PostgreSQL 17 added RETURNING and WHEN NOT MATCHED BY SOURCE to MERGE; PostgreSQL 18, released September 2025, lets RETURNING see OLD and NEW values).",
    syntax: {
      postgres: "INSERT INTO products (product_id, name, price)\nVALUES (16, 'USB-C Hub', 39)\nON CONFLICT (product_id)\nDO UPDATE SET price = EXCLUDED.price;",
      oracle: "MERGE INTO products p\nUSING (SELECT 16 AS product_id, 39 AS price FROM dual) s\nON (p.product_id = s.product_id)\nWHEN MATCHED THEN UPDATE SET p.price = s.price\nWHEN NOT MATCHED THEN INSERT (product_id, price)\n  VALUES (s.product_id, s.price);",
    },
    enterprise:
      "MERGE is the workhorse of data warehousing: incremental loads, slowly changing dimensions (SCD type 1/2) and syncing master data. Upserts also make API writes idempotent.",
    pitfalls: ["ON CONFLICT needs a unique constraint or index on the conflict columns.", "If the source has duplicate keys, MERGE fails (ORA-30926 / 'command cannot affect row a second time')."],
    quiz: { q: "PostgreSQL's EXCLUDED refers to…", options: ["The existing row", "The row proposed for insertion", "Deleted rows", "A temp table"], answer: 1, why: "EXCLUDED holds the values that would have been inserted." },
  },

  /* ------------------------------------------------------ Transactions */
  {
    id: "transactions",
    title: "Transactions & ACID",
    category: "Transactions",
    definition:
      "A transaction is a unit of work that is Atomic (all or nothing), Consistent (moves from one valid state to another), Isolated (concurrent transactions don't see each other's partial work) and Durable (committed data survives crashes). COMMIT makes changes permanent; ROLLBACK discards them.",
    syntax: {
      postgres: "BEGIN;\nUPDATE accounts SET balance = balance - 500 WHERE account_id = 1;\nUPDATE accounts SET balance = balance + 500 WHERE account_id = 2;\nCOMMIT;",
      oracle: "-- no BEGIN: the first DML starts the transaction\nUPDATE accounts SET balance = balance - 500 WHERE account_id = 1;\nUPDATE accounts SET balance = balance + 500 WHERE account_id = 2;\nCOMMIT;",
    },
    enterprise:
      "Payments, inventory reservations and double-entry bookkeeping depend on atomicity. Keep transactions short: long-open transactions hold locks and, in PostgreSQL, block vacuum from cleaning up dead rows.",
    pitfalls: [
      "PostgreSQL clients (psql, most drivers) autocommit each statement unless you BEGIN. Oracle SQL*Plus doesn't autocommit, so forgetting COMMIT loses work.",
      "DDL in Oracle commits implicitly. In PostgreSQL, DDL is transactional and can be rolled back.",
    ],
    dialectNotes: "When a statement fails inside a PostgreSQL transaction, the whole transaction is aborted until ROLLBACK. Oracle rolls back only the failed statement.",
    quiz: { q: "In Oracle, you UPDATE then CREATE TABLE then ROLLBACK. The update is…", options: ["Rolled back", "Committed", "Pending", "Lost with an error"], answer: 1, why: "DDL issues an implicit COMMIT before it runs." },
  },
  {
    id: "savepoint",
    title: "SAVEPOINT",
    category: "Transactions",
    definition: "A savepoint marks a point inside a transaction. ROLLBACK TO SAVEPOINT undoes only the work done after it, and the transaction stays open.",
    syntax: {
      postgres: "BEGIN;\nUPDATE …;\nSAVEPOINT after_fees;\nUPDATE …;          -- oops\nROLLBACK TO SAVEPOINT after_fees;\nCOMMIT;",
      oracle: "UPDATE …;\nSAVEPOINT after_fees;\nUPDATE …;          -- oops\nROLLBACK TO SAVEPOINT after_fees;\nCOMMIT;",
    },
    enterprise: "Batch jobs use savepoints to skip one bad record without losing the whole batch. ORMs use them to implement nested transactions.",
    pitfalls: ["ROLLBACK (without TO) discards the entire transaction, savepoints included."],
  },
  {
    id: "isolation",
    title: "Isolation levels",
    category: "Transactions",
    definition:
      "The isolation level controls which anomalies concurrent transactions can observe: dirty reads, non-repeatable reads, phantoms, and write skew. READ COMMITTED is the default in both Oracle and PostgreSQL; SERIALIZABLE is the strictest.",
    syntax: { postgres: "BEGIN ISOLATION LEVEL SERIALIZABLE;\n…\nCOMMIT;", oracle: "SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;\n…\nCOMMIT;" },
    enterprise:
      "Both databases use MVCC: readers don't block writers and writers don't block readers. SERIALIZABLE is used for invariants like 'at least one doctor on call', and the application must retry on serialization failures (ORA-08177 / SQLSTATE 40001).",
    pitfalls: ["Neither database has dirty reads, even at READ UNCOMMITTED.", "Oracle's SERIALIZABLE is snapshot isolation; PostgreSQL's (SSI) also prevents write skew."],
  },
  {
    id: "locking",
    title: "Row locks: SELECT … FOR UPDATE",
    category: "Transactions",
    definition:
      "SELECT … FOR UPDATE locks the rows it returns until the transaction ends, so other transactions can't modify them in between (pessimistic locking). NOWAIT fails immediately instead of waiting; SKIP LOCKED skips rows that are already locked.",
    syntax: { postgres: "BEGIN;\nSELECT balance FROM accounts WHERE account_id = 5 FOR UPDATE;\nUPDATE accounts SET balance = balance - 200 WHERE account_id = 5;\nCOMMIT;", oracle: "SELECT balance FROM accounts WHERE account_id = 5 FOR UPDATE;\nUPDATE accounts SET balance = balance - 200 WHERE account_id = 5;\nCOMMIT;" },
    enterprise: "Prevents lost updates in read-modify-write flows. FOR UPDATE SKIP LOCKED turns a table into a reliable job queue that many workers can consume concurrently.",
    pitfalls: ["Locking rows in different orders in two sessions causes deadlocks (ORA-00060 / 40P01).", "Optimistic locking (a version column checked in UPDATE … WHERE version = :v) scales better when conflicts are rare."],
  },

  /* --------------------------------------------------------------- DDL */
  {
    id: "create-table",
    title: "CREATE TABLE & data types",
    category: "DDL",
    definition: "CREATE TABLE defines a table's columns, their data types and their constraints. Picking the right types is the first line of data quality.",
    syntax: {
      postgres: "CREATE TABLE suppliers (\n  supplier_id INTEGER PRIMARY KEY,\n  name        VARCHAR(60) NOT NULL,\n  rating      SMALLINT CHECK (rating BETWEEN 1 AND 5),\n  created_at  TIMESTAMPTZ DEFAULT now()\n);",
      oracle: "CREATE TABLE suppliers (\n  supplier_id NUMBER(10) PRIMARY KEY,\n  name        VARCHAR2(60) NOT NULL,\n  rating      NUMBER(1) CHECK (rating BETWEEN 1 AND 5),\n  created_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP\n);",
    },
    enterprise: "Schema changes go through migrations (Liquibase, Flyway) and code review. Money uses exact NUMERIC/NUMBER, never FLOAT. Timestamps are stored with time zones or in UTC.",
    pitfalls: ["Oracle VARCHAR2(60) means 60 bytes by default (60 CHAR must be explicit); PostgreSQL VARCHAR(60) means characters.", "FLOAT for currency causes rounding errors."],
    dialectNotes: "Type map: NUMBER ↔ NUMERIC/INTEGER, VARCHAR2 ↔ VARCHAR, CLOB ↔ TEXT, BLOB ↔ BYTEA, DATE (with time) ↔ TIMESTAMP.",
  },
  {
    id: "constraints",
    title: "Constraints",
    category: "DDL",
    definition:
      "Constraints are rules the database enforces on every write: PRIMARY KEY (unique and not null), FOREIGN KEY (the value must exist in the parent table), UNIQUE, NOT NULL and CHECK (a boolean rule).",
    syntax: {
      postgres: "CREATE TABLE reviews (\n  review_id  INTEGER PRIMARY KEY,\n  product_id INTEGER NOT NULL REFERENCES products (product_id),\n  stars      INTEGER CHECK (stars BETWEEN 1 AND 5)\n);",
      oracle: "CREATE TABLE reviews (\n  review_id  NUMBER PRIMARY KEY,\n  product_id NUMBER NOT NULL REFERENCES products (product_id),\n  stars      NUMBER(1) CHECK (stars BETWEEN 1 AND 5)\n);",
    },
    enterprise: "Constraints are the last line of defence: many applications and ETL jobs write to the same tables, but the database enforces the rules for all of them. Name them (CONSTRAINT fk_review_product …) so error messages mean something.",
    pitfalls: ["FK columns are not indexed automatically, so deletes on the parent can scan and lock the child table.", "Disabling constraints for a bulk load and forgetting to re-validate them lets bad data in."],
    quiz: { q: "Which constraint allows NULLs by default?", options: ["PRIMARY KEY", "UNIQUE", "NOT NULL", "None"], answer: 1, why: "A UNIQUE column may contain NULLs (multiple NULLs are allowed in both databases)." },
  },
  {
    id: "alter-table",
    title: "ALTER TABLE",
    category: "DDL",
    definition: "ALTER TABLE changes a table's structure: it adds, drops or renames columns, changes types, and adds or removes constraints.",
    syntax: {
      postgres: "ALTER TABLE customers ADD COLUMN phone VARCHAR(20);\nALTER TABLE customers ALTER COLUMN segment SET NOT NULL;",
      oracle: "ALTER TABLE customers ADD (phone VARCHAR2(20));\nALTER TABLE customers MODIFY (segment NOT NULL);",
    },
    enterprise:
      "Zero-downtime migrations use expand/contract: add a nullable column, backfill it, switch readers, then enforce NOT NULL. Some ALTERs rewrite or lock the whole table, which matters on tables with billions of rows.",
    pitfalls: ["Adding NOT NULL fails if existing rows violate it.", "In PostgreSQL, changing a column type usually rewrites the whole table under an exclusive lock."],
  },
  {
    id: "identity",
    title: "Identity columns & sequences",
    category: "DDL",
    definition:
      "A sequence is a database object that hands out unique numbers. An identity column (GENERATED ALWAYS AS IDENTITY) attaches a sequence to a column automatically. It's standard SQL in Oracle 12c+ and PostgreSQL 10+.",
    syntax: {
      postgres: "CREATE TABLE tickets (\n  ticket_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,\n  title VARCHAR(100) NOT NULL\n);\n-- sequences: CREATE SEQUENCE s; SELECT nextval('s');",
      oracle: "CREATE TABLE tickets (\n  ticket_id NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,\n  title VARCHAR2(100) NOT NULL\n);\n-- sequences: CREATE SEQUENCE s; SELECT s.NEXTVAL FROM dual;",
    },
    enterprise: "Surrogate keys, invoice numbers and ticket ids. Distributed systems often use UUIDs instead, to avoid a central counter.",
    pitfalls: ["Sequences have gaps (rollbacks, caching) by design. Never promise gapless invoice numbers from a sequence.", "PostgreSQL SERIAL is legacy shorthand; prefer identity columns."],
  },
  {
    id: "views",
    title: "Views",
    category: "DDL",
    definition: "A view is a named, stored query. Selecting from it runs the query; it holds no data of its own. Simple views can even be updated.",
    syntax: { postgres: "CREATE VIEW dept_payroll AS\nSELECT d.dept_name, COUNT(e.emp_id) AS headcount\nFROM departments d LEFT JOIN employees e ON e.dept_id = d.dept_id\nGROUP BY d.dept_name;", oracle: "CREATE VIEW dept_payroll AS\nSELECT d.dept_name, COUNT(e.emp_id) AS headcount\nFROM departments d LEFT JOIN employees e ON e.dept_id = d.dept_id\nGROUP BY d.dept_name;" },
    enterprise: "Views give a stable API over changing tables, hide sensitive columns (grant SELECT on the view, not the table), and put business logic like 'active customer' in one place.",
    pitfalls: ["Stacking views on views makes plans opaque and slow.", "SELECT * inside a view freezes the column list at creation time."],
  },
  {
    id: "ctas",
    title: "CREATE TABLE AS SELECT",
    category: "DDL",
    definition: "CTAS creates a new table and fills it with a query's result in one step. Column names and types come from the query; constraints and indexes do not.",
    syntax: { postgres: "CREATE TABLE delivered_orders AS\nSELECT order_id, customer_id FROM orders\nWHERE status = 'DELIVERED';", oracle: "CREATE TABLE delivered_orders AS\nSELECT order_id, customer_id FROM orders\nWHERE status = 'DELIVERED';" },
    enterprise: "Quick backups before risky changes, building reporting extracts, and the 'build new table, then swap names' pattern for huge rewrites.",
    pitfalls: ["No primary key or indexes are copied, so add them afterwards."],
  },
  {
    id: "normalization",
    title: "Normalization",
    category: "DDL",
    definition:
      "Normalization organizes tables so each fact is stored once. 1NF: atomic values. 2NF: no partial dependency on part of a composite key. 3NF: no dependency between non-key columns. It prevents update, insert and delete anomalies.",
    syntax: { postgres: "-- customers(customer_id, name, city)\n-- orders(order_id, customer_id → customers, order_date)\n-- order_items(order_id, line_no, product_id, quantity)", oracle: "-- same logical design in any relational database" },
    enterprise: "OLTP systems are normalized (usually 3NF) for write integrity. Analytics warehouses deliberately denormalize into star schemas (fact tables plus dimension tables) for fast reads.",
    pitfalls: ["Over-normalizing forces many joins on hot read paths.", "Storing comma-separated lists in a column violates 1NF and makes queries painful."],
  },

  /* --------------------------------------------------------- Analytics */
  {
    id: "window-functions",
    title: "Window functions",
    category: "Analytics",
    definition:
      "A window function computes a value over a set of rows related to the current row (its window) without collapsing them the way GROUP BY does. OVER (PARTITION BY … ORDER BY … frame) defines the window.",
    syntax: {
      postgres: "SELECT last_name, dept_id, salary,\n       SUM(salary) OVER (PARTITION BY dept_id) AS dept_total\nFROM employees;",
      oracle: "SELECT last_name, dept_id, salary,\n       SUM(salary) OVER (PARTITION BY dept_id) AS dept_total\nFROM employees;",
    },
    enterprise: "Oracle calls them analytic functions. They are the heart of reporting SQL: rankings, running balances, period-over-period growth, moving averages and sessionization, all in one pass over the data.",
    pitfalls: ["They are evaluated after WHERE/GROUP BY/HAVING, so you can't filter on them at the same level; wrap them in a subquery.", "With ORDER BY and no explicit frame, the default frame is RANGE … CURRENT ROW, which counts ties together."],
    quiz: { q: "Can you write WHERE ROW_NUMBER() OVER (…) = 1?", options: ["Yes", "No — use a subquery/CTE", "Only in Oracle", "Only in PostgreSQL"], answer: 1, why: "Window functions run after WHERE. (Oracle 23ai and some other databases add QUALIFY, but it's not portable.)" },
  },
  {
    id: "ranking",
    title: "ROW_NUMBER, RANK, DENSE_RANK",
    category: "Analytics",
    definition:
      "Ranking functions number rows inside each partition. ROW_NUMBER is always unique (1,2,3,4). RANK gives ties the same rank and leaves gaps (1,2,2,4). DENSE_RANK gives ties the same rank without gaps (1,2,2,3).",
    syntax: { postgres: "SELECT last_name, salary,\n  ROW_NUMBER() OVER (ORDER BY salary DESC) rn,\n  RANK()       OVER (ORDER BY salary DESC) rnk,\n  DENSE_RANK() OVER (ORDER BY salary DESC) drnk\nFROM employees;", oracle: "SELECT last_name, salary,\n  ROW_NUMBER() OVER (ORDER BY salary DESC) rn,\n  RANK()       OVER (ORDER BY salary DESC) rnk,\n  DENSE_RANK() OVER (ORDER BY salary DESC) drnk\nFROM employees;" },
    enterprise: "Leaderboards, 'latest record per key' deduplication (ROW_NUMBER … = 1) in ETL, and picking a primary address or contact among several.",
    pitfalls: ["ROW_NUMBER with a non-unique ORDER BY is non-deterministic. Add a tie-breaker."],
  },
  {
    id: "running-totals",
    title: "Running totals & frames",
    category: "Analytics",
    definition:
      "Adding ORDER BY inside OVER turns an aggregate into a cumulative one. Frames refine it: ROWS BETWEEN 2 PRECEDING AND CURRENT ROW gives a 3-row moving window.",
    syntax: {
      postgres: "SELECT txn_date, amount,\n  SUM(amount) OVER (ORDER BY txn_date, txn_id) AS balance,\n  AVG(amount) OVER (ORDER BY txn_date\n       ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) AS avg7\nFROM transactions;",
      oracle: "SELECT txn_date, amount,\n  SUM(amount) OVER (ORDER BY txn_date, txn_id) AS balance,\n  AVG(amount) OVER (ORDER BY txn_date\n       ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) AS avg7\nFROM transactions;",
    },
    enterprise: "Account balances from ledgers, cumulative revenue year-to-date, 7-day rolling averages for monitoring, and inventory positions over time.",
    pitfalls: ["If the ORDER BY has ties, the default RANGE frame adds all tied rows at once. Use a unique ordering or ROWS."],
  },
  {
    id: "lag-lead",
    title: "LAG & LEAD",
    category: "Analytics",
    definition: "LAG(expr, n, default) reads a value from n rows before the current row within the window order; LEAD reads n rows after. It removes the need for self joins when comparing with neighbouring rows.",
    syntax: { postgres: "SELECT mon, revenue,\n  revenue - LAG(revenue) OVER (ORDER BY mon) AS delta\nFROM monthly_revenue;", oracle: "SELECT mon, revenue,\n  revenue - LAG(revenue) OVER (ORDER BY mon) AS delta\nFROM monthly_revenue;" },
    enterprise: "Month-over-month growth, time between events (session gaps, SLA breaches), and detecting state changes in audit logs.",
    pitfalls: ["Missing periods produce misleading deltas. Generate a complete calendar first."],
  },
  {
    id: "top-n-per-group",
    title: "Top-N per group",
    category: "Analytics",
    definition: "Rank rows within each partition in a subquery or CTE, then filter on the rank in the outer query.",
    syntax: {
      postgres: "SELECT * FROM (\n  SELECT e.*, DENSE_RANK() OVER (PARTITION BY dept_id\n                                  ORDER BY salary DESC) r\n  FROM employees e) t\nWHERE r <= 2;",
      oracle: "SELECT * FROM (\n  SELECT e.*, DENSE_RANK() OVER (PARTITION BY dept_id\n                                  ORDER BY salary DESC) r\n  FROM employees e) t\nWHERE r <= 2;",
    },
    enterprise: "Top products per region, the latest status per shipment, the best offer per customer. It's one of the most frequently asked SQL interview patterns.",
    pitfalls: ["Choose ROW_NUMBER (exactly N), RANK or DENSE_RANK (ties included) on purpose."],
  },
  {
    id: "pivot",
    title: "Pivot (rows → columns)",
    category: "Analytics",
    definition:
      "Pivoting turns the values of one column into several columns, each holding an aggregate. Oracle has a PIVOT clause. In PostgreSQL you use conditional aggregation with FILTER (or the crosstab extension).",
    syntax: {
      postgres: "SELECT segment,\n  COUNT(*) FILTER (WHERE status = 'DELIVERED') AS delivered,\n  COUNT(*) FILTER (WHERE status = 'PENDING')   AS pending\nFROM orders JOIN customers USING (customer_id)\nGROUP BY segment;",
      oracle: "SELECT * FROM (SELECT segment, status\n               FROM orders JOIN customers USING (customer_id))\nPIVOT (COUNT(*) FOR status IN ('DELIVERED' AS delivered,\n                               'PENDING'   AS pending));",
    },
    enterprise: "Management reports and spreadsheet-style exports (months as columns, statuses as columns). SUM(CASE WHEN …) is the portable form that works in every database.",
    pitfalls: ["The column list is fixed when the SQL is written. Dynamic pivots need dynamic SQL."],
  },

  /* ------------------------------------------------------- Hierarchies */
  {
    id: "cte",
    title: "Common Table Expressions (WITH)",
    category: "Hierarchies",
    definition: "WITH name AS (query) defines a named subquery that exists for one statement. CTEs make complex SQL readable as a pipeline of named steps, and a CTE can be referenced more than once.",
    syntax: {
      postgres: "WITH dept_totals AS (\n  SELECT dept_id, SUM(salary) AS total\n  FROM employees GROUP BY dept_id\n)\nSELECT * FROM dept_totals\nWHERE total > (SELECT AVG(total) FROM dept_totals);",
      oracle: "WITH dept_totals AS (\n  SELECT dept_id, SUM(salary) AS total\n  FROM employees GROUP BY dept_id\n)\nSELECT * FROM dept_totals\nWHERE total > (SELECT AVG(total) FROM dept_totals);",
    },
    enterprise: "Long analytical queries in dbt models, reports and data-quality checks are written as chains of CTEs, so each step can be reviewed and tested on its own.",
    pitfalls: ["PostgreSQL ≤ 11 always materialized CTEs, which acted as an optimization fence; 12+ inlines them unless you write MATERIALIZED."],
  },
  {
    id: "recursive-cte",
    title: "Recursive CTEs",
    category: "Hierarchies",
    definition:
      "A recursive CTE has an anchor query UNION ALL a recursive query that references the CTE itself. The database repeats the recursive part, feeding each round the rows produced by the previous one, until no new rows appear.",
    syntax: {
      postgres: "WITH RECURSIVE org AS (\n  SELECT emp_id, 1 AS lvl FROM employees WHERE manager_id IS NULL\n  UNION ALL\n  SELECT e.emp_id, o.lvl + 1\n  FROM employees e JOIN org o ON e.manager_id = o.emp_id\n)\nSELECT * FROM org;",
      oracle: "WITH org (emp_id, lvl) AS (   -- no RECURSIVE keyword; column list required\n  SELECT emp_id, 1 FROM employees WHERE manager_id IS NULL\n  UNION ALL\n  SELECT e.emp_id, o.lvl + 1\n  FROM employees e JOIN org o ON e.manager_id = o.emp_id\n)\nSELECT * FROM org;",
    },
    enterprise: "Org charts, bills of materials (which parts make up this aircraft?), category trees, network and dependency graphs, and approval chains.",
    pitfalls: ["Cyclic data loops forever. Track visited nodes or use the CYCLE clause (both databases support it).", "Use UNION ALL, not UNION, unless you really need deduplication at every step."],
  },
  {
    id: "connect-by",
    title: "Oracle CONNECT BY",
    category: "Hierarchies",
    definition:
      "Oracle's proprietary hierarchical query syntax. START WITH picks the root rows; CONNECT BY PRIOR parent = child links each row to its parent. Pseudo-columns: LEVEL (depth), SYS_CONNECT_BY_PATH (path string), CONNECT_BY_ROOT (value from the root), CONNECT_BY_ISLEAF.",
    syntax: {
      postgres: "-- PostgreSQL has no CONNECT BY: use WITH RECURSIVE",
      oracle: "SELECT LPAD(' ', 2 * (LEVEL - 1)) || last_name AS org,\n       SYS_CONNECT_BY_PATH(last_name, '/') AS path\nFROM employees\nSTART WITH manager_id IS NULL\nCONNECT BY PRIOR emp_id = manager_id\nORDER SIBLINGS BY last_name;",
    },
    enterprise: "You'll find it throughout legacy Oracle applications (E-Business Suite, PeopleSoft). Migrating to PostgreSQL means rewriting it as recursive CTEs, which Query Clash's transpiler does for you here.",
    pitfalls: ["PRIOR's position sets the direction: PRIOR emp_id = manager_id walks down, PRIOR manager_id = emp_id walks up.", "Cycles raise ORA-01436 unless you add NOCYCLE."],
  },
  {
    id: "row-generators",
    title: "Row generators & calendars",
    category: "Hierarchies",
    definition: "To report on values that aren't in the data (empty months, missing ids), generate them first and LEFT JOIN the facts onto them.",
    syntax: {
      postgres: "SELECT d::date FROM generate_series(DATE '2024-01-01',\n                                   DATE '2024-12-31',\n                                   INTERVAL '1 day') AS d;",
      oracle: "SELECT DATE '2024-01-01' + LEVEL - 1 AS d\nFROM dual\nCONNECT BY LEVEL <= 366;",
    },
    enterprise: "Gap-free time series for dashboards, capacity planning grids, and test-data generation. Warehouses keep a permanent date dimension table instead.",
    pitfalls: ["COUNT(*) after a LEFT JOIN counts 1 for empty periods. COUNT(fact_column) gives 0."],
  },

  /* ------------------------------------------------------- Performance */
  {
    id: "indexes",
    title: "Indexes",
    category: "Performance",
    definition:
      "An index is a separate data structure, usually a B-tree, that maps key values to row locations so the database can find rows without scanning the whole table. It speeds up reads and adds cost to every write.",
    syntax: {
      postgres: "CREATE INDEX idx_txn_account ON transactions (account_id);\n-- also: UNIQUE, partial (WHERE …), expression, GIN for JSONB",
      oracle: "CREATE INDEX idx_txn_account ON transactions (account_id);\n-- also: UNIQUE, function-based, BITMAP (warehouses)",
    },
    enterprise:
      "Index design is the biggest performance lever in OLTP. Index foreign keys and frequent filter/sort columns, and use composite indexes that match query patterns (equality columns first, then range). Remove unused indexes; each one slows every INSERT.",
    pitfalls: [
      "A composite index (a, b) helps WHERE a = … but usually not WHERE b = ….",
      "Functions on the column (UPPER(email) = …) skip a plain index. Create a function-based / expression index instead.",
    ],
    quiz: { q: "Which predicate can use an index on order_date?", options: ["TO_CHAR(order_date,'YYYY') = '2024'", "order_date >= DATE '2024-01-01'", "order_date + 1 > SYSDATE", "TRUNC(order_date) = …"], answer: 1, why: "Only a bare column compared with a value is sargable." },
  },
  {
    id: "composite-index",
    title: "Composite indexes",
    category: "Performance",
    definition:
      "A composite (multi-column) index is sorted by its first column, then by the second within equal first values, and so on. It serves any query that filters on a leftmost prefix of its columns, and can return rows already sorted by the following columns.",
    syntax: {
      postgres: "CREATE INDEX idx_orders_cust_date ON orders (customer_id, order_date);\n-- mixed order: ON orders (status, order_date DESC)",
      oracle: "CREATE INDEX idx_orders_cust_date ON orders (customer_id, order_date);\n-- Oracle can also skip-scan a leading column with few distinct values",
    },
    enterprise:
      "Put equality columns first, then the range or sort column. One well-chosen composite index usually replaces several single-column ones, and drops the redundant prefix index that would only slow down writes.",
    pitfalls: [
      "(a, b) helps WHERE a = … and WHERE a = … AND b > …, but not WHERE b = … on its own.",
      "An index on (a) is redundant next to (a, b): drop it to speed up INSERT and UPDATE.",
    ],
  },
  {
    id: "expression-index",
    title: "Expression / function-based indexes",
    category: "Performance",
    definition:
      "An expression index stores the result of an expression (UPPER(email), a date truncation, a JSON field) instead of the raw column, so predicates that use exactly that expression become sargable.",
    syntax: {
      postgres: "CREATE INDEX idx_cust_email_upper ON customers (UPPER(email));\n-- query must use the same expression:\nWHERE UPPER(email) = 'A@B.COM'",
      oracle: "CREATE INDEX idx_cust_email_upper ON customers (UPPER(email));\n-- function-based index; the function must be deterministic",
    },
    enterprise:
      "Case-insensitive logins, normalised phone numbers and extracted JSON keys are the classic uses. Often a generated column or a case-insensitive collation is the cleaner long-term fix.",
    pitfalls: [
      "The query must repeat the indexed expression exactly; LOWER(email) does not match an index on UPPER(email).",
      "The expression must be immutable / deterministic, or the index could go stale.",
    ],
  },
  {
    id: "covering-index",
    title: "Covering indexes & index-only scans",
    category: "Performance",
    definition:
      "A covering index contains every column a query needs, so the database answers from the index without visiting the table. The plan shows an Index Only Scan (PostgreSQL) or INDEX RANGE SCAN without TABLE ACCESS BY ROWID (Oracle).",
    syntax: {
      postgres: "CREATE INDEX idx_orders_cover ON orders (customer_id, status) INCLUDE (order_id);\nEXPLAIN SELECT order_id FROM orders WHERE customer_id = 7 AND status = 'SHIPPED';",
      oracle: "CREATE INDEX idx_orders_cover ON orders (customer_id, status, order_id);\n-- Oracle has no INCLUDE: add the extra columns to the key",
    },
    enterprise:
      "Hot read paths (lists, lookups behind an API) are often covered on purpose. The price is a bigger index and slower writes, so cover only the queries that matter.",
    pitfalls: [
      "SELECT * defeats covering: one extra column forces a table visit.",
      "PostgreSQL index-only scans also need an up-to-date visibility map, so VACUUM matters.",
    ],
  },
  {
    id: "sargable",
    title: "Sargable predicates",
    category: "Performance",
    definition:
      "A predicate is sargable (Search-ARGument-able) when the database can use an index to evaluate it. That means the column must appear bare on one side: col = x, col > x, col LIKE 'abc%'.",
    syntax: {
      postgres: "-- not sargable\nWHERE TO_CHAR(order_date, 'YYYY-MM') = '2024-06'\n-- sargable\nWHERE order_date >= DATE '2024-06-01'\n  AND order_date <  DATE '2024-07-01'",
      oracle: "-- not sargable\nWHERE TRUNC(order_date, 'MM') = DATE '2024-06-01'\n-- sargable\nWHERE order_date >= DATE '2024-06-01'\n  AND order_date <  DATE '2024-07-01'",
    },
    enterprise: "Rewriting non-sargable filters is a common one-line fix that takes a query from minutes to milliseconds.",
    pitfalls: ["Implicit type conversion (comparing a VARCHAR column with a number) wraps the column in a conversion and disables the index."],
  },
  {
    id: "explain",
    title: "EXPLAIN & execution plans",
    category: "Performance",
    definition:
      "The optimizer turns SQL into an execution plan: which indexes to use, the join order and the join methods (nested loop, hash, merge). EXPLAIN shows the plan and its estimated cost; EXPLAIN ANALYZE (PostgreSQL) also runs the query and shows the real timings.",
    syntax: {
      postgres: "EXPLAIN ANALYZE\nSELECT * FROM orders WHERE customer_id = 7;",
      oracle: "EXPLAIN PLAN FOR\nSELECT * FROM orders WHERE customer_id = 7;\nSELECT * FROM TABLE(DBMS_XPLAN.DISPLAY);",
    },
    enterprise:
      "Performance tuning starts with the plan: look for full scans on big tables, row-count estimates far off from reality (stale statistics), and nested loops over large inputs. The battle arena rewards lower-cost plans with bonus damage.",
    pitfalls: ["Cost is a planner estimate, not time. Compare plans for the same query shape.", "Statistics must be current: ANALYZE (PostgreSQL) / DBMS_STATS.GATHER_TABLE_STATS (Oracle)."],
  },
  {
    id: "materialized-views",
    title: "Materialized views",
    category: "Performance",
    definition: "A materialized view stores the result of a query physically, like a table, and is refreshed on demand or on a schedule. Reads are instant; the data is only as fresh as the last refresh.",
    syntax: {
      postgres: "CREATE MATERIALIZED VIEW monthly_revenue AS SELECT …;\nREFRESH MATERIALIZED VIEW CONCURRENTLY monthly_revenue;",
      oracle: "CREATE MATERIALIZED VIEW monthly_revenue\nBUILD IMMEDIATE REFRESH FAST ON COMMIT AS SELECT …;\n-- EXEC DBMS_MVIEW.REFRESH('MONTHLY_REVENUE');",
    },
    enterprise: "Dashboards and APIs read precomputed aggregates. Oracle can refresh incrementally (FAST, using materialized view logs) and even rewrite queries to use MVs automatically.",
    pitfalls: ["Stale data: agree on freshness with the business.", "PostgreSQL REFRESH … CONCURRENTLY requires a unique index on the MV."],
  },
  {
    id: "partitioning",
    title: "Partitioning",
    category: "Performance",
    definition: "Partitioning splits one logical table into physical pieces by a key (range of dates, list of regions, hash). Queries that filter on the key skip irrelevant partitions (partition pruning).",
    syntax: {
      postgres: "CREATE TABLE events (id BIGINT, created DATE, …)\nPARTITION BY RANGE (created);\nCREATE TABLE events_2024 PARTITION OF events\n  FOR VALUES FROM ('2024-01-01') TO ('2025-01-01');",
      oracle: "CREATE TABLE events (id NUMBER, created DATE, …)\nPARTITION BY RANGE (created)\nINTERVAL (NUMTOYMINTERVAL(1, 'MONTH'))\n(PARTITION p0 VALUES LESS THAN (DATE '2024-01-01'));",
    },
    enterprise: "Billion-row fact tables, audit logs and time series. Old data is archived by detaching or dropping a partition, which is instant compared with DELETE.",
    pitfalls: ["Queries that don't filter on the partition key scan every partition."],
  },

  /* -------------------------------------------------------- Modern SQL */
  {
    id: "json",
    title: "JSON in SQL",
    category: "Modern SQL",
    definition:
      "Both databases store and query JSON documents. The SQL/JSON standard functions JSON_VALUE (a scalar), JSON_QUERY (an object or array), JSON_TABLE (rows) and JSON_EXISTS work in Oracle 12c+ and PostgreSQL 17+. PostgreSQL also has jsonb operators (->, ->>, @>) and GIN indexes.",
    syntax: {
      postgres: "SELECT details->>'priority' AS priority,\n       (details->>'weight_kg')::numeric AS kg\nFROM shipments\nWHERE details @> '{\"fragile\": true}';",
      oracle: "SELECT JSON_VALUE(details, '$.priority') AS priority,\n       JSON_VALUE(details, '$.weight_kg' RETURNING NUMBER) AS kg\nFROM shipments\nWHERE JSON_EXISTS(details, '$?(@.fragile == true)');",
    },
    enterprise: "Event payloads, flexible product attributes and API responses stored next to relational data, so one database serves both. Index the paths you filter on (a GIN index in PostgreSQL, a JSON search index in Oracle).",
    pitfalls: ["Don't put core, frequently-joined attributes in JSON; they deserve real columns and constraints.", "->> returns text; cast it before comparing numbers."],
  },
  {
    id: "string-functions",
    title: "String functions",
    category: "Modern SQL",
    definition: "Common text functions exist in both databases with small differences: UPPER/LOWER/INITCAP, TRIM, LPAD/RPAD, REPLACE, SUBSTR, LENGTH, and concatenation with ||.",
    syntax: {
      postgres: "SELECT UPPER(last_name), SUBSTR(email, 1, 5),\n       STRPOS(email, '@'), first_name || ' ' || last_name\nFROM employees;",
      oracle: "SELECT UPPER(last_name), SUBSTR(email, 1, 5),\n       INSTR(email, '@'), first_name || ' ' || last_name\nFROM employees;",
    },
    enterprise: "Data cleansing in ETL (TRIM, UPPER, REGEXP_REPLACE), building display names, and masking PII (RPAD(SUBSTR(card, -4), 16, '*')).",
    pitfalls: ["Oracle: 'a' || NULL = 'a'. PostgreSQL: 'a' || NULL = NULL.", "REGEXP_REPLACE replaces all matches in Oracle but only the first in PostgreSQL unless you pass 'g'."],
  },
  {
    id: "dual",
    title: "DUAL & SELECT without FROM",
    category: "Modern SQL",
    definition: "DUAL is Oracle's one-row, one-column dummy table, used to evaluate expressions (SELECT SYSDATE FROM dual). PostgreSQL, and Oracle 23ai, simply allow SELECT without FROM.",
    syntax: { postgres: "SELECT CURRENT_DATE, 2 + 2;", oracle: "SELECT SYSDATE, 2 + 2 FROM dual;" },
    enterprise: "Common in Oracle scripts for sequence calls (SELECT seq.NEXTVAL FROM dual), row generators and quick calculations.",
    pitfalls: ["Code that expects DUAL must be rewritten when migrating to PostgreSQL (or you create a compatibility view)."],
  },
  {
    id: "plsql",
    title: "PL/SQL vs PL/pgSQL",
    category: "Modern SQL",
    definition:
      "Both databases include a procedural language for stored procedures, functions and triggers: PL/SQL (Oracle) and PL/pgSQL (PostgreSQL). They look similar (DECLARE / BEGIN / EXCEPTION / END) but differ in packages, error handling and cursors.",
    syntax: {
      postgres: "CREATE FUNCTION raise_salary(p_id INT, p_pct NUMERIC)\nRETURNS void LANGUAGE plpgsql AS $$\nBEGIN\n  UPDATE employees SET salary = salary * (1 + p_pct/100)\n  WHERE emp_id = p_id;\nEND $$;",
      oracle: "CREATE OR REPLACE PROCEDURE raise_salary(p_id NUMBER, p_pct NUMBER) AS\nBEGIN\n  UPDATE employees SET salary = salary * (1 + p_pct/100)\n  WHERE emp_id = p_id;\nEND;\n/",
    },
    enterprise: "Large Oracle shops keep critical business logic in PL/SQL packages. Migrating to PostgreSQL means converting packages into schemas of functions, which is the most expensive part of most migrations.",
    pitfalls: ["Row-by-row loops ('slow-by-slow') are much slower than one set-based SQL statement."],
  },
  {
    id: "pl-functions",
    title: "Stored functions and procedures",
    category: "Procedural",
    definition: "A stored function is code kept in the database that returns a value and can be used inside a query. A procedure is run with CALL (or from a PL/SQL block) for what it does, and can take part in transaction control.",
    syntax: { postgres: "CREATE FUNCTION net(p numeric) RETURNS numeric\nLANGUAGE plpgsql IMMUTABLE AS $$\nBEGIN\n  RETURN p * 0.8;\nEND $$;\n\nCALL close_month(2026, 11);  -- a procedure", oracle: "CREATE OR REPLACE FUNCTION net(p NUMBER) RETURN NUMBER\nDETERMINISTIC IS\nBEGIN\n  RETURN p * 0.8;\nEND;\n/\nBEGIN close_month(2026, 11); END;\n/" },
    enterprise: "Code in the database saves round trips and gives several applications one definition of a rule. The price is that it is versioned, tested and scaled with the database, so teams keep it small and ship it through migrations.",
    pitfalls: ["A function called once per row in a large query adds its cost to every row.", "Declaring a PostgreSQL function IMMUTABLE when it reads tables can give stale or wrong results."],
    dialectNotes: "PostgreSQL has had procedures since version 11; a PostgreSQL function cannot COMMIT. Oracle groups related code in packages, which PostgreSQL lacks (schemas are the usual substitute).",
    quiz: { q: "What can a PostgreSQL procedure do that a function cannot?", options: ["Return a value", "Commit or roll back inside its body (when CALLed outside an explicit transaction block)", "Read tables", "Use loops"], answer: 1, why: "Procedures run by CALL may end transactions, as long as the CALL is not inside an explicit transaction block. Functions always run inside the caller's transaction." },
  },
  {
    id: "pl-triggers",
    title: "Triggers",
    category: "Procedural",
    definition: "A trigger is code the database runs by itself when rows are inserted, updated or deleted. It can run BEFORE or AFTER the change, once per row or once per statement. Row triggers see the old and new versions of the row.",
    syntax: { postgres: "CREATE FUNCTION touch() RETURNS trigger\nLANGUAGE plpgsql AS $$\nBEGIN\n  NEW.updated_at := now();\n  RETURN NEW;\nEND $$;\n\nCREATE TRIGGER t_touch BEFORE UPDATE ON orders\nFOR EACH ROW EXECUTE FUNCTION touch();", oracle: "CREATE OR REPLACE TRIGGER t_touch\nBEFORE UPDATE ON orders\nFOR EACH ROW\nBEGIN\n  :NEW.updated_at := SYSTIMESTAMP;\nEND;\n/" },
    enterprise: "Used for audit trails and for invariants no constraint can express. Because they run invisibly, a bulk load or a migration can become much slower, or surprise whoever did not know the trigger existed.",
    pitfalls: ["In a BEFORE row trigger, returning NULL in PostgreSQL silently skips that row.", "Prefer a constraint when one can express the rule: it is simpler and also checks existing data."],
    dialectNotes: "PostgreSQL attaches a separate trigger function and refers to OLD and NEW; Oracle writes the body in the trigger and uses :OLD and :NEW. An Oracle row trigger that queries its own table can raise ORA-04091 (mutating table).",
    quiz: { q: "An UPDATE changes no rows. Which triggers on that table fire for it?", options: ["Row-level only", "Statement-level only", "Both", "Neither"], answer: 1, why: "A statement-level trigger fires once per statement even when nothing matched. A row-level trigger fires once per affected row, so zero times here." },
  },
  {
    id: "pl-cursors",
    title: "Cursors and loops",
    category: "Procedural",
    definition: "A cursor is a position in a query's result that code advances row by row with OPEN, FETCH and CLOSE. A query FOR loop manages a cursor for you.",
    syntax: { postgres: "FOR r IN SELECT id, qty FROM orders ORDER BY id LOOP\n  RAISE NOTICE '% %', r.id, r.qty;\nEND LOOP;", oracle: "DECLARE\n  CURSOR c IS SELECT id, qty FROM orders ORDER BY id;\nBEGIN\n  FOR r IN c LOOP\n    DBMS_OUTPUT.PUT_LINE(r.id || ' ' || r.qty);\n  END LOOP;\nEND;\n/" },
    enterprise: "Cursors suit work that must go in order or in batches, or that calls something per row. When one UPDATE, window function or MERGE can express the job, it is usually far faster.",
    pitfalls: ["Row-by-row processing is often the slowest way to do set work.", "An explicitly opened cursor left unclosed holds resources until the transaction or session ends."],
    dialectNotes: "PL/SQL adds BULK COLLECT and FORALL to move rows in batches and reduce switching between the PL/SQL and SQL engines.",
    quiz: { q: "Which is usually fastest for raising every salary in a department by 5%?", options: ["A cursor loop updating one row at a time", "A single UPDATE with a WHERE clause", "One function call per employee", "A trigger"], answer: 1, why: "One set-based statement avoids a round through the procedural engine for each row." },
  },
  {
    id: "pl-exceptions",
    title: "Exception handling",
    category: "Procedural",
    definition: "An EXCEPTION section catches errors raised in its BEGIN block and runs a handler instead of failing the whole statement. Handlers name the conditions they deal with.",
    syntax: { postgres: "BEGIN\n  INSERT INTO users(email) VALUES (p_email);\nEXCEPTION\n  WHEN unique_violation THEN\n    RETURN 'duplicate';\nEND;", oracle: "BEGIN\n  INSERT INTO users(email) VALUES (p_email);\nEXCEPTION\n  WHEN DUP_VAL_ON_INDEX THEN\n    RETURN 'duplicate';\nEND;" },
    enterprise: "Handle the errors you expect (a duplicate key, a missing row) and let the rest surface. A catch-all that hides errors turns a failed write into silent data loss.",
    pitfalls: ["WHEN OTHERS without re-raising hides real failures.", "In PostgreSQL, entering a block with an EXCEPTION clause starts a subtransaction, which costs something inside a hot loop."],
    dialectNotes: "PostgreSQL rolls back the block's database changes when it catches an error. In PL/SQL, the failed statement is rolled back, but earlier statements in the block stay. PostgreSQL's SELECT INTO stays silent on no rows unless STRICT; Oracle raises NO_DATA_FOUND.",
    quiz: { q: "In PL/pgSQL, SELECT … INTO (without STRICT) finds no row. What happens?", options: ["It raises NO_DATA_FOUND", "The variable is set to NULL and execution continues", "The function returns at once", "The variable keeps its old value"], answer: 1, why: "Without STRICT the target is set to NULL and FOUND is false. Oracle would raise NO_DATA_FOUND." },
  },
  {
    id: "n-plus-one",
    title: "The N+1 query problem",
    category: "Performance",
    definition:
      "N+1 happens when code runs one query to fetch N parent rows and then one more query per row to fetch its children: N+1 round trips instead of one. Fix it with a join (or one query using IN) so the database does the looping.",
    syntax: {
      postgres: "-- N+1: SELECT * FROM customers;  then per row:\n--   SELECT COUNT(*) FROM orders WHERE customer_id = ?\n-- one query instead:\nSELECT c.name, COUNT(o.order_id)\nFROM customers c LEFT JOIN orders o ON o.customer_id = c.customer_id\nGROUP BY c.customer_id, c.name;",
      oracle: "-- N+1: SELECT * FROM customers;  then per row:\n--   SELECT COUNT(*) FROM orders WHERE customer_id = :1\n-- one query instead:\nSELECT c.name, COUNT(o.order_id)\nFROM customers c LEFT JOIN orders o ON o.customer_id = c.customer_id\nGROUP BY c.customer_id, c.name;",
    },
    enterprise:
      "ORMs create N+1 by accident when they lazy-load a relation inside a loop. Each query is fast, so it only shows up under load; look for it in query logs as the same statement repeated with different parameters.",
    pitfalls: [
      "Use LEFT JOIN when parents without children must still appear; an inner join drops them.",
      "Joining two child tables at once multiplies rows; aggregate each child separately first.",
    ],
  },
  {
    id: "select-star",
    title: "SELECT * and why to avoid it",
    category: "Performance",
    definition:
      "SELECT * returns every column, including ones the caller never uses. That moves more data, defeats covering indexes (index-only scans), and breaks code when columns are added, dropped or reordered.",
    syntax: {
      postgres: "-- avoid\nSELECT * FROM customers WHERE country = 'Germany';\n-- prefer\nSELECT name, city FROM customers WHERE country = 'Germany';",
      oracle: "-- avoid\nSELECT * FROM customers WHERE country = 'Germany';\n-- prefer\nSELECT name, city FROM customers WHERE country = 'Germany';",
    },
    enterprise:
      "Production queries name their columns. SELECT * is fine for ad-hoc exploration and inside EXISTS subqueries, where the column list is ignored.",
    pitfalls: [
      "In INSERT ... SELECT *, a new column silently shifts or breaks the mapping.",
      "Large text or LOB columns make SELECT * especially expensive.",
    ],
  },
  {
    id: "implicit-conversion",
    title: "Implicit conversions and casts on columns",
    category: "Performance",
    definition:
      "If a predicate compares columns and values of different types, or wraps the column in CAST or a function, the database converts the column for every row and cannot use a plain index on it. Convert the constant, not the column.",
    syntax: {
      postgres: "-- not sargable\nWHERE CAST(customer_id AS VARCHAR(10)) = '5'\n-- sargable\nWHERE customer_id = 5",
      oracle: "-- Oracle also converts the VARCHAR2 column when compared with a number:\nWHERE phone = 5551234  -- implicit TO_NUMBER(phone)\n-- sargable\nWHERE phone = '5551234'",
    },
    enterprise:
      "Mismatched parameter types from application drivers (a number bound as text, or the other way round) are a common cause of sudden full scans after a deploy.",
    pitfalls: [
      "Oracle converts the VARCHAR2 side to a number when the other side is numeric, and can raise ORA-01722 on rows that do not convert.",
      "PostgreSQL rejects many mismatches outright instead of converting silently, but explicit casts on the column still block indexes.",
    ],
    dialectNotes: "Oracle's implicit conversions are far more permissive than PostgreSQL's, so type mismatches hide longer there.",
  },
  ...MYSQL_CODEX,

  /* ------------------------------------------------- Window functions, depth */
  {
    id: "window-frames",
    title: "Window frames: ROWS, RANGE, GROUPS",
    category: "Analytics",
    definition:
      "A frame says which rows of the partition an aggregate sees for the current row. ROWS counts physical rows. RANGE compares values of the ORDER BY key, so rows with the same key (peers) are always included together and an offset such as 29 PRECEDING means a distance in key units. GROUPS counts whole groups of peers. With ORDER BY and no frame clause, the default is RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW.",
    syntax: {
      postgres: "SUM(amount) OVER (ORDER BY txn_date, txn_id\n                 ROWS BETWEEN 2 PRECEDING AND CURRENT ROW)\n\n-- RANGE with an offset needs one numeric (or date/interval) key:\nSUM(amount) OVER (ORDER BY day_no RANGE BETWEEN 29 PRECEDING AND CURRENT ROW)\n\n-- GROUPS: the current peer group and the one before it\nSUM(amount) OVER (ORDER BY txn_date GROUPS BETWEEN 1 PRECEDING AND CURRENT ROW)",
      oracle: "SUM(amount) OVER (ORDER BY txn_date, txn_id\n                 ROWS BETWEEN 2 PRECEDING AND CURRENT ROW)\n\n-- RANGE on a DATE key accepts a day count or an interval:\nSUM(amount) OVER (ORDER BY txn_date RANGE BETWEEN INTERVAL '29' DAY PRECEDING AND CURRENT ROW)",
    },
    enterprise:
      "Running balances want ROWS over a unique ordering. Rolling windows measured in time (last 7 days, last 30 days) want RANGE, because a quiet week has fewer rows but the same calendar span. Reviewers often ask why a running total jumps by two rows at once: the answer is the RANGE default meeting a tie.",
    pitfalls: [
      "A running total ordered by a non-unique column with the default RANGE frame adds all tied rows at once. Add a unique tie-breaker and use ROWS.",
      "ROWS BETWEEN 29 PRECEDING is 30 rows, not 30 days. Months with few rows silently widen the time span.",
      "RANGE with a numeric offset needs exactly one ORDER BY key. GROUPS accepts several keys.",
    ],
    dialectNotes:
      "As of November 2026: PostgreSQL supports ROWS, RANGE and GROUPS (GROUPS and EXCLUDE since PostgreSQL 11), and RANGE with offsets on numeric, date and interval keys. Oracle documents ROWS, RANGE and GROUPS (GROUPS since 21c), and RANGE on a DATE key takes a number of days or an INTERVAL. Check your release before relying on GROUPS in Oracle.",
    quiz: { q: "A running SUM(x) OVER (ORDER BY d) has two rows with the same d. What do both rows show?", options: ["Their own running totals one after the other", "The same total, including both rows", "NULL for the second row", "An error"], answer: 1, why: "The default frame is RANGE, so peers (same d) are all inside the frame of each other. Add a unique tie-breaker and use ROWS to get one step per row." },
  },
  {
    id: "last-value-trap",
    title: "The LAST_VALUE trap",
    category: "Analytics",
    definition:
      "FIRST_VALUE looks at the start of the frame and LAST_VALUE at its end. Because the default frame ends at the current row, LAST_VALUE(x) OVER (ORDER BY y) simply returns the current row's value (or its last peer's). To read the last row of the whole partition, extend the frame to UNBOUNDED FOLLOWING.",
    syntax: {
      postgres: "SELECT emp_id, salary,\n  LAST_VALUE(salary) OVER (\n    PARTITION BY dept_id ORDER BY salary\n    ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) AS dept_top\nFROM employees;\n\n-- often simpler: reverse the order and use FIRST_VALUE\nFIRST_VALUE(salary) OVER (PARTITION BY dept_id ORDER BY salary DESC)",
      oracle: "SELECT emp_id, salary,\n  LAST_VALUE(salary) OVER (\n    PARTITION BY dept_id ORDER BY salary\n    ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) AS dept_top\nFROM employees;\n\n-- Oracle also offers KEEP (DENSE_RANK LAST ORDER BY ...) in aggregates.",
    },
    enterprise: "Used to fill 'latest known value' columns, compare each row with the period end, and compute 'distance from best'. It is a favourite interview trap because the wrong query runs without an error.",
    pitfalls: [
      "No error is raised for the default frame: the output is just quietly wrong.",
      "NULLs: FIRST_VALUE and LAST_VALUE return NULL if the edge row is NULL, unless you ask to skip NULLs (Oracle has IGNORE NULLS; check your PostgreSQL release before relying on it, as support for it is recent).",
    ],
    quiz: { q: "What does LAST_VALUE(salary) OVER (ORDER BY salary) return with the default frame?", options: ["The maximum salary", "The current row's salary (or its last tied peer)", "The previous row's salary", "NULL"], answer: 1, why: "The default frame ends at the current row (plus peers), so the last value inside the frame is the current salary." },
  },
  {
    id: "ntile-cume-dist",
    title: "NTILE, PERCENT_RANK, CUME_DIST",
    category: "Analytics",
    definition:
      "NTILE(n) deals the ordered rows into n buckets whose sizes differ by at most one; the first buckets take the extra rows (26 rows into 4 gives 7, 7, 6, 6). PERCENT_RANK is (rank - 1) / (rows - 1), from 0 to 1. CUME_DIST is the share of rows at or below the current value, so the largest value gives 1. Tied rows get the same PERCENT_RANK and CUME_DIST.",
    syntax: {
      postgres: "SELECT emp_id, salary,\n  NTILE(4)       OVER (ORDER BY salary DESC) AS quartile,\n  PERCENT_RANK() OVER (ORDER BY salary)      AS pct_rank,\n  CUME_DIST()    OVER (ORDER BY salary)      AS cume\nFROM employees;",
      oracle: "SELECT emp_id, salary,\n  NTILE(4)       OVER (ORDER BY salary DESC) AS quartile,\n  PERCENT_RANK() OVER (ORDER BY salary)      AS pct_rank,\n  CUME_DIST()    OVER (ORDER BY salary)      AS cume\nFROM employees;",
    },
    enterprise: "Quartile and decile reports, 'top 10% of customers', latency percentile buckets and score banding. For exact percentile values use PERCENTILE_CONT / PERCENTILE_DISC instead.",
    pitfalls: [
      "NTILE splits by row position, not by value: equal salaries can land in different buckets.",
      "PERCENT_RANK of a single-row partition is 0 (the formula would divide by zero, so it is defined as 0).",
      "ROUND on these results needs NUMERIC in PostgreSQL: they are double precision there.",
    ],
    quiz: { q: "NTILE(4) over 10 rows gives bucket sizes:", options: ["3, 3, 2, 2", "2, 2, 3, 3", "3, 3, 3, 1", "2, 3, 3, 2"], answer: 0, why: "10 = 4 × 2 + 2, so the first two buckets receive one extra row each: 3, 3, 2, 2." },
  },
  /* ------------------------------------------------- Recursive CTEs, depth */
  {
    id: "bom-rollup",
    title: "Bill-of-materials roll-up",
    category: "Hierarchies",
    definition:
      "A bill of materials is a tree (really a graph) of parts: each link says how many of a child go into one parent. To total the raw parts for one finished product, walk down from the product and multiply the link quantities along each path, then add up the quantities that reach the same raw part by different paths.",
    syntax: {
      postgres: "WITH RECURSIVE parts (part, qty) AS (\n  SELECT child, qty FROM bom WHERE parent = 'BIKE'\n  UNION ALL\n  SELECT b.child, p.qty * b.qty\n  FROM bom b JOIN parts p ON b.parent = p.part\n)\nSELECT part, SUM(qty) FROM parts\nWHERE part NOT IN (SELECT parent FROM bom)\nGROUP BY part;",
      oracle: "WITH parts (part, qty) AS (\n  SELECT child, qty FROM bom WHERE parent = 'BIKE'\n  UNION ALL\n  SELECT b.child, p.qty * b.qty\n  FROM bom b JOIN parts p ON b.parent = p.part\n)\nSELECT part, SUM(qty) FROM parts\nWHERE part NOT IN (SELECT parent FROM bom)\nGROUP BY part;",
    },
    enterprise: "Manufacturing cost roll-ups, 'what must I order to build 500 units', software dependency counts and recipe scaling. Interviewers use it to see whether you multiply down a path and add across paths.",
    pitfalls: [
      "UNION instead of UNION ALL silently merges two different paths that produce an identical row, so the totals come out too small.",
      "Adding the link quantity without multiplying by the parent's quantity gives the count per direct parent, not per finished product.",
      "NOT IN with a column that can be NULL returns nothing. Here `parent` is never NULL, but guard it in real schemas.",
    ],
    quiz: { q: "One BIKE has 2 WHEELs, each WHEEL has 1 HUB, each HUB has 6 BOLTs. How many BOLTs come from the wheels?", options: ["6", "8", "12", "9"], answer: 2, why: "Multiply along the path: 2 wheels × 1 hub × 6 bolts = 12. Add that to the bolts reaching the bike by other paths." },
  },
  {
    id: "recursive-cycle-guard",
    title: "Cycle guards in recursive queries",
    category: "Hierarchies",
    definition:
      "If the data can contain a loop (a follows b follows a), a recursive CTE keeps producing rows and never ends. A guard remembers the path walked so far and refuses to step onto a node already on it. Both databases also have a CYCLE clause that does this bookkeeping for you.",
    syntax: {
      postgres: "WITH RECURSIVE reach (node, trail) AS (\n  SELECT dst, ',1,' || dst || ',' FROM links WHERE src = 1\n  UNION ALL\n  SELECT l.dst, r.trail || l.dst || ','\n  FROM links l JOIN reach r ON l.src = r.node\n  WHERE r.trail NOT LIKE '%,' || l.dst || ',%'\n)\nSELECT DISTINCT node FROM reach;\n\n-- or the SQL-standard clause (PostgreSQL 14+):\n-- ... CYCLE node SET is_cycle USING path",
      oracle: "WITH reach (node, trail) AS (\n  SELECT dst, ',1,' || dst || ',' FROM links WHERE src = 1\n  UNION ALL\n  SELECT l.dst, r.trail || l.dst || ','\n  FROM links l JOIN reach r ON l.src = r.node\n  WHERE r.trail NOT LIKE '%,' || l.dst || ',%'\n)\nSELECT DISTINCT node FROM reach;\n\n-- or: ... CYCLE node SET is_cycle TO 'Y' DEFAULT 'N'",
    },
    enterprise: "Follower graphs, dependency graphs, permission inheritance and bad org-chart data all contain loops sooner or later. A recursive query without a guard can run until the statement times out and take a database with it.",
    pitfalls: [
      "A depth limit (`WHERE depth < 5`) stops the loop but also cuts off legitimately deep nodes. A path guard is exact.",
      "UNION (not ALL) removes duplicate rows and so can end a loop on a plain node list, but Oracle does not allow UNION in the recursive member, and it breaks as soon as you carry a path or a cost.",
      "A trail made of ids needs delimiters: '12' LIKE '%2%' is true, ',12,' LIKE '%,2,%' is not.",
    ],
    dialectNotes:
      "As of November 2026: PostgreSQL has the SQL-standard SEARCH and CYCLE clauses since version 14. Oracle has had them since 11g Release 2, with the syntax CYCLE col SET flag TO 'Y' DEFAULT 'N'. The LIKE trail guard in the missions works on both without either clause.",
    quiz: { q: "Why delimit ids in a trail string, like ',1,2,4,'?", options: ["It makes the string shorter", "So node 2 is not found inside node 12", "Oracle requires commas", "LIKE is case sensitive"], answer: 1, why: "Without delimiters, '%2%' matches inside '12' and the guard would wrongly block node 2." },
  },
  {
    id: "recursive-series",
    title: "Generating series with recursion",
    category: "Hierarchies",
    definition:
      "A recursive CTE with no table in it can manufacture rows: an anchor with the first value and a step that adds one, stopping at a bound. It is the portable way to build a calendar of days so a report can show days with zero rows, using a LEFT JOIN to the facts.",
    syntax: {
      postgres: "WITH RECURSIVE cal (cal_day) AS (\n  SELECT DATE '2024-03-01'\n  UNION ALL\n  SELECT cal_day + 1 FROM cal WHERE cal_day < DATE '2024-03-10'\n)\nSELECT * FROM cal;\n\n-- PostgreSQL shortcut:\nSELECT d::date FROM generate_series(DATE '2024-03-01', DATE '2024-03-10', INTERVAL '1 day') AS d;",
      oracle: "WITH cal (cal_day) AS (\n  SELECT DATE '2024-03-01' FROM dual\n  UNION ALL\n  SELECT cal_day + 1 FROM cal WHERE cal_day < DATE '2024-03-10'\n)\nSELECT * FROM cal;\n\n-- Oracle shortcut:\nSELECT DATE '2024-03-01' + LEVEL - 1 FROM dual CONNECT BY LEVEL <= 10;",
    },
    enterprise: "Daily and hourly time series with gaps filled with zero, retention grids, 'days since signup' tables and slot booking all start from a generated calendar, because a GROUP BY over facts can only show days that have facts.",
    pitfalls: [
      "COUNT(*) after a LEFT JOIN counts the calendar row itself, so empty days show 1. Count a column from the fact table.",
      "Taking the bounds from MIN and MAX of the data hides leading and trailing quiet days. Use the reporting window.",
      "Forgetting the stop condition generates rows until the server gives up.",
    ],
    quiz: { q: "After a LEFT JOIN from a calendar to visits, which count shows 0 on an empty day?", options: ["COUNT(*)", "COUNT(1)", "COUNT(cal_day)", "COUNT(v.visit_id)"], answer: 3, why: "COUNT(column) ignores NULLs, and the unmatched side of the LEFT JOIN is NULL. COUNT(*) counts the calendar row itself." },
  },
  {
    id: "transitive-closure",
    title: "Transitive closure",
    category: "Hierarchies",
    definition:
      "The transitive closure of a relation lists every pair connected by a chain of one or more links: if A needs B and B needs C, then A needs C. A recursive CTE computes it by starting from the direct pairs and joining each result back to the links. Different chains to the same node (a diamond) produce duplicate pairs, so deduplicate at the end.",
    syntax: {
      postgres: "WITH RECURSIVE closure (course, req) AS (\n  SELECT course, needs FROM prereqs\n  UNION ALL\n  SELECT c.course, p.needs\n  FROM closure c JOIN prereqs p ON p.course = c.req\n)\nSELECT DISTINCT course, req FROM closure;",
      oracle: "WITH closure (course, req) AS (\n  SELECT course, needs FROM prereqs\n  UNION ALL\n  SELECT c.course, p.needs\n  FROM closure c JOIN prereqs p ON p.course = c.req\n)\nSELECT DISTINCT course, req FROM closure;",
    },
    enterprise: "Course and package prerequisites, 'everything this service depends on', permission inheritance, and impact analysis ('what breaks if this table changes'). It is the standard example for why graph questions need recursion.",
    pitfalls: [
      "The query only terminates on acyclic data. If cycles are possible, add a trail guard or the CYCLE clause.",
      "On a dense graph the number of paths grows far faster than the number of distinct pairs, so the DISTINCT at the end hides a lot of wasted work. Production systems often materialize the closure instead.",
      "Forgetting DISTINCT passes tests on a simple tree and fails in production when a diamond appears.",
    ],
    quiz: { q: "A needs B and C, B needs D, C needs D. How many times does the pair (A, D) appear before DISTINCT?", options: ["0", "1", "3", "2"], answer: 3, why: "One path goes through B and one through C, and the recursion emits a row per path. DISTINCT collapses them to one pair." },
  },
  /* ------------------------------------------------- Query tuning, depth */
  {
    id: "keyset-pagination",
    title: "Keyset (seek) pagination",
    category: "Performance",
    definition:
      "OFFSET pagination makes the database produce and throw away every skipped row, so page 5 000 costs 5 000 pages of work and can shift when rows are inserted. Keyset pagination remembers the sort key of the last row shown and asks for the rows after it, so every page costs the same and an index on the sort key serves it directly.",
    syntax: {
      postgres: "-- index: CREATE INDEX feed_ts_id ON feed (ts DESC, id DESC);\nSELECT id, ts FROM feed\nWHERE (ts, id) < (TIMESTAMP '2026-01-03 07:33:00', 10001)\nORDER BY ts DESC, id DESC\nLIMIT 20;",
      oracle: "SELECT id, ts FROM feed\nWHERE ts < TIMESTAMP '2026-01-03 07:33:00'\n   OR (ts = TIMESTAMP '2026-01-03 07:33:00' AND id < 10001)\nORDER BY ts DESC, id DESC\nFETCH FIRST 20 ROWS ONLY;",
    },
    enterprise: "Infinite-scroll feeds, activity logs, export jobs that walk a big table in batches and API cursors. It is the standard answer to 'your list endpoint gets slower the further you page'.",
    pitfalls: [
      "The sort key must be unique, or ties are skipped or repeated. Add the primary key as a tie-breaker, in the index and in ORDER BY.",
      "Every column in the seek condition must sort in the same direction as ORDER BY. Mixed directions need the expanded OR form and a matching index.",
      "You cannot jump to 'page 400' directly. Keyset suits next/previous navigation, not random page numbers.",
    ],
    dialectNotes:
      "As of December 2026: PostgreSQL accepts the row comparison (a, b) < (x, y) and can use a matching index for it. Oracle does not support row-value inequality, so write the expanded OR form, which is correct on both.",
    quiz: { q: "Why add `id` to a keyset on `ts`?", options: ["To make the query shorter", "Because ts values can repeat and ties would be skipped", "Because Oracle requires it", "To avoid using an index"], answer: 1, why: "Rows with the same ts as the cursor would be skipped by `ts <`; the id tie-breaker gives a total order." },
  },
  {
    id: "or-and-indexes",
    title: "OR conditions and indexes",
    category: "Performance",
    definition:
      "A B-tree index on (a, b) is sorted by a first, so it can seek to a = 7 but not to b = 7: for that it can only read the whole index. A query with `a = 7 OR b = 7` therefore needs a separate index for each side. PostgreSQL then combines the two index results with a bitmap OR; the same result can be written as two queries joined with UNION.",
    syntax: {
      postgres: "CREATE INDEX t_a ON tickets (assignee);\nCREATE INDEX t_b ON tickets (reporter);\nEXPLAIN SELECT id FROM tickets WHERE assignee = 7 OR reporter = 7;\n-- BitmapOr over two Bitmap Index Scans",
      oracle: "CREATE INDEX t_a ON tickets (assignee);\nCREATE INDEX t_b ON tickets (reporter);\nSELECT id FROM tickets WHERE assignee = 7 OR reporter = 7;\n-- Oracle may expand the OR into a concatenation of two index scans",
    },
    enterprise: "'Mine or shared with me', 'sender or recipient', 'owner or assignee' screens. The first index you build for such a screen covers only one side, and the other side silently reads the whole table.",
    pitfalls: [
      "A composite index (a, b) cannot seek on b alone (PostgreSQL may still scan the entire index, which is far slower than a seek). Check the column order against every predicate.",
      "UNION removes duplicates and sorts; if the sides cannot overlap, UNION ALL is cheaper. If they can (assignee = reporter = 7), UNION ALL double counts.",
      "Plans depend on table size and statistics. On a tiny table the planner correctly prefers a sequential scan, so always test on realistic row counts.",
    ],
    dialectNotes: "As of December 2026: PostgreSQL combines indexes with BitmapOr; Oracle's optimizer can use OR-expansion or index combination. The missions grade the PostgreSQL plan only.",
    quiz: { q: "A table has one index on (assignee, reporter). Which filter can it NOT use to find rows quickly?", options: ["assignee = 7", "assignee = 7 AND reporter = 9", "reporter = 7", "assignee = 7 AND reporter > 3"], answer: 2, why: "The index is ordered by assignee first, so a lookup on reporter alone has no starting point." },
  },
  /* ------------------------------------------------- Writes and integrity, depth */
  {
    id: "upsert-counter",
    title: "Upsert that adds (counters)",
    category: "DML",
    definition:
      "An upsert that only inserts-or-overwrites loses information when the row exists: a counter must be increased by the new amount, not replaced. The update branch of an upsert can read both the stored row and the proposed row, so `views = views + new` is a single atomic step that two concurrent writers cannot interleave into a lost update.",
    syntax: {
      postgres: "INSERT INTO page_views (page, views) VALUES ('home', 3)\nON CONFLICT (page) DO UPDATE SET views = page_views.views + EXCLUDED.views;",
      oracle: "MERGE INTO page_views p\nUSING (SELECT 'home' AS page, 3 AS views FROM dual) s ON (p.page = s.page)\nWHEN MATCHED THEN UPDATE SET p.views = p.views + s.views\nWHEN NOT MATCHED THEN INSERT (page, views) VALUES (s.page, s.views);",
    },
    enterprise: "Hit counters, inventory deltas, rate-limit buckets and daily rollups are all 'add to this key, creating it if needed'. Doing it as read, add in the app, write back is the classic lost-update bug.",
    pitfalls: [
      "`DO NOTHING` drops the batch silently for existing keys. `SET views = EXCLUDED.views` overwrites instead of adding.",
      "Within one statement the same key twice in the batch makes `ON CONFLICT DO UPDATE` fail ('cannot affect row a second time'): aggregate the batch by key first.",
      "Under concurrent MERGE on PostgreSQL, a conflicting insert can still raise a unique violation: ON CONFLICT is the safer upsert there.",
    ],
    dialectNotes: "As of December 2026: PostgreSQL has had ON CONFLICT since 9.5 and MERGE since 15; Oracle uses MERGE.",
    quiz: { q: "In `ON CONFLICT (page) DO UPDATE SET views = page_views.views + EXCLUDED.views`, what is EXCLUDED.views?", options: ["The value already stored", "The value proposed by the INSERT", "The sum of both", "Always NULL"], answer: 1, why: "EXCLUDED is the row the INSERT tried to add; the table name refers to the stored row." },
  },
  {
    id: "returning-cte",
    title: "RETURNING and data-modifying CTEs",
    category: "DML",
    definition:
      "In PostgreSQL, INSERT, UPDATE and DELETE can end with RETURNING to hand back the rows they changed, and a `WITH` clause may contain such a statement, feeding its rows into the next one. That makes 'move rows from table A to table B' a single statement that cannot copy without deleting.",
    syntax: {
      postgres: "WITH gone AS (\n  DELETE FROM support_tickets WHERE status = 'closed' RETURNING id, status\n)\nINSERT INTO ticket_archive SELECT id, status FROM gone;",
      oracle: "-- no data-modifying WITH, no RETURNING in plain SQL (only RETURNING ... INTO in PL/SQL)\nINSERT INTO ticket_archive SELECT id, status FROM support_tickets WHERE status = 'closed';\nDELETE FROM support_tickets WHERE status = 'closed';\nCOMMIT;",
    },
    enterprise: "Archiving, job-queue hand-off, 'insert and give me the generated id' and audit trails. The one-statement form removes the window in which a row exists in both places or neither.",
    pitfalls: [
      "Without RETURNING you often need a second query to learn the generated ids, and a race can mix up rows.",
      "In Oracle the two statements must share one transaction, otherwise a crash between them duplicates or loses rows.",
    ],
    dialectNotes: "As of December 2026: PostgreSQL 17 added RETURNING to MERGE and PostgreSQL 18 lets RETURNING reference OLD and NEW values.",
    quiz: { q: "Why does moving rows with INSERT … SELECT followed by DELETE need a transaction?", options: ["DELETE is slow", "A crash or error in between leaves rows in both tables or lost", "INSERT locks the table forever", "It does not"], answer: 1, why: "The two statements are separate: only a transaction makes the pair atomic." },
  },
  {
    id: "update-join",
    title: "Updating from another table",
    category: "DML",
    definition:
      "To set a column from another table you correlate a lookup on the key. The trap is the rows with no match: a scalar subquery returns NULL for them, so an update without a WHERE touches every row and nulls out (or violates NOT NULL on) the unmatched ones. Restrict the update to rows that have a match.",
    syntax: {
      postgres: "UPDATE catalog c SET price = u.new_price\nFROM price_updates u WHERE u.sku = c.sku;",
      oracle: "UPDATE catalog c\nSET price = (SELECT u.new_price FROM price_updates u WHERE u.sku = c.sku)\nWHERE EXISTS (SELECT 1 FROM price_updates u WHERE u.sku = c.sku);",
    },
    enterprise: "Price and address patches, back-fills after a migration, applying a supplier file. Run the matching SELECT first and compare its row count with the UPDATE's.",
    pitfalls: [
      "A missing WHERE EXISTS turns 'update the matches' into 'update everything, set the rest to NULL'.",
      "If the lookup table has two rows for one key, `UPDATE … FROM` picks one of them arbitrarily and a scalar subquery errors out.",
    ],
    dialectNotes: "As of December 2026: the correlated form with WHERE EXISTS runs on both; `UPDATE … FROM` is PostgreSQL-specific (SQL Server has it too), Oracle uses MERGE or the correlated form.",
    quiz: { q: "`UPDATE t SET x = (SELECT y FROM s WHERE s.k = t.k)` with no WHERE. A t row has no match in s. What is its new x?", options: ["Unchanged", "NULL", "0", "The statement is rejected"], answer: 1, why: "A scalar subquery with no rows evaluates to NULL, and the update assigns it." },
  },
  {
    id: "skip-locked-queue",
    title: "A queue in a table: SKIP LOCKED",
    category: "Transactions",
    definition:
      "To let many workers pull jobs from one table, select the next rows with `FOR UPDATE SKIP LOCKED`: the rows are locked as they are read, and a worker that meets a row another transaction already locked skips it instead of waiting. Each job goes to exactly one worker and no worker blocks another.",
    syntax: {
      postgres: "UPDATE jobs SET state = 'running', worker = 'w1'\nWHERE id IN (\n  SELECT id FROM jobs WHERE state = 'queued'\n  ORDER BY priority DESC, id\n  LIMIT 3 FOR UPDATE SKIP LOCKED\n)\nRETURNING id;",
      oracle: "-- Oracle also has FOR UPDATE SKIP LOCKED; combining it with a row limit is restricted,\n-- so the usual form fetches in a PL/SQL cursor loop. Check the restrictions for your version.\nSELECT id FROM jobs WHERE state = 'queued' ORDER BY priority DESC, id FOR UPDATE SKIP LOCKED;",
    },
    enterprise: "Postgres-as-a-queue (background jobs, outbox publishers, email senders) avoids a separate broker for moderate volumes. The claim and the state change commit together, so a crashed worker's locks release and the rows return to the queue.",
    pitfalls: [
      "Without SKIP LOCKED, concurrent workers either claim the same rows or wait in line behind each other.",
      "SKIP LOCKED gives an inconsistent view by design: it is for queues, not for reports that need every row.",
      "Keep the claim transaction short and make jobs idempotent: a worker can still crash after doing the work but before commit.",
    ],
    dialectNotes: "As of December 2026: PostgreSQL has had SKIP LOCKED since 9.5. This chapter's grader runs a single session, so it checks the rows claimed, not the concurrency; the Oracle form was not run on Oracle.",
    quiz: { q: "Two workers run the same claim statement at once. What does SKIP LOCKED change?", options: ["The second worker waits for the first to commit", "The second worker skips rows the first has locked and takes others", "Both claim the same rows", "The second worker's statement fails"], answer: 1, why: "SKIP LOCKED ignores rows locked by other transactions, so claims do not overlap and nobody waits." },
  },
  {
    id: "partial-unique-index",
    title: "Partial unique index (soft deletes)",
    category: "DDL",
    definition:
      "A unique index with a WHERE clause only indexes, and so only checks, the rows that satisfy it. With soft deletes, `UNIQUE (email) WHERE deleted_at IS NULL` forbids two live accounts with one email but lets a deleted account's address be used again.",
    syntax: {
      postgres: "CREATE UNIQUE INDEX members_live_email\n  ON members (email) WHERE deleted_at IS NULL;",
      oracle: "-- no partial indexes: entries whose every column is NULL are not indexed, so index an expression that is NULL for deleted rows\nCREATE UNIQUE INDEX members_live_email\n  ON members (NULLIF(email, CASE WHEN deleted_at IS NULL THEN NULL ELSE email END));",
    },
    enterprise: "One active subscription per user, one primary address, unique names among non-archived items. The rule lives in the database, so no race in the application can break it.",
    pitfalls: [
      "A plain UNIQUE on a soft-deleted table blocks re-registration; dropping the constraint instead loses the guarantee.",
      "A unique index treats NULLs as distinct in PostgreSQL, so a rule over a nullable column needs the WHERE or `NULLS NOT DISTINCT` (PostgreSQL 15+).",
      "ON CONFLICT can only target a partial index if you repeat its WHERE predicate in the conflict target.",
    ],
    dialectNotes: "As of December 2026: PostgreSQL partial indexes; Oracle function-based unique index on a NULLIF/CASE expression (runs on PostgreSQL too, which is how this game checked it).",
    quiz: { q: "Why does `UNIQUE (email)` break soft-deleted accounts re-registering?", options: ["NULLs are equal", "The deleted row still holds the email and still counts", "Indexes cannot be dropped", "Emails are case-insensitive"], answer: 1, why: "A unique constraint covers every row, deleted or not, unless the index is restricted to live rows." },
  },
  {
    id: "deferrable-constraints",
    title: "Deferrable constraints",
    category: "DDL",
    definition:
      "A constraint can be checked per statement or postponed. `DEFERRABLE INITIALLY DEFERRED` waits until COMMIT, so a transaction may pass through temporarily invalid states (two guests in one seat mid-swap, a parent and child inserted in either order) as long as the final state is valid.",
    syntax: {
      postgres: "ALTER TABLE seats ADD CONSTRAINT seats_seat_no_key\n  UNIQUE (seat_no) DEFERRABLE INITIALLY DEFERRED;\n-- or per transaction: SET CONSTRAINTS ALL DEFERRED;",
      oracle: "ALTER TABLE seats ADD CONSTRAINT seats_seat_no_key\n  UNIQUE (seat_no) DEFERRABLE INITIALLY DEFERRED;\n-- or per transaction: SET CONSTRAINTS ALL DEFERRED;",
    },
    enterprise: "Reordering positions, swapping unique values, loading mutually referencing rows, and bulk rewrites of keys. Prefer INITIALLY IMMEDIATE and defer with SET CONSTRAINTS only in the transactions that need it.",
    pitfalls: [
      "PostgreSQL checks a non-deferrable UNIQUE constraint row by row, so a one-statement swap fails even though the end state is valid.",
      "`ON CONFLICT` cannot use a deferrable unique constraint as its arbiter in PostgreSQL.",
      "A deferred violation shows up only at COMMIT, far from the statement that caused it.",
    ],
    dialectNotes: "As of December 2026: Oracle checks non-deferrable constraints at the end of the statement, so the one-statement swap works there even without DEFERRABLE; PostgreSQL does not.",
    quiz: { q: "Which constraint option lets a swap of two unique values pass in PostgreSQL?", options: ["NOT NULL", "DEFERRABLE INITIALLY DEFERRED", "CHECK", "ON DELETE CASCADE"], answer: 1, why: "The unique check then runs at commit, when the swap is complete and the values are distinct again." },
  },
];

export function codexById(id: string): CodexEntry | undefined {
  return CODEX.find((c) => c.id === id);
}
