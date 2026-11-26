// Micro-funding form: live repayment plan (UC-28), voice-to-text (UC-22) and voice recording for funders.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var money = function (v) { return 'EGP ' + (Math.round(v * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }); };

  // ---------- speech-to-text into a text box ----------
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  document.querySelectorAll('[data-dictate]').forEach(function (btn) {
    var target = $(btn.getAttribute('data-dictate'));
    if (!SR || !target) { btn.hidden = true; return; }
    var rec = null;
    btn.addEventListener('click', function () {
      if (rec) { rec.stop(); return; }
      rec = new SR();
      rec.lang = 'en-US';
      rec.continuous = true;
      rec.onresult = function (e) {
        for (var i = e.resultIndex; i < e.results.length; i++) {
          if (e.results[i].isFinal) target.value = (target.value ? target.value.replace(/\s*$/, ' ') : '') + e.results[i][0].transcript.trim();
        }
      };
      rec.onend = function () { rec = null; btn.setAttribute('aria-pressed', 'false'); };
      rec.start();
      btn.setAttribute('aria-pressed', 'true');
    });
  });

  var form = $('funding-form');
  if (!form) return;

  // ---------- repayment plan: total = amount × 1.10; installment = round(total ÷ months); last absorbs the difference ----------
  var rate = Number(form.getAttribute('data-rate'));
  var min = Number(form.getAttribute('data-min'));
  var max = Number(form.getAttribute('data-max'));
  function plan() {
    var amount = Number(form.elements.amount.value);
    var months = parseInt(form.elements.repayment_months.value, 10);
    var ids = ['pl-amount', 'pl-profit', 'pl-total', 'pl-inst', 'pl-last'];
    if (!(amount >= min && amount <= max) || !(months >= 1)) { ids.forEach(function (i) { $(i).textContent = '—'; }); $('afford').textContent = ''; return; }
    var total = Math.round(amount * (1 + rate) * 100) / 100;
    var inst = Math.round(total / months);
    var last = Math.round((total - inst * (months - 1)) * 100) / 100;
    $('pl-amount').textContent = money(amount);
    $('pl-profit').textContent = money(total - amount);
    $('pl-total').textContent = money(total);
    $('pl-inst').textContent = months === 1 ? '—' : money(inst) + ' × ' + (months - 1);
    $('pl-last').textContent = money(months === 1 ? total : last);
    var sales = Number(form.elements.monthly_sales_expected.value);
    var margin = Number(form.elements.expected_margin.value) / 100;
    if (sales > 0 && margin > 0) {
      var profit = Math.round(sales * margin);
      $('afford').textContent = 'With these numbers your expected monthly profit is ' + money(profit) + ' and your installment is ' + money(inst) +
        (inst > profit ? ' — the installment is higher than the profit; consider a longer period or a smaller amount.' : '.');
    } else { $('afford').textContent = ''; }
  }
  ['amount', 'repayment_months', 'monthly_sales_expected', 'expected_margin'].forEach(function (n) {
    form.elements[n].addEventListener('input', plan);
    form.elements[n].addEventListener('change', plan);
  });
  plan();

  // ---------- record a voice description (MediaRecorder) and attach it to the upload field ----------
  var recBtn = $('rec-btn');
  var status = $('rec-status');
  var audio = $('rec-audio');
  var fileInput = $('voice-file');
  if (!window.MediaRecorder || !navigator.mediaDevices || typeof DataTransfer === 'undefined') { recBtn.hidden = true; return; }
  var recorder = null;
  var chunks = [];
  var timer = null;
  recBtn.addEventListener('click', function () {
    if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      chunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = function () {
        clearTimeout(timer);
        stream.getTracks().forEach(function (t) { t.stop(); });
        var type = (recorder.mimeType || 'audio/webm').split(';')[0];
        var blob = new Blob(chunks, { type: type });
        var file = new File([blob], 'voice-description.' + (type.indexOf('mp4') !== -1 ? 'm4a' : 'webm'), { type: type });
        var dt = new DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
        audio.src = URL.createObjectURL(blob);
        audio.hidden = false;
        recBtn.setAttribute('aria-pressed', 'false');
        status.textContent = 'Recorded. Listen to it below; it will be sent with your request. Press Record to record again.';
      };
      recorder.start();
      recBtn.setAttribute('aria-pressed', 'true');
      status.textContent = 'Recording… press the button again to stop.';
      timer = setTimeout(function () { if (recorder.state === 'recording') recorder.stop(); }, 180000);
    }).catch(function () { status.textContent = 'The microphone is not available. You can upload an audio file instead.'; });
  });
})();
