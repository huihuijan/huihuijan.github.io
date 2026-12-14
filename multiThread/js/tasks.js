/*
 * 三種 CPU 密集任務：怎麼切成工作塊、怎麼畫出結果。
 * 每個任務提供：
 *   prepare(difficulty) -> { params, jobs, W, H }
 *   drawInit(ctx, prep)                       畫出開始前的畫面
 *   drawResult(ctx, prep, jobIdx, result, w)  畫出某一塊的結果（w = 哪個工人做的）
 *   rect(prep, jobIdx) -> {x, y, w, h}        這塊工作在畫面上的位置
 *   summary(prep, results) -> 文字            做完後的說明
 */

var DIFFICULTY = [
  { key: 'easy', label: '簡單' },
  { key: 'normal', label: '普通' },
  { key: 'hard', label: '困難' }
];

var CANVAS_W = 800, CANVAS_H = 600;

function makeTiles(W, H, size) {
  var jobs = [];
  for (var y = 0; y < H; y += size) {
    for (var x = 0; x < W; x += size) {
      jobs.push({ x: x, y: y, w: Math.min(size, W - x), h: Math.min(size, H - y) });
    }
  }
  return jobs;
}

var TASKS = {
  mandelbrot: {
    label: '碎形圖（Mandelbrot）',
    intro: '把一張 800×600 的碎形圖切成 300 小塊，每一小塊都要做大量的數學運算才能決定顏色。中間黑色的部分最難算。',
    levels: { easy: 3000, normal: 8000, hard: 20000 },
    prepare: function (diff) {
      var params = { W: CANVAS_W, H: CANVAS_H, maxIter: this.levels[diff], cx: -0.65, cy: 0, span: 3.4 };
      return { params: params, jobs: makeTiles(CANVAS_W, CANVAS_H, 40), W: CANVAS_W, H: CANVAS_H };
    },
    drawInit: function (ctx, prep) {
      ctx.fillStyle = '#2a2d3a';
      ctx.fillRect(0, 0, prep.W, prep.H);
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      prep.jobs.forEach(function (j) { ctx.strokeRect(j.x + 0.5, j.y + 0.5, j.w - 1, j.h - 1); });
    },
    drawResult: function (ctx, prep, jobIdx, result) {
      var j = prep.jobs[jobIdx];
      ctx.putImageData(new ImageData(result.pixels, j.w, j.h), j.x, j.y);
    },
    rect: function (prep, jobIdx) { return prep.jobs[jobIdx]; },
    summary: function (prep) { return '畫完 ' + prep.jobs.length + ' 小塊碎形圖'; }
  },

  primes: {
    label: '找質數',
    intro: '檢查 1 到好幾百萬之間的每一個數字是不是質數。把數字切成 192 段，每一格代表一段，格子裡的數字是那一段找到幾個質數。',
    levels: { easy: 5000000, normal: 10000000, hard: 20000000 },
    COLS: 16, ROWS: 12,
    prepare: function (diff) {
      var N = this.levels[diff];
      var cells = this.COLS * this.ROWS;
      var jobs = [];
      for (var i = 0; i < cells; i++) {
        jobs.push({ start: Math.floor(i * N / cells) + 1, end: Math.floor((i + 1) * N / cells) + 1 });
      }
      return { params: {}, jobs: jobs, W: CANVAS_W, H: CANVAS_H, N: N };
    },
    cellRect: function (i) {
      var cw = CANVAS_W / this.COLS, ch = CANVAS_H / this.ROWS;
      return { x: (i % this.COLS) * cw, y: Math.floor(i / this.COLS) * ch, w: cw, h: ch };
    },
    drawInit: function (ctx, prep) {
      ctx.fillStyle = '#2a2d3a';
      ctx.fillRect(0, 0, prep.W, prep.H);
      for (var i = 0; i < prep.jobs.length; i++) {
        var r = this.cellRect(i);
        ctx.fillStyle = '#353949';
        ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
      }
    },
    drawResult: function (ctx, prep, jobIdx, result, w) {
      var r = this.cellRect(jobIdx);
      ctx.fillStyle = workerColorLight(w);
      ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
      ctx.fillStyle = '#1d1f29';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(result.count, r.x + r.w / 2, r.y + r.h / 2);
    },
    rect: function (prep, jobIdx) { return this.cellRect(jobIdx); },
    summary: function (prep, results) {
      var total = 0;
      results.forEach(function (r) { if (r) total += r.count; });
      return '1 到 ' + prep.N.toLocaleString() + ' 之間共有 ' + total.toLocaleString() + ' 個質數';
    }
  },

  filter: {
    label: '影像濾鏡（模糊）',
    intro: '把一張 800×600 的圖片做「模糊」處理：每個像素都要把周圍好幾百個像素的顏色加起來平均。圖片切成 100 塊，一塊一塊處理。',
    levels: { easy: 12, normal: 18, hard: 26 },
    prepare: function (diff) {
      var jobs = [];
      for (var y = 0; y < CANVAS_H; y += 60) {
        for (var x = 0; x < CANVAS_W; x += 80) jobs.push({ x: x, y: y, w: 80, h: 60 });
      }
      return { params: { W: CANVAS_W, H: CANVAS_H, radius: this.levels[diff] }, jobs: jobs, W: CANVAS_W, H: CANVAS_H };
    },
    _src: null,
    drawInit: function (ctx, prep) {
      if (!this._src) {
        var buf = new Uint8ClampedArray(prep.W * prep.H * 4);
        fillSourceImage(buf, prep.W, prep.H, 0, prep.H);
        this._src = new ImageData(buf, prep.W, prep.H);
      }
      ctx.putImageData(this._src, 0, 0);
    },
    drawResult: function (ctx, prep, jobIdx, result) {
      var j = prep.jobs[jobIdx];
      ctx.putImageData(new ImageData(result.pixels, j.w, j.h), j.x, j.y);
    },
    rect: function (prep, jobIdx) { return prep.jobs[jobIdx]; },
    summary: function (prep) { return '整張圖片 ' + prep.jobs.length + ' 塊都模糊完成'; }
  }
};

Object.keys(TASKS).forEach(function (k) { TASKS[k].key = k; });

// 建立任務／難度下拉選單的小工具
function fillTaskSelect(sel) {
  Object.keys(TASKS).forEach(function (k) {
    var o = document.createElement('option'); o.value = k; o.textContent = TASKS[k].label; sel.appendChild(o);
  });
}
function fillDifficultySelect(sel, def) {
  DIFFICULTY.forEach(function (d) {
    var o = document.createElement('option'); o.value = d.key; o.textContent = d.label;
    if (d.key === def) o.selected = true;
    sel.appendChild(o);
  });
}
