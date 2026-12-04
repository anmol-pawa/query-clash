// COSTARAB, boss of chapter 15 (Query tuning with EXPLAIN): a bronze scarab whose
// shell carries a glowing query plan, a tree of cost nodes. A pulse walks the tree
// from the root down to the leaves, the way a plan is executed. Mandibles snap
// shut on whatever scans too many rows.
// Run: node scripts/art/costarab.mjs   (ART_PREVIEW=<dir> writes a contact sheet)
import { Layer, emit, dissolve, ring } from "./paint.mjs";

const W = 96;
const H = 96;
const palette = {
  k: "#140c10", // outline
  a: "#4a2610", // bronze shell ramp, dark → light
  b: "#8a4a1a",
  c: "#cf8a34",
  d: "#f8d070",
  f: "#1c1a36", // chitin (head, legs) ramp
  g: "#3a3674",
  h: "#6a62b8",
  i: "#aaa4f0",
  e: "#ff4a6a", // eye
  j: "#ffd0d8",
  v: "#200818", // pupil
  s: "#0c3a3a", // plan glow ramp
  t: "#18a08c",
  u: "#58f0d0",
  y: "#e8fff8",
  w: "#f6f2e0", // mandible tips
};
const SHELL = ["a", "b", "c", "d"];
const CHITIN = ["f", "g", "h", "i"];

// plan tree nodes (relative to the shell centre): root, two joins, three scans
const NODES = [[0, -13], [-12, -1], [12, -1], [-18, 13], [-5, 13], [16, 13]];
const EDGES = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5]];

/**
 * pose.pulse: which node is lit (0 … 5); pose.lunge: body pushes down/forward;
 * pose.gape: mandibles open (0 … 1); pose.face: normal | angry | hurt | faint;
 * pose.bob: height; pose.lean: x offset; pose.squash: shell flattened; pose.step: leg phase.
 */
