import type { Mission } from "../types";

/**
 * K4a: stored code. The player writes PL/pgSQL that really runs on PGlite; each `check` calls it and reads
 * back what it did, on visible and on hidden data. PL/SQL cannot run here, so these tickets are PostgreSQL
 * only: `solution.oracle` repeats the PostgreSQL form to satisfy `Mission`, and `PLSQL_FORMS` holds an
 * Oracle counterpart that is shown for reading after a win. It is not executed anywhere in the game.
 * Tables, functions and procedures are prefixed `pp_`; `pp_probe` is the grader's own helper.
 */
const both = (sql: string) => ({ postgres: sql, oracle: sql });

export const PLPGSQL_MISSIONS: Mission[] = [
  {
    id: "pp-function",
    title: "A Total for Every Order",
    taunt: "Every screen computes the order total its own way. One of them says an empty order costs nothing at all. Literally nothing: NULL.",
    task: "`pp_orders(id)` and `pp_lines(order_id, qty, price)`. Create the function `pp_order_total(p_order_id integer) RETURNS numeric`: the sum of `qty * price` for that order, and `0` for an order with no lines. The grader calls it for every order.",
    setup:
      "CREATE TABLE pp_orders (id INTEGER PRIMARY KEY);\nCREATE TABLE pp_lines (order_id INTEGER REFERENCES pp_orders(id), qty INTEGER NOT NULL, price NUMERIC(10,2) NOT NULL);\nINSERT INTO pp_orders VALUES (1),(2),(3);\nINSERT INTO pp_lines VALUES (1,2,10.00),(1,1,5.50),(2,3,4.00);",
    hidden: "INSERT INTO pp_orders VALUES (4),(5);\nINSERT INTO pp_lines VALUES (4,10,0.25),(4,10,0.25);",
    check: "SELECT id, pp_order_total(id) AS total FROM pp_orders ORDER BY id",
    solution: both(
      "CREATE FUNCTION pp_order_total(p_order_id integer)\nRETURNS numeric\nLANGUAGE plpgsql STABLE AS $$\nDECLARE\n  v_total numeric;\nBEGIN\n  SELECT SUM(qty * price) INTO v_total\n  FROM pp_lines\n  WHERE order_id = p_order_id;\n  RETURN COALESCE(v_total, 0);\nEND $$;",
    ),
    ordered: true,
    starter: { postgres: "CREATE FUNCTION pp_order_total(p_order_id integer)\nRETURNS numeric\nLANGUAGE plpgsql STABLE AS $$\nDECLARE\n  v_total numeric;\nBEGIN\n  -- your code\nEND $$;" },
    hints: [
      "A function body returns one value. Fetch it into a variable, then `RETURN` it.",
      "`SELECT … INTO v_total` fills the variable. An aggregate over no rows still returns one row, holding `NULL`.",
      "`SELECT SUM(qty * price) INTO v_total FROM pp_lines WHERE order_id = p_order_id; RETURN COALESCE(v_total, 0);`",
    ],
    codex: ["pl-functions", "plsql"],
    tables: ["pp_orders", "pp_lines"],
  },
  {
    id: "pp-exception",
    title: "Sign-up Desk",
    taunt: "Two people sign up with one address and the page dies with a stack trace. Handle it. Only it, and the other thing I will throw at you.",
    task: "`pp_members(email)` has a primary key and a `CHECK` that the address contains `@`. Create `pp_register(p_email text) RETURNS text` that inserts the address and returns `'added'`, returns `'duplicate'` when it is already there, and `'invalid'` when the check rejects it. The grader registers a queue of addresses one by one.",
    setup:
      "CREATE TABLE pp_members (email TEXT PRIMARY KEY, CONSTRAINT pp_email_shape CHECK (email LIKE '%@%'));\nCREATE TABLE pp_queue (n INTEGER PRIMARY KEY, email TEXT NOT NULL);\nINSERT INTO pp_queue VALUES (1,'ana@x.io'),(2,'bo@x.io'),(3,'ana@x.io'),(4,'nope');\nCREATE FUNCTION pp_probe() RETURNS TABLE (n INTEGER, outcome TEXT) LANGUAGE plpgsql AS $p$\nDECLARE r record;\nBEGIN\n  FOR r IN SELECT q.n, q.email FROM pp_queue q ORDER BY q.n LOOP\n    n := r.n;\n    outcome := pp_register(r.email);\n    RETURN NEXT;\n  END LOOP;\nEND $p$;",
    hidden: "INSERT INTO pp_queue VALUES (5,'bo@x.io'),(6,''),(7,'cy@x.io'),(8,'nope');",
    check: "SELECT n, outcome FROM pp_probe() ORDER BY n",
    solution: both(
      "CREATE FUNCTION pp_register(p_email text)\nRETURNS text\nLANGUAGE plpgsql AS $$\nBEGIN\n  INSERT INTO pp_members (email) VALUES (p_email);\n  RETURN 'added';\nEXCEPTION\n  WHEN unique_violation THEN\n    RETURN 'duplicate';\n  WHEN check_violation THEN\n    RETURN 'invalid';\nEND $$;",
    ),
    ordered: true,
    starter: { postgres: "CREATE FUNCTION pp_register(p_email text)\nRETURNS text\nLANGUAGE plpgsql AS $$\nBEGIN\n  INSERT INTO pp_members (email) VALUES (p_email);\n  RETURN 'added';\nEND $$;" },
    hints: [
      "A `BEGIN … END` block can have an `EXCEPTION` section that runs when a statement in the block fails.",
      "Name the conditions you expect. `WHEN OTHERS` would report every failure as the same thing.",
      "`EXCEPTION WHEN unique_violation THEN RETURN 'duplicate'; WHEN check_violation THEN RETURN 'invalid';`",
    ],
    codex: ["pl-exceptions", "plsql"],
    tables: ["pp_members"],
  },
  {
    id: "pp-audit",
    title: "Who Touched the Salaries",
    taunt: "Auditors want every real salary change. Real. Not the nightly job that saves the same number again. And mind the people with no salary yet.",
    task: "`pp_staff(id, name, salary)` (salary may be `NULL`) and `pp_audit(staff_id, old_salary, new_salary)`. Create a trigger on `pp_staff` that writes one audit row for each update that **really changes** a salary, including to or from `NULL`. The grader then runs some updates and reads the audit table.",
    setup:
      "CREATE TABLE pp_staff (id INTEGER PRIMARY KEY, name TEXT NOT NULL, salary INTEGER);\nCREATE TABLE pp_audit (staff_id INTEGER NOT NULL, old_salary INTEGER, new_salary INTEGER);\nCREATE TABLE pp_changes (n INTEGER PRIMARY KEY, staff_id INTEGER NOT NULL, salary INTEGER);\nINSERT INTO pp_staff VALUES (1,'Ana',100),(2,'Ben',200),(3,'Cy',NULL);\nINSERT INTO pp_changes VALUES (1,1,120),(2,2,200),(3,3,90);\nCREATE FUNCTION pp_probe() RETURNS TABLE (staff_id INTEGER, old_salary INTEGER, new_salary INTEGER) LANGUAGE plpgsql AS $p$\nDECLARE r record;\nBEGIN\n  FOR r IN SELECT * FROM pp_changes c ORDER BY c.n LOOP\n    UPDATE pp_staff s SET salary = r.salary WHERE s.id = r.staff_id;\n  END LOOP;\n  UPDATE pp_staff s SET name = upper(s.name);\n  RETURN QUERY SELECT a.staff_id, a.old_salary, a.new_salary FROM pp_audit a;\nEND $p$;",
    hidden: "INSERT INTO pp_changes VALUES (4,1,NULL),(5,1,NULL),(6,2,250),(7,2,200);",
    check: "SELECT staff_id, old_salary, new_salary FROM pp_probe() ORDER BY staff_id, old_salary, new_salary",
    solution: both(
      "CREATE FUNCTION pp_log_salary() RETURNS trigger\nLANGUAGE plpgsql AS $$\nBEGIN\n  INSERT INTO pp_audit VALUES (OLD.id, OLD.salary, NEW.salary);\n  RETURN NEW;\nEND $$;\n\nCREATE TRIGGER pp_salary_audit\nAFTER UPDATE OF salary ON pp_staff\nFOR EACH ROW\nWHEN (OLD.salary IS DISTINCT FROM NEW.salary)\nEXECUTE FUNCTION pp_log_salary();",
    ),
    ordered: true,
    hints: [
      "A PostgreSQL trigger is two objects: a function that `RETURNS trigger`, and `CREATE TRIGGER` that attaches it.",
      "Inside a row trigger, `OLD` and `NEW` are the row before and after. `<>` is never true when either side is `NULL`.",
      "`AFTER UPDATE OF salary ON pp_staff FOR EACH ROW WHEN (OLD.salary IS DISTINCT FROM NEW.salary) EXECUTE FUNCTION pp_log_salary();`",
    ],
    codex: ["pl-triggers", "plsql"],
    tables: ["pp_staff", "pp_audit"],
  },
  {
    id: "pp-cursor",
    title: "First Come, First Served",
    taunt: "Ten crates, three buyers. My script promised ten crates to each of them.",
    task: "`pp_backorders(id, qty, filled)`. Create the procedure `pp_allocate(p_stock integer)` that hands out stock **in `id` order**: each order gets as much of its `qty` as is left (partial fills allowed), and later orders get `0` once it runs out. The grader calls it and reads `filled`. Walk the rows with a loop or an explicit cursor.",
    setup:
      "CREATE TABLE pp_backorders (id INTEGER PRIMARY KEY, qty INTEGER NOT NULL, filled INTEGER NOT NULL DEFAULT 0);\nCREATE TABLE pp_supply (units INTEGER NOT NULL);\nINSERT INTO pp_backorders (id, qty) VALUES (1,4),(2,5),(3,3),(4,2);\nINSERT INTO pp_supply VALUES (10);\nCREATE FUNCTION pp_probe() RETURNS TABLE (id INTEGER, filled INTEGER) LANGUAGE plpgsql AS $p$\nDECLARE v_units integer;\nBEGIN\n  SELECT SUM(units)::integer INTO v_units FROM pp_supply;\n  CALL pp_allocate(v_units);\n  RETURN QUERY SELECT b.id, b.filled FROM pp_backorders b;\nEND $p$;",
    hidden: "INSERT INTO pp_backorders (id, qty) VALUES (0,1),(5,7),(6,1);\nINSERT INTO pp_supply VALUES (6);",
    check: "SELECT id, filled FROM pp_probe() ORDER BY id",
    solution: both(
      "CREATE PROCEDURE pp_allocate(p_stock integer)\nLANGUAGE plpgsql AS $$\nDECLARE\n  v_left integer := p_stock;\n  v_give integer;\n  r record;\nBEGIN\n  FOR r IN SELECT id, qty FROM pp_backorders ORDER BY id FOR UPDATE LOOP\n    v_give := LEAST(r.qty, v_left);\n    UPDATE pp_backorders SET filled = v_give WHERE id = r.id;\n    v_left := v_left - v_give;\n  END LOOP;\nEND $$;",
    ),
    ordered: true,
    starter: { postgres: "CREATE PROCEDURE pp_allocate(p_stock integer)\nLANGUAGE plpgsql AS $$\nDECLARE\n  v_left integer := p_stock;\n  r record;\nBEGIN\n  -- your code\nEND $$;" },
    hints: [
      "Keep a running 'stock left' variable and visit the orders one at a time, in order.",
      "`FOR r IN SELECT … ORDER BY id LOOP … END LOOP;` opens, fetches and closes a cursor for you.",
      "In the loop: `v_give := LEAST(r.qty, v_left);` update that order, then `v_left := v_left - v_give;`",
    ],
    codex: ["pl-cursors", "plsql"],
    tables: ["pp_backorders"],
  },
  {
    id: "pp-guard",
    title: "Never Sell Air",
    taunt: "I check the stock in the app, then I sell. So does the other server. We have minus three lamps.",
    task: "`pp_stock(sku, qty)` and `pp_sales(sku, qty)`. Create a trigger on `pp_sales` so that **every insert takes the units out of the stock**, and an insert asking for more than is left **raises an error** and changes nothing. Selling exactly what is left is allowed. The grader tries a series of sales.",
    setup:
      "CREATE TABLE pp_stock (sku TEXT PRIMARY KEY, qty INTEGER NOT NULL);\nCREATE TABLE pp_sales (sku TEXT NOT NULL REFERENCES pp_stock(sku), qty INTEGER NOT NULL CHECK (qty > 0));\nCREATE TABLE pp_attempts (n INTEGER PRIMARY KEY, sku TEXT NOT NULL, qty INTEGER NOT NULL);\nINSERT INTO pp_stock VALUES ('lamp',5),('desk',2);\nINSERT INTO pp_attempts VALUES (1,'lamp',3),(2,'lamp',3),(3,'lamp',2),(4,'desk',1);\nCREATE FUNCTION pp_probe() RETURNS TABLE (n INTEGER, sku TEXT, outcome TEXT, stock_left INTEGER) LANGUAGE plpgsql AS $p$\nDECLARE r record;\nBEGIN\n  FOR r IN SELECT * FROM pp_attempts a ORDER BY a.n LOOP\n    n := r.n;\n    sku := r.sku;\n    BEGIN\n      INSERT INTO pp_sales VALUES (r.sku, r.qty);\n      outcome := 'sold';\n    EXCEPTION WHEN OTHERS THEN\n      outcome := 'refused';\n    END;\n    SELECT s.qty INTO stock_left FROM pp_stock s WHERE s.sku = r.sku;\n    RETURN NEXT;\n  END LOOP;\nEND $p$;",
    hidden: "INSERT INTO pp_attempts VALUES (5,'desk',2),(6,'desk',1),(7,'lamp',1),(8,'desk',1);",
    check: "SELECT n, sku, outcome, stock_left FROM pp_probe() ORDER BY n",
    solution: both(
      "CREATE FUNCTION pp_take_stock() RETURNS trigger\nLANGUAGE plpgsql AS $$\nBEGIN\n  UPDATE pp_stock SET qty = qty - NEW.qty\n  WHERE sku = NEW.sku AND qty >= NEW.qty;\n  IF NOT FOUND THEN\n    RAISE EXCEPTION 'not enough stock for %', NEW.sku;\n  END IF;\n  RETURN NEW;\nEND $$;\n\nCREATE TRIGGER pp_sales_guard\nBEFORE INSERT ON pp_sales\nFOR EACH ROW\nEXECUTE FUNCTION pp_take_stock();",
    ),
    ordered: true,
    hints: [
      "A `BEFORE INSERT … FOR EACH ROW` trigger can stop the insert by raising an error.",
      "Put the test in the `UPDATE` itself (`AND qty >= NEW.qty`). A separate `SELECT` first lets two sessions both pass the test.",
      "`UPDATE pp_stock SET qty = qty - NEW.qty WHERE sku = NEW.sku AND qty >= NEW.qty; IF NOT FOUND THEN RAISE EXCEPTION 'not enough stock'; END IF; RETURN NEW;`",
    ],
    codex: ["pl-triggers", "pl-exceptions"],
    tables: ["pp_stock", "pp_sales"],
  },
];

