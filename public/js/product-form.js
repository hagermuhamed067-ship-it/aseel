// Add / edit product (Final Design p. 30): live service fee (UC-20, BR-01), AI pricing assistant with the margin slider (UC-21),
// describe by voice (UC-22), photo / video previews (UC-23), the story field and the "Preview in the shop" card.
// The server repeats every calculation when the form is saved.
(function () {
  'use strict';
  var form = document.getElementById('product-form');
  if (!form) return;
  var rate = Number(form.getAttribute('data-fee-rate'));
  var egp = function (v) { return 'EGP ' + Math.round(v).toLocaleString('en-US'); };
  var num = function (v) { return Math.round(v * 100) / 100; };
  var $ = function (id) { return document.getElementById(id); };
  var fee = function (p) { return Math.round(p * rate); };

  // ---------- your price + fee = buyers pay (fee rounded to the nearest pound, added on top) ----------
  var price = $('maker-price');
  function updateFee() {
    var p = Number(price.value);
    var ok = p > 0;
    $('fp-fee').textContent = ok ? String(fee(p)) : '—';
    $('fp-buyer').textContent = ok ? egp(p + fee(p)) : '—';
    $('pv-price').textContent = ok ? egp(p + fee(p)) : '—';
  }
  price.addEventListener('input', updateFee);
  updateFee();

  // ---------- AI pricing assistant: cost = materials + hours × rate + packaging; fair price = cost ÷ (1 − margin) ----------
  var useBtn = $('ai-use');
  var marginIn = $('margin');
  var suggested = null;
  var clear = ['ai-cost', 'ai-profit', 'ai-price', 'ai-fee', 'ai-buyer'];
  function updateAi() {
    var v = function (n) { return Number(form.elements[n].value) || 0; };
    var m = Number(marginIn.value);
    $('margin-out').textContent = m + '% of the price';
    var cost = v('pricing_materials') + v('pricing_hours') * v('pricing_hour_rate') + v('pricing_packaging');
    if (!(cost > 0) || !(m >= 0) || m >= 100) {
      clear.forEach(function (id) { $(id).textContent = '—'; });
      ['ai-cost-detail', 'ai-profit-detail', 'ai-price-detail'].forEach(function (id) { $(id).textContent = ''; });
      useBtn.disabled = true;
      suggested = null;
      return;
    }
    var exact = cost / (1 - m / 100);
    suggested = Math.round(exact);
    $('ai-cost').textContent = egp(cost);
    $('ai-cost-detail').textContent = v('pricing_materials') + ' + ' + v('pricing_hours') + ' hours × ' + v('pricing_hour_rate') + ' + ' + v('pricing_packaging');
    $('ai-profit').textContent = egp(suggested - cost);
    $('ai-profit-detail').textContent = m + '% of the fair price';
    $('ai-price').textContent = egp(suggested);
    $('ai-price-detail').textContent = num(cost) + ' ÷ (1 − ' + (m / 100) + ') = ' + num(exact) + ' → rounded to ' + suggested;
    $('ai-fee').textContent = egp(fee(suggested));
    $('ai-buyer').textContent = egp(suggested + fee(suggested));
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

  // ---------- preview name ----------
  var nameIn = form.elements.name;
  nameIn.addEventListener('input', function () { $('pv-name').textContent = nameIn.value.trim() || 'Product name'; });

  // ---------- describe by voice (speech-to-text into the description) ----------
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
      rec.onend = function () { rec = null; btn.setAttribute('aria-pressed', 'false'); status.textContent = 'Stopped listening.'; };
      rec.start();
      btn.setAttribute('aria-pressed', 'true');
      status.textContent = 'Listening… speak now. Press the button again to stop.';
    });
  });

  // ---------- story field shows when "Show my maker's story" is ticked ----------
  var storyFlag = $('story-flag');
  var storyField = $('story-field');
  var syncStory = function () { storyField.hidden = !storyFlag.checked; };
  storyFlag.addEventListener('change', syncStory);
  syncStory();

  // ---------- photo / video previews; the first photo also goes into the shop preview ----------
  var box = $('photo-preview');
  var firstTile = box.querySelector('.upload-tile');
  form.querySelectorAll('[data-preview]').forEach(function (input) {
    input.addEventListener('change', function () {
      box.querySelectorAll('[data-from="' + input.name + '"]').forEach(function (n) { n.remove(); });
      Array.prototype.forEach.call(input.files, function (file) {
        var wrap = document.createElement('figure');
        wrap.setAttribute('data-from', input.name);
        wrap.className = 'upload-item';
        var url = URL.createObjectURL(file);
        var el = document.createElement(file.type.indexOf('video') === 0 ? 'video' : 'img');
        el.src = url;
        if (el.tagName === 'IMG') el.alt = 'New: ' + file.name; else { el.controls = true; el.setAttribute('aria-label', 'New video: ' + file.name); }
        var cap = document.createElement('figcaption');
        cap.className = 'small muted';
        cap.textContent = 'New · ' + file.name;
        wrap.appendChild(el);
        wrap.appendChild(cap);
        box.insertBefore(wrap, firstTile);
      });
      var pv = $('pv-img');
      var firstImg = box.querySelector('img');
      if (firstImg) { pv.src = firstImg.src; pv.hidden = false; $('pv-empty').hidden = true; }
    });
  });

  var firstInvalid = form.querySelector('[aria-invalid="true"]');
  if (firstInvalid) firstInvalid.focus();
})();