function frame({ pulse = 0, lunge = 0, face = "normal", bob = 0, lean = 0, gape = 0, squash = 0, step = 0 }) {
  const out = new Layer(W, H);
  const cx = 48 + lean;
  const cy = 54 + bob + lunge;
  const rx = 31 + squash;
  const ry = 28 - squash;

  // legs: three per side, behind the shell
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const up = ((i + step) % 2) * 3;
      const y0 = cy - 6 + i * 11;
      const x0 = cx + s * (rx - 4);
      const leg = new Layer(W, H);
      leg.poly([[x0, y0], [x0 + s * 10, y0 - 6 - up], [x0 + s * 17, y0 + 2 - up], [x0 + s * 14, y0 + 6], [x0 + s * 9, y0 + 1 - up], [x0, y0 + 5]], CHITIN, () => 0.5);
      leg.outline("k");
      out.draw(leg);
    }
  }

  // shell: a dome with a centre seam and rim highlights
  const shell = new Layer(W, H);
  shell.ellipse(cx, cy, rx, ry, SHELL, { bias: 0.08 });
  shell.outline("k");
  out.draw(shell);
  // inner glow panel for the plan
  const panel = new Layer(W, H);
  panel.ellipse(cx, cy + 2, rx - 8, ry - 7, ["s", "s", "s", "t"], { bias: 0.2 });
  ring(panel, cx, cy + 2, rx - 8, ry - 7, "k");
  out.draw(panel);

  // the plan tree
  const g = new Layer(W, H);
  const ox = cx;
  const oy = cy + 2;
  for (const [a, b] of EDGES) {
    const hot = a === pulse || b === pulse;
    g.line(ox + NODES[a][0], oy + NODES[a][1], ox + NODES[b][0], oy + NODES[b][1], hot ? "y" : "u");
  }
  NODES.forEach(([nx, ny], i) => {
    const lit = i === pulse;
    const r = lit ? 5 : 4;
    g.ellipse(ox + nx, oy + ny, r, r, lit ? ["t", "u", "y", "y"] : ["s", "t", "t", "u"], { bias: 0.1 });
    ring(g, ox + nx, oy + ny, r, r, "k");
    // a tiny cost tick on each node
    g.set(ox + nx, oy + ny, lit ? "k" : "s");
  });
  out.draw(g);

  // seam studs along the top of the shell
  for (const dx of [-14, -7, 7, 14]) {
    const stud = new Layer(W, H);
    stud.ellipse(cx + dx, cy - ry + 4 + Math.abs(dx) * 0.12, 2, 2, SHELL, { bias: -0.1 });
    stud.outline("k");
    out.draw(stud);
  }

  // head: at the top front, with a horn and two mandibles
  const hx = cx;
  const hy = cy - ry - 2 + lunge * 0.4;
  const head = new Layer(W, H);
  const open = 3 + gape * 8;
  for (const s of [-1, 1]) {
    head.poly([[hx + s * 5, hy - 2], [hx + s * (12 + open * 0.4), hy - 10 - open * 0.3], [hx + s * (16 + open * 0.8), hy - 4], [hx + s * (9 + open * 0.5), hy - 3]], CHITIN, () => (s > 0 ? 0.35 : 0.6));
    head.line(hx + s * (15 + open * 0.8), hy - 6, hx + s * (16 + open * 0.8), hy - 3, "w");
  }
  head.ellipse(hx, hy, 11, 8, CHITIN, { bias: 0.1 });
  // central horn
  head.poly([[hx - 3, hy - 5], [hx, hy - 17], [hx + 3, hy - 5]], ["c", "c", "d", "d"], () => 0.5);
  head.outline("k");
  const ex = hx;
  const ey = hy;
  for (const s of [-1, 1]) {
    const x = ex + s * 5;
    if (face === "faint") head.line(x - 2, ey - 2, x + 2, ey + 2, "w").line(x - 2, ey + 2, x + 2, ey - 2, "w");
    else if (face === "hurt") head.line(x - 2, ey - 2, x + 2 * -s, ey, "w").line(x - 2, ey + 2, x + 2 * -s, ey, "w");
    else {
      head.ellipse(x, ey, 3, 3, ["k", "e", "e", "j"], { bias: 0.1 });
      ring(head, x, ey, 3, 3, "k");
      head.set(x, ey, "v").set(x, ey + 1, "v");
      if (face === "angry") head.line(x - s * 4, ey - 4, x + s * 3, ey - 2, "k");
    }
  }
  out.draw(head);
  return out;
}

const hurt = frame({ bob: 2, face: "hurt", lean: 3, squash: 3, pulse: 0 });
const down = frame({ bob: 12, face: "faint", squash: 6, pulse: 5 });

emit(new URL("../../game/sprites/creatures/costarab.ts", import.meta.url), {
  id: "costarab",
  name: "COSTARAB",
  script: "costarab",
  w: W,
  h: H,
  palette,
  comment: "Chapter 15 boss: a bronze scarab whose shell carries a glowing query plan, a pulse walking the cost tree from root to leaves. Front view, 96×96.",
  fps: { idle: 4, attack: 7, hurt: 8, faint: 6 },
  anims: {
    idle: [frame({ pulse: 0, bob: 0, step: 0 }), frame({ pulse: 1, bob: 1, step: 1 }), frame({ pulse: 3, bob: 0, step: 0 }), frame({ pulse: 5, bob: -1, step: 1 })],
    attack: [
      frame({ pulse: 0, gape: 0.5, face: "angry", bob: -1, lunge: 0, step: 1 }),
      frame({ pulse: 2, gape: 1, face: "angry", bob: -2, lunge: 8, step: 0 }),
      frame({ pulse: 5, gape: 0.2, face: "angry", bob: 1, lunge: 3, step: 1 }),
    ],
    hurt: [hurt, frame({ bob: 1, face: "hurt", lean: 1, squash: 1, pulse: 1 })],
    faint: [down, dissolve(down, 0.3, 3), dissolve(down, 0.6, 6), dissolve(down, 0.85, 9)],
  },
});
