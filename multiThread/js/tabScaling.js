/* ③ 工人越多越好嗎？自動測 1、2、4… 位工人，畫出時間曲線 */
(function () {
  var taskSel = document.getElementById('s-task');
  var diffSel = document.getElementById('s-diff');
  var btn = document.getElementById('s-start');
  var planEl = document.getElementById('s-plan');
  var canvas = document.getElementById('s-chart');
  var tip = document.getElementById('s-tip');
  var tbody = document.querySelector('#s-table tbody');
  var result = document.getElementById('s-result');
  var COLOR_ACTUAL = '#2f6bd6', COLOR_IDEAL = '#8a8f9e', COLOR_CORE = '#d9822b';

  fillTaskSelect(taskSel);
  fillDifficultySelect(diffSel, 'easy');
  var live = new RunPanel(document.getElementById('s-live'), { title: '目前測試中' });

  // 要測的工人數：1, 2, 4, 8 … 到核心數×2，並加入核心數本身
  var counts = [];
  function computeCounts() {
    counts = [];
    for (var c = 1; c <= Util.cores * 2; c *= 2) counts.push(c);
    if (counts.indexOf(Util.cores) < 0) counts.push(Util.cores);
    if (counts.indexOf(Util.cores * 2) < 0) counts.push(Util.cores * 2);
    counts.sort(function (a, b) { return a - b; });
    planEl.textContent = '會依序測試：' + counts.join('、') + ' 位工人（各跑一次同樣的工作）';
  }
  computeCounts();

  var data = [];   // [{n, ms}]
  var points = []; // 畫面上的點，給滑鼠提示用

  function resetLive() {
    var task = TASKS[taskSel.value];
    live.reset(task, task.prepare(diffSel.value), 1);
    live.setTitle('目前測試中');
  }
  taskSel.addEventListener('change', resetLive);
  diffSel.addEventListener('change', resetLive);

  function draw() {
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    var L = 70, R = 24, T = 24, B = 56;
    ctx.clearRect(0, 0, W, H);
    var maxN = Math.max(2, counts[counts.length - 1]);
    var lx = function (n) { return L + (W - L - R) * Math.log2(n) / Math.log2(maxN); };
    var t1 = data.length ? data[0].ms : 1000;
    var maxMs = Math.max(t1, Math.max.apply(null, data.map(function (d) { return d.ms; }).concat([0]))) * 1.1;
    var ly = function (ms) { return H - B - (H - T - B) * ms / maxMs; };

    // 格線與 Y 軸刻度
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = '#6b7080';
    ctx.strokeStyle = '#e4e6ec';
    ctx.lineWidth = 1;
    var step = niceStep(maxMs / 1000 / 5);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (var s = 0; s <= maxMs / 1000; s += step) {
      var y = Math.round(ly(s * 1000)) + 0.5;
      ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(W - R, y); ctx.stroke();
      ctx.fillText(+s.toFixed(2) + ' 秒', L - 8, y);
    }
    // X 軸刻度
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    counts.forEach(function (n) { ctx.fillText(n, lx(n), H - B + 8); });
    ctx.fillText('工人數（執行緒數）', (L + W - R) / 2, H - B + 30);

    // CPU 核心數
    var cx = Math.round(lx(Util.cores)) + 0.5;
    ctx.strokeStyle = COLOR_CORE; ctx.lineWidth = 2; ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(cx, T); ctx.lineTo(cx, H - B); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#4a4e5c'; ctx.textAlign = cx > W - 200 ? 'right' : 'left'; ctx.textBaseline = 'top';
    ctx.fillText('CPU 核心數 = ' + Util.cores, cx + (cx > W - 200 ? -8 : 8), T + 4);

    if (!data.length) {
      ctx.fillStyle = '#6b7080'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText('按「開始實驗」後，結果會畫在這裡', (L + W - R) / 2, (T + H - B) / 2);
      points = [];
      return;
    }

    // 理想曲線：時間 = 1 位工人的時間 ÷ 工人數
    ctx.strokeStyle = COLOR_IDEAL; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
    ctx.beginPath();
    for (var i = 0; i <= 100; i++) {
      var n = Math.pow(maxN, i / 100);
      var px = lx(n), py = ly(t1 / n);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // 實際曲線
    ctx.strokeStyle = COLOR_ACTUAL; ctx.lineWidth = 2;
    ctx.beginPath();
    data.forEach(function (d, i) {
      if (i === 0) ctx.moveTo(lx(d.n), ly(d.ms)); else ctx.lineTo(lx(d.n), ly(d.ms));
    });
    ctx.stroke();
    points = data.map(function (d) { return { x: lx(d.n), y: ly(d.ms), d: d }; });
    points.forEach(function (p) {
      ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = COLOR_ACTUAL; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    });
    // 只標第一個和最後一個點的數值
    ctx.fillStyle = '#1d1f29'; ctx.font = 'bold 14px system-ui, sans-serif'; ctx.textBaseline = 'bottom';
    [points[0], points[points.length - 1]].forEach(function (p, k) {
      ctx.textAlign = k === 0 ? 'left' : 'right';
      ctx.fillText((p.d.ms / 1000).toFixed(2) + ' 秒', p.x + (k === 0 ? 10 : -4), p.y - 10);
    });
  }

  // 滑鼠移到點上顯示數值
  canvas.addEventListener('mousemove', function (e) {
    var rect = canvas.getBoundingClientRect();
    var mx = (e.clientX - rect.left) * canvas.width / rect.width;
    var best = null, bd = 40;
    points.forEach(function (p) { var d = Math.abs(p.x - mx); if (d < bd) { bd = d; best = p; } });
    if (!best) { tip.hidden = true; return; }
    var t1 = data[0].ms;
    tip.innerHTML = '<b>' + best.d.n + ' 位工人</b><br>' + Util.fmtSec(best.d.ms) +
      '<br>快了 ' + (t1 / best.d.ms).toFixed(1) + ' 倍（理想是 ' + best.d.n + ' 倍）';
    tip.hidden = false;
    var sx = rect.width / canvas.width;
    tip.style.left = Math.min(best.x * sx + 12, rect.width - 190) + 'px';
    tip.style.top = Math.max(0, best.y * sx - 30) + 'px';
  });
  canvas.addEventListener('mouseleave', function () { tip.hidden = true; });

  function renderTable() {
    tbody.innerHTML = '';
    data.forEach(function (d) {
      var tr = document.createElement('tr');
      tr.innerHTML = '<td>' + d.n + '</td><td>' + Util.fmtSec(d.ms) + '</td><td>' + (data[0].ms / d.ms).toFixed(1) + ' 倍</td>';
      tbody.appendChild(tr);
    });
  }

  var stopped = false;
  App.wrapRun(btn, '開始實驗', function () {
    stopped = false;
    data = []; draw(); renderTable(); result.hidden = true;
    var task = TASKS[taskSel.value];
    var prep = task.prepare(diffSel.value);
    var chain = Promise.resolve();
    counts.forEach(function (n, idx) {
      chain = chain.then(function () {
        if (stopped) throw new Error('cancelled');
        live.reset(task, prep, n);
        live.setTitle('第 ' + (idx + 1) + '/' + counts.length + ' 次：' + n + ' 位工人');
        return live.run();
      }).then(function (r) {
        data.push({ n: n, ms: r.elapsed });
        draw(); renderTable();
        return Util.sleep(300);
      });
    });
    return chain.then(function () {
      var best = data.reduce(function (a, b) { return b.ms < a.ms ? b : a; });
      var atCore = data.filter(function (d) { return d.n === Util.cores; })[0];
      var last = data[data.length - 1];
      result.innerHTML =
        '<p>最快的是 <b>' + best.n + ' 位工人</b>，比 1 位工人快了 <b>' + (data[0].ms / best.ms).toFixed(1) + ' 倍</b>。</p>' +
        (best.n > Util.cores
          // 設定的核心數比實際少：曲線在「核心數」之後仍在下降，原本的結論不成立
          ? '<p>咦？超過設定的核心數（' + Util.cores + '）之後，時間還在變短，最快的是 ' + best.n + ' 位工人。' +
            '這代表這台電腦實際能<b>同時</b>工作的核心，可能比設定的 ' + Util.cores + ' 個還多。' +
            '請檢查頁面最上方的核心數設定（可以按「還原自動偵測」）。</p>' +
            '<p>不過重點不變：<b>工人（執行緒）不是越多越好</b>，超過電腦真正的核心數之後就不會再變快了。</p>'
          : '<p>工人數在 <b>CPU 核心數（' + Util.cores + '）以內</b>時，每多請一些工人，時間就明顯變短。' +
            '超過核心數之後（例如 ' + last.n + ' 位工人花了 ' + Util.fmtSec(last.ms) + '，' + Util.cores + ' 位工人花了 ' + Util.fmtSec(atCore.ms) + '），' +
            '曲線就<b>變平了</b>：因為同一時間最多只有 ' + Util.cores + ' 位工人能用 CPU，多出來的工人只能輪流等，還要多花時間分派和交接工作。</p>' +
            '<p>所以：<b>工人（執行緒）不是越多越好，大約和 CPU 核心數差不多就夠了。</b></p>') +
        (best.n < Util.cores
          ? '<p class="note">🤔 <b>最快的點比核心數少？</b>很多電腦的一個實體核心可以同時跑 2 條執行緒（超執行緒），瀏覽器會把它算成 2 個核心；有些電腦還分「效能核心」和「省電核心」。所以真正能同時全速工作的工人，可能比顯示的核心數少。老師可以在頁面最上方修改核心數。</p>'
          : '');
      result.hidden = false;
    });
  }, function () {
    stopped = true;
    live.cancel();
  });

  window.addEventListener('coreschange', function () {
    computeCounts();
    data = []; points = [];
    renderTable(); draw();
    result.hidden = true;
  });
  window.addEventListener('tabchange', function (e) { if (e.detail === 'scaling') draw(); });
  resetLive();
  draw();
})();
