/* acacia-all.js - every Acacia helper script in ONE file (load in <head>, before supabase-js).
 * Order: theme+session, appearance, row actions, what's new, support chat, sidebar tools, sign-out, help. */

;/* ===== acacia-theme.js ===== */
/* Session header installer. It lives in the first script of the page so window.fetch is wrapped BEFORE supabase-js or any app code
   captures it. Same block as Books; guarded by "if (w.AcxSession) return" so it only installs once. */
/* ===== merged from acacia-session.js ===== */
/* acacia-session.js - sends the Acacia session token with every Supabase request.
 * Load FIRST in <head> (before supabase-js / any app script). Tokens come from the acx_login RPC. */
(function (w) {
  'use strict';
  if (w.AcxSession) return;
  var BASE = 'https://xglsampckermarjpczdf.supabase.co/rest/v1/';
  var ANON = 'sb_publishable_x-dPR7pzhvJgag9soW0I8w_yfKTmi6A';
  var KEY = 'acx_sessions', MAX = 8, rawFetch = w.fetch;

  function list() { try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter(function (t) { return /^[0-9a-f]{64}$/.test(t); }) : []; } catch (e) { return []; } }
  function save(a) { try { if (a.length) localStorage.setItem(KEY, JSON.stringify(a.slice(-MAX))); else localStorage.removeItem(KEY); } catch (e) {} }
  function add(t) { if (!/^[0-9a-f]{64}$/.test(String(t || ''))) return; var a = list().filter(function (x) { return x !== t; }); a.push(t); save(a); }
  function clear(logout) {
    var a = list(); save([]);
    if (logout && rawFetch) a.forEach(function (t) {
      try { rawFetch.call(w, BASE + 'rpc/acx_logout', { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: t }), keepalive: true }); } catch (e) {}
    });
  }

  if (rawFetch) w.fetch = function (input, init) {
    var inBase = false;
    try {
      var a = list();
      var url = typeof input === 'string' ? input : (input && input.url) || String(input || '');
      inBase = url.indexOf(BASE) === 0;
      if (a.length && inBase) {
        if (typeof Request !== 'undefined' && input instanceof Request) {
          var h = new Headers(input.headers); h.set('x-acx-session', a.join(',')); input = new Request(input, { headers: h });
        } else {
          init = Object.assign({}, init); var hh = new Headers(init.headers || {}); hh.set('x-acx-session', a.join(',')); init.headers = hh;
        }
      }
    } catch (e) {}
    var pr = rawFetch.call(this, input, init);
    if (inBase) pr = pr.then(function (res) {
      /* the database refused the request because this browser has no valid session token: ask for the password once */
      try { if (res && (res.status === 401 || res.status === 403)) res.clone().text().then(function (t) { if (/42501|Not signed in for this company/.test(t)) askLogin(); }).catch(function () {}); } catch (e) {}
      return res;
    });
    return pr;
  };

  /* Ask the server to check a login. Returns {status:'ok'|'denied'|'missing'|'error', rows:[...]}; rows carry no password fields and one 'session' each.
     Nothing is stored: the caller decides which row to accept and calls add(row.session). */
  var recent = { k: '', t: 0 };
  async function login(email, password, company) {
    try {
      var em = String(email || '').trim().toLowerCase();
      var r = await rawFetch.call(w, BASE + 'rpc/acx_login', { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + ANON, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_email: em, p_password: password, p_company: company || null }) });
      if (r.status === 404) return { status: 'missing', rows: [] };
      if (!r.ok) return { status: 'error', rows: [] };
      var rows = await r.json(); rows = Array.isArray(rows) ? rows : [];
      if (rows.length) recent = { k: em, t: Date.now() };
      return { status: rows.length ? 'ok' : 'denied', rows: rows };
    } catch (e) { return { status: 'network', rows: [] }; }
  }

  /* For apps whose own login runs in the browser (Books): after it succeeds, ask the server for a session. */
  async function start(email, password, company) {
    if (recent.k && recent.k === String(email || '').trim().toLowerCase() && Date.now() - recent.t < 60000) return true;   /* login() just did this */
    try {
      var r = await rawFetch.call(w, BASE + 'rpc/acx_login', { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + ANON, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_email: String(email || '').trim().toLowerCase(), p_password: password, p_company: company || null }) });
      if (!r.ok) return false;
      var rows = await r.json(); if (!Array.isArray(rows) || !rows.length) return false;
      rows.forEach(function (x) { if (x && x.session) add(x.session); });
      return true;
    } catch (e) { return false; }
  }

  /* Books: check the password on the server first. Only when acx_login is missing or unreachable does it use the old
     'fallback' (which reads the account row). Returns the account data to merge into the local users list, or null. */
  async function accountFirst(email, company, fallback) {
    var pass = ''; try { pass = String((w.document.getElementById('loginPass') || {}).value || '').trim(); } catch (e) {}
    if (!pass) return fallback();
    var res = await login(email, pass, company);
    if (res.status === 'missing' || res.status === 'network') return fallback();
    if (res.status !== 'ok') return null;
    var row = res.rows[0];
    if (company && w.acxCompanyMatches) {
      var m = res.rows.filter(function (x) { var d = Object.assign({}, x.data || {}); d.companyId = d.companyId || x.company_id; return w.acxCompanyMatches(d, company); })[0];
      if (m) row = m;
    }
    var u = Object.assign({}, row.data || {}); u.companyId = u.companyId || row.company_id;
    /* the server just confirmed this password, so keep a salted hash of it on this device for the app's own local check */
    var sb = new Uint8Array(16); w.crypto.getRandomValues(sb);
    var salt = Array.prototype.map.call(sb, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    var dig = await w.crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pass));
    u.passwordHash = Array.prototype.map.call(new Uint8Array(dig), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    u.passwordSalt = salt; delete u.password;
    if (row.session) add(row.session);
    return u;
  }

  /* Someone who signed in before sessions existed (or whose 30-day session ended) has no token. Ask for the password once, get one. */
  var asking = false, lastAsk = 0;
  function who() {
    var ks = ['loggedInUser', 'acacia_session', 'pos_session'];
    for (var i = 0; i < ks.length; i++) {
      try { var u = JSON.parse(localStorage.getItem(ks[i]) || 'null'); var em = u && (u.email || u.login_id || u.username); var co = u && (u.companyId || u.company_id);
        if (em && co) return { email: String(em), company: String(co) }; } catch (e) {}
    }
    return null;
  }
  function askLogin() {
    var u = who();
    if (asking || !u || !w.document || !w.document.body || Date.now() - lastAsk < 60000) return;
    asking = true; lastAsk = Date.now();
    var d = w.document, o = d.createElement('div');
    o.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:grid;place-items:center;font-family:inherit';
    o.innerHTML = '<div style="background:#fff;color:#111;border-radius:12px;padding:20px;width:min(380px,92vw);box-shadow:0 12px 40px #0006"><b style="font-size:16px">Confirm your password</b>' +
      '<p style="font-size:13px;margin:8px 0">To keep your data syncing securely, enter the password for <b class="acxWho"></b>.</p>' +
      '<input type="password" class="acxPw" autocomplete="current-password" style="width:100%;height:40px;padding:0 10px;border:1px solid #888;border-radius:8px;font:inherit;box-sizing:border-box;color:#111;background:#fff">' +
      '<p class="acxErr" style="color:#c00;font-size:12px;min-height:16px;margin:6px 0"></p>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="acxLater" style="padding:8px 14px;border-radius:8px;border:1px solid #888;background:#fff;color:#111;cursor:pointer">Later</button>' +
      '<button type="button" class="acxGo" style="padding:8px 14px;border-radius:8px;border:0;background:#1e3a8a;color:#fff;cursor:pointer">Continue</button></div></div>';
    d.body.appendChild(o);
    o.querySelector('.acxWho').textContent = u.email;
    var pw = o.querySelector('.acxPw'), er = o.querySelector('.acxErr');
    function close(later) { try { o.remove(); } catch (e) {} asking = false; if (later) lastAsk = Date.now() + 540000; }
    async function go() {
      if (!pw.value) return; er.textContent = 'Checking...';
      var res = await login(u.email, pw.value, u.company);
      if (res.status === 'ok') { res.rows.forEach(function (x) { if (x && x.session) add(x.session); }); close(false); }
      else er.textContent = res.status === 'denied' ? 'That password is not correct.' : 'Could not reach the server. Try again.';
    }
    o.querySelector('.acxGo').onclick = go;
    o.querySelector('.acxLater').onclick = function () { close(true); };
    pw.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
    setTimeout(function () { try { pw.focus(); } catch (e) {} }, 50);
  }

  w.AcxSession = { add: add, list: list, clear: clear, start: start, login: login, accountFirst: accountFirst, ask: askLogin };
})(window);

/* Acacia Theme - one place for Light / Dark / System Default, same as Books.
 * The choice is picked in Settings > Appearance (card added by acacia-appearance.js) and is
 * remembered on this device in localStorage "acacia_theme_pref" ("light" | "dark" | "system").
 * It replaces the little moon/sun buttons that used to sit on the home pages and in the headers.
 *
 * Works with every way the apps already style dark mode:
 *   html[data-theme="dark"]  ·  body.dark (Mail)  ·  #homePage.hp-dark (Expenses home page)
 * and keeps the old per-app keys in step so nothing fights it on the next page load.
 */
