import { pathLength } from './generate.ts';
import { type Chart, RULES } from './types.ts';

/** Checks that a map can be played with a single thumb. Returns a list of problems. */
export function validateChart(chart: Chart): string[] {
  const rules = RULES[chart.difficulty];
  const bad: string[] = [];
  let run = 0;
  chart.notes.forEach((n, i) => {
    const at = `${chart.song}/${chart.difficulty} #${i} @${n.t}s`;
    for (const [x, y] of n.path ?? [[n.x, n.y]]) {
      if (x < 0 || x > 1 || y < 0 || y > 1) bad.push(`${at}: outside the playfield`);
    }
    if (n.type === 'slider') {
      const dur = n.end - n.t;
      if (!n.path || n.path.length < 2) bad.push(`${at}: slider without a path`);
      else if (pathLength(n.path) / dur > rules.maxSlide + 0.02) bad.push(`${at}: slider moves too fast`);
      if (dur < rules.minSlide - 0.01) bad.push(`${at}: slider too short`);
    }
    const next = chart.notes[i + 1];
    if (!next) return;
    const gap = next.t - n.end;
    if (gap < rules.minGap - 0.003) bad.push(`${at}: only ${gap.toFixed(3)}s before the next note`);
    run = gap < rules.burstGap - 0.003 ? run + 1 : 0;
    if (run > rules.burstMax) bad.push(`${at}: ${run} very fast notes in a row`);
    const [ex, ey] = n.path ? n.path[n.path.length - 1] : [n.x, n.y];
    const speed = Math.hypot(next.x - ex, next.y - ey) / gap;
    if (speed > rules.maxSpeed + 0.03) bad.push(`${at}: thumb must travel ${speed.toFixed(2)} units/s`);
    if (n.type === 'flick') {
      const want = Math.atan2(next.y - n.y, next.x - n.x);
      const off = Math.abs(Math.atan2(Math.sin(n.dir! - want), Math.cos(n.dir! - want)));
      if (off > Math.PI / 8 + 0.02) bad.push(`${at}: flick points away from the next note`);
    }
  });
  return bad;
}
