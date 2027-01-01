"use client";
import { ReactNode, useEffect, useRef, useState } from "react";
import { Feedback, ResultPanel, ResultTab } from "@/components/battle/ResultPanel";
import { SqlEditor, SqlEditorHandle } from "@/components/battle/SqlEditor";
import { Button, Chip, DIALECT_COLOR, DialectToggle, NavLink, RichText } from "@/components/ui/kit";
import type { Mission } from "@/content/types";
import { sfx } from "@/game/audio/synth";
import type { ResultSet, Verdict } from "@/lib/db/engine";
import { sqlClient, useDbStatus } from "@/lib/db/client";
import { createTables, firstUnfixed } from "@/lib/fix";
import { updateSave, useSave } from "@/lib/save";

export interface MissionDeskProps {
  title: string;
  accent: string;
  missions: Mission[];
  /** Save field that stores solved ids. */
  field: "fixed" | "solved";
  xp: number;
  /** Header chip noun, e.g. "fixed" or "solved". */
  noun: string;
  taskLabel: string;
  resetLabel: string;
  winText: string;
  testPrefix: string;
  /** Tickets whose code only runs on PostgreSQL: no dialect toggle. */
  postgresOnly?: boolean;
  /** Performance tickets: measure the starter query and show rows examined and buffers, before and after. */
  showWork?: boolean;
  /** Extra content inside the win card. */
  winExtra?: (m: Mission) => ReactNode;
}

const describeWork = (w: NonNullable<Verdict["work"]>) => `${w.examined.toLocaleString("en-US")} rows examined, ${w.buffers.toLocaleString("en-US")} buffers`;