(function () {
  if (window.AcaciaTheme) return;
  var KEY = "acacia_theme_pref";
  var root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  /* first run: pick up whatever the old toggles had saved so nobody's choice is lost */
  function migrate() {
    var v;
    v = lsGet("acacia_theme") || lsGet("acacia-payroll-theme") || lsGet("acxTheme") || lsGet("acacia_home_theme");
    if (v === "dark" || v === "light") return v;
    v = lsGet("pos_theme");
    if (v === "dark" || v === "light") return v;
    if (v === "auto") return "system";
    try {
      var m = JSON.parse(lsGet("acacia_mail_settings") || "{}").theme;
      if (m === "Dark") return "dark";
      if (m === "System") return "system";
    } catch (e) {}
    return "light";
  }

  function get() {
    var v = lsGet(KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
    return migrate();
  }
  function resolve(p) {
    if (p === "system") return mq && mq.matches ? "dark" : "light";
    return p === "dark" ? "dark" : "light";
  }

  /* keep the old keys in step so each app's own start-up code agrees with the choice */
  function syncLegacy(p, r) {
    lsSet("acacia_theme", r);
    lsSet("acacia-payroll-theme", r);
    lsSet("acxTheme", r);
    lsSet("acacia_home_theme", r);
    if (lsGet("pos_theme") !== null || lsGet("posTheme") !== null || document.getElementById("themeSel")) {
      lsSet("pos_theme", p === "system" ? "auto" : p);
    }
    try {
      var raw = lsGet("acacia_mail_settings");
      if (raw !== null || document.getElementById("stTheme")) {
        var s = JSON.parse(raw || "{}") || {};
        s.theme = p === "dark" ? "Dark" : p === "system" ? "System" : "Light";
        lsSet("acacia_mail_settings", JSON.stringify(s));
      }
    } catch (e) {}
  }

  function paint(p) {
    var r = resolve(p);
    root.setAttribute("data-theme", r);
    root.setAttribute("data-theme-choice", p);
    root.style.colorScheme = r;
    var dark = r === "dark";
    if (document.body) {
      document.body.classList.toggle("dark", dark);
      var hp = document.getElementById("homePage");
      if (hp) hp.classList.toggle("hp-dark", dark);
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && meta.getAttribute("data-acx-orig") === null) meta.setAttribute("data-acx-orig", meta.getAttribute("content") || "");
    if (meta) meta.setAttribute("content", dark ? "#0b1220" : (meta.getAttribute("data-acx-orig") || "#1e3a8a"));
    var sel = document.getElementById("stTheme");
    if (sel) sel.value = p === "dark" ? "Dark" : p === "system" ? "System" : "Light";
    markCards(p);
    return r;
  }

  function markCards(p) {
    var cards = document.querySelectorAll("[data-acx-theme-choice]");
    for (var i = 0; i < cards.length; i++) {
      var on = cards[i].getAttribute("data-acx-theme-choice") === p;
      cards[i].classList.toggle("acx-theme-active", on);
      var c = cards[i].querySelector(".acx-theme-check");
      if (c) c.style.display = on ? "block" : "none";
    }
  }

  function set(p) {
    if (p !== "light" && p !== "dark" && p !== "system") p = "light";
    lsSet(KEY, p);
    var r = paint(p);
    syncLegacy(p, r);
    try { window.dispatchEvent(new CustomEvent("acacia-theme-change", { detail: { choice: p, theme: r } })); } catch (e) {}
  }

  /* the old toggle buttons are retired - hidden everywhere, theme now lives in Settings */
  var st = document.createElement("style");
  st.textContent =
    ".hp-theme,.themeToggle,#themeToggle,#themeBtn,#darkToggle,.theme-toggle,.auth-theme-toggle,#themeToggleBtn,#authThemeToggleBtn,#themeSel,.theme-row{display:none!important}";
  (document.head || root).appendChild(st);

  var initial = get();
  paint(initial);
  syncLegacy(initial, resolve(initial));

  document.addEventListener("DOMContentLoaded", function () {
    var p0 = get(); syncLegacy(p0, paint(p0));
    /* Mail keeps its own "Interface theme" select in Settings - keep it in step, and hide the duplicate */
    var sel = document.getElementById("stTheme");
    if (sel) {
      sel.style.display = "none";
      var lb = sel.previousElementSibling;
      if (lb && lb.tagName === "LABEL") lb.style.display = "none";
    }
  });
  window.addEventListener("load", function () { var p1 = get(); syncLegacy(p1, paint(p1)); });

  if (mq) {
    var onSys = function () { if (get() === "system") { var p = "system"; syncLegacy(p, paint(p)); } };
    if (mq.addEventListener) mq.addEventListener("change", onSys); else if (mq.addListener) mq.addListener(onSys);
  }

  /* the Appearance card (and Mail's old select) call in here */
  document.addEventListener("click", function (e) {
    var t = e.target && e.target.closest ? e.target.closest("[data-acx-theme-choice]") : null;
    if (t) set(t.getAttribute("data-acx-theme-choice"));
  });
  document.addEventListener("change", function (e) {
    if (e.target && e.target.id === "stTheme") {
      var v = e.target.value;
      set(v === "Dark" ? "dark" : v === "System" ? "system" : "light");
    }
  });
  /* other tabs / windows of the same app follow along */
  window.addEventListener("storage", function (e) { if (e.key === KEY) paint(get()); });

  window.AcaciaTheme = { get: get, set: set, resolve: function () { return resolve(get()); } };
})();

;/* ===== (appearance settings) ===== */
window.ACACIA_APPEARANCE = window.ACACIA_APPEARANCE || {sidebar:'aside.w-60',items:'aside.w-60 .nav-btn'};

;/* ===== acacia-appearance.js ===== */
/* Acacia Appearance - sidebar colour, sidebar text colour, font and font size.
 * Same feature as the Appearance card in the Developer site, shared by every module.
 *
 * Each site sets, BEFORE loading this file:
 *   window.ACACIA_APPEARANCE = { sidebar: '.sidebar', items: '.sidebar .nav-item' };
 * and puts <div data-acacia-appearance></div> wherever the Appearance card should show.
 * Settings are saved in localStorage ("acacia_appearance") and applied on every page load.
 * The right-hand tools bar (#acxsbBar from acacia-sidebar.js, or Plans' own #rightSidebar) follows the same
 * sidebar colour / text colour / font / font size. Override with window.ACACIA_APPEARANCE.rightbar / rightitems.
 * Anything left unset keeps the site's original look.
 */
(function () {
  var CFG = window.ACACIA_APPEARANCE || {};
  var KEY = "acacia_appearance";
  var SB = CFG.sidebar || ".sidebar";
  var IT = CFG.items || (SB + " button, " + SB + " a, " + SB + " .nav-item");
  var RB = CFG.rightbar || "#acxsbBar, #rightSidebar";
  var RBI = CFG.rightitems || "#acxsbBar button, #rightSidebar button, #rightSidebar a";
  /* out-rank the site stylesheet (style.css pins aside.w-60 with !important and loads after this file) */
  function pre(list) { return list.split(",").map(function (x) { return "html body " + x.trim(); }).join(","); }
  function sel(list, suffix) { return list.split(",").map(function (x) { return x.trim() + (suffix || ""); }).join(","); }
  var PRESETS = [
    ["#0A1615", "#E7ECEB"], ["#0E2B29", "#E7ECEB"], ["#22615D", "#F1F7F6"], ["#1e3a8a", "#E8EEFF"],
    ["#4c1d95", "#F1E9FF"], ["#7f1d1d", "#FFEDED"], ["#374151", "#F3F4F6"], ["#ffffff", "#0e2b29"]
  ];
  var FONTS = [
    ["Default", [["", "Site default"]]],
    ["A", [["'Aptos', Calibri, system-ui, sans-serif", "Aptos"], ["'Arial', Helvetica, sans-serif", "Arial"], ["'Arial Black', 'Arial Black', Gadget, sans-serif", "Arial Black"]]],
    ["B", [["'Bahnschrift', 'Segoe UI', system-ui, sans-serif", "Bahnschrift"], ["'Baskerville', 'Baskerville Old Face', Georgia, serif", "Baskerville"], ["'Book Antiqua', Palatino, 'Palatino Linotype', serif", "Book Antiqua"]]],
    ["C", [["'Calibri', Candara, sans-serif", "Calibri"], ["'Cambria', 'Hoefler Text', 'Liberation Serif', Georgia, serif", "Cambria"], ["'Century Gothic', 'URW Gothic', 'Avant Garde', sans-serif", "Century Gothic"]]],
    ["D", [["'Dubai', 'Segoe UI', Tahoma, sans-serif", "Dubai"]]],
    ["E", [["'Ebrima', 'Segoe UI', sans-serif", "Ebrima"], ["'Elephant', Georgia, serif", "Elephant"], ["'Engravers MT', 'Engravers MT', Georgia, serif", "Engravers MT"]]],
    ["F", [["'Forte', 'Brush Script MT', cursive", "Forte"], ["'Franklin Gothic', 'Franklin Gothic Medium', 'Arial Narrow', sans-serif", "Franklin Gothic"], ["'Freestyle Script', 'Brush Script MT', cursive", "Freestyle Script"]]],
    ["G", [["'Garamond', Georgia, serif", "Garamond"], ["'Georgia', 'Times New Roman', serif", "Georgia"], ["'Gill Sans MT', 'Gill Sans', Calibri, sans-serif", "Gill Sans MT"]]],
    ["H", [["'Haettenschweiler', Impact, 'Arial Narrow Bold', sans-serif", "Haettenschweiler"], ["'Helvetica', Arial, sans-serif", "Helvetica"], ["'High Tower Text', Georgia, serif", "High Tower Text"]]],
    ["I", [["'Impact', Haettenschweiler, 'Arial Narrow Bold', sans-serif", "Impact"], ["'Ink Free', 'Segoe Print', 'Comic Sans MS', cursive", "Ink Free"], ["'Inter', system-ui, sans-serif", "Inter"]]],
    ["J", [["'Javanese Text', 'Segoe UI', serif", "Javanese Text"], ["'Jokerman', 'Comic Sans MS', fantasy", "Jokerman"], ["'Juice ITC', 'Comic Sans MS', fantasy", "Juice ITC"]]],
    ["K", [["'Kristen ITC', 'Comic Sans MS', cursive", "Kristen ITC"], ["'Kunstler Script', 'Brush Script MT', cursive", "Kunstler Script"]]],
    ["L", [["'Lato', system-ui, sans-serif", "Lato"], ["'Lucida Console', 'Courier New', monospace", "Lucida Console"], ["'Lucida Sans', 'Lucida Grande', 'Lucida Sans Unicode', sans-serif", "Lucida Sans"]]],
    ["M", [["'Merriweather', Georgia, serif", "Merriweather"], ["'Microsoft Sans Serif', Tahoma, sans-serif", "Microsoft Sans Serif"], ["'Montserrat', system-ui, sans-serif", "Montserrat"]]],
    ["N", [["'Noto Sans', system-ui, sans-serif", "Noto Sans"], ["'Noto Serif', Georgia, serif", "Noto Serif"], ["'Nunito', system-ui, sans-serif", "Nunito"]]],
    ["O", [["'OCR A Extended', 'OCR A Std', 'Courier New', monospace", "OCR A Extended"], ["'Old English Text MT', UnifrakturCook, 'Old English Text MT', fantasy", "Old English Text MT"], ["'Open Sans', system-ui, sans-serif", "Open Sans"]]],
    ["P", [["'Palatino Linotype', Palatino, serif", "Palatino Linotype"], ["'Playfair Display', Georgia, serif", "Playfair Display"], ["'Poppins', system-ui, sans-serif", "Poppins"]]],
    ["Q", [["'Quicksand', system-ui, sans-serif", "Quicksand"]]],
    ["R", [["'Roboto', system-ui, sans-serif", "Roboto"], ["'Roboto Mono', ui-monospace, 'Courier New', monospace", "Roboto Mono"], ["'Rockwell', 'Rockwell Extra Bold', Georgia, serif", "Rockwell"]]],
    ["S", [["'Segoe UI', Roboto, sans-serif", "Segoe UI"], ["'Sitka', 'Sitka Text', Georgia, serif", "Sitka"], ["'Stencil', 'Stencil Std', Impact, sans-serif", "Stencil"]]],
    ["T", [["'Tahoma', Geneva, sans-serif", "Tahoma"], ["'Times New Roman', Times, serif", "Times New Roman"], ["'Trebuchet MS', sans-serif", "Trebuchet MS"]]],
    ["V", [["'Verdana', Geneva, sans-serif", "Verdana"], ["'Viner Hand ITC', 'Brush Script MT', cursive", "Viner Hand ITC"], ["'Vivaldi', 'Brush Script MT', cursive", "Vivaldi"]]],
    ["W", [["'Wide Latin', 'Arial Black', Impact, sans-serif", "Wide Latin"], ["'Wingdings', Wingdings, 'Webdings', sans-serif", "Wingdings"]]],
    ["Y", [["'Yu Gothic', 'Yu Gothic UI', 'Meiryo', sans-serif", "Yu Gothic"]]]
  ];
  var SIZES = [["", "Site default"], ["0.7rem", "Extra small"], ["0.8rem", "Small"], ["1rem", "Large"], ["1.125rem", "Extra large"], ["1.25rem", "Huge"]];
  var WEBFONT_URL = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Lato:wght@400;700&family=Merriweather:wght@400;700&family=Montserrat:wght@400;500;600&family=Noto+Sans:wght@400;500;700&family=Noto+Serif:wght@400;700&family=Nunito:wght@400;600;700&family=Open+Sans:wght@400;600;700&family=Playfair+Display:wght@400;600&family=Poppins:wght@400;500;600&family=Quicksand:wght@400;500;600&family=Roboto:wght@400;500;700&family=Roboto+Mono:wght@400;500&display=swap";

  function get() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
  function save(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} }

  var WEBNAMES = ["Inter", "Lato", "Merriweather", "Montserrat", "Noto Sans", "Noto Serif", "Nunito", "Open Sans", "Playfair Display", "Poppins", "Quicksand", "Roboto", "Roboto Mono"];
  function loadWebFont(font) {
    if (!font || document.getElementById("acap-fonts")) return;
    var first = (font.split(",")[0] || "").replace(/['"]/g, "").trim();
    if (WEBNAMES.indexOf(first) < 0) return;
    var l = document.createElement("link");
    l.id = "acap-fonts"; l.rel = "stylesheet"; l.href = WEBFONT_URL;
    document.head.appendChild(l);
  }

  /* ---------- apply ---------- */
  function css(a) {
    var out = [];
    var bg = a.sbBg, tx = a.sbText;
    if (bg && !tx) {
      var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(bg);
      if (m) { var L = (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255; tx = L > 0.6 ? "#0e2b29" : "#f3f6f5"; }
    }
    if (bg) out.push(pre(SB) + "," + pre(RB) + "{background:" + bg + " !important;}");
    if (tx) {
      out.push(pre(SB) + "," + pre(sel(SB, " *:not(svg):not(svg *)")) + "{color:" + tx + " !important;}");
      out.push(RB.split(",").map(function (x) { x = "html body " + x.trim(); return x + "," + x + " *:not(svg):not(svg *):not(#acxsbBadge)"; }).join(",") + "{color:" + tx + " !important;}");
      out.push(pre(SB) + " .disabled{opacity:.5;}");
      out.push(pre(sel(RBI)) + "{background:transparent !important;}");
      out.push(pre(sel(RBI, ":hover")) + "," + pre(sel(RBI, ".on")) + "{background:color-mix(in srgb," + tx + " 18%,transparent) !important;}");
      /* the site stylesheet pins .nav-btn text to a pale colour; out-rank it so the chosen/auto text colour shows on any sidebar colour */
      out.push(IT.split(",").map(function (x) { x = "html body " + x.trim(); return x + "," + x + ".active," + x + ":hover"; }).join(",") + "{color:" + tx + " !important;}");
      out.push(SB.split(",").map(function (x) { return "html body " + x.trim() + " .text-slate-400"; }).join(",") + "{color:" + tx + " !important;opacity:.7;}");
      out.push(pre(IT) + "{background:transparent !important;}");
      out.push(IT.split(",").map(function (s) { return "html body " + s.trim() + ":hover"; }).join(",") + "{background:color-mix(in srgb," + tx + " 14%,transparent) !important;}");
      out.push(IT.split(",").map(function (s) { s = "html body " + s.trim(); return s + ".active," + s + ".sb-active"; }).join(",") + "{background:color-mix(in srgb," + tx + " 24%,transparent) !important;}");
    } else if (bg) {
      /* background changed but text left alone: keep a readable default */
    }
    if (a.font) out.push("body,body *:not(i):not(.fa):not(svg):not(svg *){font-family:" + a.font + " !important;}");
    if (a.fs) {
      out.push("body p,body td,body th,body li,body label,body input,body select,body textarea,body button,body a,body small," + SB + " *:not(svg):not(svg *)," + RB.split(",").map(function (x) { return x.trim() + " *:not(svg):not(svg *)"; }).join(",") + "{font-size:" + a.fs + " !important;}");
    }
    return out.join("\n");
  }
  function apply() {
    var a = get();
    var st = document.getElementById("acap-style");
    if (!st) { st = document.createElement("style"); st.id = "acap-style"; (document.head || document.documentElement).appendChild(st); }
    st.textContent = css(a);
    if (st.parentNode && st.parentNode.lastElementChild !== st) st.parentNode.appendChild(st);
    fixContrast(a, st);
    if (a.font) loadWebFont(a.font);
    syncControls();
  }
  /* If the left sidebar text can't be read against its background (e.g. dark text saved on a dark sidebar),
     re-apply with an automatic light/dark text colour. Nothing is saved; the picker still shows your choice. */
  function rgbOf(c) { var m = /rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?/.exec(c || ""); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null; }
  function lumOf(r) { var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r[0]) + 0.7152 * f(r[1]) + 0.0722 * f(r[2]); }
  function fixContrast(a, st) {
    try {
      var sb = document.querySelector(SB.split(",")[0]);
      if (!sb) return;
      var bg = null, n = sb;
      while (n && n.nodeType === 1) { var c = rgbOf(getComputedStyle(n).backgroundColor); if (c && c[3] > 0.5) { bg = c; break; } n = n.parentElement; }
      if (!bg) bg = [255, 255, 255, 1];
      var it = document.querySelector(IT.split(",")[0]);
      var fg = rgbOf(getComputedStyle(it || sb).color);
      if (!fg) return;
      var l1 = lumOf(bg), l2 = lumOf(fg), ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      if (ratio >= 3) return;
      var b = {}; for (var k in a) b[k] = a[k];
      b.sbText = l1 > 0.4 ? "#0e2b29" : "#f3f6f5";
      st.textContent = css(b);
    } catch (e) {}
  }

  /* ---------- UI ---------- */
  function toHex(c) {
    var m = /rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(c || "");
    if (!m) return null;
    return "#" + [m[1], m[2], m[3]].map(function (n) { return ("0" + (+n).toString(16)).slice(-2); }).join("");
  }
  function siteDefaults() {
    var d = { bg: "#0a1615", text: "#e7eceb" };
    try {
      var s = document.querySelector(SB.split(",")[0]);
      if (s) {
        /* temporarily read the original look: computed values already include overrides only if set */
        var cs = getComputedStyle(s);
        d.bg = toHex(cs.backgroundColor) || d.bg;
        d.text = toHex(cs.color) || d.text;
        var it = document.querySelector(IT.split(",")[0]);
        if (it) d.text = toHex(getComputedStyle(it).color) || d.text;
      }
    } catch (e) {}
    return d;
  }
  function esc(s) { return String(s).replace(/"/g, "&quot;"); }
  /* ---------- Theme picker (Light / Dark / System Default) - same cards as Books > Settings ---------- */
  var THEMES = [
    ["light", "Light", "#f8fafc", "#2563eb"],
    ["dark", "Dark", "#111827", "#60a5fa"],
    ["system", "System Default", "#ffffff", "#6b7280"]
  ];
  function themeHTML() {
    var cur = (window.AcaciaTheme && window.AcaciaTheme.get()) || "light";
    return '<div><label class="acap-l">Theme</label><div class="acx-theme-grid">' + THEMES.map(function (t) {
      var on = t[0] === cur;
      return '<button type="button" class="acx-theme-card' + (on ? " acx-theme-active" : "") + '" data-acx-theme-choice="' + t[0] + '">' +
        '<span class="acx-theme-check" style="display:' + (on ? "block" : "none") + '">\u2713</span>' +
        '<span class="acx-theme-swatch"><span style="background:' + t[2] + '"></span><span style="background:' + t[3] + '"></span></span>' +
        '<span class="acx-theme-label">' + t[1] + '</span></button>';
    }).join("") + '</div></div>';
  }
  function cardHTML() {
    loadWebFont("'Inter'");
    var fonts = FONTS.map(function (g) {
      return '<optgroup label="' + g[0] + '">' + g[1].map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] ? ' style="font-family:' + esc(o[0]) + '"' : "") + ">" + o[1] + "</option>"; }).join("") + "</optgroup>";
    }).join("");
    var sizes = SIZES.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + "</option>"; }).join("");
    var sw = PRESETS.map(function (p, i) { return '<button type="button" class="acap-sw" data-acap-preset="' + i + '" title="' + p[0] + '" style="background:' + p[0] + '"></button>'; }).join("");
    return '' +
      '<div class="acap-card">' +
      '<div class="acap-head"><h3>🎨 Appearance</h3><span class="acap-tag">Theme</span></div>' +
      '<div class="acap-body">' +
      themeHTML() +
      '<div><label class="acap-l">Sidebar colour</label><div class="acap-row"><input type="color" data-acap="sbBg"><span class="acap-v" data-acap-val="sbBg"></span></div><div class="acap-sws">' + sw + '</div></div>' +
      '<div><label class="acap-l">Sidebar text colour</label><div class="acap-row"><input type="color" data-acap="sbText"><span class="acap-v" data-acap-val="sbText"></span></div></div>' +
      '<div><label class="acap-l">Font</label><select data-acap="font">' + fonts + '</select></div>' +
      '<div><label class="acap-l">Font size</label><select data-acap="fs">' + sizes + '</select></div>' +
      '<button type="button" class="acap-reset" data-acap-reset>Reset appearance</button>' +
      '<p class="acap-note">Changes apply instantly and are remembered on this device.</p>' +
      '</div></div>';
  }
  function syncControls() {
    var a = get(), d = null;
    document.querySelectorAll("[data-acap]").forEach(function (el) {
      var k = el.getAttribute("data-acap"), v = a[k];
      if (el.type === "color") {
        if (!v) { d = d || siteDefaults(); v = k === "sbBg" ? d.bg : d.text; }
        el.value = v;
      } else { el.value = v || ""; }
    });
    document.querySelectorAll("[data-acap-val]").forEach(function (el) {
      var k = el.getAttribute("data-acap-val");
      el.textContent = a[k] || "site default";
    });
  }
  function mount() {
    document.querySelectorAll("[data-acacia-appearance]:not([data-acap-ready])").forEach(function (el) {
      el.setAttribute("data-acap-ready", "1");
      el.innerHTML = cardHTML();
    });
    syncControls();
    if (window.AcaciaTheme) window.AcaciaTheme.set(window.AcaciaTheme.get());
  }
  function setKey(k, v) {
    var a = get();
    if (v) a[k] = v; else delete a[k];
    save(a); apply();
  }

  document.addEventListener("input", function (e) {
    var el = e.target; if (!el || !el.getAttribute) return;
    var k = el.getAttribute("data-acap");
    if (k && el.type === "color") setKey(k, el.value);
  });
  document.addEventListener("change", function (e) {
    var el = e.target; if (!el || !el.getAttribute) return;
    var k = el.getAttribute("data-acap");
    if (k && el.tagName === "SELECT") setKey(k, el.value);
  });
  document.addEventListener("click", function (e) {
    var t = e.target.closest ? e.target.closest("[data-acap-preset],[data-acap-reset]") : null;
    if (!t) return;
    if (t.hasAttribute("data-acap-reset")) { try { localStorage.removeItem(KEY); } catch (x) {} apply(); return; }
    var p = PRESETS[+t.getAttribute("data-acap-preset")];
    var a = get(); a.sbBg = p[0]; a.sbText = p[1]; save(a); apply();
  });

  /* ---------- styles for the card (neutral, works on any site/theme) ---------- */
  var base = document.createElement("style");
  base.id = "acap-base";
  base.textContent =
      ".acx-theme-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:10px;margin-top:6px}" +
      ".acx-theme-card{position:relative;text-align:left;padding:8px;border:2px solid rgba(128,128,128,.3);border-radius:10px;background:transparent;color:inherit;cursor:pointer;font:inherit;transition:box-shadow .15s,border-color .15s}" +
      ".acx-theme-card:hover{box-shadow:0 2px 8px rgba(0,0,0,.15)}" +
      ".acx-theme-card.acx-theme-active{border-color:#2563eb;box-shadow:0 0 0 2px #2563eb inset}" +
      ".acx-theme-swatch{display:flex;height:2.5rem;width:100%;border-radius:.5rem;overflow:hidden;border:1px solid rgba(0,0,0,.1)}" +
      ".acx-theme-swatch span{flex:1}.acx-theme-swatch span:last-child{flex:0 0 30%}" +
      ".acx-theme-check{position:absolute;top:6px;right:8px;font-size:13px;font-weight:700;color:#2563eb;z-index:1}" +
      ".acx-theme-label{display:block;margin-top:8px;font-size:13px;font-weight:600}" +
    ".acap-card{border:1px solid rgba(128,128,128,.28);border-radius:10px;padding:18px 20px;max-width:560px;background:transparent;color:inherit;margin-bottom:16px}" +
    ".acap-head{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(128,128,128,.22);padding-bottom:10px;margin-bottom:14px}" +
    ".acap-head h3{margin:0;font-size:15px;font-weight:700}" +
    ".acap-tag{font-size:11px;padding:2px 8px;border-radius:5px;background:rgba(128,128,128,.16)}" +
    ".acap-body{display:flex;flex-direction:column;gap:14px}" +
    ".acap-l{display:block;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;opacity:.7;margin-bottom:5px}" +
    ".acap-row{display:flex;align-items:center;gap:10px}" +
    ".acap-row input[type=color]{width:56px;height:36px;padding:2px;border:1px solid rgba(128,128,128,.4);border-radius:6px;background:transparent;cursor:pointer}" +
    ".acap-v{font-size:12px;opacity:.65}" +
    ".acap-sws{display:flex;flex-wrap:wrap;gap:7px;margin-top:8px}" +
    ".acap-sw{width:26px;height:26px;border-radius:50%;border:2px solid rgba(128,128,128,.45);padding:0;cursor:pointer}" +
    ".acap-sw:hover{transform:scale(1.12)}" +
    ".acap-card select{width:100%;padding:8px 10px;border:1px solid rgba(128,128,128,.4);border-radius:7px;background:transparent;color:inherit;font-size:13px}" +
    ".acap-card select option,.acap-card select optgroup{color:#222;background:#fff}" +
    ".acap-reset{width:100%;padding:9px 12px;border:1px solid rgba(128,128,128,.45);border-radius:7px;background:transparent;color:inherit;font-size:13px;cursor:pointer}" +
    ".acap-reset:hover{background:rgba(128,128,128,.12)}" +
    ".acap-note{margin:0;font-size:11.5px;opacity:.6}";
  (document.head || document.documentElement).appendChild(base);

  /* ---------- boot ---------- */
  apply();
  function recheck() {
    var st = document.getElementById("acap-style"); if (!st) return;
    var a = get(), base = css(a);
    if (st.textContent !== base) st.textContent = base;
    var before = st.textContent; fixContrast(a, st);
  }
  function boot() {
    mount(); apply();
    setTimeout(recheck, 500); setInterval(recheck, 2000);
    try {
      new MutationObserver(function () {
        if (document.querySelector("[data-acacia-appearance]:not([data-acap-ready])")) mount();
      }).observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();

  window.AcaciaAppearance = { apply: apply, mount: mount, reset: function () { try { localStorage.removeItem(KEY); } catch (e) {} apply(); } };
})();

