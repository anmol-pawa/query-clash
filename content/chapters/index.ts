import type { Chapter, Mission } from "../types";
import { CHAPTERS_1_5 } from "./part1";
import { CHAPTERS_6_10 } from "./part2";
import { CHAPTERS_11, CHAPTERS_12 } from "./part3";
import { CHAPTERS_13, CHAPTERS_14 } from "./part4";
import { CHAPTERS_15 } from "./tuning";
import { CHAPTERS_16 } from "./writes";

export const CHAPTERS: Chapter[] = [...CHAPTERS_1_5, ...CHAPTERS_6_10, ...CHAPTERS_11, ...CHAPTERS_12, ...CHAPTERS_13, ...CHAPTERS_14, ...CHAPTERS_15, ...CHAPTERS_16];

export const ALL_MISSIONS: (Mission & { chapter: number })[] = CHAPTERS.flatMap((c) => c.missions.map((m) => ({ ...m, chapter: c.n })));

export function chapterByNumber(n: number): Chapter | undefined {
  return CHAPTERS.find((c) => c.n === n);
}

/** Seconds on the clock for a mission. */
export function missionTime(m: Mission, chapter: number): number {
  return m.time ?? 150 + chapter * 20;
}
