// fluxdev.org/quire: the download button (/api/quire says which builds exist) and the book that opens as you scroll.
(function () {
  "use strict";
  var root = document.documentElement, $ = function (id) { return document.getElementById(id); };
  var each = function (sel, f) { Array.prototype.forEach.call(document.querySelectorAll(sel), f); };
  var calm = matchMedia("(prefers-reduced-motion: reduce)");
  var ART = "/assets/quire/";

  // The builds. The links work without this script; it adds the size, or says that there is nothing to download yet.
  fetch("/api/quire").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (res) {
    if (!res) return;
    var by = {};
    (res.files || []).forEach(function (f) { by[f.kind] = f; });
    var w = by.windows;
    each("[data-get]", function (a) {
      if (w) { a.href = "/quire/files/" + encodeURIComponent(w.name); return; }
      a.removeAttribute("href");
      a.setAttribute("aria-disabled", "true");
      a.textContent = "Coming soon";
    });
    each("[data-meta]", function (p) {
      p.textContent = w ? "Free · Windows 10 or 11, 64-bit · " + Math.round(w.size / 1048576) + " MB · Updated " +
        new Date(w.updated * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "The download isn’t uploaded yet.";
    });
    if (by.love) $("alt").hidden = false;
  });

  // The book --------------------------------------------------------------------------------------------------------
  var SPREADS = 5, STRIPS = 8, TURN = 0.62; // a page turns in the first part of its stretch of scroll, then lies still
  var stage = $("stage"), book = $("book"), hero = $("hero"), notes = $("notes").children;
  root.classList.add("js");

  function el(cls, parent, tag) {
    var e = document.createElement(tag || "div");
    e.className = cls;
    parent.appendChild(e);
    return e;
  }
  function art(e, name) { e.style.backgroundImage = "url(" + ART + name + ".png)"; }

  // Every piece hangs directly in the book with a matrix and a z-index of its own. The browser never has to find out which
  // piece is in front (Firefox tears pages that lie as close together as these) or which side of a sheet is showing.
  var shadow = el("shadow", book), shadow2 = el("shadow", book);
  var board = el("board", book);
  var right = el("side", book), bottom = el("side", book), top_ = el("side", book), spine = el("spine", book);
  var edgeR = el("edge", book);
  var last = el("page", book);
  art(last, "p" + (SPREADS - 1) + "r");
  var leaves = [];
  for (var i = 1; i < SPREADS; i++) {
    var leaf = { a: el("page", book), b: el("page", book), strips: [], state: "" }; // whole sheets for a page at rest, strips for one that turns
    art(leaf.a, "p" + (i - 1) + "r");
    art(leaf.b, "p" + i + "l");
    for (var k = 0; k < STRIPS; k++) { // from the spine outwards: an outer strip is always above an inner one
      // each strip is a window onto the whole page: cutting up the picture itself leaves lines at the cuts
      var a = el("strip", book), b = el("strip", book), pa = el("page", a), pb = el("page", b);
      art(pa, "p" + (i - 1) + "r");
      art(pb, "p" + i + "l");
      leaf.strips.push({ a: a, b: b, pa: pa, pb: pb, sa: el("shade", a), sb: el("shade", b) });
    }
    leaves.push(leaf);
  }
  var canvas = el("cover", book, "canvas"), inside = el("inside", book), edgeL = el("edge", inside), first = el("page", inside);
  art(first, "p0l");
  // a browser fetches a background only when it is first shown, and the page would be empty for a moment
  var kept = [];
  addEventListener("load", function () {
    for (var i = 0; i < SPREADS; i++) ["l", "r"].forEach(function (side) {
      var img = new Image();
      img.src = ART + "p" + i + side + ".png";
      kept.push(img);
    });
  });
  first.style.backgroundSize = "100% 100%";
  [shadow, shadow2, board, right, bottom, top_, spine, edgeR, last].forEach(function (e, n) { e.style.zIndex = n + 1; });

  // Shows a piece at a matrix; `face` = 1 or -1: only while that side of it is towards the eye.
  function put(e, m, face) {
    var on = true;
    if (face) { // the way three of its corners run round on the screen
      var x0 = m.m41 / m.m44, y0 = m.m42 / m.m44, w1 = m.m44 + m.m14 * 9, w2 = m.m44 + m.m24 * 9;
      on = face * (((m.m41 + m.m11 * 9) / w1 - x0) * ((m.m42 + m.m22 * 9) / w2 - y0) - ((m.m42 + m.m12 * 9) / w1 - y0) * ((m.m41 + m.m21 * 9) / w2 - x0)) > 0;
    }
    e.style.visibility = on ? "" : "hidden";
    if (on) e.style.transform = m.toString();
  }

  var W, H, D, PW, narrow;
  function size() {
    var vw = root.clientWidth, vh = stage.firstElementChild.clientHeight;
    narrow = vw <= 900 || vw <= vh;
    var w = narrow ? Math.min(vw * 0.82, vh * 0.38) : Math.min(vh * 0.63, vw * 0.4);
    PW = Math.round(w * 0.965 / STRIPS) * STRIPS;
    W = PW / 0.965; H = W * 1.115; D = W * 0.115;
    root.style.setProperty("--w", W + "px");
    root.style.setProperty("--h", H + "px");
    var ph = H * 0.964, sw = PW / STRIPS;
    [right, spine].forEach(function (e) { e.style.height = (e === spine ? H : ph) + "px"; e.style.width = D + "px"; });
    [bottom, top_].forEach(function (e) { e.style.width = PW + "px"; e.style.height = D + "px"; });
    last.style.width = PW + "px"; last.style.height = ph + "px"; last.style.backgroundSize = "100% 100%";
    edgeL.style.cssText = "left:.4%;top:1.8%;height:96.4%;width:3.2%";
    leaves.forEach(function (l) {
      [l.a, l.b].forEach(function (e) { e.style.width = PW + "px"; e.style.height = ph + "px"; e.style.backgroundSize = "100% 100%"; });
      l.strips.forEach(function (s, k) {
        s.a.style.height = s.b.style.height = ph + "px";
        s.a.style.width = sw + (k < STRIPS - 1 ? 1 : 0) + "px"; // reaches under its neighbour, so that no gap shows
        s.b.style.width = sw + (k > 0 ? 1 : 0) + "px";
        [s.pa, s.pb].forEach(function (e) { e.style.width = PW + "px"; e.style.height = ph + "px"; e.style.backgroundSize = "100% 100%"; });
        s.pa.style.left = -k * sw + "px";
        s.pb.style.left = -(STRIPS - 1 - k) * sw + "px";
      });
    });
  }

  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ease(x) { x = clamp(x); return x * x * (3 - 2 * x); }
  function mix(a, b, t) { return a + (b - a) * t; }

  // A turning page bends: the outer strips are ahead of the ones at the spine.
  function bend(leaf, t, m, order) {
    var before = 0, sw = PW / STRIPS;
    leaf.strips.forEach(function (s, k) {
      var angle = 180 * ease(t * 1.4 - 0.4 * (1 - k / (STRIPS - 1)));
      m = m.translate(k ? sw : 0, 0, 0).rotateAxisAngle(0, 1, 0, before - angle);
      before = angle;
      put(s.a, m, 1);
      put(s.b, m.translate(sw, 0, 0).rotateAxisAngle(0, 1, 0, 180), 1);
      s.a.style.zIndex = s.b.style.zIndex = order;
      var c = Math.cos(angle * Math.PI / 180);
      s.sa.style.opacity = 0.62 * (1 - Math.max(0, c));
      s.sb.style.opacity = 0.62 * (1 - Math.max(0, -c));
    });
  }

  var tiltX = 0, tiltY = 0, aimX = 0, aimY = 0, now = 0, goal = 0, seen = -2;
  function draw(p) {
    var open = ease(p / TURN), turned = [open], n;
    for (n = 1; n < SPREADS; n++) turned[n] = clamp((p - n) / TURN);
    var step = Math.min(SPREADS, Math.floor(p + 1 - TURN * 0.55)); // 0 = closed, n = the n-th spread is open
    if (step !== seen) {
      seen = step;
      hero.style.visibility = step ? "hidden" : "";
      for (n = 0; n < SPREADS; n++) notes[n].classList.toggle("on", step === n + 1);
    }
    hero.style.opacity = 1 - clamp(p * 5);
    document.querySelector(".dim").style.opacity = narrow ? 1 : mix(1, 0.35, open);

    // where the hinge lies: the closed cover stands beside the words, the open book in the middle.
    // A phone shows one page at a time: it reads left, then right, and follows the page that turns.
    var x, vw = root.clientWidth, at = Math.min(SPREADS - 1, Math.floor(p)), part = p - at;
    if (!narrow) x = mix(vw * 0.09 - W / 2, 0, open);
    else if (part < TURN) x = mix(-W / 2, W / 2, ease(part / TURN));
    else x = mix(W / 2, -W / 2, ease((part - TURN) / (1 - TURN) * 1.6 - 0.4));
    if (narrow && p >= SPREADS) x = -W / 2;

    var live = mix(1, 0.3, open);
    var rx = mix(9, 0, open) + tiltY * live, ry = mix(11, 0, open) + tiltX * live;
    var eye = new DOMMatrix();
    eye.m34 = -1 / 2400;
    var base = eye.translate(x, 0, 0).rotateAxisAngle(1, 0, 0, rx).rotateAxisAngle(0, 1, 0, ry);

    var d = mix(1, 0.12, open), top = D * d, ph = H * 0.964, up = base.translate(0, -ph / 2, 0);
    put(shadow, base.translate(0, 22 - H / 2, -2));
    put(shadow2, base.translate(-W * open, 22 - H / 2, -2));
    put(board, base.translate(0, -H / 2, 0));
    put(right, up.translate(PW, 0, 0).rotateAxisAngle(0, 1, 0, -90).scale(d, 1, 1), -1);
    put(spine, base.translate(0, -H / 2, 0).rotateAxisAngle(0, 1, 0, -90).scale(d, 1, 1), 1);
    put(bottom, up.translate(0, ph, 0).rotateAxisAngle(1, 0, 0, 90).scale(1, d, 1), -1);
    put(top_, up.rotateAxisAngle(1, 0, 0, 90).scale(1, d, 1), 1);
    put(edgeR, up.translate(PW, 0, top - 1).scale(mix(1, 0.35, p / SPREADS), 1, 1));
    edgeR.style.opacity = open;
    edgeL.style.transform = "scaleX(" + mix(0.35, 1, p / SPREADS) + ")";
    edgeL.style.transformOrigin = "100% 0";
    put(last, up.translate(0, 0, top));
    // from the bottom up: pages still to come, the cover, pages already turned
    leaves.forEach(function (l, j) {
      var t = turned[j + 1], before = turned[j], after = j + 2 < SPREADS ? turned[j + 2] : 0;
      var shown = before > 0 && after < 1; // the pages buried under others are left out
      // strips that lie all but flat (a quarter of a degree) would only show their seams
      var state = !shown ? "none" : t < 0.015 ? "a" : t > 0.985 ? "b" : "strips";
      if (state !== l.state) {
        l.state = state;
        l.a.style.display = state === "a" ? "" : "none";
        l.b.style.display = state === "b" ? "" : "none";
        l.strips.forEach(function (s) { s.a.style.display = s.b.style.display = state === "strips" ? "" : "none"; });
      }
      if (!shown) return;
      var order = t > 0 ? 40 + j : 20 - j, m = up.translate(0, 0, mix(top + (SPREADS - j) * 0.8, 1.5 + j * 0.8, ease(t)));
      if (state === "strips") bend(l, t, m, order);
      else {
        l[state].style.zIndex = order;
        put(l[state], state === "a" ? m : m.translate(-PW, 0, 0));
      }
    });
    var lid = base.translate(0, -H / 2, mix(top + 6, 0.5, open)).rotateAxisAngle(0, 1, 0, -180 * open);
    put(canvas, lid, 1);
    put(inside, lid.translate(W, 0, 0).rotateAxisAngle(0, 1, 0, 180), 1);
    if (open < 0.6) light(rx, ry, x);
  }

  // The candle on the cover: the game's own shader (src/ui/solid.lua), for a flat board ------------------------------
  var gl = canvas.getContext("webgl2", { antialias: false }), light = function () {};
  if (gl) {
    var VERT = "#version 300 es\nin vec2 p;out vec2 uv;void main(){uv=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0,1);}";
    var FRAG = "#version 300 es\nprecision highp float;in vec2 uv;out vec4 o;uniform sampler2D skin,relief;uniform mat3 turn;uniform vec3 flame;uniform float glow;\n" +
      "vec3 sky(vec3 r){float up=clamp(r.y*.5+.5,0.,1.);vec3 c=mix(vec3(.95,.72,.42),vec3(.16,.09,.07),smoothstep(.25,.62,up));return mix(c,vec3(.62,.36,.2),smoothstep(.72,1.,up));}\n" +
      "void main(){vec2 size=vec2(240.,264.),px=1./size,p=uv*size,wide=max(fwidth(p),vec2(.0001)),seam=floor(p+.5);p=seam+clamp((p-seam)/wide,-.5,.5);vec2 at=p/size;\n" +
      "vec3 c=texture(skin,at).rgb,m=texture(relief,at).rgb;float l=texture(relief,at-vec2(px.x,0)).r,r=texture(relief,at+vec2(px.x,0)).r,t=texture(relief,at-vec2(0,px.y)).r,b=texture(relief,at+vec2(0,px.y)).r;\n" +
      "vec3 place=turn*vec3((uv-.5)*vec2(466.,530.),0.),n=turn*vec3(0,0,-1),tg=turn*vec3(1,0,0),bt=turn*vec3(0,1,0),bent=normalize(n+(tg*(l-r)+bt*(t-b))*3.2);\n" +
      "vec3 eye=normalize(vec3(0,0,-2600)-place),to=flame-place;float far=length(to);to/=far;float fall=1.25/(1.+far*far/330000.);\n" +
      "vec2 dir=vec2(dot(to,tg),dot(to,bt));float steep=max(dot(to,n),.05),shade=1.,here=m.r*1.6+m.b*2.5;\n" +
      "for(int i=1;i<=7;i++){float d=float(i)*.9;vec3 q=texture(relief,at+dir*px*d/max(length(dir),.2)).rgb;float over=q.r*1.6+q.b*2.5-here-d*steep/max(length(dir),.2);shade=min(shade,1.-clamp(over*.75,0.,.62));}\n" +
      "float dent=clamp(1.-((l+r+t+b)*.25-m.r)*2.2,.55,1.15),key=max(dot(bent,to),0.)*fall*glow*shade;\n" +
      "vec3 cool=vec3(.30,.31,.42)*max(dot(bent,normalize(vec3(-.6,-.55,-.6))),0.),lit=vec3(.30,.25,.25)+cool*.8+vec3(1.02,.80,.58)*key;\n" +
      "float nh=max(dot(bent,normalize(to+eye)),0.);vec3 hide=c*lit*dent+vec3(1.,.76,.52)*(pow(nh,22.)*.17+pow(nh,5.)*.05)*fall*glow*shade;\n" +
      "vec3 gold=c*(sky(reflect(-eye,bent))*.55+lit*.5)*dent+c*vec3(1.2,.98,.75)*pow(nh,14.)*.6*fall*glow*shade+vec3(1.,.9,.7)*pow(nh,70.)*.6*fall*glow*shade;\n" +
      "vec3 v=mix(hide,gold,m.g);v=v/(1.+max(v-.55,vec3(0))*.55);o=vec4(v,1);}";
    var prog = gl.createProgram();
    [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]].forEach(function (x) {
      var sh = gl.createShader(x[0]);
      gl.shaderSource(sh, x[1]); gl.compileShader(sh); gl.attachShader(prog, sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh));
    });
    gl.linkProgram(prog);
    if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(gl.getAttribLocation(prog, "p"));
      gl.vertexAttribPointer(gl.getAttribLocation(prog, "p"), 2, gl.FLOAT, false, 0, 0);
      var U = function (n) { return gl.getUniformLocation(prog, n); }, uTurn = U("turn"), uFlame = U("flame"), uGlow = U("glow"), ready = 0;
      ["cover", "cover_map"].forEach(function (name, unit) {
        var img = new Image();
        img.onload = function () {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
          gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (w) { gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE); });
          [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (f) { gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR); });
          gl.uniform1i(U(unit ? "relief" : "skin"), unit);
          if (++ready === 2) { canvas.width = 960; canvas.height = 1056; gl.viewport(0, 0, 960, 1056); wake(); }
        };
        img.src = ART + name + ".png";
      });
      light = function (rx, ry) {
        if (ready < 2) return;
        var a = rx * Math.PI / 180, b = ry * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        // rotateX(a) rotateY(b) in the page's axes, with z turned away from the eye as in the game; column by column
        gl.uniformMatrix3fv(uTurn, false, [cb, sa * sb, ca * sb, 0, ca, -sa, -sb, sa * cb, ca * cb]);
        gl.uniform3f(uFlame, narrow ? 250 : 335, -141, -230);
        gl.uniform1f(uGlow, calm.matches ? 1 : 1 + 0.05 * Math.sin(time * 5.1) + 0.035 * Math.sin(time * 12.7 + 1));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
    }
  }

  // The clock runs only while something moves -------------------------------------------------------------------------
  var time = 0, running = false, past = null;
  function read() {
    var box = stage.getBoundingClientRect(), vh = stage.firstElementChild.clientHeight;
    goal = clamp(-box.top / (box.height - vh)) * (SPREADS + 0.15);
    if (calm.matches) goal = goal < 0.12 ? 0 : Math.min(SPREADS, Math.floor(goal) + 0.999); // no turning: the pages are simply there
    var gone = goal > 0.3;
    if (gone !== past) {
      past = gone;
      root.classList.toggle("past", gone);
      document.querySelector(".bar-get").tabIndex = gone ? 0 : -1;
    }
    return box.bottom > 0;
  }
  function frame(ms) {
    var dt = Math.min(0.05, ms / 1000 - time);
    time = ms / 1000;
    var visible = read(), k = calm.matches ? 1 : 1 - Math.exp(-dt * 11);
    now += (goal - now) * k;
    if (Math.abs(goal - now) < 0.0005) now = goal;
    tiltX += (aimX - tiltX) * (1 - Math.exp(-dt * 6));
    tiltY += (aimY - tiltY) * (1 - Math.exp(-dt * 6));
    if (visible) draw(now);
    var still = now === goal && Math.abs(aimX - tiltX) + Math.abs(aimY - tiltY) < 0.01;
    running = visible && !document.hidden && !(still && (now > 0.5 || calm.matches));
    if (running) requestAnimationFrame(frame);
  }
  function wake() { if (!running) { running = true; time = performance.now() / 1000; requestAnimationFrame(frame); } }
  addEventListener("scroll", wake, { passive: true });
  addEventListener("resize", function () { size(); wake(); });
  document.addEventListener("visibilitychange", wake);
  addEventListener("pointermove", function (e) {
    if (calm.matches || e.pointerType === "touch") return;
    aimX = (e.clientX / innerWidth - 0.5) * 14;
    aimY = (0.5 - e.clientY / innerHeight) * 10;
    wake();
  }, { passive: true });
  size();
  read();
  now = goal;
  wake();

  // The hand of cards: dealt once, and each card leans towards the pointer -------------------------------------------
  var fan = $("fan"), cards = fan.children;
  Array.prototype.forEach.call(cards, function (c, n) {
    c.style.setProperty("--a", n - (cards.length - 1) / 2);
    if (calm.matches || !matchMedia("(hover: hover)").matches) return;
    var img = c.firstElementChild;
    c.addEventListener("pointermove", function (e) {
      var r = c.getBoundingClientRect();
      img.style.transform = "rotateY(" + ((e.clientX - r.left) / r.width - 0.5) * 26 + "deg) rotateX(" + (0.5 - (e.clientY - r.top) / r.height) * 20 + "deg)";
    });
    c.addEventListener("pointerleave", function () { img.style.transform = ""; });
  });
  if (!calm.matches && "IntersectionObserver" in window) {
    fan.classList.add("wait");
    new IntersectionObserver(function (seen, me) {
      if (!seen[0].isIntersecting) return;
      me.disconnect();
      fan.classList.remove("wait");
      fan.classList.add("dealt");
      setTimeout(function () { fan.classList.remove("dealt"); }, 1200);
    }, { threshold: 0.15 }).observe(fan);
  }
})();