;/* ===== acacia-actions.js ===== */
/* acacia-actions.js ? the same row action buttons Books uses, in the Books style:
 *   [Edit] [Delete] [Preview] [Share] [More ? ? Email ? Preview Email ? Clone]
 * Usage inside a table row template:
 *   ${ACX_ACT({ view:"openX('id')", edit:"openEditX('id')", clone:"cloneX('id')", del:"deleteX('id')" })}
 * Each value is the JavaScript to run on click. Leave edit / clone / del out and that button is not drawn.
 * Preview, Share, Email and Preview Email are always drawn. When no `view` is given, Preview opens a
 * details card built from the row itself. Email / Preview Email / Share also read the row itself
 * (table headers + cells), so they work on every table without extra wiring.
 * Optional: spec.email = "someone@x.com" pre-fills the recipient; spec.title = "Invoice INV-001" sets the subject.
 * Clicks never bubble to the row, so rows that open a detail page on click keep working.
 * Shared file: Plans, Inventory, Sell, CRM, Expenses, Projects and Payroll (same file). */
(function (w) {
  'use strict';
  if (w.ACX_ACT && w.ACX_ACT.__v3) return;

  var css = document.createElement('style');
  css.textContent =
    '.acx-actions{display:inline-flex;align-items:center;gap:4px;white-space:nowrap;position:relative;flex-wrap:nowrap}' +
    '.acx-act{display:inline-flex;align-items:center;justify-content:center;border:1px solid #1e3a8a;background:#1e3a8a;color:#fff;' +
    'font-weight:700;font-size:12px;line-height:1;padding:6px 7px;border-radius:4px;cursor:pointer;transition:background .12s}' +
    '.acx-act:hover{background:#1e40af}.acx-act:focus-visible{outline:2px solid #2563eb;outline-offset:1px}' +
    '.acx-menu{display:none;position:fixed;min-width:150px;background:#fff;border:1px solid #e5e7eb;' +
    'border-radius:6px;box-shadow:0 8px 24px rgba(0,0,0,.14);z-index:9999;flex-direction:column;overflow:hidden;text-align:left}' +
    '.acx-menu.open{display:flex}' +
    '.acx-mi{display:block;width:100%;text-align:left;padding:8px 10px;font-size:13px;color:#1e3a8a;background:#fff;border:0;cursor:pointer}' +
    '.acx-mi:hover{background:#1e3a8a;color:#fff}' +
    'td.acx-cell,th.acx-cell{text-align:right;width:1%;white-space:nowrap}' +
    '.acx-ov{position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px}' +
    '.acx-dlg{background:#fff;color:#111827;border-radius:10px;width:100%;max-width:620px;max-height:90vh;overflow:auto;box-shadow:0 20px 50px rgba(0,0,0,.3);font-size:14px}' +
    '.acx-dh{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border-bottom:1px solid #e5e7eb;font-weight:700;font-size:16px;color:#1e3a8a}' +
    '.acx-dh button{border:0;background:transparent;font-size:22px;cursor:pointer;color:#6b7280}' +
    '.acx-db{padding:16px 18px}.acx-df{display:flex;justify-content:flex-end;gap:8px;padding:12px 18px;border-top:1px solid #e5e7eb;flex-wrap:wrap}' +
    '.acx-db label{display:block;font-size:12px;font-weight:600;color:#4b5563;margin:10px 0 4px}' +
    '.acx-db input,.acx-db textarea{width:100%;border:1px solid #d1d5db;border-radius:6px;padding:8px 10px;font-size:14px;color:#111827;background:#fff;box-sizing:border-box}' +
    '.acx-db textarea{min-height:170px;font-family:inherit}' +
    '.acx-kv{width:100%;border-collapse:collapse}.acx-kv td{padding:7px 8px;border-bottom:1px solid #f1f5f9;vertical-align:top}' +
    '.acx-kv td:first-child{font-weight:600;color:#4b5563;width:38%}' +
    '.acx-btn2{border:1px solid #d1d5db;background:#fff;color:#1e3a8a;font-weight:700;padding:8px 14px;border-radius:6px;cursor:pointer;font-size:13px}' +
    '.acx-btn2:hover{background:#f1f5f9}.acx-btn1{border:1px solid #1e3a8a;background:#1e3a8a;color:#fff;font-weight:700;padding:8px 14px;border-radius:6px;cursor:pointer;font-size:13px}' +
    '.acx-btn1:hover{background:#1e40af}' +
    '.acx-mail{border:1px solid #e5e7eb;border-radius:8px;overflow:hidden}.acx-mail-h{background:#f8fafc;padding:10px 12px;font-size:13px;color:#374151;border-bottom:1px solid #e5e7eb}' +
    '.acx-mail-b{padding:16px;white-space:pre-wrap;line-height:1.55}';
  (document.head || document.documentElement).appendChild(css);

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function txt(el) { return (el && (el.innerText || el.textContent) || '').replace(/\s+/g, ' ').trim(); }
  function appName() {
    var t = (document.title || '').split(/[|\-\u2013\u00b7]/)[0].trim();
    return t || 'Acacia';
  }
  function userName() {
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (/session|currentUser/i.test(k)) { var u = JSON.parse(localStorage.getItem(k) || 'null'); if (u && (u.companyName || u.name)) return u.companyName || u.name; } } } catch (e) {}
    return '';
  }

  /* read the row the button sits in \u2192 [{k,v}] */
  function rowData(btn) {
    var tr = btn && btn.closest ? btn.closest('tr') : null;
    if (!tr) return [];
    var table = tr.closest('table');
    var heads = [];
    if (table) {
      var hr = table.querySelector('thead tr') || table.querySelector('tr');
      if (hr && hr !== tr) heads = Array.prototype.map.call(hr.children, txt);
    }
    var out = [];
    Array.prototype.forEach.call(tr.children, function (td, i) {
      if (td.querySelector('.acx-actions')) return;
      var v = txt(td); if (!v) return;
      out.push({ k: heads[i] || ('Field ' + (i + 1)), v: v });
    });
    return out;
  }
  function sectionTitle(btn) {
    var n = btn.closest('table'); var h = null;
    while (n && n !== document.body && !h) {
      var p = n.previousElementSibling;
      while (p && !h) { h = p.matches && p.matches('h1,h2,h3') ? p : (p.querySelector && p.querySelector('h1,h2,h3')); p = p.previousElementSibling; }
      n = n.parentElement;
    }
    return h ? txt(h) : 'Record';
  }
  function recordTitle(data, spec, btn) {
    if (spec.title) return spec.title;
    var first = data[0] ? data[0].v : '';
    return sectionTitle(btn) + (first ? ' \u2014 ' + first : '');
  }
  function plainBody(title, data) {
    var who = userName();
    return 'Hello,\n\nPlease find the details of ' + title + ' below.\n\n' +
      data.map(function (d) { return d.k + ': ' + d.v; }).join('\n') +
      '\n\nKind regards,\n' + (who || appName());
  }
  function guessEmail(data) {
    for (var i = 0; i < data.length; i++) { var m = /[^\s@]+@[^\s@]+\.[^\s@]+/.exec(data[i].v); if (m) return m[0]; }
    return '';
  }
  function fileHtml(title, data) {
    return '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(title) + '</title>' +
      '<style>body{font-family:Arial,sans-serif;color:#111827;padding:32px;max-width:720px;margin:auto}h1{color:#1e3a8a;font-size:22px}' +
      'table{width:100%;border-collapse:collapse}td{padding:8px;border-bottom:1px solid #e5e7eb}td:first-child{font-weight:bold;color:#4b5563;width:38%}</style></head><body>' +
      '<h1>' + esc(title) + '</h1><p style="color:#6b7280">' + esc(appName()) + ' \u00b7 ' + new Date().toLocaleString() + '</p><table>' +
      data.map(function (d) { return '<tr><td>' + esc(d.k) + '</td><td>' + esc(d.v) + '</td></tr>'; }).join('') + '</table></body></html>';
  }
  function slug(s) { return String(s).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 60) || 'record'; }

  /* ---------- dialogs ---------- */
  function dialog(title, body, foot) {
    closeMenus();
    var ov = document.createElement('div'); ov.className = 'acx-ov';
    ov.innerHTML = '<div class="acx-dlg" role="dialog" aria-modal="true"><div class="acx-dh"><span>' + esc(title) + '</span><button type="button" aria-label="Close">&times;</button></div>' +
      '<div class="acx-db">' + body + '</div><div class="acx-df">' + (foot || '') + '</div></div>';
    function close() { ov.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('.acx-dh button').onclick = close;
    document.addEventListener('keydown', onKey);
    document.body.appendChild(ov);
    ov.close = close;
    return ov;
  }
  function kvTable(data) {
    return data.length ? '<table class="acx-kv">' + data.map(function (d) { return '<tr><td>' + esc(d.k) + '</td><td>' + esc(d.v) + '</td></tr>'; }).join('') + '</table>'
      : '<p style="color:#6b7280">No details to show for this row.</p>';
  }
  function toast(msg) {
    if (typeof w.showNotification === 'function') { try { w.showNotification(msg); return; } catch (e) {} }
    var t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#1e3a8a;color:#fff;padding:10px 16px;border-radius:6px;z-index:10001;font-size:13px;font-weight:600';
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2600);
  }

  function ctx(btn) {
    var spec = {}; try { spec = JSON.parse(btn.closest('.acx-actions').getAttribute('data-acx') || '{}'); } catch (e) {}
    var data = rowData(btn);
    var title = recordTitle(data, spec, btn);
    return { spec: spec, data: data, title: title, to: spec.email || guessEmail(data) };
  }

  function preview(btn) {
    var c = ctx(btn);
    var ov = dialog('Preview \u2014 ' + c.title, kvTable(c.data),
      '<button type="button" class="acx-btn2" data-a="print">Print</button><button type="button" class="acx-btn2" data-a="share">Share</button><button type="button" class="acx-btn1" data-a="email">Email</button>');
    ov.querySelector('[data-a=print]').onclick = function () { var win = w.open('', '_blank'); if (!win) return; win.document.write(fileHtml(c.title, c.data)); win.document.close(); win.focus(); win.print(); };
    ov.querySelector('[data-a=share]').onclick = function () { ov.close(); share(btn); };
    ov.querySelector('[data-a=email]').onclick = function () { ov.close(); email(btn); };
  }

  function email(btn, startInPreview) {
    var c = ctx(btn);
    var ov = dialog('Email \u2014 ' + c.title,
      '<label>To</label><input type="email" data-f="to" placeholder="customer@example.com" value="' + esc(c.to) + '">' +
      '<label>Subject</label><input data-f="sub" value="' + esc(c.title) + '">' +
      '<label>Message</label><textarea data-f="body">' + esc(plainBody(c.title, c.data)) + '</textarea>',
      '<button type="button" class="acx-btn2" data-a="prev">Preview Email</button><button type="button" class="acx-btn1" data-a="send">Send Email</button>');
    var g = function (f) { return ov.querySelector('[data-f=' + f + ']'); };
    ov.querySelector('[data-a=prev]').onclick = function () { var v = { to: g('to').value, sub: g('sub').value, body: g('body').value }; ov.close(); previewEmail(btn, v); };
    ov.querySelector('[data-a=send]').onclick = function () { if (send(g('to').value, g('sub').value, g('body').value)) ov.close(); };
    if (startInPreview) { ov.close(); previewEmail(btn, { to: c.to, sub: c.title, body: plainBody(c.title, c.data) }); }
  }

  function previewEmail(btn, v) {
    if (!v) { var c = ctx(btn); v = { to: c.to, sub: c.title, body: plainBody(c.title, c.data) }; }
    var ov = dialog('Preview Email',
      '<div class="acx-mail"><div class="acx-mail-h"><div><b>To:</b> ' + (v.to ? esc(v.to) : '<i style="color:#b91c1c">no recipient yet</i>') + '</div>' +
      '<div><b>Subject:</b> ' + esc(v.sub) + '</div></div><div class="acx-mail-b">' + esc(v.body) + '</div></div>',
      '<button type="button" class="acx-btn2" data-a="edit">Edit Email</button><button type="button" class="acx-btn1" data-a="send">Send Email</button>');
    ov.querySelector('[data-a=edit]').onclick = function () {
      ov.close();
      var o2 = dialog('Email', '<label>To</label><input type="email" data-f="to" value="' + esc(v.to) + '"><label>Subject</label><input data-f="sub" value="' + esc(v.sub) + '"><label>Message</label><textarea data-f="body">' + esc(v.body) + '</textarea>',
        '<button type="button" class="acx-btn2" data-a="prev">Preview Email</button><button type="button" class="acx-btn1" data-a="send">Send Email</button>');
      var g = function (f) { return o2.querySelector('[data-f=' + f + ']').value; };
      o2.querySelector('[data-a=prev]').onclick = function () { var nv = { to: g('to'), sub: g('sub'), body: g('body') }; o2.close(); previewEmail(btn, nv); };
      o2.querySelector('[data-a=send]').onclick = function () { if (send(g('to'), g('sub'), g('body'))) o2.close(); };
    };
    ov.querySelector('[data-a=send]').onclick = function () {
      if (!v.to) { ov.querySelector('[data-a=edit]').click(); toast('Add a recipient email first.'); return; }
      if (send(v.to, v.sub, v.body)) ov.close();
    };
  }

  /* ---- Acacia Mail hub: emails sent from any app land in Acacia Mail (Sent / Outbox / the receiver's Inbox) ----
     Works when sender and receiver are in the same company and use the same email. No mail domain needed yet. */
  var SB_URL = 'https://xglsampckermarjpczdf.supabase.co', SB_KEY = 'sb_publishable_x-dPR7pzhvJgag9soW0I8w_yfKTmi6A';
  var MAIL_PENDING = 'acx_mail_out_pending';
  function who() {
    try {
      var s = typeof w.acxSession === 'function' ? w.acxSession() : null, o = s && s.obj ? s.obj : null;
      if (!o) { var u = JSON.parse(localStorage.getItem('loggedInUser') || 'null'); if (u && u.companyId) { s = { companyId: u.companyId }; o = u; } }
      if (!s || !s.companyId || !o) return null;
      var email = String(o.email || o.username || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
      return { company: String(s.companyId), email: email, name: o.fullName || o.name || o.username || email, app: w.ACX_APP || (document.title || 'Acacia') };
    } catch (e) { return null; }
  }
  function rest(table, row, prefer) {
    return fetch(SB_URL + '/rest/v1/' + table, { method: 'POST', keepalive: true,
      headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json', Prefer: prefer },
      body: JSON.stringify(row) }).then(function (r) { if (!r.ok) throw new Error('status ' + r.status); });
  }
  function mailPending() { try { return JSON.parse(localStorage.getItem(MAIL_PENDING) || '[]') || []; } catch (e) { return []; } }
  function flushMail() {
    var q = mailPending(); if (!q.length) return; var left = [];
    q.reduce(function (p, row) { return p.then(function () { return rest('acacia_mail_queue', row, 'resolution=ignore-duplicates,return=minimal').catch(function () { left.push(row); }); }); }, Promise.resolve())
      .then(function () { try { localStorage.setItem(MAIL_PENDING, JSON.stringify(left)); } catch (e) {} });
  }
  /* tell the mail hub this person exists in this company, so mail to them is delivered to their Inbox */
  function registerMailUser() {
    var me = who(); if (!me) return;
    var k = 'acx_mail_dir_' + me.company + '_' + me.email;
    try { if (Date.now() - Number(localStorage.getItem(k) || 0) < 6 * 3600 * 1000) return; localStorage.setItem(k, String(Date.now())); } catch (e) {}
    rest('acacia_mail_directory?on_conflict=company_id,email', { company_id: me.company, email: me.email, name: me.name, last_seen: new Date().toISOString() }, 'resolution=merge-duplicates,return=minimal').catch(function () {});
  }
  setTimeout(function () { registerMailUser(); flushMail(); }, 4000);
  w.addEventListener('online', flushMail); w.addEventListener('focus', flushMail);
  function queueToMail(to, sub, body) {
    var me = who(); if (!me) return false;
    var row = { bid: 'ap_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7), company_id: me.company, from_name: me.name, from_email: me.email,
      to: to, cc: '', bcc: '', subject: sub || '(No subject)', body: body || '', source_app: me.app };
    rest('acacia_mail_queue', row, 'resolution=ignore-duplicates,return=minimal').catch(function () {
      try { var q = mailPending(); q.push(row); localStorage.setItem(MAIL_PENDING, JSON.stringify(q.slice(-100))); } catch (e) {}
    });
    registerMailUser();
    return true;
  }

  function send(to, sub, body) {
    to = String(to || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { toast('Enter a valid recipient email.'); return false; }
    if (queueToMail(to, sub, body)) { toast('Email saved in Acacia Mail (Sent / Outbox).'); return true; }
    w.location.href = 'mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent(sub || '') + '&body=' + encodeURIComponent(body || '');
    toast('Opening your email app\u2026');
    return true;
  }

  function share(btn) {
    var c = ctx(btn);
    var text = c.title + '\n\n' + c.data.map(function (d) { return d.k + ': ' + d.v; }).join('\n');
    var name = slug(c.title) + '.html';
    var file = null;
    try { file = new File([fileHtml(c.title, c.data)], name, { type: 'text/html' }); } catch (e) {}
    var ov = dialog('Share \u2014 ' + c.title, kvTable(c.data),
      '<button type="button" class="acx-btn2" data-a="wa">WhatsApp</button><button type="button" class="acx-btn2" data-a="copy">Copy</button>' +
      '<button type="button" class="acx-btn2" data-a="dl">Download File</button><button type="button" class="acx-btn1" data-a="file">Share File</button>');
    ov.querySelector('[data-a=wa]').onclick = function () { w.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); };
    ov.querySelector('[data-a=copy]').onclick = function () {
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Copied.'); }, function () {
        var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast('Copied.'); } catch (e) {} ta.remove();
      });
    };
    function download() {
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([fileHtml(c.title, c.data)], { type: 'text/html' }));
      a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }
    ov.querySelector('[data-a=dl]').onclick = download;
    ov.querySelector('[data-a=file]').onclick = function () {
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: c.title, text: c.title }).catch(function () {});
      } else if (navigator.share) {
        navigator.share({ title: c.title, text: text }).catch(function () {});
      } else { download(); toast('File downloaded \u2014 attach it anywhere to share.'); }
    };
  }

  /* ---------- menu ---------- */
  function closeMenus() { Array.prototype.forEach.call(document.querySelectorAll('.acx-menu.open'), function (m) { m.classList.remove('open'); }); }
  w.addEventListener('scroll', closeMenus, true);
  document.addEventListener('click', function (e) { if (!e.target.closest || !e.target.closest('.acx-more-wrap')) closeMenus(); });

  w.__acx = {
    run: function (btn, k) {
      closeMenus();
      if (k === 'preview') return preview(btn);
      if (k === 'share') return share(btn);
      if (k === 'email') return email(btn);
      if (k === 'pemail') return previewEmail(btn);
    },
    more: function (btn) {
      var m = btn.nextElementSibling, open = m.classList.contains('open');
      closeMenus();
      if (!open) { var r = btn.getBoundingClientRect(); m.classList.add('open'); var mh = m.offsetHeight, mw = m.offsetWidth;
        m.style.top = ((r.bottom + 4 + mh > innerHeight) ? Math.max(4, r.top - mh - 4) : r.bottom + 4) + 'px';
        m.style.left = Math.max(4, r.right - mw) + 'px'; }
    }
  };

  function b(label, js, extraCls) {
    return '<button type="button" class="acx-act ' + (extraCls || '') + '" title="' + label + '" aria-label="' + label + '" onclick="event.stopPropagation();' + esc(js) + '">' + label + '</button>';
  }
  function mi(label, js) {
    return '<button type="button" class="acx-mi" onclick="event.stopPropagation();__acx.run && document.querySelectorAll(\'.acx-menu.open\').forEach(function(m){m.classList.remove(\'open\')});' + esc(js) + '">' + label + '</button>';
  }

  /* returns the Books-style button group HTML */
  var ACX = function (spec) {
    spec = spec || {};
    var meta = {}; if (spec.email) meta.email = spec.email; if (spec.title) meta.title = spec.title;
    var out = '';
    if (spec.edit) out += b('Edit', spec.edit, 'acx-edit');
    if (spec.del) out += b('Delete', spec.del, 'acx-del');
    out += b('Preview', spec.view ? spec.view : '__acx.run(this,\'preview\')', 'acx-view');
    out += b('Share', '__acx.run(this,\'share\')', 'acx-share');
    var menu = mi('Email', '__acx.run(this,\'email\')') + mi('Preview Email', '__acx.run(this,\'pemail\')');
    if (spec.view) menu += mi('Quick Preview', '__acx.run(this,\'preview\')');
    if (spec.clone) menu += mi('Clone', spec.clone);
    out += '<span class="acx-more-wrap" style="position:relative;display:inline-block">' +
      '<button type="button" class="acx-act" onclick="event.stopPropagation();__acx.more(this)">More \u25BE</button>' +
      '<span class="acx-menu">' + menu + '</span></span>';
    return '<span class="acx-actions" data-acx="' + esc(JSON.stringify(meta)) + '" onclick="event.stopPropagation()">' + out + '</span>';
  };
  ACX.__v3 = true;
  w.ACX_ACT = ACX;
})(window);

