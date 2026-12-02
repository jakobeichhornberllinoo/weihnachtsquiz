// Weihnachtsversion: Musik (Jingle Bells, orchestral) und Intro nach „Start“.
// Wird nach app.js geladen. Nutzt Sound.ctx/Sound.bus aus app.js, bringt aber eigene Instrumente mit.
// Testseite ohne Raum: …/index.html?introtest

// =====================================================================================
// Instrumente: Glockenspiel, Harfe/Pizzicato (gezupfte Saite), Streicher, Chor, Pauke,
// Schlittenglocken, Wusch-Geräusch – alles mit Hall. Keine Samples, alles im Browser erzeugt.
// =====================================================================================
const XmasAudio = (function () {
  if (typeof Sound === 'undefined') return null;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const C = () => Sound.ctx;
  let revIn = null, noiseBuf = null, mIn = null;
  const ks = {};

  // Summe vor dem Lautsprecher: Tiefenfilter gegen Wummern, sanft weniger Höhen (nimmt das „Elektrische“),
  // dann ein Limiter, der Spitzen beim Knall abfängt
  function master() {
    if (mIn && mIn.context === C()) return mIn;
    const c = C(), hp = c.createBiquadFilter(), shelf = c.createBiquadFilter(), lim = c.createDynamicsCompressor();
    hp.type = 'highpass'; hp.frequency.value = 35;
    shelf.type = 'highshelf'; shelf.frequency.value = 6500; shelf.gain.value = -4;
    lim.threshold.value = -9; lim.knee.value = 4; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.25;
    hp.connect(shelf).connect(lim).connect(c.destination);
    revIn = null;
    return (mIn = hp);
  }
  // Hall: künstlicher Konzertsaal. Kurze Vorverzögerung, frühe Reflexionen, danach ein Nachhall,
  // in dem die Höhen schneller verklingen als die Tiefen (klingt warm statt blechern)
  function reverb() {
    if (revIn && revIn.context === C()) return revIn;
    const c = C(), sr = c.sampleRate, len = Math.floor(sr * 2.6), pre = Math.floor(sr * 0.018), ir = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch); let lp = 0;
      for (let i = pre; i < len; i++) {
        const x = (i - pre) / (len - pre);
        lp += (0.85 * (1 - x) * (1 - x) + 0.05) * ((Math.random() * 2 - 1) - lp);
        d[i] = lp * Math.exp(-x * 5.5);
      }
      [0.011, 0.019, 0.027, 0.041].forEach((s, k) => { d[Math.floor(sr * (s + ch * 0.003))] += 0.35 / (k + 1); });
    }
    const conv = c.createConvolver(), g = c.createGain();
    conv.buffer = ir; g.gain.value = 0.32;
    conv.connect(g).connect(master());
    return (revIn = conv);
  }
  // Ausgang = Musik-Bus der App (wird bei „weiter“ ausgeblendet), zusätzlich in den Hall
  function out() {
    const b = Sound.bus;
    if (b && !b._rev) { b.connect(reverb()); b._rev = true; }
    return b;
  }
  function noise() {
    if (noiseBuf && noiseBuf.sampleRate === C().sampleRate) return noiseBuf;
    const c = C(); noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function osc(type, f, t, stop, dest, gainNode) {
    const o = C().createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    o.connect(gainNode || dest); o.start(t); o.stop(stop); return o;
  }

  // Glockenspiel: Grundton + unharmonische Obertöne eines Metallstabs, lang ausklingend
  function glock(m, t, v = 0.06, dest) {
    const o = dest || out(); if (!o) return;
    [[1, 1, 1.8], [2.76, 0.28, 0.6], [5.4, 0.1, 0.3], [8.93, 0.04, 0.15]].forEach(([r, a, d]) => {
      if (mtof(m) * r > 11000) return;   // Obertöne über ~11 kHz weglassen: klangen bei hohen Tönen verzerrt und schrill
      const g = C().createGain(); env(g, t, 0.003, v * a, d); g.connect(o);
      osc('sine', mtof(m) * r, t, t + d + 0.05, null, g);
    });
  }
  // Gezupfte Saite (Karplus-Strong): klingt je nach Lage nach Harfe, Gitarre oder Kontrabass-Pizzicato
  function ksBuf(m, dur) {
    const c = C(), key = m + '|' + dur + '|' + c.sampleRate; if (ks[key]) return ks[key];
    const sr = c.sampleRate, N = Math.max(2, Math.round(sr / mtof(m))), len = Math.floor(sr * dur);
    const b = c.createBuffer(1, len, sr), y = b.getChannelData(0);
    let prev = 0;
    for (let i = 0; i < N; i++) { const r = Math.random() * 2 - 1; y[i] = (r + prev) / 2; prev = r; }   // weicher Anschlag
    const damp = m < 48 ? 0.9985 : 0.996;
    y[N] = y[0] * damp;
    for (let i = N + 1; i < len; i++) y[i] = damp * 0.5 * (y[i - N] + y[i - N - 1]);
    return (ks[key] = b);
  }
  function pluck(m, t, v = 0.12, dur = 1.6, dest) {
    const o = dest || out(); if (!o) return;
    const s = C().createBufferSource(), g = C().createGain();
    s.buffer = ksBuf(m, dur); g.gain.value = v;
    s.connect(g).connect(o); s.start(t);
  }
  // Streicher: je Ton fünf leicht verstimmte Sägezähne (wie mehrere Pulte), weich gefiltert, mit Vibrato
  // und langsamem Einsatz; optional Tremolo
  function strings(midis, t, dur, v = 0.025, att = 0.4, trem = 0, dest) {
    const o = dest || out(); if (!o) return;
    v *= 0.8;
    const c = C(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.value = 1450; f.Q.value = 0.3;
    const vib = c.createOscillator(), vg = c.createGain();
    vib.frequency.value = 5.2; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(7, t + Math.min(0.6, dur));
    vib.connect(vg); vib.start(t); vib.stop(t + dur + 0.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + att);
    g.gain.setValueAtTime(v, t + Math.max(att, dur - 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.5);
    let last = g;
    if (trem) {
      const tg = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      tg.gain.value = 0.55; lg.gain.value = 0.45; lfo.frequency.value = trem;
      lfo.connect(lg).connect(tg.gain); lfo.start(t); lfo.stop(t + dur + 0.6);
      g.connect(tg); last = tg;
    }
    f.connect(g); last.connect(o);
    midis.forEach(m => [-13, -5, 0, 5, 13].forEach(det => {
      const os = osc('sawtooth', mtof(m), t, t + dur + 0.6, f);
      os.detune.value = det + Math.random() * 6 - 3; vg.connect(os.detune);
    }));
  }
  // Chor „Aah“: Sägezahn mit Vibrato durch drei Formant-Filter
  function choir(midis, t, dur, v = 0.12, att = 0.6, dest) {
    const o = dest || out(); if (!o) return;
    v *= 0.8;
    const c = C(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain(), soft = c.createBiquadFilter();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + att);
    g.gain.setValueAtTime(v, t + Math.max(att, dur - 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.7);
    soft.type = 'lowpass'; soft.frequency.value = 3000; soft.Q.value = 0.4;   // nimmt das Schnarren
    g.connect(soft).connect(o);
    lfo.frequency.value = 5.3; lg.gain.value = 14; lfo.connect(lg); lfo.start(t); lfo.stop(t + dur + 0.8);
    const fs = [[730, 6, 1], [1090, 8, 0.7], [2440, 10, 0.25]].map(([fr, q, a]) => {
      const f = c.createBiquadFilter(), fg = c.createGain(); f.type = 'bandpass'; f.frequency.value = fr; f.Q.value = q; fg.gain.value = a;
      f.connect(fg).connect(g); return f;
    });
    midis.forEach(m => [-9, 0, 9].forEach(det => {
      const os = c.createOscillator(); os.type = 'sawtooth'; os.frequency.value = mtof(m); os.detune.value = det;
      lg.connect(os.detune); fs.forEach(f => os.connect(f)); os.start(t); os.stop(t + dur + 0.8);
    }));
  }
  // Pauke: tiefer Ton mit leichtem Absinken, Oberton und dumpfem Schlag
  function timp(m, t, v = 0.35, d = 1.5, dest) {
    const o = dest || out(); if (!o) return;
    const c = C(), g = c.createGain(), g2 = c.createGain(), ng = c.createGain();
    env(g, t, 0.004, v, d); env(g2, t, 0.004, v * 0.3, d * 0.5); env(ng, t, 0.002, v * 0.5, 0.12);
    g.connect(o); g2.connect(o);
    const o1 = osc('sine', mtof(m) * 1.04, t, t + d + 0.1, null, g); o1.frequency.exponentialRampToValueAtTime(mtof(m), t + 0.12);
    osc('sine', mtof(m) * 1.5, t, t + d, null, g2);
    const s = c.createBufferSource(), f = c.createBiquadFilter(); s.buffer = noise(); f.type = 'lowpass'; f.frequency.value = 500;
    s.connect(f).connect(ng).connect(o); s.start(t, Math.random() * 0.5); s.stop(t + 0.2);
  }
  // Schlittenglocken: drei kleine Schellen kurz nacheinander, jede mit eigenen metallischen Teiltönen,
  // dazu nur ein Hauch Rauschen fürs Rasseln (vorher fast nur Rauschen, das zischte)
  function sleigh(t, v = 1, dest) {
    const o = dest || out(); if (!o) return;
    const c = C();
    for (let k = 0; k < 3; k++) {
      const tt = t + k * 0.012 + Math.random() * 0.008, f0 = 2400 + Math.random() * 1400;
      [[1, 1], [1.51, 0.55], [2.13, 0.3], [2.98, 0.15]].forEach(([r, a]) => {
        const g = c.createGain(); env(g, tt, 0.001, 0.014 * v * a, 0.05 + Math.random() * 0.06); g.connect(o);
        osc('sine', f0 * r, tt, tt + 0.14, null, g);
      });
    }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noise(); f.type = 'bandpass'; f.frequency.value = 6500; f.Q.value = 2;
    env(g, t, 0.002, 0.05 * v, 0.05);
    s.connect(f).connect(g).connect(o); s.start(t, Math.random() * 0.8); s.stop(t + 0.09);
  }
  // Blechbläser: Sägezähne, deren Filter sich beim Einsatz öffnet (der typische „Bwaah“-Ansatz),
  // weicher als die Bläser der Klassik-Version
  function brass(midis, t, dur, v = 0.03, dest) {
    const o = dest || out(); if (!o) return;
    const c = C();
    midis.forEach(m => {
      const f = c.createBiquadFilter(), g = c.createGain();
      f.type = 'lowpass'; f.Q.value = 0.7;
      f.frequency.setValueAtTime(350, t); f.frequency.exponentialRampToValueAtTime(m < 50 ? 1200 : 2100, t + 0.08);
      f.frequency.exponentialRampToValueAtTime(m < 50 ? 700 : 1100, t + Math.max(0.1, dur * 0.7));
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * 0.75, t + 0.05);
      g.gain.setValueAtTime(v * 0.75, t + Math.max(0.06, dur - 0.1)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
      f.connect(g).connect(o);
      [-5, 0, 5].forEach(det => { const os = osc('sawtooth', mtof(m), t, t + dur + 0.15, f); os.detune.value = det + Math.random() * 3; });
    });
  }
  // Becken: Rauschen ohne die schrillsten Höhen, klingt lange aus
  function crash(t, dur, v = 0.12, dest) {
    const o = dest || out(); if (!o) return;
    const c = C(), s = c.createBufferSource(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noise(); s.loop = true; hp.type = 'highpass'; hp.frequency.value = 2800; lp.type = 'lowpass'; lp.frequency.value = 10000;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(v * 0.35, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(hp).connect(lp).connect(g).connect(o); s.start(t); s.stop(t + dur + 0.05);
  }
  // Fahrradklingel: ein Anschlag = zwei unharmonische Teiltöne, die schnell abklingen, kurz vibrieren
  function bell(t, v = 1, dest) {
    const o = dest || out(); if (!o) return;
    const c = C();
    [[2950, 1, 0.55], [3820, 0.6, 0.4], [6100, 0.25, 0.18]].forEach(([fr, a, d]) => {
      const g = c.createGain(); env(g, t, 0.0015, 0.05 * v * a, d); g.connect(o);
      const os = osc('sine', fr, t, t + d + 0.1, null, g);
      const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 28; lg.gain.value = fr * 0.004;
      lfo.connect(lg).connect(os.frequency); lfo.start(t); lfo.stop(t + d + 0.1);
    });
  }
  // Wusch: gefiltertes Rauschen, das an- und abschwillt (für fliegende Dinge)
  function whoosh(t, dur, v = 0.12, from = 300, to = 3000, dest) {
    const o = dest || out(); if (!o) return;
    const c = C(), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noise(); s.loop = true; f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    v *= 0.75;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + dur * 0.65); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(o); s.start(t); s.stop(t + dur + 0.05);
  }
  // Zeitplaner: Ein Ton wird erst ~0,35 s vor seinem Einsatz angelegt. Würde man alle Töne des Intros
  // auf einmal anlegen (mehrere tausend Klangbausteine), käme der Browser nicht hinterher und spielte
  // langsamer als das Bild. Wird die Musik vorher beendet (Bus gewechselt), entfallen die restlichen Töne.
  const queue = []; let qIv = null;
  const AHEAD = 0.35;
  function defer(t, fn) {
    const c = C(); if (!c) return;
    if (X.collect) { X.collect.push({ t, fn }); return; }   // Vorberechnung: erst sammeln, dann häppchenweise anlegen
    if (X.immediate || t <= c.currentTime + AHEAD) return fn();
    queue.push({ t, fn, bus: Sound.bus });
    if (!qIv) qIv = setInterval(() => {
      const now = C() ? C().currentTime : 0;
      for (let i = 0; i < queue.length; i++) {
        const q = queue[i];
        if (q.t > now + AHEAD) continue;
        queue.splice(i--, 1);
        if (q.bus && q.bus === Sound.bus) q.fn();
      }
      if (!queue.length) { clearInterval(qIv); qIv = null; }
    }, 40);
  }
  const X = {
    out, master, defer, immediate: false, mtof,
    glock: (m, t, ...r) => defer(t, () => glock(m, t, ...r)),
    pluck: (m, t, ...r) => defer(t, () => pluck(m, t, ...r)),
    strings: (ms, t, ...r) => defer(t, () => strings(ms, t, ...r)),
    choir: (ms, t, ...r) => defer(t, () => choir(ms, t, ...r)),
    timp: (m, t, ...r) => defer(t, () => timp(m, t, ...r)),
    sleigh: (t, ...r) => defer(t, () => sleigh(t, ...r)),
    bell: (t, ...r) => defer(t, () => bell(t, ...r)),
    whoosh: (t, ...r) => defer(t, () => whoosh(t, ...r)),
    brass: (ms, t, d, v) => defer(t, () => brass(ms, t, d, v)),
    crash: (t, d, v) => defer(t, () => crash(t, d, v))
  };
  // Vorab berechnen: baut die Musik in einem OfflineAudioContext (schneller als Echtzeit, eigener Thread)
  // und liefert eine fertige Tonspur. Danach muss beim Abspielen nichts mehr live erzeugt werden.
  // Wichtig: Die Töne werden nicht alle auf einmal angelegt (dann rechnet der Browser tausende wartende
  // Filter ständig mit), sondern in Häppchen von 0,5 s, kurz bevor sie dran sind.
  X.render = (seconds, build) => {
    if (!window.OfflineAudioContext) return Promise.reject(new Error('kein OfflineAudioContext'));
    const sr = 48000, off = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr), STEP = 0.5;
    let bus = null;
    const inside = fn => {
      const saved = { ctx: Sound.ctx, bus: Sound.bus };
      try { Sound.ctx = off; Sound.bus = bus; X.immediate = true; fn(); }
      finally { Sound.ctx = saved.ctx; Sound.bus = saved.bus; X.immediate = false; X.collect = null; }
    };
    let queue = [];
    inside(() => {
      bus = off.createGain(); bus.gain.value = 0.9; bus.connect(master()); Sound.bus = bus;
      X.collect = queue; build(off); X.collect = null;
    });
    queue.sort((a, b) => a.t - b.t);
    const runUntil = until => inside(() => { let i = 0; while (i < queue.length && queue[i].t < until) queue[i++].fn(); queue = queue.slice(i); });
    runUntil(STEP + 0.1);
    for (let w = STEP; w < seconds; w += STEP) off.suspend(w).then(() => { runUntil(w + STEP + 0.1); off.resume(); });
    return off.startRendering();
  };
  X.gliss = (t, notes, gap = 0.05, v = 0.09) => notes.forEach((m, i) => X.pluck(m, t + i * gap, v, 1.8));
  X.shimmer = (t, n = 12, v = 0.035) => { for (let i = 0; i < n; i++) X.glock([96, 93, 91, 88, 86, 84, 81, 79][(i * 3) % 8] + (i % 2 ? 0 : 12), t + i * 0.045, v); };
  X.CMAJ = [48, 52, 55, 60, 64, 67, 72, 76, 79, 84, 88, 91];
  return X;
})();

// =====================================================================================
// Musik: „Jingle Bells“ (James Lord Pierpont, 1857 – gemeinfrei), orchestral gesetzt
// =====================================================================================
const XmasMusic = (function () {
  if (!XmasAudio) return null;
  const X = XmasAudio, E = 0.2;   // eine Achtel bei 150 BPM
  // [Ton, Länge in Achteln]; 72 = c'', 74 = d'', 76 = e'', 77 = f'', 79 = g''
  const A = [[76,2],[76,2],[76,4], [76,2],[76,2],[76,4], [76,2],[79,2],[72,3],[74,1], [76,8]];                              // Jingle bells … all the way
  const B = [[77,2],[77,2],[77,3],[77,1], [77,2],[76,2],[76,2],[76,1],[76,1], [76,2],[74,2],[74,2],[76,2], [74,4],[79,4]]; // Oh what fun … sleigh, hey!
  const Cq = [[77,2],[77,2],[77,2],[77,2], [77,2],[76,2],[76,2],[76,1],[76,1], [79,2],[79,2],[77,2],[74,2], [72,8]];      // … one-horse open sleigh!
  // Akkorde: Grundton (Bass) → Akkordtöne
  const CH = { 36: [60, 64, 67], 41: [60, 65, 69], 38: [62, 66, 72], 43: [59, 62, 65, 67] };
  const PAD = { 36: [48, 55, 60, 64], 41: [53, 57, 60, 65], 38: [50, 54, 60, 62], 43: [47, 50, 55, 59] };

  // ---- Warteraum: ganzer Refrain in Schleife (Glockenspiel + Harfe, Pizzicato-Bass, Streicher, Schlittenglocken) ----
  const steps = []; for (const [m, l] of [...A, ...B, ...A, ...Cq]) { steps.push({ m, l }); for (let i = 1; i < l; i++) steps.push(null); }
  const BASS = [36,36,36,36, 41,36,38,43, 36,36,36,36, 41,36,43,36];
  const orig = Sound.playStep.bind(Sound);
  Sound.playStep = function (s, n, t, step) {
    if (!s.xmas) return orig(s, n, t, step);
    const i = n % steps.length, a = n % 8, root = BASS[Math.floor(i / 8)], ev = steps[i];
    if (ev) { X.glock(ev.m + 12, t, 0.045); X.pluck(ev.m, t, 0.09, 1.4); }
    if (a === 0) { X.pluck(root, t, 0.2, 1.6); X.strings(PAD[root], t, step * 8, 0.014, 0.3); }
    if (a === 4) X.pluck(root + 7, t, 0.18, 1.6);
    if (a === 2 || a === 6) CH[root].forEach(m => X.pluck(m - 12, t, 0.035, 1));
    X.sleigh(t, a % 2 ? 0.35 : 0.6);
  };
  Sound.SONGS.lobby = [{ name: 'Jingle Bells (Orchester)', bpm: 150, xmas: true }];

  const melody = (seq, t, fn) => { for (const [m, l] of seq) { fn(m, t, l * E); t += l * E; } };
  // Begleitung für eine Akkordfolge: Pizzicato-Bass auf 1 und 3, Harfen-Akkord auf 2 und 4, Glocken, Streicher
  const comp = (roots, t, o = {}) => roots.forEach((r, bar) => {
    const tb = t + bar * 8 * E;
    X.strings(PAD[r], tb, 8 * E, o.pad ?? 0.02, o.att ?? 0.15);
    if (o.choir) X.choir(CH[r].map(m => m - 12), tb, 8 * E, o.choir, 0.2);
    if (o.timp) X.timp(r < 40 ? r + 12 : r, tb, o.timp, 1.2);
    for (let a = 0; a < 8; a++) {
      const tt = tb + a * E;
      if (a === 0) X.pluck(r, tt, 0.2, 1.6);
      if (a === 4) X.pluck(r + 7, tt, 0.18, 1.6);
      if (a === 2 || a === 6) CH[r].forEach(m => X.pluck(m - 12, tt, 0.04, 1));
      X.sleigh(tt, (a % 2 ? 0.45 : 0.75) * (o.bells ?? 1));
    }
  });

  // ---- Zeitplan (Sekunden ab Start); Bild und Ton nutzen dieselben Werte ----
  const T = {
    tiers: [1.0, 1.8, 2.6], shoot: [0.7, 2.1],
    act2: 3.2, sleigh: [5.0, 8.4], lights: 8.0,
    act3: 9.6, count: [10.4, 11.2, 12.0], hit: 12.8,
    chorus: 13.6, badge: 15.2, end: 20.0
  };
  let tailIv = null;
  const newBus = () => {
    Sound.bus = Sound.ctx.createGain(); Sound.bus.gain.value = 0.9; Sound.bus.connect(X.master());
    Sound.music = { pause() { clearInterval(tailIv); tailIv = null; } };   // „weiter“ blendet alles aus (stopMusic)
  };

  // ---- Vorab berechnete Tonspuren (gegen Hacken): Intro und Warteraum-Schleife ----
  const Pre = { intro: null, lobby: null };
  const LEAD = 0.08;   // Vorlauf des ersten Tons, gleich wie früher beim Live-Erzeugen
  const playBuf = (buf, loop, offset = 0, loopStart = 0, loopEnd = 0) => {
    const c = Sound.ctx;
    Sound.bus = c.createGain(); Sound.bus.gain.value = 1; Sound.bus.connect(c.destination);
    const src = c.createBufferSource(); src.buffer = buf; src.loop = loop; if (loopEnd) { src.loopStart = loopStart; src.loopEnd = loopEnd; } src.connect(Sound.bus); src.start(c.currentTime, offset);
    Sound.music = { pause() { try { src.stop(c.currentTime + 0.5); } catch (e) { /* schon gestoppt */ } clearInterval(tailIv); tailIv = null; } };
  };
  function prerender() {
    // Warteraum: ein ganzer Refrain-Durchlauf (128 Achtel); der Nachhall vom Ende wird an den Anfang
    // gelegt, damit die Schleife ohne Naht weiterläuft
    const LS = 0.2, CYC = steps.length * LS, TAIL = 3;
    return X.render(CYC + TAIL + 0.1, () => {
      for (let n = 0; n < steps.length; n++) Sound.playStep({ xmas: true }, n, 0.05 + n * LS, LS);
    }).then(r => {
      const sr = r.sampleRate, off = Math.round(0.05 * sr), len = Math.round(CYC * sr);
      const loop = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: sr });
      for (let ch = 0; ch < 2; ch++) {
        const a = r.getChannelData(ch), b = loop.getChannelData(ch);
        for (let i = 0; i < len; i++) b[i] = a[i + off] + (i + off + len < a.length ? a[i + off + len] : 0);
      }
      Pre.lobby = loop;
      return X.render(T.end + 3.6, () => score(LEAD));
    }).then(r => {
      Pre.intro = r;
      // Fragen-Musik: Nachhall vom Ende an den Schleifenanfang (Takt 17) legen
      const LEN = CBARS * CBAR;
      return X.render(LEN + 3.1, () => carolScore(0.05)).then(b => {
        const sr = b.sampleRate, off = Math.round(0.05 * sr), len = Math.round(LEN * sr), ls = Math.round(CLOOP * CBAR * sr);
        const q = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: sr });
        for (let ch = 0; ch < 2; ch++) { const a = b.getChannelData(ch), o = q.getChannelData(ch);
          for (let i = 0; i < len; i++) o[i] = a[i + off];
          for (let i = 0; ls + i < len && i + off + len < a.length; i++) o[ls + i] += a[i + off + len]; }
        Pre.question = q;
      });
    }).then(() => {
      // Zwischenmusik (Auflösung, Zwischenstand): ebenfalls als nahtlose Schleife
      const CYC = VQ * 4 * VROOTS.length, TAIL = 3;
      return X.render(CYC + TAIL + 0.1, () => betweenScore(0.05)).then(b => { Pre.between = wrapLoop(b, 0.05, CYC); });
    }).then(() => X.render(FAN_LEN, () => fanfareScore(0.05))).then(r => { Pre.fanfare = r; });
  }
  // Nachhall vom Ende an den Anfang legen, damit die Schleife ohne Naht weiterläuft
  function wrapLoop(r, start, cyc) {
    const sr = r.sampleRate, off = Math.round(start * sr), len = Math.round(cyc * sr);
    const loop = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: sr });
    for (let ch = 0; ch < 2; ch++) {
      const a = r.getChannelData(ch), b = loop.getChannelData(ch);
      for (let i = 0; i < len; i++) b[i] = a[i + off] + (i + off + len < a.length ? a[i + off + len] : 0);
    }
    return loop;
  }

  // ---- Zwischenmusik: Strophe von „Jingle Bells“ („Dashing through the snow“), ruhiger gesetzt ----
  // Harfe + leises Glockenspiel, Pizzicato-Bass, Streicher-Teppich, Schellen nur auf 2 und 4.
  // Leiser als im Warteraum, weil bei Auflösung und Zwischenstand geredet wird. [Ton, Viertel]
  const VQ = 0.5;   // eine Viertel bei 120 BPM
  const V = [[67,1],[76,1],[74,1],[72,1], [67,3],[67,.5],[67,.5], [67,1],[76,1],[74,1],[72,1], [69,4],
             [69,1],[77,1],[76,1],[74,1], [71,4], [79,1],[79,1],[77,1],[74,1], [76,4],
             [67,1],[76,1],[74,1],[72,1], [67,4], [67,1],[76,1],[74,1],[72,1], [69,3],[69,1],
             [69,1],[77,1],[76,1],[74,1], [79,1],[79,1],[79,1],[79,1], [81,1],[79,1],[77,1],[74,1], [72,4]];
  const VROOTS = [36,36,36,41, 41,43,43,36, 36,36,36,41, 41,38,43,36];
  function betweenScore(t0) {
    let t = t0;
    for (const [m, l] of V) { X.pluck(m, t, 0.09, 1.6); X.glock(m + 12, t, 0.026); t += l * VQ; }
    VROOTS.forEach((r, bar) => {
      const tb = t0 + bar * 4 * VQ;
      X.strings(PAD[r], tb, 4 * VQ, 0.011, 0.5);
      X.pluck(r, tb, 0.15, 1.8); X.pluck(r + 7, tb + 2 * VQ, 0.13, 1.8);
      [1, 3].forEach(b => { CH[r].forEach(m => X.pluck(m - 12, tb + b * VQ, 0.028, 1)); X.sleigh(tb + b * VQ, 0.28); });
    });
  }

  // ---- Fragen-Musik: „Carol of the Bells“ (Mykola Leontowytsch, „Schtschedryk“, 1916 – gemeinfrei) ----
  // Das Vier-Ton-Glockenmotiv b'–a'–b'–g' im 3/4-Takt über der absteigenden Basslinie g–f–es–d.
  // Steigert sich in vier Stufen à 8 Takte; bei langen Fragen wiederholen sich nur die Stufen 3 und 4.
  const CQ = 0.32, CBAR = 3 * CQ, CBARS = 32, CLOOP = 16;   // Viertel, Takt, Takte gesamt, Schleife ab Takt 17
  const CBASS = [43, 41, 39, 38];
  const CPAD = { 43: [55, 58, 62], 41: [53, 57, 60], 39: [51, 55, 58], 38: [50, 54, 57] };
  const MOTIF = [[0, 1], [-1, 0.5], [0, 0.5], [-3, 1]];   // Abstand zu b' (70), Länge in Vierteln
  function carolScore(t0) {
    for (let bar = 0; bar < CBARS; bar++) {
      const tb = t0 + bar * CBAR, r = CBASS[bar % 4], stage = Math.floor(bar / 8);
      // Motiv: Harfe + Glockenspiel, ab Stufe 3 zusätzlich eine Terz darüber
      let t = tb;
      MOTIF.forEach(([d, l], i) => {
        X.pluck(70 + d, t, 0.11, 1.2); X.glock(82 + d, t, stage ? 0.03 : 0.022);
        if (stage >= 2) { const up = [74, 72, 74, 70][i]; X.pluck(up, t, 0.07, 1); X.glock(up + 12, t, 0.02); }
        t += l * CQ;
      });
      if (stage >= 1) {   // Bass und Streicher
        X.pluck(r, tb, 0.17, 1.6); X.pluck(r + 12, tb + 2 * CQ, 0.07, 1);
        X.strings(CPAD[r], tb, CBAR, stage >= 2 ? 0.02 : 0.013, stage >= 2 ? 0.08 : 0.3);
      }
      if (stage >= 2) {   // Pauke auf 1, leises Ticken auf jedem Schlag
        X.timp(r < 40 ? r + 12 : r, tb, 0.17, 0.8);
        for (let b = 0; b < 3; b++) X.pluck(96, tb + b * CQ, b ? 0.025 : 0.04, 0.25);
      }
      if (stage >= 3) {   // absteigende Linie in Bläsern und Chor, dazu Schellen
        const line = [79, 77, 75, 74, 67, 65, 63, 62][bar % 8];
        X.brass([line], tb, CBAR * 0.95, 0.026);
        X.choir([line - 12, CPAD[r][1]], tb, CBAR, 0.06, 0.1);
        X.sleigh(tb + CQ, 0.3); X.sleigh(tb + 2 * CQ, 0.3);
      }
    }
  }

  // ---- Weihnachts-Tusch bei der Siegerehrung (wenn kein eigener Siegersong gewählt ist) ----
  // „Jingle bells, jingle bells, jingle all the way“ mit Bläsern und Glocken, dann großer Schlussakkord
  const FE = 0.14, FAN_LEN = 24 * FE + 3.6;
  function fanfareScore(t0) {
    let t = t0;
    for (const [m, l] of A) { X.glock(m + 12, t, 0.07); X.brass([m, m - 12], t, l * FE * 0.9, 0.034); X.pluck(m, t, 0.1, 1); t += l * FE; }
    for (let k = 0; k < 6; k++) X.timp(k % 2 ? 43 : 36, t0 + k * 4 * FE, 0.22, 0.6);
    const f = t0 + 24 * FE;
    X.timp(36, f, 0.5, 2.5); X.crash(f, 2.6, 0.1);
    X.brass([48, 55, 60, 64, 67, 72], f, 2.2, 0.04);
    X.strings([48, 55, 64, 72], f, 2.2, 0.03, 0.05);
    X.choir([60, 64, 67, 72], f, 2.2, 0.14, 0.1);
    X.gliss(f, [...X.CMAJ, 96], 0.03, 0.07);
    X.shimmer(f + 0.3, 12, 0.03);
  }
  const origFanfare = Sound.fanfare.bind(Sound);
  Sound.fanfare = function () {
    if (!(Pre.fanfare && this.on && this.ctx)) return origFanfare();
    const s = this.ctx.createBufferSource(); s.buffer = Pre.fanfare; s.connect(this.ctx.destination); s.start();
  };

  // Auflösung und Zwischenstand: Zwischenmusik statt Stille (außer im Editor ist eine eigene MP3 gewählt).
  // Sie macht nach jeder Frage dort weiter, wo sie aufgehört hat.
  let betweenAt = 0;
  const origPhase = Sound.phaseMusic.bind(Sound);
  Sound.phaseMusic = function (phase) {
    const own = typeof OwnMusic !== 'undefined' && OwnMusic.ready;
    if ((phase === 'reveal' || phase === 'leaderboard') && Pre.between && !own) {
      if (this.cur === 'xbetween' && this.music) return;   // läuft schon
      this.stopMusic(); this.cur = 'xbetween';
      if (!this.on || !this.ctx) return;
      const from = betweenAt % Pre.between.duration, t0 = this.ctx.currentTime;
      playBuf(Pre.between, true, from);
      const mus = this.music, stop = mus.pause;
      mus.pause = function () { betweenAt = from + (Sound.ctx.currentTime - t0); stop.call(mus); };
      return;
    }
    return origPhase(phase);
  };
  // Warteraum-Musik: fertige Schleife statt Live-Erzeugung, sobald sie berechnet ist
  const origStart = Sound.startMusic.bind(Sound);
  Sound.startMusic = function (kind = 'question', fixed) {
    const song = (this.SONGS[kind] || [])[Number.isInteger(fixed) ? fixed : 0];
    if (kind === 'lobby' && song && song.xmas && Pre.lobby && this.on && this.ctx) { this.stopMusic(); playBuf(Pre.lobby, true); return; }
    // Fragen: „Carol of the Bells“ von vorn, bei langen Fragen Schleife über die zweite Hälfte
    if (kind === 'question' && Pre.question && this.on && this.ctx) { this.stopMusic(); playBuf(Pre.question, true, 0, CLOOP * CBAR, CBARS * CBAR); return; }
    return origStart(kind, fixed);
  };
  // im Hintergrund berechnen, kurz nachdem die Seite geladen ist
  window.addEventListener('load', () => setTimeout(() => prerender().catch(e => console.warn('Weihnachtsmusik: Vorberechnung fehlgeschlagen, spiele live', e)), 600));

  function intro() {
    if (!Sound.on || !Sound.ctx) return;
    Sound.stopMusic();
    if (Pre.intro) playBuf(Pre.intro, false);
    else { newBus(); score(Sound.ctx.currentTime + LEAD); }   // Rückfall: live erzeugen
    const myBus = Sound.bus;
    setTimeout(() => { if (Sound.bus === myBus && Sound.cur === 'show') tail(); }, (T.end + 3) * 1000);
  }

  // Die komplette Intro-Musik; t0 = Zeitpunkt von Sekunde 0
  function score(t0) {
    const c = Sound.ctx, at = s => t0 + s;

    // ---- Akt 1: Nacht, der Baum wächst ----
    X.strings([48, 55, 64], at(0), 3.4, 0.018, 1.6);
    X.choir([60, 64, 67], at(0.9), 2.5, 0.1, 1.2);
    for (let s = 0; s < T.act2; s += 0.4) X.sleigh(at(s), 0.2 + s / 6);
    T.tiers.forEach((s, i) => { X.timp([36, 43, 48][i], at(s), 0.35 + i * 0.05, 1.4); X.gliss(at(s), X.CMAJ.slice(i * 3, i * 3 + 4), 0.04, 0.06); });
    T.shoot.forEach(s => { X.whoosh(at(s), 0.9, 0.06, 2000, 7000); X.shimmer(at(s + 0.3), 6, 0.02); });

    // ---- Akt 2: Kugeln im Takt, Schlitten, Lichter ----
    melody(A, at(T.act2), (m, t) => { X.glock(m + 12, t, 0.07); X.pluck(m, t, 0.12, 1.4); });
    comp([36, 36, 36, 36], at(T.act2), { pad: 0.016, att: 0.6, bells: 0.6 });
    // Weihnachtsmann auf der Leeze fliegt von rechts nach links: Klingel, Glöckchen und Wusch wandern durchs Stereobild
    const [s0, s1] = T.sleigh, pan = c.createStereoPanner();
    pan.pan.setValueAtTime(0.9, at(s0)); pan.pan.linearRampToValueAtTime(-0.9, at(s1)); pan.connect(X.out());
    X.whoosh(at(s0), s1 - s0, 0.07, 400, 1800, pan);
    for (let s = s0; s < s1; s += 0.2) X.sleigh(at(s), 0.2 + 0.4 * Math.sin(Math.PI * (s - s0) / (s1 - s0)), pan);
    [0.5, 1.6, 2.7].forEach(d => { X.bell(at(s0 + d), 1, pan); X.bell(at(s0 + d + 0.16), 0.9, pan); });   // kling-kling
    X.gliss(at(T.lights), [...X.CMAJ, 96], 0.09, 0.07);
    X.shimmer(at(T.lights + 1.1), 10, 0.025);

    // ---- Akt 3: Spannung, Schneesturm, Countdown ----
    X.strings([43, 55, 59, 62, 65], at(T.act3), T.hit - T.act3, 0.05, T.hit - T.act3 - 0.1, 13);
    X.choir([55, 59, 62, 65], at(T.act3), T.hit - T.act3, 0.16, 3);
    X.whoosh(at(T.act3), T.hit - T.act3, 0.11, 200, 5000);
    for (let s = T.act3, gap = 0.2, k = 0; s < T.hit - 0.04; s += gap, gap = Math.max(0.05, gap * 0.92), k++) {
      X.timp(43, at(s), 0.06 + 0.22 * (s - T.act3) / (T.hit - T.act3), 0.5);
      if (k % 2) X.sleigh(at(s), 0.5);
    }
    T.count.forEach((s, i) => {
      X.timp(31, at(s), 0.42, 1.2);
      X.brass([43, 50, 55, 62].map(m => m + i * 2), at(s), 0.4, 0.032);
      X.glock(91 - i * 3, at(s), 0.06);
    });

    // ---- Knall ----
    const hit = at(T.hit);
    X.timp(36, hit, 0.5, 2.6); X.timp(24, hit, 0.38, 2.4);
    X.crash(hit, 2.8, 0.14);
    X.brass([48, 55, 60, 64, 67, 72], hit, 1.4, 0.045);
    X.strings([36, 48, 60, 64, 67, 72], hit, 1.0, 0.04, 0.02);
    X.choir([60, 64, 67, 72], hit, 1.6, 0.18, 0.05);
    X.gliss(hit + 0.05, X.CMAJ, 0.025, 0.08);
    X.shimmer(hit + 0.1, 16, 0.04);
    X.whoosh(hit, 1.4, 0.09, 6000, 300);   // Explosion fliegt auseinander

    // ---- Refrain mit vollem Orchester ----
    melody(Cq, at(T.chorus), (m, t, d) => { X.glock(m + 12, t, 0.085); X.pluck(m, t, 0.12, 1.2); X.brass([m], t, d * 0.9, 0.026); });
    comp([41, 36, 43, 36], at(T.chorus), { pad: 0.028, choir: 0.11, timp: 0.26 });
    X.timp(48, at(T.badge), 0.35, 1); X.glock(96, at(T.badge), 0.05); X.glock(100, at(T.badge + 0.08), 0.05);
    for (let s = T.end - 0.8, gap = 0.12; s < T.end - 0.03; s += gap, gap = Math.max(0.04, gap * 0.85)) X.timp(43, at(s), 0.15, 0.4);
    const fin = at(T.end);
    X.timp(36, fin, 0.6, 3); X.crash(fin, 3.2, 0.13);
    X.brass([36, 48, 55, 60, 64, 67], fin, 2.8, 0.045);
    X.strings([36, 48, 55, 64, 72], fin, 2.8, 0.035, 0.05);
    X.choir([60, 64, 67, 72], fin, 2.8, 0.16, 0.1);
    X.gliss(fin, [...X.CMAJ, 96], 0.03, 0.07);
    X.shimmer(fin + 0.4, 12, 0.03);
  }

  function tail() {
    if (!Sound.on || !Sound.ctx) return;
    if (!Sound.bus) newBus();
    clearInterval(tailIv);
    let next = Sound.ctx.currentTime + 0.05, k = 0;
    tailIv = setInterval(() => {
      while (next < Sound.ctx.currentTime + 0.3) {
        X.sleigh(next, k % 4 === 0 ? 0.35 : 0.15);
        if (k % 16 === 0) X.glock([84, 88, 91, 86][(k / 16) % 4], next, 0.02);
        next += 0.4; k++;
      }
    }, 100);
  }

  // „Ton an“ mitten im Intro: nur die leisen Glocken (der Rest wäre nicht mehr synchron)
  Sound.playShow = (start, hitSec, onGo) => { Sound.stopMusic(); tail(); if (onGo) onGo(0); };

  return { intro, T, Pre, score, prerender };
})();

