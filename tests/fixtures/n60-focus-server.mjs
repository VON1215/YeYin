import http from 'node:http';
const port = Number(process.argv[2] || 8231);
const page = (short) => `<!doctype html><meta charset="utf-8"><title>N60 focus probe</title>
<style>html,body{margin:0;height:100%;background:#fff}button{width:100vw;height:100vh;border:0;font-size:42px;background:#e8f2ff;color:#123}</style>
<button id="b">START ${short ? 'SHORT' : 'FOCUS'} TONE</button>
<script>
document.getElementById('b').onclick = () => {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume();
  const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = 440;
  const gain = ctx.createGain(); gain.gain.value = 0.2;
  osc.connect(gain); gain.connect(ctx.destination); osc.start();
  if (${short}) {
    gain.gain.setValueAtTime(0.2, ctx.currentTime + 0.7);
    gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.0);
    setTimeout(() => { osc.stop(); ctx.close(); document.getElementById('b').textContent = 'TONE DONE'; }, 1100);
  } else {
    document.getElementById('b').textContent = 'TONE PLAYING';
  }
};
</script>`;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(page(req.url?.startsWith('/short')));
}).listen(port, '127.0.0.1', () => console.log('N60 focus probe listening on ' + port));
