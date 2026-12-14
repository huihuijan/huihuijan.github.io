/* ② 等待型任務：模擬下載檔案（等待時 CPU 是閒著的） */
(function () {
  var NAMES = ['貓咪照片.jpg', '數學作業.pdf', '班級合照.png', '英文單字.mp3', '科展報告.docx',
               '遊戲更新.zip', '畢業影片.mp4', '課表.xlsx', '音樂.mp3', '簡報.pptx'];
  var slider = document.getElementById('io-k');
  var out = document.getElementById('io-k-out');
  var btn = document.getElementById('io-start');
  var shuffleBtn = document.getElementById('io-shuffle');
  var title1 = document.getElementById('io-title-1');
  var result = document.getElementById('io-result');
  var files = [];
  var stopped = false;

  function makeFiles() {
    files = NAMES.map(function (name) {
      var dur = 500 + Math.random() * 1500;          // 0.5 ~ 2 秒
      return { name: name, dur: dur, mb: (dur / 100).toFixed(1) };
    });
  }

  function buildList(lane) {
    var list = document.getElementById('io-list-' + lane);
    list.innerHTML = '';
    return files.map(function (f) {
      var row = Util.el('div', 'file-row');
      row.appendChild(Util.el('div', 'file-name', f.name));
      var bar = Util.el('div', 'progress small');
      var fill = Util.el('div', 'progress-bar');
      bar.appendChild(fill);
      row.appendChild(bar);
      var st = Util.el('div', 'file-status', '排隊中');
      row.appendChild(st);
      list.appendChild(row);
      return { fill: fill, st: st, row: row };
    });
  }

  var lanes;
  function resetAll() {
    lanes = [0, 1].map(function (lane) {
      document.getElementById('io-timer-' + lane).textContent = '0.00 秒';
      document.getElementById('io-timer-' + lane).classList.remove('done');
      return { rows: buildList(lane), state: files.map(function () { return { s: null, e: null }; }), end: null };
    });
    result.hidden = true;
  }

  function runLane(lane, k, t0) {
    var L = lanes[lane];
    var next = 0;
    function worker() {
      if (stopped || next >= files.length) return Promise.resolve();
      var i = next++;
      L.state[i].s = performance.now() - t0;
      L.rows[i].st.textContent = '下載中…';
      L.rows[i].row.classList.add('active');
      // 這裡沒有在「算」東西，只是在等待
      return Util.sleep(files[i].dur).then(function () {
        L.state[i].e = performance.now() - t0;
        L.rows[i].st.textContent = '完成 ✓';
        L.rows[i].row.classList.remove('active');
        L.rows[i].row.classList.add('done');
        return worker();
      });
    }
    var ws = [];
    for (var j = 0; j < k; j++) ws.push(worker());
    return Promise.all(ws).then(function () { L.end = performance.now() - t0; return L.end; });
  }

  bindSlider(slider, out, function (k) { title1.textContent = '同時下載 ' + k + ' 個（多執行緒）'; });
  shuffleBtn.addEventListener('click', function () { makeFiles(); resetAll(); });

  App.wrapRun(btn, '開始下載', function () {
    stopped = false;
    resetAll();
    var t0 = performance.now();
    var running = true;
    function frame() {
      var now = performance.now() - t0;
      lanes.forEach(function (L, lane) {
        var timer = document.getElementById('io-timer-' + lane);
        timer.textContent = Util.fmtSec(L.end != null ? L.end : now);
        if (L.end != null) timer.classList.add('done');
        L.state.forEach(function (s, i) {
          var p = s.s == null ? 0 : s.e != null ? 1 : Math.min(1, (now - s.s) / files[i].dur);
          L.rows[i].fill.style.width = (p * 100) + '%';
          if (s.s != null && s.e == null) {
            L.rows[i].st.textContent = (files[i].mb * p).toFixed(1) + ' / ' + files[i].mb + ' MB';
          }
        });
      });
      if (running) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    var k = +slider.value;
    return Promise.all([runLane(0, 1, t0), runLane(1, k, t0)]).then(function (r) {
      running = false;
      frame();
      if (stopped) return;
      var sum = files.reduce(function (a, f) { return a + f.dur; }, 0);
      var max = Math.max.apply(null, files.map(function (f) { return f.dur; }));
      result.innerHTML =
        '<div class="result-row">' +
        '<div class="result-item"><span>一次 1 個</span><b>' + Util.fmtSec(r[0]) + '</b></div>' +
        '<div class="result-item"><span>同時 ' + k + ' 個</span><b>' + Util.fmtSec(r[1]) + '</b></div>' +
        '<div class="result-item big"><span>快了</span><b>' + (r[0] / r[1]).toFixed(1) + ' 倍</b></div>' +
        '</div>' +
        '<p>一次一個：總時間 ≈ 每個檔案的時間<b>加起來</b>（' + Util.fmtSec(sum) + '）。' +
        (k >= files.length
          ? '全部同時：總時間 ≈ <b>最慢的那一個</b>（' + Util.fmtSec(max) + '）。'
          : '同時 ' + k + ' 個：介於兩者之間。') +
        '</p><p>這個實驗幾乎不用 CPU 計算，就算電腦只有 1 個核心也會變快！因為大部分時間都在「等」，等的時候可以先去處理別的事。' +
        '這和 ① 的計算工作不一樣：計算工作要靠<b>多個核心</b>才能真的變快。</p>';
      result.hidden = false;
    });
  }, function () {
    stopped = true;
  });

  makeFiles();
  resetAll();
})();
