"use client";
import { MissionDesk } from "@/components/missions/MissionDesk";
import { PRACTICE_MISSIONS } from "@/content/chapters/practice";

export default function PracticePage() {
  return (
    <MissionDesk
      title="PRACTICE"
      accent="#38bdf8"
      missions={PRACTICE_MISSIONS}
      field="solved"
      xp={50}
      noun="solved"
      taskLabel="Ticket"
      resetLabel="Clear"
      winText="Solved! Passes the visible data and the hidden edge-case rows."
      testPrefix="practice"
    />
  );
}
