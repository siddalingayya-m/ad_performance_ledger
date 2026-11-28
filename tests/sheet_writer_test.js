// Runs the real sheet code (Sheet.js or the paste-ready Ledger.gs) against the fake Google Sheets.
var pass = 0, fail = 0, EXPECTED_LEADS_OCT = 5864;
function ok(cond, name) { if (cond) pass++; else { fail++; print('FAIL: ' + name); } }
function metaJSON(k) { var sh = tab(LEDGER.tabs.meta); for (var r = 1; r <= sh.getLastRow(); r++) if (val(sh, r, 1) === k) return JSON.parse(val(sh, r, 2)); return null; }
function tab(n) { return FakeSS.getSheetByName(n); }
function val(sh, r, c) { return sh.cell(r, c).v; }
function findRow(sh, text) { for (var r = 1; r <= sh.maxRows; r++) if (String(val(sh, r, 1)).indexOf(text) >= 0) return r; return 0; }

function loadSources(skip) {
  resetFake();
  FakeSS.insertSheet('Sheet1');
  LEDGER.sources.forEach(function (s) {
    if (skip && skip.indexOf(s) >= 0) return;
    var sh = new FakeSheet(s, asImported(readFile('data/' + s + '.csv')));
    FakeSS.sheets.push(sh);
  });
}

// 1. First run on imported CSV tabs
loadSources();
onOpen();
ok(FAKE.menu === true, 'menu added');
ledgerRefresh();
ok(FAKE.alerts.length === 0, 'no error alert on first run: ' + FAKE.alerts.join(' / '));
ok(FAKE.formatCalls < 5000, 'dates converted once per day, not per cell (' + FAKE.formatCalls + ' conversions)');
ok(FAKE.calls < 120, 'row heights set in batches (' + FAKE.calls + ' calls)');
var names = FakeSS.getSheets().map(function (s) { return s.name; });
var wantOrder = LEDGER.viewTabs.concat(LEDGER.dataTabs).map(function (k) { return LEDGER.tabs[k]; });
ok(names.slice(0, wantOrder.length).join('|') === wantOrder.join('|'), 'tab order: 6 views, then data tabs: ' + names.slice(0, 12).join(', '));
ok(names.indexOf('Sheet1') < 0, 'empty Sheet1 removed');
ok(LEDGER.dataTabs.every(function (k) { return tab(LEDGER.tabs[k]); }), 'all data tabs written');
ok(LEDGER.sources.every(function (s) { return tab(s).hidden; }), 'source tabs hidden after refresh');
ok(FakeSS.active && FakeSS.active.name === LEDGER.tabs.home, 'opens on Home');
ok(tab(LEDGER.tabs.history).getLastRow() === 1 + 14, 'demo saved copy made on the first refresh (14 rows)');

// data tabs keep dates and months as text (Sheets would otherwise turn them into dates)
var spendTab = tab(LEDGER.tabs.spend);
ok(typeof val(spendTab, 2, 1) === 'string' && val(spendTab, 2, 1) === '2024-11-01', 'data_spend dates stay YYYY-MM-DD text');
ok(val(tab(LEDGER.tabs.targetsData), 2, 1) === '2024-11', 'imported month (a date) stored as 2024-11');
ok(spendTab.getLastRow() === 44470 + 1, 'data_spend has every date x code row: ' + spendTab.getLastRow());
ok(spendTab.frozenRows === 1, 'data tab header frozen');

// 2. The Channel Report
var rep = tab(LEDGER.tabs.report), top = Layout.CONTROL_ROW;
ok(val(rep, top, 2) === 'Month' && val(rep, top + 1, 2) === 'Oct 2026' && val(rep, top + 3, 2) === 'All', 'default choice: Month, Oct 2026, All');
ok(rep.cell(top + 1, 2).validation && rep.cell(top + 1, 2).validation.list.indexOf('Sep 2026') >= 0, 'period dropdown has the month list');
ok(rep.cell(top + 1, 2).fmt === '@' && typeof val(rep, top + 1, 2) === 'string', 'period choice stays text, not a date');
var totalRow = findRow(rep, 'All channels');
ok(totalRow > 0 && Math.abs(val(rep, totalRow, 2) - 4922214) < 1, 'total spend Oct 2026 = 49,22,214');
ok(val(rep, totalRow, 3) === EXPECTED_LEADS_OCT, 'total leads Oct 2026');
ok(rep.cell(totalRow, 2).fmt === Layout.FORMATS.rupee, 'spend uses the rupee format');
ok(rep.frozenRows === top + 6 && rep.frozenCols === 1, 'header row and first column frozen');
ok(rep.cell(top + 4, 2).validation.list.length === 2 && /\(demo\)/.test(rep.cell(top + 4, 2).validation.list[1]), 'Saved on: Live + the demo copy');
ok(rep.cell(1, 1).font === LEDGER.font, 'font set');

