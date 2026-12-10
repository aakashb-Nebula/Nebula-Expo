/* Phase deck player. Each deck page sets window.DECK (written by backend/scripts/build_phase_decks.py) and loads this.
 *
 * Standalone (open the .html in a browser): plays by itself with its narration. Space pause / play, R restart,
 * Left / Right previous / next slide, C captions on / off. ?at=8 shows a still of second 8. ?slide=30 holds every
 * slide 30 s (the robot phases' slide timing).
 * Embedded (?embed=1, inside the display PC's page): the page drives it. It posts
 *     {type: 'nebula-deck', t: <seconds into the phase>, playing: <bool>, company?: <name>, slide?: <s per slide>}
 * and the deck shows that moment and keeps its narration in step (a reload or a pause continues where the show is).
 * The deck answers {type: 'nebula-deck-ready', duration} once loaded.
 */
(function () {
  'use strict';
  var D = window.DECK;
  var qs = new URLSearchParams(location.search);
  var embed = qs.get('embed') === '1';
  var C = D.content;
  var P = D.phase;
  if (embed) document.body.classList.add('embed');
  if (qs.get('captions') === '0') document.body.classList.add('nocaptions');
  document.body.setAttribute('data-accent', P.accent);
  document.title = 'Phase ' + P.n + ' · ' + P.title + ' — ' + D.sector.name;

  // ------------------------------------------------------------------ markup helpers
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // headlines may carry <em>..</em> for the accent words (only that tag is kept)
  function rich(s) {
    return esc(s).replace(/&lt;em&gt;/g, '<em>').replace(/&lt;\/em&gt;/g, '</em>');
  }
  // [name, detail...]: YAML splits a detail with commas into several items; put them back together
  function rest(a) {
    return a.slice(1).join(', ');
  }
  function brand() {
    return '<div class="sbrand"><img src="../nebula-emblem.png" alt=""><span class="nm">Nebula KnowLab</span></div>';
  }
  function foot(k) {
    return '<div class="sfoot"><span>Nebula KnowLab × ECI</span><span class="sector">' + esc(D.sector.name) +
      '</span><span class="pg">Phase ' + P.n + ' of 6 · ' + k + '/3</span></div>';
  }
  function eyebrow(text) {
    return '<p class="eyebrow">' + esc(text) + '</p>';
  }

  // ------------------------------------------------------------------ slide 1: the phase
  function titleSlide() {
    var rail = '';
    for (var k = 0; k <= 6; k++) {
      rail += '<div class="st ' + (k < P.n ? 'done' : k === P.n ? 'now' : '') + '"><i></i><span>Phase ' + k + '</span></div>';
    }
    return '<section class="slide s-title">' + brand() +
      '<div class="body">' +
      '<div class="phase-big">' + P.n + '</div>' +
      '<p class="eyebrow rise">Phase ' + P.n + ' · ' + esc(P.title) + '</p>' +
      '<h1 class="display rise d1">' + rich(C.headline) + '</h1>' +
      '<p class="lead rise d2">' + esc(C.lead) + '</p>' +
      '<div class="for rise d3"><span class="chip">' + esc(D.sector.name) + '</span><span class="chip" id="company" hidden></span></div>' +
      '<div class="rail rise d4">' + rail + '</div>' +
      '</div>' + foot(1) + '</section>';
  }

  // ------------------------------------------------------------------ slide 2: the phase's picture, this sector's content
  function picture() {
    var n = P.n;
    var hd = '<div class="hd">' + eyebrow('Phase ' + n + ' · ' + P.kicker) + '<h2 class="h2 rise">' + esc(P.pic) + '</h2></div>';
    var body = '';
    var i;
    if (n === 0) {
      // where the business is today -> what success means, each goal with the measure agreed for it
      var today = '<p class="ttl">Where you are today</p>';
      for (i = 0; i < C.today.length; i++) today += '<div class="card now rise d' + Math.min(5, i + 1) + '">' + esc(C.today[i]) + '</div>';
      var goals = '<p class="ttl">What success means</p>';
      for (i = 0; i < C.goals.length; i++) {
        goals += '<div class="card goal" style="animation-delay:' + (1.1 + i * 0.9).toFixed(2) + 's"><div class="ct">' + esc(C.goals[i][0]) +
          '</div><div class="cs">Measured by · ' + esc(rest(C.goals[i])) + '</div></div>';
      }
      body = '<div class="p0"><div class="col">' + today + '</div><div class="arrow"><span>Business value</span></div><div class="col">' + goals + '</div></div>';
    } else if (n === 1) {
      var srcs = '';
      for (i = 0; i < C.sources.length; i++) srcs += '<div class="card src rise d' + Math.min(5, i) + '">' + esc(C.sources[i]) + '</div>';
      var wires = '';
      [30, 50, 70].forEach(function (y) {
        wires += '<path class="wire" vector-effect="non-scaling-stroke" d="M0,' + y + ' C45,' + y + ' 55,50 100,50"/>';
      });
      var rungs = ['Simplify', 'Standardise', 'Digitise', 'Automate', 'Agentify'].map(function (r, k) {
        return (k ? '<span class="arr">→</span>' : '') + '<div class="rung ' + (k < 3 ? 'hot' : '') + '">' + r + '</div>';
      }).join('');
      body = '<div class="p1"><div class="srcs">' + srcs + '</div>' +
        '<svg viewBox="0 0 100 100" preserveAspectRatio="none">' + wires + '</svg>' +
        '<div class="hub"><span class="tag">Everything flows here</span><div class="nm">' + esc(C.hub) + '</div>' +
        '<div class="ds">One version of the truth: the ground every later agent reasons over.</div></div>' +
        '<div class="ladder rise d5">' + rungs + '</div></div>';
    } else if (n === 2) {
      var pos = [[13, 12], [13, 50], [13, 88], [87, 12], [87, 50], [87, 88]];
      var edges = '', docs = '';
      for (i = 0; i < C.docs.length && i < 6; i++) {
        var p = pos[i];
        var ex = p[0] < 50 ? p[0] + 10 : p[0] - 10;
        edges += '<path class="edge" style="animation-delay:' + (0.5 + i * 0.25) + 's" vector-effect="non-scaling-stroke" d="M' + ex + ',' + p[1] + ' C' + (p[0] < 50 ? 38 : 62) + ',' + p[1] + ' ' + (p[0] < 50 ? 40 : 60) + ',50 50,50"/>';
        docs += '<div class="card doc" style="left:' + p[0] + '%;top:' + p[1] + '%;animation:rise .5s ' + (0.3 + i * 0.25) + 's both"><span class="ic"></span><span class="ct">' + esc(C.docs[i]) + '</span></div>';
      }
      edges += '<path class="edge x" vector-effect="non-scaling-stroke" d="M13,20 L13,42 M13,58 L13,80 M87,20 L87,42 M87,58 L87,80"/>';
      body = '<div class="p2"><svg viewBox="0 0 100 100" preserveAspectRatio="none">' + edges + '</svg>' + docs +
        '<div class="core"><span class="tag">Indexed · linked · traceable</span><div class="nm">' + esc(C.hub) + '</div></div></div>';
    } else if (n === 3) {
      var refs = '<p class="tag" style="margin-bottom:2px">Sources used</p>';
      for (i = 0; i < C.refs.length; i++) refs += '<div class="card"><span class="ic"></span><span class="ct">' + esc(C.refs[i]) + '</span></div>';
      body = '<div class="p3"><div class="chat"><div class="top"><span class="dot"></span><b>' + esc(C.role) + '</b><span class="tag">Illustrative example</span></div>' +
        '<div class="msgs"><div class="bub q">' + esc(C.q) + '</div>' +
        '<div class="typing"><i></i><i></i><i></i></div>' +
        '<div class="bub a"><span class="who">From your own records</span>' + esc(C.a) + '</div></div></div>' +
        '<div class="refs">' + refs + '</div></div>';
    } else if (n === 4) {
      var watch = '<p class="tag">Watches</p>';
      for (i = 0; i < C.watch.length; i++) {
        var bars = '';
        for (var b = 0; b < 12; b++) {
          var h = 25 + ((b * 37 + i * 17) % 55);
          bars += '<i class="' + (b === 11 && i === 0 ? 'hi' : '') + '" style="height:' + (b === 11 && i === 0 ? 100 : h) + '%"></i>';
        }
        watch += '<div class="card rise d' + (i + 1) + '"><div class="ct">' + esc(C.watch[i]) + '</div><div class="spark">' + bars + '</div></div>';
      }
      var steps = '<p class="tag">Acts</p>';
      for (i = 0; i < C.steps.length; i++) {
        var dl = (1.0 + i * 1.1).toFixed(2);
        steps += '<div class="card step" style="animation-delay:' + dl + 's"><span class="ck" style="animation-delay:' + (+dl + 0.4).toFixed(2) + 's">✓</span>' + esc(C.steps[i]) + '</div>';
      }
      steps += '<div class="card step human" style="animation-delay:' + (1.0 + C.steps.length * 1.1).toFixed(2) + 's"><span class="ck">✓</span>A person approves the critical step</div>';
      body = '<div class="p4"><div class="watch">' + watch + '</div>' +
        '<div class="agentbox"><div class="agentcore"><span class="tag">Agent</span><div class="nm">' + esc(C.agent) + '</div></div>' +
        '<div class="arrows">watches → decides → acts</div></div>' +
        '<div class="steps">' + steps + '</div></div>';
    } else if (n === 5) {
      var tpos = [[15, 12], [15, 46], [15, 80], [85, 12], [85, 46], [85, 80]];
      var links = '', tiles = '';
      for (i = 0; i < C.agents.length && i < 6; i++) {
        var q = tpos[i];
        var lx = q[0] < 50 ? q[0] + 11 : q[0] - 11;
        links += '<path class="link" vector-effect="non-scaling-stroke" d="M' + lx + ',' + q[1] + ' C' + (q[0] < 50 ? 34 : 66) + ',' + q[1] + ' ' + (q[0] < 50 ? 38 : 62) + ',46 50,46"/>';
        tiles += '<div class="card tile" style="left:' + q[0] + '%;top:' + q[1] + '%;animation:rise .5s ' + (0.4 + i * 0.22) + 's both"><div class="ct">' +
          esc(C.agents[i][0]) + '</div><div class="cs">' + esc(rest(C.agents[i])) + '</div></div>';
      }
      body = '<div class="p5"><svg viewBox="0 0 100 100" preserveAspectRatio="none">' + links + '</svg>' + tiles +
        '<div class="centre"><span class="tag">Multi-agent</span><div class="nm">Operations centre</div></div>' +
        '<div class="human">Escalates to people · humans hold the final call</div></div>';
    } else {
      var layers = '<p class="ttl">' + esc(C.twin) + '</p>';
      for (i = 0; i < C.layers.length; i++) {
        layers += '<div class="layer" style="animation-delay:' + (0.2 + i * 0.18) + 's"><span class="ix">' + (i + 1) +
          '</span><div><div class="ct">' + esc(C.layers[i][0]) + '</div><div class="cs">' + esc(rest(C.layers[i])) + '</div></div><span class="live"></span></div>';
      }
      var wis = '<p class="ttl">What AI can then simulate</p>';
      for (i = 0; i < C.whatif.length; i++) {
        var d6 = (1.2 + i * 1.3).toFixed(2);
        wis += '<div class="card wi" style="animation-delay:' + d6 + 's"><div class="ct">' + esc(C.whatif[i][0]) + '</div><div class="res">' +
          esc(rest(C.whatif[i])) + ' →</div><div class="meter"><i style="animation-delay:' + (+d6 + 0.3).toFixed(2) + 's;width:' + (72 + i * 9) + '%"></i></div></div>';
      }
      body = '<div class="p6"><div class="twin">' + layers + '</div><div class="whatif">' + wis + '</div></div>';
    }
    return '<section class="slide s-pic">' + brand() + hd + '<div class="body">' + body + '</div>' + foot(2) + '</section>';
  }

  // ------------------------------------------------------------------ slide 3: the result
  function outcomeSlide() {
    var outs = '';
    for (var i = 0; i < C.outcomes.length; i++) {
      outs += '<div class="out rise d' + (i + 2) + '"><div class="n">0' + (i + 1) + '</div><div class="t">' + esc(C.outcomes[i]) + '</div></div>';
    }
    var next = D.next
      ? '<div class="next rise d5">Next · <b>Phase ' + D.next.n + ' · ' + esc(D.next.title) + '</b></div>'
      : '<div class="next rise d5">Next · <b>Let’s stay connected</b></div>';
    return '<section class="slide s-out">' + brand() + '<div class="body">' + eyebrow('Phase ' + P.n + ' · The result') +
      '<p class="statement rise d1">' + esc(P.statement) + '</p><div class="outs">' + outs + '</div>' + next + '</div>' + foot(3) + '</section>';
  }

  // ------------------------------------------------------------------ build
  var stage = document.createElement('div');
  stage.id = 'stage';
  stage.innerHTML = '<div id="canvas">' + titleSlide() + picture() + outcomeSlide() +
    '<div id="caption"></div><div id="bar"></div></div>';
  document.body.appendChild(stage);
  var playBtn = document.createElement('button');
  playBtn.id = 'play';
  playBtn.innerHTML = '<span class="btn">Play with narration</span>';
  document.body.appendChild(playBtn);
  var help = document.createElement('div');
  help.id = 'help';
  help.textContent = 'Space play / pause · R restart · ← → slides · C captions';
  document.body.appendChild(help);

  var canvas = document.getElementById('canvas');
  var slides = canvas.querySelectorAll('.slide');
  var caption = document.getElementById('caption');
  var bar = document.getElementById('bar');
  function fit() {
    var s = Math.min(innerWidth / 1280, innerHeight / 720);
    canvas.style.setProperty('--s', String(s));
  }
  addEventListener('resize', fit);
  fit();

  function setCompany(name) {
    var el = document.getElementById('company');
    if (!el) return;
    if (name) {
      el.textContent = 'Prepared for ' + name;
      el.hidden = false;
    } else el.hidden = true;
  }
  setCompany(qs.get('company'));

  // ------------------------------------------------------------------ clock
  var T = D.timing;
  var DECK_DUR = T.duration;
  // Slide timing (robot phases): each slide stays on screen SLIDE seconds. A slide plays its own part of the deck (its
  // narration and animations) from the start of its slot, then holds, silent, until the slot is over; a slide whose
  // narration is longer keeps all of it. Same rule as the backend (app/services/phase_decks.py slots()).
  // 0 = the deck's own pace. Embedded: the page sends it with the clock; standalone: ?slide=30.
  var SLIDE = 0;
  var SLOTS = null; // [{start, len, from, to}] on the phase clock -> the deck's own time
  var DUR = DECK_DUR;
  function setSlide(s) {
    s = +s || 0;
    if (s === SLIDE) return;
    SLIDE = s > 0 ? s : 0;
    if (!SLIDE) {
      SLOTS = null;
      DUR = DECK_DUR;
      return;
    }
    SLOTS = [];
    var at = 0;
    for (var i = 0; i < T.cues.length; i++) {
      var from = T.cues[i];
      var to = i + 1 < T.cues.length ? T.cues[i + 1] : DECK_DUR;
      var len = Math.max(SLIDE, to - from);
      SLOTS.push({ start: at, len: len, from: from, to: to });
      at += len;
    }
    DUR = at;
  }
  // phase clock -> {d: the deck's own time, held: this slide's part is over and it is only shown}
  function deckAt(t) {
    if (!SLOTS) return { d: t, held: false };
    for (var i = SLOTS.length - 1; i >= 0; i--) {
      var s = SLOTS[i];
      if (t >= s.start) {
        var into = t - s.start;
        var part = s.to - s.from;
        // held slides rest just before the next cue, so slideAt() still picks this slide
        if (into < part) return { d: s.from + into, held: false };
        return { d: Math.max(s.from, s.to - 0.3), held: true };
      }
    }
    return { d: 0, held: false };
  }
  setSlide(qs.get('slide'));
  var audio = new Audio(D.audio);
  // in the page (not shown), so the display window that embeds the deck can route it to its speaker
  audio.hidden = true;
  document.body.appendChild(audio);
  audio.preload = 'auto';
  if (qs.get('muted') === '1') audio.muted = true;
  window.__deckAudio = audio; // the audio test page (audio-test.html) reads its state
  var blocked = false;
  // embedded: the last moment the page sent; standalone: the local clock
  var base = { t: 0, at: performance.now(), playing: false };
  var started = false;

  function now() {
    var t = base.playing ? base.t + (performance.now() - base.at) / 1000 : base.t;
    return Math.max(0, Math.min(DUR, t));
  }
  function set(t, playing) {
    base = { t: Math.max(0, Math.min(DUR, t)), at: performance.now(), playing: !!playing };
    if (playing) started = true;
  }

  var shown = -1;
  function slideAt(t) {
    var k = 0;
    for (var i = 1; i < T.cues.length; i++) if (t >= T.cues[i] - 0.25) k = i;
    return k;
  }
  function captionAt(t) {
    var k = -1;
    for (var i = 0; i < T.spans.length; i++) if (t >= T.spans[i][0] - 0.1) k = i;
    if (k < 0 || t > T.spans[T.spans.length - 1][1] + 0.6) return '';
    return D.say[k];
  }
  var lastCap = null;

  function tick() {
    var t = now();
    if (!embed && base.playing && t >= DUR) {
      set(DUR, false);
      playBtn.querySelector('.btn').textContent = 'Replay';
      playBtn.classList.add('show');
    }
    // the deck's own time (slide timing: a slide past its narration holds, silent)
    var at = deckAt(t);
    var d = at.d;
    var k = slideAt(d);
    if (k !== shown) {
      for (var i = 0; i < slides.length; i++) slides[i].classList.toggle('on', i === k);
      shown = k;
    }
    var cap = at.held ? '' : captionAt(d);
    if (cap !== lastCap) {
      caption.innerHTML = cap ? '<span>' + esc(cap) + '</span>' : '';
      lastCap = cap;
    }
    bar.style.width = (100 * t / DUR).toFixed(2) + '%';
    // a deck held on its first slide (the monitor is coming down) still animates in; once started, pause freezes it
    document.body.classList.toggle('paused', started && !base.playing);
    // narration in step with the clock
    var len = isFinite(audio.duration) ? audio.duration : T.speech;
    if (base.playing && !at.held && d < len - 0.05) {
      if (audio.paused) {
        try { audio.currentTime = d; } catch (e) { /* not seekable yet */ }
        var pr = audio.play();
        if (pr && pr.catch) pr.catch(function () {
          if (!embed) {
            blocked = true;
            set(now(), false);
            playBtn.classList.add('show');
          }
        });
      } else if (Math.abs(audio.currentTime - d) > 0.35) {
        audio.currentTime = d;
      }
    } else if (!audio.paused) {
      audio.pause();
    }
    requestAnimationFrame(tick);
  }

  // ------------------------------------------------------------------ embedded: driven by the display page
  addEventListener('message', function (ev) {
    var m = ev.data;
    if (!m || m.type !== 'nebula-deck') return;
    if (typeof m.company === 'string') setCompany(m.company);
    setSlide(m.slide); // before the clock: it sets the phase's length
    var t = +m.t || 0;
    // small jitter from the page's own clock is ignored; a real jump (seek, pause, resume) is applied
    if (m.playing !== base.playing || Math.abs(now() - t) > 0.25) set(t, m.playing);
  });
  if (embed && window.parent !== window) {
    window.parent.postMessage({ type: 'nebula-deck-ready', duration: DUR, sector: D.sector.id, phase: P.n }, '*');
  }

  // ------------------------------------------------------------------ standalone controls
  function restart() {
    for (var i = 0; i < slides.length; i++) slides[i].classList.remove('on');
    shown = -1;
    set(0, true);
    playBtn.classList.remove('show');
  }
  if (!embed) {
    playBtn.addEventListener('click', function () {
      blocked = false;
      if (now() >= DUR - 0.05) restart();
      else {
        set(now(), true);
        playBtn.classList.remove('show');
      }
    });
    addEventListener('keydown', function (e) {
      if (e.key === ' ') {
        e.preventDefault();
        if (now() >= DUR - 0.05) restart();
        else set(now(), !base.playing);
        playBtn.classList.remove('show');
      } else if (e.key === 'r' || e.key === 'R' || e.key === 'Home') restart();
      else if (e.key === 'c' || e.key === 'C') document.body.classList.toggle('nocaptions');
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        var k = slideAt(deckAt(now()).d) + (e.key === 'ArrowRight' ? 1 : -1);
        k = Math.max(0, Math.min(T.cues.length - 1, k));
        for (var i = 0; i < slides.length; i++) slides[i].classList.remove('on');
        shown = -1;
        set((SLOTS ? SLOTS[k].start : T.cues[k]) + (k ? 0.05 : 0), base.playing);
      }
    });
    if (qs.get('at') != null) { document.body.classList.add('still'); set(+qs.get('at') || 0, false); } // ?at=8: a still of that moment (previews)
    else set(0, true); // tries to start at once; a browser that blocks sound shows the Play button
  }
  requestAnimationFrame(tick);
})();
