/* ① 計算比賽：1 位工人 vs N 位工人 */
(function () {
  var taskSel = document.getElementById('c-task');
  var diffSel = document.getElementById('c-diff');
  var slider = document.getElementById('c-workers');
  var out = document.getElementById('c-workers-out');
  var btn = document.getElementById('c-start');
  var intro = document.getElementById('c-intro');
  var result = document.getElementById('c-result');
  var box = document.getElementById('c-panels');

  fillTaskSelect(taskSel);
  fillDifficultySelect(diffSel, 'normal');

  var left = new RunPanel(box, { title: '單執行緒：1 位工人' });
  var right = new RunPanel(box, { title: '' });

  var stopped = false;
  function n() { return +slider.value; }

  function resetAll(force) {
    if (App.busy && force !== true) return;
    var task = TASKS[taskSel.value];
    intro.textContent = task.intro;
    var prep = task.prepare(diffSel.value);
    right.setTitle('多執行緒：' + n() + ' 位工人');
    left.reset(task, prep, 1);
    right.reset(task, prep, n());
    result.hidden = true;
  }

  bindSlider(slider, out);
  slider.addEventListener('change', resetAll);
  slider.addEventListener('input', function () { right.setTitle('多執行緒：' + n() + ' 位工人'); });
  taskSel.addEventListener('change', resetAll);
  diffSel.addEventListener('change', resetAll);

  App.wrapRun(btn, '開始比賽', function () {
    stopped = false;
    resetAll(true);
    right.statusEl.textContent = '等左邊做完再開始（同時跑會互相搶 CPU，比賽就不公平了）';
    var r1;
    return left.run().then(function (r) {
      r1 = r;
      return Util.sleep(400);
    }).then(function () {
      if (stopped) throw new Error('cancelled');
      return right.run();
    }).then(function (r2) {
      var speed = r1.elapsed / r2.elapsed;
      var N = n();
      var html =
        '<div class="result-row">' +
        '<div class="result-item"><span>1 位工人</span><b>' + Util.fmtSec(r1.elapsed) + '</b></div>' +
        '<div class="result-item"><span>' + N + ' 位工人</span><b>' + Util.fmtSec(r2.elapsed) + '</b></div>' +
        '<div class="result-item big"><span>多執行緒快了</span><b>' + speed.toFixed(1) + ' 倍</b></div>' +
        '</div>';
      var note;
      if (N > Util.cores) {
        note = '你請了 ' + N + ' 位工人，但電腦只有 ' + Util.cores + ' 個核心，超過的工人只能輪流等著用 CPU，所以不會再更快。到「③ 工人越多越好嗎？」看看完整的實驗！';
      } else if (speed >= N * 0.8) {
        note = '非常接近理想的 ' + N + ' 倍！這種工作很容易切開，每塊之間互不影響，最適合多執行緒。';
      } else {
        note = '理想上 ' + N + ' 位工人可以快 ' + N + ' 倍，實際會少一些：分派工作要花時間、每塊難易度不同、最後還得等最慢的那位做完。有些電腦的核心也分「效能核心」和「省電核心」，速度不一樣。';
      }
      html += '<p>' + note + '</p>';
      result.innerHTML = html;
      result.hidden = false;
    });
  }, function () {
    stopped = true;
    left.cancel();
    right.cancel();
  });

  // 依核心數設定滑桿（核心數被修改時也會重跑）
  function applyCores() {
    slider.max = Math.max(2, Util.cores * 2);
    slider.value = Math.max(2, Math.min(Util.cores, 16));
    out.textContent = slider.value;
    resetAll();
  }
  window.addEventListener('coreschange', applyCores);
  applyCores();
})();
