// Run by build.rb with jsc: builds the ledger from data/*.csv using core.js and prints what the preview needs,
// including the same demo saved copy the sheet makes on its first refresh (the report as it stood 16 days earlier).
var src = {};
LEDGER.sources.forEach(function (s) { src[s] = Core.parseCSV(readFile('data/' + s + '.csv')); });
var S = Core.defaultSettings();
var L = Core.buildLedger(src, S);
var then = Core.addDays(L.asOf, -16), S2 = Core.defaultSettings();
S2.asOf = then;
var old = Core.buildLedger(src, S2);
var p = Core.periodList('Month', old.asOf, old.firstDate)[0];
var saved = Core.snapshotRows(Core.reportModel(old, S2, { periodType: 'Month', period: p.label, product: 'All' }), Core.nice(then) + ' (demo)')
  .map(function (r) { return r.map(String); });
print(JSON.stringify({ asOf: L.asOf, firstDate: L.firstDate, latestDataDate: L.latestDataDate, daily: L.daily, targets: L.targets, checks: L.checks, saved: saved }));
