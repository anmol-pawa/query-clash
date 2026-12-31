import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

describe("save migration", () => {
  it("gives an old save the new case list and keeps its progress", async () => {
    const old = JSON.stringify({ version: 1, xp: 420, solved: ["a"], settings: { volume: 0.2 } });
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", { getItem: () => old, setItem: () => {} });
    vi.resetModules();
    const { getSave } = await import("@/lib/save");
    const save = getSave();
    expect(save.cases).toEqual([]);
    expect(save).toMatchObject({ xp: 420, solved: ["a"], settings: { volume: 0.2, music: true } });
  });
});
