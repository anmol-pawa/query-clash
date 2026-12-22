"use client";
import { MissionDesk } from "@/components/missions/MissionDesk";
import { DIALECT_MISSIONS } from "@/content/chapters/dialects";

export default function DialectsPage() {
  return (
    <MissionDesk
      title="DIALECTS"
      accent="#f87171"
      missions={DIALECT_MISSIONS}
      field="solved"
      xp={50}
      noun="solved"
      taskLabel="Ticket"
      resetLabel="Clear"
      winText="Solved! Passes the visible data and the hidden edge-case rows."
      testPrefix="dialects"
    />
  );
}
