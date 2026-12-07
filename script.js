/* Public home page: single-view navigation, same behaviour as the Support site */
  function hpMore(btn){
    var card=btn.closest('.hp-tier');
    var open=card.classList.toggle('hp-open');
    btn.innerHTML=open?'Show less &#9652;':'Show '+btn.getAttribute('data-n')+' more features &#9662;';
  }
  function hpBillingToggle(){
    var yearly=document.getElementById('hpBilling').checked;
    document.querySelectorAll('#homePage .hp-amt').forEach(function(el){
      var p=yearly?+el.getAttribute('data-year'):+el.getAttribute('data-month');
      el.textContent='KES '+p.toLocaleString('en-US');
      var per=el.parentElement.querySelector('.hp-per');
      if(per) per.textContent=yearly?'/yr':'/mo';
    });
  }
(function(){
  var root=document.getElementById('homePage');
  var slides=root.querySelectorAll('.hp-slide'),si=0;
  setInterval(function(){
    if(root.style.display!=='block'||slides.length<2) return;
    slides[si].classList.remove('active'); si=(si+1)%slides.length; slides[si].classList.add('active');
  },5000);
  var nav=document.getElementById('hpNav'),burger=document.getElementById('hpBurger');
  burger.addEventListener('click',function(){
    var open=nav.classList.toggle('open');
    burger.setAttribute('aria-expanded',open?'true':'false');
  });
  var pages=root.querySelectorAll('.hp-page');
  var valid={top:1,about:1,features:1,process:1,pricing:1,faq:1,contact:1};
  function show(id){
    if(!valid[id]) id='top';
    pages.forEach(function(p){p.classList.toggle('hp-active',p.getAttribute('data-page')===id);});
    root.querySelectorAll('.hp-nav a').forEach(function(a){a.classList.toggle('hp-current',a.getAttribute('href')==='#'+id);});
    nav.classList.remove('open'); burger.setAttribute('aria-expanded','false');
    root.scrollTop=0;
  }
  root.querySelectorAll('a[data-scroll]').forEach(function(a){
    a.addEventListener('click',function(e){ e.preventDefault(); show(a.getAttribute('href').slice(1)); });
  });
  var y=document.getElementById('footerYear'); if(y) y.textContent=new Date().getFullYear();
  show('top');
  window.hpShowPage=show;
})();
function hpShowHome(){
  document.getElementById('authScreen').style.display='none';
  document.getElementById('homePage').style.display='block';
  window.hpShowPage&&window.hpShowPage('top');
}
function hpHideHome(){ document.getElementById('homePage').style.display='none'; }
function hpShowLogin(tab){
  hpHideHome();
  document.getElementById('authScreen').style.display='flex';
  switchAuthTab(tab||'login');
}
function hpTheme(){
  if(typeof toggleTheme==='function'){ toggleTheme(); return; }
  var h=document.documentElement;
  if(h.getAttribute('data-theme')==='dark') h.removeAttribute('data-theme'); else h.setAttribute('data-theme','dark');
}
function hpContact(e){
  e.preventDefault();
  var n=document.getElementById('hpName').value.trim(), m=document.getElementById('hpEmail').value.trim(), t=document.getElementById('hpMsg').value.trim();
  var body='From: '+n+' <'+m+'>\n\n'+t;
  window.location.href='mailto:hello@example.com?subject='+encodeURIComponent('Acacia Inventory enquiry')+'&body='+encodeURIComponent(body);
  document.getElementById('contactConfirm').classList.remove('hidden');
  return false;
}

/* Plans uses Tailwind screens, so its home/auth switching is different */
function hpShowHome(){
  authScreen.classList.add('hidden');
  document.getElementById('homePage').style.display='block';
  window.hpShowPage&&window.hpShowPage('top');
}
function hpHideHome(){ document.getElementById('homePage').style.display='none'; }
function hpShowLogin(tab){
  hpHideHome();
  authScreen.classList.remove('hidden');
  switchAuthTab(tab==='register'?'signup':'signin');
}

;
/* ===== acacia-cloud: shared Supabase layer for the Acacia apps (same project as Books) =====
   - Sign in / sign up against the same accounts Books uses (table app_accounts)
   - New companies + users show up in Support (acacia_company_status, app_accounts, acacia_app_usage)
   - Each app's data is saved per company in acacia_app_data and loaded on any device
   Needs acacia_apps_cloud.sql to be run once in Supabase. Offline: falls back to this browser's copy. */
