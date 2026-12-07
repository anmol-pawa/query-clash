// LEDGEROTH, boss of chapter 16 (Writes, integrity and transactions): a hulking
// walking ledger. A tall book body with a glowing row of entries on its open face,
// a quill-tipped left arm and a huge rubber stamp for a right fist. Its attack
// raises the stamp and slams it down: a committed write that cannot be undone.
// Run: node scripts/art/ledgeroth.mjs   (ART_PREVIEW=<dir> writes a contact sheet)
import { Layer, emit, dissolve, ring } from "./paint.mjs";

const W = 96;
const H = 96;
const palette = {
  k: "#12091a", // outline
  a: "#3a1030", // cover ramp (plum), dark → light
  b: "#6a1e4c",
  c: "#a8386a",
  d: "#e06a92",
  p: "#7a6a58", // page ramp (parchment)
  q: "#b8a68a",
  r: "#e8dcc0",
  o: "#fbf5e4",
  m: "#3a3a4e", // iron ramp (legs, stamp)
  n: "#62627c",
  x: "#9a9ab8",
  z: "#d4d4ee",
  g: "#0a3a30", // entry glow ramp
  t: "#18a888",
  u: "#58f0c8",
  y: "#e8fff6",
  e: "#ffd23a", // eyes / clasp gold
  j: "#fff2a8",
  v: "#2a1a04",
  w: "#ff5a5a", // stamp ink
};
const COVER = ["a", "b", "c", "d"];
const PAGE = ["p", "q", "r", "o"];
const IRON = ["m", "n", "x", "z"];

/**
 * pose.row: which ledger row is lit (0…4); pose.stamp: stamp height (0 down … 1 raised);
 * pose.face: normal|angry|hurt|faint; bob/lean/squash as in the other bosses; step: leg phase.
 */
