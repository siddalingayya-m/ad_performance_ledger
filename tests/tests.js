// Logic tests. EXPECTED comes from build.rb, which adds up the CSVs in Ruby without any of this logic.
var pass = 0, fail = 0;
function ok(cond, name) { if (cond) pass++; else { fail++; print('FAIL: ' + name); } }
function near(a, b, name, tol) { ok(Math.abs((a || 0) - (b || 0)) <= (tol || 0.5), name + ' (got ' + a + ', expected ' + b + ')'); }

var src = {};
LEDGER.sources.forEach(function (s) { src[s] = Core.parseCSV(readFile('data/' + s + '.csv')); });
var S = Core.defaultSettings();
var L = Core.buildLedger(src, S);

// --- basics
ok(L.asOf === '2026-10-31', 'as-of = latest data date');
ok(L.firstDate === '2024-11-01', 'first date');
var leadSum = 0; L.leads.forEach(function (r) { leadSum += r[5]; });
ok(leadSum === EXPECTED.totalLeads, 'never drop a lead: ' + leadSum + ' vs ' + EXPECTED.totalLeads);
var spendSum = 0; L.spend.forEach(function (r) { spendSum += r[5]; });
near(spendSum, EXPECTED.totalSpend, 'all spend kept', 1);
var cubeLeads = 0, cubeSpend = 0; L.daily.forEach(function (r) { cubeLeads += r[7]; cubeSpend += r[4]; });
ok(cubeLeads === EXPECTED.totalLeads, 'daily cube keeps every lead');
near(cubeSpend, EXPECTED.totalSpend, 'daily cube keeps all spend', 1);

// --- every report row against the Ruby sums
function check(periodType, period, product, key) {
  var m = Core.reportModel(L, S, { periodType: periodType, period: period, compareTo: 'Previous period', product: product });
  ok(m.period.label === period, 'period picked: ' + period + ' -> ' + m.period.label);
  var exp = EXPECTED[key + '|' + product], grand = { spend: 0, leads: 0, qualified: 0, sales: 0, saleAmount: 0 };
  m.rows.forEach(function (r) {
    if (r.kind !== 'sub' && r.kind !== 'unmapped') return;
    var e = exp[r.name] || {};
    var label = key + ' ' + product + ' ' + r.name;
    near(r.now.spend, e.spend, label + ' spend');
    ok((r.now.leads || 0) === (e.leads || 0), label + ' leads ' + r.now.leads + ' vs ' + e.leads);
    ok((r.now.qualified || 0) === (e.qualified || 0), label + ' qualified');
    ok((r.now.sales || 0) === (e.sales || 0), label + ' sales');
    near(r.now.commission, (e.saleAmount || 0) * 0.3, label + ' commission');
    if (e.leads) near(r.now.cpl, e.spend / e.leads, label + ' CPL', 0.01);
    if (e.spend) near(r.now.roi, ((e.saleAmount || 0) * 0.3 - e.spend) / e.spend, label + ' ROI', 1e-9);
    ['spend', 'leads', 'qualified', 'sales', 'saleAmount'].forEach(function (k) { grand[k] += e[k] || 0; });
  });
  var tot = m.rows[m.rows.length - 1];
  ok(tot.kind === 'total', 'last row is the total');
  near(tot.now.spend, grand.spend, key + ' ' + product + ' total spend', 1);
  ok(tot.now.leads === grand.leads, key + ' ' + product + ' total leads');
  near(tot.now.cpl, grand.spend / grand.leads, key + ' ' + product + ' total CPL = total / total', 0.01);
  near(tot.now.qualifiedPct, grand.qualified / grand.leads, key + ' ' + product + ' total qualified %', 1e-9);
  // platform subtotal = sum of its sub-channels
  LEDGER.platforms.forEach(function (pl) {
    var p = m.rows.filter(function (r) { return r.kind === 'platform' && r.name === pl; })[0], s = 0, l = 0;
    m.rows.forEach(function (r) { if (r.kind === 'sub' && r.platform === pl) { s += r.now.spend || 0; l += r.now.leads || 0; } });
    near(p.now.spend, s, key + ' ' + pl + ' subtotal spend', 0.01);
    ok((p.now.leads || 0) === l, key + ' ' + pl + ' subtotal leads');
  });
  return m;
}
var oct = check('Month', 'Oct 2026', 'All', 'oct2026');
check('Month', 'Oct 2026', 'P1', 'oct2026');
check('Month', 'Oct 2026', 'P2', 'oct2026');
check('Month', 'Sep 2026', 'All', 'sep2026');
check('Month', 'Oct 2025', 'P1', 'oct2025');
check('Week', '19–25 Oct 2026', 'All', 'week19oct');
check('Week', '19–25 Oct 2026', 'P2', 'week19oct');
check('Day', '15 Oct 2026', 'All', 'day15oct');
near(oct.rows[oct.rows.length - 1].now.spend, 4922214, 'Oct 2026 spend matches the data check report (49,22,214)', 1);

