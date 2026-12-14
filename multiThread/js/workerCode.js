/*
 * 運算核心：這些函式會被塞進 Web Worker 裡執行。
 * 為了讓 index.html 直接雙擊（file://）就能用，Worker 不是從檔案載入，
 * 而是把下面這些函式的原始碼組成一段文字，再用 Blob URL 建立 Worker。
 * 注意：這裡的函式不能使用外部變數（除了彼此之間的呼叫）。
 */

// ---------- 任務 1：碎形圖（Mandelbrot） ----------
// job = {x, y, w, h}：要算的矩形區塊（像素座標）
// params = {W, H, maxIter, cx, cy, span}
function computeMandelbrot(params, job) {
  var W = params.W, H = params.H, maxIter = params.maxIter;
  var span = params.span;                 // 畫面寬度對應的複數平面寬度
  var scale = span / W;
  var x0 = params.cx - (W / 2) * scale;
  var y0 = params.cy - (H / 2) * scale;
  var out = new Uint8ClampedArray(job.w * job.h * 4);
  var p = 0;
  for (var py = job.y; py < job.y + job.h; py++) {
    var ci = y0 + py * scale;
    for (var px = job.x; px < job.x + job.w; px++) {
      var cr = x0 + px * scale;
      var zr = 0, zi = 0, zr2 = 0, zi2 = 0, n = 0;
      while (n < maxIter && zr2 + zi2 <= 4) {
        zi = 2 * zr * zi + ci;
        zr = zr2 - zi2 + cr;
        zr2 = zr * zr;
        zi2 = zi * zi;
        n++;
      }
      if (n >= maxIter) {
        out[p] = 12; out[p + 1] = 10; out[p + 2] = 30;
      } else {
        // 平滑上色
        var t = (n + 1 - Math.log(Math.log(Math.sqrt(zr2 + zi2))) / Math.LN2) / 40;
        out[p]     = 128 + 127 * Math.cos(6.2832 * (t + 0.00));
        out[p + 1] = 128 + 127 * Math.cos(6.2832 * (t + 0.15));
        out[p + 2] = 128 + 127 * Math.cos(6.2832 * (t + 0.30));
      }
      out[p + 3] = 255;
      p += 4;
    }
  }
  return { result: { pixels: out }, transfer: [out.buffer] };
}

// ---------- 任務 2：找質數 ----------
// job = {start, end}：檢查 [start, end) 之間的每個數字是不是質數
// 故意用最笨的「試除法」，讓電腦有很多事做
function computePrimes(params, job) {
  var count = 0;
  for (var n = job.start; n < job.end; n++) {
    if (n < 2) continue;
    var isPrime = true;
    if (n % 2 === 0) {
      isPrime = (n === 2);
    } else {
      for (var d = 3; d * d <= n; d += 2) {
        if (n % d === 0) { isPrime = false; break; }
      }
    }
    if (isPrime) count++;
  }
  return { result: { count: count }, transfer: [] };
}

