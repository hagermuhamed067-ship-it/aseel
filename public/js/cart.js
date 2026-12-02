// Cart and checkout: submit a form when a quantity or option changes (the forms still work without JavaScript),
// and on the checkout show the note of the chosen payment method and update the totals for the chosen shipping method.
(function () {
  'use strict';
  document.querySelectorAll('[data-autosubmit]').forEach(function (el) {
    var submit = function () {
      var form = el.form;
      if (!form) return;
      if (el.type === 'number') {
        var max = Number(el.max) || 1;
        el.value = Math.min(max, Math.max(1, parseInt(el.value, 10) || 1));
        // the − / + buttons also carry name="quantity"; the typed value must win
        form.querySelectorAll('button[name="quantity"]').forEach(function (b) { b.disabled = true; });
      }
      form.submit();
    };
    el.addEventListener('change', submit);
    if (el.type === 'number') el.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
  });

  var checkout = document.getElementById('checkout-form');
  if (!checkout) return;
  var egp = function (v) { return 'EGP ' + Number(v).toLocaleString('en-US'); };

  function sync() {
    var pay = checkout.querySelector('input[name="payment_method"]:checked');
    checkout.querySelectorAll('[data-method-note]').forEach(function (n) { n.hidden = !pay || n.getAttribute('data-method-note') !== pay.value; });
    var wallet = checkout.querySelector('input[name="wallet_phone"]');
    if (wallet) { if (pay && pay.value === 'mobile_wallet') wallet.setAttribute('required', ''); else wallet.removeAttribute('required'); }
  }

  checkout.addEventListener('change', function (e) {
    if (e.target.name === 'shipping_method') {
      // update the summary for the chosen method (the server recalculates everything when the order is placed)
      var price = Number(e.target.getAttribute('data-price'));
      var total = document.getElementById('sum-total');
      var sum = Number(total.getAttribute('data-base')) + price;
      document.getElementById('sum-ship').textContent = egp(price);
      document.getElementById('sum-ship-label').textContent = e.target.value;
      total.textContent = egp(sum);
      var cod = document.getElementById('cod-total');
      if (cod) cod.textContent = egp(sum);
      document.getElementById('place-total').textContent = egp(sum);
    }
    sync();
  });
  sync();
  var firstInvalid = checkout.querySelector('[aria-invalid="true"]');
  if (firstInvalid) firstInvalid.focus();
})();
