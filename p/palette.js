/*
 * Palette Snap: shared palette page.
 *
 * The palette is in the address after '#' (c=HEX-HEX-…&n=Name), which the
 * browser never sends to the server: nothing about the palette leaves this page.
 * Everything in the address is untrusted. Colors must be 6-digit HEX (1 to 12);
 * the name is cleaned and capped at 40 characters, the same rules as the app.
 * Text is only ever set with textContent, never as HTML.
 */
'use strict';

var PS = (function () {
  var MAX_COLORS = 12;
  var MAX_NAME = 40;
  var MAX_LINK = 2000;
  var HEX6 = /^#?[0-9A-Fa-f]{6}$/;
  var PACKAGE = 'com.medchr.palettesnap';
  var PLAY = 'https://play.google.com/store/apps/details?id=' + PACKAGE;
  var PAGE_PATH = '/palette-snap/p/';
  // Control characters, line/paragraph separators and bidi controls.
  var UNSAFE = /[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g;

  /** Parameters from the query and the fragment; the fragment wins. Null if malformed. */
  function params(search, hash) {
    var out = {};
    var parts = [search.replace(/^\?/, ''), hash.replace(/^#/, '')];
    for (var p = 0; p < parts.length; p++) {
      var pairs = parts[p].split('&');
      for (var i = 0; i < pairs.length; i++) {
        if (!pairs[i]) continue;
        var eq = pairs[i].indexOf('=');
        var key = eq < 0 ? pairs[i] : pairs[i].slice(0, eq);
        var raw = eq < 0 ? '' : pairs[i].slice(eq + 1);
        try {
          out[key] = decodeURIComponent(raw.replace(/\+/g, ' '));
        } catch (e) {
          return null; // a broken escape: the whole link is refused, as in the app
        }
      }
    }
    return out;
  }

  function cleanName(raw) {
    var s = String(raw || '').replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim();
    if (s.length <= MAX_NAME) return s;
    var code = s.charCodeAt(MAX_NAME - 1);
    var end = code >= 0xD800 && code <= 0xDBFF ? MAX_NAME - 1 : MAX_NAME;
    return s.slice(0, end).replace(/\s+$/, '');
  }

  /** { colors: ['#98C8E0', …], name } or null when the link is not a valid palette. */
  function parse(search, hash) {
    if (search.length + hash.length > MAX_LINK) return null;
    var p = params(search, hash);
    if (!p || typeof p.c !== 'string') return null;
    var items = p.c.split(/[-,]/).filter(function (x) { return x.length > 0; });
    if (items.length === 0 || items.length > MAX_COLORS) return null;
    for (var i = 0; i < items.length; i++) if (!HEX6.test(items[i])) return null;
    return {
      colors: items.map(function (x) { return '#' + x.replace(/^#/, '').toUpperCase(); }),
      name: cleanName(p.n)
    };
  }

  /** WCAG relative luminance, to pick readable text on a swatch. */
  function luminance(hex) {
    var v = [1, 3, 5].map(function (i) {
      var c = parseInt(hex.substr(i, 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  }

  function textOn(hex) {
    // Whichever of black or white contrasts more.
    var l = luminance(hex);
    return (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? '#000000' : '#FFFFFF';
  }

  /** An Android intent: URL that opens the app, or Google Play when it is not installed. */
  function intentUrl(palette) {
    var q = 'c=' + palette.colors.map(function (c) { return c.slice(1); }).join('-');
    if (palette.name) q += '&n=' + encodeURIComponent(palette.name);
    return 'intent://medchr97.github.io' + PAGE_PATH + '?' + q +
      '#Intent;scheme=https;package=' + PACKAGE +
      ';S.browser_fallback_url=' + encodeURIComponent(PLAY) + ';end';
  }

  return { parse: parse, cleanName: cleanName, textOn: textOn, intentUrl: intentUrl, PLAY: PLAY };
})();

if (typeof module !== 'undefined') module.exports = PS;

if (typeof document !== 'undefined') {
  (function render() {
    var palette = PS.parse(location.search, location.hash);
    var main = document.getElementById('palette');
    var invalid = document.getElementById('invalid');
    var actions = document.getElementById('actions');
    var android = /Android/i.test(navigator.userAgent);

    document.getElementById('play').href = PS.PLAY;

    if (!palette) {
      main.hidden = true;
      actions.hidden = true;
      invalid.hidden = false;
      return;
    }

    var title = palette.name || 'Shared palette';
    document.getElementById('name').textContent = title;
    document.title = title + ' · Palette Snap';

    var list = document.getElementById('swatches');
    palette.colors.forEach(function (hex) {
      var li = document.createElement('li');
      li.className = 'swatch';
      li.style.backgroundColor = hex;
      li.style.color = PS.textOn(hex);
      var code = document.createElement('span');
      code.textContent = hex;
      li.appendChild(code);
      list.appendChild(li);
    });

    var open = document.getElementById('open');
    if (android) {
      open.href = PS.intentUrl(palette);
      open.hidden = false;
    }

    var copy = document.getElementById('copy');
    var status = document.getElementById('status');
    copy.addEventListener('click', function () {
      var text = palette.colors.join(' ');
      var done = function () { status.textContent = 'Copied ' + palette.colors.length + ' colors'; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { status.textContent = text; });
      } else {
        status.textContent = text;
      }
    });

    // A new palette in the same tab (only the '#…' part changed): show it.
    window.addEventListener('hashchange', function () { location.reload(); });
  })();
}