/** Oracle counterparts, for reading. Not executed: the game has no PL/SQL engine. */
export const PLSQL_FORMS: Record<string, string> = {
  "pp-function":
    "CREATE OR REPLACE FUNCTION pp_order_total(p_order_id NUMBER)\nRETURN NUMBER IS\n  v_total NUMBER;\nBEGIN\n  SELECT SUM(qty * price) INTO v_total\n  FROM pp_lines\n  WHERE order_id = p_order_id;\n  RETURN NVL(v_total, 0);\nEND;\n/",
  "pp-exception":
    "CREATE OR REPLACE FUNCTION pp_register(p_email VARCHAR2)\nRETURN VARCHAR2 IS\n  e_check EXCEPTION;\n  PRAGMA EXCEPTION_INIT(e_check, -2290);\nBEGIN\n  INSERT INTO pp_members (email) VALUES (p_email);\n  RETURN 'added';\nEXCEPTION\n  WHEN DUP_VAL_ON_INDEX THEN\n    RETURN 'duplicate';\n  WHEN e_check THEN\n    RETURN 'invalid';\nEND;\n/\n-- A function that runs DML cannot be called from a plain SELECT (ORA-14551); call it from PL/SQL.",
  "pp-audit":
    "CREATE OR REPLACE TRIGGER pp_salary_audit\nAFTER UPDATE OF salary ON pp_staff\nFOR EACH ROW\nWHEN (DECODE(OLD.salary, NEW.salary, 0, 1) = 1)\nBEGIN\n  INSERT INTO pp_audit VALUES (:OLD.id, :OLD.salary, :NEW.salary);\nEND;\n/",
  "pp-cursor":
    "CREATE OR REPLACE PROCEDURE pp_allocate(p_stock NUMBER) IS\n  v_left NUMBER := p_stock;\n  v_give NUMBER;\n  CURSOR c IS SELECT id, qty FROM pp_backorders ORDER BY id FOR UPDATE;\nBEGIN\n  FOR r IN c LOOP\n    v_give := LEAST(r.qty, v_left);\n    UPDATE pp_backorders SET filled = v_give WHERE CURRENT OF c;\n    v_left := v_left - v_give;\n  END LOOP;\nEND;\n/",
  "pp-guard":
    "CREATE OR REPLACE TRIGGER pp_sales_guard\nBEFORE INSERT ON pp_sales\nFOR EACH ROW\nBEGIN\n  UPDATE pp_stock SET qty = qty - :NEW.qty\n  WHERE sku = :NEW.sku AND qty >= :NEW.qty;\n  IF SQL%ROWCOUNT = 0 THEN\n    RAISE_APPLICATION_ERROR(-20001, 'not enough stock for ' || :NEW.sku);\n  END IF;\nEND;\n/",
};

