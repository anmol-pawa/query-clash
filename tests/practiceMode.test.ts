import { describe, expect, it } from "vitest";
import { FIX_MISSIONS } from "@/content/chapters/fix";
import { PRACTICE_MISSIONS } from "@/content/chapters/practice";
import { ALL_MISSIONS } from "@/content/chapters";

describe("practice mode wiring", () => {
  it("practice ids are unique and do not clash with any other mission", () => {
    const ids = PRACTICE_MISSIONS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    const others = new Set([...FIX_MISSIONS, ...ALL_MISSIONS].map((m) => m.id));
    for (const id of ids) expect(others.has(id)).toBe(false);
  });
  it("every practice mission has hints and a codex entry for the win card", () => {
    for (const m of PRACTICE_MISSIONS) {
      expect(m.hints.length).toBeGreaterThan(0);
      expect(m.codex.length).toBeGreaterThan(0);
    }
  });
});
