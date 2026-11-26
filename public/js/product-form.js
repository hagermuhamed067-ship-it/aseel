// Add / edit product: live service-fee preview (UC-20), AI pricing assistant (UC-21), describe by voice (UC-22),
// photo previews (UC-23) and the AR / story fields. The server repeats every calculation when the form is saved.
(function () {
  'use strict';
  var form = document.getElementById('product-form');
  if (!form) return;
  var rate = Number(form.getAttribute('data-fee-rate'));
  var egp = function (v) { return 'EGP ' + Math.round(v).toLocaleString('en-US'); };
  var $ = function (id) { return document.getElementById(id); };

  // ---------- fee preview: fee = round(price × rate), buyer price = price + fee (BR-01) ----------
  var price = $('maker-price');
  function updateFee() {
    var p = Number(price.value);
    if (!(p > 0)) { $('fp-maker').textContent = '—'; $('fp-fee').textContent = '—'; $('fp-buyer').textContent = '—'; return; }
    var fee = Math.round(p * rate);
    $('fp-maker').textContent = egp(p);
    $('fp-fee').textContent = '+ ' + egp(fee);
    $('fp-buyer').textContent = egp(p + fee);
  }
  price.addEventListener('input', updateFee);
  updateFee();

  // ---------- AI pricing assistant: cost = materials + hours × rate + packaging; fair = cost ÷ (1 − margin) ----------
  var useBtn = $('ai-use');
  var suggested = null;
  function updateAi() {
    var v = function (n) { return Number(form.elements[n].value) || 0; };
    var cost = v('pricing_materials') + v('pricing_hours') * v('pricing_hour_rate') + v('pricing_packaging');
    var marginRaw = form.elements.pricing_margin.value;
    var margin = Number(marginRaw) / 100;
    if (!(cost > 0) || marginRaw === '' || !(margin >= 0) || margin >= 1) {
      $('ai-cost').textContent = cost > 0 ? egp(cost) : '—';
      $('ai-price').textContent = '—';
      useBtn.disabled = true;
      suggested = null;
      return;
    }
    suggested = Math.round(cost / (1 - margin));
    $('ai-cost').textContent = egp(cost);
    $('ai-price').textContent = egp(suggested) + ' (buyers pay ' + egp(suggested + Math.round(suggested * rate)) + ')';
    useBtn.disabled = false;
  }
  form.querySelectorAll('[data-ai]').forEach(function (i) { i.addEventListener('input', updateAi); });
  useBtn.addEventListener('click', function () {
    if (suggested === null) return;
    price.value = suggested;
    updateFee();
    price.focus();
  });
  updateAi();

  // ---------- describe by voice (speech-to-text) ----------
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  form.querySelectorAll('[data-dictate]').forEach(function (btn) {
    var target = $(btn.getAttribute('data-dictate'));
    var status = $('dictate-status');
    if (!SR) { btn.hidden = true; return; }
    var rec = null;
    btn.addEventListener('click', function () {
      if (rec) { rec.stop(); return; }
      rec = new SR();
      rec.lang = document.documentElement.lang === 'ar' ? 'ar-EG' : 'en-US';
      rec.continuous = true;
      rec.interimResults = false;
      rec.onresult = function (e) {
        for (var i = e.resultIndex; i < e.results.length; i++) {
          if (e.results[i].isFinal) target.value = (target.value ? target.value.replace(/\s*$/, ' ') : '') + e.results[i][0].transcript.trim();
        }
      };
      rec.onend = function () { rec = null; btn.setAttribute('aria-pressed', 'false'); if (status) status.textContent = 'Stopped listening.'; };
      rec.start();
      btn.setAttribute('aria-pressed', 'true');
      if (status) status.textContent = 'Listening… speak now. Press the button again to stop.';
    });
  });

  // ---------- AR and story fields ----------
  function toggle(checkId, fieldId) {
    var c = $(checkId);
    var f = $(fieldId);
    if (!c || !f) return;
    var sync = function () { f.hidden = !c.checked; };
    c.addEventListener('change', sync);
    sync();
  }
  toggle('ar-enabled', 'ar-field');
  toggle('story-flag', 'story-field');

  // ---------- photo / video previews ----------
  form.querySelectorAll('[data-preview]').forEach(function (input) {
    input.addEventListener('change', function () {
      var box = $(input.getAttribute('data-preview'));
      box.querySelectorAll('[data-from="' + input.name + '"]').forEach(function (n) { n.remove(); });
      Array.prototype.forEach.call(input.files, function (file) {
        var wrap = document.createElement('figure');
        wrap.setAttribute('data-from', input.name);
        wrap.className = 'stack gap-6';
        var url = URL.createObjectURL(file);
        var el = document.createElement(file.type.indexOf('video') === 0 ? 'video' : 'img');
        el.src = url;
        if (el.tagName === 'IMG') el.alt = 'New: ' + file.name; else { el.controls = true; el.setAttribute('aria-label', 'New video: ' + file.name); }
        var cap = document.createElement('figcaption');
        cap.className = 'small muted';
        cap.textContent = 'New · ' + file.name;
        wrap.appendChild(el);
        wrap.appendChild(cap);
        box.appendChild(wrap);
      });
    });
  });

  var firstInvalid = form.querySelector('[aria-invalid="true"]');
  if (firstInvalid) firstInvalid.focus();
})();