// 3. Change a dropdown: product P1
rep.cell(top + 3, 2).v = 'P1';
onEdit({ range: rep.getRange(top + 3, 2) });
rep = tab(LEDGER.tabs.report); totalRow = findRow(rep, 'All channels');
var p1 = Core.reportModel(Ledger_ ? { asOf: '2026-10-31', firstDate: '2024-11-01', daily: Ledger_.readGrid(FakeSS, tab(LEDGER.tabs.daily)).slice(1) } : null,
  Core.defaultSettings(), { periodType: 'Month', period: 'Oct 2026', product: 'P1' });
ok(val(rep, top + 3, 2) === 'P1' && Math.abs(val(rep, totalRow, 2) - p1.rows[p1.rows.length - 1].now.spend) < 0.01, 'product P1 redraws with P1 numbers');
// period type -> Week resets the period to the latest complete week
rep.cell(top, 2).v = 'Week';
onEdit({ range: rep.getRange(top, 2) });
rep = tab(LEDGER.tabs.report);
ok(val(rep, top + 1, 2) === '19–25 Oct 2026', 'Week: period resets to the latest complete week (' + val(rep, top + 1, 2) + ')');
ok(val(rep, top + 3, 2) === 'P1', 'other choices kept');
// an edit outside the controls does nothing
var before = val(rep, totalRow, 2);
onEdit({ range: rep.getRange(totalRow, 5) });
ok(val(tab(LEDGER.tabs.report), totalRow, 2) === before, 'edit outside the white boxes ignored');

// 4. Settings: a bad value falls back with a warning line; commission change shows in the report
var set = tab(LEDGER.tabs.setup), commRow = 0, qRow = 0;
for (var r = 1; r <= 80; r++) { if (val(set, r, 2) === 'commission_pct') commRow = r; if (val(set, r, 2) === 'qualified_days') qRow = r; }
ok(commRow > 0 && qRow > 0, 'settings found on Setup & Checks');
set.cell(qRow, 3).v = 'lots';
set.cell(commRow, 3).v = 0;
ledgerRebuild();
set = tab(LEDGER.tabs.setup);
ok(findRow(set, '') >= 0 && JSON.stringify(set.cells).indexOf('is not allowed, so') >= 0, 'bad setting shows a warning line');
rep = tab(LEDGER.tabs.report); totalRow = findRow(rep, 'All channels');
var roiCol = 9;
ok(Math.abs(val(rep, totalRow, roiCol) + 1) < 1e-9, 'commission 0% -> ROI -100% (setting is read back)');
ledgerReset();
rep = tab(LEDGER.tabs.report); totalRow = findRow(rep, 'All channels');
ok(val(rep, top, 2) === 'Month' && val(rep, top + 3, 2) === 'All' && Math.abs(val(rep, totalRow, 2) - 4922214) < 1, 'reset: back to Month / All / Oct 2026');
ok(JSON.stringify(tab(LEDGER.tabs.setup).cells).indexOf('is not allowed, so') < 0, 'reset clears the bad setting');

// 5. A mapping edit on data_codes survives a refresh
var codes = tab(LEDGER.tabs.codes), cr = 0;
codes.cell(codes.getLastRow() + 1, 1).v = 'CM00417';
cr = codes.getLastRow(); codes.cell(cr, 3).v = 'Meta Leadgen';
ledgerRefresh();
var chk = metaJSON('ledger_checks').filter(function (c) { return c.check === 'Leads on unknown codes'; })[0];
ok(chk && chk.count < 18 && chk.result.indexOf('CM00417') < 0 && chk.result.indexOf('CM00852') > 0, 'mapped one old code by hand: fewer unknown leads left (' + (chk || {}).result + ')');
ok(findRow(tab(LEDGER.tabs.codes), 'CM00417') > 0, 'hand-added code kept on data_codes');