// ---------- 任務 3：影像濾鏡（圓形模糊） ----------
// 原始圖片由程式自己畫出來（不用載入圖檔）
function fillSourceImage(buf, W, H, yStart, yEnd) {
  // 把第 yStart ~ yEnd-1 列的原始圖寫進 buf（RGBA）
  var p = 0;
  for (var y = yStart; y < yEnd; y++) {
    for (var x = 0; x < W; x++) {
      // 底色：彩虹漸層
      var hue = (x / W) * 6;
      var k = hue - Math.floor(hue);
      var seg = Math.floor(hue) % 6;
      var r, g, b;
      if (seg === 0) { r = 1; g = k; b = 0; }
      else if (seg === 1) { r = 1 - k; g = 1; b = 0; }
      else if (seg === 2) { r = 0; g = 1; b = k; }
      else if (seg === 3) { r = 0; g = 1 - k; b = 1; }
      else if (seg === 4) { r = k; g = 0; b = 1; }
      else { r = 1; g = 0; b = 1 - k; }
      // 棋盤格明暗
      var checker = ((Math.floor(x / 40) + Math.floor(y / 40)) % 2 === 0) ? 1 : 0.55;
      // 細條紋
      var stripe = (Math.floor((x + y) / 6) % 2 === 0) ? 1 : 0.85;
      var light = checker * stripe;
      // 幾個白色圓圈
      var dx1 = x - W * 0.3, dy1 = y - H * 0.4;
      var dx2 = x - W * 0.7, dy2 = y - H * 0.6;
      var d1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);
      var d2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);
      var ring = (Math.abs(d1 - H * 0.22) < 8 || Math.abs(d2 - H * 0.18) < 8) ? 1 : 0;
      if (ring) { r = 1; g = 1; b = 1; light = 1; }
      buf[p] = r * 255 * light;
      buf[p + 1] = g * 255 * light;
      buf[p + 2] = b * 255 * light;
      buf[p + 3] = 255;
      p += 4;
    }
  }
}

// job = {x, y, w, h}：要處理的方塊
// params = {W, H, radius}
function computeFilter(params, job) {
  var W = params.W, H = params.H, R = params.radius;
  // 需要往外多讀 R 個像素的原始圖（只產生需要的那幾列）
  var srcY0 = Math.max(0, job.y - R);
  var srcY1 = Math.min(H, job.y + job.h + R);
  var src = new Uint8ClampedArray((srcY1 - srcY0) * W * 4);
  fillSourceImage(src, W, H, srcY0, srcY1);

  // 圓形範圍內的偏移量
  var offs = [];
  for (var oy = -R; oy <= R; oy++) {
    for (var ox = -R; ox <= R; ox++) {
      if (ox * ox + oy * oy <= R * R) offs.push(ox, oy);
    }
  }
  var nOff = offs.length;

  var out = new Uint8ClampedArray(job.w * job.h * 4);
  var p = 0;
  for (var y = job.y; y < job.y + job.h; y++) {
    for (var x = job.x; x < job.x + job.w; x++) {
      var sr = 0, sg = 0, sb = 0, cnt = 0;
      for (var i = 0; i < nOff; i += 2) {
        var sx = x + offs[i], sy = y + offs[i + 1];
        if (sx < 0 || sx >= W || sy < srcY0 || sy >= srcY1) continue;
        var q = ((sy - srcY0) * W + sx) * 4;
        sr += src[q]; sg += src[q + 1]; sb += src[q + 2];
        cnt++;
      }
      out[p] = sr / cnt;
      out[p + 1] = sg / cnt;
      out[p + 2] = sb / cnt;
      out[p + 3] = 255;
      p += 4;
    }
  }
  return { result: { pixels: out }, transfer: [out.buffer] };
}

// ---------- Worker 主程式 ----------
function workerMain() {
  var FUNCS = {
    mandelbrot: computeMandelbrot,
    primes: computePrimes,
    filter: computeFilter
  };
  self.onmessage = function (e) {
    var m = e.data;
    if (m.type === 'job') {
      // 回報開始／結束的「絕對時間」，主執行緒才能畫出準確的時間軸
      self.postMessage({ type: 'start', id: m.id, t: performance.timeOrigin + performance.now() });
      var out = FUNCS[m.task](m.params, m.job);
      self.postMessage({ type: 'done', id: m.id, result: out.result, t: performance.timeOrigin + performance.now() }, out.transfer);
    }
  };
  self.postMessage({ type: 'ready' });
}

// 組出 Worker 的原始碼並建立 Blob URL
var WORKER_URL = (function () {
  var src = [computeMandelbrot, computePrimes, fillSourceImage, computeFilter, workerMain]
    .map(function (f) { return f.toString(); })
    .join('\n\n') + '\n\nworkerMain();\n';
  return URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
})();