/** Plausible wrong answers: each must run, and fail on the visible and on the hidden data. */
export const PLPGSQL_NAIVE: Record<string, string> = {
  // no COALESCE: an empty order totals NULL
  "pp-function":
    "CREATE FUNCTION pp_order_total(p_order_id integer) RETURNS numeric LANGUAGE plpgsql AS $$\nDECLARE v_total numeric;\nBEGIN\n  SELECT SUM(qty * price) INTO v_total FROM pp_lines WHERE order_id = p_order_id;\n  RETURN v_total;\nEND $$;",
  // WHEN OTHERS reports a rejected address as a duplicate
  "pp-exception":
    "CREATE FUNCTION pp_register(p_email text) RETURNS text LANGUAGE plpgsql AS $$\nBEGIN\n  INSERT INTO pp_members (email) VALUES (p_email);\n  RETURN 'added';\nEXCEPTION WHEN OTHERS THEN\n  RETURN 'duplicate';\nEND $$;",
  // <> is never true when a side is NULL
  "pp-audit":
    "CREATE FUNCTION pp_log_salary() RETURNS trigger LANGUAGE plpgsql AS $$\nBEGIN\n  IF OLD.salary <> NEW.salary THEN\n    INSERT INTO pp_audit VALUES (OLD.id, OLD.salary, NEW.salary);\n  END IF;\n  RETURN NEW;\nEND $$;\nCREATE TRIGGER pp_salary_audit AFTER UPDATE ON pp_staff FOR EACH ROW EXECUTE FUNCTION pp_log_salary();",
  // never reduces what is left
  "pp-cursor":
    "CREATE PROCEDURE pp_allocate(p_stock integer) LANGUAGE plpgsql AS $$\nDECLARE r record;\nBEGIN\n  FOR r IN SELECT id, qty FROM pp_backorders ORDER BY id LOOP\n    UPDATE pp_backorders SET filled = LEAST(r.qty, p_stock) WHERE id = r.id;\n  END LOOP;\nEND $$;",
  // <= refuses a sale that takes exactly the last units
  "pp-guard":
    "CREATE FUNCTION pp_take_stock() RETURNS trigger LANGUAGE plpgsql AS $$\nDECLARE v_qty integer;\nBEGIN\n  SELECT qty INTO v_qty FROM pp_stock WHERE sku = NEW.sku;\n  IF v_qty <= NEW.qty THEN\n    RAISE EXCEPTION 'not enough stock';\n  END IF;\n  UPDATE pp_stock SET qty = qty - NEW.qty WHERE sku = NEW.sku;\n  RETURN NEW;\nEND $$;\nCREATE TRIGGER pp_sales_guard BEFORE INSERT ON pp_sales FOR EACH ROW EXECUTE FUNCTION pp_take_stock();",
};