// P1 + P2 = All
var a = Core.reportModel(L, S, { periodType: 'Month', period: 'Oct 2026', product: 'All' });
var p1 = Core.reportModel(L, S, { periodType: 'Month', period: 'Oct 2026', product: 'P1' });
var p2 = Core.reportModel(L, S, { periodType: 'Month', period: 'Oct 2026', product: 'P2' });
var last = function (m) { return m.rows[m.rows.length - 1].now; };
near(last(p1).spend + last(p2).spend, last(a).spend, 'P1 + P2 spend = All', 1);
ok(last(p1).leads + last(p2).leads === last(a).leads, 'P1 + P2 leads = All');

// --- comparison and change
ok(oct.compare.label === 'Sep 2026', 'previous month is Sep 2026');
var octSep = EXPECTED['sep2026|All'], octE = EXPECTED['oct2026|All'];
var gb = oct.rows.filter(function (r) { return r.name === 'Google Brand'; })[0];
near(gb.cplChange, (octE['Google Brand'].spend / octE['Google Brand'].leads) / (octSep['Google Brand'].spend / octSep['Google Brand'].leads) - 1, 'Google Brand CPL change', 1e-9);
var ly = Core.reportModel(L, S, { periodType: 'Month', period: 'Oct 2026', compareTo: 'Same period last year', product: 'All' });
ok(ly.compare.label === 'Oct 2025', 'same month last year');
var first = Core.reportModel(L, S, { periodType: 'Month', period: 'Nov 2024', compareTo: 'Previous period', product: 'All' });
ok(first.hasCompare === false && first.rows.every(function (r) { return r.cplChange === null; }), 'first month: nothing to compare, change blank');
var wk = Core.reportModel(L, S, { periodType: 'Week', period: '19–25 Oct 2026', compareTo: 'Same period last year' });
ok(wk.compare.start === '2025-10-20' && wk.compare.end === '2025-10-26', 'week last year = 52 weeks back, same weekdays');

// --- periods
var weeks = Core.periodList('Week', L.asOf, L.firstDate);
ok(weeks[0].label === '26 Oct – 1 Nov 2026 (so far)' && !weeks[0].complete, 'current week is marked "so far"');
ok(weeks.every(function (w) { return Core.addDays(w.start, 0) === Core.mondayOf(w.start); }), 'weeks start on Monday');
var months = Core.periodList('Month', L.asOf, L.firstDate);
ok(months.length === 24 && months[0].label === 'Oct 2026' && months[23].label === 'Nov 2024', '24 months, newest first');
ok(Core.periodList('Day', L.asOf, L.firstDate).length === LEDGER.dayListLength, 'day list length');
var def = Core.reportModel(L, S, {});
ok(def.periodType === 'Month' && def.period.label === 'Oct 2026' && def.product === 'All', 'default = latest complete month, all products');
var wkDef = Core.reportModel(L, S, { periodType: 'Week' });
ok(wkDef.period.label === '19–25 Oct 2026', 'week default = latest complete week');
var bad = Core.reportModel(L, S, { periodType: 'Month', period: 'Feb 2030' });
ok(bad.period.label === 'Oct 2026' && bad.notes.length === 1, 'unknown period falls back with a note');
var soFar = Core.reportModel(L, S, { periodType: 'Week', period: '26 Oct – 1 Nov 2026 (so far)' });
ok(soFar.compare.end === '2026-10-24' && /same days/.test(soFar.compare.label), 'part week compared with the same number of days');

