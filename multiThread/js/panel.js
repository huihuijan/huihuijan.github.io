/*
 * RunPanel：一個「執行面板」，包含畫布、計時器、進度條、各工人工作量長條圖，
 * 以及（可選）每個工人忙碌／閒置的時間軸。分頁 1、3、4 都會用到。
 */

function RunPanel(container, opts) {
  opts = opts || {};
  this.opts = opts;
  var root = Util.el('div', 'panel');
  var head = Util.el('div', 'panel-head');
  this.titleEl = Util.el('div', 'panel-title', opts.title || '');
  this.timerEl = Util.el('div', 'panel-timer', '0.00 秒');
  head.appendChild(this.titleEl);
  head.appendChild(this.timerEl);
  root.appendChild(head);

  var wrap = Util.el('div', 'canvas-wrap');
  this.canvas = Util.el('canvas', 'main-canvas');
  this.overlay = Util.el('canvas', 'overlay-canvas');
  this.canvas.width = this.overlay.width = CANVAS_W;
  this.canvas.height = this.overlay.height = CANVAS_H;
  wrap.appendChild(this.canvas);
  wrap.appendChild(this.overlay);
  root.appendChild(wrap);

  var prog = Util.el('div', 'progress');
  this.progBar = Util.el('div', 'progress-bar');
  prog.appendChild(this.progBar);
  root.appendChild(prog);
  this.statusEl = Util.el('div', 'panel-status', '等待開始');
  root.appendChild(this.statusEl);

  if (!opts.hideWorkerChart) {
    root.appendChild(Util.el('div', 'mini-label', '每位工人完成幾塊工作'));
    this.chart = Util.el('canvas', 'worker-chart');
    this.chart.width = 800; this.chart.height = 130;
    root.appendChild(this.chart);
  }
  if (opts.showGantt) {
    root.appendChild(Util.el('div', 'mini-label', '每位工人的時間軸（彩色 = 忙碌、灰色斜線 = 閒置等待）'));
    this.gantt = Util.el('canvas', 'gantt-chart');
    this.gantt.width = 800;
    root.appendChild(this.gantt);
  }

  container.appendChild(root);
  this.root = root;
  this.ctx = this.canvas.getContext('2d');
  this.octx = this.overlay.getContext('2d');
  this.pool = null;
  this.last = null;
}

RunPanel.prototype.setTitle = function (t) { this.titleEl.textContent = t; };

RunPanel.prototype.reset = function (task, prep, n) {
  this.task = task; this.prep = prep; this.n = n;
  task.drawInit(this.ctx, prep);
  this.octx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  this.timerEl.textContent = '0.00 秒';
  this.timerEl.classList.remove('done');
  this.progBar.style.width = '0%';
  this.statusEl.textContent = '等待開始';
  this.counts = []; for (var i = 0; i < n; i++) this.counts.push(0);
  this.active = {};
  this.timeline = null;
  this.last = null;
  this.drawWorkerChart();
  if (this.gantt) {
    this.gantt.height = Math.max(60, Math.min(n * 30, 360)) + 28;
    this.drawGantt(null, 0, 1000);
  }
};

