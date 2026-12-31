"use client";
import { useState } from "react";
import { CASE_STUDIES } from "@/content/cases/caseStudies";
import { CaseAnswers, gradeCase, rememberSolved } from "@/lib/cases";
import { updateSave, useSave } from "@/lib/save";
import { Button } from "@/components/ui/kit";

const OK = "#4ade80";
const BAD = "#f87171";
const EMPTY: CaseAnswers = { picks: {}, numbers: {} };

/** Data-layer case studies: pick the design, estimate the load, then read the trade-offs. */
export function CaseLab() {
  const [sel, setSel] = useState(CASE_STUDIES[0].id);
  const [answers, setAnswers] = useState<Record<string, CaseAnswers>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const study = CASE_STUDIES.find((c) => c.id === sel)!;
  const mine = answers[sel] ?? EMPTY;
  const shown = !!checked[sel];
  const grade = gradeCase(study, mine);
  const solved = useSave().cases;

  const check = () => {
    setChecked((c) => ({ ...c, [sel]: true }));
    if (grade.score === grade.total) updateSave((s) => ({ ...s, cases: rememberSolved(s.cases, sel, grade) }));
  };

  const update = (next: CaseAnswers) => {
    setAnswers((a) => ({ ...a, [sel]: next }));
    setChecked((c) => ({ ...c, [sel]: false }));
  };

  return (
    <div data-testid="case-lab">
      <p className="mb-2 text-xs text-white/60" data-testid="cases-solved">
        {CASE_STUDIES.filter((c) => solved.includes(c.id)).length}/{CASE_STUDIES.length} solved · full marks closes a file
      </p>
      <div className="flex flex-wrap gap-2" role="tablist">
        {CASE_STUDIES.map((c) => (
          <button
            key={c.id}
            role="tab"
            aria-selected={c.id === sel}
            data-testid={`case-${c.id}`}
            onClick={() => setSel(c.id)}
            className={`px-btn pointer-coarse:min-h-11 px-3 py-1.5 text-sm ${c.id === sel ? "px-btn-primary text-[#06040d]" : "text-white/80"}`}
          >
            {c.icon} {c.title}
            {solved.includes(c.id) && <span aria-label="solved"> ✔</span>}
          </button>
        ))}
      </div>

      <section className="px-window mt-4 p-4">
        <p className="text-sm text-white/85">{study.brief}</p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-white/65">
          {study.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </section>

      {study.decisions.map((d) => (
        <fieldset key={`${sel}-${d.id}`} className="px-window mt-4 min-w-0 p-4" data-testid={`decision-${d.id}`}>
          <legend className="sr-only">{d.question}</legend>
          <h2 className="text-sm font-semibold text-white">
            {shown && <span style={{ color: grade.decisions[d.id] ? OK : BAD }}>{grade.decisions[d.id] ? "✔ " : "✘ "}</span>}
            {d.question}
          </h2>
          <div className="mt-2 space-y-2">
            {d.choices.map((c, i) => (
              <label
                key={c.text}
                className="pointer-coarse:min-h-11 flex cursor-pointer gap-3 rounded border border-white/15 bg-black/30 p-3 text-sm text-white/85 has-checked:border-teal-300 has-checked:bg-teal-300/10"
              >
                <input
                  type="radio"
                  name={`${sel}-${d.id}`}
                  checked={mine.picks[d.id] === i}
                  onChange={() => update({ ...mine, picks: { ...mine.picks, [d.id]: i } })}
                  className="mt-1 shrink-0"
                />
                <span className="min-w-0">
                  <span className="break-words">{c.text}</span>
                  {shown && (
                    <span className="mt-1 block text-xs" style={{ color: c.correct ? OK : "#cbd5e1" }}>
                      {c.correct ? "Best fit. " : "Not here. "}
                      {c.why}
                    </span>
                  )}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}

      <section className="px-window mt-4 p-4">
        <h2 className="font-display text-sm tracking-[0.15em] text-white">CAPACITY</h2>
        <p className="mt-1 text-xs text-white/55">Round as you would on a whiteboard: within 20% counts.</p>
        <div className="mt-3 space-y-3">
          {study.estimates.map((e) => (
            <div key={`${sel}-${e.id}`}>
              <label className="block text-sm text-white/85">
                {shown && <span style={{ color: grade.estimates[e.id] ? OK : BAD }}>{grade.estimates[e.id] ? "✔ " : "✘ "}</span>}
                {e.question}
                <span className="mt-1 flex items-center gap-2">
                  <input
                    inputMode="decimal"
                    data-testid={`estimate-${e.id}`}
                    value={mine.numbers[e.id] ?? ""}
                    onChange={(ev) => update({ ...mine, numbers: { ...mine.numbers, [e.id]: ev.target.value } })}
                    className="pointer-coarse:min-h-11 w-40 rounded border border-white/15 bg-black/40 px-3 py-2 font-mono text-[16px] text-white outline-none focus:border-white/40"
                  />
                  <span className="text-xs text-white/55">{e.unit}</span>
                </span>
              </label>
              {shown && <p className="mt-1 text-xs text-amber-200/90">{e.working}</p>}
            </div>
          ))}
        </div>
      </section>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="primary" size="lg" data-testid="case-check" onClick={check}>
          ▶ Check answers
        </Button>
        <Button variant="ghost" onClick={() => update(EMPTY)}>
          Reset
        </Button>
        {shown && (
          <p className="font-display text-sm tracking-[0.15em]" role="status" data-testid="case-score" style={{ color: grade.score === grade.total ? OK : "#facc15" }}>
            {grade.score}/{grade.total} CORRECT
          </p>
        )}
      </div>
    </div>
  );
}
