(function () {
  'use strict';

  var root = document.documentElement;
  var mem = navigator.deviceMemory || 8;
  var cores = navigator.hardwareConcurrency || 8;
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var lite = reduced || mem <= 2 || cores <= 4;
  if (lite) root.classList.add('lite');

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  var pages = {};
  $$('.page').forEach(function (p) { pages[p.dataset.name] = p; });

  var state = { current: 'open', busy: false };
  var visited = {};
  var enter = {};
  var leave = {};

  function lazyLoad(page) {
    $$('img[data-src]', page).forEach(function (img) {
      var src = img.getAttribute('data-src');
      if (!src || img.dataset.loaded) return;
      img.dataset.loaded = '1';
      img.decoding = 'async';
      img.onload = function () {
        img.hidden = false;
        if (img.parentElement) img.parentElement.classList.add('has-img');
      };
      img.src = src;
    });
  }

  function go(name) {
    if (!pages[name] || name === state.current || state.busy) return;
    state.busy = true;
    var prev = state.current;
    if (leave[prev]) leave[prev]();
    pages[prev].classList.remove('active');
    pages[name].classList.add('active');
    document.body.dataset.page = name;
    state.current = name;
    lazyLoad(pages[name]);
    if (enter[name]) enter[name]();
    setTimeout(function () { state.busy = false; }, 250);
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-go]') : null;
    if (t) go(t.getAttribute('data-go'));
  });

  var bq = $('#bouquet');
  var bd = null;
  bq.addEventListener('pointerdown', function (e) {
    bd = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try { bq.setPointerCapture(e.pointerId); } catch (err) {}
  });
  bq.addEventListener('pointermove', function (e) {
    if (!bd || e.pointerId !== bd.id) return;
    bq.style.transform = 'translate3d(' + (e.clientX - bd.x) * 0.5 + 'px,' + (e.clientY - bd.y) * 0.5 + 'px,0)';
  });
  bq.addEventListener('pointerup', function (e) {
    if (!bd || e.pointerId !== bd.id) return;
    bd = null;
    bq.style.transform = '';
    bq.classList.add('lift');
    setTimeout(function () { go('menu'); }, 650);
  });
  bq.addEventListener('pointercancel', function () {
    bd = null;
    bq.style.transform = '';
  });

  var toFinal = $('#toFinal');
  var nextTimer = 0;
  function updateNext() {
    var all = visited.letter && visited.camera && visited.wishes;
    clearTimeout(nextTimer);
    if (!all) { toFinal.classList.remove('show'); return; }
    nextTimer = setTimeout(function () { toFinal.classList.add('show'); }, 300);
  }
  enter.menu = updateNext;

  var letterPage = pages.letter;
  var paper = $('#paper');
  var letterTimers = [];
  var typeTimer = 0;
  var items = [];
  var scribe = $('.scribe', paper);
  var lastSpan = null;
  var chase = true;

  function follow(s, scroll) {
    lastSpan = s;
    var top = Math.min(s.offsetTop + s.offsetHeight + 6, paper.offsetHeight - scribe.offsetHeight - 12);
    scribe.style.setProperty('--sy', top + 'px');
    if (!scroll || !chase) return;
    var need = paper.getBoundingClientRect().top + top - window.innerHeight * 0.42;
    if (need > 0) camTo(letterPage.scrollTop + need, 0.1);
  }

  var camTarget = 0;
  var camY = 0;
  var camK = 0.1;
  var camRaf = 0;
  var camLast = 0;

  function camStep(now) {
    var dt = Math.min(48, now - (camLast || now));
    camLast = now;
    var diff = camTarget - camY;
    if (Math.abs(diff) < 0.4) {
      camY = camTarget;
      letterPage.scrollTop = camY;
      camRaf = 0;
      camLast = 0;
      return;
    }
    camY += diff * (1 - Math.pow(1 - camK, dt / 16.7));
    letterPage.scrollTop = camY;
    camRaf = requestAnimationFrame(camStep);
  }

  function camTo(y, k) {
    var max = Math.max(0, letterPage.scrollHeight - letterPage.clientHeight);
    camTarget = Math.max(0, Math.min(max, y));
    camK = k;
    if (!camRaf) {
      camY = letterPage.scrollTop;
      camRaf = requestAnimationFrame(camStep);
    }
  }

  function camStop() {
    cancelAnimationFrame(camRaf);
    camRaf = 0;
    camLast = 0;
  }

  function stopChase() {
    chase = false;
    camStop();
  }
  letterPage.addEventListener('touchstart', stopChase, { passive: true });
  letterPage.addEventListener('wheel', stopChase, { passive: true });
  window.addEventListener('resize', function () { if (lastSpan) follow(lastSpan, false); });

  function prepLetter() {
    items = $$('.typ', letterPage).map(function (el) {
      if (!el.dataset.full) el.dataset.full = el.textContent.replace(/\s+/g, ' ').trim();
      var full = el.dataset.full;
      var frag = document.createDocumentFragment();
      var cs = [];
      for (var k = 0; k < full.length; k++) {
        var ch = full.charAt(k);
        if (ch === ' ') {
          frag.appendChild(document.createTextNode(' '));
          cs.push(null);
        } else {
          var s = document.createElement('span');
          s.className = 'gl';
          s.textContent = ch;
          frag.appendChild(s);
          cs.push(s);
        }
      }
      el.classList.remove('all');
      el.textContent = '';
      el.appendChild(frag);
      return { el: el, full: full, cs: cs };
    });
  }

  function finishLetter() {
    clearTimeout(typeTimer);
    typeTimer = 0;
    items.forEach(function (it) { it.el.classList.add('all'); });
    paper.classList.add('done');
    camTo(letterPage.scrollHeight, 0.06);
  }

  function typeLetter() {
    var i = 0;
    var pos = 0;
    var step = lite ? 2 : 1;
    paper.classList.add('writing');
    function tick() {
      if (i >= items.length) {
        paper.classList.add('done');
        typeTimer = 0;
        return;
      }
      var it = items[i];
      var end = Math.min(it.full.length, pos + step);
      while (pos < end) {
        var sp = it.cs[pos];
        if (sp) {
          sp.classList.add('on');
          if (pos === 0 || it.full.charAt(pos - 1) === ' ') follow(sp, true);
        }
        pos++;
      }
      if (pos >= it.full.length) {
        i++;
        pos = 0;
        typeTimer = setTimeout(tick, 34 * step);
        return;
      }
      typeTimer = setTimeout(tick, 34 * step * (0.85 + Math.random() * 0.3));
    }
    tick();
  }

  paper.addEventListener('click', function (e) {
    if (e.target.closest('.heart-btn')) return;
    if (typeTimer) finishLetter();
  });

  enter.letter = function () {
    visited.letter = true;
    letterPage.classList.remove('opened', 'paper-in');
    paper.classList.remove('done', 'writing');
    camStop();
    letterPage.scrollTop = 0;
    prepLetter();
    chase = true;
    follow(items[0].cs[0], false);
    letterTimers = [
      setTimeout(function () { letterPage.classList.add('opened'); }, 700),
      setTimeout(function () { letterPage.classList.add('paper-in'); }, 1500),
      setTimeout(typeLetter, 2300)
    ];
  };
  leave.letter = function () {
    letterTimers.forEach(clearTimeout);
    letterTimers = [];
    clearTimeout(typeTimer);
    typeTimer = 0;
    camStop();
    paper.classList.remove('writing');
  };

  var deck = $('#deck');
  var cards = $$('.polaroid', deck);
  var order = cards.slice();
  var dropTimer = 0;

  cards.forEach(function (c, i) { c.style.setProperty('--i', i); });

  var camBack = $('#camBack');
  var seen = [];

  function place() {
    order.forEach(function (c, i) { c.dataset.pos = Math.min(i, 3); });
    if (seen.indexOf(order[0]) < 0) seen.push(order[0]);
    camBack.classList.toggle('show', seen.length >= cards.length);
  }
  place();

  enter.camera = function () {
    visited.camera = true;
    seen = [];
    place();
    clearTimeout(dropTimer);
    deck.classList.remove('drop');
    void deck.offsetWidth;
    deck.classList.add('drop');
    dropTimer = setTimeout(function () { deck.classList.remove('drop'); }, 900 + Math.min(cards.length, 3) * 380 + 200);
  };
  leave.camera = function () {
    camBack.classList.remove('show');
    clearTimeout(dropTimer);
    deck.classList.remove('drop');
  };

  var drag = null;
  var dragRaf = 0;

  function applyDrag() {
    dragRaf = 0;
    if (!drag) return;
    var c = drag.card;
    c.style.setProperty('--dx', drag.dx + 'px');
    c.style.setProperty('--dy', drag.dy * 0.4 + 'px');
    c.style.setProperty('--dr', drag.dx / 22 + 'deg');
  }

  function clearVars(c) {
    c.style.removeProperty('--dx');
    c.style.removeProperty('--dy');
    c.style.removeProperty('--dr');
  }

  function fling(c, dir) {
    c.classList.add('fling');
    c.style.setProperty('--dx', dir * window.innerWidth * 1.1 + 'px');
    c.style.setProperty('--dy', '30px');
    c.style.setProperty('--dr', dir * 26 + 'deg');
    setTimeout(function () {
      c.classList.remove('fling');
      c.classList.add('snap');
      c.style.opacity = '0';
      clearVars(c);
      order.push(order.shift());
      place();
      void c.offsetWidth;
      c.classList.remove('snap');
      void c.offsetWidth;
      c.style.opacity = '';
    }, 360);
  }

  deck.addEventListener('pointerdown', function (e) {
    var card = e.target.closest ? e.target.closest('.polaroid') : null;
    if (!card || card !== order[0] || card.classList.contains('fling') || order.length < 2) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, t: performance.now(), card: card };
    card.classList.add('dragging');
    try { deck.setPointerCapture(e.pointerId); } catch (err) {}
  });
  deck.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag.dx = e.clientX - drag.x;
    drag.dy = e.clientY - drag.y;
    if (!dragRaf) dragRaf = requestAnimationFrame(applyDrag);
  });
  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag;
    drag = null;
    d.card.classList.remove('dragging');
    var moved = Math.hypot(d.dx, d.dy);
    var quick = performance.now() - d.t < 260 && Math.abs(d.dx) > 30;
    if (!cancelled && (Math.abs(d.dx) > 70 || quick || moved < 6)) {
      fling(d.card, d.dx < 0 ? -1 : 1);
    } else {
      clearVars(d.card);
    }
  }
  deck.addEventListener('pointerup', function (e) { endDrag(e, false); });
  deck.addEventListener('pointercancel', function (e) { endDrag(e, true); });

  var wishes = $('#wishes');
  var wishBack = $('#wishBack');
  var wishTimer = 0;
  var wishEndTimer = 0;
  var wishScrollTimer = 0;
  var glideRaf = 0;

  function stopGlide() {
    cancelAnimationFrame(glideRaf);
    glideRaf = 0;
  }

  function glide(el, ms) {
    stopGlide();
    var from = el.scrollTop;
    var dist = el.scrollHeight - el.clientHeight - from;
    if (dist < 4) return;
    var t0 = performance.now();
    function frame(now) {
      var p = Math.min(1, (now - t0) / ms);
      var e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      el.scrollTop = from + dist * e;
      glideRaf = p < 1 ? requestAnimationFrame(frame) : 0;
    }
    glideRaf = requestAnimationFrame(frame);
  }

  pages.wishes.addEventListener('touchstart', stopGlide, { passive: true });
  pages.wishes.addEventListener('wheel', stopGlide, { passive: true });
  enter.wishes = function () {
    visited.wishes = true;
    wishes.classList.remove('open');
    wishBack.classList.remove('show');
    clearTimeout(wishTimer);
    clearTimeout(wishEndTimer);
    wishTimer = setTimeout(function () { wishes.classList.add('open'); }, 700);
    pages.wishes.scrollTop = 0;
    stopGlide();
    clearTimeout(wishScrollTimer);
    wishScrollTimer = setTimeout(function () { glide(pages.wishes, 2400); }, 3750);
    wishEndTimer = setTimeout(function () { wishBack.classList.add('show'); }, 700 + 3 * 1100 + 900 + 900 + 300);
  };
  leave.wishes = function () {
    clearTimeout(wishScrollTimer);
    stopGlide();
    clearTimeout(wishTimer);
    clearTimeout(wishEndTimer);
    wishes.classList.remove('open');
    wishBack.classList.remove('show');
  };

  var finalPage = pages.final;
  var stage = $('.stage');
  var flight = $('#flight');
  var flSky = $('#flSky');
  var flPlane = $('#flPlane');
  var flSvg = $('.fl-svg', flPlane);
  var cornerEls = $$('.c.bl, .c.br');
  var yes = $('#yes');
  var no = $('#no');
  var dodge = $('#dodge');
  var msgs = (dodge.getAttribute('data-msgs') || '').split('|').filter(Boolean);
  var dodgeCount = 0;
  var base = null;
  var cur = null;
  var lastFlee = 0;
  var sent = false;
  var TARGET = 'https://t.me/Prtamaxturbo';

  function resetNo() {
    no.style.transform = '';
    base = null;
    cur = null;
  }

  function hits(x, y, w, h, r, m) {
    return x < r.right + m && x + w > r.left - m && y < r.bottom + m && y + h > r.top - m;
  }

  function shrink(r, k) {
    var dx = r.width * k / 2;
    var dy = r.height * k / 2;
    return { left: r.left + dx, right: r.right - dx, top: r.top + dy, bottom: r.bottom - dy };
  }

  function textRect(el) {
    var r = document.createRange();
    r.selectNodeContents(el);
    return r.getBoundingClientRect();
  }

  function flee(e) {
    if (e && e.cancelable) e.preventDefault();
    if (sent) return;
    var now = performance.now();
    if (now - lastFlee < 180) return;
    lastFlee = now;
    if (!base) {
      no.style.transform = '';
      base = no.getBoundingClientRect();
      cur = { x: base.left, y: base.top };
    }
    if (msgs.length) {
      dodge.textContent = msgs[dodgeCount % msgs.length];
      dodgeCount++;
    }
    var w = base.width;
    var h = base.height;
    var m = 8;
    var W = window.innerWidth;
    var H = window.innerHeight;
    var blocks = [
      { r: yes.getBoundingClientRect(), m: 10 },
      { r: textRect($('.ask-top', finalPage)), m: 10 },
      { r: textRect($('.big-q', finalPage)), m: 10 },
      { r: textRect(dodge), m: 8 }
    ];
    $$('.polaroid', finalPage).forEach(function (p) {
      blocks.push({ r: p.getBoundingClientRect(), m: 4 });
    });
    var mb = $('#music');
    if (mb && !mb.hidden) blocks.push({ r: mb.getBoundingClientRect(), m: 8 });
    cornerEls.forEach(function (c) {
      blocks.push({ r: shrink(c.getBoundingClientRect(), 0.5), m: 2 });
    });
    function free(px, py, pw, ph) {
      return !blocks.some(function (b) { return hits(px, py, pw, ph, b.r, b.m); });
    }
    var ks = [1, 0.84, 0.7];
    var x = cur.x;
    var y = cur.y;
    var kk = 1;
    var ok = false;
    var q;
    for (q = 0; q < ks.length && !ok; q++) {
      var pw = w * ks[q];
      var ph = h * ks[q];
      var loX = m;
      var hiX = Math.max(m, W - pw - m);
      var loY = m;
      var hiY = Math.max(m, H - ph - m);
      for (var tries = 0; tries < 60 && !ok; tries++) {
        var rx = loX + Math.random() * (hiX - loX);
        var ry = loY + Math.random() * (hiY - loY);
        if (Math.hypot(rx - cur.x, ry - cur.y) >= 150 && free(rx, ry, pw, ph)) {
          x = rx;
          y = ry;
          kk = ks[q];
          ok = true;
        }
      }
    }
    if (!ok) {
      var mins = [120, 80, 40, 20];
      for (var t = 0; t < mins.length && !ok; t++) {
        for (q = 0; q < ks.length && !ok; q++) {
          var gw = w * ks[q];
          var gh = h * ks[q];
          var spots = [];
          for (var gx = m; gx <= Math.max(m, W - gw - m); gx += 12) {
            for (var gy = m; gy <= Math.max(m, H - gh - m); gy += 12) {
              if (Math.hypot(gx - cur.x, gy - cur.y) >= mins[t] && free(gx, gy, gw, gh)) spots.push([gx, gy]);
            }
          }
          if (spots.length) {
            var pick = spots[Math.floor(Math.random() * spots.length)];
            x = pick[0];
            y = pick[1];
            kk = ks[q];
            ok = true;
          }
        }
      }
      if (!ok) return;
    }
    cur = { x: x, y: y };
    no.style.transform = 'translate3d(' + (x - base.left - w * (1 - kk) / 2) + 'px,' + (y - base.top - h * (1 - kk) / 2) + 'px,0) scale(' + kk + ')';
  }

  no.addEventListener('pointerenter', flee);
  no.addEventListener('pointerdown', flee);
  no.addEventListener('click', flee);
  finalPage.addEventListener('scroll', resetNo, { passive: true });
  window.addEventListener('resize', resetNo);
  window.addEventListener('orientationchange', resetNo);

  function buildSky() {
    if (flSky.childNodes.length) return;
    var frag = document.createDocumentFragment();
    var colors = ['#d9a0a4', '#e8b9bb', '#f0cfcf', '#c9707c'];
    function add(cls, vars) {
      var i = document.createElement('i');
      i.className = cls;
      i.style.cssText = vars;
      frag.appendChild(i);
    }
    function rnd(a, b) { return a + Math.random() * (b - a); }
    var i;
    for (i = 0; i < (lite ? 5 : 9); i++) {
      add('cl', '--y:' + rnd(0, 88).toFixed(1) + '%;--w:' + rnd(90, 250).toFixed(0) + 'px;--h:' + rnd(26, 60).toFixed(0) +
        'px;--d:' + rnd(2.2, 3.8).toFixed(2) + 's;--dl:-' + rnd(0, 3).toFixed(2) + 's');
    }
    for (i = 0; i < (lite ? 6 : 13); i++) {
      add('sk', '--y:' + rnd(2, 96).toFixed(1) + '%;--w:' + rnd(80, 240).toFixed(0) + 'px;--d:' + rnd(0.6, 1.2).toFixed(2) +
        's;--dl:-' + rnd(0, 1.2).toFixed(2) + 's');
    }
    for (i = 0; i < (lite ? 4 : 8); i++) {
      add('pt', '--y:' + rnd(5, 90).toFixed(1) + '%;--w:' + rnd(10, 20).toFixed(0) + 'px;--c:' + colors[i % colors.length] +
        ';--r:' + rnd(0, 360).toFixed(0) + 'deg;--dy:' + rnd(-80, 120).toFixed(0) + 'px;--d:' + rnd(1.6, 2.8).toFixed(2) +
        's;--dl:-' + rnd(0, 2.5).toFixed(2) + 's');
    }
    flSky.appendChild(frag);
  }

  var APP = 'tg://resolve?domain=Prtamaxturbo';
  var opened = false;

  var desktop = !/Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent) && window.matchMedia && matchMedia('(pointer:fine)').matches;
  var webOpened = false;

  function openWeb() {
    if (webOpened) return;
    var w = null;
    try { w = window.open(TARGET, '_blank'); } catch (err) {}
    if (w) {
      webOpened = true;
      try { w.opener = null; } catch (err) {}
    }
  }

  function redirect() {
    if (desktop) {
      openWeb();
      if (!webOpened) window.location.href = TARGET;
      return;
    }
    function mark() { opened = true; }
    window.addEventListener('blur', mark);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) mark();
    });
    window.location.href = APP;
    setTimeout(function () {
      if (!opened) window.location.href = TARGET;
    }, 1800);
  }

  function launch() {
    if (sent) return;
    sent = true;
    document.body.classList.add('sending');
    finalPage.classList.add('accepted');
    var yr = yes.getBoundingClientRect();
    flight.classList.add('on');
    flight.appendChild(yes);
    yes.style.cssText = 'left:' + yr.left + 'px;top:' + yr.top + 'px;width:' + yr.width + 'px;height:' + yr.height + 'px;';
    buildSky();

    if (!flPlane.animate) {
      setTimeout(function () { flight.classList.add('white'); }, 800);
      setTimeout(redirect, 1700);
      return;
    }

    var W = window.innerWidth;
    var H = window.innerHeight;
    var pw = flPlane.offsetWidth;
    var ph = pw * 0.8;
    var tx = (W - pw) / 2;
    var ty = Math.max(28, H * 0.38 - ph / 2);
    var rest = 'translate3d(' + tx + 'px,' + ty + 'px,0) rotate(8deg) scale(1)';
    var tcx = tx + pw * 0.55;
    var tcy = ty + ph * 0.6;
    var bx = yr.left + yr.width / 2;
    var by = yr.top + yr.height / 2;
    var gcx = W / 2;
    var gcy = Math.min(H - yr.height / 2 - 24, ty + ph + yr.height / 2 + 18);
    var gx = gcx - bx;
    var gy = gcy - by;
    var dx = tcx - bx;
    var dy = tcy - by;

    yes.animate([
      { transform: 'translate3d(0,0,0)' },
      { transform: 'translate3d(' + gx + 'px,' + gy + 'px,0)' }
    ], { duration: 1300, easing: 'cubic-bezier(.45,0,.2,1)', fill: 'forwards' });

    setTimeout(function () {
      flPlane.animate([
        { transform: 'translate3d(' + (-pw * 1.3) + 'px,' + (ty + H * 0.14) + 'px,0) rotate(-2deg) scale(1)', opacity: 0 },
        { transform: rest, opacity: 1 }
      ], { duration: 950, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'forwards' });
    }, 400);

    setTimeout(function () {
      flPlane.animate([
        { transform: rest, opacity: 1, easing: 'ease-in-out' },
        { transform: 'translate3d(' + tx + 'px,' + (ty - 10) + 'px,0) rotate(11deg) scale(1)', opacity: 1, easing: 'ease-in-out' },
        { transform: rest, opacity: 1 }
      ], { duration: 650, fill: 'forwards' });
    }, 1350);

    setTimeout(function () {
      yes.animate([
        { transform: 'translate3d(' + gx + 'px,' + gy + 'px,0) scale(1) rotate(0deg)', opacity: 1, offset: 0 },
        { transform: 'translate3d(' + (gx + (dx - gx) * 0.3) + 'px,' + (gy + (dy - gy) * 0.3 - 26) + 'px,0) scale(.9,.6) rotate(-8deg)', opacity: 1, offset: 0.3 },
        { transform: 'translate3d(' + dx + 'px,' + dy + 'px,0) scale(.1,.08) rotate(-22deg)', opacity: 0, offset: 1 }
      ], { duration: 720, easing: 'cubic-bezier(.5,0,.7,1)', fill: 'forwards' });
    }, 2000);

    setTimeout(function () {
      flSvg.animate([
        { transform: 'scale(1)' },
        { transform: 'scale(1.14)' },
        { transform: 'scale(1)' }
      ], { duration: 320, easing: 'ease-out' });
    }, 2560);

    setTimeout(function () {
      flight.classList.add('go');
      stage.classList.add('cam');
      var cx = W * 0.58 - pw / 2;
      var cy = H * 0.34 - ph / 2;
      flPlane.animate([
        { transform: rest, opacity: 1, offset: 0, easing: 'ease-in' },
        { transform: 'translate3d(' + (tx - 22) + 'px,' + (ty + 12) + 'px,0) rotate(13deg) scale(1)', opacity: 1, offset: 0.1, easing: 'ease-out' },
        { transform: 'translate3d(' + cx + 'px,' + cy + 'px,0) rotate(1deg) scale(1.06)', opacity: 1, offset: 0.5, easing: 'linear' },
        { transform: 'translate3d(' + (cx + W * 0.05) + 'px,' + (cy - H * 0.03) + 'px,0) rotate(-1deg) scale(1.08)', opacity: 1, offset: 0.68, easing: 'cubic-bezier(.55,0,.9,.5)' },
        { transform: 'translate3d(' + (W + pw * 0.7) + 'px,' + (-ph * 1.8) + 'px,0) rotate(-12deg) scale(.7)', opacity: 1, offset: 1 }
      ], { duration: 2700, fill: 'forwards' });
    }, 2700);

    setTimeout(function () {
      flight.classList.add('white');
      if (desktop) openWeb();
    }, 4700);
    setTimeout(redirect, 5650);
  }

  yes.addEventListener('click', launch);

  window.addEventListener('pageshow', function (e) {
    if (e.persisted && sent) window.location.reload();
  });

  enter.final = function () {
    resetNo();
    dodge.textContent = '';
    dodgeCount = 0;
  };

  var audio = $('#bgm');
  var musicBtn = $('#music');
  var songSrc = audio.getAttribute('data-src');
  var want = false;
  var armed = true;
  var internal = false;

  function syncUI() {
    var on = !audio.paused;
    musicBtn.classList.toggle('playing', on);
    musicBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function startMusic() {
    if (!songSrc) return;
    if (!audio.getAttribute('src')) audio.src = songSrc;
    want = true;
    var p = audio.play();
    if (p && typeof p.catch === 'function') {
      p.catch(function () {
        want = false;
        syncUI();
      });
    }
  }

  function pauseMusic() {
    internal = true;
    want = false;
    audio.pause();
    internal = false;
  }

  var volWrap = $('#vol');
  var volBtn = $('#volBtn');
  var volRange = $('#volRange');
  var volTimer = 0;
  var volOk = true;

  try {
    audio.volume = 0.5;
    volOk = audio.volume === 0.5;
  } catch (err) {
    volOk = false;
  }

  function applyVol() {
    var v = volRange.value / 100;
    audio.volume = v;
    volWrap.classList.toggle('mute', v === 0);
  }

  function holdVol() {
    clearTimeout(volTimer);
    volTimer = setTimeout(function () { volWrap.classList.remove('open'); }, 2600);
  }

  if (volOk) applyVol();

  volBtn.addEventListener('click', function () {
    armed = false;
    var open = volWrap.classList.toggle('open');
    if (open) holdVol();
    else clearTimeout(volTimer);
  });
  volRange.addEventListener('input', function () {
    applyVol();
    holdVol();
  });

  if (!songSrc) {
    musicBtn.hidden = true;
  }

  function unlock(e) {
    if (!armed) return;
    if (e && e.target && e.target.closest && e.target.closest('#music')) return;
    armed = false;
    document.removeEventListener('touchend', unlock, true);
    document.removeEventListener('click', unlock, true);
    document.removeEventListener('keydown', unlock, true);
    startMusic();
  }
  document.addEventListener('touchend', unlock, true);
  document.addEventListener('click', unlock, true);
  document.addEventListener('keydown', unlock, true);

  musicBtn.addEventListener('click', function () {
    armed = false;
    if (audio.paused) startMusic();
    else pauseMusic();
  });

  audio.addEventListener('play', syncUI);
  audio.addEventListener('playing', function () {
    syncUI();
    if (volOk && songSrc) volWrap.hidden = false;
  });
  audio.addEventListener('pause', function () {
    if (!internal && !document.hidden) want = false;
    syncUI();
  });
  audio.addEventListener('error', function () {
    musicBtn.hidden = true;
    volWrap.hidden = true;
    want = false;
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && want && audio.paused) {
      var p = audio.play();
      if (p && typeof p.catch === 'function') p.catch(function () { want = false; syncUI(); });
    }
  });

  lazyLoad(pages.open);
})();