;/* ===== (whatsnew: started by the sidebar bell) ===== */
window.__awnNoAuto = true;

;/* ===== acacia-whatsnew.js ===== */
/* Acacia Books: "What's new" bell + Training (webinars). No dependencies.
   Books only DISPLAYS announcements and webinars. They are written in the Support Hub (Releases / Webinars).
   Add <script src="acacia-whatsnew.js" defer></script>, then after login call:
   AcaciaWhatsNew.init({ loginId:'user@email', companyId:'COMPANY_ID', userName:'Jane', mount:'#topbar' }) */
(function(w){
  var CFG = {}, A = [], W = [], N = {}, tab = 'new', popped = false, warned = {}, ERR = {}, RAW = {};
  var esc = function(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
  var safe = function(u){ return /^https?:\/\//i.test(u || '') ? u : ''; };
  var $ = function(s){ return document.querySelector(s); };
  var K = function(p){ return 'awn_' + p + '_' + String(CFG.loginId).toLowerCase(); };
  var jg = function(k){ try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch(e){ return []; } };
  var js = function(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} };
  var hd = function(x){ return Object.assign({ apikey: CFG.key, Authorization: 'Bearer ' + CFG.key, 'Content-Type': 'application/json' }, x || {}); };
  var get = function(p){ var t0 = p.split('?')[0]; return fetch(CFG.url + '/rest/v1/' + p, { headers: hd() }).then(function(r){ if (!r.ok) { return r.text().then(function(t){ ERR[t0] = r.status + ' ' + String(t).slice(0, 160); console.warn('[AcaciaWhatsNew] could not read ' + t0 + ' (' + r.status + ')', t); return []; }); } delete ERR[t0]; return r.json(); }).catch(function(e){ ERR[t0] = 'network: ' + e; return []; }); };
  var norm = function(x){ return String(x == null ? '' : x).trim().toLowerCase(); };
  var mine = function(r){ return !r.company_ids || !r.company_ids.length || r.company_ids.map(norm).indexOf(norm(CFG.companyId)) > -1; };
  var dt = function(d){ return new Date(d).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); };
  var ikey = function(x){ return x.id + '|' + (x.invited_at || ''); };
  var meetHref = function(x){
    var u = x.join_url || '', m = /[?&]room=([^&#]+)/.exec(u);
    if (m && CFG.keepJoinUrl) return safe(u) + (/[?&]webinar=/.test(u) ? '' : '&webinar=' + encodeURIComponent(x.id));
    if (m) return (CFG.meetUrl || 'meet.html') + '?room=' + m[1] + '&webinar=' + encodeURIComponent(x.id);
    return safe(u);
  };
  var end = function(x){ return new Date(x.starts_at).getTime() + (x.duration_min || 60) * 60000; };

  function css(){
    if ($('#awnCss')) return;
    var s = document.createElement('style'); s.id = 'awnCss';
    s.textContent = '#awnBell{position:relative;border:0;background:transparent;cursor:pointer;font-size:20px;padding:6px 10px}#awnBell.awn-fixed{position:fixed;top:10px;right:70px;z-index:9990;background:#fff;border:1px solid #e5e7eb;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,.12)}#awnDot{position:absolute;top:0;right:2px;min-width:18px;height:18px;border-radius:9px;background:#dc2626;color:#fff;font:700 11px/18px sans-serif;text-align:center;display:none}' +
      '#awnPanel{--b:#fff;--t:#1f2937;--m:#6b7280;--l:#e5e7eb;position:fixed;top:0;right:0;height:100%;width:min(420px,100vw);z-index:9991;background:var(--b);color:var(--t);box-shadow:-4px 0 24px rgba(0,0,0,.2);display:none;flex-direction:column;font:14px/1.45 system-ui,sans-serif}#awnPanel.open{display:flex}' +
      'html.dark #awnPanel,body.dark #awnPanel,[data-theme=dark] #awnPanel{--b:#111827;--t:#f3f4f6;--m:#9ca3af;--l:#374151}' +
      '.awn-h{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid var(--l);font-weight:700}.awn-h button{background:none;border:0;font-size:20px;cursor:pointer;color:var(--t)}' +
      '.awn-tabs{display:flex;border-bottom:1px solid var(--l)}.awn-tabs button{flex:1;padding:10px;background:none;border:0;border-bottom:2px solid transparent;cursor:pointer;color:var(--m);font-weight:600}.awn-tabs button.on{color:#22615D;border-color:#22615D}' +
      '.awn-body{padding:12px;overflow-y:auto;flex:1}.awn-card{border:1px solid var(--l);border-radius:10px;padding:12px;margin-bottom:10px}.awn-new{border-color:#22615D;box-shadow:0 0 0 2px rgba(34,97,93,.15)}.awn-meta{display:flex;gap:8px;align-items:center;color:var(--m);font-size:12px}.awn-tag{background:#e6f2f1;color:#22615D;border-radius:999px;padding:1px 8px;font-weight:600}' +
      '.awn-card h4{margin:6px 0 4px;font-size:15px}.awn-card p{margin:0 0 6px;color:var(--m);white-space:pre-wrap}.awn-card summary{cursor:pointer;color:#22615D;font-weight:600}.awn-card ol{margin:6px 0 6px 18px;padding:0}.awn-card a,.awn-btn{display:inline-block;margin:4px 6px 0 0;padding:6px 12px;border-radius:8px;border:1px solid #22615D;color:#22615D;background:transparent;font-weight:600;font-size:13px;cursor:pointer;text-decoration:none}.awn-btn.p{background:#22615D;color:#fff}.awn-btn[disabled]{opacity:.5;cursor:default}' +
      '#awnToast{position:fixed;bottom:20px;right:20px;z-index:9999;background:#111827;color:#fff;padding:10px 14px;border-radius:10px;max-width:320px;display:none;font:14px system-ui,sans-serif}';
    document.head.appendChild(s);
  }
  function build(){
    if ($('#awnBell')) return;
    var b = document.createElement('button'); b.id = 'awnBell'; b.title = "What's new & training"; b.innerHTML = '🔔<span id="awnDot"></span>'; b.onclick = function(){ toggle(); };
    var m = CFG.mount && $(CFG.mount); if (m) m.appendChild(b); else { b.className = 'awn-fixed'; document.body.appendChild(b); }
    var p = document.createElement('div'); p.id = 'awnPanel';
    p.innerHTML = '<div class="awn-h"><span>What\'s new</span><button data-c>✕</button></div><div class="awn-tabs"><button data-t="new">New modules</button><button data-t="train">Training</button></div><div class="awn-body" id="awnBody"></div>';
    document.body.appendChild(p);
    var t = document.createElement('div'); t.id = 'awnToast'; document.body.appendChild(t);
    p.addEventListener('click', function(e){
      var x = e.target;
      if (x.hasAttribute('data-c')) toggle(false);
      if (x.dataset.t) { tab = x.dataset.t; draw(); }
      if (x.dataset.reg) register(x.dataset.reg);
      if (x.dataset.ics) ics(x.dataset.ics);
    });
  }
  function diag(t, n){
    var e = ERR[t];
    return '<p style="color:var(--m);font-size:12px;border-top:1px dashed var(--l);padding-top:8px;margin-top:12px">' +
      (e ? '⚠️ The app could not read <b>' + t + '</b> (' + esc(e) + '). Run acacia_webinar_invites.sql in Supabase.' :
       (n ? 'The server has ' + n + ' item(s), but none are for this company (' + esc(CFG.companyId) + ').' : 'Connected. The server returned 0 items.')) +
      '<br>Signed in as ' + esc(CFG.loginId) + '</p>';
  }
  function toast(m){ var t = $('#awnToast'); t.textContent = m; t.style.display = 'block'; setTimeout(function(){ t.style.display = 'none'; }, 5000); }
  function unseen(){
    var sa = jg(K('a')), sw = jg(K('w'));
    var si = jg(K('i')), rg = jg(K('r'));
    return { a: A.filter(function(x){ return sa.indexOf(x.id) < 0; }),
      w: W.filter(function(x){ return x.status === 'scheduled' && end(x) > Date.now() && sw.indexOf(x.id) < 0; }),
      i: W.filter(function(x){ return x.invited_at && x.status === 'scheduled' && end(x) > Date.now() && rg.indexOf(x.id) < 0 && si.indexOf(ikey(x)) < 0; }) };
  }
  function dot(){ var u = unseen(), ids = {}; u.w.concat(u.i).forEach(function(x){ ids[x.id] = 1; }); var n = u.a.length + Object.keys(ids).length, d = $('#awnDot'); if (d) { d.textContent = n; d.style.display = n ? 'block' : 'none'; } }
  function toggle(on){
    var p = $('#awnPanel'); on = on == null ? !p.classList.contains('open') : on;
    p.classList.toggle('open', on);
    if (on) draw();
  }
  function draw(){
    if (!$('#awnPanel').classList.contains('open')) return;
    document.querySelectorAll('.awn-tabs button').forEach(function(b){ b.classList.toggle('on', b.dataset.t === tab); });
    var reg = jg(K('r')), u = unseen(), h = '';
    if (tab === 'new') {
      h = A.length ? A.map(function(a){
        var st = (a.steps || []).map(function(s){ return '<li>' + esc(s) + '</li>'; }).join('');
        return '<div class="awn-card' + (u.a.indexOf(a) > -1 ? ' awn-new' : '') + '"><div class="awn-meta">' + (a.module ? '<span class="awn-tag">' + esc(a.module) + '</span>' : '') + '<span>' + dt(a.published_at) + '</span></div><h4>' + esc(a.title) + '</h4>' + (a.summary ? '<p>' + esc(a.summary) + '</p>' : '') + (st ? '<details' + (u.a.indexOf(a) > -1 ? ' open' : '') + '><summary>How to use it</summary><ol>' + st + '</ol></details>' : '') + (safe(a.video_url) ? '<a href="' + esc(a.video_url) + '" target="_blank" rel="noopener">▶ Watch video</a>' : '') + (safe(a.link) ? '<a href="' + esc(a.link) + '" target="_blank" rel="noopener">Read guide</a>' : '') + '</div>';
      }).join('') : '<p style="color:var(--m)">Nothing new yet.</p>' + diag('acacia_announcements', RAW.a);
      js(K('a'), A.map(function(x){ return x.id; }));
    } else {
      h = W.length ? W.map(function(x){
        var done = x.status === 'completed' || end(x) < Date.now(), r = reg.indexOf(x.id) > -1, n = N[x.id] || 0, full = x.capacity && n >= x.capacity;
        var open = Date.now() >= new Date(x.starts_at).getTime() - 15 * 60000 && !done, b = '';
        if (done) b = safe(x.recording_url) ? '<a href="' + esc(x.recording_url) + '" target="_blank" rel="noopener">▶ Watch recording</a>' : '<span class="awn-meta">Session ended</span>';
        else if (!r) b = '<button class="awn-btn p" data-reg="' + x.id + '"' + (full ? ' disabled' : '') + '>' + (full ? 'Full' : 'Register') + '</button>';
        else b = (open && meetHref(x) ? '<a class="awn-btn p" href="' + esc(meetHref(x)) + '" target="_blank" rel="noopener">📹 Join in Acacia Meet</a>' : '<span class="awn-tag">✓ Registered</span> <span class="awn-meta">Join link opens 15 min before</span>') + ' <button class="awn-btn" data-ics="' + x.id + '">Add to calendar</button>';
        return '<div class="awn-card' + (u.w.indexOf(x) > -1 || u.i.indexOf(x) > -1 ? ' awn-new' : '') + '"><div class="awn-meta">' + (u.i.indexOf(x) > -1 ? '<span class="awn-tag" style="background:#fef3c7;color:#92400e">📩 You are invited</span>' : '') + (x.module ? '<span class="awn-tag">' + esc(x.module) + '</span>' : '') + '<span>' + dt(x.starts_at) + ' · ' + (x.duration_min || 60) + ' min</span></div><h4>' + esc(x.title) + '</h4>' + (x.host ? '<div class="awn-meta">Host: ' + esc(x.host) + (x.capacity && !done ? ' · ' + Math.max(0, x.capacity - n) + ' seats left' : '') + '</div>' : '') + (x.invite_note && !done ? '<p style="color:var(--t)"><b>' + esc(x.invite_note) + '</b></p>' : '') + (x.description ? '<p>' + esc(x.description) + '</p>' : '') + b + '</div>';
      }).join('') : '<p style="color:var(--m)">No trainings scheduled yet.</p>' + diag('acacia_webinars', RAW.w);
      js(K('w'), W.map(function(x){ return x.id; }));
      var si = jg(K('i')); W.forEach(function(x){ if (x.invited_at && si.indexOf(ikey(x)) < 0) si.push(ikey(x)); }); js(K('i'), si.slice(-200));
    }
    $('#awnBody').innerHTML = h; dot();
  }
  async function register(id){
    var r = await fetch(CFG.url + '/rest/v1/acacia_webinar_registrations?on_conflict=webinar_id,login_id', { method: 'POST', headers: hd({ Prefer: 'resolution=ignore-duplicates,return=minimal' }), body: JSON.stringify({ webinar_id: id, login_id: String(CFG.loginId).toLowerCase(), user_name: CFG.userName || '', company_id: String(CFG.companyId || '') }) }).catch(function(){ return null; });
    if (r && r.ok) { var l = jg(K('r')); if (l.indexOf(id) < 0) l.push(id); js(K('r'), l); N[id] = (N[id] || 0) + 1; toast("You're registered. The join link opens 15 minutes before the start."); }
    else {
      var t = ''; try { t = r ? await r.text() : ''; } catch(e){}
      var why = ''; try { var j = JSON.parse(t); why = j.message || j.hint || ''; } catch(e){ why = t; }
      console.error('[AcaciaWhatsNew] register failed', r ? r.status : 'network error', t);
      toast(/full/i.test(t) ? 'Sorry, this session is full.' : !r ? 'Could not reach the server. Check your internet and try again.' : 'Could not register (' + r.status + '): ' + String(why || 'unknown error').slice(0, 140));
    }
    draw();
  }
  function ics(id){
    var x = W.find(function(v){ return v.id === id; }), f = function(d){ return new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, ''); };
    var c = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:' + x.id + '@acacia\r\nDTSTAMP:' + f(Date.now()) + '\r\nDTSTART:' + f(x.starts_at) + '\r\nDTEND:' + f(end(x)) + '\r\nSUMMARY:' + String(x.title).replace(/[,;\n]/g, ' ') + '\r\nDESCRIPTION:Join: ' + (safe(x.join_url) || '') + '\r\nEND:VEVENT\r\nEND:VCALENDAR';
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([c], { type: 'text/calendar' })); a.download = 'training.ics'; a.click();
  }
  async function load(){
    var r = await Promise.all([
      get('acacia_announcements?status=eq.published&order=pinned.desc,published_at.desc&limit=50'),
      get('acacia_webinars?status=in.(scheduled,completed)&order=starts_at.asc&limit=50'),
      fetch(CFG.url + '/rest/v1/rpc/acx_webinar_counts', { method: 'POST', headers: hd(), body: '{}' }).then(function(x){ return x.ok ? x.json() : []; }).catch(function(){ return []; })
    ]);
    RAW = { a: r[0].length, w: r[1].length };
    A = r[0].filter(mine);
    W = r[1].filter(mine).sort(function(a, b){ var da = end(a) < Date.now(), db = end(b) < Date.now(); return da === db ? (da ? new Date(b.starts_at) - new Date(a.starts_at) : new Date(a.starts_at) - new Date(b.starts_at)) : da - db; });
    N = {}; (r[2] || []).forEach(function(c){ N[c.webinar_id] = Number(c.n); });
    try {
      var mr = await fetch(CFG.url + '/rest/v1/rpc/acx_my_webinars', { method: 'POST', headers: hd(), body: JSON.stringify({ p_login: String(CFG.loginId).toLowerCase() }) }).then(function(x){ return x.ok ? x.json() : null; }).catch(function(){ return null; });
      if (Array.isArray(mr)) { var ids = mr.map(function(x){ return x && x.webinar_id ? x.webinar_id : x; }); var keep = jg(K('r')); ids.forEach(function(i){ if (keep.indexOf(i) < 0) keep.push(i); }); js(K('r'), keep); }
    } catch(e){}
    var un = unseen();
    un.i.forEach(function(x){
      var nk = K('n') + '_' + ikey(x); if (warned[nk] || localStorage.getItem(nk)) return; warned[nk] = 1; try { localStorage.setItem(nk, '1'); } catch(e){}
      try { if (typeof w.addNotification === 'function') w.addNotification('📩 Training invite: ' + x.title + ' — ' + dt(x.starts_at) + '. Open the bell > Training to register.', { force: true, type: 'info', key: 'webinar-' + x.id }); } catch(e){}
    });
    dot(); draw();
    if (!popped && (un.a.length || un.w.length || un.i.length)) { popped = true; tab = (un.i.length || un.w.length) ? 'train' : 'new'; if (un.i.length) toast('📩 You are invited to training: ' + un.i[0].title); setTimeout(function(){ toggle(true); }, 1200); }
    else if (popped && un.i.length) { toast('📩 New training invite: ' + un.i[0].title); dot(); }
    var reg = jg(K('r'));
    W.forEach(function(x){
      var d = new Date(x.starts_at) - Date.now(); if (reg.indexOf(x.id) < 0 || d <= 0) return;
      if (d < 30 * 60000) { if (!warned[x.id]) { warned[x.id] = 1; toast('Training "' + x.title + '" starts soon. Open the bell to join.'); } }
      else if (d < 24 * 3600000) { var k24 = K('d') + '_' + x.id; if (!warned[k24] && !localStorage.getItem(k24)) { warned[k24] = 1; try { localStorage.setItem(k24, '1'); } catch(e){} toast('Reminder: training "' + x.title + '" is on ' + dt(x.starts_at) + '. Open the bell for details.'); } }
    });
  }
  w.AcaciaWhatsNew = {
    init: function(o){
      if (!o || !o.loginId) return console.warn('[AcaciaWhatsNew] loginId is required');
      CFG = Object.assign({ url: 'https://xglsampckermarjpczdf.supabase.co', key: 'sb_publishable_x-dPR7pzhvJgag9soW0I8w_yfKTmi6A' }, o);
      css(); build(); load();
      if (!w.__awnTimer) { w.__awnTimer = setInterval(function(){ load(); }, 60000); document.addEventListener('visibilitychange', function(){ if (!document.hidden) load(); }); }
    },
    refresh: function(){ return load(); }, open: function(t){ if (t) tab = t; toggle(true); }
  };
  /* Books auto-start: follows the logged-in user and company (also after a company switch) */
  if (!w.__awnNoAuto) {
    var last = '';
    setInterval(function(){
      var u = null; try { u = JSON.parse(localStorage.getItem('loggedInUser') || 'null'); } catch(e){}
      if (!u || !(u.email || u.username)) { try { var cs = JSON.parse(localStorage.getItem('acaciaCrmSession') || 'null'); if (cs) { cs = cs.user || cs; u = { email: cs.email || cs.username || cs.loginId, companyId: cs.companyId || cs.company_id, fullName: cs.fullName || cs.name }; } } catch(e){} }
      var lid = u && (u.email || u.username); var key = lid && (u.companyId || u.company_id) ? String(lid).toLowerCase() + '|' + (u.companyId || u.company_id) : '';
      if (u && !u.companyId && u.company_id) u.companyId = u.company_id;
      var lay = document.getElementById('layout'); if (lay && lay.classList.contains('hidden')) key = '';
      if (key === last) return; last = key;
      var b = $('#awnBell'), p = $('#awnPanel');
      if (!key) { if (b) b.style.display = 'none'; if (p) p.classList.remove('open'); return; }
      if (b) b.style.display = '';
      A = []; W = []; popped = false;
      w.AcaciaWhatsNew.init({ loginId: lid, companyId: u.companyId, userName: u.fullName || u.name || '', mount: '#awnMount' });
    }, 2000);
  }
})(window);

