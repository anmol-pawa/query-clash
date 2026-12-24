"use client";
import { MissionDesk } from "@/components/missions/MissionDesk";
import { CodeBlock } from "@/components/ui/kit";
import { PLPGSQL_MISSIONS, PLSQL_FORMS } from "@/content/chapters/plpgsql";

export default function ProceduresPage() {
  return (
    <MissionDesk
      title="STORED CODE"
      accent="#4ade80"
      missions={PLPGSQL_MISSIONS}
      field="solved"
      xp={50}
      noun="solved"
      taskLabel="Ticket"
      resetLabel="Reset"
      winText="Solved! Your code behaved on the visible data and the hidden cases."
      testPrefix="procedures"
      postgresOnly
      winExtra={(m) => (
        <details className="mt-2" data-testid="procedures-plsql">
          <summary className="cursor-pointer text-xs font-bold pointer-coarse:py-3">The same job in Oracle PL/SQL (for reading, not run here)</summary>
          <div className="mt-2">
            <CodeBlock code={PLSQL_FORMS[m.id]} />
          </div>
        </details>
      )}
    />
  );
}
