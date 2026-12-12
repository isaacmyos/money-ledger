// Where each state's label goes, and where the leader lines of the small-state callouts run.
import { type Point, type Ring, ringArea } from "./project.ts";

function inside(ring: Ring, [x, y]: Point): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as Point;
    const [xj, yj] = ring[j] as Point;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function distanceToEdge(ring: Ring, [x, y]: Point): number {
  let best = Infinity;
  for (let i = 0; i < ring.length - 1; i++) {
    const [ax, ay] = ring[i] as Point;
    const [bx, by] = ring[i + 1] as Point;
    const dx = bx - ax;
    const dy = by - ay;
    const len = dx * dx + dy * dy;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return best;
}

/** The inside point farthest from every edge (a coarse pole of inaccessibility) of the biggest ring. */
export function labelPoint(rings: readonly Ring[]): Point {
  const biggest = [...rings].sort((a, b) => Math.abs(ringArea(b)) - Math.abs(ringArea(a)))[0];
  if (biggest === undefined) throw new Error("A state has no rings");
  const xs = biggest.map((p) => p[0]);
  const ys = biggest.map((p) => p[1]);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  let best: Point = [(x0 + x1) / 2, (y0 + y1) / 2];
  let bestDistance = -1;
  for (let step = Math.max(x1 - x0, y1 - y0) / 12; step > 0.05; step /= 2) {
    const around = best;
    const reach = bestDistance < 0 ? Infinity : step * 2;
    for (let x = Math.max(x0, around[0] - reach); x <= Math.min(x1, around[0] + reach); x += step) {
      for (
        let y = Math.max(y0, around[1] - reach);
        y <= Math.min(y1, around[1] + reach);
        y += step
      ) {
        if (!inside(biggest, [x, y])) continue;
        const d = distanceToEdge(biggest, [x, y]);
        if (d > bestDistance) {
          bestDistance = d;
          best = [x, y];
        }
      }
    }
  }
  return best;
}
