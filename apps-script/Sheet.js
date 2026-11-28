// Ad Performance Ledger - the Google Sheets side: menu, refresh, dropdowns and drawing the pages from layout.js.
// Only this file talks to Google. Everything it draws comes from src/core.js and src/layout.js.

function onOpen() {
  SpreadsheetApp.getUi().createMenu(LEDGER.menu)
    .addItem('Refresh data', 'ledgerRefresh')
    .addItem('Rebuild views', 'ledgerRebuild')
    .addSeparator()
    .addItem('Save a copy of the Channel Report', 'ledgerSaveCopy')
    .addItem('Channel ribbon (chart)', 'ledgerRibbon')
    .addSeparator()
    .addItem('Reset demo', 'ledgerReset')
    .addItem('Help', 'ledgerHelp')
    .addToUi();
}

// Changing a white box redraws that tab (simple trigger: works for anyone who can edit).
function onEdit(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet(), view = Ledger_.viewOf(sh.getName());
  if (!view) return;
  var keys = Ledger_.CONTROLS[view], row = e.range.getRow(), top = Layout.CONTROL_ROW;
  if (e.range.getColumn() !== 2 || row < top || row >= top + keys.length) return;
  var changed = keys[row - top], choice = Ledger_.readChoice(sh, view);
  if (view === 'report') {
    if (changed === 'periodType') choice.period = '';
    if (changed !== 'saved') choice.saved = 'Live';
  }
  if (view === 'targets' && changed === 'month') choice.day = '';
  Ledger_.drawView(SpreadsheetApp.getActive(), view, choice);
}

function ledgerRefresh() { Ledger_.refresh(true); }
function ledgerRebuild() { Ledger_.rebuild(true); }
function ledgerSaveCopy() { Ledger_.saveCopy(); }
function ledgerRibbon() { Ledger_.showRibbon(); }
function ledgerReset() {
  var ss = SpreadsheetApp.getActive();
  Ledger_.resetSettings(ss);
  Ledger_.rebuild(false, true);
  ss.toast('Settings and every tab\'s choices are back to the defaults.', LEDGER.name, 5);
}
function ledgerHelp() {
  SpreadsheetApp.getUi().alert(LEDGER.name,
    'Refresh data: reads the source tabs (or the data link in Setup & Checks), maps every row to a sub-channel, runs the checks and rebuilds every tab.\n\n' +
    'Rebuild views: redraws the tabs after you change a setting.\n\n' +
    'Save a copy of the Channel Report: keeps today\'s view; open it later from "Saved on".\n\n' +
    'Channel ribbon: the ranked channel-mix chart for the choices on the Trends tab.\n\n' +
    'Reset demo: settings and choices back to the defaults.\n\n' +
    'Viewing a shared copy? Use File → Make a copy to change anything.', SpreadsheetApp.getUi().ButtonSet.OK);
}

