// Micro-funding (Final Design pp. 34–36): live "If your request is funded" box (UC-28, BR-05) and voice-to-text (UC-22).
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
      rec.lang = document.documentElement.lang === 'ar' ? 'ar-EG' : 'en-US';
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

  // ---------- total = amount × 1.10; installment = round(total ÷ months); the last absorbs the difference ----------
  var rate = Number(form.getAttribute('data-rate'));
  var min = Number(form.getAttribute('data-min'));
  var max = Number(form.getAttribute('data-max'));
  var example = $('pl-example');
  var exampleDefault = example.textContent;
  function plan() {
    var amount = Number(form.elements.amount.value);
    var months = parseInt(form.elements.repayment_months.value, 10);
    if (!(amount >= min && amount <= max)) {
      ['pl-amount', 'pl-profit', 'pl-total'].forEach(function (i) { $(i).textContent = '—'; });
      example.textContent = exampleDefault;
      return;
    }
    var total = Math.round(amount * (1 + rate) * 100) / 100;
    $('pl-amount').textContent = money(amount);
    $('pl-profit').textContent = money(total - amount);
    $('pl-total').textContent = money(total);
    if (!(months >= 1 && months <= 36)) { example.textContent = exampleDefault; return; }
    var inst = Math.round(total / months);
    var last = Math.round((total - inst * (months - 1)) * 100) / 100;
    example.textContent = (months === 1 ? money(total) + ' in one installment' :
      money(inst) + ' a month for ' + months + ' months' + (last !== inst ? ' (last installment ' + money(last) + ')' : '')) +
      ', collected from your sales on Aseel. There are no other funding fees.';
  }
  ['amount', 'repayment_months'].forEach(function (n) {
    form.elements[n].addEventListener('input', plan);
    form.elements[n].addEventListener('change', plan);
  });
  plan();
})();
