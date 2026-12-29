import { CaseLab } from "@/components/cases/CaseLab";
import { NavLink } from "@/components/ui/kit";

export const metadata = { title: "Data-layer case studies · Query Clash" };

export default function CasesPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <NavLink href="/interview">← Interview</NavLink>
        <h1 className="px-shadow font-display text-2xl tracking-[0.2em]">CASE FILES</h1>
      </header>
      <p className="mt-2 text-sm text-white/60">
        The data half of a system design round: choose the partition key, indexes, read path and write path, then size it. The trade-offs behind every option appear when you check.
      </p>
      <div className="mt-4">
        <CaseLab />
      </div>
    </main>
  );
}
