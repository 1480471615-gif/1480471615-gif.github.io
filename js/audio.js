/* 用 Web Audio 现场合成音效：倒计时铃声、升空呼啸、礼花爆裂与细碎噼啪声。
   不加载任何外部音频文件；遵循浏览器策略，只在用户点开音效后才创建 AudioContext。 */
(function () {
  "use strict";

  function NYAudio() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.enabled = false;
    this.volume = 0.62;
  }

  NYAudio.prototype._ensure = function () {
    if (this.ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;

    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;

    var compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -20;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.006;
    compressor.release.value = 0.24;
    this.master.connect(compressor);
    compressor.connect(this.ctx.destination);

    var length = Math.floor(this.ctx.sampleRate * 2);
    var buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    return true;
  };

  NYAudio.prototype.enable = function () {
    if (!this._ensure()) return Promise.resolve(false);
    var self = this;
    var ready = this.ctx.state === "suspended" ? this.ctx.resume() : Promise.resolve();
    return ready
      .then(function () {
        self.enabled = true;
        var now = self.ctx.currentTime;
        self.master.gain.cancelScheduledValues(now);
        self.master.gain.setTargetAtTime(self.volume, now, 0.035);
        return true;
      })
      .catch(function () {
        self.enabled = false;
        return false;
      });
  };

  NYAudio.prototype.disable = function () {
    this.enabled = false;
    if (this.ctx && this.master) {
      var now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(0, now, 0.025);
    }
  };

  NYAudio.prototype._tone = function (freq, duration, gainPeak, type, when, targetFreq) {
    if (!this.enabled || !this.ctx) return;
    var ctx = this.ctx;
    when = when == null ? ctx.currentTime : when;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(Math.max(20, freq), when);
    if (targetFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, targetFreq), when + duration);
    }
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainPeak), when + Math.min(0.012, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(when);
    osc.stop(when + duration + 0.06);
    osc.onended = function () {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch (error) {
        /* 节点可能已被浏览器回收，忽略即可 */
      }
    };
  };

  NYAudio.prototype._noise = function (duration, peak, when, filterType, f0, f1, q, attack, release) {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
    var ctx = this.ctx;
    when = when == null ? ctx.currentTime : when;
    var src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    var filter = ctx.createBiquadFilter();
    filter.type = filterType || "lowpass";
    filter.frequency.setValueAtTime(Math.max(30, f0), when);
    if (f1) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, f1), when + duration);
    }
    filter.Q.value = q != null ? q : 0.8;
    var gain = ctx.createGain();
    var atk = attack != null ? attack : 0.006;
    var rel = release != null ? release : duration;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(atk + 0.02, rel));
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(when, Math.random() * 1.4);
    src.stop(when + Math.max(atk + 0.08, rel) + 0.06);
    src.onended = function () {
      try {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch (error) {
        /* 忽略已回收的节点 */
      }
    };
  };

  NYAudio.prototype._whoosh = function (duration, peak, when, freqStart, freqEnd) {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
    var ctx = this.ctx;
    when = when == null ? ctx.currentTime : when;
    var src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    var filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.15;
    filter.frequency.setValueAtTime(freqStart, when);
    filter.frequency.exponentialRampToValueAtTime(freqEnd, when + duration);
    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + duration * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(when, Math.random() * 1.4);
    src.stop(when + duration + 0.06);
    src.onended = function () {
      try {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch (error) {
        /* 忽略已回收的节点 */
      }
    };
  };

  // 一秒一跳的倒计时提示音，音高随数字减小而略微升高
  NYAudio.prototype.tick = function (value, delay) {
    if (!this.enabled || !this.ctx) return;
    var when = this.ctx.currentTime + (delay || 0);
    var pitch = 500 + (10 - value) * 20;
    this._tone(pitch, 0.46, 0.075, "sine", when);
    this._tone(pitch * 2, 0.22, 0.018, "triangle", when);
    this._noise(0.055, 0.015, when, "bandpass", pitch * 2.2, pitch * 2.2, 1.4, 0.002, 0.055);
    this._tone(132, 0.11, 0.028, "sine", when, 96);
  };

  // 零点钟声：四个音依次点亮
  NYAudio.prototype.zero = function (delay) {
    if (!this.enabled || !this.ctx) return;
    var when = this.ctx.currentTime + (delay || 0);
    var notes = [523.25, 659.25, 783.99, 1046.5];
    for (var i = 0; i < notes.length; i++) {
      this._tone(notes[i], 1.15, 0.07 - i * 0.006, "sine", when + i * 0.052);
      this._tone(notes[i] * 2, 0.45, 0.013, "triangle", when + i * 0.052);
    }
    this._tone(130.81, 0.8, 0.085, "sine", when, 98);
    this._noise(0.9, 0.035, when, "bandpass", 420, 1900, 0.85, 0.35, 1.05);
  };

  NYAudio.prototype.launch = function (power, delay, isTitle) {
    if (!this.enabled || !this.ctx) return;
    var p = power != null ? power : 0.7;
    var when = this.ctx.currentTime + (delay || 0);
    this._whoosh(0.46 + p * 0.3, 0.018 + p * 0.021, when, isTitle ? 360 : 300, isTitle ? 1850 : 1400);
  };

  NYAudio.prototype.burst = function (power, delay, isTitle) {
    if (!this.enabled || !this.ctx) return;
    var p = power != null ? power : 0.8;
    var when = this.ctx.currentTime + (delay || 0);
    // 胸腔感的低频与柔和的爆裂噪声
    this._tone(104 + p * 22, 0.42, 0.125 * p, "sine", when, 42);
    this._tone(72, 0.56, 0.062 * p, "triangle", when, 36);
    this._noise(0.78, 0.105 * p, when, "lowpass", 1650 + p * 800, 170, 0.55, 0.005, 0.72 + p * 0.22);
    this._noise(0.3, 0.035 * p, when, "highpass", 2100, 1300, 0.65, 0.002, 0.28);

    // 细碎噼啪声
    var pops = Math.round(5 + p * 8);
    for (var i = 0; i < pops; i++) {
      var off = 0.16 + Math.random() * (0.45 + p * 0.36);
      var dur = 0.022 + Math.random() * 0.034;
      this._noise(
        dur,
        (0.011 + Math.random() * 0.018) * p,
        when + off,
        "bandpass",
        1700 + Math.random() * 1700,
        1200 + Math.random() * 1000,
        1.1,
        0.0015,
        dur
      );
    }

    if (isTitle) {
      this._tone(1318.5, 0.7, 0.017, "sine", when + 0.04);
      this._tone(1760, 0.8, 0.013, "sine", when + 0.1);
    }
  };

  NYAudio.prototype.preview = function () {
    if (!this.enabled || !this.ctx) return;
    var when = this.ctx.currentTime;
    this._tone(659.25, 0.38, 0.052, "sine", when);
    this._tone(987.77, 0.55, 0.042, "sine", when + 0.075);
  };

  window.NYAudio = NYAudio;
})();
