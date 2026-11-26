// Product details: photo / video gallery, quantity with live total, and the AR preview dialog (UC-10).
(function () {
  'use strict';

  // ---------- gallery ----------
  var img = document.getElementById('gallery-main');
  var vid = document.getElementById('gallery-video');
  var thumbs = Array.prototype.slice.call(document.querySelectorAll('.thumb'));
  thumbs.forEach(function (t) {
    t.addEventListener('click', function () {
      var isVideo = t.getAttribute('data-type') === 'video';
      img.hidden = isVideo;
      vid.hidden = !isVideo;
      if (isVideo) {
        vid.src = t.getAttribute('data-src');
        vid.setAttribute('aria-label', t.getAttribute('data-alt'));
        vid.play().catch(function () { /* the user can press play */ });
      } else {
        vid.pause();
        img.src = t.getAttribute('data-src');
        img.alt = t.getAttribute('data-alt');
      }
      thumbs.forEach(function (x) { x.setAttribute('aria-pressed', String(x === t)); });
    });
  });

  // ---------- quantity and live total ----------
  var form = document.getElementById('buy-form');
  if (form) {
    var unit = Number(form.getAttribute('data-unit-price'));
    var q = document.getElementById('qty-input');
    var total = document.getElementById('buy-total');
    var max = Number(q.max) || 1;
    var update = function () {
      var n = Math.min(max, Math.max(1, parseInt(q.value, 10) || 1));
      total.textContent = 'EGP ' + (unit * n).toLocaleString('en-US');
    };
    form.querySelectorAll('[data-step]').forEach(function (b) {
      b.addEventListener('click', function () {
        q.value = Math.min(max, Math.max(1, (parseInt(q.value, 10) || 1) + Number(b.getAttribute('data-step'))));
        update();
      });
    });
    q.addEventListener('input', update);
    q.addEventListener('change', function () { q.value = Math.min(max, Math.max(1, parseInt(q.value, 10) || 1)); update(); });
  }

  // ---------- AR preview (only rendered when the maker attached a 3D model, BR-09) ----------
  var openBtn = document.getElementById('ar-open');
  var dialog = document.getElementById('ar-dialog');
  if (!openBtn || !dialog) return;
  var stage = document.getElementById('ar-stage');
  var status = document.getElementById('ar-status');
  var loaded = false;

  function loadViewer() {
    if (loaded) return;
    loaded = true;
    var script = document.createElement('script');
    script.type = 'module';
    script.src = 'https://cdn.jsdelivr.net/npm/@google/model-viewer@3.5.0/dist/model-viewer.min.js';
    script.onerror = function () { status.textContent = 'The 3D viewer could not be loaded. Please check your internet connection and try again.'; };
    document.head.appendChild(script);

    var mv = document.createElement('model-viewer');
    mv.setAttribute('src', openBtn.getAttribute('data-model'));
    mv.setAttribute('alt', '3D model of ' + document.getElementById('product-title').textContent);
    mv.setAttribute('ar', '');
    mv.setAttribute('ar-modes', 'webxr scene-viewer quick-look');
    mv.setAttribute('camera-controls', '');
    mv.setAttribute('touch-action', 'pan-y');
    mv.setAttribute('shadow-intensity', '1');
    mv.style.width = '100%';
    mv.style.height = '100%';
    mv.addEventListener('error', function () {
      status.textContent = 'The 3D model of this piece could not be loaded. Please try again later.';
    });
    mv.addEventListener('load', function () {
      status.textContent = 'Model ready. Turn it with the mouse or arrow keys; on a phone press “View in your space”.';
    });
    stage.appendChild(mv);
  }

  openBtn.addEventListener('click', function () {
    loadViewer();
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    document.getElementById('ar-close').focus();
  });
  document.getElementById('ar-close').addEventListener('click', function () { dialog.close(); });
  dialog.addEventListener('close', function () { openBtn.focus(); });
  dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
})();