;/* ===== acacia-support.js ===== */
/* acacia-support.js - customer-side live chat with the Acacia developer panel (Support Hub).
   Upload this file in the SAME folder as each app's index.html (Books, CRM, Sell, Expenses, Payroll, Projects).
   Defines window.acxOpenSupportPanel(). Messages are stored in Supabase (acacia_tickets / acacia_ticket_messages)
   through the acx_ticket_* functions from acacia_support_chat.sql, and appear in the panel under Support. */
(function () {
  'use strict';
  if (window.__acxSupport) return;
  window.__acxSupport = true;

  var root = null, view = 'list', current = null, timer = null, lastCount = -1, sending = false;
  var tickets = [], msgs = [];

  function cfg() {
    var A = window.AcaciaCloud || {};
    return { url: window.__SUPA_URL__ || A.URL, key: window.__SUPA_KEY__ || A.KEY };
  }
  function session() {
    var s = null;
    try { s = window.acxSession && window.acxSession(); } catch (e) {}
    if (!s || !s.companyId) return null;
    var o = s.obj || {};
    var email = String(o.email || o.username || o.user || o.login || '').trim().toLowerCase();
    return {
      companyId: String(s.companyId),
      companyName: String(o.companyName || o.company || o.companyname || ''),
      name: String(o.name || o.fullName || o.fullname || o.displayName || o.username || email || 'Customer'),
      email: email,
      app: String(window.ACX_APP || 'Books')
    };
  }
  function rpc(fn, args) {
    var c = cfg();
    if (!c.url || !c.key) return Promise.reject(new Error('Support is not connected to the cloud yet.'));
    return fetch(c.url + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { apikey: c.key, Authorization: 'Bearer ' + c.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(args)
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) throw new Error((j && (j.message || j.hint)) || ('Request failed (' + r.status + ')'));
        return j;
      });
    });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ago(d) {
    var m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
    if (m < 2) return 'just now'; if (m < 90) return m + ' min ago';
    var h = Math.round(m / 60); if (h < 36) return h + ' h ago';
    return Math.round(h / 24) + ' d ago';
  }

  function css() {
    if (document.getElementById('acxsCss')) return;
    var st = document.createElement('style'); st.id = 'acxsCss';
    st.textContent =
      '#acxsRoot{position:fixed;right:18px;bottom:18px;width:370px;max-width:calc(100vw - 24px);height:540px;max-height:calc(100vh - 36px);z-index:2147483200;background:#fff;color:#111;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.28);display:flex;flex-direction:column;overflow:hidden;font:14px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;border:1px solid #e5e7eb}' +
      '#acxsRoot *{box-sizing:border-box}' +
      '.acxs-h{background:#22615D;color:#fff;padding:12px 14px;display:flex;align-items:center;gap:10px}' +
      '.acxs-h b{flex:1;font-size:15px}.acxs-h small{display:block;opacity:.8;font-weight:400;font-size:11px}' +
      '.acxs-h button{background:transparent;border:0;color:#fff;font-size:18px;cursor:pointer;padding:2px 6px;border-radius:6px}' +
      '.acxs-h button:hover{background:rgba(255,255,255,.18)}' +
      '.acxs-b{flex:1;overflow:auto;padding:12px;background:#f7f7f5}' +
      '.acxs-new{width:100%;padding:11px;border:0;border-radius:10px;background:#22615D;color:#fff;font-weight:600;cursor:pointer;margin-bottom:10px}' +
      '.acxs-item{background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;margin-bottom:8px;cursor:pointer}' +
      '.acxs-item:hover{border-color:#22615D}.acxs-item .t{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.acxs-item .m{font-size:12px;color:#6b7280;margin-top:2px;display:flex;gap:8px;align-items:center}' +
      '.acxs-pill{font-size:11px;padding:1px 8px;border-radius:999px;background:#e5e7eb;color:#374151}' +
      '.acxs-pill.open{background:#dcfce7;color:#166534}.acxs-pill.reply{background:#fee2e2;color:#991b1b}' +
      '.acxs-row{display:flex;margin:6px 0}.acxs-row.me{justify-content:flex-end}' +
      '.acxs-msg{max-width:82%;padding:8px 12px;border-radius:14px;white-space:pre-wrap;word-wrap:break-word;background:#fff;border:1px solid #e5e7eb}' +
      '.acxs-row.me .acxs-msg{background:#22615D;color:#fff;border-color:#22615D}' +
      '.acxs-msg small{display:block;font-size:10px;opacity:.65;margin-top:3px}' +
      '.acxs-empty{color:#6b7280;text-align:center;padding:22px 10px;font-size:13px}' +
      '.acxs-f{padding:10px;border-top:1px solid #e5e7eb;background:#fff;display:flex;gap:8px;align-items:flex-end}' +
      '.acxs-f textarea{flex:1;resize:none;border:1px solid #d1d5db;border-radius:10px;padding:8px 10px;font:inherit;max-height:100px;outline:none}' +
      '.acxs-f textarea:focus{border-color:#22615D}' +
      '.acxs-f button{border:0;background:#22615D;color:#fff;border-radius:10px;padding:9px 14px;font-weight:600;cursor:pointer}' +
      '.acxs-f button:disabled{opacity:.5;cursor:default}' +
      '.acxs-err{color:#b91c1c;font-size:12px;padding:6px 12px;background:#fef2f2}';
    document.head.appendChild(st);
  }

  function build() {
    css();
    if (root) root.remove();
    root = document.createElement('div'); root.id = 'acxsRoot';
    document.body.appendChild(root);
  }
  function close() {
    stopPoll();
    if (root) { root.remove(); root = null; }
  }
  function stopPoll() { if (timer) { clearInterval(timer); timer = null; } }
  function startPoll(fn, ms) { stopPoll(); timer = setInterval(fn, ms); }
  function setErr(t) {
    var e = root && root.querySelector('.acxs-err');
    if (e) { e.textContent = t || ''; e.style.display = t ? 'block' : 'none'; }
  }

  /* ---------- list view ---------- */
  function showList() {
    view = 'list'; current = null; lastCount = -1;
    var s = session();
    root.innerHTML =
      '<div class="acxs-h"><b>Acacia Support<small>Chat with the developer team</small></b><button id="acxsX" title="Close">&times;</button></div>' +
      '<div class="acxs-b" id="acxsBody"><div class="acxs-empty">Loading your conversations...</div></div><div class="acxs-err" style="display:none"></div>';
    root.querySelector('#acxsX').onclick = close;
    var load = function () {
      rpc('acx_ticket_list', { p_company: s.companyId, p_email: s.email }).then(function (rows) {
        tickets = rows || [];
        if (view !== 'list') return;
        if (!tickets.length && lastCount === -1) { lastCount = 0; return openThread(null); }
        lastCount = tickets.length; drawList();
      }).catch(function (e) {
        if (view !== 'list') return;
        var b = root.querySelector('#acxsBody');
        if (b && lastCount === -1) b.innerHTML = '<div class="acxs-empty">Could not load conversations.<br><small>' + esc(e.message) + '</small><br><br>Ask the developer to run <b>acacia_support_chat.sql</b> in Supabase.</div>';
      });
    };
    load(); startPoll(load, 8000);
  }
  function drawList() {
    var b = root.querySelector('#acxsBody'); if (!b) return;
    b.innerHTML = '<button class="acxs-new" id="acxsNew">+ New conversation</button>' +
      tickets.map(function (t) {
        var reply = t.status !== 'resolved' && t.last_sender === 'support';
        return '<div class="acxs-item" data-id="' + esc(t.id) + '"><div class="t">' + esc(t.subject || 'Support request') + '</div>' +
          '<div class="m"><span class="acxs-pill ' + (reply ? 'reply' : (t.status === 'resolved' ? '' : 'open')) + '">' +
          (reply ? 'New reply' : (t.status === 'resolved' ? 'Resolved' : 'Open')) + '</span><span>' + ago(t.updated_at) + '</span></div></div>';
      }).join('');
    b.querySelector('#acxsNew').onclick = function () { openThread(null); };
    [].forEach.call(b.querySelectorAll('.acxs-item'), function (el) {
      el.onclick = function () {
        var id = el.getAttribute('data-id');
        openThread(tickets.filter(function (t) { return String(t.id) === id; })[0]);
      };
    });
  }

  /* ---------- thread view ---------- */
  function openThread(t) {
    view = 'thread'; current = t || null; msgs = []; lastCount = -1;
    var s = session(), hasList = tickets.length > 0;
    root.innerHTML =
      '<div class="acxs-h">' + (hasList ? '<button id="acxsBack" title="Back">&larr;</button>' : '') +
      '<b>' + esc(t ? (t.subject || 'Support request') : 'New conversation') + '<small>' + esc(s.app) + ' &middot; ' + esc(s.email) + '</small></b><button id="acxsX" title="Close">&times;</button></div>' +
      '<div class="acxs-b" id="acxsBody"></div><div class="acxs-err" style="display:none"></div>' +
      '<div class="acxs-f"><textarea id="acxsIn" rows="1" placeholder="Type your message..."></textarea><button id="acxsSend">Send</button></div>';
    root.querySelector('#acxsX').onclick = close;
    var back = root.querySelector('#acxsBack'); if (back) back.onclick = showList;
    var ta = root.querySelector('#acxsIn');
    ta.onkeydown = function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
    root.querySelector('#acxsSend').onclick = send;
    drawThread();
    if (t) { pull(); startPoll(pull, 4000); } else stopPoll();
    setTimeout(function () { ta.focus(); }, 50);
  }
  function drawThread() {
    var b = root && root.querySelector('#acxsBody'); if (!b) return;
    if (!msgs.length) {
      b.innerHTML = '<div class="acxs-empty">' + (current ? 'No messages yet.' : 'Hi! Tell us what you need help with and a developer will reply here.') + '</div>';
      return;
    }
    b.innerHTML = msgs.map(function (m) {
      var me = m.sender === 'customer';
      return '<div class="acxs-row ' + (me ? 'me' : '') + '"><div class="acxs-msg">' + esc(m.body) +
        '<small>' + (me ? 'You' : 'Support') + ' &middot; ' + ago(m.created_at) + '</small></div></div>';
    }).join('');
    b.scrollTop = b.scrollHeight;
  }
  function pull() {
    if (!current || view !== 'thread') return;
    var s = session(); if (!s) return;
    rpc('acx_ticket_messages', { p_ticket: current.id, p_email: s.email }).then(function (rows) {
      rows = rows || [];
      if (view !== 'thread' || rows.length === lastCount) return;
      lastCount = rows.length; msgs = rows; drawThread();
    }).catch(function () {});
  }
  function send() {
    if (sending) return;
    var ta = root.querySelector('#acxsIn'), btn = root.querySelector('#acxsSend');
    var text = (ta.value || '').trim(); if (!text) return;
    var s = session();
    if (!s || !s.email) { setErr('Please sign in again, then reopen support.'); return; }
    sending = true; btn.disabled = true; setErr('');
    var p;
    if (current) {
      p = rpc('acx_ticket_post', { p_ticket: current.id, p_email: s.email, p_body: text });
    } else {
      var subject = text.replace(/\s+/g, ' ').slice(0, 70);
      p = rpc('acx_ticket_create', {
        p_company: s.companyId, p_company_name: s.companyName, p_app: s.app,
        p_name: s.name, p_email: s.email, p_subject: subject, p_body: text
      }).then(function (id) { current = { id: id, subject: subject, status: 'open' }; });
    }
    p.then(function () {
      ta.value = ''; sending = false; btn.disabled = false;
      msgs.push({ sender: 'customer', body: text, created_at: new Date().toISOString() });
      lastCount = msgs.length; drawThread();
      var h = root.querySelector('.acxs-h b'); if (h && current) h.firstChild.nodeValue = current.subject || 'Support request';
      startPoll(pull, 4000);
    }).catch(function (e) {
      sending = false; btn.disabled = false;
      setErr('Could not send: ' + e.message);
    });
  }

  /* ---------- public entry ---------- */
  window.acxOpenSupportPanel = function () {
    var s = session();
    build();
    if (!s || !s.email) {
      root.innerHTML = '<div class="acxs-h"><b>Acacia Support</b><button id="acxsX">&times;</button></div>' +
        '<div class="acxs-b"><div class="acxs-empty">Please sign in to chat with support.</div></div>';
      root.querySelector('#acxsX').onclick = close;
      return;
    }
    showList();
  };
  window.acxCloseSupportPanel = close;
})();

