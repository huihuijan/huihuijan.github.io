/*
 * Worker 池：建立 N 個 Worker（工人），把工作塊分給他們做。
 *  - 動態分配（預設）：所有工作放在同一個佇列，誰先做完誰就去領下一塊
 *  - 靜態分配：傳入 assign(jobIndex) => workerIndex，每個工人只做分給自己的工作
 */

function workerColor(i) {
  return 'hsl(' + Math.round((i * 137.508 + 200) % 360) + ', 72%, 50%)';
}
function workerColorLight(i) {
  return 'hsl(' + Math.round((i * 137.508 + 200) % 360) + ', 70%, 82%)';
}

function WorkerPool(n) {
  this.n = n;
  this.workers = [];
  this.cancelled = false;
  this._reject = null;
}

// 建立工人並等他們都準備好（這段時間不算進計時）
WorkerPool.prototype.init = function () {
  var self = this;
  var ready = [];
  for (var i = 0; i < this.n; i++) {
    (function () {
      var w = new Worker(WORKER_URL);
      self.workers.push(w);
      ready.push(new Promise(function (resolve) {
        w.onmessage = function (e) { if (e.data.type === 'ready') resolve(); };
      }));
    })();
  }
  return new Promise(function (resolve, reject) {
    self._reject = reject;
    Promise.all(ready).then(resolve);
  });
};

/*
 * opts = {
 *   task, params, jobs,
 *   assign:  (可選) function(jobIndex) => workerIndex，有給就是靜態分配
 *   onStart: function(workerIndex, jobIndex)
 *   onDone:  function(workerIndex, jobIndex, result)
 * }
 * 回傳 Promise<{ elapsed(ms), timeline: [[{s, e, job}]...], counts: [...] }>
 */
WorkerPool.prototype.run = function (opts) {
  var self = this;
  var n = this.n;
  var jobs = opts.jobs;
  var queues = [];
  if (opts.assign) {
    for (var i = 0; i < n; i++) queues.push([]);
    for (var j = 0; j < jobs.length; j++) queues[opts.assign(j)].push(j);
  } else {
    var all = [];
    for (var k = 0; k < jobs.length; k++) all.push(k);
    queues.push(all);
  }
  var timeline = [], counts = [], startAt = [], inFlight = [];
  for (var w = 0; w < n; w++) { timeline.push([]); counts.push(0); startAt.push({}); inFlight.push(0); }
  // 每位工人手上最多同時拿 2 塊工作：做完一塊馬上有下一塊，不用等主執行緒回覆
  var DEPTH = 2;

  return new Promise(function (resolve, reject) {
    self._reject = reject;
    var t0abs = performance.timeOrigin + performance.now();
    var remaining = jobs.length;

    function feed(wi) {
      var q = opts.assign ? queues[wi] : queues[0];
      while (inFlight[wi] < DEPTH && q.length > 0) {
        var jobIdx = q.shift();
        inFlight[wi]++;
        self.workers[wi].postMessage({
          type: 'job', id: jobIdx, task: opts.task, params: opts.params, job: jobs[jobIdx]
        });
      }
    }

    self.workers.forEach(function (worker, wi) {
      worker.onmessage = function (e) {
        var m = e.data;
        if (self.cancelled) return;
        var t = m.t - t0abs;
        if (m.type === 'start') {
          startAt[wi][m.id] = t;
          if (opts.onStart) opts.onStart(wi, m.id, t);
          return;
        }
        if (m.type !== 'done') return;
        inFlight[wi]--;
        feed(wi);
        timeline[wi].push({ s: startAt[wi][m.id], e: t, job: m.id });
        counts[wi]++;
        if (opts.onDone) opts.onDone(wi, m.id, m.result, t);
        remaining--;
        if (remaining === 0) {
          var elapsed = 0;
          timeline.forEach(function (segs) { segs.forEach(function (sg) { if (sg.e > elapsed) elapsed = sg.e; }); });
          resolve({ elapsed: elapsed, timeline: timeline, counts: counts, t0abs: t0abs });
        }
      };
    });

    if (jobs.length === 0) { resolve({ elapsed: 0, timeline: timeline, counts: counts }); return; }
    for (var wi = 0; wi < n; wi++) feed(wi);
  });
};

WorkerPool.prototype.terminate = function () {
  this.workers.forEach(function (w) { w.terminate(); });
  this.workers = [];
};

WorkerPool.prototype.cancel = function () {
  this.cancelled = true;
  this.terminate();
  if (this._reject) this._reject(new Error('cancelled'));
};

// 一些共用小工具
var Util = {
  detectedCores: navigator.hardwareConcurrency || 4,
  cores: navigator.hardwareConcurrency || 4,
  coresManual: false,
  fmtSec: function (ms) { return (ms / 1000).toFixed(2) + ' 秒'; },
  sleep: function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); },
  el: function (tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
};

// 核心數可以手動指定：網址參數 ?cores=N 優先，其次是上次手動設定的值（存在 localStorage）
(function () {
  var n = null;
  var m = /[?&]cores=(\d+)/.exec(location.search);
  if (m) n = +m[1];
  else {
    try { var saved = localStorage.getItem('mt-cores'); if (saved) n = +saved; } catch (e) { /* 不能存取就算了 */ }
  }
  if (n >= 1 && n <= 128) { Util.cores = n; Util.coresManual = n !== Util.detectedCores; }
})();