// =====================================================================================
// Intro nach „Start“ – Spannungsbogen, ca. 20 Sekunden
//   Akt 1  Kamera fährt vom Nachthimmel herunter, Sternschnuppen, der Baum wächst
//   Akt 2  Kugeln fallen im Takt, ein Rentierschlitten fliegt vorbei, die Lichter gehen an
//   Akt 3  Schneesturm, das Geschenk wackelt, Kamera fährt heran, großer Countdown 3-2-1
//   Knall  Bildschirm bebt, Stern leuchtet, Geschenk explodiert, Sachen fliegen durchs Bild,
//          der Titel des Quiz fliegt Buchstabe für Buchstabe ein, „Noch N Tage bis Heiligabend“
// Aufgerufen von renderShow() in app.js; die Testseite (?introtest) nutzt dieselbe Funktion.
// =====================================================================================
window.XmasShow = function (app) {
  const T = XmasMusic ? XmasMusic.T : { tiers: [1.0, 1.8, 2.6], shoot: [0.7, 2.1], act2: 3.2, sleigh: [5.0, 8.4], lights: 8.0, act3: 9.6, count: [10.4, 11.2, 12.0], hit: 12.8, chorus: 13.6, badge: 15.2, end: 20.0 };
  const st = app.state || {};
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const kicker = st.title || (app.settings && app.settings.showTitle) || (typeof SHOW_TITLE !== 'undefined' ? SHOW_TITLE : 'Tutoriums-Quiz');
  const big = (app.quiz && app.quiz.title) || 'Weihnachtsquiz';

  // „Noch N Tage bis Heiligabend“ – rechnet sich jede Woche selbst
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((new Date(now.getFullYear(), 11, 24) - today) / 864e5);
  const badge = days > 1 ? `Noch ${days} Tage bis Heiligabend` : days === 1 ? 'Morgen ist Heiligabend!' : days === 0 ? 'Heute ist Heiligabend!'
    : (now.getMonth() === 11 && now.getDate() <= 26) ? 'Frohe Weihnachten!' : 'Frohe Feiertage!';

  // Kugeln fallen genau auf die Töne von „Jingle bells, jingle bells, jingle all the way“
  const noteT = []; { let t = T.act2; for (const l of [2, 2, 4, 2, 2, 4, 2, 2, 3, 1, 8]) { noteT.push(t); t += l * 0.2; } }
  const balls = [[100, 92, '#e0313f'], [74, 148, '#f5c542'], [128, 140, '#4db5ff'], [100, 126, '#e0e6ee'],
    [58, 210, '#e0313f'], [142, 202, '#f5c542'], [82, 186, '#c86bff'], [120, 216, '#e0313f'],
    [72, 104, '#4db5ff'], [130, 98, '#f5c542'], [100, 168, '#e0313f']];
  const ballSvg = balls.map(([x, y, col], i) =>
    `<g class="xi-ball" style="--t:${noteT[i].toFixed(2)}s"><circle cx="${x}" cy="${y}" r="8" fill="${col}"/><circle cx="${x - 2.6}" cy="${y - 2.6}" r="2.3" fill="#fff" opacity=".65"/></g>`).join('');
  const lightPos = [];
  [[62, 92, 138, 104], [48, 152, 152, 166], [34, 214, 166, 228]].forEach(([x1, y1, x2, y2]) => {
    for (let k = 0; k <= 6; k++) { const f = k / 6; lightPos.push([x1 + (x2 - x1) * f, y1 + (y2 - y1) * f + Math.sin(f * Math.PI) * 9]); }
  });
  const cols = ['#ff3b3b', '#ffd34d', '#3be27a', '#4db5ff', '#ff7ae0'];
  const lightSvg = lightPos.map(([x, y], i) =>
    `<circle class="xi-light" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.4" style="--c:${cols[i % 5]};--t:${(T.lights + i * 0.06).toFixed(2)}s"/>`).join('');
  const star = Array.from({ length: 10 }, (_, i) => { const a = (-90 + i * 36) * Math.PI / 180, r = i % 2 ? 7.5 : 18; return `${(100 + r * Math.cos(a)).toFixed(1)},${(24 + r * Math.sin(a)).toFixed(1)}`; }).join(' ');
  const sky = Array.from({ length: 60 }, () =>
    `<i style="left:${rnd(0, 100).toFixed(1)}%;top:${rnd(0, 62).toFixed(1)}%;--d:${rnd(0, 3).toFixed(2)}s;--s:${rnd(1, 3).toFixed(1)}px"></i>`).join('');
  // Titel: jeder Buchstabe fliegt aus einer anderen Richtung ein
  let k = 0;
  const letters = big.split(' ').map(w => `<span class="xi-word">${[...w].map(ch =>
    `<span class="xi-ch" style="--x:${rnd(-70, 70).toFixed(0)}vw;--y:${rnd(-60, 60).toFixed(0)}vh;--r:${rnd(-260, 260).toFixed(0)}deg;--dl:${(0.15 + (k++) * 0.035).toFixed(3)}s">${esc(ch)}</span>`).join('')}</span>`).join(' ');
  const size = big.length <= 12 ? 7.4 : big.length <= 20 ? 5.8 : big.length <= 30 ? 4.6 : 3.6;

  // Prinzipalmarkt mit Lambertikirche als Silhouette: Giebelhäuser (Treppen-, Spitz- und Schweifgiebel)
  // mit Bogengängen; die Fenster gehen beim Knall nacheinander an
  function town() {
    const K = 0.54, VW = 1600, W = VW / K, base = 500;   // K: verkleinert, damit Turmspitze und Giebel im flachen 16:9-Streifen ganz zu sehen sind
    let houses = '', wins = '', arches = '', x = -30, n = 0;
    const win = (wx, wy, w, h) => { wins += `<rect class="xi-win${Math.random() < 0.22 ? ' lit' : ''}" x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="${w}" height="${h}" rx="2" style="--dl:${rnd(0, 1.4).toFixed(2)}s"/>`; };
    while (x < W) {
      if (x > 2410 && x < 2585) { x = 2595; continue; }   // Platz für Lamberti (rechts, neben dem Text)
      const w = rnd(96, 132), h = rnd(200, 275), top = base - h, gh = rnd(70, 105), type = n++ % 3;
      let d = `M${x.toFixed(0)},${base} V${top.toFixed(0)}`;
      if (type === 0) {   // Treppengiebel
        const st = 4, sw = w / (st * 2), sh = gh / st;
        for (let i = 0; i < st; i++) d += ` h${sw.toFixed(1)} v${(-sh).toFixed(1)}`;
        for (let i = 0; i < st; i++) d += ` h${sw.toFixed(1)} v${sh.toFixed(1)}`;
      } else if (type === 1) {   // Spitzgiebel
        d += ` L${(x + w / 2).toFixed(0)},${(top - gh).toFixed(0)} L${(x + w).toFixed(0)},${top.toFixed(0)}`;
      } else {   // Schweifgiebel
        d += ` C${(x + w * 0.08).toFixed(0)},${(top - gh * 0.6).toFixed(0)} ${(x + w * 0.36).toFixed(0)},${(top - gh * 0.45).toFixed(0)} ${(x + w * 0.4).toFixed(0)},${(top - gh).toFixed(0)}`
          + ` H${(x + w * 0.6).toFixed(0)} C${(x + w * 0.64).toFixed(0)},${(top - gh * 0.45).toFixed(0)} ${(x + w * 0.92).toFixed(0)},${(top - gh * 0.6).toFixed(0)} ${(x + w).toFixed(0)},${top.toFixed(0)}`;
      }
      d += ` V${base} Z`;
      houses += `<path d="${d}" fill="${n % 2 ? '#0f2038' : '#132642'}" stroke="#08131f" stroke-width="3"/>`;
      // Bogengang im Erdgeschoss
      const na = Math.max(2, Math.floor(w / 44)), aw = w / na;
      for (let i = 0; i < na; i++) { const ax = x + i * aw + 5, r = (aw - 10) / 2; arches += `<path d="M${ax.toFixed(0)},${base} V${base - 48} a${r.toFixed(1)},${r.toFixed(1)} 0 0 1 ${(aw - 10).toFixed(1)},0 V${base} Z" fill="#0a1626"/>`; }
      // Fenster: Reihen in der Fassade, eines im Giebel
      const cols = w > 115 ? 3 : 2, cw = w / cols;
      for (let y = top + 22; y < base - 100; y += 46) for (let c = 0; c < cols; c++) win(x + c * cw + cw / 2 - 8, y, 16, 24);
      win(x + w / 2 - 7, top - gh * 0.55, 14, 20);
      x += w;
    }
    // Lambertikirche: Turm mit durchbrochener Spitze und den drei Käfigen
    const lx = 2463, lw = 120;
    const lamberti = `
      <rect x="${lx}" y="190" width="${lw}" height="${base - 190}" fill="#10233b"/>
      <rect x="${lx + 14}" y="120" width="${lw - 28}" height="72" fill="#10233b"/>
      <polygon points="${lx + 8},124 ${lx + lw / 2},4 ${lx + lw - 8},124" fill="#10233b"/>
      ${[0, 1, 2].map(i => `<polygon points="${lx + 22 + i * 25},120 ${lx + 32 + i * 25},96 ${lx + 42 + i * 25},120" fill="#10233b"/>`).join('')}
      ${[0, 1, 2].map(i => `<line x1="${lx + 30 + i * 30}" y1="190" x2="${lx + 30 + i * 30}" y2="206" stroke="#0a1626" stroke-width="2"/><rect x="${lx + 23 + i * 30}" y="206" width="14" height="22" rx="2" fill="none" stroke="#0a1626" stroke-width="3"/>`).join('')}
      <path d="M${lx + 40},${base} V${base - 120} a20,20 0 0 1 40,0 V${base} Z" fill="#0a1626"/>`;
    for (let y = 250; y < base - 150; y += 60) win(lx + lw / 2 - 9, y, 18, 34);
    [0, 1, 2].forEach(i => win(lx + 26 + i * 25, 138, 12, 30));
    return `<svg viewBox="0 0 ${VW} ${base * K}" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><g transform="scale(${K})">${houses}${lamberti}${arches}${wins}</g></svg>`;
  }

  // Spitznamen der Mitspielenden (fliegen beim Knall mit durchs Bild)
  const names = Object.values(app.players || {}).map(p => p && p.name).filter(Boolean).slice(0, 60);

  const stage = document.createElement('div');
  stage.className = 'host xi-stage';
  const vars = { '--hit': T.hit, '--act2': T.act2, '--act3': T.act3, '--s0': T.sleigh[0], '--sd': T.sleigh[1] - T.sleigh[0], '--badge': T.badge, '--end': T.end };
  Object.entries(vars).forEach(([n, v]) => stage.style.setProperty(n, v + 's'));
  stage.innerHTML = `
    <div class="xi-shake">
      <div class="xi-cam">
        <div class="xi-sky">${sky}</div>
        ${T.shoot.map(s => `<div class="xi-shoot" style="--t:${s}s"></div>`).join('')}
        <div class="xi-moon"></div>
        <div class="xi-sleigh"><span class="xi-bike">🚲<span class="xi-santa">🎅</span><span class="xi-sack">🎁</span></span></div>
        <div class="xi-town">${town()}</div>
        <div class="xi-ground"></div>
        <div class="xi-tree">
          <div class="xi-rays"></div>
          <svg viewBox="0 0 200 260" aria-hidden="true">
            <rect class="xi-pop" x="88" y="230" width="24" height="26" rx="2" fill="#6b3e1f" style="--t:.4s"/>
            <polygon class="xi-pop" points="100,118 18,238 182,238" fill="#17703f" style="--t:${T.tiers[0]}s"/>
            <polygon class="xi-pop" points="100,66 32,174 168,174" fill="#1d8a4d" style="--t:${T.tiers[1]}s"/>
            <polygon class="xi-pop" points="100,22 50,116 150,116" fill="#23a35b" style="--t:${T.tiers[2]}s"/>
            ${lightSvg}${ballSvg}
            <polygon class="xi-star" points="${star}"/>
          </svg>
          <div class="xi-gift">
            <div class="xi-glow"></div>
            <div class="xi-box"></div><div class="xi-lid"></div>
          </div>
        </div>
      </div>
      <div class="xi-vignette"></div>
      <div class="xi-text">
        <p style="--t:.4s;--u:${T.act2 - 0.3}s">Es ist Dezember im Tutorium&nbsp;…</p>
        <p style="--t:${T.act2 + 0.2}s;--u:5.8s">Der Weihnachtsstress beginnt&nbsp;…</p>
        <p style="--t:6.2s;--u:${T.act3 - 1.2}s">…&nbsp;die ULB wird immer voller&nbsp;…</p>
        <p style="--t:${T.act3 - 0.9}s;--u:${T.count[0] - 0.05}s">…&nbsp;aber ein Highlight bleibt.</p>
      </div>
      <div class="xi-count">${T.count.map((s, i) => `<b style="--t:${s}s">${3 - i}</b>`).join('')}</div>
      <div class="xi-logo">
        <div class="xi-kicker">${esc(kicker)}</div>
        <div class="xi-title" style="font-size:clamp(34px, ${size}vw, ${Math.round(size * 18)}px)">${letters}</div>
        <div class="xi-meta">${app.total ? app.total() : 0} Fragen · ${app.count ? app.count() : 0} Mitspielende</div>
        <div class="xi-badge">${esc(badge)}</div>
      </div>
    </div>
    <div class="xi-fx"></div>
    <div class="xi-flash"></div>
    <div class="host-actions">
      <span class="hint">Leertaste = erste Frage</span>
      <button class="btn big">Los geht’s ▶</button>
    </div>`;
  stage.querySelector('.host-actions .btn').addEventListener('click', () => app.next());
  if (app.topbar) stage.appendChild(app.topbar());
  document.getElementById('app').replaceChildren(stage);

  if (XmasMusic) XmasMusic.intro();

  // ---------- Effekte, die Skript brauchen (zeitlich an denselben Plan gekoppelt) ----------
  const fx = stage.querySelector('.xi-fx'), shaker = stage.querySelector('.xi-shake');
  const timers = [], ivs = [];
  const at = (s, fn) => timers.push(setTimeout(() => { if (stage.isConnected) fn(); }, s * 1000));
  const every = (ms, fn) => { const id = setInterval(() => stage.isConnected ? fn() : clearInterval(id), ms); ivs.push(id); return id; };
  const stop = id => clearInterval(id);
  const stageRect = () => stage.getBoundingClientRect();
  const shake = (px, ms) => shaker.animate(
    Array.from({ length: 10 }, (_, i) => ({ transform: i === 9 ? 'none' : `translate(${rnd(-px, px)}px, ${rnd(-px, px)}px) rotate(${rnd(-px, px) / 12}deg)` })),
    { duration: ms, easing: 'ease-out' });
  const EMO = ['🎁', '⭐', '🍪', '🔔', '❄️', '🍬', '🎄', '🧦', '⛄', '🍭', '✨', '🦌', '🎅', '🕯️'];
  function particle(x, y, emoji, o) {
    const el = document.createElement('span');
    el.className = 'xi-p'; el.textContent = emoji;
    el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.fontSize = o.size + 'px';
    fx.appendChild(el);
    el.animate(o.frames, { duration: o.dur, easing: o.ease || 'cubic-bezier(.15,.7,.35,1)', fill: 'forwards' }).onfinish = () => el.remove();
  }
  // Explosion: Sachen fliegen in alle Richtungen und fallen dann aus dem Bild
  function burst(x, y, n, spread) {
    const H = stageRect().height;
    for (let i = 0; i < n; i++) {
      const ang = rnd(-Math.PI * 0.95, -Math.PI * 0.05) + (Math.random() < 0.25 ? rnd(-0.6, 0.6) + Math.PI / 2 : 0);
      const dist = rnd(0.25, 1) * spread, dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist, rot = rnd(-720, 720);
      particle(x, y, EMO[i % EMO.length], {
        size: rnd(H * 0.04, H * 0.1), dur: rnd(1800, 3000),
        frames: [
          { transform: 'translate(-50%,-50%) scale(.2) rotate(0deg)', opacity: 1 },
          { transform: `translate(calc(-50% + ${dx * 0.75}px), calc(-50% + ${dy}px)) scale(1.3) rotate(${rot * 0.5}deg)`, opacity: 1, offset: 0.45 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + H * 0.9}px)) scale(1) rotate(${rot}deg)`, opacity: 0 }]
      });
    }
  }
  // Spitznamen fliegen als Namensschilder aus dem Geschenk, quer über die ganze Bühne
  function nameBurst(x, y) {
    const S = stageRect(), list = names.slice().sort(() => Math.random() - 0.5);
    list.forEach((nm, i) => setTimeout(() => {
      const el = document.createElement('span');
      el.className = 'xi-name'; el.textContent = nm;
      el.style.left = x + 'px'; el.style.top = y + 'px';
      el.style.fontSize = (S.height * rnd(0.03, 0.045)) + 'px';
      fx.appendChild(el);
      const tx = rnd(-0.8, -0.05) * S.width, ty = rnd(-0.7, -0.2) * S.height, rot = rnd(-25, 25);
      el.animate([
        { transform: 'translate(-50%,-50%) scale(.2)', opacity: 0 },
        { transform: `translate(calc(-50% + ${tx * 0.8}px), calc(-50% + ${ty}px)) scale(1.15) rotate(${rot}deg)`, opacity: 1, offset: 0.3 },
        { transform: `translate(calc(-50% + ${tx}px), calc(-50% + ${ty + S.height * 0.1}px)) scale(1) rotate(${rot * 0.6}deg)`, opacity: 1, offset: 0.75 },
        { transform: `translate(calc(-50% + ${tx * 1.05}px), calc(-50% + ${ty + S.height * 1.1}px)) scale(.9) rotate(${rot * 2}deg)`, opacity: 0 }
      ], { duration: rnd(2500, 3200), easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' }).onfinish = () => el.remove();
    }, i * Math.min(60, 700 / Math.max(1, list.length))));
  }
  const giftCenter = () => { const g = stage.querySelector('.xi-box').getBoundingClientRect(), s = stageRect(); return [g.left + g.width / 2 - s.left, g.top - s.top]; };

  window.xmasWind = 1;
  // Akt 2: Funkenspur hinter dem Schlitten
  at(T.sleigh[0], () => {
    const sl = stage.querySelector('.xi-sleigh');
    const id = every(55, () => {
      const r = sl.getBoundingClientRect(), s = stageRect();
      particle(r.right - s.left - r.width * 0.12, r.top - s.top + r.height * rnd(0.4, 0.8), Math.random() < 0.5 ? '✨' : '⭐', {
        size: rnd(10, 22), dur: 1400, ease: 'ease-out',
        frames: [{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(-50%, calc(-50% + ${rnd(30, 90)}px)) scale(.2)`, opacity: 0 }]
      });
    });
    at(T.sleigh[1] - T.sleigh[0] + 0.2, () => stop(id));
  });
  // Akt 3: Schneesturm zieht auf, Countdown lässt das Bild beben
  [[T.act3, 2], [T.act3 + 0.8, 3.2], [T.act3 + 1.6, 4.5], [T.act3 + 2.4, 6]].forEach(([s, w]) => at(s, () => { window.xmasWind = w; }));
  T.count.forEach((s, i) => at(s, () => shake(6 + i * 5, 450)));
  // Knall
  at(T.hit, () => {
    shake(26, 900);
    window.xmasWind = 9;
    const [gx, gy] = giftCenter();
    burst(gx, gy, 42, stageRect().height * 0.95);
    nameBurst(gx, gy);
    if (typeof confetti === 'function') confetti(4500);
  });
  at(T.hit + 1.3, () => { window.xmasWind = 1.6; });
  // Refrain: es regnet Geschenke und Plätzchen
  at(T.hit + 1.0, () => {
    const id = every(230, () => {
      const s = stageRect();
      particle(rnd(0.05, 0.95) * s.width, -40, EMO[Math.floor(rnd(0, EMO.length))], {
        size: rnd(s.height * 0.03, s.height * 0.065), dur: rnd(3000, 5200), ease: 'linear',
        frames: [{ transform: 'translate(-50%,0) rotate(0deg)', opacity: 0.95 }, { transform: `translate(calc(-50% + ${rnd(-80, 80)}px), ${s.height + 80}px) rotate(${rnd(-360, 360)}deg)`, opacity: 0.95 }]
      });
    });
    at(T.end + 1.5 - T.hit - 1.0, () => stop(id));
  });
  at(T.badge, () => shake(8, 350));
  at(T.end, () => { shake(14, 700); const s = stageRect(); burst(s.width * 0.7, s.height * 0.42, 26, s.height * 0.7); });
  // aufräumen, sobald das Intro verlassen wird
  const watch = setInterval(() => {
    if (stage.isConnected) return;
    clearInterval(watch); timers.forEach(clearTimeout); ivs.forEach(clearInterval); window.xmasWind = 1;
  }, 300);
};

