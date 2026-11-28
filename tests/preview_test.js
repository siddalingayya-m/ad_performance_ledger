// Runs the scripts exactly as they sit inside preview/standalone.html, with a tiny stand-in for the browser page,
// then clicks through the tabs and dropdowns. Catches code that breaks when bundled into the page.
var pass = 0, fail = 0;
function ok(cond, name) { if (cond) pass++; else { fail++; print('FAIL: ' + name); } }

function El(id) {
  this.id = id; this.innerHTML = ''; this.textContent = ''; this.style = {}; this.dataset = {}; this.handlers = {};
  var cls = {}; this.classList = { add: function (c) { cls[c] = 1; }, remove: function (c) { delete cls[c]; }, toggle: function (c, on) { if (on) cls[c] = 1; else delete cls[c]; } };
}
El.prototype.addEventListener = function (ev, fn) { this.handlers[ev] = fn; };
// Pull the controls out of the drawn HTML so the test can "use" them
El.prototype.querySelectorAll = function (sel) {
  var out = [], re, m, html = this.innerHTML;
  if (sel === 'select') {
    re = /<select data-key="([^"]+)">([\s\S]*?)<\/select>/g;
    while ((m = re.exec(html))) { var e = new El(); e.dataset.key = m[1]; e.options = (m[2].match(/<option[^>]*>[^<]*/g) || []).map(function (o) { return o.replace(/<option[^>]*>/, ''); }); out.push(e); }
  } else if (/data-tab/.test(sel)) {
    re = /data-tab="([^"]+)"/g;
    while ((m = re.exec(html))) { var t = new El(); t.dataset.tab = m[1].replace(/&amp;/g, '&'); out.push(t); }
  }
  this.found = this.found || {}; this.found[sel] = out;
  return out;
};
var els = {};
var document = {
  getElementById: function (id) { return els[id] || (els[id] = new El(id)); },
  addEventListener: function () {}
};
var window = {};
function setTimeout() { return 1; }
function clearTimeout() {}

var page = readFile('preview/standalone.html');
var scripts = [], re = /<script>\n([\s\S]*?)\n<\/script>/g, m;
while ((m = re.exec(page))) scripts.push(m[1]);
ok(scripts.length === 5, 'five inline scripts in the page (' + scripts.length + ')');
ok(page.indexOf('<script src=') < 0, 'no script left as an outside file');
var sheetId = '1GhHztFcHkkEoO9-eCVmGki9FmUkiQxr6zmueykseS5w';
ok(page.indexOf('/d/' + sheetId + '/edit?usp=sharing" target="_blank"') > 0, 'top bar: Open the demo sheet link');
ok(page.indexOf('/d/' + sheetId + '/copy" target="_blank"') > 0, 'top bar: Make your own copy link');
ok(page.indexOf('href="https://github.com/siddalingayya-m/ad_performance_ledger"') > 0, 'top bar: Code on GitHub link');
ok((page.match(/rel="noopener"/g) || []).length >= 3, 'top bar links open safely in a new tab');

try {
  scripts.forEach(function (s) { (0, eval)(s); });
  ok(true, 'every script in the page loads');
} catch (e) { ok(false, 'page scripts load: ' + e); }

var wrap = els.wrap, tabs = els.tabs;
ok(wrap && wrap.innerHTML.indexOf('All channels') > 0, 'Channel Report drawn on open');
ok(wrap.innerHTML.indexOf('₹49,22,214') > 0, 'Oct 2026 total spend shown as ₹49,22,214');
ok(tabs.innerHTML.indexOf(LEDGER.tabs.home) > 0 && tabs.innerHTML.indexOf(LEDGER.tabs.codes) > 0, 'tab bar drawn');

// use the dropdowns the page itself wired up (the page re-wires them after every redraw)
function control(key) { return (wrap.found.select || []).filter(function (s) { return s.dataset.key === key; })[0]; }
ok((wrap.found.select || []).length === 5, 'five dropdowns on the Channel Report');
var c = control('product');
ok(c && typeof c.handlers.change === 'function', 'dropdown has a change handler');
c.value = 'P1'; c.handlers.change();
ok(/<option selected>P1</.test(wrap.innerHTML), 'P1 selected after change');
c = control('periodType');
c.value = 'Week'; c.handlers.change();
ok(/<option selected>19–25 Oct 2026</.test(wrap.innerHTML), 'Week shows the latest complete week');
ok(/<option selected>P1</.test(wrap.innerHTML), 'product choice kept');

