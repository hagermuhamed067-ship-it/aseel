// Login, Create account and New password pages: show/hide password, account-type choices and maker fields.
(function () {
  'use strict';

  // Show / hide password (keyboard accessible, state announced with aria-pressed).
  document.querySelectorAll('[data-toggle-password]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var input = document.getElementById(btn.getAttribute('data-toggle-password'));
      if (!input) return;
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
      btn.setAttribute('aria-pressed', String(show));
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });

  // Login: the chosen account type is carried to "Create an account".
  var types = document.getElementById('account-types');
  var regLink = document.getElementById('register-link');
  if (types && regLink) {
    types.addEventListener('change', function (e) {
      if (e.target.name === 'as') regLink.href = '/register?role=' + encodeURIComponent(e.target.value);
    });
  }

  // Create account: craft, maker type and city appear only for makers (AD-1 "[Maker]" branch).
  var form = document.getElementById('register-form');
  if (form) {
    var makerBox = document.getElementById('maker-fields');
    var funderNote = document.getElementById('funder-note');
    var makerType = document.getElementById('maker-type');
    var feeHint = document.getElementById('fee-hint');
    var defaultFeeText = feeHint ? feeHint.textContent : '';

    var syncRole = function () {
      var checked = form.querySelector('input[name="role"]:checked');
      var role = checked ? checked.value : '';
      var isMaker = role === 'maker';
      makerBox.hidden = !isMaker;
      makerBox.querySelectorAll('[data-maker-required]').forEach(function (el) {
        if (isMaker) el.setAttribute('required', ''); else el.removeAttribute('required');
      });
      if (funderNote) funderNote.hidden = role !== 'funder';
    };
    var syncFee = function () {
      if (!feeHint || !makerType) return;
      var opt = makerType.options[makerType.selectedIndex];
      var fee = opt ? opt.getAttribute('data-fee') : null;
      feeHint.textContent = fee ? feeHint.getAttribute('data-template').replace('{fee}', fee) : defaultFeeText;
    };
    form.addEventListener('change', function (e) {
      if (e.target.name === 'role') syncRole();
      if (e.target === makerType) syncFee();
    });
    syncRole();
    syncFee();

    // After a failed submit, move focus to the first field with an error.
    var firstInvalid = form.querySelector('[aria-invalid="true"]');
    if (firstInvalid) firstInvalid.focus();
  }
})();