// 6. Home
var home = tab(LEDGER.tabs.home);
ok(JSON.stringify(home.cells).indexOf('#gid=') >= 0, 'home links to tabs');
ok(JSON.stringify(home.cells).indexOf('Usable, with warnings') >= 0, 'home shows the data status');
ok(JSON.stringify(home.cells).indexOf('How each number is worked out') >= 0 && JSON.stringify(home.cells).indexOf('(Commission \u2212 Spend) \u00F7 Spend') >= 0, 'home shows the formulas');
var hr = findRow(tab(LEDGER.tabs.report), 'Sub-channel');
ok(tab(LEDGER.tabs.report).cell(hr, 4).note === 'CPL = Spend \u00F7 Leads', 'hover note on the CPL header in the sheet');

// 6b. Trends: dropdowns, sparklines, stacked chart, ribbon pop-up
var tr = tab(LEDGER.tabs.trends);
ok(val(tr, top, 2) === 'CPL' && val(tr, top + 1, 2) === 'Week', 'Trends default: CPL by week');
ok(JSON.stringify(tr.cells).indexOf('=SPARKLINE({') >= 0, 'Trends: sparkline formulas');
ok(tr.getCharts().length === 1 && tr.getCharts()[0].type === 'area' && tr.getCharts()[0].options.isStacked === 'percent', 'Trends: one 100% stacked area chart');
var chartRange = tr.getCharts()[0].ranges[1], firstMixHead = val(tr, chartRange.r, chartRange.c);
ok(LEDGER.subChannels.some(function (s) { return s.name === firstMixHead; }), 'stacked chart reads the mix table (' + firstMixHead + ')');
tr.cell(top, 2).v = 'ROI';
onEdit({ range: tr.getRange(top, 2) });
tr = tab(LEDGER.tabs.trends);
ok(val(tr, top, 2) === 'ROI' && tr.getCharts().length === 1, 'Trends redraws on a dropdown change; chart replaced, not added');
ledgerRibbon();
ok(FAKE.dialog && FAKE.dialog.html.indexOf('<svg') > 0 && /leads/.test(FAKE.dialog.title), 'ribbon opens in a pop-up');
tr.cell(top + 3, 2).v = 'Spend';
onEdit({ range: tr.getRange(top + 3, 2) });
ledgerRibbon();
ok(/spend/.test(FAKE.dialog.title) && FAKE.dialog.html.indexOf('₹') > 0, 'ribbon follows the "Mix chart shows" choice');

// 6c. Month Targets: pick day 20, then a new month resets the day
var tg = tab(LEDGER.tabs.targets);
ok(val(tg, top, 2) === 'Oct 2026' && val(tg, top + 1, 2) === '31', 'Targets default: Oct 2026, day 31');
ok(tg.getCharts().length === 2, 'Targets: two line charts');
tg.cell(top + 1, 2).v = '20';
onEdit({ range: tg.getRange(top + 1, 2) });
tg = tab(LEDGER.tabs.targets);
ok(val(tg, top + 1, 2) === '20' && JSON.stringify(tg.cells).indexOf('To land on plan from here') >= 0, 'day 20: shows what is needed for the rest of the month');
tg.cell(top, 2).v = 'Sep 2026';
onEdit({ range: tg.getRange(top, 2) });
tg = tab(LEDGER.tabs.targets);
ok(val(tg, top, 2) === 'Sep 2026' && val(tg, top + 1, 2) === '30', 'new month: day resets to its last day');

// 6d. Leadership Summary
var su = tab(LEDGER.tabs.summary);
ok(val(su, top, 2) === 'Weekly' && JSON.stringify(su.cells).indexOf('Headlines') >= 0, 'Summary default: weekly with headlines');
su.cell(top, 2).v = 'Monthly';
onEdit({ range: su.getRange(top, 2) });
su = tab(LEDGER.tabs.summary);
ok(val(su, top, 2) === 'Monthly' && JSON.stringify(su.cells).indexOf('Latest final ROI (Sep 2026)') >= 0, 'Summary monthly: ROI headline from Sep 2026');