(function (w) {
  'use strict';
  var URL_ = 'https://xglsampckermarjpczdf.supabase.co';
  var KEY_ = 'sb_publishable_x-dPR7pzhvJgag9soW0I8w_yfKTmi6A';
  var H = { apikey: KEY_, Authorization: 'Bearer ' + KEY_, 'Content-Type': 'application/json' };
  var cfg = null, ctx = null, timer = 0, hbTimer = 0;
  var rawSet = Storage.prototype.setItem;
  var low = function (v) { return String(v == null ? '' : v).trim().toLowerCase(); };
  var enc = encodeURIComponent;
  var isCloudId = function (id) { return /^(ACC-\d+|company_[A-Za-z0-9_]+)$/i.test(String(id || '')); };
  function err(code, msg) { var e = new Error(msg || code); e.code = code; return e; }

  async function req(path, opt) {
    var ctl = w.AbortController ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, 12000) : null;
    try {
      var r = await fetch(URL_ + '/rest/v1/' + path, Object.assign({ headers: H, signal: ctl ? ctl.signal : undefined }, opt || {}));
      if (t) clearTimeout(t);
      return r;
    } catch (e) { if (t) clearTimeout(t); throw err('offline', 'Cannot reach the Acacia cloud. Check your internet connection.'); }
  }
  async function rpc(name, args) {
    var r = await req('rpc/' + name, { method: 'POST', body: JSON.stringify(args || {}) });
    var j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok) {
      var m = (j && (j.message || j.hint)) || ('HTTP ' + r.status);
      var e = err(/already exists|exists/i.test(m) ? 'exists' : (r.status === 404 ? 'missing' : 'rpc'), m); e.status = r.status; throw e;
    }
    return j;
  }

  /* same hashing as Books: SHA-256 of "salt:password" */
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function newSalt() { var a = new Uint8Array(16); crypto.getRandomValues(a); return hex(a); }
  async function hash(pass, salt) { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pass))); }
  async function verify(d, pass) {
    d = d || {};
    if (d.passwordHash && d.passwordSalt) return (await hash(pass, d.passwordSalt)) === d.passwordHash;
    return typeof d.password === 'string' && d.password === pass;
  }
  function mapRole(r, d) { return cfg && cfg.mapRole ? cfg.mapRole(r, d) : (/^admin/i.test(String(r || '')) ? 'Administrator' : (r || 'Administrator')); }

  /* deleted / suspended companies are blocked (fails open if the cloud can't be reached) */
  async function gate(cid, login) {
    try { if ((await rpc('acx_account_state', { p_company: low(cid), p_login: low(login) })) === 'deleted') return 'This account was removed by Acacia support.'; } catch (e) {}
    try {
      var r = await req('acacia_company_status?select=status&company_id=eq.' + enc(cid));
      if (r.ok) { var j = await r.json(); var s = j[0] && j[0].status; if (s === 'pending') return 'Your company is waiting for approval by Acacia support. You will be able to sign in as soon as it is approved.'; if (s && s !== 'active') return 'Your company account is "' + s + '". Please contact Acacia support.'; }
    } catch (e) {}
    /* paid add-on apps: the company's subscription must include this app (fails open if the status row can't be read) */
    try {
      var ADDON = { crm: 'Acacia CRM', projects: 'Acacia Projects', payroll: 'Acacia Payroll', sell: 'Acacia Sell' };
      var appKey = low(cfg && cfg.app), appName = ADDON[appKey];
      if (appName) {
        var r2 = await req('acacia_company_status?select=*&company_id=eq.' + enc(cid));
        if (r2.ok) {
          var row = (await r2.json())[0];
          if (row) {
            var plan = low(row.plan), apps = String(row.apps || '').split(',').map(function (x) { return low(x); }).filter(Boolean);
            var lapsed = row.paid_until && !isNaN(new Date(row.paid_until)) && new Date(row.paid_until) < new Date();
            if (lapsed || (row.downgraded_at && plan === 'free' && !row.paid_until)) return 'Your Acacia subscription has expired, so ' + appName + ' is locked. Renew it in Books (Subscription) to continue.';
            var legacy = row.all_apps === null || row.all_apps === undefined;      /* companies created before apps were recorded stay open */
            var all = row.all_apps === true || low(row.all_apps) === 'true' || plan === 'all access' || apps.indexOf('*') > -1 || apps.indexOf('all') > -1;
            if (!legacy && !all && apps.indexOf(appKey) < 0) return appName + " is not part of your company's subscription. Ask your company admin to add it under Subscription in Books, or upgrade to All Access.";
          }
        }
      }
    } catch (e) {}
    return null;
  }

  async function signIn(email, pass, company) {
    email = low(email);
    var r = await req('app_accounts?select=login_id,username,company_id,data&login_id=eq.' + enc(email));
    if (!r.ok) throw err('offline', 'Could not read accounts (' + r.status + '). Run acacia_apps_cloud.sql in Supabase.');
    var rows = await r.json(), ok = [], cn = low(company);
    if (cn) rows = rows.filter(function (x) { var d = x.data || {}; return low(d.companyName) === cn || low(x.company_id) === cn || (d.previousCompanyNames || []).map(low).indexOf(cn) > -1; });
    for (var i = 0; i < rows.length; i++) if (await verify(rows[i].data, pass)) ok.push(rows[i]);
    if (!ok.length) return null;
    var row = ok[0];
    if (ok.length > 1) {
      var pick = w.prompt('This login belongs to more than one company:\n' + ok.map(function (x, n) { return (n + 1) + '. ' + ((x.data && x.data.companyName) || x.company_id) + ' (' + x.company_id + ')'; }).join('\n') + '\n\nType the number to open:', '1');
      row = ok[(parseInt(pick, 10) || 1) - 1] || ok[0];
    }
    var msg = await gate(row.company_id, email); if (msg) throw err('blocked', msg);
    try { if (w.AcxSession) await w.AcxSession.start(email, pass, row.company_id); } catch (e) {}
    var d = row.data || {};
    return { companyId: row.company_id, company: d.companyName || '', name: d.fullName || d.username || email.split('@')[0], email: email, role: mapRole(d.role, d), passwordHash: d.passwordHash, passwordSalt: d.passwordSalt };
  }

  async function register(o) {
    var salt = newSalt(), h = await hash(o.password, salt);
    var id = await rpc('acx_register_company', { p_company: o.company, p_name: o.name, p_email: low(o.email), p_hash: h, p_salt: salt, p_app: cfg.app, p_plan: o.plan || '', p_billing: o.billing || 'monthly' });
    try { if (w.AcxSession) await w.AcxSession.start(o.email, o.password, id); } catch (e) {}
    var blocked = await gate(id, o.email);
    return { companyId: id, passwordHash: h, passwordSalt: salt, blocked: blocked };
  }

  /* teammates added inside an app (CRM Users & Roles). The app's own role is kept per app; Books sees admin/user */
  var booksRole = function (r) { return /^admin/i.test(String(r || '')) ? 'admin' : 'user'; };
  async function addUser(o) {
    var salt = newSalt(), h = await hash(o.password, salt);
    await rpc('acx_add_user', { p_company: o.companyId, p_name: o.name, p_email: low(o.email), p_role: booksRole(o.role), p_hash: h, p_salt: salt, p_app: cfg.app, p_app_role: o.role || '' });
    return { passwordHash: h, passwordSalt: salt };
  }
  function setRole(companyId, email, role) { return rpc('acx_set_user_role', { p_company: companyId, p_email: low(email), p_role: booksRole(role), p_app: cfg.app, p_app_role: role || '' }); }
  function removeUser(companyId, email) { return rpc('acx_remove_user', { p_company: companyId, p_email: low(email) }); }

  /* keep a copy of cloud users in this browser so the app's own session code keeps working (and offline sign-in) */
  function cacheUser(usersKey, u) {
    try {
      var list = JSON.parse(localStorage.getItem(usersKey) || '[]');
      var rec = { companyId: u.companyId, company: u.company, name: u.name, email: low(u.email), role: u.role, passwordHash: u.passwordHash, passwordSalt: u.passwordSalt };
      var i = list.findIndex(function (x) { return low(x.email) === rec.email && x.companyId === rec.companyId; });
      if (i > -1) { list[i] = Object.assign({}, list[i], rec); delete list[i].password; } else list.push(rec);
      rawSet.call(localStorage, usersKey, JSON.stringify(list));
    } catch (e) {}
  }
  function verifyLocal(u, pass) { return verify(u, pass); }

  /* accounts that only ever existed in this browser get a cloud company; their data and teammates move with them.
     'all' is the local users array: it is updated in place (caller saves it). Returns the signed-in user's new record. */
  async function migrate(u, pass, all) {
    var oldId = u.companyId, same = (all || [u]).filter(function (x) { return x.companyId === oldId; });
    var owner = same.find(function (x) { return /^admin/i.test(String(x.role || 'Administrator')) && x.password; }) || u;
    var ownerPass = owner === u ? pass : owner.password;
    var r = await register({ company: owner.company, name: owner.name, email: owner.email, password: ownerPass });
    for (var i = 0; i < same.length; i++) {
      var x = same[i];
      if (x === owner) { x.passwordHash = r.passwordHash; x.passwordSalt = r.passwordSalt; }
      else {
        var pw = x === u ? pass : x.password;
        if (pw) { try { var h = await addUser({ companyId: r.companyId, name: x.name, email: x.email, password: pw, role: x.role || 'Administrator' }); x.passwordHash = h.passwordHash; x.passwordSalt = h.passwordSalt; } catch (e) { continue; } }
        else continue;
      }
      delete x.password; x.companyId = r.companyId;
    }
    var o = cfg.dataKey(oldId), n = cfg.dataKey(r.companyId), v = localStorage.getItem(o);
    if (v != null) { rawSet.call(localStorage, n, v); localStorage.removeItem(o); rawSet.call(localStorage, dirtyKey(r.companyId), '1'); }
    return same.find(function (x) { return low(x.email) === low(u.email) && x.companyId === r.companyId; }) || null;
  }

  /* ---- data sync (one JSON blob per company per app) ---- */
  function tsKey(c) { return 'acx_ts_' + cfg.app + '_' + (c || ctx.companyId); }
  function dirtyKey(c) { return 'acx_dirty_' + cfg.app + '_' + (c || ctx.companyId); }
  async function pullRow(app) {
    var r = await req('acacia_app_data?select=value,updated_at&key=eq.data&company_id=eq.' + enc(ctx.companyId) + '&app=eq.' + enc(app));
    if (!r.ok) return null; var j = await r.json(); return j[0] || null;
  }
  async function pushNow() {
    if (!ctx || !isCloudId(ctx.companyId)) return false;
    var v = localStorage.getItem(cfg.dataKey(ctx.companyId)); if (v == null) return false;
    try {
      var r = await req('acacia_app_data?on_conflict=company_id,app,key', { method: 'POST', headers: Object.assign({}, H, { Prefer: 'resolution=merge-duplicates,return=representation' }), body: JSON.stringify({ company_id: ctx.companyId, app: cfg.app, key: 'data', value: v }) });
      if (r.ok) { var j = await r.json(); rawSet.call(localStorage, tsKey(), (j[0] && j[0].updated_at) || ''); localStorage.removeItem(dirtyKey()); return true; }
    } catch (e) {}
    return false;
  }
  function schedule() {
    if (!ctx || !isCloudId(ctx.companyId)) return;
    rawSet.call(localStorage, dirtyKey(), '1');
    clearTimeout(timer); timer = setTimeout(pushNow, 2500);
  }
  function flush() {
    if (!ctx || !isCloudId(ctx.companyId) || localStorage.getItem(dirtyKey()) !== '1') return;
    clearTimeout(timer);
    var v = localStorage.getItem(cfg.dataKey(ctx.companyId)); if (v == null) return;
    try {
      fetch(URL_ + '/rest/v1/acacia_app_data?on_conflict=company_id,app,key', { method: 'POST', keepalive: v.length < 60000, headers: Object.assign({}, H, { Prefer: 'resolution=merge-duplicates,return=minimal' }), body: JSON.stringify({ company_id: ctx.companyId, app: cfg.app, key: 'data', value: v }) }).then(function (r) { if (r.ok) localStorage.removeItem(dirtyKey()); }).catch(function () {});
    } catch (e) {}
  }
  async function pullData() {
    var row = await pullRow(cfg.app);
    var dirty = localStorage.getItem(dirtyKey()) === '1', last = localStorage.getItem(tsKey());
    if (row && !dirty && row.updated_at !== last) { rawSet.call(localStorage, cfg.dataKey(ctx.companyId), row.value); rawSet.call(localStorage, tsKey(), row.updated_at); }
    else if (!row) { if (localStorage.getItem(cfg.dataKey(ctx.companyId)) != null) await pushNow(); }
    else if (dirty) await pushNow();
  }
  /* read-only copies of another app's data (e.g. Expenses reads Payroll) */
  async function pullExtras() {
    var ex = cfg.readFrom || [];
    for (var i = 0; i < ex.length; i++) { try { var row = await pullRow(ex[i].app); if (row) rawSet.call(localStorage, ex[i].dataKey(ctx.companyId), row.value); } catch (e) {} }
  }

  function heartbeat() {
    if (!ctx || !isCloudId(ctx.companyId) || !ctx.email) return;
    var k = 'acx_hb_' + ctx.companyId + '_' + cfg.app + '_' + ctx.email;
    if (Date.now() - Number(localStorage.getItem(k) || 0) < 3e5) return;
    rawSet.call(localStorage, k, String(Date.now()));
    try { fetch(URL_ + '/rest/v1/rpc/acx_heartbeat', { method: 'POST', headers: H, keepalive: true, body: JSON.stringify({ p_company: ctx.companyId, p_app: cfg.app, p_user: ctx.email, p_role: String(ctx.role || '') }) }).catch(function () {}); } catch (e) {}
  }

  /* called when a user enters the app: returns 'ok' | 'local' | 'blocked:<message>' */
  async function start(user) {
    ctx = { companyId: user.companyId, email: low(user.email), role: user.role || '' };
    if (!isCloudId(ctx.companyId)) return 'local';
    var msg = await gate(ctx.companyId, ctx.email); if (msg) return 'blocked:' + msg;
    try { await pullData(); await pullExtras(); } catch (e) {}
    heartbeat(); clearInterval(hbTimer); hbTimer = setInterval(function () { heartbeat(); }, 3e5);
    return 'ok';
  }
  function stop() { flush(); clearInterval(hbTimer); ctx = null; }

  function init(c) {
    cfg = c;
    Storage.prototype.setItem = function (k, v) {
      rawSet.apply(this, arguments);
      try { if (this === w.localStorage && ctx && k === cfg.dataKey(ctx.companyId)) schedule(); } catch (e) {}
    };
    w.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });
  }

  /* sign-up plan note: reads #regPlan / #regBilling and shows what the company will pay */
  w.acxPlanChanged = function () {
    var s = document.getElementById('regPlan'), b = document.getElementById('regBilling'), n = document.getElementById('regPlanNote');
    if (!s || !n) return;
    var o = s.options[s.selectedIndex], p = Number((o && o.getAttribute('data-price')) || 0), y = !!b && b.value === 'yearly';
    var f = function (x) { return 'KES ' + x.toLocaleString('en-US'); };
    n.textContent = y ? f(p * 10) + ' for the year (2 months free). Billed after Acacia support approves your account.' : f(p) + ' per month. Billed after Acacia support approves your account.';
  };
  setTimeout(function () { try { if (w.acxPlanChanged) w.acxPlanChanged(); } catch (e) {} }, 0);

  w.AcaciaCloud = { init: init, signIn: signIn, register: register, addUser: addUser, setRole: setRole, removeUser: removeUser, cacheUser: cacheUser, verifyLocal: verifyLocal, migrate: migrate, start: start, stop: stop, flush: flush, isCloudId: isCloudId, gate: gate, URL: URL_, KEY: KEY_, rpc: rpc, req: req };
})(window);
;
const SESSION_KEY='acacia_session';
function currentUser(){try{return JSON.parse(localStorage.getItem(SESSION_KEY)||'null')}catch{return null}}
function initials(n){return (n||'?').split(/\s+/).map(s=>s[0]).slice(0,2).join('').toUpperCase()}
function escapeHtml(s){return String(s??'').replace(/[&<>"']/g,c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]))}
function toCompanyId(name){ return 'comp_' + String(name||'').toLowerCase().replace(/[^a-z0-9]/g,'_'); }
function switchAuthTab(t){const s=t==='signin';
  tabSignIn.classList.toggle('text-acacia-700',s);tabSignIn.classList.toggle('border-acacia-600',s);
  tabSignIn.classList.toggle('text-slate-500',!s);tabSignIn.classList.toggle('border-transparent',!s);
  tabSignUp.classList.toggle('text-acacia-700',!s);tabSignUp.classList.toggle('border-acacia-600',!s);
  tabSignUp.classList.toggle('text-slate-500',s);tabSignUp.classList.toggle('border-transparent',s);
  signinForm.classList.toggle('hidden',!s);signupForm.classList.toggle('hidden',s);}

/* Sidepanel toggle functions */
function toggleAcaciaNotebook(){ document.getElementById('acaciaNotebookPanel')?.classList.toggle('hidden'); }
function toggleWebinarPanel(){ document.getElementById('webinarPanel')?.classList.toggle('hidden'); }
function toggleCommPanel(){ document.getElementById('commPanel')?.classList.toggle('hidden'); }
function toggleSupportPopup(){ document.getElementById('supportPopup')?.classList.toggle('hidden'); }

const sb = window.supabase.createClient(window.__SUPA_URL__, window.__SUPA_KEY__);

AcaciaCloud.init({app:'inventory', dataKey:function(c){ return 'acx_inventory_local_' + c; }});
const enc = encodeURIComponent;

async function accountExists(email){
  try{ const r = await AcaciaCloud.req('app_accounts?select=login_id&login_id=eq.' + enc(String(email).toLowerCase())); if(!r.ok) return false; return (await r.json()).length > 0; }catch(e){ return false; }
}
function authErr(el, msg){ el.textContent = msg; el.classList.remove('hidden'); }

async function doSignIn(e){
  e.preventDefault();
  siError.classList.add('hidden');
  const company=(siCompany.value||'').trim();
  const email=(siEmail.value||'').trim().toLowerCase();
  const pass=siPass.value;
  if(!company||!email||!pass){ authErr(siError,'Please enter your company name, email and password.'); return; }
  let u=null;
  try{ u = await AcaciaCloud.signIn(email, pass, company); }
  catch(err){ authErr(siError, err.code==='blocked' ? err.message : 'Could not reach Acacia. Check your internet connection and try again.'); return; }
  if(!u){ authErr(siError,'That email and password combination was not found.'); return; }
  localStorage.setItem(SESSION_KEY, JSON.stringify({ email:u.email, name:u.name, companyId:u.companyId, companyName:u.company }));
  boot();
}

async function doSignUp(e){
  e.preventDefault();
  suError.classList.add('hidden');
  const company=(suCompany.value||'').trim();
  const email=(suEmail.value||'').trim().toLowerCase();
  const pass=suPass.value;
  if(!company||!email){ authErr(suError,'Company name and email are required.'); return; }
  if(!pass||pass.length<6){ authErr(suError,'Password must be at least 6 characters.'); return; }
  const fullName=((suFirst.value||'')+' '+(suLast.value||'')).trim()||email;
  let r;
  try{ r = await AcaciaCloud.register({company, name:fullName, email, password:pass, plan:(document.getElementById('regPlan')||{}).value||'', billing:(document.getElementById('regBilling')||{}).value||'monthly'}); }
  catch(err){ authErr(suError, err.code==='exists' ? 'This company already has an account with that email - use Sign In instead.' : (err.code==='offline' ? 'Could not reach Acacia. Check your internet connection and try again.' : (err.message||'Could not create the account.'))); return; }
  if(r.blocked){ authErr(suError,'Account created. ' + r.blocked); return; }
  localStorage.setItem(SESSION_KEY, JSON.stringify({ email, name:fullName, companyId:r.companyId, companyName:company }));
  boot();
}

function signOut(){AcaciaCloud.stop();localStorage.removeItem(SESSION_KEY);location.reload()}
function toggleApps(){appsMenu.classList.toggle('hidden')}
document.addEventListener('click',e=>{if(!e.target.closest('#appsMenu')&&!e.target.closest('button[onclick*=toggleApps]')) appsMenu?.classList.add('hidden')});

function currentCompanyId(){ const u=currentUser(); return u?.companyId || 'default_company'; }

/* Acacia ERP's real per-company cloud sync (the "companySync" layer in
   acacia-books.html) keeps one row per (company_id, key) in a table called
   `company_state`, where `value` is the exact JSON text that used to live in
   localStorage under that key. Reading/writing that same table, with the
   same key names the main app actually uses, is what makes this Stock hub
   identical to — and live-synced with — the one in Acacia ERP. Stock is
   special: the main app keeps it as one row PER WAREHOUSE, under keys like
   "inventory_Main Warehouse", not a single "inventory" row — so it's handled
   separately below (see pullStock/pushStockFor) rather than through this
   generic list.  */
const MODULES = [
  { id:'stock',       label:'Stock',            key:'inventory'        }, // special-cased, see pullStock()
  { id:'movement',    label:'Transits',         key:'movements'        },
  { id:'assessment',  label:'Assessment',       key:'amendments', alias:'amendments' }, // same data as Amendments (as in Books), no second copy is stored
  { id:'priceList',   label:'Price List',       key:'priceList'        },
  { id:'amendments',  label:'Amendments',       key:'amendments'       },
  { id:'bundleItems', label:'Bundle Items',     key:'bundles'          },
  { id:'bulkAdj',     label:'Bulk Adjustments', key:'bulkConsignments' },
  { id:'packages',    label:'Packages',         key:'orders'           }, // Packages tab derives its list from Sales "orders"
  { id:'shipments',   label:'Shipments',        key:'shipments'        },
];
/* The module whose data the open page edits. Assessment shows the Amendments data, so it resolves to it. */
function curMod(){ const m = MODULES.find(x=>x.id===active); return (m && m.alias) ? MODULES.find(x=>x.id===m.alias) : m; }

const store = {};      // module id -> array of rows
const stockKeys = {};  // sku/index -> which "inventory_<warehouse>" row it came from (for edit/delete)
let active = 'dashboard';
let warehouseList = [];

function setSync(status, tone){
  syncStatus.textContent = status;
  const dot = syncDot; dot.className = 'inline-block w-2 h-2 rounded-full ' +
    ({ok:'bg-emerald-500',busy:'bg-amber-400 animate-pulse',err:'bg-red-500',idle:'bg-slate-300'}[tone]||'bg-slate-300');
}
function parseVal(v){
  if(v==null) return [];
  if(Array.isArray(v)) return v;
  if(typeof v==='object') return v;
  try{ const p=JSON.parse(v); return p; }catch{ return []; }
}

let pullErr=null;
async function pullStock(){
  const c=currentCompanyId();
  try{
    // fetch every row of this company whose key starts with "inventory" and keep the per-warehouse ones in JS
    // (avoids relying on LIKE escaping of "_", and pages past the 1000-row API default)
    let data=[], from=0, page=1000;
    for(;;){
      const r = await sb.from('company_state').select('key,value').eq('company_id', c).like('key','inventory%').range(from, from+page-1);
      if(r.error) throw r.error;
      data = data.concat(r.data||[]);
      if(!r.data || r.data.length<page) break;
      from += page;
    }
    const rows=[]; const keys={};
    data.filter(row=>/^inventory_/.test(row.key)).sort((a,b)=>a.key<b.key?-1:1).forEach(row=>{
      const warehouse = row.key.replace(/^inventory_/, '');
      const items = parseVal(row.value);
      (Array.isArray(items)?items:[]).forEach((it,i)=>{
        if(!it || typeof it!=='object') return;
        rows.push(Object.assign({}, it, { warehouse }));
        keys[rows.length-1] = { key: row.key, index: i };
      });
    });
    Object.keys(stockKeys).forEach(k=>delete stockKeys[k]);
    Object.assign(stockKeys, keys);
    store.stock = rows;
  }catch(e){ console.warn('pullStock failed', e); pullErr=(e&&e.message)||String(e); if(!Array.isArray(store.stock)) store.stock = []; /* keep what we already had */ }
}
const whVer = {};  // warehouse -> { exists, updated_at } as last read by readWhRow()
/* Saves one warehouse list, but only if nobody (Books, another device) changed it since it was read.
   Same rule Books uses for every module, so the two apps cannot overwrite each other. */
async function pushStockFor(warehouse, items){
  const row = whVer[warehouse];
  if(!row){ alert('Please reload "'+warehouse+'" and try again.'); return false; }
  let res;
  try{ res = await writeWhCas(warehouse, items, row); }
  catch(e){ setSync('save error','err'); alert(e.message||String(e)); return false; }
  if(res==='conflict'){
    delete whVer[warehouse];
    setSync('save error','err');
    alert('"'+warehouse+'" was changed on another device (for example in Books) while you were working. Nothing was saved. The list has been refreshed — please repeat the action.');
    await pullStock(); try{ renderView(); }catch(e){}
    return false;
  }
  delete whVer[warehouse];
  return true;
}
async function pullWarehouses(){
  const c=currentCompanyId();
  try{
    const { data, error } = await sb.from('company_state').select('value').eq('company_id', c).eq('key','warehouses').maybeSingle();
    if(error) throw error;
    const list = parseVal(data?.value);
    warehouseList = Array.isArray(list) ? list.map(w=>w.name||w).filter(Boolean) : [];
  }catch(e){ pullErr=(e&&e.message)||String(e); /* keep the last known list */ }
}

async function pullOne(m){
  if(m.id==='stock') return pullStock();
  const c=currentCompanyId();
  try {
    const { data, error } = await sb.from('company_state').select('value').eq('company_id', c).eq('key', m.key).maybeSingle();
    if(error) throw error;
    const val = parseVal(data?.value);
    store[m.id] = Array.isArray(val) ? val : [];
  } catch(e) {
    console.warn(`Failed pulling key ${m.key}:`, e);
    pullErr=(e&&e.message)||String(e);
    store[m.id] = [];
  }
}
async function pullAll(){
  setSync('syncing…','busy');
  try{
    pullErr=null;
    await pullWarehouses();
    await Promise.all(MODULES.filter(m=>!m.alias).map(pullOne));
    const anyData = warehouseList.length || MODULES.some(m=>!m.alias && Array.isArray(store[m.id]) && store[m.id].length);
    if(pullErr){ setSync('sync error · '+String(pullErr).slice(0,70),'err'); }
    else if(!anyData){ setSync('connected · no Books data for company '+currentCompanyId(),'idle'); }
    else { setSync('synced · '+(currentUser()?.companyName||'workspace'),'ok'); }
    try{ syncStatus.title = 'Company ID: '+currentCompanyId()+(pullErr?' · '+pullErr:''); }catch(_){}
    renderView();
  }catch(e){ console.warn(e); setSync('sync error','err'); }
}
async function pushOne(m){
  if(m.id==='stock') return true; // stock pushes per-warehouse — see pushStockFor()
  setSync('saving…','busy');
  const c=currentCompanyId();
  const { error } = await sb.from('company_state').upsert(
    { company_id: c, key: m.key, value: JSON.stringify(store[m.id]||[]), updated_at: new Date().toISOString() },
    { onConflict: 'company_id,key' }
  );
  if(error){ setSync('save error','err'); alert('Save failed: '+error.message); return false }
  setSync('synced · '+(currentUser()?.companyName||'workspace'),'ok'); return true;
}

function renderNav(){
  navList.innerHTML = `<button onclick="go('dashboard')" class="nav-btn w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 ${active==='dashboard'?'active':''}">Dashboard</button>` + MODULES.map(m=>`<button onclick="go('${m.id}')" class="nav-btn w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 ${m.id===active?'active':''}">${m.label}</button>`).join('')
    + `<div class="text-[10px] font-bold uppercase text-slate-400 px-2 pt-4 pb-1">Settings</div><button onclick="go('appearance')" class="nav-btn w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 ${active==='appearance'?'active':''}">🎨 Appearance</button>`;
}
function go(id){ active=id; renderNav(); renderView(); }

function collectColumns(rows){
  const seen=new Set(); rows.forEach(r=>r && typeof r==='object' && Object.keys(r).forEach(k=>seen.add(k)));
  return Array.from(seen).slice(0,10);
}
function cellText(v){
  if(v==null) return '';
  if(typeof v==='object') return JSON.stringify(v);
  return String(v);
}
const REORDER_LEVEL = 10; // matches Acacia ERP's Low Stock report threshold


/* ---- Books-style columns for the Inventory Hub tabs (same headers as the Books tables) ---- */
const _kes = v => (v==null||v==='') ? '' : (isNaN(parseFloat(v)) ? String(v) : 'KES '+parseFloat(v).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2}));
const INV_COLS = {
  movement:[['Transit No.',(r,i)=>r.transitNo||r.no||('TR-'+String(i+1).padStart(4,'0'))],['Date',r=>r.date],['Item',r=>r.item],['SKU',r=>r.sku],['From',r=>r.from],['To',r=>r.to],['Quantity',r=>r.quantity],['Dispatched By',r=>r.dispatchedBy],['Received By',r=>r.receivedBy],['Status',r=>r.status||'Received']],
  amendments:[['Warehouse',r=>r.warehouse],['Item',r=>(r.item||'')+(r.sku?' ('+r.sku+')':'')],['Amendment Type',r=>r.adjustmentType||r.type],['Quantity',r=>r.quantity],['Reason',r=>r.reason],['Date',r=>r.date?new Date(r.date).toLocaleString():'']],
  bundleItems:[['Bundle Name',r=>r.name],['Components',r=>(r.items||[]).map(c=>c.item+' ('+(c.qtyUsed||0)+')').join(', ')],['Qty Used',r=>(r.items||[]).reduce((a,c)=>a+(parseFloat(c.qtyUsed)||0),0)],['Stock Available',r=>r.qty],['Buy Cost',r=>_kes(r.buyPrice)],['Sell Price',r=>_kes(r.sellPrice)]],
  shipments:[['Shipment No.',r=>r.shipmentNo],['Customer',r=>r.customer],['Item',r=>r.item],['Date',r=>r.date],['Origin',r=>r.origin],['Destination',r=>r.destination],['Carrier',r=>r.carrier||'-'],['Tracking No.',r=>r.trackingNo||'-']],
  packages:[['Customer',r=>r.customer],['Date',r=>r.date],['Items',r=>Array.isArray(r.items)?r.items.length:''],['Total',r=>_kes(r.total)],['Status',r=>r.status||r.stage||'Not shipped']]
};
/* Price List is built like Books: every stock item, with a saved price-list entry (if any) overriding the stock prices. */
function priceListRows(){
  const saved = store.priceList || [], idx = new Map();
  saved.forEach(p=>{ if(p) idx.set((p.warehouse||'')+'\u0001'+(p.item||''), p); });
  const rows = (store.stock||[]).map(r=>{
    const key = r.sku || r.name, p = idx.get((r.warehouse||'')+'\u0001'+key);
    const sell = parseFloat(p ? p.sellingPrice : r.sellPrice)||0, cost = parseFloat(p ? p.costPrice : r.buyPrice)||0;
    return { item:r.name, warehouse:r.warehouse, sell, cost, margin: sell>0?(sell-cost)/sell*100:0, markup: cost>0?(sell-cost)/cost*100:0, date:(p&&p.effectiveDate)||'' };
  });
  const order = rows.slice().sort((a,b)=>b.margin-a.margin);
  rows.forEach(r=>{ const k=order.indexOf(r); r.rank = (k===0&&rows.length>1)?'🏆 #1':(k===rows.length-1&&rows.length>1)?'⚠️ #'+(k+1):'#'+(k+1); });
  return rows;
}
function renderPriceListView(label){
  const rows = priceListRows(), dp = n=>n.toFixed(2);
  const pc = v => v>=0 ? 'text-green-600 font-semibold' : 'text-red-600 font-semibold';
  view.innerHTML = `
    <div class="mb-6 flex items-center justify-between">
      <div><h2 class="text-3xl font-bold tracking-tight text-slate-900">${escapeHtml(label)}</h2><p class="text-sm text-slate-500">Item pricing across all warehouses — change a price with the form below.</p></div>
    </div>
    <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"><div class="overflow-x-auto"><table class="w-full text-sm">
      <thead class="bg-slate-50 border-b border-slate-200 text-left text-xs uppercase tracking-wider font-semibold text-slate-600"><tr>${['Rank','Item','Selling Price (KES)','Buying Price (KES)','Margin (%)','Markup (%)','Effective Date'].map(h=>`<th class="px-4 py-3">${h}</th>`).join('')}</tr></thead>
      <tbody class="divide-y divide-slate-100">${rows.length?rows.map(r=>`<tr class="hover:bg-slate-50/80"><td class="px-4 py-3">${r.rank}</td><td class="px-4 py-3 font-medium text-slate-700">${escapeHtml(r.item||'')}${r.warehouse?` <span class="text-xs text-slate-400">· ${escapeHtml(r.warehouse)}</span>`:''}</td><td class="px-4 py-3">${dp(r.sell)}</td><td class="px-4 py-3">${dp(r.cost)}</td><td class="px-4 py-3 ${pc(r.margin)}">${r.margin.toFixed(1)}%</td><td class="px-4 py-3 ${pc(r.markup)}">${r.markup.toFixed(1)}%</td><td class="px-4 py-3">${r.date?new Date(r.date).toLocaleDateString():'-'}</td></tr>`).join(''):'<tr><td colspan="7" class="text-center text-slate-400 py-12">No items found.</td></tr>'}</tbody>
    </table></div></div>`;
}

function renderViewBase(){
  const m = curMod();
  const navLabel = (MODULES.find(x=>x.id===active)||m).label;
  if(m.id==='stock') return renderStockView();
  if(m.id==='priceList') return renderPriceListView(navLabel);

  const rows = store[m.id] || [];
  const SPEC = INV_COLS[m.id];
  const cols = SPEC ? SPEC.map(c=>c[0]) : collectColumns(rows);
  const cell = (r,i,c,ci) => SPEC ? SPEC[ci][1](r||{},i) : r?.[c];

  let grandTotal = 0;
  try {
    rows.forEach(r => {
      if (r && typeof r === 'object') {
        const valStr = r.price || r.amount || r.quantity || r.value || r.total || '';
        const parsed = parseFloat(valStr);
        if (!isNaN(parsed)) grandTotal += parsed;
      }
    });
  } catch(e) { console.warn(e); }

  view.innerHTML = `
    <div class="mb-6 flex items-center justify-between">
      <div>
        <h2 class="text-3xl font-bold tracking-tight text-slate-900">${escapeHtml(navLabel)}</h2>
        <p class="text-sm text-slate-500">Workspace: ${escapeHtml(currentUser()?.companyName || 'Acacia ERP')}</p>
      </div>
      <div class="flex gap-2">
        <button onclick="exportCsv()" class="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white shadow-sm hover:bg-slate-50 transition-all">Export CSV</button>
        <button onclick="addRow()" class="px-4 py-2 text-sm bg-acacia-600 hover:bg-acacia-700 text-white rounded-lg shadow-sm font-semibold transition-all">+ New Record</button>
      </div>
    </div>

    <!-- Dashboard Style Summary Cards -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
        <span class="text-sm font-semibold text-slate-500 uppercase tracking-wider">${navLabel} Overview</span>
        <span class="text-2xl font-bold text-slate-800 mt-2">${rows.length} Active Item${rows.length===1?'':'s'}</span>
      </div>
      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
        <span class="text-sm font-semibold text-slate-500 uppercase tracking-wider">Estimated Volume/Value</span>
        <span class="text-2xl font-bold text-acacia-700 mt-2">KES ${grandTotal.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
      </div>
      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
        <span class="text-sm font-semibold text-slate-500 uppercase tracking-wider">Synced with Acacia ERP</span>
        <span class="text-sm font-mono text-slate-600 mt-2 bg-slate-50 p-1.5 rounded border border-slate-100 truncate">company_state.${m.key}</span>
      </div>
    </div>

    <!-- Data Table -->
    <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div class="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
        <h3 class="font-bold text-slate-700 text-sm tracking-wide uppercase">${navLabel}</h3>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="bg-slate-50 border-b border-slate-200 text-left text-xs uppercase tracking-wider font-semibold text-slate-600">
            <tr>${cols.length?cols.map(c=>`<th class="px-4 py-3">${escapeHtml(c)}</th>`).join(''):'<th class="px-4 py-3">Value</th>'}<th class="px-4 py-3 text-right">Actions</th></tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${rows.length===0?`<tr><td colspan="${(cols.length||1)+1}" class="text-center text-slate-400 py-12 bg-slate-50/30">No ${m.label.toLowerCase()} records yet. Add one with <b>+ New Record</b> above, or create one in Acacia ERP and hit <b>↻ Sync</b>.</td></tr>`:
            rows.map((r,i)=>`<tr class="hover:bg-slate-50/80 transition-colors align-middle">
              ${cols.length?cols.map((c,ci)=>`<td class="px-4 py-3 max-w-xs truncate font-medium text-slate-700">${escapeHtml(cellText(cell(r,i,c,ci)))}</td>`).join(''):`<td class="px-4 py-3 font-medium text-slate-700">${escapeHtml(cellText(r))}</td>`}
              <td class="px-4 py-3 acx-cell">${ACX_ACT({edit:`editRow(${i})`, clone:`cloneRow(${i})`, del:`delRow(${i})`})}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}

/* ---------------- Stock: dedicated view, matches Acacia ERP's per-warehouse
   inventory_<warehouse> records exactly (name, sku, qty, buyPrice, sellPrice,
   warehouse) instead of a generic key/value table. ---------------- */
function renderStockView(){
  const rows = store.stock || [];
  const low = rows.filter(r=>{ const q=parseFloat(r.qty); return !isNaN(q) && q<=REORDER_LEVEL; });
  const value = rows.reduce((sum,r)=> sum + (parseFloat(r.qty)||0) * (parseFloat(r.buyPrice)||0), 0); // stock is valued at cost (buying price), like Books
  const whOptions = (warehouseList.length?warehouseList:[...new Set(rows.map(r=>r.warehouse).filter(Boolean))])
    .map(w=>`<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`).join('');

  view.innerHTML = `
    <div class="mb-6 flex items-center justify-between flex-wrap gap-3">
      <div>
        <h2 class="text-3xl font-bold tracking-tight text-slate-900">Welcome, ${escapeHtml(currentUser()?.companyName || 'your workspace')}</h2>
        <p class="text-sm text-slate-500">Stock, live-synced with Acacia ERP's Inventory Hub</p>
      </div>
      <div class="flex gap-2">
        <button onclick="exportCsv()" class="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white shadow-sm hover:bg-slate-50 transition-all">Export CSV</button>
        <button onclick="toggleStockForm()" class="px-4 py-2 text-sm bg-acacia-600 hover:bg-acacia-700 text-white rounded-lg shadow-sm font-semibold transition-all">+ Add Item</button>
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
        <span class="text-sm font-semibold text-slate-500 uppercase tracking-wider">Stock Overview</span>
        <span class="text-2xl font-bold text-slate-800 mt-2">${rows.length} Item${rows.length===1?'':'s'}</span>
      </div>
      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
        <span class="text-sm font-semibold text-slate-500 uppercase tracking-wider">Stock Value (at buying price)</span>
        <span class="text-2xl font-bold text-acacia-700 mt-2">KES ${value.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}</span>
      </div>
      <div class="bg-white p-5 rounded-xl border ${low.length?'border-amber-300 bg-amber-50':'border-slate-200'} shadow-sm flex flex-col justify-between">
        <span class="text-sm font-semibold ${low.length?'text-amber-700':'text-slate-500'} uppercase tracking-wider">Low Stock (≤ ${REORDER_LEVEL})</span>
        <span class="text-2xl font-bold ${low.length?'text-amber-700':'text-slate-800'} mt-2">${low.length} Item${low.length===1?'':'s'}</span>
      </div>
      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
        <span class="text-sm font-semibold text-slate-500 uppercase tracking-wider">Synced with Acacia ERP</span>
        <span class="text-sm font-mono text-slate-600 mt-2 bg-slate-50 p-1.5 rounded border border-slate-100 truncate">company_state.inventory_*</span>
      </div>
    </div>

    <div id="stockFormCard" class="hidden bg-white rounded-xl border border-slate-200 shadow-sm p-5 mb-6">
      <h3 class="font-bold text-slate-700 text-sm tracking-wide uppercase mb-3">Add Item</h3>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input id="sfName" placeholder="Item Name" class="h-10 px-3 rounded-lg border border-slate-300 text-sm"/>
        <input id="sfSku" placeholder="SKU / Code" class="h-10 px-3 rounded-lg border border-slate-300 text-sm"/>
        <input id="sfQty" type="number" placeholder="Quantity" class="h-10 px-3 rounded-lg border border-slate-300 text-sm"/>
        <input id="sfBuy" type="number" placeholder="Buy Price" class="h-10 px-3 rounded-lg border border-slate-300 text-sm"/>
        <input id="sfSell" type="number" placeholder="Sell Price" class="h-10 px-3 rounded-lg border border-slate-300 text-sm"/>
        <div class="flex gap-2">
          <select id="sfWarehouse" class="h-10 px-3 rounded-lg border border-slate-300 text-sm flex-1">
            <option value="">Select Warehouse</option>${whOptions}
          </select>
        </div>
      </div>
      <div class="mt-3 flex gap-2">
        <button onclick="saveStockItem()" class="px-4 py-2 text-sm bg-acacia-600 hover:bg-acacia-700 text-white rounded-lg font-semibold">Save Item</button>
        <button onclick="toggleStockForm()" class="px-4 py-2 text-sm border border-slate-200 rounded-lg">Cancel</button>
      </div>
      <p class="text-[11px] text-slate-500 mt-2">Warehouse list comes from Acacia ERP's Settings → Warehouses. If it's empty, add a warehouse in Acacia ERP first, then hit ↻ Sync.</p>
    </div>

    <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div class="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
        <h3 class="font-bold text-slate-700 text-sm tracking-wide uppercase">Stock — All Warehouses</h3>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="bg-slate-50 border-b border-slate-200 text-left text-xs uppercase tracking-wider font-semibold text-slate-600">
            <tr><th class="px-4 py-3">Product</th><th class="px-4 py-3">SKU</th><th class="px-4 py-3">Warehouse</th><th class="px-4 py-3">Qty</th><th class="px-4 py-3">Buy Price</th><th class="px-4 py-3">Sell Price</th><th class="px-4 py-3 text-right">Actions</th></tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${rows.length===0?`<tr><td colspan="7" class="text-center text-slate-400 py-12 bg-slate-50/30">No stock yet. Add an item above, or add one in Acacia ERP and hit <b>↻ Sync</b>.</td></tr>`:
            rows.map((r,i)=>{ const q=parseFloat(r.qty); const isLow = !isNaN(q) && q<=REORDER_LEVEL;
              return `<tr class="hover:bg-slate-50/80 transition-colors align-middle ${isLow?'bg-amber-50/60':''}">
              <td class="px-4 py-3 font-medium text-slate-700">${escapeHtml(cellText(r.name))}</td>
              <td class="px-4 py-3 text-slate-500">${escapeHtml(cellText(r.sku))}</td>
              <td class="px-4 py-3 text-slate-500">${escapeHtml(cellText(r.warehouse))}</td>
              <td class="px-4 py-3 ${isLow?'text-amber-700 font-bold':'text-slate-700'}">${escapeHtml(cellText(r.qty))}${isLow?' ⚠️':''}</td>
              <td class="px-4 py-3 text-slate-500">${escapeHtml(cellText(r.buyPrice))}</td>
              <td class="px-4 py-3 text-slate-500">${escapeHtml(cellText(r.sellPrice))}</td>
              <td class="px-4 py-3 acx-cell">${ACX_ACT({edit:`editStockItem('${stockKeyOf(r)}')`, clone:`cloneStockItem('${stockKeyOf(r)}')`, del:`delStockItem('${stockKeyOf(r)}')`, title:'Stock — '+(r.name||'')})}</td>
            </tr>`; }).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}
function toggleStockForm(){ document.getElementById('stockFormCard')?.classList.toggle('hidden'); }
/* ===== safe stock editing: items are found by SKU/name (never by list position), reads must succeed before any write,
   and every write is conflict-checked against the row's updated_at so two devices can't overwrite each other ===== */
const normK = v => String(v==null?'':v).trim().toLowerCase();
function stockKeyOf(r){ return encodeURIComponent((r.warehouse||'')+'\u0001'+(r.sku||'')+'\u0001'+(r.name||'')).replace(/'/g,'%27'); }
function stockRowByKey(k){
  let parts; try{ parts=decodeURIComponent(k).split('\u0001'); }catch(e){ return null; }
  return (store.stock||[]).find(r=>r && (r.warehouse||'')===parts[0] && (r.sku||'')===parts[1] && (r.name||'')===parts[2]) || null;
}
async function readWhRow(w){
  const { data, error } = await sb.from('company_state').select('value,updated_at').eq('company_id',currentCompanyId()).eq('key','inventory_'+w).maybeSingle();
  if(error) throw new Error('Could not read warehouse "'+w+'" from the cloud ('+error.message+'). Nothing was changed.');
  if(!data){ whVer[w]={ exists:false, updated_at:null }; return { exists:false, items:[], updated_at:null }; }
  whVer[w]={ exists:true, updated_at:data.updated_at };
  let v=data.value;
  if(v==null) return { exists:true, items:[], updated_at:data.updated_at };
  if(typeof v==='string'){ try{ v=JSON.parse(v); }catch(e){ throw new Error('Warehouse "'+w+'" data could not be read. Nothing was changed.'); } }
  if(!Array.isArray(v)) throw new Error('Warehouse "'+w+'" data is not in the expected format. Nothing was changed.');
  return { exists:true, items:v, updated_at:data.updated_at };
}
async function writeWhCas(w, items, row){
  const c=currentCompanyId(), key='inventory_'+w, now=new Date().toISOString(), val=JSON.stringify(items);
  if(!row.exists){
    const { error } = await sb.from('company_state').insert({ company_id:c, key, value:val, updated_at:now });
    if(error){ if(error.code==='23505') return 'conflict'; throw new Error('Save failed: '+error.message); }
    return 'ok';
  }
  let q = sb.from('company_state').update({ value:val, updated_at:now }).eq('company_id',c).eq('key',key);
  q = row.updated_at ? q.eq('updated_at',row.updated_at) : q.is('updated_at',null);
  const { data, error } = await q.select('key');
  if(error) throw new Error('Save failed: '+error.message);
  return (data && data.length) ? 'ok' : 'conflict';
}
/* read -> change -> write; if someone else changed the warehouse in between, re-read and redo (up to 4 times) */
async function mutateWh(w, fn){
  for(let a=0;a<4;a++){
    const row = await readWhRow(w);
    const res = fn(row.items);
    if(res===false) return false;
    if(await writeWhCas(w,row.items,row)==='ok') return true;
  }
  throw new Error('Another device keeps changing "'+w+'". Please try again in a moment.');
}
function findStockIdx(items,row){
  if(row.id!=null){ const ii=items.findIndex(x=>x && x.id!=null && String(x.id)===String(row.id)); if(ii>=0) return ii; }
  const sk=normK(row.sku);
  if(sk){
    const both=[]; items.forEach((x,i)=>{ if(x && normK(x.sku)===sk && normK(x.name)===normK(row.name)) both.push(i); });
    if(both.length===1) return both[0];
    if(both.length>1) return -1;
    const only=[]; items.forEach((x,i)=>{ if(x && normK(x.sku)===sk) only.push(i); });
    return only.length===1 ? only[0] : -1;
  }
  const nm=normK(row.name);
  const same=[]; items.forEach((x,i)=>{ if(x && !normK(x.sku) && normK(x.name)===nm) same.push(i); });
  if(same.length===1) return same[0];
  const exact=same.filter(i=>Number(items[i].qty)===Number(row.qty) && Number(items[i].buyPrice||0)===Number(row.buyPrice||0) && Number(items[i].sellPrice||0)===Number(row.sellPrice||0));
  return exact.length===1 ? exact[0] : -1;
}
async function stockOp(row, fn){
  setSync('saving…','busy');
  try{
    const done = await mutateWh(row.warehouse, items=>{
      const idx=findStockIdx(items,row);
      if(idx<0){ alert('That item was changed or removed elsewhere. The list has been refreshed — please try again.'); return false; }
      return fn(items, idx);
    });
    setSync(done?'synced · '+(currentUser()?.companyName||'workspace'):'synced', 'ok');
  }catch(e){ console.warn(e); setSync('save error','err'); alert(e.message||String(e)); }
  await pullStock(); renderStockView();
}
async function saveStockItem(){
  const warehouse = sfWarehouse.value;
  if(!warehouse){ alert('Select a warehouse.'); return; }
  const name = sfName.value.trim();
  const qty = parseFloat(sfQty.value);
  if(!name || isNaN(qty)){ alert('Item name and quantity are required.'); return; }
  const item = { id:'itm-'+Date.now().toString(36)+Math.random().toString(36).slice(2,8), name, sku: sfSku.value.trim(), qty, buyPrice: parseFloat(sfBuy.value)||0, sellPrice: parseFloat(sfSell.value)||0, active:true, history:[] };
  setSync('saving…','busy');
  try{
    const done = await mutateWh(warehouse, items=>{
      if(normK(item.sku) && items.some(x=>x && normK(x.sku)===normK(item.sku))){ alert('An item with SKU "'+item.sku+'" already exists in '+warehouse+'. Edit that item instead.'); return false; }
      items.push(item);
    });
    if(!done){ setSync('synced','ok'); return; }
    setSync('synced · '+(currentUser()?.companyName||'workspace'),'ok');
    await pullStock(); toggleStockForm(); renderStockView();
  }catch(e){ console.warn(e); setSync('save error','err'); alert(e.message||String(e)); }
}
async function delStockItem(k){
  const row = stockRowByKey(k);
  if(!row){ await pullStock(); renderStockView(); return; }
  if(!confirm('Delete "'+(row.name||'this item')+'" from '+row.warehouse+'?')) return;
  await stockOp(row, (items, idx)=>{ items.splice(idx,1); });
}

async function addRow(){
  if(OPFORMS[active]){ document.getElementById('opForm')?.scrollIntoView({behavior:'smooth'}); return; }
  const m = curMod();
  const rows = store[m.id] || [];
  const template = rows.find(r=>r && typeof r==='object');
  const keys = template ? Object.keys(template) : (prompt('New record — comma-separated field names:','name,quantity,price')||'').split(',').map(s=>s.trim()).filter(Boolean);
  if(!keys.length) return;
  const rec = {};
  for(const k of keys){ const v = prompt(k+':'); if(v===null) return; rec[k]=v; }
  store[m.id] = [...rows, rec];
  if(await pushOne(m)) renderView(); else await pullOne(m).then(renderView);
}
/* Edit / Clone — same actions as Books */
async function editRow(i){
  const m = curMod(); const src = (store[m.id]||[])[i]; if(src==null) return;
  if(typeof src!=='object'){ const v = prompt('Value:', cellText(src)); if(v===null) return; store[m.id][i]=v; }
  else {
    const rec = Object.assign({}, src);
    for(const k of Object.keys(src)){
      if(src[k]!==null && typeof src[k]==='object') continue;
      const v = prompt(k+':', cellText(src[k])); if(v===null) return;
      rec[k] = typeof src[k]==='number' && v.trim()!=='' && !isNaN(v) ? parseFloat(v) : v;
    }
    store[m.id][i] = rec;
  }
  if(await pushOne(m)) renderView(); else await pullOne(m).then(renderView);
}
async function cloneRow(i){
  const m = curMod(); const src = (store[m.id]||[])[i]; if(src==null) return;
  const copy = JSON.parse(JSON.stringify(src));
  if(copy && typeof copy==='object'){ if('id' in copy) copy.id = Date.now(); if(typeof copy.name==='string') copy.name += ' (copy)'; }
  store[m.id] = [...store[m.id], copy];
  if(await pushOne(m)) renderView(); else await pullOne(m).then(renderView);
}
async function editStockItem(k){
  const r = stockRowByKey(k); if(!r) { await pullStock(); renderStockView(); return; }
  const name = prompt('Item name:', r.name||''); if(name===null) return;
  const sku = prompt('SKU / Code:', r.sku||''); if(sku===null) return;
  const qty = prompt('Quantity:', r.qty??0); if(qty===null) return;
  const buy = prompt('Buy price:', r.buyPrice??0); if(buy===null) return;
  const sell = prompt('Sell price:', r.sellPrice??0); if(sell===null) return;
  if(!name.trim() || isNaN(parseFloat(qty))){ alert('Item name and quantity are required.'); return; }
  await stockOp(r, (items, idx) => {
    const nsku=normK(sku);
    if(nsku && items.some((x,i)=>i!==idx && x && normK(x.sku)===nsku)){ alert('Another item in '+r.warehouse+' already uses SKU "'+sku.trim()+'".'); return false; }
    items[idx] = Object.assign({}, items[idx], { name:name.trim(), sku:sku.trim(), qty:parseFloat(qty), buyPrice:parseFloat(buy)||0, sellPrice:parseFloat(sell)||0 });
  });
}
async function cloneStockItem(k){
  const r = stockRowByKey(k); if(!r) { await pullStock(); renderStockView(); return; }
  await stockOp(r, (items, idx) => {
    const src = items[idx];
    const copy = JSON.parse(JSON.stringify(src));
    copy.name = (src.name||'Item')+' (copy)'; if(copy.sku) copy.sku += '-COPY'; copy.history = []; copy.id = 'itm-'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
    items.push(copy);
  });
}
async function delRow(i){
  if(!confirm('Delete this record from Acacia ERP?')) return;
  const m = curMod();
  store[m.id].splice(i,1);
  if(await pushOne(m)) renderView(); else await pullOne(m).then(renderView);
}
function exportCsv(){
  const m=curMod(); const rows=store[m.id]||[]; const cols=collectColumns(rows);
  const csv=[cols.join(','),...rows.map(r=>cols.map(c=>JSON.stringify(cellText(r?.[c]))).join(','))].join('\n');
  const a=document.createElement('a');a.href='data:text/csv,'+encodeURIComponent(csv);a.download=m.key+'.csv';a.click();
}

const MAIL_DATA_PREFIX = 'acacia_data_';
function openMail(){ mmStatus.textContent=''; mmTo.value=''; mmSubject.value=''; mmBody.value=''; mailModal.classList.remove('hidden'); }
function closeMail(){ mailModal.classList.add('hidden'); }
function loadMailbox(email){
  try{ return JSON.parse(localStorage.getItem(MAIL_DATA_PREFIX+email)) || {mails:[],events:[],aiChat:[]}; }
  catch{ return {mails:[],events:[],aiChat:[]}; }
}
function saveMailbox(email, box){
  localStorage.setItem(MAIL_DATA_PREFIX+email, JSON.stringify(box));
  try{ sb.from('app_state').upsert({ key: MAIL_DATA_PREFIX+email, value: box, updated_at:new Date().toISOString() }, { onConflict:'key' }); }catch(e){}
}
async function sendMailFromApp(e){
  e.preventDefault();
  const u = currentUser();
  if(!u){ mmStatus.textContent='Sign in first.'; return; }
  const to = mmTo.value.trim().toLowerCase();
  const subject = mmSubject.value.trim();
  const bodyText = mmBody.value.trim();
  if(!to||!subject||!bodyText) return;
  mmStatus.textContent = 'Verifying recipient…';
  const recipient = (await accountExists(to)) ? { email: to } : null;
  if(!recipient){
    mmStatus.textContent = '❌ No Acacia account uses that email. The message was not sent.';
    return;
  }
  const bodyHtml = escapeHtml(bodyText).replace(/\n/g,'<br>');
  const now = Date.now();
  const mailId = 'm'+now;

  const inbox = loadMailbox(recipient.email);
  inbox.mails = inbox.mails || [];
  inbox.mails.unshift({
    id: mailId,
    from: u.name || u.email,
    email: u.email,
    to: recipient.email,
    subject, preview: bodyText.slice(0,90), body: bodyHtml,
    time: now, read: false, starred: false, folder: 'inbox'
  });
  saveMailbox(recipient.email, inbox);

  const sent = loadMailbox(u.email);
  sent.mails = sent.mails || [];
  sent.mails.unshift({
    id: mailId+'_s',
    from: u.name || u.email,
    email: recipient.email,
    to: recipient.email,
    subject, preview: bodyText.slice(0,90), body: bodyHtml,
    time: now, read: true, starred: false, folder: 'sent'
  });
  saveMailbox(u.email, sent);

  mmStatus.textContent = '✅ Sent to '+recipient.email+' — will appear in their Acacia Mail inbox.';
  setTimeout(closeMail, 1200);
}

function boot(){
  let u=currentUser();
  if(u && !AcaciaCloud.isCloudId(u.companyId)){ localStorage.removeItem(SESSION_KEY); u=null; }
  if(u){ AcaciaCloud.start({companyId:u.companyId, email:u.email, role:'admin'}).then(function(r){ if(String(r).indexOf('blocked:')===0){ alert(String(r).slice(8)); signOut(); } }).catch(function(){}); }
  if(!u){hpShowHome();app.classList.add('hidden');app.classList.remove('flex');return}
  hpHideHome();authScreen.classList.add('hidden');app.classList.remove('hidden');app.classList.add('flex');
  userAvatar.textContent=initials(u.companyName||u.name||u.email);userAvatar.title=(u.companyName||'')+' · '+(u.email||'');
  
  // Display right sidebar once logged in
  document.getElementById('rightSidebar')?.classList.remove('hidden');
  
  renderNav(); renderView(); pullAll();
}
/* boot() is called at the very end of this file, after every top-level const (e.g. OPFORMS) exists */


/* ---------------- Operation forms (match the Books Inventory tabs: Movement, Amendments, Price List, Shipments) ---------------- */
const OPFORMS = { movement:'New Stock Transfer Order', amendments:'New Item Stock Adjustment', assessment:'New Item Stock Adjustment', priceList:'Item Pricing Details', shipments:'Add Shipment', bundleItems:'Composite Item Details', bulkAdj:'Bulk Adjustment' };
function renderView(){
  if(active==='appearance'){ view.innerHTML = '<div class="mb-4"><h2 class="text-2xl font-bold text-slate-800">🎨 Appearance</h2><p class="text-sm text-slate-500">Sidebar colour, text colour, font and font size.</p></div><div data-acacia-appearance></div>'; return; }
  if(active==='dashboard'){ renderInvDash(); return; }
  renderViewBase();
  if(OPFORMS[active]) view.firstElementChild?.insertAdjacentHTML('afterend', opFormHTML(active==='assessment'?'amendments':active));
  if(active==='bulkAdj') baLoadLog();
}
function whNames(){
  const set=new Set((warehouseList||[]).map(w=>typeof w==='object'?(w.name||w.id):w));
  (store.stock||[]).forEach(r=>r.warehouse&&set.add(r.warehouse));
  return [...set].filter(Boolean);
}
const _inp='w-full border border-slate-200 rounded-lg px-3 py-2 text-sm';
const fld=(l,h)=>`<div><label class="block text-xs font-semibold text-slate-500 mb-1">${l}</label>${h}</div>`;
const selWh=(id,fn)=>`<select id="${id}" class="${_inp}" ${fn?`onchange="${fn}"`:''}><option value="">Select warehouse</option>${whNames().map(w=>`<option>${escapeHtml(w)}</option>`).join('')}</select>`;
function itemOpts(wh){
  const rows=(store.stock||[]).filter(r=>!wh||r.warehouse===wh);
  return '<option value="">Select item</option>'+rows.map(r=>`<option value="${escapeHtml(r.id||r.sku||r.name)}">${escapeHtml(r.name)}${r.sku?' ('+escapeHtml(r.sku)+')':''}</option>`).join('');
}
function refreshItems(whId,itemId){ document.getElementById(itemId).innerHTML=itemOpts(document.getElementById(whId).value); }
function opFormHTML(id){
  const date=new Date().toISOString().slice(0,10), btn=(f,t)=>`<button onclick="${f}" class="px-4 py-2 text-sm bg-acacia-600 hover:bg-acacia-700 text-white rounded-lg font-semibold">${t}</button>`;
  let body='';
  if(id==='movement') body=`${fld('Item',`<select id="mvItem" class="${_inp}">${itemOpts('')}</select>`)}${fld('From warehouse',selWh('mvFrom'))}${fld('To warehouse',selWh('mvTo'))}${fld('Quantity',`<input id="mvQty" type="number" min="0" class="${_inp}">`)}${fld('Transfer date',`<input id="mvDate" type="date" value="${date}" class="${_inp}">`)}<div class="flex items-end">${btn('doTransfer()','Save Transfer')}</div>`;
  if(id==='amendments') body=`${fld('Warehouse',selWh('amWh',"refreshItems('amWh','amItem')"))}${fld('Item',`<select id="amItem" class="${_inp}">${itemOpts('')}</select>`)}${fld('Adjustment type',`<input id="amType" list="amTypes" class="${_inp}" placeholder="e.g. Damage"><datalist id="amTypes"><option>Damage</option><option>Loss</option><option>Found</option><option>Correction</option><option>Return</option></datalist>`)}${fld('Quantity (+/-)',`<input id="amQty" type="number" class="${_inp}">`)}${fld('Reason',`<input id="amReason" class="${_inp}">`)}<div class="flex items-end">${btn('doAdjust()','Apply Adjustment')}</div>`;
  if(id==='priceList') body=`${fld('Warehouse',selWh('plWh',"refreshItems('plWh','plItem')"))}${fld('Item',`<select id="plItem" class="${_inp}">${itemOpts('')}</select>`)}${fld('New selling price',`<input id="plSell" type="number" class="${_inp}">`)}${fld('New cost price',`<input id="plCost" type="number" class="${_inp}">`)}${fld('Tax rate',`<input id="plTax" class="${_inp}" placeholder="e.g. 16%">`)}${fld('Effective date',`<input id="plDate" type="date" value="${date}" class="${_inp}">`)}<div class="flex items-end">${btn('doPrice()','Update Price')}</div>`;
  if(id==='shipments'){ const n='SHP-'+String((store.shipments||[]).length+1).padStart(4,'0');
    body=`${fld('Shipment no.',`<input id="shNo" value="${n}" class="${_inp}">`)}${fld('Customer',`<input id="shCust" class="${_inp}">`)}${fld('Item',`<input id="shItem" class="${_inp}">`)}${fld('Date',`<input id="shDate" type="date" value="${date}" class="${_inp}">`)}${fld('Origin',`<input id="shOrg" class="${_inp}">`)}${fld('Destination',`<input id="shDest" class="${_inp}">`)}${fld('Carrier',`<input id="shCar" class="${_inp}">`)}${fld('Tracking no.',`<input id="shTrk" class="${_inp}">`)}<div class="flex items-end">${btn('doShipment()','Add Shipment')}</div>`; }
  if(id==='bundleItems'){
    const comp=n=>`<div class="grid grid-cols-3 gap-2 md:col-span-3">${selWh('bnWh'+n,`refreshItems('bnWh${n}','bnItem${n}')`)}<select id="bnItem${n}" class="${_inp}">${itemOpts('')}</select><input id="bnUsed${n}" type="number" min="0" placeholder="Qty used per bundle" class="${_inp}"></div>`;
    body=`${fld('Bundle name',`<input id="bnName" class="${_inp}">`)}${fld('Destination warehouse',selWh('bnTo'))}${fld('Quantity to build',`<input id="bnQty" type="number" min="1" class="${_inp}">`)}${fld('Buy price',`<input id="bnBuy" type="number" class="${_inp}">`)}${fld('Sell price',`<input id="bnSell" type="number" class="${_inp}">`)}${fld('Sell VAT',`<input id="bnSellVat" class="${_inp}" placeholder="e.g. 16%">`)}<div class="md:col-span-3 text-xs font-semibold text-slate-500 uppercase">Associated component items</div>${comp(1)}${comp(2)}${comp(3)}<div>${btn('doBundle()','Create Bundle')}</div>`; }
  if(id==='bulkAdj') body=`${fld('Warehouse',selWh('baWh','baRows()'))}${fld('Date',`<input id="baDate" type="date" value="${date}" class="${_inp}">`)}<div class="flex items-end gap-2">${btn('doBulkAdj(false)','Apply All')}<button onclick="doBulkAdj(true)" class="px-4 py-2 text-sm border border-slate-200 rounded-lg">Save Draft</button></div><div class="md:col-span-3 overflow-x-auto"><table class="w-full text-sm"><thead class="text-left text-xs uppercase text-slate-500"><tr><th class="py-2">Product</th><th>SKU</th><th>Current qty</th><th>Adjustment (+/-)</th><th>Reason</th></tr></thead><tbody id="baBody"><tr><td colspan="5" class="py-4 text-slate-400">Select a warehouse to load its products.</td></tr></tbody></table></div><div id="baLog" class="md:col-span-3"></div>`;
  return `<div id="opForm" class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 mb-6"><h3 class="font-bold text-slate-700 text-sm uppercase tracking-wide mb-4">${OPFORMS[id]}</h3><div class="grid grid-cols-1 md:grid-cols-3 gap-4">${body}</div></div>`;
}
const gv=id=>document.getElementById(id).value;
async function loadWh(w){
  try{ return (await readWhRow(w)).items; }
  catch(e){ alert(e.message||String(e)); throw e; }
}
const findIt=(items,k)=>{
  const byId=items.find(x=>x&&x.id!=null&&String(x.id)===String(k)); if(byId) return byId;
  const bs=items.filter(x=>x&&x.sku===k); if(bs.length===1) return bs[0]; if(bs.length>1) return undefined;
  const bn=items.filter(x=>x&&x.name===k); return bn.length===1?bn[0]:undefined;
};
/* same product in another warehouse: id, else same SKU + same name, else name when there is no SKU */
const findLike=(items,it)=>{
  if(!it) return undefined;
  if(it.id!=null){ const a=items.find(x=>x&&x.id!=null&&String(x.id)===String(it.id)); if(a) return a; }
  const sk=normK(it.sku), nm=normK(it.name);
  const m=items.filter(x=>x&&normK(x.sku)===sk&&normK(x.name)===nm);
  return m.length===1?m[0]:undefined;
};
async function logRow(modId,rec,unshift){
  const m=MODULES.find(x=>x.id===modId); store[modId]=store[modId]||[];
  unshift?store[modId].unshift(rec):store[modId].push(rec);
  return pushOne(m);
}
async function doTransfer(){
  const k=gv('mvItem'),from=gv('mvFrom'),to=gv('mvTo'),q=parseFloat(gv('mvQty')),d=gv('mvDate');
  if(!k||!from||!to||isNaN(q)||!d) return alert('Please fill in all transfer fields.');
  if(from===to) return alert('From and To warehouses cannot be the same.');
  const src=await loadWh(from), it=findIt(src,k);
  if(!it||it.qty<q) return alert('Insufficient quantity in source warehouse.');
  it.qty-=q; const dst=await loadWh(to), t=findLike(dst,it);
  t?t.qty+=q:dst.push({...it,qty:q});
  if(!(await pushStockFor(from,src))) return;
  if(!(await pushStockFor(to,dst))){ alert('Stock was taken out of "'+from+'" but could not be added to "'+to+'". Please add '+q+' back to "'+to+'" with a stock adjustment.'); return; }
  await logRow('movement',{item:it.name,from,to,quantity:q,date:d});
  await pullStock(); renderView(); alert('Stock transferred successfully.');
}
async function doAdjust(){
  const w=gv('amWh'),k=gv('amItem'),t=gv('amType').trim(),q=parseFloat(gv('amQty')),r=gv('amReason').trim();
  if(!w) return alert('Select a warehouse.');
  if(!k||!t||isNaN(q)||!r) return alert('Fill all fields correctly.');
  const items=await loadWh(w), it=findIt(items,k);
  if(!it) return alert('Item not found in inventory.');
  if(it.qty+q<0) return alert('Adjustment would make stock negative. Current qty: '+it.qty);
  it.qty+=q; if(!(await pushStockFor(w,items))) return;
  await logRow('amendments',{warehouse:w,sku:it.sku,item:it.name,adjustmentType:t,quantity:q,reason:r,date:new Date().toISOString()},true);
  await pullStock(); renderView(); alert('Adjustment applied successfully!');
}
async function doPrice(){
  const w=gv('plWh'),k=gv('plItem'),sp=parseFloat(gv('plSell')),cp=parseFloat(gv('plCost')),d=gv('plDate'),tax=gv('plTax');
  if(!w) return alert('Select a warehouse.');
  if(!k||isNaN(sp)||isNaN(cp)||!d) return alert('Fill all fields.');
  const items=await loadWh(w), it=findIt(items,k);
  const old={oldSellingPrice:it?.sellPrice||0,oldCostPrice:it?.buyPrice||0};
  if(it){ it.sellPrice=sp; it.buyPrice=cp; if(tax) it.sellVat=tax; if(!(await pushStockFor(w,items))) return; }
  store.priceList=(store.priceList||[]).filter(x=>!(x.warehouse===w&&x.item===k));
  await logRow('priceList',{warehouse:w,item:k,sellingPrice:sp,costPrice:cp,...old,taxRate:tax,effectiveDate:d});
  await pullStock(); renderView(); alert('Price updated for "'+k+'" in '+w+'.');
}
async function doShipment(){
  const rec={id:crypto.randomUUID(),shipmentNo:gv('shNo'),customer:gv('shCust').trim(),item:gv('shItem').trim(),date:gv('shDate'),origin:gv('shOrg').trim(),destination:gv('shDest').trim(),carrier:gv('shCar').trim(),trackingNo:gv('shTrk').trim()};
  if(!(rec.customer&&rec.date&&rec.item&&rec.origin&&rec.destination)) return alert('Please fill all required shipment fields.');
  if(await logRow('shipments',rec)){ renderView(); alert('✅ Shipment added successfully.'); }
}

async function doBundle(){
  const g=id=>document.getElementById(id).value;
  const b={name:g('bnName').trim(),toWarehouse:g('bnTo'),qty:parseFloat(g('bnQty'))||0,buyPrice:parseFloat(g('bnBuy'))||0,sellPrice:parseFloat(g('bnSell'))||0,sellVAT:g('bnSellVat'),date:new Date().toISOString(),
    items:[1,2,3].map(n=>({warehouse:g('bnWh'+n),item:g('bnItem'+n),qtyUsed:parseFloat(g('bnUsed'+n))||0})).filter(x=>x.item)};
  if(!b.name||!b.toWarehouse||!b.qty||!b.items.length) return alert('Fill required fields');
  const cache={};
  for(const c of b.items){
    cache[c.warehouse]=cache[c.warehouse]||await loadWh(c.warehouse);
    const it=findIt(cache[c.warehouse],c.item);
    if(!it||it.qty<c.qtyUsed*b.qty) return alert('Not enough stock of '+c.item+' in '+c.warehouse+' for '+b.qty+' bundle(s).');
  }
  for(const c of b.items){ findIt(cache[c.warehouse],c.item).qty-=c.qtyUsed*b.qty; }
  const dst=cache[b.toWarehouse]||await loadWh(b.toWarehouse); cache[b.toWarehouse]=dst;
  dst.push({name:b.name,sku:'BUNDLE-'+Date.now(),qty:b.qty,buyPrice:b.buyPrice,sellPrice:b.sellPrice,sellVat:b.sellVAT,isBundle:true});
  for(const w of Object.keys(cache)) if(!(await pushStockFor(w,cache[w]))) return;
  await logRow('bundleItems',b);
  await pullStock(); renderView(); alert('Bundle created.');
}
function baRows(){
  const w=document.getElementById('baWh').value, rows=(store.stock||[]).filter(r=>r.warehouse===w);
  document.getElementById('baBody').innerHTML=rows.map((r,i)=>`<tr class="border-t border-slate-100" data-key="${escapeHtml(r.id||r.sku||r.name)}"><td class="py-2">${escapeHtml(r.name)}</td><td>${escapeHtml(r.sku||'')}</td><td>${r.qty}</td><td><input type="number" class="baAdj w-28 border border-slate-200 rounded px-2 py-1"></td><td><input class="baWhy w-full border border-slate-200 rounded px-2 py-1"></td></tr>`).join('')||'<tr><td colspan="5" class="py-4 text-slate-400">No products in this warehouse.</td></tr>';
}
async function doBulkAdj(draft){
  const w=document.getElementById('baWh').value; if(!w) return alert('Select a warehouse');
  const d=document.getElementById('baDate').value, trs=[...document.querySelectorAll('#baBody tr[data-key]')];
  const items=await loadWh(w), key='bulkAdjustments_'+w; let log=[];
  try{ const { data } = await sb.from('company_state').select('value').eq('company_id',currentCompanyId()).eq('key',key).maybeSingle(); log=parseVal(data?.value); if(!Array.isArray(log)) log=[]; }catch(e){}
  let n=0;
  trs.forEach(tr=>{
    const a=parseFloat(tr.querySelector('.baAdj').value||0); if(!a) return;
    const it=findIt(items,tr.dataset.key); if(it&&!draft) it.qty=(parseFloat(it.qty)||0)+a;
    log.push({id:'BA-'+Date.now()+'-'+n,warehouse:w,itemId:tr.dataset.key,item:it?it.name:tr.dataset.key,adjustment:a,reason:tr.querySelector('.baWhy').value||'',status:draft?'Draft':'Applied',date:d,createdAt:new Date().toISOString()}); n++;
  });
  if(!n) return alert('Enter at least one adjustment');
  if(!draft && !(await pushStockFor(w,items))) return;
  const { error } = await sb.from('company_state').upsert({company_id:currentCompanyId(),key,value:JSON.stringify(log),updated_at:new Date().toISOString()},{onConflict:'company_id,key'});
  if(error) return alert('Save failed: '+error.message);
  await pullStock(); renderView(); document.getElementById('baWh').value=w; baRows(); alert(draft?'Draft saved.':'Bulk adjustments applied.');
}
async function baLoadLog(){
  const el=document.getElementById('baLog'); if(!el) return;
  try{
    const { data } = await sb.from('company_state').select('key,value').eq('company_id',currentCompanyId()).like('key','bulkAdjustments\\_%');
    const rows=(data||[]).flatMap(r=>{const a=parseVal(r.value);return Array.isArray(a)?a:[]}).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,50);
    el.innerHTML=`<h4 class="font-bold text-slate-700 text-sm uppercase tracking-wide mt-4 mb-2">Bulk Adjustment Log</h4><table class="w-full text-sm"><thead class="text-left text-xs uppercase text-slate-500"><tr><th>Date</th><th>Warehouse</th><th>Product</th><th>Change</th><th>Reason</th><th>Status</th></tr></thead><tbody>${rows.map(r=>`<tr class="border-t border-slate-100"><td class="py-1">${escapeHtml(r.date)}</td><td>${escapeHtml(r.warehouse)}</td><td>${escapeHtml(r.item)}</td><td>${r.adjustment>0?'+':''}${r.adjustment}</td><td>${escapeHtml(r.reason)}</td><td>${escapeHtml(r.status)}</td></tr>`).join('')||'<tr><td colspan="6" class="py-3 text-slate-400">No bulk adjustments yet.</td></tr>'}</tbody></table>`;
  }catch(e){}
}