// --- maturity
ok(oct.maturing.qualified && oct.maturing.sales && oct.maturing.qualifiedFinalOn === '2026-11-07' && oct.maturing.salesFinalOn === '2026-11-30', 'Oct 2026 maturing (qualified to 7 Nov, sales to 30 Nov)');
var sep = Core.reportModel(L, S, { periodType: 'Month', period: 'Sep 2026' });
ok(!sep.maturing.qualified && !sep.maturing.sales, 'Sep 2026: all final (30 Sep + 30 days = 30 Oct)');
var aug = Core.reportModel(L, S, { periodType: 'Month', period: 'Aug 2026' });
ok(!aug.maturing.qualified && !aug.maturing.sales, 'Aug 2026: all final');
var wk19 = Core.reportModel(L, S, { periodType: 'Week', period: '19–25 Oct 2026' });
ok(wk19.maturing.qualified && wk19.maturing.sales, 'week of 19 Oct: still maturing (25 Oct + 7 = 1 Nov)');
var wk12 = Core.reportModel(L, S, { periodType: 'Week', period: '12–18 Oct 2026' });
ok(!wk12.maturing.qualified, 'week of 12 Oct: qualified final (18 Oct + 7 = 25 Oct)');

// --- unmapped and data health
var un = oct.rows.filter(function (r) { return r.kind === 'unmapped'; })[0];
ok(un && (un.now.leads || 0) === (octE['Unmapped codes'] ? octE['Unmapped codes'].leads : 0), 'unmapped leads shown, not dropped');
ok(L.facts.unmappedLeads === 18 && Object.keys(L.facts.unmappedLeadCodes).length === 3, '18 leads on 3 unknown codes');
var h = Core.health(L);
ok(h.status === 'Warn' && h.items.length === 3, 'health: 3 warnings (YouTube paused twice, unknown codes): ' + h.items.map(function (i) { return i.text; }).join(' / '));
ok(L.checks.filter(function (c) { return c.status === 'Fail'; }).length === 0 && L.checks.length === 22, '22 checks, none failing');
ok(L.checks.some(function (c) { return c.check === 'Leads on unknown codes' && c.count === 18; }), 'unknown-code check counts 18 leads');

// --- replace, never add twice: a repeated spend row
var dup = { dim_tracking_codes: [['tracking_code', 'platform', 'sub_channel', 'product'], ['CM1', 'Google', 'Google Brand', 'P1']],
  search_daily: [['date', 'platform', 'tracking_code', 'spend'], ['2026-10-01', 'Google', 'CM1', '100'], ['2026-10-01', 'Google', 'CM1', '100'], ['2026-10-02', 'Google', 'CM1', '₹1,250.50']],
  leads: [['lead_date', 'tracking_code', 'product', 'qualified_after_days', 'sale_after_days', 'sale_amount'],
    ['2026-10-01', 'CM1', 'P1', '0', '1', '40000'], ['2026-10-02', 'CM9', 'P2', '', '', ''], ['2026-10-02', 'CM1', 'P1', '5', '', '']] };
var D = Core.buildLedger(dup, S);
ok(D.facts.duplicateSpendRows === 1 && D.spend.length === 2, 'repeated spend row kept once');
near(D.spend[1][5], 1250.5, 'cost text "₹1,250.50" read as a number', 0.001);
ok(D.asOf === '2026-10-02', 'as-of from tiny data');
var dl = 0; D.leads.forEach(function (r) { dl += r[5]; }); ok(dl === 3, 'lead with unknown code and no cost kept');
var q = D.leads.filter(function (r) { return r[0] === '2026-10-02' && r[1] === 'CM1'; })[0];
ok(q[6] === 0, 'qualified after 5 days not counted yet (as of 2 Oct)');
ok(D.facts.leadsWithoutSpend === 1, 'lead without spend counted for the check');
// mapping override from the data_codes tab
dup.overrides = { CM9: 'Meta Leadgen' };
var D2 = Core.buildLedger(dup, S);
ok(D2.facts.unmappedLeads === 0 && D2.codes.some(function (r) { return r[0] === 'CM9' && r[2] === 'Meta Leadgen' && r[1] === 'Meta'; }), 'an edited mapping is used');