var Ledger_ = (function () {
  var C = LEDGER.colors, T = LEDGER.tabs;
  var CONTROLS = {
    report: ['periodType', 'period', 'compareTo', 'product', 'saved'],
    trends: ['metric', 'grain', 'product', 'ribbon'],
    targets: ['month', 'day', 'product'],
    summary: ['grain', 'product']
  };
  var DEFAULT_CHOICE = {
    report: { periodType: 'Month', period: '', compareTo: LEDGER.compareTo[0], product: 'All', saved: 'Live' },
    trends: { metric: 'CPL', grain: 'Week', product: 'All', ribbon: 'Leads' },
    targets: { month: '', day: '', product: 'All' },
    summary: { grain: 'Weekly', product: 'All' }
  };
  function viewOf(name) { for (var k in CONTROLS) if (T[k] === name) return k; return null; }

  function tz(ss) { return ss.getSpreadsheetTimeZone(); }
  function stamp(ss) { return Utilities.formatDate(new Date(), tz(ss), 'd MMM yyyy, HH:mm'); }

  // Read a tab as a grid of plain values; real dates become 'YYYY-MM-DD' in the sheet's own time zone.
  // Each distinct date is converted once (a big tab has ~1.5 lakh date cells but only ~730 different days).
  function readGrid(ss, sh) {
    var zone = tz(ss), vals = sh.getDataRange().getValues(), seen = {};
    for (var r = 0; r < vals.length; r++) {
      var row = vals[r];
      for (var c = 0; c < row.length; c++) {
        var v = row[c];
        if (v && typeof v === 'object' && typeof v.getTime === 'function') {
          var k = v.getTime();
          row[c] = seen[k] || (seen[k] = Utilities.formatDate(v, zone, 'yyyy-MM-dd'));
        }
      }
    }
    return vals;
  }

  function settingsOf(ss) {
    var sh = ss.getSheetByName(T.setup);
    return Core.readSettings(sh ? readGrid(ss, sh) : []);
  }
  function resetSettings(ss) {
    drawPage(ss, Layout.setupPage(Core.defaultSettings(), loadJSON('ledger_checks') || []));
  }

// Facts saved at refresh time live on a small hidden tab (key | JSON), so File > Make a copy keeps them.
function saveJSON(k, v) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(T.meta);
  if (!sh) { sh = ss.insertSheet(T.meta); sh.getRange(1, 1, sh.getMaxRows(), 2).setNumberFormat('@'); }
  var n = Math.max(sh.getLastRow(), 1), keys = sh.getRange(1, 1, n, 1).getValues(), row = 0;
  for (var i = 0; i < keys.length; i++) if (keys[i][0] === k) row = i + 1;
  if (!row) row = sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, 2).setNumberFormat('@').setValues([[k, JSON.stringify(v)]]);
  sh.hideSheet();
}
function loadJSON(k) {
  var sh = SpreadsheetApp.getActive().getSheetByName(T.meta);
  if (!sh || sh.getLastRow() < 1) return null;
  var vals = sh.getRange(1, 1, sh.getLastRow(), 2).getValues();
  for (var i = 0; i < vals.length; i++) if (vals[i][0] === k && vals[i][1]) return JSON.parse(vals[i][1]);
  return null;
}

  function readSources(ss, settings) {
    var src = {}, missing = [];
    LEDGER.sources.forEach(function (name) {
      var sh = ss.getSheetByName(name);
      if (sh) src[name] = readGrid(ss, sh);
      else if (settings.dataLink) {
        var url = settings.dataLink.replace(/\/+$/, '') + '/' + name + '.csv';
        var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
        if (res.getResponseCode() === 200) src[name] = Utilities.parseCsv(res.getContentText());
        else missing.push(name);
      } else missing.push(name);
    });
    return { src: src, missing: missing };
  }

  // Codes whose sub-channel was edited on data_codes are kept on refresh.
  function readOverrides(ss) {
    var sh = ss.getSheetByName(T.codes), out = {};
    if (!sh || sh.getLastRow() < 2) return out;
    sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (r) { if (r[0]) out[String(r[0]).trim()] = r[2]; });
    return out;
  }

  function refresh(loud) {
    var ss = SpreadsheetApp.getActive(), settings = settingsOf(ss);
    var got = readSources(ss, settings);
    var stop = ['dim_tracking_codes', 'leads'].filter(function (n) { return got.missing.indexOf(n) >= 0; });
    if (stop.length) {
      var msg = 'Missing data: ' + got.missing.join(', ') + '. Import those CSV files as tabs with exactly these names, or fill the data link on ' + T.setup + '.';
      if (loud) SpreadsheetApp.getUi().alert(msg); else ss.toast(msg, LEDGER.name, 8);
      return;
    }
    lap('read the source tabs');
    got.src.overrides = readOverrides(ss);
    ss.toast('Reading and mapping the data…', LEDGER.name, 30);
    var ledger = Core.buildLedger(got.src, settings);
    lap('mapped and counted');
    Layout.dataTables(ledger).forEach(function (t) { writeTable(ss, t); lap('wrote ' + t.name); });
    saveJSON('ledger_meta', { asOf: ledger.asOf, firstDate: ledger.firstDate, latestDataDate: ledger.latestDataDate, refreshedAt: stamp(ss),
      qualifiedDays: settings.qualified_days, salesDays: settings.sales_days });
    saveJSON('ledger_checks', ledger.checks);
    LEDGER.sources.forEach(function (n) { var sh = ss.getSheetByName(n); if (sh) sh.hideSheet(); });
    // Google stops any run at 6 minutes. If the data took long, stop here safely: the views are drawn by Rebuild views.
    if (elapsed() > LATE) { halfway(loud); return; }
    seedSavedCopy(ss, got.src, settings, ledger);
    lap('demo saved copy');
    if (elapsed() > LATE) { halfway(loud); return; }
    rebuild(false, false, ledger);
    lap('views drawn');
    ss.toast('Done. ' + ledger.spend.length + ' spend rows and ' + ledger.facts.leadRows + ' leads read.', LEDGER.name, 6);
  }

  // timing: a log line per step (Apps Script: View > Executions) and a safety stop well before Google's 6-minute limit
  var START = Date.now(), LATE = 240;
  function elapsed() { return (Date.now() - START) / 1000; }
  function lap(what) { if (typeof console !== 'undefined' && console.log) console.log(what + ' – ' + elapsed().toFixed(1) + 's'); }
  function halfway(loud) {
    var msg = 'The data is in. To finish, run ' + LEDGER.menu + ' → Rebuild views (or ledgerRebuild in Apps Script). It draws the tabs in about a minute.';
    if (loud) SpreadsheetApp.getUi().alert(msg); else SpreadsheetApp.getActive().toast(msg, LEDGER.name, 20);
  }

  // The first refresh adds one demo saved copy: the Channel Report as it stood 16 days before the as-of date.
  function seedSavedCopy(ss, src, settings, ledger) {
    var sh = ss.getSheetByName(T.history);
    if (sh && sh.getLastRow() > 1) return;
    var then = Core.addDays(ledger.asOf, -16), s2 = {};
    for (var k in settings) s2[k] = settings[k];
    s2.asOf = then;
    var old = Core.buildLedger(src, s2);
    var p = Core.periodList('Month', old.asOf, old.firstDate)[0];
    var model = Core.reportModel(old, s2, { periodType: 'Month', period: p.label, compareTo: LEDGER.compareTo[0], product: 'All' });
    appendSaved(ss, Core.snapshotRows(model, Core.nice(then) + ' (demo)'));
  }
  function appendSaved(ss, rows) {
    var sh = ss.getSheetByName(T.history);
    if (!sh || sh.getLastRow() < 1) writeTable(ss, { name: T.history, header: Core.SNAP_HEADER, rows: [] });
    sh = ss.getSheetByName(T.history);
    var start = sh.getLastRow() + 1;
    fit(sh, start + rows.length - 1, Core.SNAP_HEADER.length, true);
    sh.getRange(start, 1, rows.length, Core.SNAP_HEADER.length).setNumberFormat('@').setValues(rows.map(function (r) { return r.map(String); }));
  }
  function savedRows(ss) {
    var sh = ss.getSheetByName(T.history);
    return sh && sh.getLastRow() > 1 ? readGrid(ss, sh).slice(1) : [];
  }

  // The views need the daily cube, the monthly plan and a few facts saved at refresh time.
  function ledgerFromTabs(ss) {
    var meta = loadJSON('ledger_meta'), sh = ss.getSheetByName(T.daily), tg = ss.getSheetByName(T.targetsData);
    if (!sh || !meta) return null;
    return { asOf: meta.asOf, firstDate: meta.firstDate, latestDataDate: meta.latestDataDate, daily: readGrid(ss, sh).slice(1),
      targets: tg ? readGrid(ss, tg).slice(1) : [], checks: loadJSON('ledger_checks') || [] };
  }

  function rebuild(loud, reset, ledger) {
    var ss = SpreadsheetApp.getActive(), settings = settingsOf(ss), meta = loadJSON('ledger_meta');
    if (!ledger) {
      var stale = !meta || (settings.asOf || meta.latestDataDate) !== meta.asOf ||
        meta.qualifiedDays !== settings.qualified_days || meta.salesDays !== settings.sales_days;
      if (stale) { refresh(loud); return; }   // new as-of date or maturity days: the counts must be redone
      ledger = ledgerFromTabs(ss);
      if (!ledger) { refresh(loud); return; }
    }
    meta = loadJSON('ledger_meta');
    if (!savedRows(ss).length && elapsed() < 120) {   // the first refresh stopped before making the demo copy
      var got = readSources(ss, settings);
      if (!got.missing.length) { got.src.overrides = readOverrides(ss); seedSavedCopy(ss, got.src, settings, Core.buildLedger(got.src, settings)); }
    }
    drawPage(ss, Layout.setupPage(settings, ledger.checks));
    drawPage(ss, Layout.home(ledger, Core.health(ledger), meta.refreshedAt, settings));
    ['report', 'trends', 'targets', 'summary'].forEach(function (v) {
      var sh = ss.getSheetByName(T[v]);
      drawView(ss, v, reset || !sh ? DEFAULT_CHOICE[v] : readChoice(sh, v), ledger, settings);
    });
    arrangeTabs(ss);
    if (loud) ss.toast('Views rebuilt.', LEDGER.name, 4);
  }

  function readChoice(sh, view) {
    var keys = CONTROLS[view], d = DEFAULT_CHOICE[view], out = {};
    for (var k in d) out[k] = d[k];
    if (!sh || sh.getMaxRows() < Layout.CONTROL_ROW + keys.length) return out;
    var v = sh.getRange(Layout.CONTROL_ROW, 2, keys.length, 1).getDisplayValues();
    keys.forEach(function (k, i) { if (v[i][0] !== '') out[k] = v[i][0]; });
    return out;
  }

  function drawView(ss, view, choice, ledger, settings) {
    settings = settings || settingsOf(ss);
    ledger = ledger || ledgerFromTabs(ss);
    if (!ledger) { ss.toast('No data yet: use ' + LEDGER.menu + ' → Refresh data.', LEDGER.name, 6); return; }
    var meta = loadJSON('ledger_meta') || {}, page;
    if (view === 'report') {
      var saved = savedRows(ss), labels = Core.savedList(saved);
      var model = choice.saved && choice.saved !== 'Live' ? Core.modelFromSaved(saved, choice.saved) : null;
      if (!model) { choice.saved = 'Live'; model = Core.reportModel(ledger, settings, choice); }
      page = Layout.channelReport(model, settings, meta.refreshedAt, labels);
    } else if (view === 'trends') page = Layout.trendsPage(Core.trendsModel(ledger, settings, choice));
    else if (view === 'targets') page = Layout.targetsPage(Core.targetsModel(ledger, settings, choice));
    else page = Layout.summaryPage(Core.summaryModel(ledger, settings, choice), settings);
    drawPage(ss, page);
  }

  function saveCopy() {
    var ss = SpreadsheetApp.getActive(), ledger = ledgerFromTabs(ss);
    if (!ledger) { SpreadsheetApp.getUi().alert('No data yet: use ' + LEDGER.menu + ' → Refresh data first.'); return; }
    var settings = settingsOf(ss), choice = readChoice(ss.getSheetByName(T.report), 'report');
    choice.saved = 'Live';
    var model = Core.reportModel(ledger, settings, choice);
    appendSaved(ss, Core.snapshotRows(model, stamp(ss)));
    drawView(ss, 'report', choice, ledger, settings);
    arrangeTabs(ss);
    ss.toast('Saved. Open it any time from "Saved on" on the Channel Report.', LEDGER.name, 6);
  }

  function showRibbon() {
    var ss = SpreadsheetApp.getActive(), ledger = ledgerFromTabs(ss);
    if (!ledger) { SpreadsheetApp.getUi().alert('No data yet: use ' + LEDGER.menu + ' → Refresh data first.'); return; }
    var settings = settingsOf(ss), choice = readChoice(ss.getSheetByName(T.trends), 'trends');
    var model = Core.trendsModel(ledger, settings, choice), rb = model.ribbon;
    var html = '<div style="font-family:Lexend,Arial,sans-serif;color:' + C.ink + '"><p style="margin:0 0 8px;font-size:13px">' + rb.metric + ' by sub-channel, ' +
      (model.product === 'All' ? 'all products' : model.product) + '. Each ' + model.grain.toLowerCase() + ' is ranked, biggest on top; bands follow a sub-channel as it moves. ' +
      'Labels: value (share) and change vs the ' + model.grain.toLowerCase() + ' before.</p>' + Layout.ribbonSVG(rb, { width: 900, height: 520 }) + '</div>';
    SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(940).setHeight(640), 'Channel ribbon: ' + rb.metric.toLowerCase());
  }

  // ---------- writers ----------
  function sheetFor(ss, name) { return ss.getSheetByName(name) || ss.insertSheet(name); }
  function fit(sh, rows, cols, growOnly) {
    rows = Math.max(rows, 1); cols = Math.max(cols, 1);
    if (sh.getMaxRows() < rows) sh.insertRowsAfter(sh.getMaxRows(), rows - sh.getMaxRows());
    if (sh.getMaxColumns() < cols) sh.insertColumnsAfter(sh.getMaxColumns(), cols - sh.getMaxColumns());
    if (growOnly) return;
    if (sh.getMaxRows() > rows + 20) sh.deleteRows(rows + 21, sh.getMaxRows() - rows - 20);
    if (sh.getMaxColumns() > cols + 2) sh.deleteColumns(cols + 3, sh.getMaxColumns() - cols - 2);
  }
  function columnFormat(rows, c) {
    if (!rows.length || typeof rows[0][c] !== 'number') return '@';
    for (var r = 0; r < rows.length; r++) if (rows[r][c] % 1 !== 0) return '0.00';
    return '0';
  }
  function plainFormat(v) { return typeof v === 'number' ? (v % 1 === 0 ? '0' : '0.00') : '@'; }

  // A tidy data table: header + rows. Text columns are plain text so dates and codes are never changed by Sheets.
  function writeTable(ss, t) {
    var sh = sheetFor(ss, t.name), n = t.header.length, rows = t.rows.length;
    sh.clear(); sh.clearConditionalFormatRules();
    sh.setFrozenRows(0); sh.setFrozenColumns(0);
    fit(sh, rows + 1, n);
    for (var c = 0; c < n; c++) sh.getRange(1, c + 1, rows + 1, 1).setNumberFormat(columnFormat(t.rows, c));
    sh.getRange(1, 1, 1, n).setValues([t.header]).setFontWeight('bold').setBackground(C.headerBg).setFontColor(C.accent);
    for (var start = 0; start < rows; start += 20000) {
      var part = t.rows.slice(start, start + 20000);
      sh.getRange(start + 2, 1, part.length, n).setValues(part);
    }
    sh.getRange(1, 1, rows + 1, n).setFontFamily(LEDGER.font).setFontSize(9);
    sh.setFrozenRows(1);
    sh.setTabColor('#B9C2BE');
  }

  function sparkFormula(vals, color) {
    var v = vals.filter(function (x) { return x !== null && x !== '' && isFinite(x); }).map(function (x) { return Math.round(x * 10000) / 10000; });
    if (v.length < 2) return '';
    return '=SPARKLINE({' + v.join(',') + '},{"charttype","line";"color","' + color + '";"linewidth",2})';
  }

  // A view page from layout.js
  function drawPage(ss, page) {
    var sh = sheetFor(ss, page.name), R = page.rows.length, N = page.widths.length;
    sh.getCharts().forEach(function (ch) { sh.removeChart(ch); });
    sh.clear(); sh.clearConditionalFormatRules(); sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();
    sh.setFrozenRows(0); sh.setFrozenColumns(0);
    var chartCols = 0;
    (page.charts || []).forEach(function (c) { chartCols = Math.max(chartCols, c.anchorCol + 7); });
    fit(sh, R + 5, Math.max(N, chartCols));
    sh.setHiddenGridlines(true);
    page.widths.forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
    var notes = [], anyNote = false;
    var vals = [], fmts = [], bgs = [], inks = [], weights = [], styles = [], sizes = [], aligns = [], wraps = [], lines = [];
    page.rows.forEach(function (row) {
      var nt = [];
      var v = [], f = [], b = [], k = [], w = [], st = [], sz = [], al = [], wr = [], ln = [];
      for (var c = 0; c < N; c++) {
        var cl = row[c] || { v: '', f: '', s: {} }, s = cl.s || {};
        v.push(cl.v); f.push(cl.f ? Layout.FORMATS[cl.f] : plainFormat(cl.v));
        b.push(s.bg || '#FFFFFF'); k.push(s.color || C.ink); w.push(s.bold ? 'bold' : 'normal');
        st.push(s.italic ? 'italic' : 'normal'); sz.push(s.size || 10); al.push(s.align || 'left');
        wr.push(!!s.wrap); ln.push(s.underline ? 'underline' : 'none');
        nt.push(cl.note || ''); if (cl.note) anyNote = true;
      }
      notes.push(nt);
      vals.push(v); fmts.push(f); bgs.push(b); inks.push(k); weights.push(w); styles.push(st); sizes.push(sz); aligns.push(al); wraps.push(wr); lines.push(ln);
    });
    var rg = sh.getRange(1, 1, R, N);
    rg.setNumberFormats(fmts).setValues(vals).setBackgrounds(bgs).setFontColors(inks).setFontWeights(weights)
      .setFontStyles(styles).setFontSizes(sizes).setHorizontalAlignments(aligns).setWraps(wraps).setFontLines(lines)
      .setFontFamily(LEDGER.font).setVerticalAlignment('middle');
    if (anyNote) rg.setNotes(notes);   // hover a header to see its formula
    var heights = [];
    page.rows.forEach(function (row, r) {
      var h = 0;
      for (var c = 0; c < N; c++) {
        var cl = row[c] || {}, s = cl.s || {};
        if (s.height && s.height > h) h = s.height;
        if (s.border) sh.getRange(r + 1, c + 1).setBorder(true, true, true, true, false, false, C.line, SpreadsheetApp.BorderStyle.SOLID);
        if (cl.spark) { var fm = sparkFormula(cl.spark, C.accent); if (fm) sh.getRange(r + 1, c + 1).setFormula(fm); }
      }
      var s0 = (row[0] && row[0].s) || {};
      if (s0.borderBottom) sh.getRange(r + 1, 1, 1, N).setBorder(null, null, true, null, null, null, C.accent, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
      if (s0.borderTop) sh.getRange(r + 1, 1, 1, N).setBorder(true, null, null, null, null, null, C.accent, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
      heights.push(h || 22);
    });
    for (var a = 0; a < heights.length;) {
      var b = a;
      while (b + 1 < heights.length && heights[b + 1] === heights[a]) b++;
      sh.setRowHeights(a + 1, b - a + 1, heights[a]);
      a = b + 1;
    }
    (page.controls || []).forEach(function (ct) {
      var rule = SpreadsheetApp.newDataValidation().requireValueInList(ct.list, true).setAllowInvalid(false).build();
      sh.getRange(ct.row, ct.col).setNumberFormat('@').setDataValidation(rule);
    });
    (page.links || []).forEach(function (l) {
      var target = ss.getSheetByName(l.tab);
      if (!target) return;
      var label = String(page.rows[l.row - 1][l.col - 1].v).replace(/"/g, '""');
      sh.getRange(l.row, l.col).setFormula('=HYPERLINK("#gid=' + target.getSheetId() + '","' + label + '")');
    });
    (page.charts || []).forEach(function (c) {
      var b = sh.newChart();
      b = c.kind === 'area100' ? b.asAreaChart().setOption('isStacked', 'percent') : b.asLineChart();
      c.cols.forEach(function (col) { b.addRange(sh.getRange(c.firstRow, col, c.lastRow - c.firstRow + 1, 1)); });
      b.setNumHeaders(1).setOption('title', c.title).setOption('colors', c.colors).setOption('width', c.width).setOption('height', c.height)
        .setOption('legend', { position: 'right', textStyle: { fontName: LEDGER.font, fontSize: 10 } })
        .setOption('titleTextStyle', { fontName: LEDGER.font, fontSize: 12, color: C.ink })
        .setPosition(c.anchorRow, c.anchorCol, 0, 0);
      sh.insertChart(b.build());
    });
    if (page.freezeRows) sh.setFrozenRows(page.freezeRows);
    if (page.freezeCols) sh.setFrozenColumns(page.freezeCols);
    sh.setTabColor(C.accent);
    return sh;
  }

  // View tabs first, then the data tabs, then the hidden source tabs.
  function arrangeTabs(ss) {
    var order = LEDGER.viewTabs.concat(LEDGER.dataTabs).concat(['meta']).map(function (k) { return T[k]; }).concat(LEDGER.sources);
    var pos = 1;
    order.forEach(function (name) {
      var sh = ss.getSheetByName(name);
      if (!sh) return;
      ss.setActiveSheet(sh); ss.moveActiveSheet(pos++);
    });
    var blank = ss.getSheetByName('Sheet1');
    if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
    var home = ss.getSheetByName(T.home);
    if (home) ss.setActiveSheet(home);
  }

  return { CONTROLS: CONTROLS, viewOf: viewOf, refresh: refresh, rebuild: rebuild, drawView: drawView, drawPage: drawPage, readChoice: readChoice,
    readGrid: readGrid, saveCopy: saveCopy, showRibbon: showRibbon, resetSettings: resetSettings, savedRows: savedRows };
})();
