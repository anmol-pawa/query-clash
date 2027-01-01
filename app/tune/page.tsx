"use client";
import { MissionDesk } from "@/components/missions/MissionDesk";
import { LAB_MISSIONS } from "@/content/chapters/lab";

export default function TunePage() {
  return (
    <MissionDesk
      title="PERFORMANCE LAB"
      accent="#fbbf24"
      missions={LAB_MISSIONS}
      field="solved"
      xp={70}
      noun="tuned"
      taskLabel="Slow query"
      resetLabel="Slow query"
      winText="Fast enough! Same rows, a fraction of the work, on the hidden edge-case rows too."
      testPrefix="tune"
      showWork
    />
  );
}