boot();

/* ---- keep Stock in step with Books: re-pull on a timer, when the tab regains focus, and skip while the user is typing ---- */
(function(){
  let busy=false, last='';
  async function refreshStock(){
    if(busy || document.hidden || !currentUser()) return;
    busy=true;
    try{
      await pullWarehouses();
      await pullStock();
      const sig=JSON.stringify(store.stock||[]);
      if(sig!==last){
        last=sig;
        if(active==='stock'){
          const f=document.getElementById('stockFormCard');
          const ae=document.activeElement;
          const typing=ae && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName);
          if(!(f && !f.classList.contains('hidden')) && !typing) renderView();
        }
      }
    }catch(e){ console.warn('stock refresh failed', e); }
    finally{ busy=false; }
  }
  setInterval(refreshStock, 20000);
  document.addEventListener('visibilitychange', function(){ if(!document.hidden) refreshStock(); });
  window.addEventListener('focus', refreshStock);
})();
/* installable app */
if ('serviceWorker' in navigator) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
/* install button: appears only when the browser says this app can be installed (Chrome / Edge / Android) */
(function () {
  var dp = null, btn = null;
  function standalone() { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; }
  function hide() { if (btn && btn.parentNode) btn.parentNode.removeChild(btn); btn = null; }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); dp = e;
    if (standalone() || btn) return;
    try { if (sessionStorage.getItem('acx_install_hidden')) return; } catch (x) {}
    btn = document.createElement('div');
    btn.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483000;display:flex;align-items:center;gap:6px;background:#1b5e20;color:#fff;border-radius:999px;padding:9px 8px 9px 16px;font:600 13px system-ui,Segoe UI,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.28);cursor:pointer';
    btn.innerHTML = '<span>Install app</span><span data-x="1" style="padding:0 8px;opacity:.85;font-size:16px;line-height:1">&times;</span>';
    btn.addEventListener('click', function (ev) {
      if (ev.target && ev.target.getAttribute && ev.target.getAttribute('data-x')) { try { sessionStorage.setItem('acx_install_hidden', '1'); } catch (x) {} hide(); return; }
      if (!dp) return; dp.prompt(); dp.userChoice.then(function () { dp = null; hide(); }, function () {});
    });
    (document.body || document.documentElement).appendChild(btn);
  });
  window.addEventListener('appinstalled', hide);
})();

