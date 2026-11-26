// Secure card page: groups the card number in fours and adds the "/" in the expiry date.
(function () {
  'use strict';
  var form = document.getElementById('card-form');
  if (!form) return;
  var num = form.elements.card_number;
  var exp = form.elements.expiry;
  num.addEventListener('input', function () {
    var digits = num.value.replace(/\D/g, '').slice(0, 19);
    num.value = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
  });
  exp.addEventListener('input', function (e) {
    var d = exp.value.replace(/\D/g, '').slice(0, 4);
    exp.value = d.length > 2 || (d.length === 2 && e.inputType !== 'deleteContentBackward') ? d.slice(0, 2) + '/' + d.slice(2) : d;
  });
  var declined = document.getElementById('declined');
  var firstInvalid = form.querySelector('[aria-invalid="true"]');
  if (declined) declined.focus(); else if (firstInvalid) firstInvalid.focus();
})();
