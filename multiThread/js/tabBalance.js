/* ④ 怎麼分工比較好？靜態平均分配 vs 動態搶工作 */
(function () {
  var diffSel = document.getElementById('b-diff');
  var slider = document.getElementById('b-workers');
  var out = document.getElementById('b-workers-out');
  var btn = document.getElementById('b-start');
  var result = document.getElementById('b-result');
  var box = document.getElementById('b-panels');
  var task = TASKS.mandelbrot;

  fillDifficultySelect(diffSel, 'normal');

  var panelA = new RunPanel(box, { title: '方式 A：平均切條，每人固定一條', showGantt: true });
  var panelB = new RunPanel(box, { title: '方式 B：切成小塊，做完再拿', showGantt: true });

  // 方式 A：把畫面切成 n 條橫條，每條再切成小塊（方便看到進度），但只給同一位工人做
  function prepareStatic(diff, n) {
    var base = task.prepare(diff);
    var jobs = [], owner = [];
    for (var i = 0; i < n; i++) {
      var y0 = Math.round(i * CANVAS_H / n), y1 = Math.round((i + 1) * CANVAS_H / n);
      for (var x = 0; x < CANVAS_W; x += 40) {
        jobs.push({ x: x, y: y0, w: 40, h: y1 - y0 });
        owner.push(i);
      }
    }
    return { prep: { params: base.params, jobs: jobs, W: CANVAS_W, H: CANVAS_H }, owner: owner };
  }

  var stA;
  function resetAll(force) {
    if (App.busy && force !== true) return;
    var n = +slider.value;
    stA = prepareStatic(diffSel.value, n);
    panelA.reset(task, stA.prep, n);
    panelB.reset(task, task.prepare(diffSel.value), n);
    result.hidden = true;
  }
  bindSlider(slider, out);
  slider.addEventListener('change', resetAll);
  diffSel.addEventListener('change', resetAll);

  function idleRatio(res, n) {
    var busy = 0;
    res.timeline.forEach(function (segs) { segs.forEach(function (s) { busy += s.e - s.s; }); });
    return 1 - busy / (n * res.elapsed);
  }

  var stopped = false;
  App.wrapRun(btn, '開始比較', function () {
    stopped = false;
    resetAll(true);
    var n = +slider.value;
    panelB.statusEl.textContent = '等方式 A 做完再開始';
    var rA;
    return panelA.run(function (j) { return stA.owner[j]; }).then(function (r) {
      rA = r;
      return Util.sleep(400);
    }).then(function () {
      if (stopped) throw new Error('cancelled');
      return panelB.run();
    }).then(function (rB) {
      // 兩張時間軸用同樣的比例尺，比較才公平
      var scale = Math.max(rA.elapsed, rB.elapsed);
      panelA.drawGantt(rA.timeline, rA.elapsed, scale);
      panelB.drawGantt(rB.timeline, rB.elapsed, scale);
      var iA = idleRatio(rA, n), iB = idleRatio(rB, n);
      result.innerHTML =
        '<div class="result-row">' +
        '<div class="result-item"><span>方式 A 花了</span><b>' + Util.fmtSec(rA.elapsed) + '</b><small>工人有 ' + Math.round(iA * 100) + '% 的時間在發呆</small></div>' +
        '<div class="result-item"><span>方式 B 花了</span><b>' + Util.fmtSec(rB.elapsed) + '</b><small>工人有 ' + Math.round(iB * 100) + '% 的時間在發呆</small></div>' +
        '<div class="result-item big"><span>方式 B 快了</span><b>' + (rA.elapsed / rB.elapsed).toFixed(1) + ' 倍</b></div>' +
        '</div>' +
        '<p>看看兩張時間軸：方式 A 裡，負責上下兩邊的工人很快就做完了，之後一直在<b>發呆（灰色斜線）</b>，' +
        '整個工作要等負責中間最難那條的工人做完才算結束。方式 B 大家做完就再去拿新工作，幾乎沒有人閒著。</p>' +
        '<p>這叫做<b>負載平衡</b>：把工作切小、讓空閒的人主動去拿，比一開始就硬性平分更有效率。</p>';
      result.hidden = false;
    });
  }, function () {
    stopped = true;
    panelA.cancel();
    panelB.cancel();
  });

  function applyCores() {
    slider.max = Math.max(2, Math.min(Util.cores, 12));
    slider.value = Math.max(2, Math.min(Util.cores, 8));
    out.textContent = slider.value;
    resetAll();
  }
  window.addEventListener('coreschange', applyCores);
  applyCores();
})();