// 6e. Save a copy, then open it from Saved on
rep = tab(LEDGER.tabs.report);
rep.cell(top + 3, 2).v = 'P2';
onEdit({ range: rep.getRange(top + 3, 2) });
ledgerSaveCopy();
rep = tab(LEDGER.tabs.report);
var savedList = rep.cell(top + 4, 2).validation.list;
ok(savedList.length === 3 && /Oct 2026 · P2/.test(savedList[1]), 'new saved copy listed first after Live: ' + savedList[1]);
rep.cell(top + 4, 2).v = savedList[2];
onEdit({ range: rep.getRange(top + 4, 2) });
rep = tab(LEDGER.tabs.report);
ok(/Saved copy from/.test(val(rep, 2, 1)) && val(rep, top + 1, 2) === 'Oct 2026 (so far)', 'demo copy opens: Oct 2026 as it stood mid-month');
rep.cell(top + 3, 2).v = 'All';
onEdit({ range: rep.getRange(top + 3, 2) });
ok(val(tab(LEDGER.tabs.report), top + 4, 2) === 'Live', 'changing another box goes back to Live');
ok(tab(LEDGER.tabs.history).getLastRow() === 1 + 28, 'saved copies kept in ' + LEDGER.tabs.history);
ok(tab(LEDGER.tabs.meta).hidden && metaJSON('ledger_meta').asOf === '2026-10-31' && JSON.stringify(metaJSON('ledger_checks')).length < 50000, 'facts kept on the hidden data_meta tab (fits one cell)');
// a copy of the sheet has no script storage, only tabs: views still work from the tabs alone
FAKE.props = {};
rep = tab(LEDGER.tabs.report);
rep.cell(top + 3, 2).v = 'P1';
onEdit({ range: rep.getRange(top + 3, 2) });
ok(val(tab(LEDGER.tabs.report), top + 3, 2) === 'P1' && findRow(tab(LEDGER.tabs.report), 'All channels') > 0, 'works in a copy (no script storage needed)');

// 6f. Setup & Checks
var st0 = tab(LEDGER.tabs.setup);
ok(findRow(st0, 'Data checks') > 0 && JSON.stringify(st0.cells).indexOf('"Warn"') >= 0, 'Setup & Checks shows the checklist');

// 7. Missing sources: clear message, nothing broken
loadSources(['leads']);
ledgerRefresh();
ok(FAKE.alerts.length === 1 && /leads/.test(FAKE.alerts[0]), 'missing leads tab -> clear alert');
ok(!tab(LEDGER.tabs.report), 'nothing drawn without data');

// 8. Data link: read the CSVs from a web folder when there are no source tabs
resetFake();
FakeSS.insertSheet('Sheet1');
Ledger_.drawPage(FakeSS, Layout.setupPage(Core.defaultSettings(), []));
var st = tab(LEDGER.tabs.setup);
for (var r2 = 1; r2 <= 40; r2++) if (val(st, r2, 2) === 'data_link') st.cell(r2, 3).v = 'https://example.test/data/';
LEDGER.sources.forEach(function (s) { FAKE.urls['https://example.test/data/' + s + '.csv'] = readFile('data/' + s + '.csv'); });
ledgerRefresh();
ok(FAKE.fetched.length === LEDGER.sources.length && FAKE.alerts.length === 0, 'all sources fetched from the data link');
totalRow = findRow(tab(LEDGER.tabs.report), 'All channels');
ok(Math.abs(val(tab(LEDGER.tabs.report), totalRow, 2) - 4922214) < 1, 'same numbers from the data link');

// 9. A slow first run stops safely before Google's 6-minute limit; Rebuild views finishes the job
loadSources();
var realNow = Date.now;
Date.now = function () { return realNow() + 300000; };   // pretend 5 minutes have gone by
ledgerRefresh();
Date.now = realNow;
ok(FAKE.alerts.length === 1 && /Rebuild views/.test(FAKE.alerts[0]), 'late run: clear message to run Rebuild views');
ok(tab(LEDGER.tabs.daily) && !tab(LEDGER.tabs.report), 'late run: data written, views not yet drawn');
ledgerRebuild();
var rep9 = tab(LEDGER.tabs.report), tot9 = findRow(rep9, 'All channels');
ok(tot9 > 0 && Math.abs(val(rep9, tot9, 2) - 4922214) < 1, 'Rebuild views draws every tab after a late run');
ok(tab(LEDGER.tabs.history) && tab(LEDGER.tabs.history).getLastRow() === 15, 'Rebuild views also adds the demo saved copy');

print('sheet writer tests: ' + pass + ' passed, ' + fail + ' failed');