// --- settings
var s1 = Core.readSettings([['qualified_days', '', 'abc'], ['sales_days', '', 45], ['commission_pct', '', '25'], ['as_of', '', '2026-10-15']]);
ok(s1.qualified_days === 7 && s1.warnings.length === 1, 'bad setting falls back with a warning');
ok(s1.sales_days === 45 && s1.commission_pct === 25 && s1.asOf === '2026-10-15', 'good settings read');
var s2 = Core.readSettings([['cpl_green_below', '', 3000], ['cpl_red_above', '', 2000]]);
ok(s2.cpl_green_below === 1500 && s2.warnings.length === 1, 'red below green falls back');
var L15 = Core.buildLedger(src, s1);
ok(L15.asOf === '2026-10-15' && L15.facts.leadsAfterAsOf > 0, 'custom as-of date leaves later leads out');
ok(Core.cplBand(1499, S) === 'good' && Core.cplBand(1500, S) === 'warn' && Core.cplBand(2500, S) === 'warn' && Core.cplBand(2501, S) === 'bad', 'CPL bands');

// --- layout
var page = Layout.channelReport(oct, S, 'test');
ok(page.rows[page.headerRow - 1][0].v === 'Sub-channel', 'header row in place');
ok(page.controls.length === 5 && page.controls[1].list.indexOf('Oct 2026') >= 0 && page.controls[4].list[0] === 'Live', 'five dropdowns (incl. Saved on), period list has Oct 2026');
ok(page.rows.every(function (r) { return r.length === page.widths.length; }), 'every row has every column');
var hdr = page.rows[page.headerRow - 1].map(function (c) { return c.v; });
ok(hdr[8] === '⏳ ROI' && hdr[3] === 'CPL', 'maturing columns carry the hourglass, CPL does not');
var gbRow = page.rows.filter(function (r) { return r[0].v === ' Google Brand'; })[0];
ok(gbRow[3].s.bg === LEDGER.colors.good, 'Google Brand CPL is green');
ok(gbRow[8].s.color === LEDGER.colors.muted, 'maturing ROI is grey');
ok(Layout.fmtValue(4922214, 'rupee') === '₹49,22,214' && Layout.fmtValue(999, 'int') === '999' && Layout.fmtValue(123456, 'int') === '1,23,456', 'Indian grouping');
ok(Layout.fmtValue(-0.3689, 'pct1') === '-36.9%' && Layout.fmtValue(null, 'rupee') === '', 'percent and blank');
var home = Layout.home(L, h, 'test', S);
var introCells = home.rows.filter(function (r) { return /^(• |\d\. )/.test(String(r[0].v)); }).map(function (r) { return r[0]; });
ok(introCells.length === 6 && introCells.every(function (c) { return !c.s.wrap; }), 'Home: intro lines run on one line (no wrap in the narrow column A)');
ok(home.rows.filter(function (r) { return /^(• |\d\. )/.test(String(r[0].v)); }).every(function (r) { return r[1].v === '' && r[2].v === ''; }), 'Home: cells to the right of intro lines are empty, so the text can run across');
var sepE = EXPECTED['sep2026|All'], sepT = { spend: 0, leads: 0, qualified: 0, sales: 0, saleAmount: 0 };
Object.keys(sepE).forEach(function (k) { for (var q in sepT) sepT[q] += sepE[k][q] || 0; });
var homeText = home.rows.map(function (r) { return r.map(function (c) { return String(c.v); }).join(' | '); });
function homeLine(metric) { return homeText.filter(function (t) { return t.indexOf(metric + ' | ') === 0; })[0] || ''; }
ok(homeText.some(function (t) { return /Example column: Sep 2026/.test(t); }), 'formula examples use Sep 2026 (latest fully final month)');
ok(homeLine('CPL (cost per lead)').indexOf('Spend ÷ Leads | ₹' + Layout.fmtIN(sepT.spend) + ' ÷ ' + Layout.fmtIN(sepT.leads) + ' = ₹' + Layout.fmtIN(sepT.spend / sepT.leads)) > 0, 'CPL formula + example: ' + homeLine('CPL (cost per lead)'));
ok(homeLine('CPQL (cost per qualified lead)').indexOf('= ₹' + Layout.fmtIN(sepT.spend / sepT.qualified)) > 0, 'CPQL example');
ok(homeLine('Conversion % (CVR)').indexOf('= ' + (sepT.sales / sepT.leads * 100).toFixed(2) + '%') > 0, 'CVR example');
var roiE = (sepT.saleAmount * 0.3 - sepT.spend) / sepT.spend;
ok(homeLine('ROI').indexOf('= ' + (roiE >= 0 ? '+' : '') + (roiE * 100).toFixed(1) + '%') > 0, 'ROI example: ' + homeLine('ROI'));
ok(homeLine('Commission (revenue)').indexOf('× 30% = ₹' + Layout.fmtIN(sepT.saleAmount * 0.3)) > 0, 'commission example');
ok(page.rows[page.headerRow - 1][3].note === 'CPL = Spend ÷ Leads' && page.rows[page.headerRow - 1][8].note.indexOf('ROI') === 0, 'report headers carry formula notes');
ok(home.links.length === 6, 'home links to the 5 other tabs + checks');
var sp = Layout.setupPage(S, L.checks);
ok(Core.readSettings(sp.rows.map(function (r) { return r.map(function (c) { return c.v; }); })).warnings.length === 0, 'settings page reads back cleanly');
var allText = JSON.stringify([page, home, sp]);
ok(!new RegExp('\\b' + String.fromCharCode(77, 73, 83) + '\\b').test(allText), 'no old work-tool word anywhere');