;/* ===== acacia-sidebar.js ===== */
/* acacia-sidebar.js - right-hand tools bar, styled like the Acacia Books right sidebar (black, emoji + word labels).
   Buttons (same order as Inventory): Notebook, Webinars, Team Status (chat), Support, Organization Details | Docs, Sheets, Photos, Calendar.
   Self-contained (own CSS + markup). Notes / saved webinars use the same localStorage keys as Books (acaciaNotes, acaciaWebinars).
   Team chat uses the acx_team_* functions (sql/acacia_team.sql); Organization Details reads the Books profile via acx_books_read. */
(function () {
  'use strict';
  if (window.__acxSidebar) return; window.__acxSidebar = true;

  var NOTES = 'acaciaNotes', WEB = 'acaciaWebinars';
  var bar, panel, head, titleEl, body, current = null, noteCat = 'Work';
  var teamTimer = null, peer = null, roster = [], lastN = -1;

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function jget(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function jset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function safeUrl(u) { return /^https?:\/\//i.test(String(u || '')); }
  function user() {
    try { if (typeof currentUser === 'function') { var u = currentUser(); if (u) return u; } } catch (e) {}
    try { if (typeof CURRENT_USER !== 'undefined' && CURRENT_USER) return CURRENT_USER; } catch (e) {}
    try { if (window.acxSession) { var s = window.acxSession(); if (s) return s.obj || s; } } catch (e) {}
    return null;
  }
  function companyId() { var u = user(); return u && (u.companyId || u.company_id) ? String(u.companyId || u.company_id) : ''; }
  function cloud() { var A = window.AcaciaCloud || {}; return { url: window.__SUPA_URL__ || A.URL, key: window.__SUPA_KEY__ || A.KEY }; }
  function rpc(fn, args) {
    var c = cloud();
    if (!c.url || !c.key) return Promise.reject(new Error('Not connected'));
    return fetch(c.url + '/rest/v1/rpc/' + fn, {
      method: 'POST', headers: { apikey: c.key, Authorization: 'Bearer ' + c.key, 'Content-Type': 'application/json' }, body: JSON.stringify(args)
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) throw new Error((j && (j.message || j.hint)) || ('Request failed (' + r.status + ')'));
        return j;
      });
    });
  }

  /* ---------- look (mirrors the Inventory sidebar + panels) ---------- */
  var css =
    '#acxsbBar{position:fixed;right:0;top:0;bottom:0;width:10rem;z-index:8990;display:none;flex-direction:column;align-items:stretch;gap:8px;padding:4px;overflow-y:auto;overflow-x:hidden;background:#000;color:#fff;box-sizing:border-box}' +
    '#acxsbBar button{width:100%;min-height:28px;flex:none;display:flex;align-items:center;justify-content:flex-start;gap:6px;text-align:left;border:0;background:transparent;color:#fff;border-radius:4px;font-size:14px;line-height:1.25;cursor:pointer;transition:all .3s;padding:4px;font-family:inherit}' +
    '#acxsbBar button:hover,#acxsbBar button.on{background:#facc15;color:#000;box-shadow:0 10px 15px -3px rgba(0,0,0,.2)}' +
    '#acxsbBar .sep{width:100%;height:1px;background:rgba(255,255,255,.25);margin:2px 0;flex:none}' +
    'body.acxsb-on .acxsb-pad{margin-right:10rem!important;margin-left:0!important;width:auto!important;max-width:none!important;min-width:0!important;box-sizing:border-box}#rightSidebar{display:none!important}' +
    'body.acxsb-on #acxhFab{right:11rem!important}body.acxsb-on #acxhPop{right:11rem!important}body.acxsb-on #acxsRoot{right:11rem!important}' +
    '#acxsbPanel{position:fixed;top:5rem;right:11rem;width:20rem;max-width:calc(100vw - 12rem);max-height:calc(100vh - 7rem);z-index:8991;display:none;flex-direction:column;overflow:hidden;background:#fff;color:#0f172a;border:1px solid #e5e7eb;border-radius:12px;box-shadow:0 25px 50px -12px rgba(0,0,0,.25);font-size:12px;line-height:1.4;font-family:inherit}' +
    '#acxsbPanel.open{display:flex}#acxsbPanel *{box-sizing:border-box;font-family:inherit}#acxsbPanel button,#acxsbPanel input,#acxsbPanel select{font-family:inherit}' +
    '#acxsbHead{padding:12px;color:#fff;font-weight:700;display:flex;justify-content:space-between;align-items:center;flex:none}' +
    '#acxsbHead button{background:none;border:0;color:#fff;font-weight:700;font-size:14px;cursor:pointer;opacity:.9}#acxsbHead button:hover{opacity:1}' +
    '#acxsbBody{display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden}' +
    '.sb-top{padding:8px;background:#f8fafc;border-bottom:1px solid #e5e7eb;flex:none}' +
    '.sb-list{flex:1;overflow-y:auto;padding:12px;background:rgba(248,250,252,.6);min-height:120px}' +
    '.sb-foot{padding:8px;background:#fff;border-top:1px solid #f3f4f6;display:flex;gap:4px;flex:none}' +
    '#acxsbPanel input,#acxsbPanel textarea,#acxsbPanel select{height:32px;padding:0 8px;border:1px solid #d1d5db;border-radius:6px;outline:none;font:inherit;background:#fff;color:#0f172a;width:100%}' +
    '#acxsbPanel input:focus,#acxsbPanel select:focus{border-color:#64748b}' +
    '.sb-btn{height:32px;padding:0 12px;border:0;border-radius:6px;color:#fff;font-weight:700;font-size:12px;cursor:pointer;white-space:nowrap}' +
    '.sb-btn.o{background:#fff;color:#6b7280;border:1px solid #e5e7eb;font-weight:500;padding:0 8px}.sb-btn.o:hover{background:#f9fafb}' +
    '.sb-chip{padding:4px 8px;border:0;border-radius:6px;font-weight:500;font-size:12px;cursor:pointer}' +
    '.sb-chip.sel{outline:2px solid currentColor}' +
    '.sb-card{background:#fff;border:1px solid #e5e7eb;border-radius:8px;padding:8px;margin-bottom:8px}' +
    '.sb-meta{color:#6b7280;font-size:11px}' +
    '.sb-x{float:right;border:0;background:none;color:#9ca3af;cursor:pointer;font-size:12px}.sb-x:hover{color:#dc2626}' +
    '.sb-empty{text-align:center;color:#94a3b8;padding:16px 0}' +
    '.sb-tm{display:flex;align-items:center;gap:8px;width:100%;text-align:left;background:#fff;border:1px solid #e5e7eb;border-radius:8px;padding:6px 8px;margin-bottom:6px;cursor:pointer;font:inherit;color:#0f172a}.sb-tm:hover{border-color:#94a3b8}' +
    '.sb-dot{display:inline-block;width:8px;height:8px;border-radius:50%;flex:none}' +
    '.sb-av{width:28px;height:28px;border-radius:50%;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;flex:none}' +
    '.sb-bd{margin-left:auto;background:#dc2626;color:#fff;border-radius:999px;font-size:10px;font-weight:700;padding:1px 6px}' +
    '.sb-msg{display:flex;margin:4px 0}.sb-msg.me{justify-content:flex-end}' +
    '.sb-b{max-width:84%;padding:6px 10px;border-radius:12px;background:#f1f5f9;white-space:pre-wrap;word-wrap:break-word}.sb-msg.me .sb-b{background:#1d4ed8;color:#fff}' +
    '.sb-b small{display:block;font-size:10px;opacity:.65;margin-top:2px}' +
    '.sb-kv{margin:0 0 4px}.sb-kv b{color:#334155}' +
    '.sb-a{color:#1d4ed8}' +
    '#acxsbBadge{display:none;position:absolute;top:50%;right:6px;transform:translateY(-50%);background:#dc2626;color:#fff;border-radius:999px;font-weight:700;font-size:9px;line-height:1;padding:2px 4px}' +
    '@media (max-width:700px){#acxsbBar{width:48px}#acxsbBar button{justify-content:center}#acxsbBar .acxsb-l{display:none}body.acxsb-on .acxsb-pad{margin-right:48px!important;margin-left:0!important;width:auto!important;max-width:none!important}body.acxsb-on #acxhFab,body.acxsb-on #acxhPop,body.acxsb-on #acxsRoot{right:64px!important}#acxsbBadge{top:-2px;right:2px;transform:none}#acxsbPanel{right:8px;left:8px;width:auto;max-width:none}}';

  var TOOLS = [
    ['notes', '📔', 'Acacia Notebook'], ['webinar', '🎥', 'Webinars'], ['team', '💬', 'Team Status'], ['meet', '📹', 'Acacia Meet', 'https://acacia-meet.vercel.app/'], ['support', '🎧', 'Support Hub'], ['org', '🏢', 'Organization Details'],
    ['-'],
    ['gdocs', '📄', 'Google Docs', 'https://docs.google.com/'], ['gsheets', '📊', 'Google Sheets', 'https://sheets.google.com/'],
    ['gphotos', '🖼️', 'Google Photos', 'https://photos.google.com/'], ['gcal', '📅', 'Google Calendar', 'https://calendar.google.com/']
  ];
  var COLORS = { notes: '#9333ea', webinar: '#e11d48', team: '#1d4ed8', org: '#047857' };

  function build() {
    var st = document.createElement('style'); st.id = 'acxsbCss'; st.textContent = css; document.head.appendChild(st);
    bar = document.createElement('aside'); bar.id = 'acxsbBar';
    bar.innerHTML = TOOLS.map(function (t) {
      if (t[0] === '-') return '<div class="sep"></div>';
      var badge = t[0] === 'team' ? '<i id="acxsbBadge" style="font-style:normal"></i>' : '';
      return '<button type="button" data-t="' + t[0] + '" title="' + t[2] + '" style="position:relative"><span>' + t[1] + '</span><span class="acxsb-l">' + t[2] + '</span>' + badge + '</button>';
    }).join('');
    panel = document.createElement('div'); panel.id = 'acxsbPanel';
    panel.innerHTML = '<div id="acxsbHead"><span id="acxsbTitle"></span><button type="button" data-c="1">✕</button></div><div id="acxsbBody"></div>';
    document.body.appendChild(bar); document.body.appendChild(panel);
    head = $('acxsbHead'); titleEl = $('acxsbTitle'); body = $('acxsbBody');
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-t]'); if (!b) return;
      var t = b.getAttribute('data-t');
      if (t === 'support') { closePanel(); var f = $('acxhFab'); if (typeof window.toggleSupportPopup === 'function') window.toggleSupportPopup(); else if (f) f.click(); return; }
      for (var i = 0; i < TOOLS.length; i++) if (TOOLS[i][0] === t && TOOLS[i][3]) { closePanel(); window.open(TOOLS[i][3], '_blank', 'noopener'); return; }
      openTool(t);
    });
    panel.addEventListener('click', function (e) { if (e.target.closest('[data-c]')) closePanel(); });
    setInterval(tick, 1000); setInterval(bgTick, 30000); setTimeout(bgTick, 4000);
  }
  var padded = [];
  function appTopbar() {
    var list = document.querySelectorAll('#topbar, .topbar, header');
    for (var i = 0; i < list.length; i++) {
      var r = list[i].getBoundingClientRect();
      if (r.height > 0 && r.width > 0 && r.top <= 2 && r.height < 140) return list[i];
    }
    return null;
  }
  function unpad() { padded.forEach(function (n) { n.classList.remove('acxsb-pad'); }); padded = []; }
  function tick() {
    var on = !!user();
    bar.style.display = on ? 'flex' : 'none';
    document.body.classList.toggle('acxsb-on', on);
    if (!on) { unpad(); closePanel(); return; }
    var tb = appTopbar(), t = 0;
    if (tb) {
      t = Math.max(0, Math.round(tb.getBoundingClientRect().bottom));
      var P = tb.parentNode;
      if (P && (padded.length === 0 || padded[0].parentNode !== P || padded.length !== P.children.length - 1 - (bar.parentNode === P ? 1 : 0) - (panel.parentNode === P ? 1 : 0))) {
        unpad();
        [].forEach.call(P.children, function (c) {
          if (c === tb || c === bar || c === panel || c.tagName === 'SCRIPT' || c.tagName === 'STYLE') return;
          c.classList.add('acxsb-pad'); padded.push(c);
        });
      }
    }
    bar.style.top = t + 'px';
    panel.style.top = Math.max(80, t + 12) + 'px';
  }
  function stopTeamPoll() { if (teamTimer) { clearInterval(teamTimer); teamTimer = null; } }
  function closePanel() {
    stopTeamPoll(); panel.classList.remove('open'); current = null;
    [].forEach.call(bar.querySelectorAll('button.on'), function (b) { b.classList.remove('on'); });
  }
  function openTool(t) {
    if (current === t) return closePanel();
    closePanel(); current = t; panel.classList.add('open');
    head.style.background = COLORS[t] || '#334155';
    var b = bar.querySelector('[data-t="' + t + '"]'); if (b) b.classList.add('on');
    if (t === 'notes') notes(); else if (t === 'webinar') webinars(); else if (t === 'team') team(); else if (t === 'org') org();
  }

  /* ---------- Notebook ---------- */
  var CATS = { Work: ['#f3e8ff', '#7e22ce'], Personal: ['#dbeafe', '#1d4ed8'], Ideas: ['#fef3c7', '#b45309'] };
  function loadNotes() {
    return (jget(NOTES, []) || []).map(function (e) {
      return { text: e.text || '', category: e.category || 'Work', pinned: !!e.pinned, date: e.date || new Date().toLocaleString(), ts: typeof e.ts === 'number' ? e.ts : 0 };
    });
  }
  function notes() {
    titleEl.textContent = '📔 Acacia Notebook';
    body.innerHTML =
      '<div class="sb-top" style="display:flex;gap:4px">' + Object.keys(CATS).map(function (c) {
        return '<button type="button" class="sb-chip' + (c === noteCat ? ' sel' : '') + '" data-cat="' + c + '" style="background:' + CATS[c][0] + ';color:' + CATS[c][1] + '">' + c + '</button>';
      }).join('') + '</div>' +
      '<div class="sb-list" id="acxsbNl"></div>' +
      '<div class="sb-foot"><input id="acxsbNt" type="text" placeholder="Write a note..." style="flex:1"><button class="sb-btn" id="acxsbNs" type="button" style="background:#9333ea">Save</button><button class="sb-btn o" id="acxsbNc" type="button">Clear</button></div>';
    [].forEach.call(body.querySelectorAll('[data-cat]'), function (b) { b.onclick = function () { noteCat = b.getAttribute('data-cat'); notes(); }; });
    var all = loadNotes().map(function (n, i) { n._i = i; return n; }).sort(function (a, b) { return (b.pinned - a.pinned) || (b.ts - a.ts); });
    $('acxsbNl').innerHTML = all.length ? all.map(function (n) {
      var c = CATS[n.category] || CATS.Work;
      return '<div class="sb-card"><button class="sb-x" data-del="' + n._i + '" type="button" title="Delete">✕</button>' +
        '<span class="sb-meta"><span style="background:' + c[0] + ';color:' + c[1] + ';border-radius:4px;padding:1px 6px;font-weight:600">' + esc(n.category) + '</span> ' + esc(n.date) + '</span>' +
        '<div style="white-space:pre-wrap;margin-top:4px">' + esc(n.text) + '</div></div>';
    }).join('') : '<div class="sb-empty">No notes yet.</div>';
    var save = function () {
      var t = $('acxsbNt').value.trim(); if (!t) return;
      var a = loadNotes(); a.push({ text: t, category: noteCat, pinned: false, date: new Date().toLocaleString(), ts: Date.now() }); jset(NOTES, a); notes();
    };
    $('acxsbNs').onclick = save; $('acxsbNt').onkeydown = function (e) { if (e.key === 'Enter') save(); };
    $('acxsbNc').onclick = function () { if (confirm('Clear all notes?')) { jset(NOTES, []); notes(); } };
    [].forEach.call(body.querySelectorAll('[data-del]'), function (b) {
      b.onclick = function () { var a = loadNotes(); a.splice(parseInt(b.getAttribute('data-del'), 10), 1); jset(NOTES, a); notes(); };
    });
  }

  /* ---------- Webinars ---------- */
  function webinars() {
    titleEl.textContent = '🎥 Webinar Scheduler';
    body.innerHTML =
      '<div class="sb-top"><input id="acxsbWt" type="text" placeholder="Webinar Session Title" style="margin-bottom:6px">' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px"><input id="acxsbWd" type="datetime-local"><input id="acxsbWl" type="text" placeholder="Meeting URL Link"></div>' +
      '<div style="display:flex;gap:6px"><button class="sb-btn" id="acxsbWa" type="button" style="flex:1;background:#e11d48">Add Session</button><button class="sb-btn o" id="acxsbWc" type="button">Clear</button></div></div>' +
      '<div class="sb-list" id="acxsbWl2"></div>';
    var devRows = null;
    var paint = function (dev) {
      var mine = jget(WEB, []) || [], h = '';
      if (dev && dev.length) {
        h += '<div class="sb-meta" style="margin-bottom:6px"><b>From the Acacia team</b></div>' + dev.map(function (w) {
          var done = w.status === 'completed' || Date.now() > new Date(w.starts_at).getTime() + (w.duration_min || 60) * 60000;
          var act = done ? (safeUrl(w.recording_url) ? '<a href="' + esc(w.recording_url) + '" target="_blank" rel="noopener" class="sb-a">▶ Watch recording</a>' : '<span class="sb-meta">Session ended</span>')
            : (safeUrl(w.join_url) ? '<a href="' + esc(w.join_url) + '" target="_blank" rel="noopener" class="sb-a">Join webinar</a>' : '<span class="sb-meta">Join link coming soon</span>');
          return '<div class="sb-card"><b>' + esc(w.title) + '</b><div class="sb-meta">' + esc(new Date(w.starts_at).toLocaleString()) + (w.host ? ' · ' + esc(w.host) : '') + '</div>' + act + '</div>';
        }).join('');
      }
      h += '<div class="sb-meta" style="margin:' + (h ? '10px' : '0') + ' 0 6px"><b>My sessions</b></div>' + (mine.length ? mine.map(function (w, i) {
        return '<div class="sb-card"><button class="sb-x" data-wd="' + i + '" type="button">✕</button><b>' + esc(w.title) + '</b><div class="sb-meta">' + esc(new Date(w.date).toLocaleString()) + '</div>' +
          (safeUrl(w.link) ? '<a href="' + esc(w.link) + '" target="_blank" rel="noopener" class="sb-a">Join webinar</a>' : '') + '</div>';
      }).join('') : '<div class="sb-empty">No sessions scheduled.</div>');
      var box = $('acxsbWl2'); if (!box) return; box.innerHTML = h;
      [].forEach.call(box.querySelectorAll('[data-wd]'), function (b) {
        b.onclick = function () { var a = jget(WEB, []) || []; a.splice(parseInt(b.getAttribute('data-wd'), 10), 1); jset(WEB, a); paint(devRows); };
      });
    };
    paint(null);
    $('acxsbWa').onclick = function () {
      var t = $('acxsbWt').value.trim(), d = $('acxsbWd').value, l = $('acxsbWl').value.trim();
      if (!t || !d || !l) return alert('Please fill in title, date and link.');
      if (!safeUrl(l)) return alert('The link must start with http:// or https://');
      var a = jget(WEB, []) || []; a.push({ title: t, date: d, link: l }); jset(WEB, a);
      $('acxsbWt').value = ''; $('acxsbWd').value = ''; $('acxsbWl').value = ''; paint(devRows);
    };
    $('acxsbWc').onclick = function () { if (confirm('Clear all your sessions?')) { jset(WEB, []); paint(devRows); } };
    var c = cloud(); if (!c.url || !c.key) return;
    fetch(c.url + '/rest/v1/acacia_webinars?status=in.(scheduled,completed)&order=starts_at.desc&limit=30', { headers: { apikey: c.key, Authorization: 'Bearer ' + c.key } })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (rows) {
        var cid = companyId().toLowerCase();
        devRows = (rows || []).filter(function (r) { return !r.company_ids || !r.company_ids.length || r.company_ids.map(function (x) { return String(x).toLowerCase(); }).indexOf(cid) > -1; });
        if (current === 'webinar') paint(devRows);
      }).catch(function () {});
  }

  /* ---------- Team Status + chat ---------- */
  var STATUS = [
    { id: 'available', label: 'Available', color: '#16a34a' }, { id: 'busy', label: 'Busy', color: '#dc2626' },
    { id: 'away', label: 'Away', color: '#d97706' }, { id: 'offline', label: 'Offline', color: '#6b7280' }
  ];
  var AVC = ['#ef4444', '#f97316', '#ca8a04', '#16a34a', '#0891b2', '#2563eb', '#7c3aed', '#db2777'];
  function me() {
    var u = user(); if (!u) return null;
    var key = String(u.email || u.username || u.user || u.login || u.login_id || '').trim().toLowerCase();
    if (!key) return null;
    return { key: key, name: String(u.name || u.fullName || u.username || key.replace(/@.*$/, '')), company: companyId() };
  }
  function stInfo(id) { for (var i = 0; i < STATUS.length; i++) if (STATUS[i].id === id) return STATUS[i]; return STATUS[3]; }
  function colorFor(k) { for (var a = 0, i = 0; i < k.length; i++) a = (31 * a + k.charCodeAt(i)) >>> 0; return AVC[a % AVC.length]; }
  function ini(n) { n = String(n || '?').trim(); var p = n.split(/\s+/); return (p.length > 1 ? p[0][0] + p[1][0] : n.slice(0, 2)).toUpperCase(); }
  function setBadge(n) { var b = $('acxsbBadge'); if (!b) return; b.style.display = n > 0 ? 'inline-block' : 'none'; b.textContent = n > 99 ? '99+' : String(n); }
  function myStatus() { return localStorage.getItem('acxsbStatus') || 'available'; }
  function pushStatus(st) {
    var m = me(); if (!m) return Promise.resolve();
    return rpc('acx_team_set_status', { p_company: m.company, p_user: m.key, p_name: m.name, p_status: st || myStatus() }).catch(function () {});
  }
  function team() {
    var m = me();
    titleEl.textContent = '💬 Team Status';
    if (!m) { body.innerHTML = '<div class="sb-list sb-empty">Please sign in again.</div>'; return; }
    peer = null; lastN = -1;
    var st = myStatus(); pushStatus(st);
    body.innerHTML =
      '<div class="sb-top"><div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><div class="sb-av" style="background:' + colorFor(m.key) + '">' + esc(ini(m.name)) + '</div>' +
      '<div style="flex:1;min-width:0"><b>' + esc(m.name) + '</b><div class="sb-meta">You</div></div>' +
      '<select id="acxsbSt" style="width:auto">' + STATUS.map(function (s) { return '<option value="' + s.id + '"' + (s.id === st ? ' selected' : '') + '>' + s.label + '</option>'; }).join('') + '</select></div>' +
      '<input id="acxsbTs" type="search" placeholder="Search teammates..." autocomplete="off"></div>' +
      '<div class="sb-list" id="acxsbTl"><div class="sb-meta">Loading...</div></div>';
    $('acxsbSt').onchange = function () { localStorage.setItem('acxsbStatus', this.value); pushStatus(this.value).then(loadRoster); };
    $('acxsbTs').oninput = drawRoster;
    loadRoster(); stopTeamPoll(); teamTimer = setInterval(loadRoster, 6000);
  }
  function loadRoster() {
    var m = me(); if (!m || peer) return;
    Promise.all([rpc('acx_team_roster', { p_company: m.company }), rpc('acx_team_unread', { p_company: m.company, p_me: m.key })]).then(function (r) {
      var un = {}; (r[1] || []).forEach(function (x) { un[x.from_key] = x.n; });
      roster = (r[0] || []).filter(function (x) { return x.user_key !== m.key; }).map(function (x) { x.unread = un[x.user_key] || 0; return x; });
      drawRoster();
    }).catch(function (e) {
      var l = $('acxsbTl'); if (l && !peer) l.innerHTML = '<div class="sb-meta">Could not load your team.<br>' + esc(e.message) + '<br>Ask the developer to run <b>acacia_team.sql</b> in Supabase.</div>';
    });
  }
  function drawRoster() {
    var l = $('acxsbTl'); if (!l || peer) return;
    var q = ($('acxsbTs') && $('acxsbTs').value || '').toLowerCase().trim();
    var rows = roster.filter(function (x) { return !q || String(x.name || x.user_key).toLowerCase().indexOf(q) > -1; });
    rows.sort(function (a, b) { return (b.unread - a.unread) || ((a.status === 'offline') - (b.status === 'offline')) || String(a.name || a.user_key).localeCompare(String(b.name || b.user_key)); });
    l.innerHTML = rows.length ? rows.map(function (x) {
      var s = stInfo(x.status), nm = x.name || x.user_key;
      return '<button type="button" class="sb-tm" data-k="' + esc(x.user_key) + '"><div class="sb-av" style="background:' + colorFor(x.user_key) + '">' + esc(ini(nm)) + '</div>' +
        '<div style="min-width:0"><b>' + esc(nm) + '</b><div class="sb-meta"><span class="sb-dot" style="background:' + s.color + '"></span> ' + s.label + '</div></div>' +
        (x.unread ? '<span class="sb-bd">' + x.unread + '</span>' : '') + '</button>';
    }).join('') : '<div class="sb-empty">No teammates yet. People appear here after they sign in to any Acacia app.</div>';
    [].forEach.call(l.querySelectorAll('[data-k]'), function (b) {
      b.onclick = function () { var k = b.getAttribute('data-k'); openConv(roster.filter(function (x) { return x.user_key === k; })[0]); };
    });
  }
  function openConv(p) {
    var m = me(); if (!m || !p) return;
    peer = p; lastN = -1; stopTeamPoll();
    var s = stInfo(p.status), nm = p.name || p.user_key;
    titleEl.textContent = '💬 ' + nm;
    body.innerHTML =
      '<div class="sb-top" style="display:flex;align-items:center;gap:8px"><button class="sb-btn o" id="acxsbBk" type="button">←</button><div class="sb-av" style="background:' + colorFor(p.user_key) + '">' + esc(ini(nm)) + '</div>' +
      '<div><b>' + esc(nm) + '</b><div class="sb-meta"><span class="sb-dot" style="background:' + s.color + '"></span> ' + s.label + '</div></div></div>' +
      '<div class="sb-list" id="acxsbMs" style="min-height:200px"><div class="sb-meta">Loading...</div></div>' +
      '<div class="sb-foot"><input id="acxsbMi" type="text" placeholder="Type a message..." autocomplete="off" style="flex:1"><button class="sb-btn" id="acxsbMsend" type="button" style="background:#1d4ed8">Send</button></div>' +
      '<div class="sb-meta" id="acxsbMe" style="color:#dc2626;padding:0 8px 6px"></div>';
    $('acxsbBk').onclick = function () { stopTeamPoll(); team(); };
    var send = function () {
      var t = ($('acxsbMi').value || '').trim(); if (!t) return;
      $('acxsbMsend').disabled = true;
      rpc('acx_team_send', { p_company: m.company, p_from: m.key, p_from_name: m.name, p_to: p.user_key, p_body: t }).then(function () {
        $('acxsbMi').value = ''; $('acxsbMsend').disabled = false; $('acxsbMe').textContent = ''; pullThread();
      }).catch(function (e) { $('acxsbMsend').disabled = false; $('acxsbMe').textContent = 'Could not send: ' + e.message; });
    };
    $('acxsbMsend').onclick = send;
    $('acxsbMi').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); send(); } };
    pullThread(); teamTimer = setInterval(pullThread, 4000);
    setTimeout(function () { var i = $('acxsbMi'); if (i) i.focus(); }, 50);
  }
  function pullThread() {
    var m = me(); if (!m || !peer) return;
    rpc('acx_team_thread', { p_company: m.company, p_me: m.key, p_peer: peer.user_key }).then(function (rows) {
      rows = rows || []; var box = $('acxsbMs'); if (!box || rows.length === lastN) return;
      lastN = rows.length;
      box.innerHTML = rows.length ? rows.map(function (x) {
        return '<div class="sb-msg ' + (x.from_key === m.key ? 'me' : '') + '"><div class="sb-b">' + esc(x.body) + '<small>' + esc(new Date(x.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })) + '</small></div></div>';
      }).join('') : '<div class="sb-empty">Say hello 👋</div>';
      box.scrollTop = box.scrollHeight;
      rpc('acx_team_mark_read', { p_company: m.company, p_me: m.key, p_peer: peer.user_key }).catch(function () {});
    }).catch(function () {});
  }
  function bgTick() {
    var m = me(); if (!m) return;
    pushStatus();
    rpc('acx_team_unread', { p_company: m.company, p_me: m.key }).then(function (rows) {
      setBadge((rows || []).reduce(function (a, x) { return a + (x.n || 0); }, 0));
    }).catch(function () {});
  }

  /* ---------- Organization Details (Books organization profile) ---------- */
  function org() {
    titleEl.textContent = '🏢 Organization Details';
    var cid = companyId(), u = user() || {}, fb = u.companyName || u.company || '';
    body.innerHTML = '<div class="sb-list"><div class="sb-meta">Loading...</div></div>';
    var show = function (h) { if (current === 'org') body.innerHTML = '<div class="sb-list">' + h + '</div>'; };
    rpc('acx_books_read', { p_company: cid, p_keys: ['orgInfo', 'orgInfo_' + cid] }).then(function (rows) {
      var info = null;
      (rows || []).sort(function (a, b) { return new Date(b.updated_at) - new Date(a.updated_at); }).some(function (r) {
        try { var v = r.value; if (typeof v === 'string') v = JSON.parse(v); if (typeof v === 'string') v = JSON.parse(v); if (v && typeof v === 'object') { info = v; return true; } } catch (e) {}
        return false;
      });
      if (!info) return show('<div class="sb-kv"><b>Company:</b> ' + esc(fb || cid) + '</div><div class="sb-kv"><b>Company ID:</b> ' + esc(cid) + '</div><div class="sb-meta" style="margin-top:8px">No organization profile found yet. Fill it in under Organization Profile in Acacia Books.</div>');
      var F = [['Company Name', 'name'], ['PIN/Tax ID', 'pin'], ['Industry', 'industry'], ['Location', 'location'], ['Address', 'address'], ['Phone', 'phone'], ['Email', 'email'],
        ['Currency', 'currency'], ['Base Currency', 'baseCurrency'], ['Fiscal Year', 'fiscalYear'], ['Report Basis', 'reportBasis'], ['Language', 'language'], ['Time Zone', 'timeZone'],
        ['Date Format', 'dateFormat'], ['Primary Contact', 'primaryContact'], ['Primary Email', 'primaryContactEmail'], ['Company ID', 'companyId']];
      var h = ((info.logo && /^data:image\//i.test(String(info.logo))) || safeUrl(info.logo)) ? '<div style="text-align:center;margin-bottom:8px"><img src="' + esc(info.logo) + '" alt="Logo" style="width:72px;height:72px;object-fit:contain;border:1px solid #e5e7eb;border-radius:8px;background:#fff"></div>' : '';
      F.forEach(function (f) { if (info[f[1]]) h += '<div class="sb-kv"><b>' + f[0] + ':</b> ' + esc(info[f[1]]) + '</div>'; });
      if (Array.isArray(info.additionalFields) && info.additionalFields.length) {
        h += '<div class="sb-meta" style="margin:8px 0 4px;border-top:1px solid #e5e7eb;padding-top:6px"><b>Additional Information</b></div>';
        info.additionalFields.forEach(function (f) { h += '<div class="sb-kv"><b>' + esc(f.label) + ':</b> ' + esc(f.value) + '</div>'; });
      }
      show(h || '<div class="sb-meta">Organization profile is empty.</div>');
    }).catch(function (e) {
      show('<div class="sb-kv"><b>Company:</b> ' + esc(fb || cid) + '</div><div class="sb-kv"><b>Company ID:</b> ' + esc(cid) + '</div><div class="sb-meta" style="margin-top:8px">Could not load the organization profile (' + esc(e.message) + '). Ask the developer to run the latest SQL.</div>');
    });
  }

  /* ---------- Bell + Training (register): loads acacia-whatsnew.js from this folder and starts it for the logged-in user ---------- */
  (function () {
    var last = '', loading = false;
    function start() {
      var u = user(), lid = u && (u.email || u.username || u.loginId), cid = companyId();
      var key = lid && cid ? String(lid).toLowerCase() + '|' + cid : '';
      if (key === last) return; last = key;
      var b = document.getElementById('awnBell'), p = document.getElementById('awnPanel');
      if (!key) { if (b) b.style.display = 'none'; if (p) p.classList.remove('open'); return; }
      if (b) b.style.display = '';
      window.AcaciaWhatsNew.init({ loginId: lid, companyId: cid, userName: u.fullName || u.name || '', keepJoinUrl: true });
    }
    function tick() {
      if (window.AcaciaWhatsNew) return start();
      return;
    }
    setInterval(tick, 2000);
  })();

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();

;/* ===== acacia-signout.js ===== */
/* acacia-signout.js - puts a "Log out" button at the bottom of the LEFT sidebar so it is always one click away.
   Self-contained (own CSS). It calls the app's own logout, so nothing about login/sync changes.
   Works with: handleLogout() (CRM, Expenses, Payroll, Sell, Mail), signOut() (Inventory, Plans),
   and the #aclOut button (School, Hospital, Meet). */
(function () {
  'use strict';
  if (window.__acxSignOut) return; window.__acxSignOut = true;

  var SIDES = ['#sidebar', 'aside.sidebar', 'div.sidebar', 'aside.w-60', 'nav#nav'];

  var css =
    '#acxSignOut{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;margin-top:auto;padding:10px 14px;' +
    'position:sticky;bottom:0;z-index:5;background:inherit;color:inherit;font:inherit;font-weight:600;text-align:left;cursor:pointer;' +
    'border:0;border-top:1px solid rgba(128,128,128,.35);border-radius:0;flex:none}' +
    '#acxSignOut:hover{background:rgba(128,128,128,.22)}' +
    'nav#nav #acxSignOut{border-radius:7px;margin-top:12px}' +
    '#aclOut{display:none!important}';
  var st = document.createElement('style'); st.textContent = css; (document.head || document.documentElement).appendChild(st);

  function findSide() {
    for (var i = 0; i < SIDES.length; i++) {
      var el = document.querySelector(SIDES[i]);
      if (el) return el;
    }
    return null;
  }

  function logout() {
    try {
      if (typeof window.handleLogout === 'function') return window.handleLogout();
      if (typeof window.signOut === 'function') return window.signOut();
    } catch (e) { console.error(e); }
    var o = document.getElementById('aclOut');
    if (o) { o.click(); return; }
    var h = document.querySelector('[onclick*="handleLogout"],[onclick*="signOut"]');
    if (h) h.click();
  }

  function build() {
    var b = document.createElement('button');
    b.id = 'acxSignOut'; b.type = 'button'; b.title = 'Log out of this app';
    b.innerHTML = '<span aria-hidden="true">\u238B</span><span>Log out</span>';
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); logout(); });
    return b;
  }

  function ensure() {
    var side = findSide(); if (!side) return;
    /* School / Hospital / Meet only create their log-out when someone is logged in, so only show it then */
    var needsSession = side.matches('nav#nav');
    var existing = document.getElementById('acxSignOut');
    var loggedIn = !needsSession || !!document.getElementById('aclOut');
    if (!loggedIn) { if (existing) existing.remove(); return; }
    if (existing && existing.parentNode === side && side.lastElementChild === existing) return;
    if (existing) existing.remove();
    side.appendChild(build());
  }

  var t = null;
  function soon() { clearTimeout(t); t = setTimeout(ensure, 60); }

  function start() {
    ensure();
    var side = findSide();
    if (side) new MutationObserver(soon).observe(side, { childList: true });
    if (document.body) new MutationObserver(soon).observe(document.body, { childList: true });
    setTimeout(ensure, 500); setTimeout(ensure, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

;/* ===== acacia-help.js ===== */
/* Acacia Support popup (Acacia Inventory) - same look and help options as Acacia Books: a "Support" button, then Navigate, AI Assistant, Chat, Email.
   Self-contained: injects its own styles and button. The Navigate list is read from this app's own left sidebar, so it always matches the menu. */
(function () {
  'use strict';
  if (window.__acxHelp) return; window.__acxHelp = true;
  var CFG = {
    app: "Inventory", title: "Acacia Inventory", email: "developeracaciabooks@gmail.com,adminacaciabooks@gmail.com",
    nav: "#navList button", skip: "", active: ".active",
    general: [{"module": "Sign in & data sync", "keywords": ["sync", "syncing", "another device", "other computer", "phone", "data missing", "lost data", "login", "sign in", "same email", "company name", "teammate", "team member"], "answer": "☁️ <b>Sign in & data sync</b>\n\nSign in with the same <b>email and company name</b> on any computer or phone and you get the same company data.\n1. Changes are saved to the cloud a few seconds after you make them.\n2. The app also checks for your teammates' changes about every 30 seconds.\n3. If two people edit at once, both sets of changes are kept (records are merged, not replaced).\n4. If you are offline, your work is kept in this browser and syncs when you are back online."}]
  };
  CFG.screens = [];
  var KB = [], NAVEL = {}, history = [];
  function $(id) { return document.getElementById(id); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  if (!window.acxSession) window.acxSession = function () { try { var u = JSON.parse(localStorage.getItem('acacia_session') || 'null'); return u && u.companyId ? { companyId: String(u.companyId), obj: u } : null; } catch (e) { return null; } };


  /* ---------- app hooks ---------- */
  function loggedIn() { try { return !!JSON.parse(localStorage.getItem('acacia_session') || 'null'); } catch (e) { return false; } }
  function navItems() {
    var out = [], seen = {};
    Array.prototype.forEach.call(document.querySelectorAll(CFG.nav), function (el) {
      if (CFG.skip && el.matches(CFG.skip)) return;
      var t = (el.textContent || '').replace(/\s+/g, ' ').trim().replace(/\s*\d+$/, '').trim();
      if (!t || t.length > 40 || seen[t]) return; seen[t] = 1;
      out.push({ el: el, label: t });
    });
    return out;
  }
  function refreshKB() {
    NAVEL = {};
    var rows = navItems();
    CFG.screens = rows.map(function (r, i) { var id = 'n' + i; NAVEL[id] = r.el; return { id: id, module: r.label, el: r.el }; });
    KB = CFG.screens.map(function (s) {
      var m = s.module.toLowerCase();
      return { module: s.module, tab: s.id, keywords: [m, 'navigate ' + m, 'open ' + m, 'where is ' + m],
        answer: '\ud83d\udccd <b>' + esc(s.module) + '</b>\n\nHow to get there:\n1. Open the left sidebar.\n2. Click <b>' + esc(s.module) + '</b>.' };
    }).concat(CFG.general || []);
  }
  function currentScreen() {
    for (var i = 0; i < CFG.screens.length; i++) { var el = CFG.screens[i].el; if (el && el.matches && el.matches(CFG.active)) return CFG.screens[i]; }
    return null;
  }
  function go(id) {
    try { var el = NAVEL[id]; if (el) el.click(); } catch (e) { console.error(e); }
    $('acxhPop').classList.remove('open');
  }
  refreshKB();

  /* ---------- styles + markup ---------- */
  var css = '' +
    '#acxhFab{position:fixed;right:16px;bottom:16px;z-index:9000;padding:6px 14px;border-radius:9999px;border:0;background:#1e3a8a;color:#fff;font:600 14px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;cursor:pointer;box-shadow:0 25px 50px -12px rgba(0,0,0,.25);display:none;transition:transform .15s,background .15s}' +
    '#acxhFab:hover{background:#1e40af;transform:scale(1.05)}' +
    '#acxhPop{position:fixed;right:16px;bottom:80px;z-index:9001;width:384px;max-width:calc(100vw - 24px);background:#fff;color:#0f172a;border:1px solid #e5e7eb;border-radius:12px;box-shadow:0 25px 50px -12px rgba(0,0,0,.25);overflow:hidden;display:none;flex-direction:column;font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}' +
    '#acxhPop.open{display:flex}' +
    '#acxhPop *{box-sizing:border-box}' +
    '.acxh-head{display:flex;align-items:center;justify-content:space-between;padding:12px;background:#fff;border-bottom:1px solid #e5e7eb;box-shadow:0 4px 6px -1px rgba(0,0,0,.1)}' +
    '.acxh-who{display:flex;align-items:center;gap:10px}.acxh-av{position:relative;width:32px;height:32px;border-radius:50%;background:#f3f4f6;border:1px solid #d1d5db;display:flex;align-items:center;justify-content:center;font-size:14px}' +
    '.acxh-av i{position:absolute;right:0;bottom:0;width:10px;height:10px;background:#34d399;border:2px solid #fff;border-radius:50%}' +
    '.acxh-head b{display:block;font-size:14px;font-weight:700;letter-spacing:.025em;line-height:1;color:#000}.acxh-head small{display:block;color:#6b7280;font-size:12px;line-height:1.2;margin-top:2px}' +
    '.acxh-x{border:0;background:none;color:#64748b;font-size:16px;cursor:pointer;width:28px;height:28px;border-radius:8px}.acxh-x:hover{background:#f1f5f9;color:#000}' +
    '.acxh-ctx{display:none;justify-content:space-between;gap:8px;background:#eff6ff;border-bottom:1px solid #dbeafe;color:#1e3a8a;padding:6px 12px;font-size:12.5px}' +
    '.acxh-ctx.show{display:flex}.acxh-ctx button{border:0;background:none;color:#1e3a8a;font-weight:600;text-decoration:underline;cursor:pointer;font-size:12.5px}' +
    '.acxh-pane{display:none;flex-direction:column}.acxh-pane.show{display:flex}' +
    '.acxh-menu{padding:12px;background:#f8fafc}.acxh-menu p{margin:0 0 8px;color:#64748b;font-size:13px}' +
    '.acxh-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}' +
    '.acxh-card{display:flex;flex-direction:column;gap:2px;text-align:left;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px;cursor:pointer;font:inherit;box-shadow:0 1px 2px rgba(0,0,0,.05)}' +
    '.acxh-card:hover{background:#eff6ff;border-color:#93c5fd}.acxh-card b{font-size:13.5px}.acxh-card span{color:#64748b;font-size:12px}' +
    '.acxh-bar{display:flex;gap:8px;align-items:center;padding:8px;border-bottom:1px solid #e2e8f0;background:#fff}' +
    '.acxh-back{border:0;background:none;color:#475569;font-weight:600;cursor:pointer;padding:4px 6px;border-radius:6px;font-size:13px}.acxh-back:hover{background:#f1f5f9}' +
    '.acxh-bar input,.acxh-send input{flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:7px 10px;font:inherit;font-size:13.5px;min-width:0;background:#f8fafc;color:#0f172a}' +
    '.acxh-bar input:focus,.acxh-send input:focus{outline:2px solid #2563eb;background:#fff}' +
    '.acxh-list{height:300px;overflow-y:auto;padding:8px;background:#f8fafc;display:flex;flex-direction:column;gap:6px}' +
    '.acxh-item{display:flex;justify-content:space-between;align-items:center;width:100%;text-align:left;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:9px 10px;cursor:pointer;font:inherit;font-weight:600;color:#0f172a}' +
    '.acxh-item:hover{background:#eff6ff;border-color:#93c5fd}.acxh-item i{color:#94a3b8;font-style:normal}' +
    '.acxh-box{background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:10px;line-height:1.5}' +
    '.acxh-go{display:block;width:100%;margin-top:8px;background:#1e3a8a;color:#fff;border:0;border-radius:8px;padding:8px 10px;font:inherit;font-weight:600;cursor:pointer}.acxh-go:hover{background:#1d4ed8}' +
    '.acxh-msgs{height:260px;overflow-y:auto;padding:10px;background:#f8fafc;display:flex;flex-direction:column;gap:8px}' +
    '.acxh-me{align-self:flex-end;background:#1e3a8a;color:#fff;border-radius:10px;padding:8px 10px;max-width:85%}' +
    '.acxh-bot{align-self:flex-start;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:8px 10px;max-width:90%;line-height:1.5}' +
    '.acxh-send{display:flex;gap:6px;padding:8px;border-top:1px solid #e2e8f0;background:#fff}' +
    '.acxh-send button{border:0;background:#1e3a8a;color:#fff;border-radius:8px;padding:0 14px;font:inherit;font-weight:600;cursor:pointer}' +
    '.acxh-esc{display:none;gap:6px;padding:0 8px 8px;background:#fff}.acxh-esc.show{display:flex}' +
    '.acxh-esc button{flex:1;border:1px solid #cbd5e1;background:#fff;border-radius:8px;padding:6px;font:inherit;font-size:12.5px;cursor:pointer}.acxh-esc button:hover{background:#f1f5f9}';

  function build() {
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var fab = document.createElement('button');
    fab.id = 'acxhFab'; fab.type = 'button'; fab.title = 'Help & Support'; fab.textContent = 'Support';
    var pop = document.createElement('div'); pop.id = 'acxhPop';
    pop.innerHTML =
      '<div class="acxh-head"><div class="acxh-who"><div class="acxh-av">🤖<i></i></div><div><b>Acacia Support</b><small>How can we help?</small></div></div><button class="acxh-x" data-a="close" type="button">✕</button></div>' +
      '<div class="acxh-ctx" id="acxhCtx"></div>' +
      '<div class="acxh-pane acxh-menu show" id="acxhMenu"><p>Pick how you\'d like help:</p><div class="acxh-grid">' +
        '<button class="acxh-card" data-a="nav" type="button"><span>🧭</span><b>Navigate</b><span>Find any module & how to get there</span></button>' +
        '<button class="acxh-card" data-a="ai" type="button"><span>🤖</span><b>AI Assistant</b><span>Ask a question, get an instant answer</span></button>' +
        '<button class="acxh-card" data-a="chat" type="button"><span>💬</span><b>Chat</b><span>Live chat with our team</span></button>' +
        '<button class="acxh-card" data-a="email" type="button"><span>✉️</span><b>Email</b><span>Send us an email about this screen</span></button>' +
      '</div></div>' +
      '<div class="acxh-pane" id="acxhNav"><div class="acxh-bar"><button class="acxh-back" data-a="menu" type="button">← Back</button><input id="acxhSearch" placeholder="Search modules…" autocomplete="off"></div><div class="acxh-list" id="acxhRes"></div></div>' +
      '<div class="acxh-pane" id="acxhAI"><div class="acxh-bar"><button class="acxh-back" data-a="menu" type="button">← Back</button><b style="font-size:13px">🤖 AI Assistant</b></div><div class="acxh-msgs" id="acxhMsgs"></div>' +
        '<div class="acxh-esc" id="acxhEsc"><button data-a="email" type="button">✉️ Email support</button><button data-a="chat" type="button">💬 Chat with us</button></div>' +
        '<form class="acxh-send" id="acxhForm"><input id="acxhQ" placeholder="Ask about ' + esc(CFG.title) + '…" autocomplete="off"><button type="submit">Send</button></form></div>';
    document.body.appendChild(fab); document.body.appendChild(pop);

    fab.addEventListener('click', toggle);
    pop.addEventListener('click', function (e) {
      var t = e.target.closest('[data-a],[data-m],[data-go]'); if (!t) return;
      if (t.dataset.go) return go(t.dataset.go);
      if (t.dataset.m) return showDetail(t.dataset.m);
      var a = t.dataset.a;
      if (a === 'close') pop.classList.remove('open');
      else if (a === 'menu') show('menu');
      else if (a === 'nav') show('nav');
      else if (a === 'ai') show('ai');
      else if (a === 'chat') openChat();
      else if (a === 'email') openEmail();
      else if (a === 'ctx') { show('nav'); showDetail(t.dataset.name); }
    });
    $('acxhSearch').addEventListener('input', function () { renderList(this.value); });
    $('acxhForm').addEventListener('submit', function (e) { e.preventDefault(); ask(); });
    setInterval(function () { fab.style.display = loggedIn() ? 'block' : 'none'; if (!loggedIn()) pop.classList.remove('open'); }, 1000);
  }

  function show(mode) {
    ['Menu', 'Nav', 'AI'].forEach(function (n) { $('acxh' + n).classList.remove('show'); });
    if (mode === 'nav') { $('acxhNav').classList.add('show'); $('acxhSearch').value = ''; renderList(''); $('acxhSearch').focus(); }
    else if (mode === 'ai') { $('acxhAI').classList.add('show'); initAI(); $('acxhQ').focus(); }
    else $('acxhMenu').classList.add('show');
  }
  function toggle() {
    var pop = $('acxhPop'), opening = !pop.classList.contains('open');
    pop.classList.toggle('open');
    if (opening) { updateCtx(); show('menu'); }
  }
  function updateCtx() { refreshKB();
    var bar = $('acxhCtx'), s = currentScreen();
    if (!s) { bar.className = 'acxh-ctx'; bar.innerHTML = ''; return; }
    bar.className = 'acxh-ctx show';
    bar.innerHTML = '<span>📍 You\'re in <b>' + esc(s.module) + '</b></span><button data-a="ctx" data-name="' + esc(s.module) + '" type="button">Get help with this</button>';
  }

  /* ---------- navigate ---------- */
  function renderList(q) {
    var t = (q || '').toLowerCase().trim(), box = $('acxhRes');
    var rows = KB.filter(function (e) { return e.tab && (!t || e.module.toLowerCase().indexOf(t) > -1 || e.keywords.some(function (k) { return k.toLowerCase().indexOf(t) > -1; })); });
    box.innerHTML = rows.length ? rows.map(function (e) { return '<button class="acxh-item" data-m="' + esc(e.module) + '" type="button"><span>' + esc(e.module) + '</span><i>›</i></button>'; }).join('')
      : '<div style="text-align:center;color:#94a3b8;padding:30px 0">No matching screens. Try a shorter keyword.</div>';
  }
  function showDetail(name) {
    var e = KB.filter(function (x) { return x.module === name; })[0]; if (!e) return;
    $('acxhRes').innerHTML = '<div class="acxh-box"><button class="acxh-back" data-a="nav" type="button" style="padding:0 0 6px">← All screens</button><div>' + e.answer.replace(/\n/g, '<br>') + '</div>' +
      (e.tab ? '<button class="acxh-go" data-go="' + esc(e.tab) + '" type="button">Take me there →</button>' : '') + '</div>';
  }

  /* ---------- AI assistant ---------- */
  function initAI() {
    var m = $('acxhMsgs'); if (m.childNodes.length) return;
    m.innerHTML = '<div class="acxh-bot">👋 <b>Hello!</b> I\'m Acacia AI Support. Ask me how to do something in ' + esc(CFG.title) + ', or where to find a screen.</div>';
  }
  function say(who, html, tab) {
    var m = $('acxhMsgs'), d = document.createElement('div');
    d.className = who === 'me' ? 'acxh-me' : 'acxh-bot';
    d.innerHTML = html + (tab ? '<button class="acxh-go" data-go="' + esc(tab) + '" type="button">📍 Take me there</button>' : '');
    m.appendChild(d); m.scrollTop = m.scrollHeight; return d;
  }
  function search(q) {
    var n = (q || '').toLowerCase(), best = null, score = 0;
    KB.forEach(function (e) {
      var s = 0;
      e.keywords.forEach(function (k) { k = k.toLowerCase(); if (n.indexOf(k) > -1) s += k.indexOf(' ') > -1 ? 2 : 1; });
      if (s > score) { score = s; best = e; }
    });
    return best;
  }
  async function ask() {
    var inp = $('acxhQ'), q = inp.value.trim(); if (!q) return;
    inp.value = ''; say('me', esc(q)); history.push({ role: 'user', text: q });
    var hit = search(q), esc_ = $('acxhEsc');
    if (hit) { history.push({ role: 'assistant', text: hit.answer }); say('bot', hit.answer.replace(/\n/g, '<br>'), hit.tab); esc_.classList.remove('show'); return; }
    var typing = say('bot', '…');
    try {
      var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 5000);
      var r = await fetch('/api/support', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q, history: history, app: CFG.app }), signal: ctl.signal });
      clearTimeout(t);
      if (!r.ok) throw new Error('bad');
      var j = await r.json();
      if (j.supportRequired || !j.answer) throw new Error('none');
      history.push({ role: 'assistant', text: j.answer });
      typing.innerHTML = esc(j.answer).replace(/\n/g, '<br>'); esc_.classList.remove('show');
    } catch (e) {
      typing.innerHTML = 'I couldn\'t find an exact answer for that.<br><br>Please contact our support team below.';
      esc_.classList.add('show');
    }
    $('acxhMsgs').scrollTop = $('acxhMsgs').scrollHeight;
  }

  /* ---------- email + live chat ---------- */
  function openEmail() {
    var s = currentScreen(), n = s ? CFG.title + ' – ' + s.module : CFG.title;
    var subj = encodeURIComponent('Support request - ' + n);
    var body = encodeURIComponent('Hi Acacia support team,\n\nI need help with: ' + n + '\n\n(Describe your issue here)\n');
    window.location.href = 'mailto:' + CFG.email + '?subject=' + subj + '&body=' + body;
  }
  function openChat() {
    var start = function () { $('acxhPop').classList.remove('open'); window.acxOpenSupportPanel(); };
    try {
      var A = window.AcaciaCloud;
      window.ACX_APP = CFG.app;
      if (A && A.URL && !window.__SUPA_URL__) { window.__SUPA_URL__ = A.URL; window.__SUPA_KEY__ = A.KEY; }
      window.acxSession = window.acxSession || function () { try { return CURRENT_USER && CURRENT_USER.companyId ? { companyId: String(CURRENT_USER.companyId), obj: CURRENT_USER } : null; } catch (e) { return null; } };
    } catch (e) {}
    if (window.acxOpenSupportPanel) return start();
    alert('Live chat is not available in this app yet. Please use Email, or ask the AI Assistant.');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