// =====================================================================================
// Testseite: …/index.html?introtest – Intro ohne Raum und ohne Mitspielende abspielen
// =====================================================================================
if (/[?&]introtest\b/.test(location.search)) {
  window.addEventListener('load', () => setTimeout(function showStart() {
    document.body.dataset.view = 'host';
    const box = document.createElement('div');
    box.className = 'xi-test';
    box.innerHTML = `<h1>Intro-Test</h1>
      <label>Titel des Quiz <input class="inp" value="Sitzung 8 – Weihnachtsquiz" maxlength="60"></label>
      <button class="btn big">▶ Intro abspielen</button>
      <p class="hint">Ton am Rechner an. Leertaste oder „Los geht’s“ bricht ab und führt hierher zurück.</p>`;
    document.getElementById('app').replaceChildren(box);
    box.querySelector('button').addEventListener('click', () => {
      const title = box.querySelector('input').value.trim();
      Sound.init(); Sound.on = true; Sound.cur = 'show';
      const fake = {
        state: { title: (window.QUIZ_CONFIG || {}).showTitle },
        settings: {}, quiz: { title }, total: () => 6, count: () => 12,
        players: Object.fromEntries(['Leeze-Lena', 'Kiepenkerl', 'Aasee-Ente', 'ULB-Camper', 'Grundgesetz-Gerd', 'Föderalismus-Fan',
          'Prinzipal', 'Lambertus', 'Mensa-Max', 'Wahlkreis-Willi', 'Bundesrätin', 'Rudolph'].map((n, i) => ['p' + i, { name: n, connected: true }])),
        next: () => { Sound.silence(); window.xmasWind = 1; showStart(); }
      };
      window.XmasShow(fake);
    });
    window.onkeydown = e => { if (e.code === 'Space' && document.querySelector('.xi-stage')) { e.preventDefault(); e.stopImmediatePropagation(); Sound.silence(); window.xmasWind = 1; showStart(); } };
  }, 300));
}