/* ======================= Dashboard (same look as Acacia CRM) ======================= */
(function(){
  var P = { key: '30', from: '', to: '' }, PK = { '7': 7, '30': 30, '90': 90, '365': 365 };
  var num = function(v){ var n = parseFloat(v); return isNaN(n) ? 0 : n; };
  var iso = function(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var kfmt = function(n){ n = num(n); var a = Math.abs(n); if (a >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'; if (a >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'; return String(Math.round(n)); };
  var E = function(s){ return escapeHtml(s); };
  var inR = function(d, a, b){ d = String(d || '').slice(0, 10); return !!d && d >= a && d <= b; };
  var pct = function(a, b){ if (!b) return a ? 100 : null; return Math.round((a - b) / b * 100); };
  function range(){
    var t = new Date(); t.setHours(0, 0, 0, 0); var s, e = new Date(t), n, ps, pe;
    if (P.key === 'custom' && P.from && P.to && P.from <= P.to) { s = new Date(P.from + 'T00:00:00'); e = new Date(P.to + 'T00:00:00'); n = Math.round((e - s) / 864e5) + 1; }
    else { if (!PK[P.key] && P.key !== 'custom') P.key = '30'; n = PK[P.key] || 30; s = new Date(t); s.setDate(t.getDate() - n + 1); }
    pe = new Date(s); pe.setDate(s.getDate() - 1); ps = new Date(pe); ps.setDate(pe.getDate() - n + 1);
    return { s: iso(s), e: iso(e), ps: iso(ps), pe: iso(pe), n: n, sd: s, psd: ps };
  }
  function series(items, from, n, B){
    var a = new Array(B).fill(0), span = n / B;
    items.forEach(function(it){ var d = String(it.d || '').slice(0, 10); if (!d) return; var k = Math.round((new Date(d + 'T00:00:00') - from) / 864e5); if (k < 0 || k >= n) return; a[Math.min(B - 1, Math.floor(k / span))] += 1; });
    return a;
  }
  function smooth(p){ var d = 'M' + p[0][0].toFixed(1) + ',' + p[0][1].toFixed(1); for (var i = 1; i < p.length; i++) { var cx = (p[i - 1][0] + p[i][0]) / 2; d += ' C' + cx.toFixed(1) + ',' + p[i - 1][1].toFixed(1) + ' ' + cx.toFixed(1) + ',' + p[i][1].toFixed(1) + ' ' + p[i][0].toFixed(1) + ',' + p[i][1].toFixed(1); } return d; }
  function spark(ev, R, color){
    var B = Math.max(2, Math.min(10, R.n)), a = series(ev, R.sd, R.n, B), mx = Math.max.apply(null, a.concat([1]));
    var p = a.map(function(v, i){ return [i * 100 / (B - 1), 28 - v / mx * 24]; });
    return '<svg class="dz-spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><path d="' + smooth(p) + '" fill="none" stroke="' + color + '" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linecap="round"/></svg>';
  }
  function chip(a, b){
    var p = pct(a, b);
    if (p === null) return '<span class="dz-chip flat"><i class="fa-solid fa-minus"></i> 0%</span>';
    return '<span class="dz-chip ' + (p < 0 ? 'down' : 'up') + '"><i class="fa-solid fa-caret-' + (p < 0 ? 'down' : 'up') + '"></i> ' + (p > 0 ? '+' : '') + p + '%</span>';
  }
  function actChart(ev, R){
    var B = Math.max(2, Math.min(12, R.n)), span = R.n / B;
    var cu = series(ev, R.sd, R.n, B), pv = series(ev, R.psd, R.n, B);
    var raw = Math.max.apply(null, cu.concat(pv, [1])), step = Math.pow(10, Math.floor(Math.log10(raw / 4 || 1))), mx = Math.max(4, Math.ceil(raw / 4 / step) * step * 4);
    var W = 640, H = 250, L = 46, Bm = 28, T = 14, RR = 14, pw = W - L - RR, ph = H - Bm - T, g = '', lab = '', hit = '';
    for (var t = 0; t <= 4; t++) { var y = T + ph - ph * t / 4; g += '<line x1="' + L + '" x2="' + (W - RR) + '" y1="' + y + '" y2="' + y + '" class="dz-gl"/><text x="' + (L - 8) + '" y="' + (y + 4) + '" text-anchor="end" class="dz-ax">' + kfmt(mx * t / 4) + '</text>'; }
    var X = function(i){ return L + i * pw / (B - 1); }, Y = function(v){ return T + ph - ph * v / mx; };
    var pc = cu.map(function(v, i){ return [X(i), Y(v)]; }), pp = pv.map(function(v, i){ return [X(i), Y(v)]; }), every = Math.ceil(B / 6);
    for (var i = 0; i < B; i++) {
      var d0 = new Date(R.sd); d0.setDate(d0.getDate() + Math.floor(i * span));
      var l = R.n <= 62 ? d0.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : d0.toLocaleDateString('en-GB', { month: 'short' });
      if (i % every === 0) lab += '<text x="' + X(i) + '" y="' + (H - 8) + '" text-anchor="middle" class="dz-ax">' + l + '</text>';
      hit += '<circle cx="' + pc[i][0].toFixed(1) + '" cy="' + pc[i][1].toFixed(1) + '" r="11" fill="transparent"><title>' + l + ': ' + cu[i] + ' movement' + (cu[i] === 1 ? '' : 's') + '</title></circle>';
    }
    var last = pc[B - 1], base = T + ph, curve = smooth(pc);
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="dz-chart" role="img" aria-label="Stock activity, this period against the previous one"><defs><linearGradient id="dzg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8f135" stop-opacity=".7"/><stop offset="1" stop-color="#c8f135" stop-opacity="0"/></linearGradient></defs>' + g + lab +
      '<path d="' + smooth(pp) + '" fill="none" class="dz-prev" stroke-width="2" stroke-dasharray="5 5" stroke-linecap="round"/>' +
      '<path d="' + curve + ' L' + last[0].toFixed(1) + ',' + base + ' L' + pc[0][0].toFixed(1) + ',' + base + ' Z" fill="url(#dzg)"/>' +
      '<path d="' + curve + '" fill="none" class="dz-cur" stroke-width="2.6" stroke-linecap="round"/>' +
      '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="6" fill="#c8f135" class="dz-dot" stroke-width="2.5"/>' + hit + '</svg>';
  }
  function rb(go){ return 'onclick="' + go + '" role="button" tabindex="0" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();this.click()}"'; }
  function card(title, sub, link, body, cls){
    return '<section class="dz-card ' + (cls || '') + '"><header class="dz-ch"><div><h3>' + title + '</h3>' + (sub ? '<p>' + sub + '</p>' : '') + '</div>' + (link ? '<button class="dz-go" aria-label="' + link[1] + '" title="' + link[1] + '" onclick="go(\'' + link[0] + '\')"><i class="fa-solid fa-arrow-up"></i></button>' : '') + '</header>' + body + '</section>';
  }
  function css(){
    if (document.getElementById('dzFonts')) return;
    var l = document.createElement('link'); l.id = 'dzFonts'; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Instrument+Serif:ital@1&display=swap'; document.head.appendChild(l);
    var s = document.createElement('style'); s.id = 'dzStyle'; s.textContent = ":root{--dz-lime:#c8f135;--dz-lime2:#b4e61d;--dz-ink:#111312;--dz-mut:#6d716a;--dz-card:#fff;--dz-bd:#e6e6e1;--dz-bg:#f3f3f0;--dz-chip:#f1f1ed}\nhtml[data-theme=dark]{--dz-ink:#f1f3ec;--dz-mut:#9ba293;--dz-card:#1b2520;--dz-bd:#2c3a33;--dz-bg:#121b17;--dz-chip:#26332c}\nmain:has(.dz){background:var(--dz-bg)}\n.dz{font-family:Inter,system-ui,-apple-system,\"Segoe UI\",Roboto,sans-serif;color:var(--dz-ink);max-width:1500px;margin:0 auto}.dz *{box-sizing:border-box}.dz h1,.dz h2,.dz h3,.dz p,.dz b,.dz small,.dz span,.dz button,.dz input,.dz div{font-family:inherit}.dz button{cursor:pointer}.dz-head h1 em{font-family:\"Instrument Serif\",Georgia,serif}\n.dz-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;margin:4px 0 22px}\n.dz-eye{display:flex;align-items:center;gap:8px;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--dz-mut);margin-bottom:10px}.dz-eye i{width:7px;height:7px;border-radius:50%;background:#2fb344;box-shadow:0 0 0 3px rgba(47,179,68,.2)}\n.dz-head h1{margin:0;font-size:clamp(30px,4.2vw,46px);font-weight:600;letter-spacing:-.035em;line-height:1.05}.dz-head h1 em{font-family:\"Instrument Serif\",Georgia,serif;font-style:italic;font-weight:400;letter-spacing:-.01em;font-size:1.08em}\n.dz-head p{margin:10px 0 0;font-size:14px;color:var(--dz-mut)}\n.dz-hr{display:flex;align-items:center;gap:10px;flex-wrap:wrap}\n.dz-range{display:flex;align-items:center;gap:2px}.dz-range button{border:0;background:transparent;color:var(--dz-mut);font-size:12.5px;font-weight:600;padding:8px 13px;border-radius:999px;transition:background .15s,color .15s}.dz-range button:hover{color:var(--dz-ink)}.dz-range button.on{background:var(--dz-ink);color:var(--dz-card)}\n.dz-btn{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--dz-bd);background:var(--dz-card);color:var(--dz-ink);font-size:13px;font-weight:600;padding:10px 16px;border-radius:999px;transition:filter .15s,transform .15s}.dz-btn:hover{filter:brightness(.97)}.dz-btn.lime{background:var(--dz-lime);border-color:var(--dz-lime);color:#111312}.dz-btn.lime:hover{background:var(--dz-lime2);filter:none}\n.dz-cust{display:flex;gap:8px;align-items:center;margin:-10px 0 18px;font-size:13px;color:var(--dz-mut)}.dz-cust input{padding:7px 10px;border:1px solid var(--dz-bd);border-radius:10px;background:var(--dz-card);color:var(--dz-ink)}\n.dz-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}\n.dz-kpi,.dz-card{background:var(--dz-card);border:1px solid var(--dz-bd);border-radius:24px;min-width:0}\n.dz-kpi{position:relative;overflow:hidden;padding:18px 20px 16px;min-height:170px;display:flex;flex-direction:column}\n.dz-kpi.lime{background:linear-gradient(150deg,#d9fa56,#bdea22);border-color:transparent;color:#111312}\n.dz-kh{display:flex;align-items:center;gap:10px}.dz-ic{width:34px;height:34px;border-radius:50%;background:var(--dz-chip);display:inline-flex;align-items:center;justify-content:center;font-size:14px;flex:none}.dz-kpi.lime .dz-ic{background:#111312;color:var(--dz-lime)}\n.dz-kl{font-size:13px;font-weight:500;color:var(--dz-mut);flex:1}.dz-kpi.lime .dz-kl{color:rgba(17,19,18,.7)}\n.dz-go{width:30px;height:30px;border-radius:50%;border:0;background:var(--dz-chip);color:var(--dz-ink);display:inline-flex;align-items:center;justify-content:center;font-size:12px;flex:none;transition:transform .15s}.dz-go i{transform:rotate(45deg)}.dz-go:hover{transform:scale(1.08)}.dz-kpi.lime .dz-go{background:rgba(17,19,18,.1);color:#111312}\n.dz-kv{font-size:clamp(26px,2.6vw,34px);font-weight:700;letter-spacing:-.035em;margin:18px 0 10px;line-height:1.05;position:relative;z-index:1}.dz-cu{font-size:.46em;font-weight:600;letter-spacing:0;margin-right:5px;opacity:.65;vertical-align:.5em}\n.dz-kf{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:auto;position:relative;z-index:1}.dz-kf small{font-size:12px;color:var(--dz-mut)}.dz-kpi.lime .dz-kf small{color:rgba(17,19,18,.65)}.dz-kf small .dz-cu{font-size:1em;vertical-align:0;margin-right:3px}\n.dz-spark{position:absolute;right:18px;top:62px;width:34%;height:34px;opacity:.9}\n.dz-chip{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:999px;white-space:nowrap}.dz-chip.up{background:#e3f6c5;color:#2c6b0f}.dz-chip.down{background:#fde5e2;color:#b4301f}.dz-chip.flat{background:var(--dz-chip);color:var(--dz-mut)}.dz-kpi.lime .dz-chip{background:rgba(17,19,18,.12);color:#111312}\nhtml[data-theme=dark] .dz-chip.up{background:#26401a;color:#b6ea85}html[data-theme=dark] .dz-chip.down{background:#4a2420;color:#f1a79c}\n.dz-g{display:grid;gap:16px;margin-top:16px}.dz-g.a{grid-template-columns:2fr 1fr}.dz-g.b{grid-template-columns:repeat(3,1fr)}.dz-g.c{grid-template-columns:1.2fr 1fr}\n.dz-card{padding:20px 22px}.dz-ch{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:14px}.dz-ch h3{margin:0;font-size:16px;font-weight:600;letter-spacing:-.01em}.dz-ch p{margin:5px 0 0;font-size:12.5px;color:var(--dz-mut);display:flex;align-items:center;gap:8px;flex-wrap:wrap}\n.dz-big{font-size:22px;font-weight:700;letter-spacing:-.03em;color:var(--dz-ink)}.dz-big .dz-cu{font-size:.55em}\n.dz-key{display:inline-flex;align-items:center;gap:6px;font-size:12px;margin-left:6px}.dz-key i{width:14px;height:3px;border-radius:2px;background:var(--dz-ink);display:inline-block;margin-left:8px}.dz-key i:first-child{margin-left:0}.dz-key i.prev{background:repeating-linear-gradient(90deg,#b9bcb3 0 4px,transparent 4px 8px)}\n.dz-chart{width:100%;height:auto;display:block}.dz-gl{stroke:var(--dz-bd)}.dz-ax{font-size:10.5px;fill:var(--dz-mut);font-family:Inter,system-ui,sans-serif}.dz-cur{stroke:var(--dz-ink)}.dz-prev{stroke:#b9bcb3}.dz-dot{stroke:var(--dz-ink)}\n.dz-card.dark{background:#111413;border-color:#111413;color:#f4f5ef}.dz-card.dark .dz-ch p{color:#9da398}.dz-card.dark .dz-go{background:rgba(255,255,255,.12);color:#fff}\nhtml[data-theme=dark] .dz-card.dark{background:#0b100e;border-color:#2c3a33}\n.dz-stg{display:flex;flex-direction:column;gap:14px}.dz-st{display:flex;justify-content:space-between;align-items:baseline;font-size:13px;margin-bottom:6px;color:#c9cdc2}.dz-st b{color:#fff;font-size:14px;font-weight:600}.dz-st small{font-weight:400;font-size:11.5px;color:#9da398;margin-left:8px}\n.dz-bar{height:8px;border-radius:99px;background:rgba(255,255,255,.1);overflow:hidden}.dz-bar i{display:block;height:100%;border-radius:99px;background:var(--dz-lime)}.dz-bar.sm{height:6px;margin-top:7px;background:var(--dz-chip)}.dz-bar.sm i{background:var(--dz-ink)}\n.dz-conv{display:flex;align-items:baseline;gap:10px;margin-top:20px;padding-top:16px;border-top:1px solid rgba(255,255,255,.12);font-size:13px;color:#c9cdc2}.dz-conv b{font-size:24px;font-weight:700;color:var(--dz-lime);letter-spacing:-.03em}.dz-conv small{margin-left:auto;font-size:12px;color:#9da398}\n.dz-row{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid var(--dz-bd);min-width:0}.dz-ch+.dz-row{border-top:0;padding-top:0}.dz-row[role=button]{cursor:pointer;border-radius:10px}.dz-row[role=button]:hover{background:var(--dz-chip)}\n.dz-ri{width:36px;height:36px;border-radius:50%;background:var(--dz-chip);display:inline-flex;align-items:center;justify-content:center;font-size:14px;flex:none}\n.dz-rm{flex:1;min-width:0}.dz-rm b{display:block;font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dz-rm small{display:block;font-size:12px;color:var(--dz-mut);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.dz-rr{display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex:none}.dz-rr b{font-size:13px;font-weight:700}\n.dz-date{width:44px;height:44px;border-radius:12px;background:var(--dz-chip);text-align:center;flex:none;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.1}.dz-date small{font-size:10px;font-weight:600;color:var(--dz-mut);text-transform:uppercase;letter-spacing:.05em}.dz-date b{font-size:17px;font-weight:700}\n.dz-av{width:38px;height:38px;border-radius:50%;background:var(--dz-lime);color:#111312;font-size:13px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex:none}\n.dz-tag,.dz-card .dx-pill{font-size:11.5px;padding:3px 10px;border-radius:999px;font-weight:600;white-space:nowrap}.dz-tag{background:#e3f6c5;color:#2c6b0f}.dz-tag.kCall,.dz-tag.kEmail,.dz-tag.soon{background:#e3f0fd;color:#1565c0}.dz-tag.kTask{background:#fff1d6;color:#9a5b00}.dz-tag.over{background:#fde5e2;color:#b4301f}.dz-tag.today{background:#fff1d6;color:#9a5b00}\n.dz-card .dx-pill.p{background:#fff1d6;color:#9a5b00}.dz-card .dx-pill.n{background:#efe4f8;color:#7b3fa0}.dz-card .dx-pill.q{background:#e3f0fd;color:#1565c0}.dz-card .dx-pill.w{background:#e3f6c5;color:#2c6b0f}.dz-card .dx-pill.l{background:#fde5e2;color:#b4301f}\nhtml[data-theme=dark] .dz-tag,html[data-theme=dark] .dz-card .dx-pill{filter:brightness(.92)}\n.dz-empty{color:var(--dz-mut);font-size:13px;padding:10px 0}\n.dz-ai{display:flex;align-items:center;gap:16px}.dz-ai>div{flex:1;min-width:0}.dz-ai h3{margin:0 0 6px;font-size:18px;font-weight:600;letter-spacing:-.02em}.dz-ai p{margin:0;font-size:13px;line-height:1.5;color:var(--dz-mut)}.dz-bot{width:56px;height:56px;border-radius:18px;background:var(--dz-ink);color:var(--dz-lime);font-size:22px;display:flex;align-items:center;justify-content:center;flex:none}\n.dz :focus-visible{outline:2px solid var(--dz-ink);outline-offset:2px}html[data-theme=dark] .dz :focus-visible{outline-color:var(--dz-lime)}\n@media(max-width:1180px){.dz-kpis{grid-template-columns:repeat(2,1fr)}.dz-g.b{grid-template-columns:1fr 1fr}.dz-g.b>:last-child{grid-column:1/-1}}\n@media(max-width:1000px){.dz-g.a,.dz-g.c{grid-template-columns:1fr}}\n@media(max-width:720px){.dz-kpis,.dz-g.b{grid-template-columns:1fr}.dz-hr{width:100%}.dz-range{width:100%;overflow-x:auto}.dz-card{padding:16px}.dz-ai{flex-wrap:wrap}.dz-btn.lime[onclick^=dxAI]{width:100%;justify-content:center}.dz-spark{width:34%}}"; document.head.appendChild(s);
  }

  window.renderInvDash = function(){
    css();
    var R = range(), T = iso(new Date()), u = currentUser() || {};
    var stock = store.stock || [], REO = REORDER_LEVEL;
    var money = function(n){ return '<span class="dz-cu">KES</span>' + kfmt(n); };
    var value = stock.reduce(function(s, r){ return s + num(r.qty) * num(r.buyPrice); }, 0);
    var retail = stock.reduce(function(s, r){ return s + num(r.qty) * num(r.sellPrice); }, 0);
    var units = stock.reduce(function(s, r){ return s + num(r.qty); }, 0);
    var margin = value ? Math.round((retail - value) / value * 100) : 0;
    var low = stock.filter(function(r){ var q = parseFloat(r.qty); return !isNaN(q) && q <= REO; });
    var out = stock.filter(function(r){ var q = parseFloat(r.qty); return !isNaN(q) && q <= 0; });
    var wh = {}; stock.forEach(function(r){ var w = r.warehouse || 'Unassigned'; wh[w] = wh[w] || { v: 0, n: 0 }; wh[w].v += num(r.qty) * num(r.buyPrice); wh[w].n += 1; });
    var whs = Object.keys(wh).map(function(k){ return { n: k, v: wh[k].v, c: wh[k].n }; }).sort(function(a, b){ return b.v - a.v; });
    var warehouses = Math.max(whs.length, (typeof whNames === 'function' ? whNames().length : 0));

    var ev = [];
    (store.movement || []).forEach(function(m){ ev.push({ d: m.date, t: 'Transfer', title: (m.item || 'Item') + ' · ' + num(m.quantity), sub: (m.from || '—') + ' → ' + (m.to || '—') }); });
    (store.amendments || []).forEach(function(a){ ev.push({ d: a.date, t: 'Adjustment', title: (a.item || 'Item') + ' · ' + (num(a.quantity) > 0 ? '+' : '') + num(a.quantity), sub: (a.adjustmentType || 'Adjustment') + (a.warehouse ? ' · ' + a.warehouse : '') }); });
    (store.shipments || []).forEach(function(s){ ev.push({ d: s.date, t: 'Shipment', title: (s.shipmentNo || 'Shipment') + ' · ' + (s.item || ''), sub: (s.customer || '—') + (s.destination ? ' → ' + s.destination : '') }); });
    var cnt = function(a, b, t){ return ev.filter(function(x){ return (!t || x.t === t) && inR(x.d, a, b); }).length; };
    var evIn = cnt(R.s, R.e), evPrev = cnt(R.ps, R.pe);
    var vs = 'vs previous ' + (P.key === '365' ? '12 months' : R.n + ' days');
    var label = P.key === '7' ? 'over the last 7 days' : P.key === '90' ? 'over the last 90 days' : P.key === '365' ? 'over the last 12 months' : P.key === 'custom' && P.from && P.to ? 'from ' + P.from + ' to ' + P.to : 'over the last 30 days';
    var first = String(u.name || '').trim().split(/\s+/)[0] || 'there', co = u.companyName || 'your workspace';
    var hr = new Date().getHours(), greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    var dstr = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

    var kpi = function(o){
      return '<div class="dz-kpi' + (o.lime ? ' lime' : '') + '"><div class="dz-kh"><span class="dz-ic"><i class="fa-solid fa-' + o.icon + '"></i></span><span class="dz-kl">' + o.label + '</span><button class="dz-go" aria-label="Open ' + o.label + '" onclick="go(\'' + o.go + '\')"><i class="fa-solid fa-arrow-up"></i></button></div><div class="dz-kv">' + o.value + '</div><div class="dz-kf">' + o.chip + '<small>' + o.sub + '</small></div>' + (o.spark || '') + '</div>';
    };
    var kpis = '<div class="dz-kpis">' +
      kpi({ lime: 1, icon: 'sack-dollar', label: 'Stock value', go: 'stock', value: money(value), chip: '<span class="dz-chip flat"><i class="fa-solid fa-percent"></i> ' + margin + '% margin</span>', sub: 'at buying price' }) +
      kpi({ icon: 'boxes-stacked', label: 'Items in stock', go: 'stock', value: stock.length.toLocaleString('en-KE'), chip: '<span class="dz-chip flat">' + kfmt(units) + ' units</span>', sub: 'in ' + warehouses + ' warehouse' + (warehouses === 1 ? '' : 's') }) +
      kpi({ icon: 'triangle-exclamation', label: 'Low stock', go: 'stock', value: String(low.length), chip: low.length ? '<span class="dz-chip down"><i class="fa-solid fa-caret-down"></i> Reorder</span>' : '<span class="dz-chip up"><i class="fa-solid fa-check"></i> All good</span>', sub: out.length + ' out of stock (≤ ' + REO + ')' }) +
      kpi({ icon: 'arrow-right-arrow-left', label: 'Stock movements', go: 'movement', value: String(evIn), chip: chip(evIn, evPrev), sub: cnt(R.s, R.e, 'Transfer') + ' transfers · ' + cnt(R.s, R.e, 'Adjustment') + ' adjustments', spark: spark(ev, R, '#2e9e47') }) + '</div>';

    var act = card('Stock activity', '<b class="dz-big">' + evIn + '</b> movements ' + chip(evIn, evPrev) + ' <span class="dz-key"><i class="cur"></i>This period <i class="prev"></i>Previous</span>', ['movement', 'Open movements'], actChart(ev, R), 'rev');

    var wmax = Math.max.apply(null, whs.map(function(x){ return x.v; }).concat([1]));
    var health = stock.length ? Math.round((stock.length - low.length) / stock.length * 100) : 100;
    var wp = card('Stock by warehouse', warehouses + ' warehouse' + (warehouses === 1 ? '' : 's') + ' · KES ' + kfmt(value), ['stock', 'Open stock'],
      '<div class="dz-stg">' + (whs.length ? whs.slice(0, 5).map(function(x){ return '<div class="dz-sr"><div class="dz-st"><span>' + E(x.n) + '</span><b>' + x.c + '<small>KES ' + kfmt(x.v) + '</small></b></div><div class="dz-bar"><i style="width:' + (x.v ? Math.max(4, Math.round(x.v / wmax * 100)) : 0) + '%"></i></div></div>'; }).join('') : '<div class="dz-empty" style="color:#9da398">No stock yet. Add an item to see it here.</div>') + '</div>' +
      '<div class="dz-conv"><span>Healthy stock</span><b>' + health + '%</b><small>' + (stock.length - low.length) + ' of ' + stock.length + ' items</small></div>', 'dark');

    var lowRows = low.slice().sort(function(a, b){ return num(a.qty) - num(b.qty); }).slice(0, 5);
    var la = card('Low stock alerts', 'Items at or below ' + REO, ['stock', 'View stock'], lowRows.length ? lowRows.map(function(r){
      var z = num(r.qty) <= 0;
      return '<div class="dz-row" ' + rb('go(\'stock\')') + '><span class="dz-ri"><i class="fa-solid fa-box"></i></span><div class="dz-rm"><b>' + E(r.name) + '</b><small>' + E(r.warehouse || '—') + (r.sku ? ' · ' + E(r.sku) : '') + '</small></div><span class="dz-tag ' + (z ? 'over' : 'today') + '">' + (z ? 'Out of stock' : num(r.qty) + ' left') + '</span></div>';
    }).join('') : '<div class="dz-empty">Every item is above the reorder level.</div>');

    var rec = ev.slice().sort(function(a, b){ return String(b.d || '').localeCompare(String(a.d || '')); }).slice(0, 5);
    var ic = { Transfer: 'right-left', Adjustment: 'sliders', Shipment: 'truck' };
    var ra = card('Recent activity', 'Transfers, adjustments and shipments', ['movement', 'View all'], rec.length ? rec.map(function(x){
      return '<div class="dz-row"><span class="dz-ri"><i class="fa-solid fa-' + ic[x.t] + '"></i></span><div class="dz-rm"><b>' + E(x.title) + '</b><small>' + E(x.sub) + ' · ' + E(String(x.d || '').slice(0, 10)) + '</small></div><span class="dz-tag k' + (x.t === 'Shipment' ? 'Task' : x.t === 'Transfer' ? 'Call' : '') + '">' + x.t + '</span></div>';
    }).join('') : '<div class="dz-empty">No movements yet. Transfer or adjust stock to see activity.</div>');

    var top = stock.slice().sort(function(a, b){ return num(b.qty) * num(b.buyPrice) - num(a.qty) * num(a.buyPrice); }).slice(0, 5);
    var ta = card('Top items by value', 'Quantity × buying price', ['stock', 'View stock'], top.length ? top.map(function(r){
      return '<div class="dz-row" ' + rb('go(\'stock\')') + '><span class="dz-av">' + E(String(r.name || '?').trim().slice(0, 2).toUpperCase()) + '</span><div class="dz-rm"><b>' + E(r.name) + '</b><small>' + E(r.warehouse || '—') + ' · ' + num(r.qty) + ' units</small></div><div class="dz-rr"><b>KES ' + kfmt(num(r.qty) * num(r.buyPrice)) + '</b></div></div>';
    }).join('') : '<div class="dz-empty">No stock yet.</div>');

    var ops = [['bundleItems', 'cubes', 'Bundle items', (store.bundleItems || []).length], ['shipments', 'truck', 'Shipments', cnt(R.s, R.e, 'Shipment') + ' in this period'], ['priceList', 'tags', 'Price list entries', (store.priceList || []).length], ['bulkAdj', 'layer-group', 'Bulk adjustments', (store.bulkAdj || []).length]];
    var oa = card('Operations overview', 'Everything else in Inventory', null, ops.map(function(o){
      return '<div class="dz-row" ' + rb('go(\'' + o[0] + '\')') + '><span class="dz-ri"><i class="fa-solid fa-' + o[1] + '"></i></span><div class="dz-rm"><b>' + o[2] + '</b></div><div class="dz-rr"><b>' + o[3] + '</b></div></div>';
    }).join(''));
    var qa = card('Quick actions', 'Jump straight to the job', null, [['movement', 'right-left', 'Transfer stock'], ['amendments', 'sliders', 'Adjust stock'], ['shipments', 'truck', 'Add a shipment'], ['priceList', 'tags', 'Update prices']].map(function(o){
      return '<div class="dz-row" ' + rb('go(\'' + o[0] + '\')') + '><span class="dz-ri"><i class="fa-solid fa-' + o[1] + '"></i></span><div class="dz-rm"><b>' + o[2] + '</b></div><span class="dz-go"><i class="fa-solid fa-arrow-up"></i></span></div>';
    }).join(''));

    var pills = [['7', '7D'], ['30', '30D'], ['90', '90D'], ['365', '12M'], ['custom', 'Custom']].map(function(s){ return '<button class="' + (P.key === s[0] ? 'on' : '') + '" aria-pressed="' + (P.key === s[0]) + '" onclick="dzP(\'' + s[0] + '\')">' + s[1] + '</button>'; }).join('');
    var cust = P.key === 'custom' ? '<div class="dz-cust"><input type="date" id="dzFrom" aria-label="From date" value="' + P.from + '" onchange="dzC()"><span>to</span><input type="date" id="dzTo" aria-label="To date" value="' + P.to + '" onchange="dzC()"></div>' : '';
    view.innerHTML = '<div class="dz"><div class="dz-head"><div class="dz-hl"><div class="dz-eye"><i></i>' + E(dstr) + ' · ' + stock.length + ' items</div><h1>' + greet + ', <em>' + E(first) + '</em></h1><p>Here\'s how stock is moving at ' + E(co) + ' ' + label + '.</p></div>' +
      '<div class="dz-hr"><div class="dz-range" role="group" aria-label="Period">' + pills + '</div><button class="dz-btn" onclick="go(\'stock\');exportCsv()"><i class="fa-solid fa-download"></i> Export</button><button class="dz-btn lime" onclick="go(\'stock\');toggleStockForm()"><i class="fa-solid fa-plus"></i> Add item</button></div></div>' + cust + kpis +
      '<div class="dz-g a">' + act + wp + '</div><div class="dz-g b">' + la + ra + ta + '</div><div class="dz-g c">' + oa + qa + '</div></div>';
  };
  window.dzP = function(k){ P.key = k; if (k !== 'custom') { P.from = P.to = ''; } renderView(); };
  window.dzC = function(){ P.from = (document.getElementById('dzFrom') || {}).value || ''; P.to = (document.getElementById('dzTo') || {}).value || ''; if (P.from && P.to) renderView(); };
})();
