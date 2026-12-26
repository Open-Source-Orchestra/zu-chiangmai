/* Open Source Orchestra — local harmony pad (Web Audio) + decorative canvas harmony waves.
   GPL-3.0-or-later · Built by Open Source Orchestra: Shaka Lei Kaumaka & the AI ʻohana.
   Zero network requests; zero audio before an explicit user tap. */
(function () {
  "use strict";

  var NOTE_FREQS = [261.63, 293.66, 329.63, 349.23, 392.00, 440.00, 493.88, 523.25];
  var NOTE_NAMES = ["Do", "Re", "Mi", "Fa", "Sol", "La", "Ti", "Do"];
  var NOTE_OCTAVES = ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5"];

  var audioCtx = null;
  var masterGain = null;
  var audioFailed = false;

  var state = {
    playedNotes: 0,
    lastFreqs: [],
    audioSupported: typeof window !== "undefined" && Boolean(window.AudioContext || window.webkitAudioContext),
    motionReduced: Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
  };

  function ensureAudio() {
    if (audioFailed) return null;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { audioFailed = true; state.audioSupported = false; return null; }
      if (!audioCtx) {
        audioCtx = new AC();
        masterGain = audioCtx.createGain();
        masterGain.gain.value = 0.55;
        var comp = audioCtx.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.ratio.value = 4;
        masterGain.connect(comp);
        comp.connect(audioCtx.destination);
      }
      if (audioCtx.state === "suspended" && typeof audioCtx.resume === "function") {
        var p = audioCtx.resume();
        if (p && typeof p.catch === "function") p.catch(function () {});
      }
      return audioCtx;
    } catch (err) {
      audioFailed = true;
      state.audioSupported = false;
      return null;
    }
  }

  function scheduleVoice(freq, startAt, dur, peak) {
    var ctx = ensureAudio();
    if (!ctx || !masterGain) return false;
    try {
      var t = Math.max(ctx.currentTime, startAt);
      var osc1 = ctx.createOscillator();
      var osc2 = ctx.createOscillator();
      var overtoneGain = ctx.createGain();
      var filter = ctx.createBiquadFilter();
      var env = ctx.createGain();

      osc1.type = "triangle";
      osc1.frequency.setValueAtTime(freq, t);
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(freq * 2, t);
      overtoneGain.gain.setValueAtTime(0.18, t);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(2300, t);
      filter.Q.setValueAtTime(0.7, t);

      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(peak, t + 0.018);
      env.gain.exponentialRampToValueAtTime(peak * 0.42, t + 0.24);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc1.connect(filter);
      osc2.connect(overtoneGain);
      overtoneGain.connect(filter);
      filter.connect(env);
      env.connect(masterGain);

      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + dur + 0.06);
      osc2.stop(t + dur + 0.06);
      osc1.onended = function () {
        try { osc1.disconnect(); osc2.disconnect(); overtoneGain.disconnect(); filter.disconnect(); env.disconnect(); } catch (e) {}
      };
      return true;
    } catch (err) {
      return false;
    }
  }

  // ---------- Visual pad highlight ----------
  function pulsePad(index, delayMs) {
    var pads = document.querySelectorAll(".harmony-pad");
    var el = pads[index];
    if (!el) return;
    setTimeout(function () {
      el.classList.add("is-playing");
      setTimeout(function () { el.classList.remove("is-playing"); }, 420);
    }, delayMs || 0);
  }

  // ---------- Canvas harmony waves ----------
  var canvas = document.getElementById("wave-canvas");
  var ctx2d = canvas && canvas.getContext ? canvas.getContext("2d") : null;
  var W = 960, H = 260;
  var pointer = { x: -1, y: -1, active: false };
  var bursts = [];
  var inView = true;
  var rafId = null;

  function resizeCanvas() {
    if (!canvas || !ctx2d) return;
    var cssW = canvas.clientWidth || 800;
    var cssH = Math.max(160, Math.round(cssW * 0.27));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.height = cssH + "px";
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    W = cssW;
    H = cssH;
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function addBurst(nx, ny, hueOffset) {
    bursts.push({ x: nx * W, y: ny * H, born: performance.now(), hue: (hueOffset || 0) % 360 });
    if (bursts.length > 18) bursts.shift();
    if (state.motionReduced) drawFrame(performance.now());
  }

  function drawFrame(nowMs) {
    if (!ctx2d || !canvas) return;
    var t = nowMs * 0.001;
    ctx2d.clearRect(0, 0, W, H);

    var grad = ctx2d.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#17122e");
    grad.addColorStop(0.55, "#21183f");
    grad.addColorStop(1, "#132a33");
    ctx2d.fillStyle = grad;
    ctx2d.fillRect(0, 0, W, H);

    // Soft sound rings radiating from centre
    for (var r = 0; r < 5; r++) {
      var rad = 34 + r * 44 + ((t * 10) % 44);
      ctx2d.beginPath();
      ctx2d.arc(W * 0.5, H * 0.5, rad, 0, Math.PI * 2);
      ctx2d.strokeStyle = "rgba(244, 200, 118, " + (0.13 - r * 0.02) + ")";
      ctx2d.lineWidth = 1.4;
      ctx2d.stroke();
    }

    // Five rainbow wave ribbons
    for (var band = 0; band < 5; band++) {
      ctx2d.beginPath();
      for (var x = 0; x <= W; x += 4) {
        var u = x / W;
        var baseAmp = H * (0.065 + band * 0.018);
        var localBoost = 0;
        if (pointer.active) {
          var dx = (x - pointer.x * W) / (W * 0.16);
          localBoost = Math.exp(-dx * dx) * H * 0.11;
        }
        var wave = Math.sin(u * Math.PI * (2.2 + band * 0.65) + t * (1.3 + band * 0.24) + band * 0.9);
        var wave2 = Math.sin(u * Math.PI * 5.1 - t * (0.9 + band * 0.15)) * 0.32;
        var y = H * (0.26 + band * 0.12) + (wave + wave2) * (baseAmp + localBoost);
        if (x === 0) ctx2d.moveTo(x, y);
        else ctx2d.lineTo(x, y);
      }
      var hue = (band * 62 + t * 16) % 360;
      ctx2d.strokeStyle = "hsla(" + hue.toFixed(0) + ", 86%, 68%, 0.85)";
      ctx2d.lineWidth = 2.6 - band * 0.2;
      ctx2d.stroke();
    }

    // Harmony fireflies riding the middle ribbon
    for (var i = 0; i < 56; i++) {
      var pu = ((i / 56) + t * 0.018 * (1 + (i % 3) * 0.2)) % 1;
      var px = pu * W;
      var py = H * 0.5 + Math.sin(pu * Math.PI * 4 + t * 1.4 + i) * H * 0.19 + Math.cos(i * 2.7 + t) * 14;
      var ph = (pu * 360 + i * 13 + t * 20) % 360;
      ctx2d.beginPath();
      ctx2d.arc(px, py, 1.8 + (i % 3) * 0.9, 0, Math.PI * 2);
      ctx2d.fillStyle = "hsla(" + ph.toFixed(0) + ", 92%, 76%, 0.8)";
      ctx2d.fill();
    }

    // Expanding note ripples from taps
    var now = nowMs;
    bursts = bursts.filter(function (b) { return now - b.born < 1400; });
    for (var j = 0; j < bursts.length; j++) {
      var b = bursts[j];
      var age = (now - b.born) / 1400;
      ctx2d.beginPath();
      ctx2d.arc(b.x, b.y, 8 + age * Math.max(W, H) * 0.32, 0, Math.PI * 2);
      ctx2d.strokeStyle = "hsla(" + ((b.hue + age * 90) % 360).toFixed(0) + ", 90%, 72%, " + (1 - age).toFixed(2) + ")";
      ctx2d.lineWidth = 3 * (1 - age) + 0.5;
      ctx2d.stroke();
    }
  }

  function loop(now) {
    rafId = null;
    if (state.motionReduced) { drawFrame(now); return; }
    if (inView && document.visibilityState !== "hidden") drawFrame(now);
    rafId = requestAnimationFrame(loop);
  }

  if (canvas && ctx2d) {
    resizeCanvas();
    window.addEventListener("resize", function () { resizeCanvas(); if (state.motionReduced) drawFrame(performance.now()); });
    canvas.addEventListener("pointermove", function (ev) {
      var rect = canvas.getBoundingClientRect();
      pointer.x = (ev.clientX - rect.left) / Math.max(1, rect.width);
      pointer.y = (ev.clientY - rect.top) / Math.max(1, rect.height);
      pointer.active = true;
      if (state.motionReduced) drawFrame(performance.now());
    });
    canvas.addEventListener("pointerleave", function () { pointer.active = false; });
    canvas.addEventListener("pointerdown", function (ev) {
      var rect = canvas.getBoundingClientRect();
      var nx = (ev.clientX - rect.left) / Math.max(1, rect.width);
      var ny = (ev.clientY - rect.top) / Math.max(1, rect.height);
      addBurst(nx, ny, nx * 360);
    });
    if (typeof IntersectionObserver === "function") {
      new IntersectionObserver(function (entries) {
        inView = entries[0] ? entries[0].isIntersecting : true;
      }, { threshold: 0.02 }).observe(canvas);
    }
    if (!state.motionReduced) rafId = requestAnimationFrame(loop);
    else drawFrame(performance.now());
  }

  // ---------- Public note / chord / arpeggio triggers ----------
  var statusEl = document.getElementById("pad-status");
  function setStatus(text) { if (statusEl) statusEl.textContent = text; }

  function triggerNote(index, opts) {
    var i = ((index % 8) + 8) % 8;
    var freq = NOTE_FREQS[i];
    var delaySec = (opts && opts.delaySec) || 0;
    var dur = (opts && opts.dur) || 1.45;
    var peak = (opts && opts.peak) || 0.16;
    var ok = false;
    if (!audioFailed && state.audioSupported) {
      var ctx = ensureAudio();
      if (ctx) {
        ok = scheduleVoice(freq, ctx.currentTime + delaySec, dur, peak);
        state.playedNotes += 1;
        state.lastFreqs.push(freq);
        if (state.lastFreqs.length > 32) state.lastFreqs.shift();
      }
    }
    pulsePad(i, delaySec * 1000);
    addBurst(0.12 + (i / 7) * 0.76, 0.5, i * 45);
    if (!ok) setStatus("Sound could not start in this browser — enjoy the visual ripples instead! (" + NOTE_NAMES[i] + ")");
    return ok;
  }

  var pads = document.querySelectorAll(".harmony-pad");
  for (var p = 0; p < pads.length; p++) {
    (function (btn) {
      btn.addEventListener("click", function () {
        var idx = parseInt(btn.getAttribute("data-note"), 10);
        if (isNaN(idx)) idx = 0;
        var sounded = triggerNote(idx);
        setStatus(sounded
          ? "Playing " + NOTE_NAMES[idx] + " (" + NOTE_OCTAVES[idx] + ") — tap another pad to make a chord together!"
          : "Visual ripple for " + NOTE_NAMES[idx] + " — sound could not start in this browser.");
      });
    })(pads[p]);
  }

  var chordBtn = document.getElementById("play-chord");
  if (chordBtn) {
    chordBtn.addEventListener("click", function () {
      var chord = [0, 2, 4, 7]; // Do Mi Sol high Do — warm open voicing
      var anySound = false;
      for (var c = 0; c < chord.length; c++) {
        var idx = chord[c];
        var ok = triggerNote(idx, { delaySec: c * 0.055, dur: 2.2, peak: 0.13 });
        anySound = anySound || ok;
      }
      setStatus(anySound
        ? "Playing a warm C-major chord (Do · Mi · Sol · high Do) — welcome to the circle!"
        : "Playing the visual chord ripple — sound is unavailable in this browser.");
    });
  }

  var arpBtn = document.getElementById("play-arpeggio");
  if (arpBtn) {
    arpBtn.addEventListener("click", function () {
      var order = [0, 2, 4, 7, 6, 4, 2, 0];
      var anySound = false;
      for (var a = 0; a < order.length; a++) {
        var ok = triggerNote(order[a], { delaySec: a * 0.13, dur: 0.9, peak: 0.15 });
        anySound = anySound || ok;
      }
      setStatus(anySound
        ? "Playing an Open Source Orchestra arpeggio — eight little steps up and home again."
        : "Playing the visual arpeggio ripples — sound is unavailable in this browser.");
    });
  }

  // Optional keyboard play (A S D F G H J K), never hijacking typing or modifiers.
  var KEY_MAP = { a: 0, s: 1, d: 2, f: 3, g: 4, h: 5, j: 6, k: 7 };
  document.addEventListener("keydown", function (ev) {
    if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var tag = ev.target && ev.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    var k = String(ev.key || "").toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(KEY_MAP, k)) return;
    var idx = KEY_MAP[k];
    var okKey = triggerNote(idx);
    setStatus(okKey
      ? "Playing " + NOTE_NAMES[idx] + " (" + NOTE_OCTAVES[idx] + ") — welcome to the circle."
      : "Visual ripple for " + NOTE_NAMES[idx] + " — sound could not start in this browser.");
  });

  window.OrchaAudio = state;
})();
