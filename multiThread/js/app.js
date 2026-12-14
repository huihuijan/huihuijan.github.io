/* 分頁切換與「同一時間只能跑一個測試」的鎖 */
var App = {
  busy: false,
  setBusy: function (b) {
    this.busy = b;
    document.querySelectorAll('#tabs .tab').forEach(function (t) {
      t.disabled = b && !t.classList.contains('active');
    });
    // 執行中鎖住所有設定（停止按鈕除外）
    document.querySelectorAll('.controls select, .controls input, .controls button').forEach(function (c) {
      c.disabled = b && !c.dataset.running;
    });
    document.getElementById('core-edit').disabled = b;
    document.getElementById('core-apply').disabled = b;
    document.getElementById('core-reset').disabled = b;
  },
  // 把 start 按鈕變成「停止」按鈕，執行 runFn，結束後還原
  wrapRun: function (btn, label, runFn, cancelFn) {
    var self = this;
    btn.addEventListener('click', function () {
      if (self.busy) {
        if (btn.dataset.running) cancelFn();
        return;
      }
      btn.dataset.running = '1';
      self.setBusy(true);
      btn.textContent = '停止';
      btn.classList.add('stop');
      Promise.resolve().then(runFn).catch(function (e) {
        if (!e || e.message !== 'cancelled') console.error(e);
      }).then(function () {
        delete btn.dataset.running;
        self.setBusy(false);
        btn.textContent = label;
        btn.classList.remove('stop');
      });
    });
  }
};

// ---- 核心數顯示與手動修改 ----
function renderCores() {
  document.getElementById('core-count').textContent = Util.cores;
  document.getElementById('core-src').textContent = Util.coresManual
    ? '（手動設定，自動偵測到的是 ' + Util.detectedCores + '）'
    : '（自動偵測）';
  document.getElementById('core-input').value = Util.cores;
}
function setCores(n, manual) {
  if (App.busy) return;
  n = Math.max(1, Math.min(128, Math.round(n) || Util.detectedCores));
  Util.cores = n;
  Util.coresManual = manual && n !== Util.detectedCores;
  try {
    if (Util.coresManual) localStorage.setItem('mt-cores', String(n));
    else localStorage.removeItem('mt-cores');
  } catch (e) { /* 不能存取就算了 */ }
  renderCores();
  window.dispatchEvent(new CustomEvent('coreschange'));
}
document.getElementById('core-edit').addEventListener('click', function () {
  var ed = document.getElementById('core-editor');
  ed.hidden = !ed.hidden;
});
document.getElementById('core-apply').addEventListener('click', function () {
  setCores(+document.getElementById('core-input').value, true);
});
document.getElementById('core-input').addEventListener('keydown', function (e) {
  if (e.key === 'Enter') setCores(+this.value, true);
});
document.getElementById('core-reset').addEventListener('click', function () {
  setCores(Util.detectedCores, false);
});
renderCores();

document.querySelectorAll('#tabs .tab').forEach(function (tab) {
  tab.addEventListener('click', function () {
    if (App.busy) return;
    document.querySelectorAll('#tabs .tab').forEach(function (t) { t.classList.remove('active'); });
    document.querySelectorAll('.tab-page').forEach(function (p) { p.classList.remove('active'); });
    tab.classList.add('active');
    document.getElementById('tab-' + tab.dataset.tab).classList.add('active');
    window.dispatchEvent(new CustomEvent('tabchange', { detail: tab.dataset.tab }));
  });
});

// 讓滑桿旁邊的數字跟著變
function bindSlider(input, output, onChange) {
  function upd() { output.textContent = input.value; if (onChange) onChange(+input.value); }
  input.addEventListener('input', upd);
  upd();
}