// tabs: Home and Settings open
['home', 'setup', 'trends', 'targets', 'summary', 'report'].forEach(function (k) {
  var btn = (tabs.found['button[data-tab]'] || []).filter(function (b) { return b.dataset.tab === LEDGER.tabs[k]; })[0];
  ok(btn && typeof btn.handlers.click === 'function', k + ' tab clickable');
  if (btn) btn.handlers.click();
  ok(k !== 'home' || wrap.innerHTML.indexOf('Data status') > 0, 'Home drawn');
  ok(k !== 'setup' || (wrap.innerHTML.indexOf('Commission') > 0 && wrap.innerHTML.indexOf('Data checks') > 0), 'Setup & Checks drawn');
  ok(k !== 'trends' || (wrap.innerHTML.indexOf('Channel ribbon') > 0 && wrap.innerHTML.indexOf('<svg') > 0), 'Trends drawn with the ribbon');
  ok(k !== 'targets' || wrap.innerHTML.indexOf('Running spend vs running budget') > 0, 'Month Targets drawn with its charts');
  ok(k !== 'summary' || wrap.innerHTML.indexOf('Headlines') > 0, 'Leadership Summary drawn');
});

// phone width: narrower frozen name column and slimmer row numbers; laptop unchanged
function tabBtn(k) { return (tabs.found['button[data-tab]'] || []).filter(function (b) { return b.dataset.tab === LEDGER.tabs[k]; })[0]; }
var RW = Layout.REPORT_COLS.map(function (c) { return c.width; });
var sumW = RW.reduce(function (a, w) { return a + w; }, 0);
var phoneTotal = 26 + 118 + sumW - RW[0], laptopTotal = 38 + sumW;
window.innerWidth = 375; tabBtn('report').handlers.click();
ok(wrap.innerHTML.indexOf('<table class="grid phone" style="width:' + phoneTotal + 'px"><colgroup><col style="width:26px"><col style="width:118px">') === 0, 'phone: name column 118px, row numbers 26px');
ok(/class="frzc[^"]*" style="[^"]*left:26px/.test(wrap.innerHTML), 'phone: frozen column sits right after the row numbers');
ok((wrap.innerHTML.match(/₹[0-9,]+/g) || []).length > 20, 'phone: numbers still drawn');
tabBtn('home').handlers.click();
ok(wrap.innerHTML.indexOf('<col style="width:26px"><col style="width:190px">') > 0, 'phone: Home (no frozen column) keeps its widths');
window.innerWidth = 1280; tabBtn('report').handlers.click();
ok(wrap.innerHTML.indexOf('<table class="grid" style="width:' + laptopTotal + 'px"><colgroup><col style="width:38px"><col style="width:' + RW[0] + 'px">') === 0, 'laptop: original widths, exact table width');
delete window.innerWidth;

// menu: save a copy, then open it
var drop = els.ledgerDrop;
ok(typeof drop.handlers.click === 'function', 'Ledger menu works');
drop.handlers.click({ target: { dataset: { act: 'save' } } });
var sv = (wrap.found.select || []).filter(function (s) { return s.dataset.key === 'saved'; })[0];
ok(sv && /<select data-key="saved">(<option[^>]*>[^<]*<\/option>){3}<\/select>/.test(wrap.innerHTML), 'saved copy added to Saved on');
sv.value = '15 Oct 2026 (demo) · Oct 2026 (so far) · All'; sv.handlers.change();
ok(wrap.innerHTML.indexOf('Saved copy from 15 Oct 2026 (demo)') > 0, 'demo saved copy opens');
drop.handlers.click({ target: { dataset: { act: 'ribbon' } } });
ok(wrap.innerHTML.indexOf('Channel ribbon') > 0, 'menu: Channel ribbon opens Trends');

print('preview page tests: ' + pass + ' passed, ' + fail + ' failed');
