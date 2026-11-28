// Ad Performance Ledger - what each tab looks like, as plain data.
// A "page" is { name, widths, rows: [[cell]], freezeRows, freezeCols, controls, links, charts }.
// A cell is { v: value, f: number format key, s: style keys, spark: [numbers] }. The Google Sheets writer
// (apps-script/Sheet.js) and the preview page both draw from these pages, so they always match.

var Layout = (function () {
  var C = LEDGER.colors;
  var T = LEDGER.tabs;

  function cell(v, f, s) { return { v: v === undefined || v === null ? '' : v, f: f || '', s: s || {} }; }
  function blankRow(n, s) { var r = []; for (var i = 0; i < n; i++) r.push(cell('', '', s)); return r; }
  function fill(row, n, s) { while (row.length < n) row.push(cell('', '', s)); return row; }
  function copy(s) { var o = {}; for (var k in s) o[k] = s[k]; return o; }
  function titleRows(title, sub, n) {
    var t = { bg: C.accent, color: '#FFFFFF', bold: true, size: 15, height: 40 };
    var st = { color: C.muted, size: 9, height: 24 };
    return [fill([cell(title, '', t)], n, t), fill([cell(sub, '', st)], n, st)];
  }
  var HEAD = { bold: true, bg: C.headerBg, color: C.accent, borderBottom: true, wrap: true, height: 34 };
  var SECTION = { bold: true, color: C.accent, size: 11, height: 30 };
  var NOTE = { color: C.ink, size: 9 }, MUTED = { color: C.muted, size: 9 };
  var LAB = { bold: true, color: C.accent, bg: C.accentSoft };
  var INP = { bg: '#FFFFFF', color: C.ink, bold: true, border: true };
  var SOFT = { bg: C.accentSoft };

  // A control panel: one row per dropdown (label | white box | readout text). Returns rows + control specs.
  function controlPanel(startRow, n, items, readout) {
    var rows = [], controls = [];
    items.forEach(function (c, i) {
      var r = [cell(c.label, '', LAB), cell(c.value, '', INP), cell('', '', SOFT), cell(readout[i] || '', '', { bg: C.accentSoft, color: C.ink, italic: i === items.length - 1 && !!readout[i] })];
      rows.push(fill(r, n, SOFT));
      controls.push({ row: startRow + i, col: 2, list: c.list, key: c.key });
    });
    return { rows: rows, controls: controls };
  }
  var CONTROL_ROW = 4;   // controls always start on row 4

  function arrow(ch, lowerBetter, isPoints) {
    if (ch === null || ch === undefined) return cell('', '', { align: 'center' });
    var pct = Math.round(Math.abs(ch) * (isPoints ? 1000 : 100)) / (isPoints ? 10 : 1);
    if (pct === 0) return cell('▬ 0' + (isPoints ? ' pts' : '%'), '', { align: 'center', color: C.muted });
    var up = ch > 0, good = lowerBetter ? !up : up;
    return cell((up ? '▲ ' : '▼ ') + pct + (isPoints ? ' pts' : '%'), '', { align: 'center', color: good ? C.goodInk : C.badInk });
  }

  // ================= Channel Report =================
  var REPORT_COLS = [
    { key: 'name', label: 'Sub-channel', width: 210 },
    { key: 'spend', label: 'Spend', f: 'rupee', width: 175, note: 'Sum of ad spend' },
    { key: 'leads', label: 'Leads', f: 'int', width: 92, note: 'Count of form fills' },
    { key: 'cpl', label: 'CPL', f: 'rupee', width: 92, note: 'CPL = Spend \u00F7 Leads' },
    { key: 'cplChange', label: 'CPL vs before', width: 112, note: '(CPL now \u00F7 CPL before) \u2212 1' },
    { key: 'qualifiedPct', label: 'Qualified %', f: 'pct1', width: 104, wait: 'qualified', note: 'Qualified % = Qualified \u00F7 Leads' },
    { key: 'cpql', label: 'CPQL', f: 'rupee', width: 92, wait: 'qualified', note: 'CPQL = Spend \u00F7 Qualified' },
    { key: 'sales', label: 'Sales', f: 'int', width: 84, wait: 'sales', note: 'Leads that bought' },
    { key: 'roi', label: 'ROI', f: 'pct1', width: 92, wait: 'sales', note: 'ROI = (Commission \u2212 Spend) \u00F7 Spend' },
    { key: 'qualified', label: 'Qualified', f: 'int', width: 96, wait: 'qualified', note: 'Leads that got a call' },
    { key: 'conversionPct', label: 'Conversion %', f: 'pct2', width: 116, wait: 'sales', note: 'Conversion % (CVR) = Sales \u00F7 Leads' },
    { key: 'commission', label: 'Commission', f: 'rupee', width: 116, wait: 'sales', note: 'Commission = Sale amount \u00D7 commission %' }
  ];

  function channelReport(model, settings, refreshedAt, savedLabels) {
    var n = REPORT_COLS.length, rows = [];
    var prodText = model.product === 'All' ? 'all products' : model.product;
    var sub = model.saved
      ? 'Saved copy from ' + model.savedOn + ': the numbers as they were then (as of ' + Core.nice(model.asOf) + '). Pick "Live" in Saved on to go back.'
      : 'Spend, leads and results for each sub-channel. Numbers as of ' + Core.nice(model.asOf) + (refreshedAt ? ' · refreshed ' + refreshedAt : '') + '.';
    rows = rows.concat(titleRows(T.report, sub, n));
    rows.push(blankRow(n));
    var saved = ['Live'].concat(savedLabels || []);
    var panel = controlPanel(CONTROL_ROW, n, [
      { label: 'Period type', value: model.periodType, list: model.saved ? [model.periodType] : LEDGER.periodTypes, key: 'periodType' },
      { label: 'Period', value: model.period.label, list: model.periodLabels, key: 'period' },
      { label: 'Compare to', value: model.compareTo, list: model.saved ? [model.compareTo] : LEDGER.compareTo, key: 'compareTo' },
      { label: 'Product', value: model.product, list: model.saved ? [model.product] : LEDGER.products, key: 'product' },
      { label: 'Saved on', value: model.saved || 'Live', list: saved, key: 'saved' }
    ], [
      'Showing ' + model.period.label + ' for ' + prodText + '.',
      model.hasCompare ? 'Compared with ' + model.compare.label + '.' : 'No earlier data to compare with.',
      model.saved ? 'This is a saved copy. Other boxes are locked to it.' : '',
      '',
      model.saved ? '' : 'Change a white box to update the table. ' + LEDGER.menu + ' → Save a copy keeps today\'s view.'
    ]);
    rows = rows.concat(panel.rows);
    rows.push(blankRow(n));

    var head = REPORT_COLS.map(function (col, i) {
      var waiting = col.wait && model.maturing[col.wait];
      var s = copy(HEAD); s.align = i ? 'right' : 'left';
      var hc = cell((waiting ? '⏳ ' : '') + col.label, '', s);
      if (col.note) hc.note = col.note;
      return hc;
    });
    head[4].s.align = 'center';
    var headerRow = rows.length + 1;
    rows.push(head);

    model.rows.forEach(function (r, idx) {
      var base = r.kind === 'platform' ? { bg: C.accentSoft, bold: true }
        : r.kind === 'total' ? { bg: C.total, bold: true, borderTop: true }
        : r.kind === 'unmapped' ? { italic: true, color: C.muted }
        : (idx % 2 ? { bg: C.band } : {});
      rows.push(REPORT_COLS.map(function (col, i) {
        var s = copy(base);
        if (i === 0) {
          var label = r.kind === 'sub' || r.kind === 'unmapped' ? ' ' + r.name : r.kind === 'platform' ? r.name + ' (all)' : r.name;
          return cell(label, '', s);
        }
        if (col.key === 'cplChange') {
          var c = arrow(r.cplChange, true);
          if (r.kind !== 'sub') c.s.bold = true;
          for (var k2 in base) if (!(k2 in c.s)) c.s[k2] = base[k2];
          return c;
        }
        var v = r.now[col.key];
        s.align = 'right';
        if (col.wait && model.maturing[col.wait] && v !== null) { s.color = C.muted; s.italic = true; }
        if (col.key === 'cpl' && v !== null && r.kind !== 'unmapped') {
          var band = Core.cplBand(v, settings);
          s.bg = C[band]; s.color = C[band + 'Ink'];
        }
        return cell(v, col.f, s);
      }));
    });

    rows.push(blankRow(n));
    var m = model.maturing;
    if (m.qualified || m.sales) {
      var parts = [];
      if (m.qualified) parts.push('qualified leads, Qualified % and CPQL until ' + Core.nice(m.qualifiedFinalOn));
      if (m.sales) parts.push('sales, ROI, Conversion % and Commission until ' + Core.nice(m.salesFinalOn));
      rows.push(fill([cell('⏳ Still maturing: ' + parts.join('; ') + '. Grey numbers can still go up.', '', NOTE)], n));
    } else {
      rows.push(fill([cell('✔ Every number in this period is final.', '', NOTE)], n));
    }
    rows.push(fill([cell('CPL colour: green below ₹' + fmtIN(settings.cpl_green_below) + ' · amber ₹' + fmtIN(settings.cpl_green_below) +
      '–' + fmtIN(settings.cpl_red_above) + ' · red above ₹' + fmtIN(settings.cpl_red_above) +
      '. CPL vs before: ▲ red = costlier, ▼ green = cheaper.', '', MUTED)], n));
    rows.push(fill([cell('Platform and "All channels" rows are totals divided by totals, never averages. Sales and commission belong to the day the lead came in. "' +
      LEDGER.unmapped + '" holds leads whose code is not in the mapping (fix it on the ' + T.codes + ' tab).', '', MUTED)], n));
    model.notes.forEach(function (t) { rows.push(fill([cell('⚠️ ' + t, '', { color: C.badInk, size: 9 })], n)); });

    return { name: T.report, widths: REPORT_COLS.map(function (c) { return c.width; }), rows: rows,
      freezeRows: headerRow, freezeCols: 1, headerRow: headerRow, controls: panel.controls };
  }

  // ================= Trends =================
  function mix(a, b, t) {
    function h(x) { return [parseInt(x.substr(1, 2), 16), parseInt(x.substr(3, 2), 16), parseInt(x.substr(5, 2), 16)]; }
    var p = h(a), q = h(b), o = '#';
    for (var i = 0; i < 3; i++) { var v = Math.round(p[i] + (q[i] - p[i]) * t).toString(16); o += v.length < 2 ? '0' + v : v; }
    return o.toUpperCase();
  }
  // heat colour for a value inside its own row: best = soft green, worst = soft red, middle = white.
  // Spend and leads have no good / bad direction, so they use one soft green scale (more = deeper).
  function heat(v, r, model) {
    if (v === null || r.min === null || r.max === r.min) return '';
    var t = (v - r.min) / (r.max - r.min);
    if (model.neutral) return mix('#FFFFFF', C.total, t);
    var good = model.lowerBetter ? 1 - t : t;
    return good >= 0.5 ? mix('#FFFFFF', C.good, (good - 0.5) * 2) : mix('#FFFFFF', C.bad, (0.5 - good) * 2);
  }
  var TREND_FORMAT = { cpl: 'rupee', cpql: 'rupee', spend: 'rupee', leads: 'int', qualifiedPct: 'pct1', conversionPct: 'pct2', roi: 'pct1' };

  function trendsPage(model) {
    var P = model.periods.length, n = P + 3, rows = [];
    rows = rows.concat(titleRows(T.trends, 'How each sub-channel moves over the last ' + P + ' complete ' + (model.grain === 'Week' ? 'weeks (Mon–Sun)' : 'months') +
      '. Each row is coloured against itself, so a channel\'s good and bad periods stand out. As of ' + Core.nice(model.asOf) + '.', n));
    rows.push(blankRow(n));
    var dirText = model.neutral ? 'Deeper green = more.' : 'Green = better, red = worse (' + (model.lowerBetter ? 'lower is better' : 'higher is better') + ').';
    var panel = controlPanel(CONTROL_ROW, n, [
      { label: 'Metric', value: model.metric, list: LEDGER.trendMetrics, key: 'metric' },
      { label: 'Grain', value: model.grain, list: ['Week', 'Month'], key: 'grain' },
      { label: 'Product', value: model.product, list: LEDGER.products, key: 'product' },
      { label: 'Mix chart shows', value: model.ribbon.metric, list: LEDGER.ribbonMetrics, key: 'ribbon' }
    ], [model.metric + ' by sub-channel, ' + (model.product === 'All' ? 'all products' : model.product) + '.', dirText,
      'Grey ⏳ cells are still maturing and are left out of the colours.', 'Ribbon chart: ' + LEDGER.menu + ' → Channel ribbon.']);
    rows = rows.concat(panel.rows);
    rows.push(blankRow(n));

    var head = [cell('Sub-channel', '', copy(HEAD))];
    model.periods.forEach(function (p, i) {
      var s = copy(HEAD); s.align = 'right';
      head.push(cell((model.waiting[i] ? '⏳ ' : '') + shortLabel(p), '', s));
    });
    var hs = copy(HEAD); hs.align = 'center';
    head.push(cell('Last vs before', '', hs), cell('Trend', '', copy(HEAD)));
    var headerRow = rows.length + 1;
    rows.push(head);
    var f = TREND_FORMAT[model.key];
    model.rows.forEach(function (r, idx) {
      var base = r.kind === 'total' ? { bg: C.total, bold: true, borderTop: true } : {};
      var row = [cell(r.name, '', copy(base))];
      r.values.forEach(function (v, i) {
        var s = copy(base); s.align = 'right';
        if (model.waiting[i]) { s.color = C.muted; s.italic = true; }
        else if (r.kind !== 'total') { var bg = heat(v, r, model); if (bg) s.bg = bg; }
        row.push(cell(v, f, s));
      });
      var a = arrow(r.change, model.lowerBetter, model.key === 'roi');
      if (model.neutral && a.v) a.s.color = C.ink;
      for (var k in base) if (!(k in a.s)) a.s[k] = base[k];
      row.push(a);
      var sp = cell('', '', copy(base));
      sp.spark = r.values.map(function (v, i) { return model.waiting[i] ? null : v; });
      row.push(sp);
      rows.push(row);
    });

    // mix table + 100% stacked chart (the sheet's built-in stand-in for the ribbon)
    rows.push(blankRow(n));
    var rb = model.ribbon;
    rows.push(fill([cell('Channel mix: ' + rb.metric.toLowerCase() + ' by sub-channel, last ' + rb.periods.length + ' ' + model.grain.toLowerCase() + 's', '', SECTION)], n));
    var mixHead = [cell(model.grain, '', copy(HEAD))];
    rb.series.forEach(function (s) { var h = copy(HEAD); h.align = 'right'; mixHead.push(cell(s.name, '', h)); });
    var mixHeaderRow = rows.length + 1;
    var mixCols = rb.series.length + 1;
    rows.push(fill(mixHead, Math.max(n, mixCols)));
    rb.periods.forEach(function (p, i) {
      var r = [cell(shortLabel(p) + (rb.waiting[i] ? ' ⏳' : ''), '', {})];
      rb.series.forEach(function (s) { r.push(cell(s.values[i], rb.metric === 'Spend' ? 'rupee' : 'int', { align: 'right' })); });
      rows.push(fill(r, Math.max(n, mixCols)));
    });
    var mixLastRow = rows.length;
    rows.push(blankRow(Math.max(n, mixCols)));
    rows.push(fill([cell('The chart beside this table shows each sub-channel\'s share. ' + LEDGER.menu + ' → Channel ribbon draws the ranked ribbon (biggest on top each ' + model.grain.toLowerCase() + ').', '', MUTED)], Math.max(n, mixCols)));
    var W = Math.max(n, mixCols);
    rows = rows.map(function (r) { return fill(r, W); });
    var widths = [170];
    for (var i = 1; i < W; i++) widths.push(i <= P ? 96 : i === P + 1 ? 104 : 120);
    if (W > n) for (var j = n; j < W; j++) widths[j] = 110;
    return {
      name: T.trends, widths: widths, rows: rows, freezeRows: headerRow, freezeCols: 1, headerRow: headerRow, controls: panel.controls,
      charts: [{ kind: 'area100', title: 'Share of ' + rb.metric.toLowerCase() + ' by sub-channel', firstRow: mixHeaderRow, lastRow: mixLastRow, cols: range(1, mixCols),
        colors: rb.series.map(function (s) { return s.color; }), anchorRow: mixHeaderRow, anchorCol: mixCols + 2, width: 560, height: 300 }],
      ribbon: rb
    };
  }
  function range(a, b) { var o = []; for (var i = a; i <= b; i++) o.push(i); return o; }
  function shortLabel(p) {
    if (p.type === 'Month') return p.label.replace(' (so far)', '');
    var s = p.start, MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return 'w/c ' + (+s.slice(8)) + ' ' + MON[+s.slice(5, 7) - 1];
  }

  // The ribbon chart as SVG (used by the pop-up in Sheets and by the preview page).
  // Each period is a column of bars sorted biggest on top; bands link the same sub-channel across columns.
  function ribbonSVG(rb, opts) {
    opts = opts || {};
    var W = opts.width || 900, H = opts.height || 520, top = 46, bot = 46, left = 12, legendW = 150, barW = 112, gap = 2;
    var cols = rb.periods.length, plotH = H - top - bot, span = (W - left - legendW - barW) / Math.max(cols - 1, 1);
    var totals = rb.periods.map(function (p, c) { var t = 0; rb.series.forEach(function (s) { t += s.values[c]; }); return t; });
    var maxT = Math.max.apply(null, totals.concat([1]));
    var k = (plotH - gap * rb.series.length) / maxT;
    var pos = rb.periods.map(function (p, c) {
      var order = rb.series.slice().sort(function (a, b) { return b.values[c] - a.values[c]; }), y = top, o = {};
      order.forEach(function (s) { var h = s.values[c] * k; o[s.name] = { y: y, h: h }; y += h + gap; });
      return o;
    });
    var money = rb.metric === 'Spend';
    function fmt(v) { return (money ? '₹' : '') + (money && v >= 100000 ? (v / 100000).toFixed(1) + 'L' : fmtIN(v)); }
    function textOn(hex) {   // white text on dark fills, dark text on light fills
      var c = [1, 3, 5].map(function (i) { var x = parseInt(hex.substr(i, 2), 16) / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
      var L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      return (1.05 / (L + 0.05)) >= 4.5 ? '#FFFFFF' : C.ink;
    }
    var s = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Ribbon chart of ' + rb.metric.toLowerCase() + ' by sub-channel" style="font-family:Lexend,Arial,sans-serif">'];
    rb.series.forEach(function (sr) {
      for (var c = 0; c < cols - 1; c++) {
        var a = pos[c][sr.name], b = pos[c + 1][sr.name], x1 = left + c * span + barW, x2 = left + (c + 1) * span, m = (x1 + x2) / 2;
        s.push('<path d="M' + x1 + ',' + a.y + ' C' + m + ',' + a.y + ' ' + m + ',' + b.y + ' ' + x2 + ',' + b.y + ' L' + x2 + ',' + (b.y + b.h) + ' C' + m + ',' + (b.y + b.h) + ' ' + m + ',' + (a.y + a.h) + ' ' + x1 + ',' + (a.y + a.h) + ' Z" fill="' + sr.color + '" opacity="0.35"/>');
      }
    });
    rb.periods.forEach(function (p, c) {
      var x = left + c * span;
      s.push('<text x="' + (x + barW / 2) + '" y="' + (top - 16) + '" text-anchor="middle" font-size="15" font-weight="600" fill="' + C.ink + '">' + fmt(totals[c]) + '</text>');
      s.push('<text x="' + (x + barW / 2) + '" y="' + (H - 18) + '" text-anchor="middle" font-size="12" fill="' + C.muted + '">' + shortLabel(p) + (rb.waiting[c] ? ' ⏳' : '') + '</text>');
      rb.series.forEach(function (sr) {
        var q = pos[c][sr.name], v = sr.values[c];
        s.push('<rect x="' + x + '" y="' + q.y + '" width="' + barW + '" height="' + Math.max(q.h, 0) + '" fill="' + sr.color + '"><title>' + sr.name + ': ' + fmt(v) + '</title></rect>');
        if (q.h >= 15) {
          var lab = fmt(v) + ' (' + Math.round(v / (totals[c] || 1) * 100) + '%)';
          if (c > 0 && sr.values[c - 1]) { var ch = Math.round((v / sr.values[c - 1] - 1) * 100); lab += ' ' + (ch >= 0 ? '▲' : '▼') + Math.abs(ch) + '%'; }
          s.push('<text x="' + (x + barW / 2) + '" y="' + (q.y + q.h / 2 + 4) + '" text-anchor="middle" font-size="11" font-weight="600" fill="' + textOn(sr.color) + '">' + lab + '</text>');
        }
      });
    });
    // legend in last-column order, spaced so labels never overlap
    var last = pos[cols - 1], order = rb.series.slice().sort(function (a, b) { return last[a.name].y - last[b.name].y; }), prevY = top - 20;
    order.forEach(function (sr) {
      var q = last[sr.name], y = Math.max(q.y + q.h / 2 + 4, prevY + 15);
      prevY = y;
      s.push('<rect x="' + (W - legendW + 8) + '" y="' + (y - 9) + '" width="10" height="10" rx="2" fill="' + sr.color + '"/>');
      s.push('<text x="' + (W - legendW + 24) + '" y="' + y + '" font-size="12" fill="' + C.ink + '">' + sr.name + '</text>');
    });
    s.push('</svg>');
    return s.join('');
  }

  // ================= Month Targets =================
  function card(label, value, f, status, sub) {
    var tone = status === 'On track' ? 'good' : status ? (status === 'Under-spending' ? 'warn' : 'bad') : '';
    return { label: label, value: value, f: f, status: status, tone: tone, sub: sub };
  }
  function targetsPage(model) {
    var n = 12, rows = [];
    if (!model) return { name: T.targets, widths: [200], rows: titleRows(T.targets, 'No monthly plan found in the data.', 1) };
    var prod = model.product === 'All' ? 'all products' : model.product;
    rows = rows.concat(titleRows(T.targets, 'Will ' + model.month + ' land on budget and on lead target? Spend and leads up to day ' + model.day + ' of ' + model.daysInMonth +
      ' (' + Core.nice(model.upTo) + '), ' + prod + '. Plan = the monthly budget and leads target, spread evenly over the days.', n));
    rows.push(blankRow(n));
    var panel = controlPanel(CONTROL_ROW, n, [
      { label: 'Month', value: model.month, list: model.monthLabels, key: 'month' },
      { label: 'Up to day', value: String(model.day), list: model.dayLabels, key: 'day' },
      { label: 'Product', value: model.product, list: LEDGER.products, key: 'product' }
    ], [model.closed ? 'The month is complete: projections equal the final numbers.' : model.daysInMonth - model.day + ' day(s) left in the month.',
      'Pick an earlier day to replay the month as it stood then.', '']);
    rows = rows.concat(panel.rows);
    rows.push(blankRow(n));

    // headline cards: label row, value row, status row (2 columns per card)
    var cards = [
      card('Budget used', model.budgetUsed, 'pct1', '', '₹' + fmtIN(model.spent) + ' of ₹' + fmtIN(model.plan.budget)),
      card('Leads achieved', model.leadsAchieved, 'pct1', '', fmtIN(model.leads) + ' of ' + fmtIN(model.plan.leads)),
      card('Month-end spend (projected)', model.projSpend, 'rupee', model.spendStatus, model.plan.budget ? Math.round(model.projSpend / model.plan.budget * 100) + '% of budget' : ''),
      card('Month-end leads (projected)', model.projLeads, 'int', model.leadStatus, model.plan.leads ? Math.round(model.projLeads / model.plan.leads * 100) + '% of target' : '')
    ];
    var r1 = [], r2 = [], r3 = [], r4 = [];
    cards.forEach(function (c) {
      var bg = C.headerBg;
      r1.push(cell(c.label, '', { bg: bg, color: C.muted, size: 9, height: 22 }), cell('', '', { bg: bg }), cell('', '', {}));
      // written as text so a wide figure spills into the card's second column (Sheets clips numbers)
      r2.push(cell(fmtValue(c.value, c.f), '', { bg: bg, color: C.accent, bold: true, size: 16, height: 34, align: 'left' }), cell('', '', { bg: bg }), cell('', '', {}));
      r3.push(cell(c.sub, '', { bg: bg, color: C.ink, size: 9 }), cell('', '', { bg: bg }), cell('', '', {}));
      r4.push(c.status ? cell('● ' + c.status, '', { bg: C[c.tone], color: C[c.tone + 'Ink'], bold: true, size: 9 }) : cell('', '', { bg: bg }), cell('', '', { bg: c.status ? C[c.tone] : bg }), cell('', '', {}));
    });
    [r1, r2, r3, r4].forEach(function (r) { rows.push(fill(r.slice(0, n), n)); });
    rows.push(blankRow(n));
    if (!model.closed) {
      rows.push(fill([cell('To land on plan from here: spend ₹' + fmtIN(model.needDailySpend) + ' a day and bring ' + fmtIN(Math.ceil(model.needDailyLeads)) + ' leads a day for the remaining ' +
        (model.daysInMonth - model.day) + ' day(s).', '', NOTE)], n));
      rows.push(blankRow(n));
    }

    // biggest movers on the chosen day
    rows.push(fill([cell('Biggest movers on ' + Core.nice(model.upTo) + ' (leads vs the day before)', '', SECTION)], n));
    if (model.movers.length) {
      model.movers.forEach(function (mv) {
        var up = mv.change > 0;
        rows.push(fill([cell(mv.name, '', { bold: true }), cell((up ? '▲ +' : '▼ ') + mv.change + ' leads', '', { color: up ? C.goodInk : C.badInk, bold: true }),
          cell(mv.leadsBefore + ' → ' + mv.leads + ' leads · spend ₹' + fmtIN(mv.spendBefore) + ' → ₹' + fmtIN(mv.spend), '', { color: C.ink })], n));
      });
    } else rows.push(fill([cell('No change in leads by sub-channel.', '', MUTED)], n));
    rows.push(blankRow(n));

    // by sub-channel
    rows.push(fill([cell('By sub-channel, month to date', '', SECTION)], n));
    var subHead = ['Sub-channel', 'Spend', 'Budget plan', 'Budget used', 'Leads', 'Leads target', 'Achieved', 'Projected leads', 'CPL', 'CPL plan'];
    rows.push(fill(subHead.map(function (h, i) { var s = copy(HEAD); if (i) s.align = 'right'; return cell(h, '', s); }), n));
    model.subs.forEach(function (s, i) {
      var b = i % 2 ? { bg: C.band } : {};
      function c(v, f, extra) { var st = copy(b); st.align = 'right'; for (var k in (extra || {})) st[k] = extra[k]; return cell(v, f, st); }
      var cplTone = s.cpl !== null && s.cplTarget ? (s.cpl <= s.cplTarget ? 'good' : s.cpl <= s.cplTarget * 1.2 ? 'warn' : 'bad') : '';
      rows.push(fill([cell(s.name, '', copy(b)), c(s.spend, 'rupee'), c(s.budget || null, 'rupee'), c(s.used, 'pct1'), c(s.leads, 'int'), c(s.target || null, 'int'),
        c(s.achieved, 'pct1', s.achieved === null ? {} : { color: s.achieved >= model.day / model.daysInMonth * 0.95 ? C.goodInk : C.badInk, bold: true }),
        c(Math.round(s.projLeads), 'int'), c(s.cpl, 'rupee', cplTone ? { bg: C[cplTone], color: C[cplTone + 'Ink'] } : {}), c(s.cplTarget, 'rupee')], n));
    });
    rows.push(fill([cell('Achieved is green when it keeps pace with the days gone (day ' + model.day + ' of ' + model.daysInMonth + '). CPL is green at or under its plan, amber up to 20% over, red beyond.', '', MUTED)], n));
    rows.push(blankRow(n));

    // day by day (days run down the rows)
    rows.push(fill([cell('Day by day', '', SECTION)], n));
    var dayHead = ['Date', 'Budget plan', 'Spend', 'Running spend', 'Running budget', 'Pace', 'Leads', 'Lead target', 'Running leads', 'Running target', 'Achieved', ''];
    var dayHeaderRow = rows.length + 1;
    rows.push(dayHead.map(function (h, i) { var s = copy(HEAD); if (i) s.align = 'right'; return cell(h, '', s); }));
    model.days.forEach(function (d, i) {
      var b = !d.has ? { color: C.muted } : i % 2 ? { bg: C.band } : {};
      function c(v, f, extra) { var st = copy(b); st.align = 'right'; for (var k in (extra || {})) st[k] = extra[k]; return cell(v, f, st); }
      var paceTone = d.pace === null ? null : Math.abs(d.pace - 1) <= 0.1 ? 'goodInk' : Math.abs(d.pace - 1) <= 0.25 ? 'warnInk' : 'badInk';
      rows.push([cell(Core.nice(d.date), '', copy(b)), c(Math.round(d.budget), 'rupee'), c(d.spend, 'rupee'), c(d.runSpend, 'rupee'), c(Math.round(d.runBudget), 'rupee'),
        c(d.pace, 'pct1', paceTone ? { color: C[paceTone], bold: true } : {}), c(d.leads, 'int'), c(Math.round(d.leadTarget * 10) / 10, 'dec1'), c(d.runLeads, 'int'),
        c(Math.round(d.runTarget), 'int'), c(d.achieved, 'pct1', d.achieved === null ? {} : { color: d.achieved >= 0.95 ? C.goodInk : C.badInk, bold: true }), cell('', '', {})]);
    });
    var dayLast = rows.length;
    rows.push(fill([cell('Pace = running spend ÷ running budget: green within ±10%, amber 10–25% off, red beyond. Grey rows are days after the chosen day.', '', MUTED)], n));
    model.notes.forEach(function (t) { rows.push(fill([cell('⚠️ ' + t, '', { color: C.badInk, size: 9 })], n)); });
    return {
      name: T.targets, widths: [150, 116, 108, 120, 120, 80, 76, 92, 104, 106, 90, 20], rows: rows, freezeRows: 0, freezeCols: 0, controls: panel.controls,
      charts: [
        { kind: 'line', title: 'Running spend vs running budget', firstRow: dayHeaderRow, lastRow: dayLast, cols: [1, 4, 5], colors: [C.accent, '#9AA5A0'], anchorRow: dayHeaderRow, anchorCol: 14, width: 520, height: 260 },
        { kind: 'line', title: 'Running leads vs running target', firstRow: dayHeaderRow, lastRow: dayLast, cols: [1, 9, 10], colors: ['#2a78d6', '#9AA5A0'], anchorRow: dayHeaderRow + 14, anchorCol: 14, width: 520, height: 260 }
      ]
    };
  }

  // ================= Leadership Summary =================
  var SUM_FORMAT = { leads: 'int', cpl: 'rupee', cpql: 'rupee', qualifiedPct: 'pct1', conversionPct: 'pct2', roi: 'pct1' };
  function summaryPage(model, settings) {
    var P = model.periods.length, n = P + 2, rows = [];
    rows = rows.concat(titleRows(T.summary, 'The last ' + P + ' complete ' + (model.grain === 'Weekly' ? 'weeks' : 'months') + ', ' + (model.product === 'All' ? 'all products' : model.product) +
      '. Strict: quality and ROI stay blank (⏳) until final. As of ' + Core.nice(model.asOf) + '.', n));
    rows.push(blankRow(n));
    var panel = controlPanel(CONTROL_ROW, n, [
      { label: 'View', value: model.grain, list: ['Weekly', 'Monthly'], key: 'grain' },
      { label: 'Product', value: model.product, list: LEDGER.products, key: 'product' }
    ], ['', 'Print: File → Print, landscape, fit to width.']);
    rows = rows.concat(panel.rows);
    rows.push(blankRow(n));
    rows.push(fill([cell('Headlines', '', SECTION)], n));
    model.headlines.forEach(function (h) { rows.push(fill([cell('• ' + h, '', { color: C.ink, size: 10, height: 24 })], n)); });
    rows.push(blankRow(n));
    model.blocks.forEach(function (b) {
      var head = [cell(b.name, '', { bold: true, bg: C.accent, color: '#FFFFFF', height: 28 })];
      model.periods.forEach(function (p) { head.push(cell(shortLabel(p), '', { bold: true, bg: C.accent, color: '#FFFFFF', align: 'right' })); });
      head.push(cell('Plan', '', { bold: true, bg: C.accent, color: '#FFFFFF', align: 'right' }));
      rows.push(head);
      b.rows.forEach(function (r, i) {
        var base = i % 2 ? { bg: C.band } : {};
        var row = [cell(r.label, '', { bold: true, bg: base.bg })];
        r.values.forEach(function (v) {
          var s = copy(base); s.align = 'right';
          if (v === 'wait') { s.color = C.muted; s.align = 'center'; row.push(cell('⏳', '', s)); return; }
          if (r.key === 'cpl' && v !== null) { var band = Core.cplBand(v, settings); s.color = C[band + 'Ink']; s.bold = true; }
          if (r.key === 'roi' && v !== null) { s.color = v >= 0 ? C.goodInk : C.badInk; s.bold = true; }
          row.push(cell(v, SUM_FORMAT[r.key], s));
        });
        var ts = copy(base); ts.align = 'right'; ts.color = C.accent; ts.bold = true;
        row.push(r.target === null ? cell('—', '', { align: 'right', color: C.muted, bg: base.bg }) : cell(r.target, SUM_FORMAT[r.key], ts));
        rows.push(row);
      });
      rows.push(blankRow(n));
    });
    rows.push(fill([cell('Brand = Google Brand + Bing Brand. Non-brand = every other sub-channel. Total also includes "' + LEDGER.unmapped + '". Plan = the monthly plan for the latest ' +
      (model.grain === 'Weekly' ? 'week (its days\' share)' : 'month') + '. CPL colour uses the bands in Setup; ROI green = profit.', '', MUTED)], n));
    var widths = [150];
    for (var i = 0; i < P; i++) widths.push(P > 4 ? 104 : 128);
    widths.push(104);
    return { name: T.summary, widths: widths, rows: rows, freezeRows: 0, freezeCols: 1, controls: panel.controls };
  }

  // ================= Home =================
  var TAB_GUIDE = [
    ['report', 'How did each channel do in the chosen day, week or month? Also opens saved copies.'],
    ['trends', 'How is one metric moving over time, by sub-channel? Heatmap, trend lines and the channel mix.'],
    ['targets', 'Will this month land on budget and on lead target? Cards, day-by-day pacing and charts.'],
    ['summary', 'One printable page for the weekly or monthly review, with three auto-written headlines.'],
    ['setup', 'Can I trust the numbers? Every data check with Pass / Warn / Fail, plus the settings.']
  ];
  function home(ledger, health, refreshedAt, settings) {
    settings = settings || Core.defaultSettings();
    var n = 4, rows = titleRows(T.home.replace('Home', LEDGER.name), 'One sheet for ad spend, leads, calls and sales across Google, Bing and Meta. All data is made up (Brand Z).', n);
    rows.push(blankRow(n));
    // one line each, running across the empty columns B–C (column A is narrow since the formulas table was added)
    var body = { color: C.ink, wrap: false };
    rows.push(fill([cell('What it does', '', SECTION)], n));
    [
      'Brings spend from three ad platforms and every lead, call and sale into one place.',
      'Puts every row under one sub-channel and works out each number the same way everywhere.',
      'Holds back numbers that are still maturing (calls take up to 7 days, sales up to 30) and greys them out.'
    ].forEach(function (t) { rows.push(fill([cell('• ' + t, '', body)], n)); });
    rows.push(blankRow(n));
    rows.push(fill([cell('How to use it', '', SECTION)], n));
    [
      '1. Open a tab below and pick values in the white boxes at the top. The tab redraws itself.',
      '2. Grey numbers with ⏳ are still maturing. Green / amber / red follow the CPL bands in ' + T.setup + '.',
      '3. After new data arrives: menu ' + LEDGER.menu + ' → Refresh data. (View-only? File → Make a copy first.)'
    ].forEach(function (t) { rows.push(fill([cell(t, '', body)], n)); });
    rows.push(blankRow(n));

    rows.push(fill([cell('Data status', '', SECTION)], n));
    var chip = health.status === 'Pass' ? ['good', '● All checks pass'] : health.status === 'Warn' ? ['warn', '● Usable, with warnings'] : ['bad', '● Problem found'];
    rows.push([cell('Status', '', { bold: true }), cell(chip[1], '', { bg: C[chip[0]], color: C[chip[0] + 'Ink'], bold: true }), cell(''), cell('')]);
    rows.push([cell('Numbers as of', '', { bold: true }), cell(Core.nice(ledger.asOf), '', {}), cell(''), cell('')]);
    rows.push([cell('Data covers', '', { bold: true }), cell(Core.nice(ledger.firstDate) + ' – ' + Core.nice(ledger.latestDataDate), '', {}), cell(''), cell('')]);
    rows.push([cell('Last refresh', '', { bold: true }), cell(refreshedAt || '–', '', {}), cell(''), cell('')]);
    health.items.forEach(function (i) {
      rows.push([cell(''), cell((i.status === 'Fail' ? '✖ ' : '⚠️ ') + i.text, '', { color: i.status === 'Fail' ? C.badInk : C.warnInk, wrap: true }), cell(''), cell('')]);
    });
    var linkRows = [];
    rows.push(fill([cell('Details and fixes: ' + T.setup, '', { color: C.accent, underline: true, size: 9 })], n));
    linkRows.push({ row: rows.length, col: 1, tab: T.setup, label: 'Details and fixes: ' + T.setup });
    rows.push(blankRow(n));

    rows.push(fill([cell('Tabs', '', SECTION)], n));
    TAB_GUIDE.forEach(function (t) {
      rows.push([cell(T[t[0]], '', { bold: true, color: C.accent, underline: true }), cell(t[1], '', { color: C.ink, wrap: true }), cell(''), cell('')]);
      linkRows.push({ row: rows.length, col: 1, tab: T[t[0]] });
    });
    rows.push(blankRow(n));

    // how each number is worked out, with a worked example from the latest month whose numbers are all final
    var ex = formulaExample(ledger, settings);
    rows.push(fill([cell('How each number is worked out', '', SECTION)], n));
    if (ex) rows.push(fill([cell('Example column: ' + ex.label + ', all channels, all products (the latest month whose numbers are all final).', '', MUTED)], n));
    var fh = copy(HEAD); fh.wrap = false; fh.height = 28;
    rows.push([cell('Metric', '', fh), cell('Formula', '', fh), cell('Example', '', fh), cell('', '', fh)]);
    FORMULAS.forEach(function (f, i) {
      var b = i % 2 ? { bg: C.band } : {};
      var a = copy(b); a.bold = true;
      var w = copy(b); w.wrap = true;
      var e = copy(b); e.wrap = true; e.color = C.accent;
      rows.push([cell(f[0], '', a), cell(f[1], '', w), cell(ex ? f[2](ex.n, settings) : '', '', e), cell('', '', copy(b))]);
    });
    rows.push(fill([cell('Every total (platform, channel group, all channels) is total ÷ total, never an average of percentages. Blank = nothing to divide by.', '', MUTED)], n));
    rows.push(blankRow(n));
    rows.push(fill([cell('Data tabs at the end (' + LEDGER.dataTabs.map(function (k) { return T[k]; }).join(', ') +
      ') are filled by the menu. The only one to edit by hand is ' + T.codes + ' (which sub-channel a code belongs to).', '', MUTED)], n));
    rows.push(fill([cell('Built by a performance marketer with Claude (AI). Made-up data; no real company, brand or numbers.', '', MUTED)], n));
    return { name: T.home, widths: [190, 470, 380, 20], rows: rows, freezeRows: 0, freezeCols: 0, links: linkRows };
  }

  // [metric, formula in words, example(numbers, settings)]
  function rs(v) { return '₹' + fmtIN(v); }
  function pc(v, d) { return (v * 100).toFixed(d === undefined ? 1 : d) + '%'; }
  var FORMULAS = [
    ['Spend', 'Sum of ad spend from Google, Bing and Meta', function (x) { return rs(x.spend); }],
    ['Leads', 'Count of form fills (every lead is kept, even on an unknown code)', function (x) { return fmtIN(x.leads); }],
    ['CPL (cost per lead)', 'Spend ÷ Leads', function (x) { return rs(x.spend) + ' ÷ ' + fmtIN(x.leads) + ' = ' + rs(x.cpl); }],
    ['Qualified', 'Leads that got a call (final 7 days after the period ends)', function (x) { return fmtIN(x.qualified); }],
    ['Qualified %', 'Qualified ÷ Leads', function (x) { return fmtIN(x.qualified) + ' ÷ ' + fmtIN(x.leads) + ' = ' + pc(x.qualifiedPct); }],
    ['CPQL (cost per qualified lead)', 'Spend ÷ Qualified', function (x) { return rs(x.spend) + ' ÷ ' + fmtIN(x.qualified) + ' = ' + rs(x.cpql); }],
    ['Sales', 'Leads that bought (final 30 days after the period ends)', function (x) { return fmtIN(x.sales); }],
    ['Conversion % (CVR)', 'Sales ÷ Leads', function (x) { return fmtIN(x.sales) + ' ÷ ' + fmtIN(x.leads) + ' = ' + pc(x.conversionPct, 2); }],
    ['Commission (revenue)', 'Sale amount × commission % (Setup & Checks)', function (x, s) { return rs(x.commission / (s.commission_pct / 100)) + ' × ' + s.commission_pct + '% = ' + rs(x.commission); }],
    ['ROI', '(Commission − Spend) ÷ Spend', function (x) { return '(' + rs(x.commission) + ' − ' + rs(x.spend) + ') ÷ ' + rs(x.spend) + ' = ' + (x.roi >= 0 ? '+' : '') + pc(x.roi); }],
    ['CPL vs before', '(CPL now ÷ CPL in the period compared with) − 1', function (x) { return x.cplBefore ? '(' + rs(x.cpl) + ' ÷ ' + rs(x.cplBefore) + ') − 1 = ' + (x.cpl >= x.cplBefore ? '+' : '') + pc(x.cpl / x.cplBefore - 1) : ''; }],
    ['Pace (Month Targets)', 'Running spend ÷ running budget (budget spread evenly over the month)', function () { return 'Green within ±10%'; }],
    ['Projected month-end', 'So far ÷ days gone × days in the month', function () { return 'e.g. 1,000 leads by day 10 of a 30-day month: 1,000 ÷ 10 × 30 = 3,000'; }]
  ];
  function formulaExample(ledger, settings) {
    if (!ledger || !ledger.daily || !ledger.daily.length) return null;
    var list = Core.periodList('Month', ledger.asOf, ledger.firstDate), p = null;
    for (var i = 0; i < list.length; i++) if (Core.addDays(list[i].end, settings.sales_days) <= ledger.asOf) { p = list[i]; break; }
    if (!p) return null;
    var m = Core.reportModel(ledger, settings, { periodType: 'Month', period: p.label, product: 'All' });
    var t = m.rows[m.rows.length - 1], x = {};
    for (var k in t.now) x[k] = t.now[k] || 0;
    x.cplBefore = t.before && t.before.cpl;
    return { label: p.label, n: x };
  }

  // ================= Setup & Checks =================
  var STATUS_TONE = { Pass: 'good', Warn: 'warn', Fail: 'bad', Info: '' };
  function setupPage(settings, checkList) {
    var n = 6, rows = titleRows(T.setup, 'Can you trust the numbers? Every check runs on each Refresh data. Below them: the settings (change a yellow cell, then ' + LEDGER.menu + ' → Rebuild views).', n);
    rows.push(blankRow(n));
    var list = checkList || [];
    var counts = { Pass: 0, Warn: 0, Fail: 0, Info: 0 };
    list.forEach(function (c) { counts[c.status]++; });
    rows.push(fill([cell('Data checks', '', SECTION), cell(counts.Pass + ' pass · ' + counts.Warn + ' warn · ' + counts.Fail + ' fail', '', { color: C.ink, bold: true })], n));
    rows.push(['Check', 'Source', 'Result', 'Count', 'Status', 'How to fix'].map(function (h, i) { var s = copy(HEAD); if (i === 3) s.align = 'right'; if (i === 4) s.align = 'center'; return cell(h, '', s); }));
    if (!list.length) rows.push(fill([cell('Run ' + LEDGER.menu + ' → Refresh data to run the checks.', '', MUTED)], n));
    list.forEach(function (c, i) {
      var b = i % 2 ? { bg: C.band } : {}, tone = STATUS_TONE[c.status];
      var st = tone ? { bg: C[tone], color: C[tone + 'Ink'], bold: true, align: 'center' } : { bg: C.headerBg, color: C.ink, bold: true, align: 'center' };
      var w = copy(b); w.wrap = true;
      var m = copy(b); m.color = C.muted; m.wrap = true; m.size = 9;
      var r = copy(b); r.align = 'right';
      rows.push([cell(c.check, '', copy(b)), cell(c.source, '', copy(b)), cell(c.result, '', w), cell(c.count === '' ? '' : c.count, c.count === '' ? '' : 'int', r),
        cell(c.status, '', st), cell(c.fix, '', m)]);
    });
    rows.push(blankRow(n));

    rows.push(fill([cell('Settings', '', SECTION)], n));
    rows.push(['Setting', 'Key', 'Value', 'What it does', '', ''].map(function (h) { return cell(h, '', copy(HEAD)); }));
    LEDGER_DEFAULTS.forEach(function (d) {
      var key = d[0], v = key === 'as_of' ? (settings.asOf || d[2]) : key === 'data_link' ? settings.dataLink : settings[key];
      rows.push([cell(d[1], '', { bold: true }), cell(key, '', { color: C.muted, size: 8 }), cell(v, '', { bg: C.input, border: true, align: 'left' }), cell(d[3], '', { color: C.muted, size: 9 }), cell(''), cell('')]);
    });
    (settings.warnings || []).forEach(function (w) { rows.push(fill([cell(''), cell(''), cell('⚠️ ' + w, '', { color: C.badInk })], n)); });
    rows.push(fill([cell('A new as-of date or new maturity days need ' + LEDGER.menu + ' → Refresh data (the counts are redone).', '', MUTED)], n));
    rows.push(blankRow(n));

    rows.push(fill([cell('Sub-channels', '', SECTION)], n));
    rows.push(['Sub-channel', 'Platform', 'Counts as', 'Funnel', '', ''].map(function (h) { return cell(h, '', copy(HEAD)); }));
    LEDGER.subChannels.forEach(function (s) { rows.push([cell(s.name), cell(s.platform), cell(s.brand ? 'Brand' : 'Non-brand'), cell(s.funnel), cell(''), cell('')]); });
    rows.push(fill([cell('Which code belongs to which sub-channel is on the ' + T.codes + ' tab. Change its sub_channel column (use a name from this list), then ' +
      LEDGER.menu + ' → Refresh data. Your edits are kept on every refresh.', '', MUTED)], n));
    return { name: T.setup, widths: [250, 150, 300, 80, 90, 420], rows: rows, freezeRows: 0, freezeCols: 0 };
  }

  // ================= data tabs =================
  var DATA_HEADERS = {
    spend: ['date', 'tracking_code', 'platform', 'sub_channel', 'product', 'spend', 'impressions', 'clicks'],
    leads: ['date', 'tracking_code', 'platform', 'sub_channel', 'product', 'leads', 'qualified', 'sales', 'sale_amount', 'commission'],
    daily: ['date', 'platform', 'sub_channel', 'product', 'spend', 'impressions', 'clicks', 'leads', 'qualified', 'sales', 'sale_amount'],
    targetsData: ['month', 'sub_channel', 'product', 'budget_plan', 'cpl_target', 'leads_target'],
    codes: ['tracking_code', 'platform', 'sub_channel', 'product', 'campaign_id', 'campaign_name', 'adset_name', 'ad_name']
  };
  function dataTables(ledger) {
    return [
      { key: 'spend', name: T.spend, header: DATA_HEADERS.spend, rows: ledger.spend },
      { key: 'leads', name: T.leads, header: DATA_HEADERS.leads, rows: ledger.leads },
      { key: 'daily', name: T.daily, header: DATA_HEADERS.daily, rows: ledger.daily },
      { key: 'targetsData', name: T.targetsData, header: DATA_HEADERS.targetsData, rows: ledger.targets },
      { key: 'codes', name: T.codes, header: DATA_HEADERS.codes, rows: ledger.codes }
    ];
  }

  // ================= number formats =================
  var FORMATS = {
    rupee: '[>=10000000]"₹"##\\,##\\,##\\,##0;[>=100000]"₹"##\\,##\\,##0;"₹"##,##0',
    int: '[>=10000000]##\\,##\\,##\\,##0;[>=100000]##\\,##\\,##0;##,##0',
    dec1: '0.0', pct1: '0.0%', pct2: '0.00%'
  };
  function fmtIN(n) {
    var neg = n < 0, s = String(Math.round(Math.abs(n)));
    var last3 = s.slice(-3), rest = s.slice(0, -3);
    if (rest) last3 = ',' + last3;
    rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    return (neg ? '-' : '') + rest + last3;
  }
  function fmtValue(v, f) {
    if (v === '' || v === null || v === undefined) return '';
    if (typeof v !== 'number') return String(v);
    if (f === 'rupee') return '₹' + fmtIN(v);
    if (f === 'int') return fmtIN(v);
    if (f === 'dec1') return v.toFixed(1);
    if (f === 'pct1') return (v * 100).toFixed(1) + '%';
    if (f === 'pct2') return (v * 100).toFixed(2) + '%';
    return String(v);
  }

  return { channelReport: channelReport, trendsPage: trendsPage, targetsPage: targetsPage, summaryPage: summaryPage, home: home, setupPage: setupPage,
    dataTables: dataTables, ribbonSVG: ribbonSVG, FORMATS: FORMATS, fmtValue: fmtValue, fmtIN: fmtIN, REPORT_COLS: REPORT_COLS, CONTROL_ROW: CONTROL_ROW,
    DATA_HEADERS: DATA_HEADERS, shortLabel: shortLabel };
})();

if (typeof module !== 'undefined') module.exports = Layout;