// --- Trends
var tw = Core.trendsModel(L, S, { metric: 'CPL', grain: 'Week', product: 'All', ribbon: 'Leads' });
ok(tw.periods.length === 12 && tw.periods[11].label === '19–25 Oct 2026', '12 complete weeks, ending 19–25 Oct');
var e19 = EXPECTED['week19oct|All'];
var gbT = tw.rows.filter(function (r) { return r.name === 'Google Brand'; })[0];
near(gbT.values[11], e19['Google Brand'].spend / e19['Google Brand'].leads, 'Trends: Google Brand CPL week of 19 Oct', 0.01);
ok(tw.rows[tw.rows.length - 1].name === 'All channels' && tw.lowerBetter, 'Trends: total row, CPL lower is better');
var ytRow = tw.rows.filter(function (r) { return r.name === 'Google YouTube'; })[0];
ok(ytRow.values.every(function (v) { return v === null; }), 'no leads -> blank CPL, not 0');
var rl = tw.ribbon.series.filter(function (x) { return x.name === 'Meta Leadgen'; })[0];
ok(rl && rl.values[5] === e19['Meta Leadgen'].leads, 'ribbon: Meta Leadgen leads week of 19 Oct');
ok(tw.ribbon.periods.length === 6 && tw.ribbon.series.every(function (x) { return x.values.some(function (v) { return v > 0; }); }), 'ribbon: 6 weeks, empty channels left out');
var tq = Core.trendsModel(L, S, { metric: 'ROI', grain: 'Month' });
ok(tq.periods.length === 13 && tq.waiting[12] && !tq.waiting[11], 'monthly ROI: Oct maturing, Sep final');
var octTot = EXPECTED['oct2026|All'], gTot = { spend: 0, leads: 0, saleAmount: 0 };
Object.keys(octTot).forEach(function (k) { gTot.spend += octTot[k].spend || 0; gTot.leads += octTot[k].leads || 0; gTot.saleAmount += octTot[k].saleAmount || 0; });
near(tq.rows[tq.rows.length - 1].values[12], (gTot.saleAmount * 0.3 - gTot.spend) / gTot.spend, 'Trends ROI total Oct 2026', 1e-9);
var tsp = Core.trendsModel(L, S, { metric: 'Spend', grain: 'Month', ribbon: 'Spend' });
ok(tsp.neutral && tsp.ribbon.metric === 'Spend', 'spend: no good/bad colours; ribbon switch to spend');
var svg = Layout.ribbonSVG(tw.ribbon);
ok(svg.indexOf('<svg') === 0 && (svg.match(/<rect /g) || []).length >= tw.ribbon.series.length * 6, 'ribbon SVG has a bar per channel per week');
var tp = Layout.trendsPage(tw);
ok(tp.rows.every(function (r) { return r.length === tp.widths.length; }), 'Trends: every row has every column');
ok(tp.charts[0].kind === 'area100' && tp.charts[0].cols.length === tw.ribbon.series.length + 1, 'Trends: stacked chart uses the mix table');
ok(tp.rows.some(function (r) { return r.some(function (c) { return c.spark && c.spark.length === 12; }); }), 'Trends: trend line cells');
var gbCells = tp.rows.filter(function (r) { return r[0].v === 'Google Brand'; })[0];
ok(gbCells.slice(1, 13).some(function (c) { return c.s.bg; }), 'Trends: heat colours applied');