export function MissionDesk({ title, accent, missions: FIX_MISSIONS, field, xp, noun, taskLabel, resetLabel, winText, testPrefix, postgresOnly, showWork, winExtra }: MissionDeskProps) {
  const save = useSave();
  const doneIds: string[] = save[field];
  const IDS = FIX_MISSIONS.map((m) => m.id);
  const dialect = postgresOnly ? "postgres" : save.dialect;
  const status = useDbStatus();
  const [idx, setIdx] = useState(0);
  const [sql, setSql] = useState(FIX_MISSIONS[0].starter?.[dialect] ?? "");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [tab, setTab] = useState<ResultTab>("result");
  const [expected, setExpected] = useState<ResultSet | null | undefined>(undefined);
  const [hints, setHints] = useState(0);
  const [running, setRunning] = useState(false);
  const [plan, setPlan] = useState<string | undefined>(undefined);
  const [work, setWork] = useState<Verdict["work"]>(undefined);
  const [baseline, setBaseline] = useState<{ key: string; work: Verdict["work"] } | null>(null);
  const editor = useRef<SqlEditorHandle>(null);
  const m = FIX_MISSIONS[idx];
  const done = doneIds.includes(m.id);
  const nFixed = FIX_MISSIONS.filter((x) => doneIds.includes(x.id)).length;

  useEffect(() => {
    document.documentElement.style.setProperty("--accent", accent);
    // open on the first unfixed bug once the save is loaded
    const i = firstUnfixed(IDS, doneIds);
    if (i > 0) pick(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (status !== "ready") return;
    let live = true;
    sqlClient()
      .expected(m.id, dialect)
      .then((e) => live && setExpected(e))
      .catch(() => live && setExpected(null));
    return () => {
      live = false;
    };
  }, [m.id, dialect, status]);

  const baselineKey = `${m.id}:${dialect}`;
  useEffect(() => {
    const starter = m.starter?.[dialect];
    if (!showWork || !starter || status !== "ready") return;
    let live = true;
    sqlClient()
      .evaluate(m.id, starter, dialect)
      .then((v) => live && setBaseline({ key: baselineKey, work: v.work }));
    return () => {
      live = false;
    };
  }, [showWork, m, dialect, status, baselineKey]);
  const before = baseline?.key === baselineKey ? baseline.work : undefined;

  function pick(i: number, d = dialect) {
    setIdx(i);
    setSql(FIX_MISSIONS[i].starter?.[d] ?? "");
    setFeedback(null);
    setHints(0);
    setPlan(undefined);
    setWork(undefined);
    setExpected(undefined);
    setTab("result");
  }

  async function run() {
    if (running || !sql.trim()) return;
    setRunning(true);
    const v = await sqlClient().evaluate(m.id, sql, dialect);
    setFeedback({ run: v.run, reason: v.reason, correct: v.correct });
    setPlan(v.plan);
    setWork(v.work);
    setTab(v.run.ok && v.correct ? "result" : "tutor");
    if (v.correct) {
      sfx.click();
      updateSave((s) => (s[field].includes(m.id) ? s : { ...s, [field]: [...s[field], m.id], codex: [...new Set([...s.codex, ...m.codex])], xp: s.xp + xp }));
    } else sfx.error();
    setRunning(false);
  }

  const schema = createTables(m.setup);

  return (
    <main className="flex min-h-dvh flex-col gap-3 p-3 pb-24 lg:h-dvh lg:pb-3">
      <header className="flex flex-wrap items-center gap-3 px-1">
        <NavLink href="/">← Menu</NavLink>
        <h1 className="font-display text-lg font-bold tracking-[0.25em]">{title}</h1>
        <Chip color={accent}>
          {nFixed}/{FIX_MISSIONS.length} {noun}
        </Chip>
        <div className="ml-auto">
          {postgresOnly ? (
            <Chip color={DIALECT_COLOR.postgres}>PostgreSQL only</Chip>
          ) : (
            <DialectToggle
              value={dialect}
              onChange={(d) => {
                updateSave((s) => ({ ...s, dialect: d }));
                setSql(m.starter?.[d] ?? "");
                setFeedback(null);
              }}
            />
          )}
        </div>
      </header>
      <nav className="flex gap-2 overflow-x-auto px-1 pb-1 scroll-thin" aria-label="Missions" data-testid={`${testPrefix}-list`}>
        {FIX_MISSIONS.map((x, i) => (
          <button
            key={x.id}
            onClick={() => pick(i)}
            aria-current={i === idx}
            className={`shrink-0 rounded-lg border px-3 py-2 text-left text-xs pointer-coarse:min-h-11 ${i === idx ? "border-[var(--accent)] bg-[var(--accent)]/10" : "border-white/10 bg-white/[0.03]"}`}
          >
            <span className="mr-1 text-white/40">{i + 1}.</span>
            {x.title}
            {doneIds.includes(x.id) && <span className="ml-1 text-emerald-400">✓</span>}
          </button>
        ))}
      </nav>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)_minmax(320px,440px)]">
        <section className="panel min-h-0 overflow-y-auto p-4 scroll-thin">
          <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-white/35">{taskLabel}</div>
          <h2 className="mt-1 font-display text-base font-bold">{m.title}</h2>
          <p className="mt-2 text-sm italic text-white/55">“{m.taunt}”</p>
          <p className="mt-3 text-sm leading-relaxed text-white/85" data-testid={`${testPrefix}-task`}>
            <RichText text={m.task} />
          </p>
          {showWork && m.plan && (
            <div className="mt-4 rounded-lg border border-white/10 bg-white/[0.03] p-2 text-xs text-white/75" data-testid={`${testPrefix}-budget`}>
              <div>Slow query: {before ? describeWork(before) : "measuring…"}</div>
              <div className="mt-1 text-white/90">
                Budget: at most {m.plan.maxExamined?.toLocaleString("en-US")} rows examined
                {m.plan.maxBuffers !== undefined && ` and ${m.plan.maxBuffers} buffers`}
              </div>
              {work && <div className="mt-1 text-[var(--accent)]">Your last run: {describeWork(work)}</div>}
              <div className="mt-1 text-[10px] text-white/40">Measured by PostgreSQL. A buffer is an 8 kB page.</div>
            </div>
          )}
          <div className="mt-4 text-[10px] font-bold uppercase tracking-[0.25em] text-white/35">Tables</div>
          <div className="mt-1 flex flex-col gap-1 font-mono text-[11px] text-white/60">
            {schema.map((t) => (
              <div key={t}>{t}</div>
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-2">
            {m.hints.slice(0, hints).map((h, i) => (
              <p key={i} className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-2 text-xs text-amber-100/85">
                💡 <RichText text={h} />
              </p>
            ))}
            {hints < m.hints.length && (
              <Button size="sm" onClick={() => setHints((h) => h + 1)}>
                💡 Hint {hints + 1}/{m.hints.length}
              </Button>
            )}
          </div>
        </section>
        <section className="panel flex min-h-[320px] flex-col gap-3 p-4">
          <div className="relative min-h-[200px] flex-1">
            <SqlEditor ref={editor} value={sql} onChange={setSql} dialect={dialect} onRun={run} />
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => { setSql(m.starter?.[dialect] ?? ""); setFeedback(null); }}>
              ↺ {resetLabel}
            </Button>
            {done && <span className="text-xs text-emerald-400">✓ {noun}</span>}
            <Button variant="primary" className="ml-auto" onClick={run} disabled={status !== "ready" || running}>
              {running ? "Running…" : "▶ Run & check"}
            </Button>
          </div>
          {feedback?.correct && (
            <div className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm" data-testid={`${testPrefix}-win`}>
              ✅ {winText}
              {showWork && work && before && (
                <div className="mt-1" data-testid={`${testPrefix}-work`}>
                  Rows examined: {before.examined.toLocaleString("en-US")} → {work.examined.toLocaleString("en-US")}
                </div>
              )}
              {winExtra?.(m)}
              <div className="mt-2 flex flex-wrap gap-2">
                {idx + 1 < FIX_MISSIONS.length && (
                  <Button size="sm" variant="primary" onClick={() => pick(idx + 1)}>
                    Next ▸
                  </Button>
                )}
                <NavLink href={`/codex?entry=${m.codex[0]}`} className="text-xs">
                  Read the codex ▸
                </NavLink>
              </div>
            </div>
          )}
        </section>
        <section className="panel flex min-h-[320px] flex-col p-4">
          <ResultPanel tab={tab} setTab={setTab} feedback={feedback} expected={expected} scouted={true} scoutCost={0} canScout={false} dialect={dialect} sql={sql} plan={plan} />
        </section>
      </div>
    </main>
  );
}
