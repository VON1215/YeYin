import fs from 'node:fs';

const [file, processId] = process.argv.slice(2);
if (!file || !/^\d+$/.test(processId ?? '')) throw new Error('Usage: node tests/analyze-render-trace.mjs trace.ftrace processId');
const rows = fs.readFileSync(file, 'utf8').split('\n');
const pattern = /-(\d+)\s+\(\s*(\d+)\)\s+\[\d+\].*?\s([\d.]+): tracing_mark_write: ([BE])\|(\d+)\|?(.*)/;
const stacks = new Map(), spans = new Map(), frames = [];
for (const row of rows) {
  const match = pattern.exec(row);
  if (!match || match[5] !== processId) continue;
  const [, thread, , seconds, event, , raw] = match;
  const time = Number(seconds) * 1000;
  const stack = stacks.get(thread) ?? [];
  stacks.set(thread, stack);
  if (event === 'B') stack.push({ time, raw });
  else if (stack.length) {
    const start = stack.pop();
    const duration = time - start.time;
    const name = start.raw.replace(/\|[IM]\d+$/, '').replace(/\[.*$/, '').replace(/ num:.*$/, '').replace(/ name:.*$/, '');
    const values = spans.get(name) ?? [];
    values.push(duration); spans.set(name, values);
    if (name === 'H:ReceiveVsync') {
      const deadline = /expectedEnd:\s*(\d+)/.exec(start.raw);
      frames.push({ duration, late: deadline ? time > Number(deadline[1]) / 1e6 : null });
    }
  }
}
function summary(values) {
  const sorted = values.slice().sort((a,b) => a-b);
  const at = p => sorted[Math.max(0, Math.ceil(sorted.length * p)-1)];
  return { count: sorted.length, medianMs: at(.5), p95Ms: at(.95), maxMs: sorted.at(-1), totalMs: sorted.reduce((a,b)=>a+b,0) };
}
const result = {
  file, processId, scope: 'UI thread ReceiveVsync callback; not end-to-end input latency or presentation FPS',
  frames: summary(frames.map(frame => frame.duration)),
  framesPastExpectedEnd: frames.filter(frame => frame.late).length,
  hotspots: [...spans.entries()].map(([name, values])=>({name,...summary(values)})).sort((a,b)=>b.totalMs-a.totalMs).slice(0,20)
};
if (!frames.length) throw new Error('No UI frame callbacks found for this PID; do not treat missing metrics as zero frame time.');
process.stdout.write(JSON.stringify(result, null, 2) + '\n');