// --- Month Targets
var gm = Core.targetsModel(L, S, { month: 'Oct 2026', product: 'All' });
ok(gm.day === 31 && gm.closed && gm.needDailySpend === null, 'Oct 2026: full month, closed');
near(gm.spent, gTot.spend, 'Targets: month spend = Oct total', 1);
ok(gm.leads === gTot.leads, 'Targets: month leads = Oct total');
near(gm.plan.budget, EXPECTED.planOct.budget, 'Targets: plan budget from targets_monthly', 0.5);
ok(gm.plan.leads === EXPECTED.planOct.leads, 'Targets: plan leads from targets_monthly');
near(gm.projSpend, gm.spent, 'closed month: projection = actual', 0.01);
var g20 = Core.targetsModel(L, S, { month: 'Oct 2026', day: '20', product: 'P1' });
ok(g20.day === 20 && !g20.closed && g20.days[19].has && !g20.days[20].has, 'day 20: later days are empty');
near(g20.days[19].runBudget, g20.plan.budget / 31 * 20, 'running budget is straight-line', 0.01);
near(g20.projLeads, g20.leads / 20 * 31, 'projection = run rate', 1e-9);
near(g20.needDailySpend, (g20.plan.budget - g20.spent) / 11, 'needed daily spend for the last 11 days', 0.01);
ok(g20.plan.leads === EXPECTED.planOctP1.leads, 'P1 plan only');
var gbad = Core.targetsModel(L, S, { month: 'Jan 2030', day: '45' });
ok(gbad.month === 'Oct 2026' && gbad.notes.length >= 1, 'unknown month falls back with a note');
var gp = Layout.targetsPage(g20);
ok(gp.rows.every(function (r) { return r.length === gp.widths.length; }), 'Targets: every row has every column');
ok(gp.charts.length === 2 && gp.charts[0].cols.join() === '1,4,5', 'Targets: two line charts on the day table');
var hdrRow = gp.rows[gp.charts[0].firstRow - 1];
var gpOct = Layout.targetsPage(gm);
var cardRow = gpOct.rows.filter(function (r) { return r[6].v && /^₹[0-9,]+$/.test(r[6].v); })[0];
ok(cardRow && cardRow[6].v === '₹' + Layout.fmtIN(gm.projSpend) && typeof cardRow[6].v === 'string',
  'Targets: big card figures are text so ₹49,22,214 spills over instead of being cut');
ok(hdrRow[3].v === 'Running spend' && hdrRow[4].v === 'Running budget' && hdrRow[8].v === 'Running leads', 'chart columns point at the right headers');