function frame({ row = 0, stamp = 0.3, face = "normal", bob = 0, lean = 0, squash = 0, step = 0, slam = 0 }) {
  const out = new Layer(W, H);
  const cx = 48 + lean;
  const top = 14 + bob + squash * 2;
  const bottom = 70 + bob;
  const hw = 21 + squash; // half width of the book body

  // legs
  for (const s of [-1, 1]) {
    const lift = ((s > 0 ? step : step + 1) % 2) * 2;
    const leg = new Layer(W, H);
    leg.poly([[cx + s * 6, bottom - 4], [cx + s * 16, bottom - 4], [cx + s * 17, 86 - lift], [cx + s * 4, 86 - lift]], IRON, () => (s > 0 ? 0.4 : 0.6));
    leg.poly([[cx + s * 2, 86 - lift], [cx + s * 20, 86 - lift], [cx + s * 22, 90 - lift], [cx + s * 0, 90 - lift]], IRON, () => 0.35);
    leg.outline("k");
    out.draw(leg);
  }

  // left arm: quill hand
  const la = new Layer(W, H);
  la.poly([[cx - hw + 2, top + 18], [cx - hw - 10, top + 28 + step], [cx - hw - 8, top + 36 + step], [cx - hw + 3, top + 30]], COVER, () => 0.5);
  la.ellipse(cx - hw - 9, top + 34 + step, 4, 4, IRON, { bias: 0.1 });
  la.line(cx - hw - 9, top + 34 + step, cx - hw - 17, top + 14 + step, "r");
  la.line(cx - hw - 10, top + 34 + step, cx - hw - 16, top + 16 + step, "o");
  la.line(cx - hw - 17, top + 14 + step, cx - hw - 13, top + 8 + step, "o");
  la.outline("k");
  out.draw(la);

  // book body: cover, a page block at the bottom edge, a spine on the left
  const body = new Layer(W, H);
  body.poly([[cx - hw, top], [cx + hw, top], [cx + hw + 1, bottom], [cx - hw - 1, bottom]], COVER, (x, y) => 0.3 + (x - (cx - hw)) / (hw * 4) + (y - top) / 180);
  body.outline("k");
  out.draw(body);
  const pages = new Layer(W, H);
  pages.poly([[cx - hw + 3, top + 5], [cx + hw - 3, top + 5], [cx + hw - 3, bottom - 3], [cx - hw + 3, bottom - 3]], PAGE, (x, y) => 0.55 + (y - top) / 160);
  pages.outline("k");
  out.draw(pages);
  // ledger rules and rows of entries
  const led = new Layer(W, H);
  for (let i = 0; i < 5; i++) {
    const y = top + 15 + i * 9;
    const lit = i === row;
    led.line(cx - hw + 6, y, cx + hw - 6, y, lit ? "u" : "p");
    for (let k = 0; k < 4; k++) {
      const x0 = cx - hw + 7 + k * 9;
      led.line(x0, y - 3, x0 + (k % 2 === 0 ? 6 : 4), y - 3, lit ? "y" : "g");
    }
    if (lit) led.line(cx - hw + 6, y + 1, cx + hw - 6, y + 1, "t");
  }
  out.draw(led);
  // spine bands and a gold clasp
  for (const y of [top + 4, bottom - 5]) {
    const band = new Layer(W, H);
    band.poly([[cx - hw, y - 1], [cx - hw + 5, y - 1], [cx - hw + 5, y + 2], [cx - hw, y + 2]], ["e", "e", "j", "j"], () => 0.5);
    band.outline("k");
    out.draw(band);
  }

  // face on a banner across the top of the pages
  const fy = top - 6;
  const face_ = new Layer(W, H);
  face_.ellipse(cx, fy + 4, 14, 8, COVER, { bias: 0.1 });
  face_.outline("k");
  out.draw(face_);
  const eyes = new Layer(W, H);
  for (const s of [-1, 1]) {
    const x = cx + s * 6;
    const y = fy + 4;
    if (face === "faint") eyes.line(x - 2, y - 2, x + 2, y + 2, "j").line(x - 2, y + 2, x + 2, y - 2, "j");
    else if (face === "hurt") eyes.line(x - 2, y - 2, x + 2 * -s, y, "j").line(x - 2, y + 2, x + 2 * -s, y, "j");
    else {
      eyes.ellipse(x, y, 3, 3, ["v", "e", "e", "j"], { bias: 0.1 });
      ring(eyes, x, y, 3, 3, "k");
      eyes.set(x, y, "v");
      if (face === "angry") eyes.line(x - s * 4, y - 4, x + s * 3, y - 2, "k");
    }
  }
  out.draw(eyes);

  // right arm and the stamp (raised = high above the shoulder)
  const sy = 60 - stamp * 40 + slam; // stamp head centre y
  const sx = cx + hw + 12;
  const ra = new Layer(W, H);
  ra.poly([[cx + hw - 2, top + 18], [cx + hw + 10, Math.min(sy + 6, top + 36)], [cx + hw + 14, Math.min(sy + 8, top + 40)], [cx + hw - 1, top + 30]], COVER, () => 0.55);
  ra.outline("k");
  out.draw(ra);
  const st = new Layer(W, H);
  st.poly([[sx - 2, sy - 18], [sx + 2, sy - 18], [sx + 2, sy - 4], [sx - 2, sy - 4]], ["a", "b", "c", "d"], () => 0.5); // handle
  st.ellipse(sx, sy - 18, 4, 3, COVER, { bias: 0.2 }); // knob
  st.poly([[sx - 11, sy - 4], [sx + 11, sy - 4], [sx + 11, sy + 3], [sx - 11, sy + 3]], IRON, (x) => 0.7 - (x - sx + 11) / 40);
  st.poly([[sx - 9, sy + 3], [sx + 9, sy + 3], [sx + 9, sy + 7], [sx - 9, sy + 7]], ["w", "w", "w", "d"], () => 0.4); // inked face
  st.outline("k");
  out.draw(st);
  if (slam > 0) {
    // impact ticks under the stamp
    const f = new Layer(W, H);
    for (const d of [-14, -9, 9, 14]) f.line(sx + d, sy + 9, sx + d * 1.4, sy + 6, "j");
    out.draw(f);
  }
  return out;
}

const hurt = frame({ bob: 2, face: "hurt", lean: -3, squash: 3, stamp: 0.1, row: 0 });
const down = frame({ bob: 12, face: "faint", squash: 5, stamp: 0, row: 4 });

emit(new URL("../../game/sprites/creatures/ledgeroth.ts", import.meta.url), {
  id: "ledgeroth",
  name: "LEDGEROTH",
  script: "ledgeroth",
  w: W,
  h: H,
  palette,
  comment: "Chapter 16 boss: a walking ledger with a plum cover, glowing entry rows, a quill hand and a huge rubber stamp fist that slams down. Front view, 96×96.",
  fps: { idle: 4, attack: 7, hurt: 8, faint: 6 },
  anims: {
    idle: [frame({ row: 0, bob: 0, step: 0, stamp: 0.3 }), frame({ row: 1, bob: 1, step: 1, stamp: 0.35 }), frame({ row: 3, bob: 0, step: 0, stamp: 0.3 }), frame({ row: 4, bob: -1, step: 1, stamp: 0.25 })],
    attack: [
      frame({ row: 2, face: "angry", bob: -1, stamp: 1, step: 1 }),
      frame({ row: 3, face: "angry", bob: -2, stamp: 0.85, step: 0 }),
      frame({ row: 4, face: "angry", bob: 2, stamp: -0.1, slam: 4, step: 1 }),
    ],
    hurt: [hurt, frame({ bob: 1, face: "hurt", lean: -1, squash: 1, stamp: 0.2, row: 1 })],
    faint: [down, dissolve(down, 0.3, 3), dissolve(down, 0.6, 6), dissolve(down, 0.85, 9)],
  },
});
