// Aseel accessibility tools on every page (UC-04, UC-05, NFR-01):
// text size, high contrast, read aloud + reading speed, voice commands and keyboard navigation.
// Logged-in users' settings are saved to their account (POST /accessibility); visitors' settings stay in this browser.
(function () {
  'use strict';

  var root = document.documentElement;
  var SIZES = ['small', 'default', 'large', 'extra_large'];
  var SIZE_LABEL = { small: 'Small', default: 'Default', large: 'Large', extra_large: 'Extra large' };
  var DEFAULTS = { text_size: 'default', high_contrast: false, read_aloud: false, reading_speed: 1, voice_commands: false, keyboard_navigation: false };
  var STORAGE_KEY = 'aseel-a11y';
  var $ = function (s, ctx) { return (ctx || document).querySelector(s); };
  var $$ = function (s, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(s)); };

  // ---------- state ----------
  function loadState() {
    if (window.ASEEL_A11Y) return Object.assign({}, DEFAULTS, window.ASEEL_A11Y);
    try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')); }
    catch (e) { return Object.assign({}, DEFAULTS); }
  }
  var state = loadState();

  // The status line on the Accessibility settings page (if this is that page).
  function saveStatus(text) {
    var el = document.getElementById('a11y-save-status');
    if (el) el.textContent = text;
  }
  function postSettings(body) {
    return fetch('/accessibility', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body),
    }).then(function (r) {
      if (!r.ok) throw new Error('save failed');
      saveStatus('Saved to your account at ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.');
    }).catch(function () {
      saveStatus('Could not save to your account. Your choices still apply on this page.');
      announce('Your accessibility settings could not be saved. They still apply on this page.');
    });
  }

  var saveTimer = null;
  function save(confirmNow) {
    if (window.ASEEL_LOGGED_IN) {
      clearTimeout(saveTimer);
      saveStatus('Saving…');
      saveTimer = setTimeout(function () {
        postSettings(state).then(function () { if (confirmNow) announce('Your accessibility settings are saved.'); });
      }, confirmNow ? 0 : 300);
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        saveStatus('Saved in this browser.');
      } catch (e) {
        saveStatus('This browser blocks saving. Your choices apply until you leave the page.');
      }
    }
  }

  function announce(text) {
    var live = $('#a11y-live');
    if (!live) return;
    live.textContent = '';
    setTimeout(function () { live.textContent = text; }, 30);
  }

  // ---------- apply to the page ----------
  function apply() {
    SIZES.forEach(function (s) { root.classList.remove('ts-' + s); });
    if (state.text_size !== 'default') root.classList.add('ts-' + state.text_size);
    root.classList.toggle('hc', !!state.high_contrast);
    root.classList.toggle('kbd', !!state.keyboard_navigation);
    $$('#a11y-contrast').forEach(function (b) { b.setAttribute('aria-pressed', String(!!state.high_contrast)); });
    $$('#a11y-size').forEach(function (b) { b.setAttribute('aria-label', 'Change text size (now ' + SIZE_LABEL[state.text_size] + ')'); });
    syncPanel();
  }

  function set(changes, message) {
    Object.assign(state, changes);
    apply();
    save();
    if (message) announce(message);
  }

  // ---------- text size & contrast ----------
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'a11y-size') {
      var next = SIZES[(SIZES.indexOf(state.text_size) + 1) % SIZES.length];
      set({ text_size: next }, 'Text size: ' + SIZE_LABEL[next]);
    } else if (b.id === 'a11y-contrast') {
      set({ high_contrast: !state.high_contrast }, state.high_contrast ? 'High contrast off' : 'High contrast on');
    } else if (b.id === 'a11y-read' || b.getAttribute('data-a11y') === 'read') {
      toggleReadPage();
    } else if (b.id === 'a11y-voice' || b.getAttribute('data-a11y') === 'voice') {
      toggleListening();
    } else if (b.id === 'a11y-open' || b.id === 'a11y-fab') {
      openPanel();
    } else if (b.classList.contains('flash-close')) {
      var wrap = b.closest('.flash-wrap');
      if (wrap) wrap.remove();
    }
  });

  // ---------- read aloud (text-to-speech) ----------
  var synth = window.speechSynthesis || null;
  var readingPage = false;

  function speak(text, onEnd) {
    if (!synth) return false;
    synth.cancel();
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = Number(state.reading_speed) || 1;
    u.onend = onEnd || null;
    u.onerror = onEnd || null;
    synth.speak(u);
    return true;
  }

  function pageText() {
    var main = $('main') || document.body;
    var clone = main.cloneNode(true);
    $$('script, style, [aria-hidden="true"], .sr-only, dialog', clone).forEach(function (n) { n.remove(); });
    return clone.innerText.replace(/\s+\n/g, '\n').replace(/\n{2,}/g, '\n').trim().slice(0, 8000);
  }

  function setReading(on) {
    readingPage = on;
    $$('#a11y-read, [data-a11y="read"]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', on ? 'Stop reading' : 'Read this page aloud');
    });
  }

  function toggleReadPage() {
    if (!synth) { announce('Read aloud is not supported by this browser.'); alert('Read aloud is not supported by this browser.'); return; }
    if (readingPage || synth.speaking) { synth.cancel(); setReading(false); return; }
    setReading(true);
    speak(pageText(), function () { setReading(false); });
  }
  function stopReading() { if (synth) synth.cancel(); setReading(false); }

  // Read aloud setting: speak each item the user moves to with the keyboard.
  function accessibleName(el) {
    var label = el.getAttribute('aria-label');
    if (!label && el.id) { var l = $('label[for="' + el.id + '"]'); if (l) label = l.innerText; }
    if (!label && el.closest('label')) label = el.closest('label').innerText;
    if (!label) label = el.innerText || el.value || el.getAttribute('title') || el.getAttribute('alt') || '';
    return String(label).replace(/\s+/g, ' ').trim().slice(0, 160);
  }
  document.addEventListener('focusin', function (e) {
    if (!state.read_aloud || readingPage || !synth) return;
    var el = e.target;
    if (!el || el === document.body) return;
    var name = accessibleName(el);
    if (name) speak(name);
  });

  // ---------- voice commands (Chrome / Edge) ----------
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var recognition = null;
  var listening = false;

  function setListening(on) {
    listening = on;
    $$('#a11y-voice, [data-a11y="voice"]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', on ? 'Stop listening' : 'Give a voice command');
    });
  }

  function go(url) { window.location.href = url; }

  var CATEGORY_WORDS = [
    ['pottery', 'pottery'], ['clay', 'pottery'], ['woodwork', 'woodwork'], ['wood', 'woodwork'],
    ['accessories', 'accessories'], ['jewelry', 'accessories'], ['jewellery', 'accessories'],
    ['textiles', 'textiles'], ['textile', 'textiles'], ['carpets', 'textiles'], ['rugs', 'textiles'],
  ];

  function runCommand(said) {
    var s = said.toLowerCase();
    announce('You said: ' + said);
    if (/stop reading|stop/.test(s)) return stopReading();
    if (/read (this|the)? ?page|read aloud|read/.test(s)) { if (!readingPage) toggleReadPage(); return; }
    if (/add to cart|add to basket/.test(s)) {
      var buy = $('[data-voice="add-to-cart"]');
      if (buy) { buy.click(); return; }
      return announce('There is no piece to add on this page. Open a product first.');
    }
    if (/my orders|orders/.test(s)) return go('/account');
    if (/new product|add product/.test(s)) return go('/artisan/products/new');
    if (/exhibition|gallery|clay room/.test(s)) return go('/exhibition');
    for (var i = 0; i < CATEGORY_WORDS.length; i++) {
      if (s.indexOf(CATEGORY_WORDS[i][0]) !== -1) return go('/shop/' + CATEGORY_WORDS[i][1]);
    }
    if (/shop|store|products/.test(s)) return go('/shop');
    if (/cart|basket/.test(s)) return go('/cart');
    if (/contact/.test(s)) return go('/about#contact');
    if (/about/.test(s)) return go('/about');
    if (/home/.test(s)) return go('/');
    if (/log ?in|sign in/.test(s)) return go('/login');
    if (/accessibility|settings/.test(s)) return openPanel();
    announce('Sorry, I did not understand: ' + said);
  }

  function toggleListening() {
    if (!SR) { announce('Voice commands work in Chrome or Edge.'); alert('Voice commands are not supported by this browser. Please try Chrome or Edge.'); return; }
    if (listening && recognition) { recognition.onend = null; recognition.stop(); setListening(false); announce('Stopped listening'); return; }
    recognition = new SR();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.continuous = !!state.voice_commands;
    recognition.onresult = function (e) {
      var said = e.results[e.results.length - 1][0].transcript.trim();
      runCommand(said);
    };
    recognition.onerror = function (e) {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') announce('Microphone access is blocked. Allow it in your browser settings.');
    };
    recognition.onend = function () {
      // With voice commands on, keep listening until the user presses the button again.
      if (listening && state.voice_commands) { try { recognition.start(); return; } catch (err) { /* already started */ } }
      setListening(false);
    };
    try { recognition.start(); setListening(true); announce('Listening. Say a command, for example: Go to Shop.'); }
    catch (err) { setListening(false); }
  }

  // ---------- settings: the toolbar panel and the Accessibility settings page share the same fields ----------
  var panel = $('#a11y-panel');
  var forms = [$('#a11y-form'), $('#a11y-page-form')].filter(Boolean);
  var TOGGLE_KEYS = ['high_contrast', 'read_aloud', 'voice_commands', 'keyboard_navigation'];
  var lastFocus = null;
  var speedText = function (v) { return '(' + Number(v).toFixed(2) + '×)'; };

  function syncPanel() {
    forms.forEach(function (form) {
      $$('input[name="text_size"]', form).forEach(function (r) { r.checked = r.value === state.text_size; });
      TOGGLE_KEYS.forEach(function (k) {
        var el = form.elements[k];
        if (el) el.checked = !!state[k];
      });
      if (form.elements.reading_speed) form.elements.reading_speed.value = String(state.reading_speed);
      $$('#a11y-speed-value, .js-speed-value', form).forEach(function (sv) { sv.textContent = speedText(state.reading_speed); });
    });
  }

  function openPanel() {
    if (!panel) return;
    lastFocus = document.activeElement;
    syncPanel();
    if (typeof panel.showModal === 'function') panel.showModal(); else panel.setAttribute('open', '');
    var first = $('input[name="text_size"]:checked', panel) || $('input', panel);
    if (first) first.focus();
  }
  if (panel) {
    panel.addEventListener('close', function () { if (lastFocus && lastFocus.focus) lastFocus.focus(); });
    panel.addEventListener('click', function (e) { if (e.target === panel) panel.close(); });   // click on the backdrop
  }
  var resetAll = function () { state = Object.assign({}, DEFAULTS); apply(); save(); announce('Accessibility settings reset to default'); };
  forms.forEach(function (form) {
    form.addEventListener('change', function (e) {
      var t = e.target;
      if (t.name === 'text_size') set({ text_size: t.value }, 'Text size: ' + SIZE_LABEL[t.value]);
      else if (t.name === 'reading_speed') set({ reading_speed: Number(t.value) }, 'Reading speed ' + t.value);
      else if (TOGGLE_KEYS.indexOf(t.name) !== -1) {
        var c = {}; c[t.name] = t.checked;
        set(c, t.closest('label').querySelector('strong').textContent + (t.checked ? ' on' : ' off'));
      } else if (t.name === 'onboarding_support' && window.ASEEL_LOGGED_IN) {
        // Not a display setting: saved to the account only.
        postSettings({ onboarding_support: t.checked });
        announce(t.checked ? 'The Aseel team will contact you.' : 'Personal support request removed.');
      }
    });
    if (form.elements.reading_speed) form.elements.reading_speed.addEventListener('input', function (e) {
      $$('#a11y-speed-value, .js-speed-value', form).forEach(function (sv) { sv.textContent = speedText(e.target.value); });
    });
  });
  var reset = $('#a11y-reset');
  if (reset) reset.addEventListener('click', resetAll);
  var pageReset = $('#a11y-page-reset');
  if (pageReset) pageReset.addEventListener('click', resetAll);
  // With JavaScript the page saves on every change, so the Save button only confirms it.
  var pageSave = $('#a11y-page-save');
  if (pageSave) pageSave.addEventListener('click', function (e) { e.preventDefault(); save(true); });

  // ---------- page helpers: test the voice, try a command ----------
  var testVoice = $('#a11y-test-voice');
  if (testVoice) testVoice.addEventListener('click', function () {
    var st = $('#a11y-test-status');
    if (!synth) { if (st) st.textContent = 'Read aloud is not supported by this browser.'; return; }
    speak('Welcome to Aseel. This is how fast I read at ' + Number(state.reading_speed) + ' times speed.', function () { if (st) st.textContent = ''; });
    if (st) st.textContent = 'Speaking…';
  });
  var tryCmd = $('#a11y-try-command');
  if (tryCmd) tryCmd.addEventListener('click', toggleListening);

  // ---------- keyboard navigation shortcuts ----------
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (readingPage) stopReading(); return; }
    if (!state.keyboard_navigation || !e.altKey || !e.shiftKey) return;
    var k = e.key.toLowerCase();
    var map = { h: function () { go('/'); }, s: function () { go('/shop'); }, e: function () { go('/exhibition'); },
      r: toggleReadPage, v: toggleListening, a: openPanel };
    if (map[k]) { e.preventDefault(); map[k](); }
  });

  // Filters (period, search options) reload the page when changed; a button inside <noscript> covers no-JS use.
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el.hasAttribute && el.hasAttribute('data-change-submit') && el.form) el.form.submit();
  });

  // Forms with data-confirm ask before an action that cannot be undone (cancel, decline, reject …).
  document.addEventListener('submit', function (e) {
    var form = e.target;
    var by = e.submitter;
    var msg = (by && by.getAttribute('data-confirm')) || (form.getAttribute && form.getAttribute('data-confirm'));
    if (msg && !window.confirm(msg)) e.preventDefault();
  });

  // Flash messages disappear after a while (an error stays until dismissed).
  var flash = $('.flash-wrap');
  if (flash && !$('.flash.error', flash)) setTimeout(function () { if (flash.parentNode) flash.remove(); }, 7000);

  apply();
})();