// --- Leadership Summary
var sm0 = Core.summaryModel(L, S, { grain: 'Monthly', product: 'All' });
ok(sm0.periods.length === 6 && sm0.periods[5].label === 'Oct 2026', '6 months ending Oct 2026');
var tb = sm0.blocks[2], bb = sm0.blocks[0];
ok(tb.rows[0].values[5] === gTot.leads, 'Summary: total leads Oct');
ok(bb.rows[0].values[5] === (octTot['Google Brand'].leads + octTot['Bing Brand'].leads), 'Summary: brand = Google Brand + Bing Brand');
ok(sm0.blocks[0].rows[0].values[5] + sm0.blocks[1].rows[0].values[5] + (octTot['Unmapped codes'] ? octTot['Unmapped codes'].leads : 0) === gTot.leads, 'brand + non-brand + unmapped = total');
ok(tb.rows[5].values[5] === 'wait' && tb.rows[5].values[4] !== 'wait', 'strict: Oct ROI blank, Sep shown');
ok(tb.rows[0].target === EXPECTED.planOct.leads, 'leads plan for Oct');
ok(sm0.headlines.length === 3 && /Sep 2026/.test(sm0.headlines[2]), 'three headlines; ROI from the latest final month');
var sw = Core.summaryModel(L, S, { grain: 'Weekly' });
ok(sw.periods.length === 4 && sw.blocks[2].rows[3].values[3] === 'wait', '4 weeks; latest week quality still maturing');
ok(!/down 0%|up 0%/.test(sm0.headlines.concat(sw.headlines).join(' ')), 'no "down 0%" wording');
var sm = Layout.summaryPage(sm0, S);
ok(sm.rows.every(function (r) { return r.length === sm.widths.length; }), 'Summary: every row has every column');

// --- saved copies
var snap = Core.snapshotRows(oct, '1 Nov 2026, 09:00').map(function (r) { return r.map(String); });
ok(snap.length === oct.rows.length && snap[0].length === Core.SNAP_HEADER.length, 'saved copy: one row per report row');
var lbl = Core.savedList(snap);
ok(lbl.length === 1 && lbl[0] === '1 Nov 2026, 09:00 · Oct 2026 · All', 'saved copy label');
var back = Core.modelFromSaved(snap, lbl[0]);
near(back.rows[back.rows.length - 1].now.spend, oct.rows[oct.rows.length - 1].now.spend, 'saved copy keeps spend', 0.01);
ok(back.maturing.sales === true && back.rows[1].cplChange !== null, 'saved copy keeps maturity and change');
var savedPage = Layout.channelReport(back, S, '', lbl);
ok(savedPage.controls[4].list.indexOf(lbl[0]) > 0 && /Saved copy from/.test(savedPage.rows[1][0].v), 'saved copy drawn with its banner');
var setupP = Layout.setupPage(S, L.checks);
ok(setupP.rows.some(function (r) { return r[4] && r[4].v === 'Warn'; }), 'Setup: check statuses shown');

// --- readable colours: every text colour on every background it is used on reaches 4.5:1 (WCAG AA)
function lum(h) { h = h.replace('#', ''); var c = [0, 2, 4].map(function (i) { var v = parseInt(h.substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
var pairs = {};
[page, home, sp, tp, gp, sm].forEach(function (pg) { pg.rows.forEach(function (r) { r.forEach(function (c) {
  if (c.v === '' || c.v === null) return;
  var fg = c.s.color || LEDGER.colors.ink, bg = c.s.bg || '#FFFFFF'; pairs[fg + ' on ' + bg] = [fg, bg];
}); }); });
Object.keys(pairs).forEach(function (k) { var r = contrast(pairs[k][0], pairs[k][1]); ok(r >= 4.5, 'readable text: ' + k + ' = ' + r.toFixed(2)); });
ok(Object.keys(pairs).length >= 8, 'contrast check saw the colour pairs (' + Object.keys(pairs).length + ')');

print('logic tests: ' + pass + ' passed, ' + fail + ' failed');
