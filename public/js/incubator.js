// Incubator: saves video progress while the maker watches (25%, 50%, 75%, 100%) and moves focus to an opened lesson.
(function () {
  'use strict';
  var lesson = document.getElementById('lesson');
  if (lesson && location.hash === '#lesson') lesson.focus();
  var video = document.querySelector('video[data-lesson]');
  if (!video) return;
  var sent = 0;
  video.addEventListener('timeupdate', function () {
    if (!video.duration) return;
    var pct = Math.floor((video.currentTime / video.duration) * 4) * 25;
    if (video.ended) pct = 100;
    if (pct <= sent) return;
    sent = pct;
    var body = new URLSearchParams({ progress: String(pct) });
    fetch('/artisan/learning/' + video.getAttribute('data-lesson') + '/progress', {
      method: 'POST', credentials: 'same-origin', headers: { 'Accept': 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: body,
    }).catch(function () { /* progress is saved next time */ });
  });
  video.addEventListener('ended', function () { setTimeout(function () { location.reload(); }, 600); });
})();
