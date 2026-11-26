// Cart and checkout: submit a form when a quantity or option changes (the forms still work without JavaScript).
(function () {
  'use strict';
  document.querySelectorAll('[data-autosubmit]').forEach(function (el) {
    var timer = null;
    var submit = function () {
      var form = el.form;
      if (!form) return;
      if (el.type === 'number') {
        var max = Number(el.max) || 1;
        el.value = Math.min(max, Math.max(1, parseInt(el.value, 10) || 1));
        // the +/− buttons also carry name="quantity"; the typed value must win
        form.querySelectorAll('button[name="quantity"]').forEach(function (b) { b.disabled = true; });
      }
      form.submit();
    };
    if (el.type === 'number') {
      el.addEventListener('change', submit);
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); submit(); } });
    } else {
      el.addEventListener('change', submit);
    }
  });

  // Checkout: show the new-address fields or the wallet phone only when they are needed.
  var checkout = document.getElementById('checkout-form');
  if (!checkout) return;
  var newAddress = document.getElementById('new-address');
  var wallet = document.getElementById('wallet-field');
  var sync = function () {
    var addr = checkout.querySelector('input[name="address_id"]:checked');
    if (newAddress) {
      var showNew = !addr || addr.value === 'new';
      newAddress.hidden = !showNew;
      newAddress.querySelectorAll('[data-required]').forEach(function (i) { if (showNew) i.setAttribute('required', ''); else i.removeAttribute('required'); });
    }
    var pay = checkout.querySelector('input[name="payment_method"]:checked');
    if (wallet) {
      var showWallet = pay && pay.value === 'mobile_wallet';
      wallet.hidden = !showWallet;
      var w = wallet.querySelector('input');
      if (showWallet) w.setAttribute('required', ''); else w.removeAttribute('required');
    }
    checkout.querySelectorAll('[data-method-note]').forEach(function (n) { n.hidden = !pay || n.getAttribute('data-method-note') !== pay.value; });
  };
  checkout.addEventListener('change', function (e) {
    if (e.target.name === 'shipping_method') {
      // update the summary for the chosen method (the server recalculates everything when the order is placed)
      var price = Number(e.target.getAttribute('data-price'));
      var total = document.getElementById('sum-total');
      var ship = document.getElementById('sum-ship');
      var label = document.getElementById('sum-ship-label');
      if (ship) ship.textContent = 'EGP ' + price.toLocaleString('en-US');
      if (label) label.textContent = ' · ' + e.target.getAttribute('data-label');
      if (total) total.textContent = 'EGP ' + (Number(total.getAttribute('data-base')) + price).toLocaleString('en-US');
    }
    sync();
  });
  sync();
  var firstInvalid = checkout.querySelector('[aria-invalid="true"]');
  if (firstInvalid) firstInvalid.focus();
})();
