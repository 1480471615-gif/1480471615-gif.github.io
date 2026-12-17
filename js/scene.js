/* 夜景底图：星空、月牙、远山、城市剪影与水面倒影。
   只在初次加载与窗口尺寸变化时重绘，不参与逐帧动画。 */
(function () {
  "use strict";

  var TAU = Math.PI * 2;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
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

  function rgba(rgb, alpha) {
    return "rgba(" + rgb + "," + alpha + ")";
  }

  function drawStars(ctx, w, h, horizon, rnd) {
    var count = Math.round(clamp((w * h) / 6200, 70, 280));
    ctx.save();
    for (var i = 0; i < count; i++) {
      var x = rnd() * w;
      var y = 8 + Math.pow(rnd(), 1.22) * horizon * 0.76;
      var big = rnd() < 0.075;
      var r = big ? 1.0 + rnd() * 1.25 : 0.32 + rnd() * 0.82;
      var alpha = clamp(0.18 + rnd() * 0.62 - (y / horizon) * 0.2, 0.06, 0.78);
      var warm = rnd() < 0.22;
      ctx.fillStyle = warm ? rgba("255,228,194", alpha) : rgba("203,223,255", alpha);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();

      if (big) {
        var len = 3.5 + rnd() * 5;
        ctx.strokeStyle = rgba("216,233,255", alpha * 0.34);
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(x - len, y);
        ctx.lineTo(x + len, y);
        ctx.moveTo(x, y - len);
        ctx.lineTo(x, y + len);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawMoon(ctx, w, h, horizon) {
    var r = clamp(Math.min(w, h) * 0.036, 20, 43);
    var cx = w * (w < 600 ? 0.81 : 0.82);
    var cy = clamp(h * 0.16, 84, 180);

    var haloR = r * 6.6;
    var halo = ctx.createRadialGradient(cx, cy, r * 0.45, cx, cy, haloR);
    halo.addColorStop(0, "rgba(255,220,169,0.15)");
    halo.addColorStop(0.35, "rgba(255,203,142,0.065)");
    halo.addColorStop(1, "rgba(255,196,130,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(cx - haloR, cy - haloR, haloR * 2, haloR * 2);

    ctx.save();
    ctx.fillStyle = "rgba(249,235,207,0.96)";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();

    // 用透明镂空切出一弯月牙，让后面的夜空自然透出来
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(cx + r * 0.41, cy - r * 0.17, r * 0.96, 0, TAU);
    ctx.fill();
    ctx.restore();

    var rim = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    rim.addColorStop(0, "rgba(255,236,196,0)");
    rim.addColorStop(0.6, "rgba(255,236,196,0.22)");
    rim.addColorStop(1, "rgba(255,236,196,0.05)");
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.5, 0, TAU);
    ctx.stroke();

    // 月牙旁的伴星
    var starX = cx - r * 2.1;
    var starY = cy - r * 0.55;
    ctx.fillStyle = "rgba(255,240,212,0.82)";
    ctx.beginPath();
    ctx.arc(starX, starY, 1.3, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,232,195,0.32)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(starX - 5, starY);
    ctx.lineTo(starX + 5, starY);
    ctx.moveTo(starX, starY - 5);
    ctx.lineTo(starX, starY + 5);
    ctx.stroke();

    // 让地平线参数参与避免未使用告警
    void horizon;
  }

  function drawHaze(ctx, w, horizon) {
    ctx.save();
    ctx.translate(w * 0.5, horizon - 5);
    ctx.scale(1, 0.27);
    var grad = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.64);
    grad.addColorStop(0, "rgba(94,145,169,0.2)");
    grad.addColorStop(0.38, "rgba(66,96,143,0.09)");
    grad.addColorStop(1, "rgba(50,80,130,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.64, 0, TAU);
    ctx.fill();
    ctx.restore();

    var warm = ctx.createLinearGradient(0, horizon - 120, 0, horizon + 12);
    warm.addColorStop(0, "rgba(255,172,98,0)");
    warm.addColorStop(0.72, "rgba(255,172,98,0.07)");
    warm.addColorStop(1, "rgba(255,172,98,0.02)");
    ctx.fillStyle = warm;
    ctx.fillRect(0, horizon - 120, w, 132);
  }

  function drawRidge(ctx, w, horizon, baseY, amp, color, freq, phase) {
    ctx.beginPath();
    ctx.moveTo(0, horizon + 8);
    var step = w < 600 ? 5 : 7;
    for (var x = 0; x <= w + step; x += step) {
      var u = x / w;
      var n =
        Math.sin(u * freq + phase) * 0.52 +
        Math.sin(u * freq * 2.27 + phase * 1.78) * 0.25 +
        Math.sin(u * freq * 5.13 + phase * 0.64) * 0.13 +
        Math.sin(u * freq * 9.4 + phase * 2.31) * 0.06;
      var wave = clamp(n * 0.5 + 0.5, 0, 1);
      ctx.lineTo(x, baseY - amp * (wave * 0.86 + 0.06));
    }
    ctx.lineTo(w + step, horizon + 8);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function drawMountains(ctx, w, h, horizon) {
    var amp = clamp(h * 0.115, 32, 108);
    drawRidge(ctx, w, horizon, horizon - amp * 0.28, amp * 0.43, "rgba(12,27,49,0.86)", 5.7, 0.6);
    drawRidge(ctx, w, horizon, horizon - amp * 0.03, amp * 0.3, "rgba(8,19,37,0.96)", 8.5, 2.4);
  }

  function drawFarSkyline(ctx, w, horizon, unit, rnd) {
    var x = -10;
    while (x < w + 12) {
      var bw = (w < 600 ? 8 : 11) + rnd() * (w < 600 ? 13 : 22);
      var bh = unit * (0.22 + rnd() * 0.62);
      ctx.fillStyle = "rgba(10,23,44,0.94)";
      ctx.fillRect(x, horizon - bh, bw, bh + 4);

      if (rnd() < 0.24) {
        ctx.fillRect(x + bw * 0.24, horizon - bh - bh * 0.085, bw * 0.52, bh * 0.085 + 1);
      }
      if (rnd() < 0.12) {
        ctx.fillRect(x + bw * 0.5 - 0.6, horizon - bh - 7 - rnd() * 8, 1.2, 9 + rnd() * 8);
      }

      var cols = Math.max(1, Math.floor((bw - 5) / 6));
      var rows = Math.floor((bh - 5) / 8);
      for (var rr = 0; rr < rows; rr++) {
        for (var cc = 0; cc < cols; cc++) {
          if (rnd() < 0.14) {
            var a = 0.16 + rnd() * 0.28;
            ctx.fillStyle = rnd() < 0.84 ? rgba("255,211,148", a) : rgba("136,217,234", a);
            ctx.fillRect(x + 3 + cc * 6, horizon - bh + 4 + rr * 8, 1.9, 2.2);
          }
        }
      }
      x += bw + 2 + rnd() * (w < 600 ? 5 : 8);
    }
  }

  function drawNearBuilding(ctx, x, wBase, hBase, horizon, grad, rnd) {
    ctx.fillStyle = grad;
    ctx.fillRect(x, horizon - hBase, wBase, hBase + 2);
    ctx.fillStyle = "rgba(145,190,228,0.05)";
    ctx.fillRect(x, horizon - hBase, 1, hBase + 2);

    var roofRoll = rnd();
    if (roofRoll < 0.24) {
      ctx.fillStyle = grad;
      ctx.fillRect(x + wBase * 0.19, horizon - hBase - hBase * 0.085, wBase * 0.62, hBase * 0.09 + 1);
      ctx.fillStyle = "rgba(150,192,224,0.045)";
      ctx.fillRect(x + wBase * 0.19, horizon - hBase - hBase * 0.085, 1, hBase * 0.085);
    } else if (roofRoll < 0.39) {
      var antH = 7 + rnd() * Math.min(30, hBase * 0.24);
      ctx.strokeStyle = "rgba(13,30,52,0.98)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + wBase * 0.5, horizon - hBase);
      ctx.lineTo(x + wBase * 0.5, horizon - hBase - antH);
      ctx.stroke();
      ctx.save();
      ctx.shadowColor = "rgba(255,164,105,0.85)";
      ctx.shadowBlur = 6;
      ctx.fillStyle = "rgba(255,187,128,0.9)";
      ctx.beginPath();
      ctx.arc(x + wBase * 0.5, horizon - hBase - antH, 1.2, 0, TAU);
      ctx.fill();
      ctx.restore();
    } else if (roofRoll < 0.5) {
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x, horizon - hBase + 1);
      ctx.lineTo(x + wBase * 0.24, horizon - hBase - hBase * 0.09);
      ctx.lineTo(x + wBase * 0.76, horizon - hBase - hBase * 0.09);
      ctx.lineTo(x + wBase, horizon - hBase + 1);
      ctx.closePath();
      ctx.fill();
    }

    var cols = Math.max(2, Math.floor((wBase - 5) / 6.2));
    var gapX = (wBase - 5) / cols;
    var rows = Math.floor((hBase - 9) / 8.2);
    var darkCol = [];
    for (var c = 0; c < cols; c++) {
      darkCol.push(rnd() < 0.2);
    }

    for (var row = 0; row < rows; row++) {
      for (var col = 0; col < cols; col++) {
        if (!darkCol[col] && rnd() < 0.22) {
          var warm = rnd() < 0.9;
          var alpha = 0.25 + rnd() * 0.52;
          ctx.fillStyle = warm ? rgba("255,211,143", alpha) : rgba("132,220,235", alpha);
          ctx.fillRect(
            x + 3.2 + col * gapX,
            horizon - hBase + 5 + row * 8.2,
            Math.min(2.5, gapX * 0.44),
            3.2
          );
        }
      }
    }
  }

  function drawFerrisWheel(ctx, cx, baseY, radius, glints, rnd) {
    var cy = baseY - radius * 1.16 - 3;

    ctx.save();
    ctx.strokeStyle = "rgba(7,17,32,0.98)";
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - radius * 0.52, baseY);
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + radius * 0.52, baseY);
    ctx.stroke();

    ctx.strokeStyle = "rgba(255,206,139,0.26)";
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = "rgba(165,196,224,0.13)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.78, 0, TAU);
    ctx.stroke();

    var spokes = 12;
    ctx.strokeStyle = "rgba(183,206,229,0.16)";
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    for (var s = 0; s < spokes; s++) {
      var sa = (s / spokes) * TAU + 0.16;
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(sa) * radius, cy + Math.sin(sa) * radius);
    }
    ctx.stroke();
    ctx.restore();

    var cabins = 14;
    var tints = ["255,213,148", "255,133,148", "118,226,218"];
    for (var k = 0; k < cabins; k++) {
      var ang = (k / cabins) * TAU + 0.12;
      var lx = cx + Math.cos(ang) * radius;
      var ly = cy + Math.sin(ang) * radius;
      var color = tints[k % tints.length];
      ctx.save();
      ctx.shadowColor = rgba(color, 0.85);
      ctx.shadowBlur = k % 3 === 1 ? 8 : 5;
      ctx.fillStyle = rgba(color, 0.84);
      ctx.beginPath();
      ctx.arc(lx, ly, 1.65, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.shadowColor = "rgba(255,207,143,0.9)";
    ctx.shadowBlur = 9;
    ctx.fillStyle = "rgba(255,235,199,0.94)";
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2, 0, TAU);
    ctx.fill();
    ctx.restore();

    glints.push({ x: cx, rgb: "255,128,142", power: 0.65, width: 1.7 });
    glints.push({ x: cx + radius * 0.24, rgb: "255,207,139", power: 0.72, width: 1.6 });
    glints.push({ x: cx - radius * 0.2, rgb: "118,226,218", power: 0.48, width: 1.3 });
    void rnd;
  }

  function drawPagoda(ctx, cx, baseY, totalW, totalH, glints) {
    var tiers = 5;
    var unitH = totalH / (tiers + 0.75);
    var roofH = unitH * 0.48;
    var y = baseY;
    var bw = totalW * 0.62;
    var bodyGrad = ctx.createLinearGradient(cx - totalW * 0.4, 0, cx + totalW * 0.4, 0);
    bodyGrad.addColorStop(0, "#071225");
    bodyGrad.addColorStop(0.5, "#0c1e36");
    bodyGrad.addColorStop(1, "#061021");

    for (var i = 0; i < tiers; i++) {
      var bodyH = unitH * (i === 0 ? 0.65 : 0.52);
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(cx - bw / 2, y - bodyH, bw, bodyH + 1);

      ctx.save();
      ctx.shadowColor = "rgba(255,181,104,0.82)";
      ctx.shadowBlur = 7;
      ctx.fillStyle = "rgba(255,212,146,0.86)";
      var winW = Math.max(2, bw * 0.075);
      var winH = Math.max(3, bodyH * 0.3);
      ctx.fillRect(cx - bw * 0.13, y - bodyH * 0.66, winW, winH);
      if (i < 2) {
        ctx.fillRect(cx + bw * 0.06, y - bodyH * 0.66, winW, winH);
      }
      ctx.restore();

      var eaveW = bw / 2 + totalW * (0.18 - i * 0.012);
      var roofY = y - bodyH;
      ctx.beginPath();
      ctx.moveTo(cx - eaveW - 2, roofY - 3.5);
      ctx.quadraticCurveTo(cx - eaveW * 0.68, roofY + 2.5, cx - eaveW * 0.48, roofY + 0.5);
      ctx.lineTo(cx - bw * 0.36, roofY - roofH);
      ctx.lineTo(cx + bw * 0.36, roofY - roofH);
      ctx.lineTo(cx + eaveW * 0.48, roofY + 0.5);
      ctx.quadraticCurveTo(cx + eaveW * 0.68, roofY + 2.5, cx + eaveW + 2, roofY - 3.5);
      ctx.closePath();
      ctx.fillStyle = "#061124";
      ctx.fill();

      ctx.strokeStyle = "rgba(255,205,135,0.36)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - eaveW - 1, roofY - 3);
      ctx.quadraticCurveTo(cx - eaveW * 0.55, roofY + 2.1, cx, roofY + 0.4);
      ctx.quadraticCurveTo(cx + eaveW * 0.55, roofY + 2.1, cx + eaveW + 1, roofY - 3);
      ctx.stroke();

      ctx.save();
      ctx.shadowColor = "rgba(255,176,97,0.85)";
      ctx.shadowBlur = 5;
      ctx.fillStyle = "rgba(255,202,130,0.86)";
      ctx.beginPath();
      ctx.arc(cx - eaveW - 1, roofY - 3.2, 1.25, 0, TAU);
      ctx.arc(cx + eaveW + 1, roofY - 3.2, 1.25, 0, TAU);
      ctx.fill();
      ctx.restore();

      y = roofY - roofH + 0.8;
      bw *= 0.82;
    }

    // 塔刹
    ctx.strokeStyle = "rgba(255,210,144,0.68)";
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx, y + 2);
    ctx.lineTo(cx, baseY - totalH);
    ctx.stroke();
    ctx.save();
    ctx.shadowColor = "rgba(255,191,113,0.95)";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "rgba(255,229,184,0.95)";
    ctx.beginPath();
    ctx.arc(cx, baseY - totalH, 2.1, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "rgba(255,208,140,0.7)";
    ctx.beginPath();
    ctx.arc(cx, baseY - totalH + 7, 1.5, 0, TAU);
    ctx.arc(cx, baseY - totalH + 13, 2.1, 0, TAU);
    ctx.fill();
    ctx.lineCap = "butt";

    glints.push({ x: cx, rgb: "255,202,130", power: 0.92, width: 2 });
    glints.push({ x: cx - totalW * 0.2, rgb: "255,163,112", power: 0.5, width: 1.5 });
  }

  function drawClusterTower(ctx, cx, baseY, tw, th, glints, rnd) {
    var x = cx - tw / 2;
    var top = baseY - th;
    var grad = ctx.createLinearGradient(x, top, x + tw, baseY);
    grad.addColorStop(0, "#0e223c");
    grad.addColorStop(0.5, "#0a192e");
    grad.addColorStop(1, "#050d1b");

    ctx.fillStyle = grad;
    ctx.fillRect(x, baseY - th * 0.8, tw, th * 0.8 + 2);
    ctx.fillRect(x + tw * 0.1, baseY - th * 0.91, tw * 0.8, th * 0.12);
    ctx.fillRect(x + tw * 0.23, baseY - th * 0.985, tw * 0.54, th * 0.085);

    ctx.fillStyle = "rgba(150,193,227,0.075)";
    ctx.fillRect(x, baseY - th * 0.8, 1.2, th * 0.8);
    ctx.fillRect(x + tw * 0.1, baseY - th * 0.91, 1, th * 0.12);

    ctx.strokeStyle = "rgba(255,211,146,0.2)";
    ctx.lineWidth = 0.8;
    for (var k = 1; k <= 8; k++) {
      var fy = baseY - th * 0.8 * (k / 9);
      ctx.beginPath();
      ctx.moveTo(x + 3, fy);
      ctx.lineTo(x + tw - 3, fy);
      ctx.stroke();
    }

    ctx.strokeStyle = "rgba(255,214,151,0.48)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(cx, baseY - th * 0.985);
    ctx.lineTo(cx, baseY - th - 8);
    ctx.stroke();
    ctx.save();
    ctx.shadowColor = "rgba(255,176,107,0.9)";
    ctx.shadowBlur = 8;
    ctx.fillStyle = "rgba(255,227,184,0.94)";
    ctx.beginPath();
    ctx.arc(cx, baseY - th - 8, 1.6, 0, TAU);
    ctx.fill();
    ctx.restore();

    var cols = 3;
    var colW = (tw - 8) / cols;
    for (var r = 0; r < 17; r++) {
      for (var c = 0; c < cols; c++) {
        if (rnd() < 0.34) {
          var alpha = 0.22 + rnd() * 0.48;
          ctx.fillStyle = rnd() < 0.8 ? rgba("255,213,150", alpha) : rgba("137,220,236", alpha);
          ctx.fillRect(x + 4 + c * colW, baseY - th * 0.77 + r * (th * 0.043), 2.2, 3.1);
        }
      }
    }

    glints.push({ x: cx, rgb: "255,207,138", power: 0.86, width: 2 });
    glints.push({ x: cx - tw * 0.2, rgb: "255,180,118", power: 0.45, width: 1.4 });
  }

  function drawTvTower(ctx, cx, baseY, totalH, glints) {
    var bodyH = totalH * 0.8;
    var baseW = clamp(totalH * 0.11, 16, 24);
    var neckW = clamp(totalH * 0.016, 2.6, 4.2);
    var left = [];
    var right = [];
    var steps = 24;

    for (var i = 0; i <= steps; i++) {
      var f = i / steps;
      var half;
      if (f < 0.62) {
        var u = f / 0.62;
        var e = u * u * (3 - 2 * u);
        half = baseW * (1 - e) + neckW * e;
      } else if (f < 0.9) {
        var u2 = (f - 0.62) / 0.28;
        var flare = Math.pow(Math.sin(u2 * Math.PI), 1.5);
        half = neckW + baseW * 0.85 * flare;
      } else {
        half = baseW * 0.85 * (1 - ((f - 0.9) / 0.1) * 0.66);
      }
      var y = baseY - bodyH * f;
      left.push([cx - half, y]);
      right.push([cx + half, y]);
    }

    var grad = ctx.createLinearGradient(cx - baseW, baseY - bodyH, cx + baseW, baseY);
    grad.addColorStop(0, "#0c1d35");
    grad.addColorStop(0.55, "#09172c");
    grad.addColorStop(1, "#050e1c");
    ctx.beginPath();
    ctx.moveTo(cx - baseW, baseY + 1);
    for (var l = 0; l < left.length; l++) ctx.lineTo(left[l][0], left[l][1]);
    for (var r = right.length - 1; r >= 0; r--) ctx.lineTo(right[r][0], right[r][1]);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // 塔身交叉网格
    ctx.strokeStyle = "rgba(255,211,146,0.24)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (var j = 1; j < 12; j += 2) {
      ctx.moveTo(left[j][0], left[j][1]);
      ctx.lineTo(right[j + 2][0], right[j + 2][1]);
      ctx.moveTo(right[j][0], right[j][1]);
      ctx.lineTo(left[j + 2][0], left[j + 2][1]);
    }
    ctx.stroke();

    // 观光层
    var deckY = baseY - bodyH * 0.84;
    var deckW = baseW * 1.36;
    var deckH = clamp(totalH * 0.034, 5.5, 8);
    ctx.fillStyle = "#0d2039";
    ctx.beginPath();
    ctx.roundRect
      ? ctx.roundRect(cx - deckW, deckY - deckH / 2, deckW * 2, deckH, deckH / 2)
      : ctx.rect(cx - deckW, deckY - deckH / 2, deckW * 2, deckH);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,211,146,0.46)";
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.save();
    ctx.shadowColor = "rgba(255,188,111,0.8)";
    ctx.shadowBlur = 6;
    ctx.fillStyle = "rgba(255,219,163,0.86)";
    for (var d = -4; d <= 4; d++) {
      ctx.fillRect(cx + d * deckW * 0.2 - 0.8, deckY - 1, 1.6, 1.7);
    }
    ctx.restore();

    // 天线与塔尖
    ctx.strokeStyle = "rgba(255,214,150,0.64)";
    ctx.lineWidth = 1.45;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx, left[steps][1] + 1);
    ctx.lineTo(cx, baseY - totalH);
    ctx.stroke();
    ctx.lineCap = "butt";

    var topY = baseY - totalH;
    var beacon = ctx.createRadialGradient(cx, topY, 0, cx, topY, 13);
    beacon.addColorStop(0, "rgba(255,231,187,0.95)");
    beacon.addColorStop(0.22, "rgba(255,177,105,0.55)");
    beacon.addColorStop(1, "rgba(255,150,97,0)");
    ctx.fillStyle = beacon;
    ctx.beginPath();
    ctx.arc(cx, topY, 13, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(255,239,204,0.98)";
    ctx.beginPath();
    ctx.arc(cx, topY, 1.9, 0, TAU);
    ctx.fill();

    glints.push({ x: cx, rgb: "255,205,138", power: 0.95, width: 2.1 });
    glints.push({ x: cx, rgb: "255,141,112", power: 0.55, width: 1.4 });
  }

  function drawWater(ctx, w, h, horizon, glints, rnd) {
    var waterH = h - horizon;

    var waterGrad = ctx.createLinearGradient(0, horizon, 0, h);
    waterGrad.addColorStop(0, "#0a1a2f");
    waterGrad.addColorStop(0.16, "#071427");
    waterGrad.addColorStop(0.56, "#040c1c");
    waterGrad.addColorStop(1, "#02060f");
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, horizon, w, waterH + 1);

    // 水面倒映的地平线暖光
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.translate(w * 0.5, horizon + waterH * 0.25);
    ctx.scale(1, 0.27);
    var glow = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.55);
    glow.addColorStop(0, "rgba(255,170,98,0.1)");
    glow.addColorStop(0.45, "rgba(121,123,166,0.05)");
    glow.addColorStop(1, "rgba(80,104,150,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.55, 0, TAU);
    ctx.fill();
    ctx.restore();

    // 城市灯火被水波打碎的倒影
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    var reflectionGlints = glints.slice();
    reflectionGlints.push({ x: w * 0.82, rgb: "246,230,194", power: 0.36, width: 2.6 });
    for (var g = 0; g < reflectionGlints.length; g++) {
      var glint = reflectionGlints[g];
      var isMoon = glint.rgb === "246,230,194";
      var len = isMoon
        ? clamp(waterH * (0.38 + rnd() * 0.22), 26, 86)
        : clamp(waterH * (0.18 + rnd() * 0.5) * (0.7 + glint.power * 0.35), 12, waterH * 0.86);
      var y0 = horizon + 3 + rnd() * 7;
      var columnW = clamp(glint.width * 2.3, 2.2, 6.5);
      var colGrad = ctx.createLinearGradient(0, y0, 0, y0 + len);
      colGrad.addColorStop(0, rgba(glint.rgb, (isMoon ? 0.08 : 0.16) * glint.power));
      colGrad.addColorStop(0.45, rgba(glint.rgb, 0.065 * glint.power));
      colGrad.addColorStop(1, rgba(glint.rgb, 0));
      ctx.fillStyle = colGrad;
      ctx.fillRect(glint.x - columnW / 2, y0, columnW, len);

      var dashes = Math.max(4, Math.floor(len / 4.8));
      for (var d = 0; d < dashes; d++) {
        var fy = (d + 0.45) / dashes;
        var yy = y0 + fy * len;
        var spread = 1 + fy * 5.5;
        var dx = Math.sin(yy * 0.19 + glint.x * 0.027 + d * 1.7) * spread + (rnd() - 0.5) * 2.4;
        var dashW = glint.width * (0.68 + fy * 2.9) * (0.72 + rnd() * 0.42);
        var a = glint.power * 0.42 * Math.pow(1 - fy, 1.3) * (0.52 + rnd() * 0.58);
        ctx.fillStyle = rgba(glint.rgb, a);
        ctx.fillRect(glint.x + dx - dashW / 2, yy, dashW, 1 + fy * 1.15);
      }
    }
    ctx.restore();

    // 细碎的水波
    var ripples = Math.round(clamp(waterH * 0.45, 24, 70));
    ctx.save();
    ctx.lineWidth = 0.75;
    for (var i = 0; i < ripples; i++) {
      var rx = rnd() * w;
      var ry = horizon + 6 + rnd() * (waterH - 10);
      var lenR = (8 + rnd() * 52) * (0.5 + (ry - horizon) / waterH);
      var alphaR = 0.026 + rnd() * 0.047;
      ctx.strokeStyle = rgba("186,215,241", alphaR);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.quadraticCurveTo(rx + lenR * 0.5, ry + (rnd() - 0.5) * 2.2, rx + lenR, ry + (rnd() - 0.5) * 1.6);
      ctx.stroke();
    }
    ctx.restore();

    // 水面向下渐暗，托住页脚和散场文案
    var depth = ctx.createLinearGradient(0, horizon + waterH * 0.22, 0, h);
    depth.addColorStop(0, "rgba(2,6,15,0)");
    depth.addColorStop(0.65, "rgba(2,6,15,0.46)");
    depth.addColorStop(1, "rgba(2,6,15,0.93)");
    ctx.fillStyle = depth;
    ctx.fillRect(0, horizon + waterH * 0.22, w, waterH * 0.78 + 1);

    // 水天交界的一线灯火
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    var line = ctx.createLinearGradient(0, 0, w, 0);
    line.addColorStop(0, "rgba(255,209,142,0)");
    line.addColorStop(0.28, "rgba(255,209,142,0.2)");
    line.addColorStop(0.55, "rgba(255,222,169,0.38)");
    line.addColorStop(0.82, "rgba(255,196,132,0.2)");
    line.addColorStop(1, "rgba(255,209,142,0)");
    ctx.fillStyle = line;
    ctx.fillRect(0, horizon - 0.5, w, 1.15);
    ctx.restore();
  }

  function NightScene(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.w = 0;
    this.h = 0;
    this.dpr = 0;
  }

  NightScene.prototype.resize = function (w, h, dpr) {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.render();
  };

  NightScene.prototype.render = function () {
    var ctx = this.ctx;
    var w = this.w;
    var h = this.h;
    if (!w || !h) return;

    ctx.clearRect(0, 0, w, h);

    var horizon = Math.round(h * 0.8);
    var rnd = mulberry32(20270101);
    var unit = clamp(Math.min(h * 0.125, w * 0.22), 54, 118);

    // 天空
    drawStars(ctx, w, h, horizon, rnd);
    drawMoon(ctx, w, h, horizon);
    drawHaze(ctx, w, horizon);
    drawMountains(ctx, w, h, horizon);

    // 远处的天际线
    drawFarSkyline(ctx, w, horizon, unit, rnd);

    var glints = [];
    var skylineGrad = ctx.createLinearGradient(0, horizon - unit * 1.5, 0, horizon);
    skylineGrad.addColorStop(0, "#0d2038");
    skylineGrad.addColorStop(0.55, "#081428");
    skylineGrad.addColorStop(1, "#050b18");

    // 近景楼群
    var bx = -14;
    while (bx < w + 16) {
      var bw = clamp((w < 600 ? 18 : 25) + rnd() * (w < 600 ? 18 : 34), 18, 64);
      var bh = unit * (0.42 + rnd() * 0.85);
      drawNearBuilding(ctx, bx, bw, bh, horizon, skylineGrad, rnd);
      if (rnd() < 0.58) {
        var warm = rnd() < 0.88;
        glints.push({
          x: bx + bw * (0.25 + rnd() * 0.5),
          rgb: warm ? "255,205,137" : "132,220,235",
          power: clamp(bh / (unit * 1.25), 0.32, 0.9),
          width: clamp(bw * 0.065, 1.2, 2.2),
        });
      }
      bx += bw + (rnd() < 0.27 ? 5 + rnd() * 12 : rnd() * 3);
    }

    // 地标一：城市中轴旁的高塔
    var clusterX = w * (w < 600 ? 0.57 : 0.58);
    var clusterW = clamp(w * 0.044, 32, 68);
    var clusterH = clamp(h * 0.19, 96, 174);
    drawClusterTower(ctx, clusterX, horizon, clusterW, clusterH, glints, rnd);

    // 地标二：左侧摩天轮
    var wheelR = clamp(Math.min(w, h) * (w < 600 ? 0.09 : 0.062), 26, 62);
    var wheelX = w * (w < 600 ? 0.135 : 0.125);
    drawFerrisWheel(ctx, wheelX, horizon, wheelR, glints, rnd);

    // 地标三：现代观光塔
    var tvX = w * (w < 600 ? 0.735 : 0.75);
    var tvH = clamp(h * 0.195, 112, 186);
    drawTvTower(ctx, tvX, horizon, tvH, glints);

    // 地标四：右侧古塔
    var pagodaX = w * (w < 600 ? 0.885 : 0.885);
    var pagodaW = clamp(w * 0.085, 58, 100);
    var pagodaH = clamp(h * 0.18, 104, 172);
    drawPagoda(ctx, pagodaX, horizon, pagodaW, pagodaH, glints);

    // 地平线薄雾
    var fog = ctx.createLinearGradient(0, horizon - unit * 0.25, 0, horizon + 2);
    fog.addColorStop(0, "rgba(22,44,73,0)");
    fog.addColorStop(1, "rgba(31,54,84,0.32)");
    ctx.fillStyle = fog;
    ctx.fillRect(0, horizon - unit * 0.25, w, unit * 0.25 + 2);

    // 水面
    drawWater(ctx, w, h, horizon, glints, rnd);
  };

  window.NYScene = {
    create: function (canvas) {
      return new NightScene(canvas);
    },
  };
})();
