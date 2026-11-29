// LOOPWYRM, boss of chapter 14 (Recursive CTEs and graphs): a serpent that bites
// its own tail, so the body is a ring (the recursion that feeds itself). A small
// graph of glowing nodes sits in the ring; a pulse hops node to node each frame.
// Run: node scripts/art/loopwyrm.mjs   (ART_PREVIEW=<dir> writes a contact sheet)
import { Layer, emit, dissolve, ring } from "./paint.mjs";

const W = 96;
const H = 96;
const palette = {
  k: "#0a1410", // outline
  a: "#12402c", // scale ramp, dark → light
  b: "#1f7a4a",
  c: "#44b868",
  d: "#a2eb8c",
  f: "#5c3a1a", // belly ramp
  g: "#a56d2c",
  h: "#e8b45a",
  i: "#fff0b8",
  e: "#ff5a3a", // eye
  j: "#fff4a0",
  v: "#14102a", // pupil
  s: "#102a50", // graph glow ramp
  t: "#1a7ec8",
  u: "#5cd0ff",
  y: "#e0f8ff",
  w: "#f4f4ff", // fang
};
const SCALE = ["a", "b", "c", "d"];
const BELLY = ["f", "g", "h", "i"];

// graph nodes inside the ring (relative to centre) and the edges between them
const NODES = [[0, -14], [-15, -2], [14, -4], [-7, 12], [9, 14]];
const EDGES = [[0, 1], [0, 2], [1, 3], [2, 4], [3, 4], [1, 2]];

/**
 * pose.spin: rotates the body's scale pattern (0 … 1); pose.pulse: which node is lit;
 * pose.lunge: how far the head thrusts out of the ring; pose.face: normal | angry | hurt | faint;
 * pose.bob: ring height; pose.lean: x offset; pose.gape: mouth open (0 … 1), un-bites the tail.
 */
