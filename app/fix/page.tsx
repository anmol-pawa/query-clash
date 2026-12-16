"use client";
import { MissionDesk } from "@/components/missions/MissionDesk";
import { FIX_MISSIONS } from "@/content/chapters/fix";

export default function FixPage() {
  return (
    <MissionDesk
      title="FIX THE QUERY"
      accent="#f43f5e"
      missions={FIX_MISSIONS}
      field="fixed"
      xp={40}
      noun="fixed"
      taskLabel="Bug report"
      resetLabel="Buggy query"
      winText="Fixed! Passes the visible data and the hidden edge-case rows."
      testPrefix="fix"
    />
  );
}
