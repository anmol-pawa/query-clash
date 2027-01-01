"use client";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BOSS_GLYPH } from "@/components/menu/bossGlyph";
import { Button, DialectToggle, Modal } from "@/components/ui/kit";
import { CHAPTERS } from "@/content/chapters";
import { CODEX } from "@/content/codex";
import { QUESTIONS } from "@/content/interview";
import { setMusic, setVolume, sfx } from "@/game/audio/synth";
import { sqlClient } from "@/lib/db/client";
import { caughtCount } from "@/game/engine/querydex";
import { FIX_MISSIONS } from "@/content/chapters/fix";
import { PRACTICE_MISSIONS } from "@/content/chapters/practice";
import { DIALECT_MISSIONS } from "@/content/chapters/dialects";
import { LAB_MISSIONS } from "@/content/chapters/lab";
import { PLPGSQL_MISSIONS } from "@/content/chapters/plpgsql";
import { SpriteCanvas } from "@/components/sprites/SpriteCanvas";
import { starterSprite, starterStageOf } from "@/game/sprites/roster";
import { level, resetSave, unlockedChapters, updateSave, useSave } from "@/lib/save";

const FLOATER_WORDS = ["SELECT", "JOIN", "GROUP BY", "OVER (PARTITION BY)", "WITH RECURSIVE", "CONNECT BY PRIOR", "MERGE INTO", "ROLLBACK", "EXPLAIN", "NVL()", "COALESCE()", "FETCH FIRST", "LATERAL", "PIVOT", "EXISTS", "ROW_NUMBER()", "SAVEPOINT", "CREATE INDEX"];

// deterministic layout so server and client render the same markup
const rand = (i: number) => {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};
const FLOATERS = FLOATER_WORDS.map((t, i) => ({ t, x: rand(i + 1) * 100, y: rand(i + 50) * 100, d: 14 + rand(i + 99) * 16, s: i % 3 }));

const INTERVIEW_IDS = new Set(QUESTIONS.map((q) => q.id));
const PRACTICE_IDS = new Set(PRACTICE_MISSIONS.map((m) => m.id));
const DIALECT_IDS = new Set(DIALECT_MISSIONS.map((m) => m.id));
const PLPGSQL_IDS = new Set(PLPGSQL_MISSIONS.map((m) => m.id));
const LAB_IDS = new Set(LAB_MISSIONS.map((m) => m.id));
const FIX_IDS = new Set(FIX_MISSIONS.map((m) => m.id));

