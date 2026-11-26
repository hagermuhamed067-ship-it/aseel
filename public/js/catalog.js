// Shop and Category pages: search by voice (fills the search box and submits).
(function () {
  'use strict';
  var btn = document.getElementById('search-voice');
  if (!btn) return;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { btn.hidden = true; return; }
  btn.addEventListener('click', function () {
    var rec = new SR();
    rec.lang = 'en-US';
    rec.interimResults = false;
    btn.setAttribute('aria-pressed', 'true');
    rec.onend = function () { btn.setAttribute('aria-pressed', 'false'); };
    rec.onresult = function (e) {
      var form = btn.form;
      form.q.value = e.results[0][0].transcript.trim();
      form.submit();
    };
    rec.start();
  });
})();
