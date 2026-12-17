/* 整个跨年演出的时间线（单位：秒）。
   所有画面都由这条时间线推导，所以暂停、重播和调试跳转都能保持状态一致。 */
(function () {
  "use strict";

  var FIRST_TICK = 0.8; // 数字 10 出现
  var ZERO_TIME = FIRST_TICK + 10; // 数字 0 出现
  var TITLE_START = ZERO_TIME + 1.4; // 三束花火同时绽放，开始汇聚成文字
  var DISSOLVE_START = TITLE_START + 7.3; // 文字开始随夜风消散
  var ENDCARD_TIME = DISSOLVE_START + 5.35; // 散场页出现
  var DISSOLVE_END = DISSOLVE_START + 6.8; // 最后一粒火星熄灭

  window.NY_TIMELINE = Object.freeze({
    FIRST_TICK: FIRST_TICK,
    TICK_DURATION: 1,
    ZERO_TIME: ZERO_TIME,
    TITLE_START: TITLE_START,
    TITLE_BLOOM: 0.62,
    TITLE_SETTLE: 2.08,
    DISSOLVE_START: DISSOLVE_START,
    ENDCARD_TIME: ENDCARD_TIME,
    DISSOLVE_END: DISSOLVE_END,
    HORIZON_RATIO: 0.8,
  });
})();