// 執行任務。assign 有給就是靜態分配。
RunPanel.prototype.run = function (assign) {
  var self = this;
  var task = this.task, prep = this.prep, n = this.n;
  var done = 0, total = prep.jobs.length;
  var results = new Array(total);
  var pool = new WorkerPool(n);
  this.pool = pool;
  this.statusEl.textContent = '正在叫 ' + n + ' 位工人進來…';

  return pool.init().then(function () {
    self.statusEl.textContent = '工作中…';
    var t0 = performance.now();
    var running = true, lastDraw = -1000;
    var pending = [];
    function flush() {
      while (pending.length) {
        var x = pending.shift();
        task.drawResult(self.ctx, prep, x[0], x[1], x[2]);
      }
      self.progBar.style.width = (done / total * 100) + '%';
    }
    var liveTimeline = [];
    for (var i = 0; i < n; i++) liveTimeline.push([]);

    function frame() {
      if (!running) return;
      var el = performance.now() - t0;
      self.timerEl.textContent = Util.fmtSec(el);
      flush();
      // 圖形每秒更新約 20 次就夠了，省下主執行緒的力氣，不要拖慢工人
      if (el - lastDraw >= 50) {
        lastDraw = el;
        self.drawOverlay();
        self.drawWorkerChart();
        if (self.gantt) self.drawGantt(liveTimeline, el, Math.max(el * 1.15, 1000), t0);
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    return pool.run({
      task: task.key, params: prep.params, jobs: prep.jobs, assign: assign,
      onStart: function (w, j, t) {
        self.active[w] = { job: j, s: t };
      },
      onDone: function (w, j, result, t) {
        var a = self.active[w];
        if (a && a.job === j) {
          liveTimeline[w].push({ s: a.s, e: t, job: j });
          delete self.active[w];
        }
        results[j] = result;
        // 先存起來，等下一個畫面更新時再一起畫（每塊都立刻畫會拖慢工人）
        pending.push([j, result, w]);
        self.counts[w]++;
        done++;
      }
    }).then(function (res) {
      running = false;
      flush();
      pool.terminate();
      self.pool = null;
      self.active = {};
      self.octx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      self.timerEl.textContent = Util.fmtSec(res.elapsed);
      self.timerEl.classList.add('done');
      self.statusEl.textContent = '完成！' + task.summary(prep, results);
      self.drawWorkerChart();
      res.results = results;
      self.last = res;
      if (self.gantt) self.drawGantt(res.timeline, res.elapsed, res.elapsed);
      return res;
    }, function (err) {
      running = false;
      self.octx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      self.statusEl.textContent = '已停止';
      throw err;
    });
  });
};

RunPanel.prototype.cancel = function () {
  if (this.pool) { this.pool.cancel(); this.pool = null; }
};

// 標出每個工人「正在做」的那一塊
RunPanel.prototype.drawOverlay = function () {
  var c = this.octx;
  c.clearRect(0, 0, CANVAS_W, CANVAS_H);
  for (var w in this.active) {
    var r = this.task.rect(this.prep, this.active[w].job);
    var wi = +w;
    c.fillStyle = workerColor(wi);
    c.globalAlpha = 0.35;
    c.fillRect(r.x, r.y, r.w, r.h);
    c.globalAlpha = 1;
    c.strokeStyle = workerColor(wi);
    c.lineWidth = 4;
    c.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
    // 工人編號小圓牌
    var cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    var rad = Math.min(14, r.h / 2 + 2);
    c.beginPath();
    c.arc(cx, cy, rad, 0, Math.PI * 2);
    c.fillStyle = '#fff';
    c.fill();
    c.lineWidth = 3;
    c.stroke();
    c.fillStyle = '#1d1f29';
    c.font = 'bold ' + Math.round(rad * 1.1) + 'px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(wi + 1, cx, cy + 1);
  }
};

// 每位工人完成幾塊的長條圖
RunPanel.prototype.drawWorkerChart = function () {
  if (!this.chart) return;
  var c = this.chart.getContext('2d');
  var W = this.chart.width, H = this.chart.height;
  c.clearRect(0, 0, W, H);
  var n = this.n || 1;
  var max = Math.max.apply(null, this.counts.concat([1]));
  var labelH = 24, topPad = 22;
  var slot = W / Math.max(n, 4);
  var bw = Math.min(70, slot - 4);
  var x0 = (W - slot * n) / 2;
  c.strokeStyle = '#c9ccd6';
  c.lineWidth = 1;
  c.beginPath(); c.moveTo(0, H - labelH + 0.5); c.lineTo(W, H - labelH + 0.5); c.stroke();
  for (var i = 0; i < n; i++) {
    var cnt = this.counts[i] || 0;
    var h = (H - labelH - topPad) * cnt / max;
    var x = x0 + i * slot + (slot - bw) / 2;
    var y = H - labelH - h;
    c.fillStyle = workerColor(i);
    if (h > 0) {
      var r = Math.min(4, bw / 2, h);
      c.beginPath();
      c.moveTo(x, H - labelH);
      c.lineTo(x, y + r);
      c.quadraticCurveTo(x, y, x + r, y);
      c.lineTo(x + bw - r, y);
      c.quadraticCurveTo(x + bw, y, x + bw, y + r);
      c.lineTo(x + bw, H - labelH);
      c.closePath();
      c.fill();
    }
    c.fillStyle = '#4a4e5c';
    c.font = '16px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    if (slot >= 26) c.fillText('#' + (i + 1), x + bw / 2, H - 4);
    if (cnt > 0 && slot >= 26) {
      c.fillStyle = '#1d1f29';
      c.fillText(cnt, x + bw / 2, y - 4);
    }
  }
};

// 時間軸（甘特圖）。timeline = 每位工人完成的工作 [{s,e}]，scaleMs = 橫軸總長
RunPanel.prototype.drawGantt = function (timeline, elapsed, scaleMs, t0) {
  if (!this.gantt) return;
  var c = this.gantt.getContext('2d');
  var W = this.gantt.width, H = this.gantt.height;
  var n = this.n || 1;
  var left = 48, right = 22, axisH = 28;
  var rowH = (H - axisH) / n;
  var plotW = W - left - right;
  var sx = function (ms) { return left + plotW * ms / scaleMs; };
  c.clearRect(0, 0, W, H);

  // 斜線花紋代表閒置
  if (!this._hatch) {
    var pc = document.createElement('canvas');
    pc.width = pc.height = 8;
    var p = pc.getContext('2d');
    p.fillStyle = '#eceef3'; p.fillRect(0, 0, 8, 8);
    p.strokeStyle = '#b9bdc9'; p.lineWidth = 1.5;
    p.beginPath(); p.moveTo(0, 8); p.lineTo(8, 0); p.stroke();
    this._hatch = c.createPattern(pc, 'repeat');
  }

  for (var i = 0; i < n; i++) {
    var y = i * rowH;
    var bh = Math.max(2, rowH - 3);
    // 整段先畫成閒置
    c.fillStyle = this._hatch;
    c.fillRect(left, y + 1, sx(elapsed) - left, bh);
    // 忙碌區段
    c.fillStyle = workerColor(i);
    var segs = timeline ? timeline[i] : [];
    for (var k = 0; k < segs.length; k++) {
      c.fillRect(sx(segs[k].s), y + 1, sx(segs[k].e) - sx(segs[k].s) + 1, bh);
    }
    // 正在做的那一塊（直播中）
    var a = this.active && this.active[i];
    if (a && t0 != null) c.fillRect(sx(a.s), y + 1, Math.max(1, sx(elapsed) - sx(a.s)), bh);
    if (rowH >= 12) {
      c.fillStyle = '#4a4e5c';
      c.font = Math.min(16, rowH - 4) + 'px system-ui, sans-serif';
      c.textAlign = 'right';
      c.textBaseline = 'middle';
      c.fillText('#' + (i + 1), left - 6, y + rowH / 2);
    }
  }
  // 時間軸刻度
  var axisY = H - axisH;
  c.strokeStyle = '#c9ccd6'; c.lineWidth = 1;
  c.beginPath(); c.moveTo(left, axisY + 0.5); c.lineTo(W - right, axisY + 0.5); c.stroke();
  var step = niceStep(scaleMs / 1000 / 6);
  c.fillStyle = '#6b7080'; c.font = '15px system-ui, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'top';
  for (var t = 0; t <= scaleMs / 1000 + 1e-9; t += step) {
    var x = sx(t * 1000);
    c.beginPath(); c.moveTo(x + 0.5, axisY); c.lineTo(x + 0.5, axisY + 4); c.stroke();
    c.fillText(+t.toFixed(2) + 's', x, axisY + 6);
  }
};

function niceStep(raw) {
  var p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  var m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