export default function Home() {
  const save = useSave();
  const [settings, setSettings] = useState(false);

  useEffect(() => {
    document.documentElement.style.setProperty("--accent", "#5eead4");
    // boot Postgres while the player reads the menu, once the page is idle
    return sqlClient().warmupWhenIdle();
  }, []);

  const starter = starterSprite("front", starterStageOf(save.dex));
  const cleared = Object.keys(save.stars).length;
  const totalStars = Object.values(save.stars).reduce((a, b) => a + b, 0);
  const next = CHAPTERS[Math.min(unlockedChapters(save), CHAPTERS.length) - 1];

  const modes = [
    { href: `/battle/${next.n}`, title: cleared ? "Continue" : "Start campaign", sub: `Chapter ${next.n}: ${next.bossName}`, color: next.color, glyph: BOSS_GLYPH[next.boss], big: true },
    { href: "/campaign", title: "Campaign map", sub: `${cleared}/${CHAPTERS.length} bosses · ${totalStars}★`, color: "#fbbf24", glyph: "⌖" },
    { href: "/arena", title: "Endless Arena", sub: `Best: ${save.arenaBest} waves`, color: "#f97316", glyph: "∞" },
    { href: "/versus", title: "Versus (hot-seat)", sub: "Two mages, one keyboard", color: "#f472b6", glyph: "⚔" },
    { href: "/fix", title: "Fix the Query", sub: `${save.fixed.filter((id) => FIX_IDS.has(id)).length}/${FIX_MISSIONS.length} bugs squashed`, color: "#f43f5e", glyph: "🛠" },
    { href: "/practice", title: "Practice Desk", sub: `${save.solved.filter((id) => PRACTICE_IDS.has(id)).length}/${PRACTICE_MISSIONS.length} tickets solved`, color: "#38bdf8", glyph: "🎫" },
    { href: "/dialects", title: "Dialect Dojo", sub: `${save.solved.filter((id) => DIALECT_IDS.has(id)).length}/${DIALECT_MISSIONS.length} PostgreSQL and Oracle pairs`, color: "#f87171", glyph: "⇄" },
    { href: "/tune", title: "Performance Lab", sub: `${save.solved.filter((id) => LAB_IDS.has(id)).length}/${LAB_MISSIONS.length} slow queries made fast`, color: "#fbbf24", glyph: "⏱" },
    { href: "/sandbox", title: "Sandbox", sub: "Free SQL playground", color: "#60a5fa", glyph: "⌨" },
    { href: "/procedures", title: "Stored Code Lab", sub: `${save.solved.filter((id) => PLPGSQL_IDS.has(id)).length}/${PLPGSQL_MISSIONS.length} functions, triggers and cursors in PL/pgSQL`, color: "#4ade80", glyph: "ƒ" },
    { href: "/codex", title: "Codex", sub: `${save.codex.length}/${CODEX.length} entries unlocked: definitions, both dialects, enterprise use, quizzes`, color: "#a78bfa", glyph: "📖", wide: true },
    { href: "/querydex", title: "Querydex", sub: `${caughtCount(save.dex)}/${CHAPTERS.length} bosses captured`, color: "#e0a030", glyph: "◫" },
    { href: "/bestiary", title: "Bestiary", sub: "Meet the bosses, preview every spell", color: "#4ade80", glyph: "☠" },
    { href: "/interview", title: "DBMS Interview", sub: `${save.interview.filter((id) => INTERVIEW_IDS.has(id)).length}/${QUESTIONS.length} solved: battle topic guardians with interview questions`, color: "#38bdf8", glyph: "◆", wide: true },
  ];

  return (
    <main className="relative min-h-dvh overflow-hidden">
      <div className="grid-bg pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
      {FLOATERS.map((f, i) => (
        <motion.div
          key={i}
          className="pointer-events-none absolute select-none font-mono font-bold text-[var(--accent)]"
          style={{ left: `${f.x}%`, top: `${f.y}%`, fontSize: 12 + f.s * 5, opacity: 0.06 + f.s * 0.03 }}
          animate={{ y: [0, -40, 0], opacity: [0.05, 0.14, 0.05] }}
          transition={{ duration: f.d, repeat: Infinity, ease: "easeInOut" }}
        >
          {f.t}
        </motion.div>
      ))}

      <div className="relative mx-auto flex max-w-6xl flex-col px-5 pb-16 pt-10 sm:pt-16">
        <header className="flex items-center justify-between">
          <Link href="/querydex" className="flex min-w-0 items-center gap-2 rounded-lg pr-2 hover:bg-white/5" data-testid="menu-starter" aria-label={`Your starter, ${starter.name}`}>
            <span className="dex-screen flex h-11 w-11 shrink-0 items-end justify-center overflow-hidden">
              <SpriteCanvas def={starter} scale={1} className="h-10 w-10" />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-display text-xs font-bold tracking-wider text-white/80">{starter.name}</span>
              <span className="block whitespace-nowrap text-[10px] uppercase tracking-[0.15em] text-white/40">
                Lv {level(save.xp)} · {save.xp} XP
              </span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <DialectToggle value={save.dialect} onChange={(d) => updateSave((s) => ({ ...s, dialect: d }))} />
            <Button size="sm" onClick={() => setSettings(true)}>
              ⚙
            </Button>
          </div>
        </header>

        <section className="mt-12 text-center sm:mt-16">
          <motion.div initial={{ opacity: 0, letterSpacing: "0.8em" }} animate={{ opacity: 1, letterSpacing: "0.35em" }} transition={{ duration: 1.2, ease: "easeOut" }} className="text-[11px] font-bold uppercase text-white/50">
            Oracle · PostgreSQL · Battle Academy
          </motion.div>
          <motion.h1
            initial={{ opacity: 0, y: -24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 12, delay: 0.1 }}
            className="px-shadow mt-3 font-display text-[44px] leading-none tracking-[0.06em] min-[400px]:text-6xl sm:text-8xl md:text-9xl"
          >
            <span className="text-white">QUERY</span>
            <span className="text-[var(--accent)]">CLASH</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }} className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-white/65 sm:text-lg">
            A 1v1 battle game where <span className="text-white">SQL is your spellbook</span>. Defeat twelve bosses, from the NULL-haunted intern to the all-seeing Optimizer, by writing real queries that run on a real Postgres engine in your browser. Every spell is taught in <span className="text-sky-300">PostgreSQL</span> and{" "}
            <span className="text-rose-300">Oracle</span>.
          </motion.p>
        </section>

        <section className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {modes.map((m, i) => (
            <motion.div key={m.href} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 + i * 0.07, type: "spring", stiffness: 180, damping: 20 }} className={m.big ? "sm:col-span-2 lg:col-span-1 lg:row-span-2" : "wide" in m && m.wide ? "lg:col-span-2" : ""}>
              <Link
                href={m.href}
                onMouseEnter={() => sfx.hover()}
                onClick={() => {
                  sfx.unlock();
                  sfx.click();
                }}
                className="px-menu-item group flex h-full min-h-[112px] flex-col justify-end overflow-hidden p-5 pl-7"
                style={{ "--item": m.color } as React.CSSProperties}
              >
                {/* a pixel colour tab in the corner, the entry's own colour */}
                <div className="absolute left-0 top-0 h-3 w-10 rounded-br-[3px] border-b-2 border-r-2 border-[#0e0f1a]" style={{ background: m.color, boxShadow: `inset 0 -2px 0 color-mix(in oklab, ${m.color} 55%, black)` }} />
                <div className={`absolute right-5 top-4 font-display ${m.big ? "text-7xl" : "text-4xl"} transition-transform duration-150 group-hover:-translate-y-0.5`} style={{ color: m.color, textShadow: "3px 3px 0 #0e0f1a" }}>
                  {m.glyph}
                </div>
                <div className={`pr-14 font-display tracking-wide ${m.big ? "text-3xl" : "text-xl"}`}>{m.title}</div>
                <div className="mt-1 text-sm text-white/60">{m.sub}</div>
                {m.big && (
                  <div className="px-btn mt-4 inline-flex w-fit items-center gap-2 px-3 py-1.5 text-sm font-bold tracking-[0.25em] text-[#07050f]" style={{ "--btn": m.color, "--btn-hi": `color-mix(in oklab, ${m.color} 55%, white)`, "--btn-lo": `color-mix(in oklab, ${m.color} 55%, black)` } as React.CSSProperties}>
                    PLAY ▸
                  </div>
                )}
              </Link>
            </motion.div>
          ))}
        </section>

        <section className="mt-16 grid gap-4 md:grid-cols-3">
          {[
            ["Write real SQL", "Your queries run on PostgreSQL 18, compiled to WebAssembly, inside your browser. Oracle mode checks Oracle rules, raises real ORA- errors, and shows the translation."],
            ["Concepts become attacks", "JOINs throw chains, window functions slash, recursive CTEs summon minions. Combos, fast casts and cheaper execution plans hit harder."],
            ["Learn it for real work", "Every win unlocks a Codex entry: a definition, syntax in both dialects, how it's used in enterprise systems, common pitfalls and a quiz."],
          ].map(([t, d]) => (
            <div key={t} className="panel p-5">
              <div className="font-display text-base font-bold tracking-wider text-[var(--accent)]">{t}</div>
              <p className="mt-2 text-sm leading-relaxed text-white/60">{d}</p>
            </div>
          ))}
        </section>
      </div>

      <Modal open={settings} onClose={() => setSettings(false)}>
        <h2 className="font-display text-xl font-bold tracking-wider">Settings</h2>
        <div className="mt-5 space-y-4 text-sm">
          <label className="flex items-center justify-between gap-4">
            <span>Volume</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={save.settings.volume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                updateSave((s) => ({ ...s, settings: { ...s.settings, volume: v } }));
              }}
              className="w-40 accent-[var(--accent)]"
            />
          </label>
          {(
            [
              ["music", "Music"],
              ["reducedMotion", "Reduced motion (less shake, fewer particles)"],
              ["zen", "Zen mode (no round timer)"],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="flex cursor-pointer items-center justify-between gap-4">
              <span>{label}</span>
              <input
                type="checkbox"
                checked={save.settings[k]}
                onChange={(e) => {
                  if (k === "music") setMusic(e.target.checked);
                  updateSave((s) => ({ ...s, settings: { ...s.settings, [k]: e.target.checked } }));
                }}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
          ))}
          <div className="border-t border-white/10 pt-4">
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                if (confirm("Reset all progress, stars and Codex unlocks?")) resetSave();
              }}
            >
              Reset progress
            </Button>
          </div>
        </div>
      </Modal>
    </main>
  );
}
