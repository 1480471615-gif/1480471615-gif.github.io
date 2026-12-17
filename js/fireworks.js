/* 烟花与粒子文字引擎。
   画面状态完全由演出时间 t 决定：每一个火星的位置都是 t 的解析函数，
   因此不需要逐帧累积状态，暂停、跳转、重播都能得到一致的画面。 */
(function () {
  "use strict";

  var TL = window.NY_TIMELINE;
  var TAU = Math.PI * 2;

  // 0 金 / 1 香槟 / 2 珊瑚 / 3 玫瑰 / 4 紫罗兰 / 5 青绿 / 6 冰蓝 / 7 余烬
  var COLORS = [
    [255, 205, 120],
    [255, 235, 199],
    [255, 127, 111],
    [255, 99, 147],
    [183, 151, 255],
    [104, 235, 221],
    [150, 205, 255],
    [255, 150, 86],
  ];

  var P = {
    gold: [0, 1],
    champagne: [1, 0],
    coral: [2, 0, 1],
    rose: [3, 2, 1],
    aqua: [5, 6, 1],
    violet: [4, 3, 1],
    mixed: [0, 3, 5, 1],
    ember: [0, 2, 7],
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeOutCubic(t) {
    t = clamp(t, 0, 1);
    var u = 1 - t;
    return 1 - u * u * u;
  }

  function easeInOutCubic(t) {
    t = clamp(t, 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rgba(color, alpha) {
    return "rgba(" + color[0] + "," + color[1] + "," + color[2] + "," + alpha + ")";
  }

  function makeGlowSprite(color) {
    var size = 64;
    var c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    var g = c.getContext("2d");
    var half = size / 2;
    var grd = g.createRadialGradient(half, half, 0, half, half, half);
    grd.addColorStop(0, "rgba(255,255,255,0.98)");
    grd.addColorStop(0.09, rgba(color, 0.95));
    grd.addColorStop(0.27, rgba(color, 0.43));
    grd.addColorStop(0.56, rgba(color, 0.1));
    grd.addColorStop(1, rgba(color, 0));
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    return c;
  }

  function drawTracked(ctx, text, font, tracking, centerX, centerY) {
    var chars = Array.from(text);
    ctx.save();
    ctx.font = font;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    var widths = chars.map(function (ch) {
      return ctx.measureText(ch).width;
    });
    var total = widths.reduce(function (sum, n) {
      return sum + n;
    }, 0) + tracking * (chars.length - 1);
    var x = centerX - total / 2;
    for (var i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], x, centerY);
      x += widths[i] + tracking;
    }
    ctx.restore();
    return total;
  }

  function pickTitleColor(row, rnd) {
    var r = rnd();
    if (row === 0) {
      if (r < 0.55) return 0;
      if (r < 0.92) return 1;
      if (r < 0.97) return 6;
      return 2;
    }
    if (r < 0.34) return 0;
    if (r < 0.52) return 1;
    if (r < 0.78) return 2;
    if (r < 0.93) return 3;
    if (r < 0.965) return 5;
    if (r < 0.985) return 4;
    return 6;
  }

  function FireworksEngine(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.currentTime = 0;
    this.sprites = COLORS.map(makeGlowSprite);
    this.titleParticles = [];
    this.titleByColor = null;
    this.titleGeo = null;
    this.shells = [];
    this.dynamicShells = [];
    this.events = [];
    this.generation = 0;
    this.rng = mulberry32(2027);
    this.cur = { x: 0, y: 0, alpha: 0, size: 1 };
    this.prev = { x: 0, y: 0, alpha: 0, size: 1 };
    this.burstCur = { x: 0, y: 0 };
    this.burstPrev = { x: 0, y: 0 };
    this._xs = null;
    this._ys = null;
    this._pxs = null;
    this._pys = null;
    this._alphas = null;
    this._sizes = null;
    this._colors = null;
    this._hasPrev = null;
  }

  FireworksEngine.prototype.resize = function (w, h, dpr) {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.rebuild();
  };

  FireworksEngine.prototype.rebuild = function () {
    if (!this.w || !this.h) return;
    this.rng = mulberry32(2027);
    this.generation++;
    this.dynamicShells = [];
    this.buildTitle();
    this.buildShells();
    this.buildEvents();
  };

  /* -----------------------------------------------------------------------
     标题粒子：把「2027 / 新年快乐」画到离屏画布上，再采样成数百至数千个火星
     ----------------------------------------------------------------------- */
  FireworksEngine.prototype.buildTitle = function () {
    var w = this.w;
    var h = this.h;
    var horizon = h * TL.HORIZON_RATIO;
    var narrow = w < 600;
    var rnd = mulberry32(20270321);
    this.titleAura = null;
    this.titleByColor = null;

    var digitSize = clamp(Math.min(h * 0.265, w * 0.27, 295), 86, 295);
    var zhSize = digitSize * (narrow ? 0.59 : 0.56);
    var digitTracking = digitSize * 0.06;
    var zhTracking = zhSize * (narrow ? 0.11 : 0.14);
    var gap = digitSize * 0.1;
    var pad = Math.max(26, digitSize * 0.22);

    var tmpW = Math.ceil(Math.max(digitSize * 3.15 + digitTracking * 3, zhSize * 4.2 + zhTracking * 3) + pad * 2);
    var tmpH = Math.ceil(pad * 2 + digitSize * 1.3 + gap + zhSize * 1.42);
    var off = document.createElement("canvas");
    off.width = tmpW;
    off.height = tmpH;
    var o = off.getContext("2d", { willReadFrequently: true });

    var digitFont =
      '700 ' +
      digitSize +
      'px Georgia, "Times New Roman", "Songti SC", "STSong", "SimSun", serif';
    var zhFont =
      '700 ' +
      zhSize +
      'px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", sans-serif';

    var digitY = pad + digitSize * 0.64;
    var zhY = pad + digitSize * 1.3 + gap + zhSize * 0.68;
    drawTracked(o, "2027", digitFont, digitTracking, tmpW / 2, digitY);
    drawTracked(o, "新年快乐", zhFont, zhTracking, tmpW / 2, zhY);

    var pixels = o.getImageData(0, 0, tmpW, tmpH).data;
    var inkCount = 0;
    var inkMinX = tmpW;
    var inkMinY = tmpH;
    var inkMaxX = 0;
    var inkMaxY = 0;
    var digitMaxY = 0;
    var zhMinY = tmpH;
    var splitGuess = zhY - zhSize * 0.62;
    for (var py = 0; py < tmpH; py++) {
      var rowOffset = py * tmpW * 4;
      for (var px = 0; px < tmpW; px++) {
        if (pixels[rowOffset + px * 4 + 3] > 110) {
          inkCount++;
          if (px < inkMinX) inkMinX = px;
          if (px > inkMaxX) inkMaxX = px;
          if (py < inkMinY) inkMinY = py;
          if (py > inkMaxY) inkMaxY = py;
          if (py < splitGuess) {
            if (py > digitMaxY) digitMaxY = py;
          } else if (py < zhMinY) {
            zhMinY = py;
          }
        }
      }
    }

    if (!inkCount) {
      this.titleParticles = [];
      this.titleGeo = null;
      return;
    }

    // 两种字体混排时，把它们之间的行距收紧到设计值
    var desiredGap = digitSize * (narrow ? 0.2 : 0.16);
    var rowShift = zhMinY < tmpH ? digitMaxY + desiredGap - zhMinY : 0;
    var adjustedMaxY = inkMaxY + rowShift;

    // 预渲染一层柔和的光晕，像整行字在夜空里发光，而不是一盘散落的点
    var composedW = inkMaxX - inkMinX + 1;
    var digitH = digitMaxY - inkMinY + 1;
    var zhH = inkMaxY - zhMinY + 1;
    var composedH = digitH + Math.round(desiredGap) + zhH;
    var auraPad = Math.ceil(digitSize * 0.2);
    var mask = document.createElement("canvas");
    mask.width = composedW;
    mask.height = composedH;
    var maskCtx = mask.getContext("2d");
    if (zhH > 0 && digitH > 0) {
      maskCtx.drawImage(off, inkMinX, inkMinY, composedW, digitH, 0, 0, composedW, digitH);
      maskCtx.drawImage(
        off,
        inkMinX,
        zhMinY,
        composedW,
        zhH,
        0,
        Math.round(digitH + desiredGap),
        composedW,
        zhH
      );
      var auraW = composedW + auraPad * 2;
      var auraH = composedH + auraPad * 2;
      var auraScale = 0.55;
      var aura = document.createElement("canvas");
      aura.width = Math.ceil(auraW * auraScale);
      aura.height = Math.ceil(auraH * auraScale);
      var auraCtx = aura.getContext("2d");
      if (typeof auraCtx.filter === "string") {
        auraCtx.scale(auraScale, auraScale);
        auraCtx.filter = "blur(" + (digitSize * 0.085).toFixed(1) + "px)";
        auraCtx.globalAlpha = 0.95;
        auraCtx.drawImage(mask, auraPad, auraPad);
        auraCtx.filter = "none";
        auraCtx.globalAlpha = 1;
        auraCtx.globalCompositeOperation = "source-in";
        var auraGrad = auraCtx.createLinearGradient(0, auraPad, 0, auraPad + composedH);
        auraGrad.addColorStop(0, "#ffc880");
        auraGrad.addColorStop(0.52, "#ffbd83");
        auraGrad.addColorStop(1, "#ff8d8e");
        auraCtx.fillStyle = auraGrad;
        auraCtx.fillRect(0, 0, auraW, auraH);
        this.titleAura = { canvas: aura, width: auraW, height: auraH };
      }
    }

    var target = Math.round(clamp((w * h) / 560, 1200, 2500));
    var step = Math.max(2.15, Math.sqrt(inkCount / target) * 1.04);
    var splitY = zhY - zhSize * 0.62;
    var points = [];
    var probes = [
      [0.5, 0.5],
      [0.24, 0.24],
      [0.76, 0.24],
      [0.24, 0.76],
      [0.76, 0.76],
      [0.5, 0.16],
      [0.16, 0.5],
      [0.84, 0.5],
      [0.5, 0.84],
    ];

    for (var gy = 0; gy < tmpH; gy += step) {
      for (var gx = 0; gx < tmpW; gx += step) {
        var foundX = -1;
        var foundY = -1;
        for (var q = 0; q < probes.length; q++) {
          var sx = Math.min(tmpW - 1, Math.floor(gx + probes[q][0] * step));
          var sy = Math.min(tmpH - 1, Math.floor(gy + probes[q][1] * step));
          if (pixels[(sy * tmpW + sx) * 4 + 3] > 96) {
            foundX = sx;
            foundY = sy;
            break;
          }
        }
        if (foundX >= 0) {
          var adjustedY = foundY < splitY ? foundY : foundY + rowShift;
          points.push({
            x: clamp(foundX + (rnd() - 0.5) * step * 0.82, inkMinX, inkMaxX),
            y: clamp(adjustedY + (rnd() - 0.5) * step * 0.82, inkMinY, adjustedMaxY),
            row: foundY < splitY ? 0 : 1,
          });
        }
      }
    }

    if (points.length > target * 1.28) {
      // 随机抽稀，避免规则网格形成生硬的点阵感
      for (var i = points.length - 1; i > 0; i--) {
        var j = Math.floor(rnd() * (i + 1));
        var swap = points[i];
        points[i] = points[j];
        points[j] = swap;
      }
      points.length = Math.round(target * 1.12);
    }

    // 按真实墨迹边界居中排版
    var centerX0 = (inkMinX + inkMaxX) / 2;
    var centerY0 = (inkMinY + adjustedMaxY) / 2;
    var halfW = (inkMaxX - inkMinX) / 2;
    var halfH = (adjustedMaxY - inkMinY) / 2;

    var preferredY = h * (narrow ? 0.39 : 0.38);
    var topSafe = h < 500 ? 72 : 92;
    var minCenterY = topSafe + halfH + 42;
    var maxCenterY = horizon - halfH - 68;
    var centerY = clamp(preferredY, minCenterY, Math.max(minCenterY, maxCenterY));
    var centerX = w / 2;
    var scale = clamp(digitSize / 232, 0.72, 1.16);

    var centers = [
      { x: centerX - halfW * 0.56, y: centerY - halfH * 0.22, color: 0 },
      { x: centerX + halfW * 0.56, y: centerY + halfH * 0.2, color: 3 },
      { x: centerX + halfW * 0.02, y: centerY - halfH * 0.88, color: 5 },
    ];

    var particles = [];
    var groupCount = centers.length;
    for (var k = 0; k < points.length; k++) {
      var pt = points[k];
      var u = pt.x - centerX0;
      var v = pt.y - centerY0;
      var tx = centerX + u;
      var ty = centerY + v;
      var g = k % groupCount;
      var center = centers[g];
      var angle = rnd() * TAU;
      var bloomDist = (narrow ? 25 : 40) + rnd() * (narrow ? 35 : 68);
      var convDelay = 0.25 + rnd() * 0.23;
      var convDur = 1.16 + rnd() * 0.36;
      var bloomB = convDelay / TL.TITLE_BLOOM;
      var bloomE = easeOutCubic(bloomB);
      var fromX = center.x + Math.cos(angle) * bloomDist * bloomE;
      var fromY = center.y + Math.sin(angle) * bloomDist * bloomE + 16 * bloomB * bloomB;
      var dx = tx - fromX;
      var dy = ty - fromY;
      var dist = Math.hypot(dx, dy) || 1;
      var swirl = (rnd() < 0.5 ? -1 : 1) * (0.12 + rnd() * 0.18) * dist;
      var ctrlX = (fromX + tx) * 0.5 - (dy / dist) * swirl;
      var ctrlY = (fromY + ty) * 0.5 + (dx / dist) * swirl - Math.min(34, dist * 0.055);
      var core = (0.86 + rnd() * 0.88) * scale;
      var glow = (2.55 + rnd() * 2.35) * scale;
      var row = pt.row;
      var edge = clamp(Math.abs(u) / (halfW || 1), 0, 1);

      particles.push({
        u: u,
        v: v,
        tx: tx,
        ty: ty,
        row: row,
        color: pickTitleColor(row, rnd),
        core: core,
        glow: glow,
        centerX: center.x,
        centerY: center.y,
        angle: angle,
        bloomDist: bloomDist,
        convDelay: convDelay,
        convDur: convDur,
        fromX: fromX,
        fromY: fromY,
        ctrlX: ctrlX,
        ctrlY: ctrlY,
        phase: rnd() * TAU,
        twSpeed: 1.1 + rnd() * 2.2,
        alpha: 0.78 + rnd() * 0.22,
        glint: rnd() < 0.055,
        delayD: rnd() < 0.6 ? rnd() * 0.22 : 0.2 + rnd() * 0.36,
        lifeD: 4.25 + rnd() * 1.8,
        drVx: 9 + rnd() * 21 + (row === 0 ? 2 : 0),
        driftSide: (u / (halfW || 1)) * (4 + rnd() * 10) + edge * 2,
        drVy: -(12 + rnd() * 24),
        gravity: 17 + rnd() * 10,
        sway: 2.5 + rnd() * 5,
        swaySpeed: 0.7 + rnd() * 1.4,
      });
    }

    var top = centerY - halfH;
    var bottom = centerY + halfH;
    this.titleGeo = {
      centerX: centerX,
      centerY: centerY,
      left: centerX - halfW,
      right: centerX + halfW,
      top: top,
      bottom: bottom,
      halfW: halfW,
      halfH: halfH,
      topCaptionY: Math.max(topSafe, top - 42),
      bottomCaptionY: Math.min(horizon - 24, bottom + 44),
      centers: centers,
      particleCount: particles.length,
      digitSize: digitSize,
      zhSize: zhSize,
    };
    this.titleParticles = particles;
    var byColor = [];
    for (var ci = 0; ci < COLORS.length; ci++) byColor.push([]);
    for (var pi = 0; pi < particles.length; pi++) byColor[particles[pi].color].push(pi);
    this.titleByColor = byColor;

    var n = particles.length;
    this._xs = new Float32Array(n);
    this._ys = new Float32Array(n);
    this._pxs = new Float32Array(n);
    this._pys = new Float32Array(n);
    this._alphas = new Float32Array(n);
    this._sizes = new Float32Array(n);
    this._colors = new Uint8Array(n);
    this._hasPrev = new Uint8Array(n);
  };

  /* -----------------------------------------------------------------------
     单粒标题火星在任意时间的位置
     ----------------------------------------------------------------------- */
  FireworksEngine.prototype.sampleTitle = function (p, t, out) {
    var T = TL.TITLE_START;
    var D = TL.DISSOLVE_START;

    if (t < T) {
      out.alpha = 0;
      return out;
    }

    if (t < D) {
      var convStart = T + p.convDelay;
      if (t < convStart) {
        var b = clamp((t - T) / TL.TITLE_BLOOM, 0, 1);
        var e = easeOutCubic(b);
        out.x = p.centerX + Math.cos(p.angle) * p.bloomDist * e;
        out.y = p.centerY + Math.sin(p.angle) * p.bloomDist * e + 16 * b * b;
        out.alpha = clamp((t - T) / 0.07, 0, 1) * 0.96;
        out.size = 1.22 - 0.12 * b;
        return out;
      }
      var convEnd = convStart + p.convDur;
      if (t < convEnd) {
        var c = (t - convStart) / p.convDur;
        var ce = easeInOutCubic(c);
        var inv = 1 - ce;
        out.x = inv * inv * p.fromX + 2 * inv * ce * p.ctrlX + ce * ce * p.tx;
        out.y = inv * inv * p.fromY + 2 * inv * ce * p.ctrlY + ce * ce * p.ty;
        out.alpha = 0.96;
        out.size = 1.1 - 0.1 * ce;
        return out;
      }

      out.x = p.tx + Math.sin(t * 0.85 + p.phase) * 0.45;
      out.y = p.ty + Math.cos(t * 0.72 + p.phase * 1.27) * 0.45;
      var shimmer = 0.86 + 0.14 * Math.sin(t * p.twSpeed + p.phase * 2.3);
      out.size = 1;
      if (p.glint) {
        var gl = Math.pow(Math.max(0, Math.sin(t * p.twSpeed * 1.9 + p.phase * 4.1)), 3);
        shimmer += gl * 0.45;
        out.size = 1 + gl * 0.85;
      }
      out.alpha = p.alpha * shimmer;
      return out;
    }

    var localD = t - D;
    if (localD < p.delayD) {
      out.x = p.tx + Math.sin(t * 0.85 + p.phase) * 0.45;
      out.y = p.ty + Math.cos(t * 0.72 + p.phase * 1.27) * 0.45;
      out.alpha = p.alpha * (0.86 + 0.14 * Math.sin(t * p.twSpeed + p.phase * 2.3));
      out.size = 1;
      return out;
    }

    var age = localD - p.delayD;
    var life = p.lifeD;
    if (age >= life) {
      out.alpha = 0;
      out.x = p.tx;
      out.y = p.ty;
      out.size = 0;
      return out;
    }

    var prog = age / life;
    var t0 = D + p.delayD;
    var sx = p.tx + Math.sin(t0 * 0.85 + p.phase) * 0.45;
    var sy = p.ty + Math.cos(t0 * 0.72 + p.phase * 1.27) * 0.45;
    var swayAmp = p.sway * (1 + age * 0.75);
    out.x =
      sx +
      p.drVx * age +
      p.driftSide * Math.pow(age, 1.25) +
      Math.sin(age * p.swaySpeed + p.phase) * swayAmp;
    out.y =
      sy +
      p.drVy * age +
      0.5 * p.gravity * age * age +
      Math.cos(age * p.swaySpeed * 0.8 + p.phase) * p.sway * 0.45 * Math.min(age, 1.5);
    var fade = Math.pow(1 - prog, 1.28);
    if (prog > 0.3) {
      fade *= 0.72 + 0.28 * Math.pow(0.5 + 0.5 * Math.sin(age * 11 + p.phase * 3), 2);
    }
    out.alpha = p.alpha * fade;
    out.size = (1 - 0.22 * prog) * (prog > 0.55 ? 0.86 : 1);
    return out;
  };

  FireworksEngine.prototype.drawTitle = function (t) {
    var n = this.titleParticles.length;
    if (!n || t < TL.TITLE_START - 0.02) return;

    var ctx = this.ctx;
    var particles = this.titleParticles;
    var xs = this._xs;
    var ys = this._ys;
    var pxs = this._pxs;
    var pys = this._pys;
    var alphas = this._alphas;
    var sizes = this._sizes;
    var colors = this._colors;
    var hasPrev = this._hasPrev;
    var cur = this.cur;
    var prev = this.prev;
    var trailWindow = 0.042;
    var trailsOn = t < TL.TITLE_START + TL.TITLE_SETTLE + 0.15 || t > TL.DISSOLVE_START;

    for (var i = 0; i < n; i++) {
      var p = particles[i];
      this.sampleTitle(p, t, cur);
      xs[i] = cur.x;
      ys[i] = cur.y;
      alphas[i] = cur.alpha;
      sizes[i] = cur.size;
      colors[i] = p.color;

      if (trailsOn && cur.alpha > 0.02) {
        this.sampleTitle(p, t - trailWindow, prev);
        if (prev.alpha > 0.015) {
          pxs[i] = prev.x;
          pys[i] = prev.y;
          var ddx = cur.x - prev.x;
          var ddy = cur.y - prev.y;
          hasPrev[i] = ddx * ddx + ddy * ddy > 0.12 ? 1 : 0;
        } else {
          hasPrev[i] = 0;
        }
      } else {
        hasPrev[i] = 0;
      }
    }

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    // 成字后浮现的柔光底，让整行字像一团有温度的星云
    if (this.titleAura && t >= TL.TITLE_START + 1.1) {
      var form = clamp((t - (TL.TITLE_START + 1.1)) / 0.9, 0, 1);
      form = form * form * (3 - 2 * form);
      var auraFade = 1;
      if (t > TL.DISSOLVE_START) {
        auraFade = Math.pow(clamp(1 - (t - TL.DISSOLVE_START) / 4.3, 0, 1), 1.6);
      }
      var auraAlpha = 0.33 * form * auraFade * (0.95 + 0.05 * Math.sin(t * 1.7));
      if (auraAlpha > 0.004) {
        ctx.globalAlpha = auraAlpha;
        ctx.drawImage(
          this.titleAura.canvas,
          this.titleGeo.centerX - this.titleAura.width / 2,
          this.titleGeo.centerY - this.titleAura.height / 2,
          this.titleAura.width,
          this.titleAura.height
        );
        ctx.globalAlpha = 1;
      }
    }

    // 拖尾：按颜色批量描边，减少状态切换
    ctx.lineCap = "round";
    var byColor = this.titleByColor;
    for (var c = 0; c < COLORS.length; c++) {
      var any = false;
      var members = byColor[c];
      ctx.beginPath();
      for (var m0 = 0; m0 < members.length; m0++) {
        var j = members[m0];
        if (hasPrev[j] && alphas[j] > 0.02) {
          ctx.moveTo(pxs[j], pys[j]);
          ctx.lineTo(xs[j], ys[j]);
          any = true;
        }
      }
      if (any) {
        ctx.strokeStyle = rgba(COLORS[c], 0.42);
        ctx.lineWidth = t > TL.DISSOLVE_START ? 0.9 : 1.05;
        ctx.stroke();
      }
    }

    // 柔光晕
    var minAlpha = 0.012;
    for (var k = 0; k < n; k++) {
      var a = alphas[k];
      if (a <= minAlpha) continue;
      var glow = particles[k].glow * sizes[k];
      ctx.globalAlpha = Math.min(1, a * 0.82);
      ctx.drawImage(this.sprites[colors[k]], xs[k] - glow, ys[k] - glow, glow * 2, glow * 2);
    }
    ctx.globalAlpha = 1;

    // 清晰的核心亮点
    for (var cc = 0; cc < COLORS.length; cc++) {
      ctx.fillStyle = rgba(COLORS[cc], 0.96);
      var coreMembers = byColor[cc];
      for (var m1 = 0; m1 < coreMembers.length; m1++) {
        var m = coreMembers[m1];
        var aa = alphas[m];
        if (aa <= 0.025) continue;
        var core = particles[m].core * sizes[m];
        ctx.globalAlpha = Math.min(1, aa);
        ctx.fillRect(xs[m] - core, ys[m] - core, core * 2, core * 2);
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  /* -----------------------------------------------------------------------
     升空的花火弹与空中爆开的烟花
     ----------------------------------------------------------------------- */
  FireworksEngine.prototype.makeShell = function (opt) {
    var rnd = this.rng;
    var style = opt.style || "peony";
    var launch = opt.launch;
    var flight = opt.flight || 0;
    var burst = opt.burst != null ? opt.burst : launch + flight;
    var sparks = [];
    var count = opt.count;
    var baseLife = opt.life || 1.6;
    var sizeScale = opt.sizeScale || 1;
    var maxLife = 0;
    var angleJitter =
      opt.angleJitter != null ? opt.angleJitter : (style === "ring" ? 0.11 : 0.5) * (TAU / count);

    for (var i = 0; i < count; i++) {
      var angle = (i / count) * TAU + (rnd() - 0.5) * angleJitter + (opt.angleOffset || 0);
      var diff;
      if (style === "ring") diff = 0.92 + rnd() * 0.13;
      else if (style === "chrys") diff = (i % 3 === 0 ? 0.98 : 0.57) * (0.9 + rnd() * 0.16);
      else if (style === "willow") diff = 0.62 + rnd() * 0.42;
      else if (style === "crackle") diff = 0.34 + Math.sqrt(rnd()) * 0.66;
      else diff = 0.24 + Math.sqrt(rnd()) * 0.76;

      var speed = opt.spread * diff;
      var color = opt.palette[Math.floor(rnd() * opt.palette.length)];
      var life = baseLife * (0.7 + rnd() * 0.42);
      var delay = style === "crackle" ? rnd() * 0.16 : rnd() < 0.1 ? rnd() * 0.045 : 0;
      var spark = {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        drag: opt.drag * (0.86 + rnd() * 0.28),
        gravity: (opt.gravity != null ? opt.gravity : 25) * (0.78 + rnd() * 0.45),
        life: life,
        delay: delay,
        color: color,
        core: (opt.coreMin + rnd() * (opt.coreMax - opt.coreMin)) * sizeScale,
        glow: (opt.glowMin + rnd() * (opt.glowMax - opt.glowMin)) * sizeScale,
        sparkle: rnd() < (opt.sparkle != null ? opt.sparkle : 0.1),
        phase: rnd() * TAU,
      };
      sparks.push(spark);
      if (delay + life > maxLife) maxLife = delay + life;
    }

    return {
      launch: launch,
      flight: flight,
      burst: burst,
      x0: opt.x0 != null ? opt.x0 : opt.x1,
      y0: opt.y0 != null ? opt.y0 : opt.y1,
      x1: opt.x1,
      y1: opt.y1,
      curve: opt.curve || 0,
      sparks: sparks,
      palette: opt.palette,
      flashColor: opt.palette[0],
      flashSize: opt.flashSize != null ? opt.flashSize : clamp(opt.spread * 0.44, 52, 190),
      intensity: opt.intensity != null ? opt.intensity : 1,
      style: style,
      isTitle: !!opt.isTitle,
      maxLife: maxLife,
      count: count,
      spread: opt.spread,
    };
  };

  FireworksEngine.prototype.buildShells = function () {
    var w = this.w;
    var h = this.h;
    var horizon = h * TL.HORIZON_RATIO;
    var narrow = w < 600;
    var rnd = mulberry32(20271231);
    // 复用 this.rng 以保证 makeShell 的随机序列唯一且可重放
    this.rng = mulberry32(20280101);
    var shells = [];
    var self = this;

    function add(opt) {
      shells.push(self.makeShell(opt));
    }

    // 1. 倒计时每一秒，在两侧轮流绽放一朵小烟花
    var tickPalettes = [P.gold, P.coral, P.gold, P.rose, P.aqua, P.gold, P.coral, P.violet, P.rose, P.mixed];
    for (var i = 0; i < 10; i++) {
      var value = 10 - i;
      var left = i % 2 === 0;
      var tx = w * (left ? 0.17 + rnd() * 0.13 : 0.7 + rnd() * 0.13);
      var ty = horizon - h * (0.27 + rnd() * 0.15);
      add({
        launch: TL.FIRST_TICK + i + 0.03,
        flight: 0.63 + rnd() * 0.15,
        x0: tx + (rnd() - 0.5) * w * 0.1,
        y0: horizon - 4,
        x1: tx,
        y1: ty,
        curve: (rnd() - 0.5) * w * 0.06,
        palette: tickPalettes[i],
        count: value <= 3 ? 82 : 64,
        spread: (value <= 3 ? 208 : 184) + rnd() * 28,
        drag: 2.25 + rnd() * 0.15,
        gravity: 26,
        life: 1.48 + rnd() * 0.28,
        style: i % 3 === 1 ? "ring" : "peony",
        coreMin: 0.82,
        coreMax: 1.62,
        glowMin: 2.4,
        glowMax: 4.9,
        sparkle: i % 3 === 1 ? 0.2 : 0.1,
        intensity: 0.9,
        sizeScale: 0.95,
      });
    }

    // 2. 零点礼花：五朵大花火从城市各处升起
    var salutes = [
      { dt: 0.02, x: 0.27, y: 0.43, flight: 0.88, pal: P.gold, count: 166, spread: 342, style: "chrys", drag: 2.1, gravity: 29, life: 1.92, sparkle: 0.17 },
      { dt: 0.14, x: 0.73, y: 0.36, flight: 0.92, pal: P.coral, count: 156, spread: 316, style: "peony", drag: 2.15, gravity: 29, life: 1.82, sparkle: 0.12 },
      { dt: 0.25, x: 0.5, y: 0.5, flight: 0.94, pal: P.aqua, count: 150, spread: 302, style: "ring", drag: 2.18, gravity: 25, life: 1.85, sparkle: 0.16 },
      { dt: 0.37, x: 0.17, y: 0.34, flight: 0.99, pal: P.violet, count: 140, spread: 286, style: "peony", drag: 2.15, gravity: 25, life: 1.8, sparkle: 0.12 },
      { dt: 0.5, x: 0.83, y: 0.33, flight: 0.96, pal: P.mixed, count: 150, spread: 312, style: "willow", drag: 2.0, gravity: 52, life: 2.02, sparkle: 0.2 },
    ];
    for (var s = 0; s < salutes.length; s++) {
      var q = salutes[s];
      var targetX = w * q.x;
      var targetY = horizon - h * q.y;
      add({
        launch: TL.ZERO_TIME + q.dt,
        flight: q.flight,
        x0: targetX + (q.x < 0.5 ? -1 : 1) * w * 0.06 * (0.6 + rnd() * 0.6),
        y0: horizon - 2,
        x1: targetX,
        y1: targetY,
        curve: (q.x < 0.5 ? 1 : -1) * w * (0.02 + rnd() * 0.025),
        palette: q.pal,
        count: narrow ? Math.round(q.count * 0.76) : q.count,
        spread: narrow ? q.spread * 0.9 : q.spread,
        drag: q.drag,
        gravity: q.gravity,
        life: q.life,
        style: q.style,
        coreMin: 1.02,
        coreMax: 2.05,
        glowMin: 3.05,
        glowMax: 6.3,
        sparkle: q.sparkle,
        intensity: 1,
        sizeScale: 1.06,
        flashSize: narrow ? 125 : 168,
      });
    }

    // 3. 三束花火升空，在标题区域绽放并开始汇聚成字
    var centers = this.titleGeo ? this.titleGeo.centers : [];
    var titlePals = [P.gold, P.rose, P.aqua];
    for (var g = 0; g < centers.length; g++) {
      var c = centers[g];
      var flight = 0.57 + g * 0.018;
      add({
        launch: TL.TITLE_START - flight,
        flight: flight,
        x0: clamp(c.x + (c.x - w / 2) * 0.5, w * 0.06, w * 0.94),
        y0: horizon - 4,
        x1: c.x,
        y1: c.y,
        curve: (c.x - w / 2) * 0.12,
        palette: titlePals[g % titlePals.length],
        count: 36,
        spread: narrow ? 132 : 152,
        drag: 2.75,
        gravity: 28,
        life: 0.96,
        style: "peony",
        coreMin: 0.85,
        coreMax: 1.64,
        glowMin: 2.5,
        glowMax: 5.1,
        sparkle: 0.32,
        intensity: 0.86,
        sizeScale: 0.95,
        flashSize: narrow ? 94 : 122,
        isTitle: true,
      });
    }

    // 4. 文字停留时，两侧远远的陪衬小花火
    var extras = [
      { dt: 3.05, side: -1, yOff: -0.22, pal: P.aqua, style: "peony" },
      { dt: 4.2, side: 1, yOff: 0.08, pal: P.gold, style: "ring" },
      { dt: 5.35, side: -1, yOff: 0.28, pal: P.coral, style: "peony" },
    ];
    for (var e = 0; e < extras.length; e++) {
      var ex = extras[e];
      var cx;
      var cy;
      if (narrow) {
        cx = w * (ex.side < 0 ? 0.12 : 0.88);
        cy = horizon - h * (ex.dt === 3.05 ? 0.525 : ex.dt === 4.2 ? 0.49 : 0.555);
      } else {
        cx = w * (ex.side < 0 ? 0.078 : 0.922);
        cy = clamp(
          (this.titleGeo ? this.titleGeo.centerY : horizon - h * 0.42) + (this.titleGeo ? this.titleGeo.halfH : 90) * ex.yOff,
          horizon - h * 0.52,
          horizon - h * 0.26
        );
      }
      var flightE = 0.62 + e * 0.025;
      add({
        launch: TL.TITLE_START + ex.dt - flightE,
        flight: flightE,
        x0: cx + ex.side * -w * 0.035,
        y0: horizon - 2,
        x1: cx,
        y1: cy,
        curve: ex.side * w * 0.022,
        palette: ex.pal,
        count: narrow ? 72 : 94,
        spread: narrow ? 176 : 236,
        drag: 2.35,
        gravity: 31,
        life: 1.72,
        style: ex.style,
        coreMin: 0.88,
        coreMax: 1.72,
        glowMin: 2.7,
        glowMax: 5.3,
        sparkle: ex.style === "ring" ? 0.2 : 0.12,
        intensity: 0.82,
        sizeScale: 0.94,
        flashSize: narrow ? 86 : 118,
      });
    }

    this.shells = shells;
  };

  FireworksEngine.prototype.buildEvents = function () {
    var events = [];
    for (var i = 0; i < this.shells.length; i++) {
      var s = this.shells[i];
      if (s.flight > 0) {
        events.push({ t: s.launch, type: "launch", power: clamp(s.spread / 330, 0.36, 1), isTitle: s.isTitle });
      }
      events.push({ t: s.burst, type: "burst", power: clamp(s.spread / 330, 0.38, 1.08), isTitle: s.isTitle });
    }
    events.sort(function (a, b) {
      return a.t - b.t;
    });
    this.events = events;
  };

  FireworksEngine.prototype.getEvents = function () {
    return this.events;
  };

  FireworksEngine.prototype.rocketPoint = function (s, e, out) {
    var ee = 1 - Math.pow(1 - clamp(e, 0, 1), 1.75);
    out.x = lerp(s.x0, s.x1, e) + Math.sin(e * Math.PI) * s.curve;
    out.y = lerp(s.y0, s.y1, ee);
    return out;
  };

  FireworksEngine.prototype.drawRocket = function (s, t) {
    if (s.flight <= 0) return;
    var e = clamp((t - s.launch) / s.flight, 0, 1);
    if (e >= 1) return;
    var ctx = this.ctx;
    var rgb = COLORS[s.palette[0]];
    var point = this.rocketPoint(s, e, this.burstCur);
    var tail = this.rocketPoint(s, Math.max(0, e - 0.012), this.burstPrev);
    var dx = point.x - tail.x;
    var dy = point.y - tail.y;
    var len = Math.hypot(dx, dy) || 1;
    var backX = -dx / len;
    var backY = -dy / len;
    var tailLen = Math.min(Math.hypot(s.x1 - s.x0, s.y1 - s.y0) * 0.16 + 22, 88);
    var strength = clamp(e * 5, 0.25, 1);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    var lineGrad = ctx.createLinearGradient(point.x, point.y, point.x + backX * tailLen, point.y + backY * tailLen);
    lineGrad.addColorStop(0, rgba(rgb, 0.78 * strength));
    lineGrad.addColorStop(0.35, rgba(rgb, 0.36 * strength));
    lineGrad.addColorStop(1, rgba(rgb, 0));
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(point.x + backX * tailLen, point.y + backY * tailLen);
    ctx.stroke();

    // 尾部火星
    for (var i = 1; i <= 7; i++) {
      var f = i / 8;
      var jitter = Math.sin((t * 31 + i * 7.3) * 0.9) * f * 2.2;
      var sx = point.x + backX * tailLen * f + backY * jitter;
      var sy = point.y + backY * tailLen * f - backX * jitter;
      var size = (2.1 - f * 1.4) * strength;
      ctx.globalAlpha = (1 - f) * 0.56 * strength;
      ctx.drawImage(this.sprites[1], sx - size, sy - size, size * 2, size * 2);
    }
    ctx.globalAlpha = 1;

    // 弹头柔光与白亮核心
    var glow = 8 + strength * 4;
    ctx.globalAlpha = 0.9 * strength;
    ctx.drawImage(this.sprites[s.palette[0]], point.x - glow, point.y - glow, glow * 2, glow * 2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(255,249,234,0.96)";
    ctx.beginPath();
    ctx.arc(point.x, point.y, 1.65 + strength * 0.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  };

  FireworksEngine.prototype.burstPoint = function (spark, cx, cy, tt, out) {
    var e = Math.exp(-spark.drag * tt);
    var rho = (1 - e) / spark.drag;
    out.x = cx + spark.vx * rho;
    out.y = cy + spark.vy * rho + 0.5 * spark.gravity * tt * tt;
    return out;
  };

  FireworksEngine.prototype.drawBurst = function (s, tau, t) {
    var ctx = this.ctx;
    var cx = s.x1;
    var cy = s.y1;
    var intensity = s.intensity;
    var minTau = 0.18;
    if (tau < minTau) {
      var ff = 1 - tau / minTau;
      var fr = s.flashSize * (0.78 + (1 - ff) * 0.35);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = Math.min(1, 0.58 * ff * ff * intensity);
      ctx.drawImage(this.sprites[s.flashColor], cx - fr, cy - fr, fr * 2, fr * 2);
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    var sparks = s.sparks;
    var n = sparks.length;
    var trailDt = s.style === "willow" ? 0.055 : 0.036;
    var cur = this.burstCur;
    var prev = this.burstPrev;

    // 拖尾
    ctx.lineCap = "round";
    for (var p = 0; p < s.palette.length; p++) {
      var ci = s.palette[p];
      var any = false;
      ctx.beginPath();
      for (var i = 0; i < n; i++) {
        var spark = sparks[i];
        if (spark.color !== ci) continue;
        var tt = tau - spark.delay;
        if (tt <= trailDt || tt >= spark.life) continue;
        var fadeEarly = clamp(tt / 0.035, 0, 1);
        if (fadeEarly < 0.2) continue;
        this.burstPoint(spark, cx, cy, tt, cur);
        this.burstPoint(spark, cx, cy, tt - trailDt, prev);
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(cur.x, cur.y);
        any = true;
      }
      if (any) {
        ctx.strokeStyle = rgba(COLORS[ci], 0.33 * intensity);
        ctx.lineWidth = s.style === "willow" ? 1.25 : 1.05;
        ctx.stroke();
      }
    }

    // 柔光晕
    for (var j = 0; j < n; j++) {
      var sp = sparks[j];
      var lifeT = tau - sp.delay;
      if (lifeT < 0 || lifeT >= sp.life) continue;
      this.burstPoint(sp, cx, cy, lifeT, cur);
      var lp = lifeT / sp.life;
      var alpha = Math.pow(1 - lp, 1.32) * intensity * Math.min(1, lifeT / 0.025);
      if (sp.sparkle) {
        var flick = Math.pow(0.5 + 0.5 * Math.sin(lifeT * 49 + sp.phase), 2);
        alpha *= 0.55 + 0.45 * flick;
      }
      var sizeFade = 1 - 0.25 * lp;
      var glow = sp.glow * sizeFade;
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.drawImage(this.sprites[sp.color], cur.x - glow, cur.y - glow, glow * 2, glow * 2);
    }
    ctx.globalAlpha = 1;

    // 亮芯
    for (var q = 0; q < s.palette.length; q++) {
      var cidx = s.palette[q];
      ctx.fillStyle = rgba(COLORS[cidx], 0.95);
      for (var k = 0; k < n; k++) {
        var sk = sparks[k];
        if (sk.color !== cidx) continue;
        var lt = tau - sk.delay;
        if (lt < 0 || lt >= sk.life) continue;
        this.burstPoint(sk, cx, cy, lt, cur);
        var lp2 = lt / sk.life;
        var aa = Math.pow(1 - lp2, 1.25) * intensity * Math.min(1, lt / 0.022);
        if (sk.sparkle) {
          aa *= 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(lt * 49 + sk.phase), 2);
        }
        var cr = sk.core * (1 - 0.25 * lp2);
        ctx.globalAlpha = Math.min(1, aa);
        ctx.fillRect(cur.x - cr, cur.y - cr, cr * 2, cr * 2);
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    void t;
  };

  FireworksEngine.prototype.spawnClickBurst = function (x, y) {
    var w = this.w;
    var h = this.h;
    var narrow = w < 600;
    var now = this.currentTime;
    var rnd = Math.random;
    var pals = [P.gold, P.aqua, P.rose, P.coral, P.violet, P.mixed];
    var pal = pals[Math.floor(rnd() * pals.length)];
    var shell = this.makeShell({
      launch: now,
      flight: 0,
      x1: x,
      y1: y,
      palette: pal,
      count: narrow ? 74 : 112,
      spread: (narrow ? 222 : 282) * (0.9 + rnd() * 0.2),
      drag: 2.05 + rnd() * 0.25,
      gravity: 27 + rnd() * 8,
      life: 1.65 + rnd() * 0.32,
      style: rnd() < 0.22 ? "ring" : rnd() < 0.18 ? "chrys" : "peony",
      coreMin: 0.9,
      coreMax: 1.85,
      glowMin: 2.7,
      glowMax: 5.7,
      sparkle: 0.16,
      intensity: 0.95,
      sizeScale: 0.98,
      flashSize: narrow ? 76 : 102,
    });
    shell.burst = now;
    shell.launch = now;
    shell.isClick = true;
    this.dynamicShells.push(shell);
    if (this.dynamicShells.length > 14) this.dynamicShells.shift();
    void h;
    return shell;
  };

  FireworksEngine.prototype.clearDynamic = function () {
    this.dynamicShells = [];
  };

  FireworksEngine.prototype.render = function (t) {
    if (!this.w || !this.h) return;
    this.currentTime = t;
    var ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);

    // 清理已经熄灭的点击烟花
    if (this.dynamicShells.length) {
      this.dynamicShells = this.dynamicShells.filter(function (s) {
        return t < s.burst + s.maxLife + 0.25;
      });
    }

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    var lists = [this.shells, this.dynamicShells];
    for (var li = 0; li < lists.length; li++) {
      var list = lists[li];
      for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (t < s.launch) continue;
        if (s.flight > 0 && t < s.burst) {
          this.drawRocket(s, t);
          continue;
        }
        var tau = t - s.burst;
        if (tau >= 0 && tau <= s.maxLife + 0.22) {
          this.drawBurst(s, tau, t);
        }
      }
    }

    ctx.restore();
    ctx.globalAlpha = 1;
    this.drawTitle(t);
  };

  window.NYFireworks = FireworksEngine;
  window.NY_COLORS = COLORS;
})();
