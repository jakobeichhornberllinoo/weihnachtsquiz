// Weihnachtsversion: Lichterkette und Schneefall. Rein optisch, greift nicht in app.js ein.
(function () {
  // Lichterkette
  const lights = document.createElement('div');
  lights.className = 'xmas-lights';
  const cols = ['#ff3b3b', '#ffd34d', '#3be27a', '#4db5ff', '#ff7ae0'];
  const n = Math.max(8, Math.round(innerWidth / 55));
  for (let i = 0; i < n; i++) {
    const b = document.createElement('i');
    b.style.setProperty('--b', cols[i % cols.length]);
    b.style.setProperty('--d', (-(i * 0.37) % 1.6).toFixed(2) + 's');
    lights.appendChild(b);
  }
  document.body.appendChild(lights);

  // Schnee (hinter den weißen Karten, damit nichts verdeckt wird)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.createElement('canvas');
  cv.id = 'snow';
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d');
  let W, H, d, flakes = [];
  function size() {
    d = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.width = innerWidth * d; H = cv.height = innerHeight * d;
    const count = Math.round(Math.min(140, innerWidth * innerHeight / 9000)); // Handys: weniger Flocken
    flakes = Array.from({ length: count }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      r: (1 + Math.random() * 2.6) * d, vy: (0.4 + Math.random() * 1.1) * d,
      ph: Math.random() * 6.28, sw: 0.3 + Math.random() * 0.7, a: 0.5 + Math.random() * 0.5
    }));
  }
  size();
  addEventListener('resize', size);
  (function frame(t) {
    if (document.body.dataset.view !== 'editor' && !document.hidden) {
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        const wind = window.xmasWind || 1;   // das Intro lässt hier einen Schneesturm aufziehen
        f.y += f.vy * wind; f.x += Math.sin(t / 1400 + f.ph) * f.sw * d * 0.5 + (wind - 1) * 1.2 * d;
        if (f.y > H + 5) { f.y = -5; f.x = Math.random() * W; }
        if (f.x > W + 5) f.x = -5;
        ctx.globalAlpha = f.a; ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill();
      }
    }
    requestAnimationFrame(frame);
  })(0);
})();
