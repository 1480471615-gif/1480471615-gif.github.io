/* 页面总控：时钟、界面状态、音效触发与交互。 */
(function () {
  "use strict";

  var TL = window.NY_TIMELINE;
  var TAU = Math.PI * 2;
  var query = new URLSearchParams(window.location.search);
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var experience = document.getElementById("experience");
  var sceneCanvas = document.getElementById("scene");
  var fxCanvas = document.getElementById("fx");
  var soundToggle = document.getElementById("soundToggle");
  var soundLabel = document.getElementById("soundLabel");
  var replayButton = document.getElementById("replayButton");
  var replayCta = document.getElementById("replayCta");
  var countdownSection = document.getElementById("countdown");
  var countdownDial = document.getElementById("countdownDial");
  var countdownNumber = document.getElementById("countdownNumber");
  var numberWrap = document.getElementById("numberWrap");
  var dialProgress = document.getElementById("dialProgress");
  var dialBead = document.getElementById("dialBead");
  var countdownLabel = document.getElementById("countdownLabel");
  var countdownUnit = document.getElementById("countdownUnit");
  var finale = document.getElementById("finale");
  var finaleTop = document.getElementById("finaleTop");
  var finaleBottom = document.getElementById("finaleBottom");
  var endcard = document.getElementById("endcard");
  var flashEl = document.getElementById("flash");
  var liveRegion = document.getElementById("liveRegion");

  var scene = window.NYScene.create(sceneCanvas);
  var engine = new window.NYFireworks(fxCanvas);
  var audio = new window.NYAudio();

  var clock = {
    paused: false,
  };
  var lastFrameNow = performance.now();
  var currentTime = 0;
  var currentStage = "";
  var currentTickKey = "";
  var lastAudioTime = 0;
  var lastRingOffset = -1;
  var lastEndVisible = null;
  var audioEvents = [];
  var resizeTimer = 0;
  var booted = false;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function viewport() {
    return {
      w: Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1),
      h: Math.max(1, window.innerHeight || document.documentElement.clientHeight || 1),
      dpr: Math.min(window.devicePixelRatio || 1, 2),
    };
  }

  /* ---------------------------------------------------------------------
     时钟与舞台
     --------------------------------------------------------------------- */
  function stageAt(t) {
    if (t < TL.ZERO_TIME) return t < TL.FIRST_TICK ? "intro" : "countdown";
    if (t < TL.TITLE_START) return "zero";
    if (t < TL.DISSOLVE_START) return "finale";
    if (t < TL.ENDCARD_TIME) return "dissolve";
    return "end";
  }

  function tickInfoAt(t) {
    if (t < TL.FIRST_TICK) {
      return { key: "intro", value: 10, progress: 0, isZero: false };
    }
    if (t < TL.ZERO_TIME) {
      var idx = clamp(Math.floor((t - TL.FIRST_TICK) / TL.TICK_DURATION), 0, 9);
      var start = TL.FIRST_TICK + idx * TL.TICK_DURATION;
      return {
        key: "tick-" + idx,
        value: 10 - idx,
        progress: clamp((t - start) / TL.TICK_DURATION, 0, 1),
        isZero: false,
      };
    }
    var zeroDuration = Math.max(0.3, TL.TITLE_START - TL.ZERO_TIME - 0.06);
    return {
      key: "zero",
      value: 0,
      progress: clamp((t - TL.ZERO_TIME) / zeroDuration, 0, 1),
      isZero: true,
    };
  }

  function cancelTransientAnimations() {
    [numberWrap, countdownDial, flashEl].forEach(function (el) {
      if (el && el.getAnimations) {
        el.getAnimations().forEach(function (animation) {
          animation.cancel();
        });
      }
    });
  }

  function popNumber(isZero) {
    if (reduceMotion || !numberWrap.animate) return;
    numberWrap.getAnimations().forEach(function (a) {
      a.cancel();
    });
    var frames = isZero
      ? [
          { opacity: 0, transform: "scale(1.3)" },
          { opacity: 1, transform: "scale(1)" },
        ]
      : [
          { opacity: 0, transform: "scale(1.16)" },
          { opacity: 1, transform: "scale(1)" },
        ];
    numberWrap.animate(frames, {
      duration: isZero ? 980 : 660,
      easing: "cubic-bezier(.16,1,.3,1)",
    });
    countdownDial.animate(
      [{ transform: "scale(" + (isZero ? 1.065 : 1.024) + ")" }, { transform: "scale(1)" }],
      { duration: isZero ? 1050 : 720, easing: "cubic-bezier(.16,1,.3,1)" }
    );
  }

  function pulseScreenFlash() {
    if (reduceMotion || !flashEl.animate) return;
    flashEl.animate(
      [
        { opacity: 0 },
        { opacity: 0.72, offset: 0.14 },
        { opacity: 0 },
      ],
      { duration: 1050, easing: "ease-out" }
    );
  }

  function updateCountdown(t, animate) {
    var info = tickInfoAt(t);
    if (info.key !== currentTickKey) {
      currentTickKey = info.key;
      countdownNumber.textContent = String(info.value);
      countdownSection.classList.toggle("is-zero", info.isZero);
      if (info.isZero) {
        countdownLabel.textContent = "2027，新年快乐";
        countdownUnit.textContent = "";
      } else {
        countdownLabel.textContent = "距离 2027 还有";
        countdownUnit.textContent = "秒";
      }
      if (animate && info.key !== "intro") {
        popNumber(info.isZero);
      }
      if (animate) {
        if (info.isZero) liveRegion.textContent = "2027，新年快乐！";
        else if (info.key !== "intro") liveRegion.textContent = "倒计时 " + info.value + " 秒";
      }
    }

    var offset = info.progress * 100;
    if (Math.abs(offset - lastRingOffset) > 0.015) {
      lastRingOffset = offset;
      dialProgress.style.strokeDashoffset = offset.toFixed(2);
    }
    var deg = info.progress * 360;
    dialBead.setAttribute("transform", "rotate(" + deg.toFixed(2) + " 180 180)");
  }

  function updateFinale(t) {
    var beforeEnd = t < TL.ENDCARD_TIME;
    finale.classList.toggle("is-top", beforeEnd && t >= TL.TITLE_START + 1.15);
    finale.classList.toggle("is-formed", beforeEnd && t >= TL.TITLE_START + TL.TITLE_SETTLE);
    finale.classList.toggle("is-dissolving", beforeEnd && t >= TL.DISSOLVE_START);
  }

  function updateEndcard(t) {
    var visible = t >= TL.ENDCARD_TIME;
    if (visible === lastEndVisible) return;
    lastEndVisible = visible;
    endcard.classList.toggle("is-visible", visible);
    endcard.setAttribute("aria-hidden", visible ? "false" : "true");
  }

  function updateStage(t, animate) {
    var stage = stageAt(t);
    if (stage !== currentStage) {
      experience.dataset.stage = stage;
      currentStage = stage;
      if (animate && stage === "zero") {
        pulseScreenFlash();
      }
      if (animate && stage === "end") {
        liveRegion.textContent = "烟花已散场，愿新岁胜旧年。";
      }
    }
    updateCountdown(t, animate);
    updateFinale(t);
    updateEndcard(t);
  }

  function renderAt(t, animate) {
    engine.render(t);
    updateStage(t, animate);
  }

  /* ---------------------------------------------------------------------
     画布与文案定位
     --------------------------------------------------------------------- */
  function applyGeometry() {
    var geo = engine.titleGeo;
    if (!geo) return;
    finaleTop.style.top = geo.topCaptionY.toFixed(1) + "px";
    finaleBottom.style.top = geo.bottomCaptionY.toFixed(1) + "px";
  }

  function rebuildAudioSchedule() {
    var events = engine.getEvents().slice();
    for (var i = 0; i < 10; i++) {
      events.push({
        t: TL.FIRST_TICK + i * TL.TICK_DURATION,
        type: "tick",
        value: 10 - i,
      });
    }
    events.push({ t: TL.ZERO_TIME, type: "zero" });
    events.sort(function (a, b) {
      return a.t - b.t;
    });
    audioEvents = events;
  }

  function setupCanvas() {
    var vp = viewport();
    scene.resize(vp.w, vp.h, vp.dpr);
    engine.resize(vp.w, vp.h, vp.dpr);
    rebuildAudioSchedule();
    applyGeometry();
  }

  function onResize() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      setupCanvas();
    }, 110);
  }

  /* ---------------------------------------------------------------------
     声音
     --------------------------------------------------------------------- */
  function updateSoundUi() {
    var on = audio.enabled;
    soundToggle.classList.toggle("is-on", on);
    soundToggle.setAttribute("aria-pressed", on ? "true" : "false");
    soundToggle.setAttribute("aria-label", on ? "关闭音效" : "开启音效");
    soundToggle.title = (on ? "关闭音效" : "开启音效") + " (M)";
    soundLabel.textContent = "音效";
  }

  function toggleSound() {
    if (!audio.enabled) {
      audio.enable().then(function (ok) {
        if (!ok) {
          updateSoundUi();
          liveRegion.textContent = "当前浏览器无法开启音效。";
          return;
        }
        lastAudioTime = currentTime;
        updateSoundUi();
        audio.preview();
        liveRegion.textContent = "音效已开启。";
      });
    } else {
      audio.disable();
      updateSoundUi();
      liveRegion.textContent = "音效已关闭。";
    }
  }

  function triggerAudioEvent(event) {
    if (!audio.enabled) return;
    if (event.type === "tick") audio.tick(event.value, 0);
    else if (event.type === "zero") audio.zero(0);
    else if (event.type === "launch") audio.launch(event.power, 0, event.isTitle);
    else if (event.type === "burst") audio.burst(event.power, 0, event.isTitle);
  }

  function tickAudio(t) {
    if (!audio.enabled) {
      lastAudioTime = t;
      return;
    }
    if (t <= lastAudioTime) {
      lastAudioTime = t;
      return;
    }
    var delta = t - lastAudioTime;
    if (delta < 0.55) {
      for (var i = 0; i < audioEvents.length; i++) {
        var event = audioEvents[i];
        if (event.t > lastAudioTime && event.t <= t + 0.004) {
          triggerAudioEvent(event);
        }
      }
    }
    lastAudioTime = t;
  }

  /* ---------------------------------------------------------------------
     重播 / 跳转 / 暂停
     --------------------------------------------------------------------- */
  function resetTransientDom() {
    cancelTransientAnimations();
    flashEl.style.opacity = "0";
    countdownSection.classList.remove("is-zero");
    finale.classList.remove("is-top", "is-formed", "is-dissolving");
    endcard.classList.remove("is-visible");
    endcard.setAttribute("aria-hidden", "true");
    lastEndVisible = null;
    currentStage = "";
    currentTickKey = "";
    lastRingOffset = -1;
    engine.clearDynamic();
  }

  function setClock(t, paused) {
    clock.paused = !!paused;
    currentTime = t;
    lastFrameNow = performance.now();
    lastAudioTime = t;
  }

  function replay(options) {
    options = options || {};
    var at = options.at != null ? options.at : 0;
    resetTransientDom();
    setClock(at, false);
    renderAt(currentTime, false);
    if (audio.enabled) audio.preview();
  }

  function replayFromUser() {
    if (document.activeElement === replayCta) replayCta.blur();
    replay();
    liveRegion.textContent = "倒计时重新开始。";
  }

  function seek(seconds) {
    var t = Number(seconds);
    if (!isFinite(t) || t < 0) t = 0;
    resetTransientDom();
    setClock(t, clock.paused);
    renderAt(currentTime, false);
  }

  function pause() {
    if (clock.paused) return;
    clock.paused = true;
  }

  function resume() {
    if (!clock.paused) return;
    clock.paused = false;
    lastFrameNow = performance.now();
    lastAudioTime = currentTime;
  }

  /* ---------------------------------------------------------------------
     交互
     --------------------------------------------------------------------- */
  function handlePointerDown(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (clock.paused) return;
    var vp = viewport();
    var x = clamp(event.clientX, 26, vp.w - 26);
    var horizon = vp.h * TL.HORIZON_RATIO;
    var y = clamp(event.clientY, Math.max(86, vp.h * 0.1), horizon - 46);
    engine.currentTime = currentTime;
    engine.spawnClickBurst(x, y);
    if (audio.enabled) audio.burst(0.56, 0, false);
  }

  function handleKeyDown(event) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    var tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : "";
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    var key = event.key ? event.key.toLowerCase() : "";
    if (key === "r") {
      event.preventDefault();
      replayFromUser();
    } else if (key === "m") {
      event.preventDefault();
      toggleSound();
    }
  }

  function handleVisibility() {
    if (!document.hidden) return;
    // 标签页回来时由同一套时间线自然续播；不做额外跳转
  }

  function bindEvents() {
    fxCanvas.addEventListener("pointerdown", handlePointerDown);
    soundToggle.addEventListener("click", toggleSound);
    replayButton.addEventListener("click", replayFromUser);
    replayCta.addEventListener("click", replayFromUser);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", function () {
      if (audio.ctx && audio.ctx.state === "running") {
        try {
          audio.ctx.suspend();
        } catch (error) {
          /* 页面离开时无需处理 */
        }
      }
    });
  }

  /* ---------------------------------------------------------------------
     主循环与启动
     --------------------------------------------------------------------- */
  function frame(now) {
    if (!clock.paused) {
      // 用有上限的帧间隔推进时间：偶发卡顿时宁可变慢一点，也不跳过 0 点等关键时刻
      var dt = clamp((now - lastFrameNow) / 1000, 0, 0.1);
      lastFrameNow = now;
      currentTime += dt;
      tickAudio(currentTime);
      renderAt(currentTime, true);
    } else {
      lastFrameNow = now;
      renderAt(currentTime, false);
    }
    window.requestAnimationFrame(frame);
  }

  function boot() {
    setupCanvas();
    bindEvents();

    var at = parseFloat(query.get("at"));
    if (!isFinite(at) || at < 0) at = 0;
    var shouldPause = query.get("pause") === "1";
    resetTransientDom();
    setClock(at, shouldPause);
    renderAt(currentTime, false);
    window.requestAnimationFrame(frame);
    booted = true;
  }

  function ready() {
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(boot, boot);
    } else {
      boot();
    }
  }

  // 调试与预览接口：newYear2027.seek(15.2) 可直接跳到标题成形的时刻
  window.newYear2027 = {
    replay: replay,
    seek: seek,
    pause: pause,
    resume: resume,
    toggleSound: toggleSound,
    state: function () {
      return {
        time: currentTime,
        stage: stageAt(currentTime),
        paused: clock.paused,
        sound: audio.enabled,
        particleCount: engine.titleParticles.length,
        titleGeo: engine.titleGeo,
      };
    },
    engine: engine,
    scene: scene,
    audio: audio,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ready, { once: true });
  } else {
    ready();
  }

  // 避免构建工具因未使用变量名报错（也便于调试）
  void TAU;
  void booted;
})();