function frame({ spin = 0, pulse = 0, lunge = 0, face = "normal", bob = 0, lean = 0, gape = 0, squash = 0 }) {
  const out = new Layer(W, H);
  const cx = 48 + lean;
  const cy = 52 + bob;
  const rx = 31 + squash;
  const ry = 30 - squash;

  // the graph inside the ring
  const g = new Layer(W, H);
  for (const [a, b] of EDGES) {
    const hot = a === pulse || b === pulse;
    g.line(cx + NODES[a][0], cy + NODES[a][1] + 3, cx + NODES[b][0], cy + NODES[b][1] + 3, hot ? "u" : "t");
  }
  NODES.forEach(([nx, ny], i) => {
    const lit = i === pulse;
    g.ellipse(cx + nx, cy + ny + 3, lit ? 5 : 4, lit ? 5 : 4, lit ? ["t", "u", "y", "y"] : ["s", "s", "t", "u"], { bias: 0.1 });
    ring(g, cx + nx, cy + ny + 3, lit ? 5 : 4, lit ? 5 : 4, "k");
  });
  out.draw(g);

  // the body: stamps walked round the ring, tail first, head last
  const N = 46;
  const startA = -Math.PI / 2 + 0.55; // the head sits at the top, biting towards the right
  const sweep = Math.PI * 2 - 0.55 - 0.2 - gape * 0.35;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const ang = startA + t * sweep; // clockwise
    const thick = 3.2 + t * 5.4 - (t > 0.97 ? 0 : 0); // thin tail → thick neck
    const px = cx + Math.cos(ang) * rx;
    const py = cy + Math.sin(ang) * ry;
    const seg = new Layer(W, H);
    seg.ellipse(px, py, thick, thick, SCALE, { bias: 0.02 + 0.12 * Math.sin(ang - 2.2) });
    // belly stripe on the inside of the ring
    const ix = cx + Math.cos(ang) * (rx - thick * 0.6);
    const iy = cy + Math.sin(ang) * (ry - thick * 0.6);
    seg.ellipse(ix, iy, thick * 0.45, thick * 0.45, BELLY, { bias: -0.1 });
    // alternating scale marks (spin shifts them round the ring)
    if ((i + Math.round(spin * 4)) % 4 === 0) seg.ellipse(px + Math.cos(ang) * thick * 0.35, py + Math.sin(ang) * thick * 0.35, 1.2, 1.2, ["a", "a", "b", "b"]);
    seg.outline("k");
    out.draw(seg);
  }

  // head: at the end of the sweep, thrusting out of the ring when lunging
  const endA = startA + sweep;
  const hx = cx + Math.cos(endA) * rx + 2 + lunge * 0.6;
  const hy = cy + Math.sin(endA) * ry - 3 - lunge;
  const head = new Layer(W, H);
  // frills behind the head
  for (const s of [-1, 1]) head.poly([[hx - 4, hy + s * 5], [hx - 15, hy + s * 12], [hx - 6, hy + s * 1]], ["a", "b", "c", "d"], () => (s > 0 ? 0.3 : 0.6));
  head.ellipse(hx, hy, 11, 8.5, SCALE, { bias: 0.1 });
  // upper and lower jaw (snout points right, towards the tail)
  const open = 2 + gape * 7;
  head.poly([[hx + 4, hy - 5], [hx + 17, hy - 2 - open * 0.5], [hx + 17, hy + 0], [hx + 4, hy + 2]], SCALE, () => 0.7);
  head.poly([[hx + 4, hy + 2], [hx + 16, hy + 1 + open], [hx + 14, hy + 4 + open], [hx + 2, hy + 7]], BELLY, () => 0.55);
  head.outline("k");
  // fangs and mouth
  head.line(hx + 13, hy - 1, hx + 13, hy + 2 + open * 0.4, "w").line(hx + 8, hy, hx + 8, hy + 2 + open * 0.3, "w");
  if (gape > 0.4) head.line(hx + 5, hy + 3, hx + 15, hy + 1 + open * 0.8, "e");
  // nostril + brow
  head.set(hx + 15, hy - 3, "k");
  // eye
  const ex = hx + 1;
  const ey = hy - 2;
  if (face === "faint") head.line(ex - 3, ey - 2, ex + 3, ey + 2, "k").line(ex - 3, ey + 2, ex + 3, ey - 2, "k");
  else if (face === "hurt") head.line(ex - 3, ey - 2, ex + 2, ey, "k").line(ex - 3, ey + 2, ex + 2, ey, "k");
  else {
    head.ellipse(ex, ey, 4, 4, ["k", "e", "e", "j"], { bias: 0.1 });
    ring(head, ex, ey, 4, 4, "k");
    head.set(ex + 1, ey, "v").set(ex + 1, ey + 1, "v").set(ex + 1, ey - 1, "v");
    if (face === "angry") head.line(ex - 5, ey - 5, ex + 4, ey - 2, "k");
  }
  out.draw(head);

  // tail tip: a small arrow-head so the loop reads as "feeds itself"
  const ta = startA;
  const tx = cx + Math.cos(ta) * rx;
  const ty = cy + Math.sin(ta) * ry;
  const tip = new Layer(W, H);
  tip.poly([[tx - 1, ty - 4], [tx + 6, ty + 1], [tx - 1, ty + 5]], ["g", "h", "i", "i"], () => 0.6);
  tip.outline("k");
  out.draw(tip);
  return out;
}

const hurt = frame({ bob: 2, face: "hurt", lean: 3, squash: 3, pulse: 0 });
const down = frame({ bob: 12, face: "faint", squash: 6, pulse: 3 });

emit(new URL("../../game/sprites/creatures/loopwyrm.ts", import.meta.url), {
  id: "loopwyrm",
  name: "LOOPWYRM",
  script: "loopwyrm",
  w: W,
  h: H,
  palette,
  comment: "Chapter 14 boss: a serpent that bites its own tail, holding a small glowing graph inside its ring while a pulse hops from node to node. Front view, 96×96.",
  fps: { idle: 4, attack: 7, hurt: 8, faint: 6 },
  anims: {
    idle: [frame({ spin: 0, pulse: 0, bob: 0 }), frame({ spin: 0.25, pulse: 2, bob: 1 }), frame({ spin: 0.5, pulse: 4, bob: 0 }), frame({ spin: 0.75, pulse: 3, bob: -1 })],
    attack: [
      frame({ spin: 0.2, pulse: 1, gape: 0.5, face: "angry", bob: 1, squash: 2, lunge: 2 }),
      frame({ spin: 0.4, pulse: 0, gape: 1, face: "angry", bob: -2, squash: -1, lunge: 9 }),
      frame({ spin: 0.6, pulse: 2, gape: 0.3, face: "angry", bob: 2, lean: -3, squash: 1, lunge: 4 }),
    ],
    hurt: [hurt, frame({ bob: 1, face: "hurt", lean: 1, squash: 1, pulse: 1 })],
    faint: [down, dissolve(down, 0.3, 3), dissolve(down, 0.6, 6), dissolve(down, 0.85, 9)],
  },
});
