// Preview: draws the same pages as the Google Sheet (from layout.js) in a sheet-like page.
// Charts that Google Sheets draws itself are drawn here as simple SVG under the grid; the Trends tab also shows the ribbon chart.
(function () {
  var D = window.LEDGER_DATA, T = LEDGER.tabs, C = LEDGER.colors;
  var ledger = { asOf: D.asOf, firstDate: D.firstDate, latestDataDate: D.latestDataDate, daily: D.daily, targets: D.targets, checks: D.checks };
  var settings = Core.defaultSettings();
  var saved = D.saved.slice();
  var DEFAULTS = {
    report: { periodType: 'Month', period: '', compareTo: LEDGER.compareTo[0], product: 'All', saved: 'Live' },
    trends: { metric: 'CPL', grain: 'Week', product: 'All', ribbon: 'Leads' },
    targets: { month: '', day: '', product: 'All' },
    summary: { grain: 'Weekly', product: 'All' }
  };
  var choice = {};
  function resetChoices() { for (var k in DEFAULTS) choice[k] = Object.assign({}, DEFAULTS[k]); }
  resetChoices();
  var current = 'report';
  var wrap = document.getElementById('wrap');

  function pageFor(view) {
    var ch = choice[view];
    if (view === 'report') {
      var model = ch.saved !== 'Live' ? Core.modelFromSaved(saved, ch.saved) : null;
      if (!model) { ch.saved = 'Live'; model = Core.reportModel(ledger, settings, ch); }
      return Layout.channelReport(model, settings, D.refreshedAt, Core.savedList(saved));
    }
    if (view === 'trends') return Layout.trendsPage(Core.trendsModel(ledger, settings, ch));
    if (view === 'targets') return Layout.targetsPage(Core.targetsModel(ledger, settings, ch));
    if (view === 'summary') return Layout.summaryPage(Core.summaryModel(ledger, settings, ch), settings);
    if (view === 'home') return Layout.home(ledger, Core.health(ledger), D.refreshedAt, settings);
    return Layout.setupPage(settings, ledger.checks);
  }
  function viewOfTab(name) { for (var k in T) if (T[k] === name) return k; return null; }

  function colName(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function nextEmpty(row, c) { var n = row[c + 1]; return n && (n.v === '' || n.v === null) && !n.spark; }

  function sparkSVG(vals) {
    var pts = vals.map(function (v, i) { return v === null || v === '' ? null : [i, v]; }).filter(Boolean);
    if (pts.length < 2) return '';
    var min = Math.min.apply(null, pts.map(function (p) { return p[1]; })), max = Math.max.apply(null, pts.map(function (p) { return p[1]; }));
    var W = 100, H = 16, n = vals.length - 1 || 1;
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + (p[0] / n * W).toFixed(1) + ',' + (max === min ? H / 2 : H - (p[1] - min) / (max - min) * H).toFixed(1); }).join(' ');
    return '<svg viewBox="-2 -2 104 20" width="100" height="18"><path d="' + d + '" fill="none" stroke="' + C.accent + '" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  }

  // simple line chart for Month Targets (same columns the sheet's chart uses)
  function lineChart(page, ch) {
    var rows = page.rows.slice(ch.firstRow, ch.lastRow), names = ch.cols.slice(1).map(function (c) { return page.rows[ch.firstRow - 1][c - 1].v; });
    var series = ch.cols.slice(1).map(function (c) { return rows.map(function (r) { var v = r[c - 1].v; return typeof v === 'number' ? v : null; }); });
    var all = [].concat.apply([], series).filter(function (v) { return v !== null; });
    var max = Math.max.apply(null, all.concat([1])), W = 520, H = 240, L = 70, B = 30, Tp = 30, n = rows.length - 1 || 1;
    var out = ['<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" style="background:#fff;border:1px solid ' + C.line + ';border-radius:6px">'];
    out.push('<text x="12" y="20" font-size="12" font-weight="600" fill="' + C.ink + '">' + esc(ch.title) + '</text>');
    [0, 0.5, 1].forEach(function (f) {
      var y = H - B - f * (H - B - Tp);
      out.push('<line x1="' + L + '" x2="' + (W - 120) + '" y1="' + y + '" y2="' + y + '" stroke="#E6E9E8"/>');
      out.push('<text x="' + (L - 6) + '" y="' + (y + 4) + '" font-size="10" text-anchor="end" fill="' + C.muted + '">' + esc(Layout.fmtValue(max * f, names[0].indexOf('spend') >= 0 ? 'rupee' : 'int')) + '</text>');
    });
    series.forEach(function (s, i) {
      var d = '', started = false;
      s.forEach(function (v, j) {
        if (v === null) return;
        var x = L + j / n * (W - 120 - L), y = H - B - v / max * (H - B - Tp);
        d += (started ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1) + ' '; started = true;
      });
      out.push('<path d="' + d + '" fill="none" stroke="' + ch.colors[i] + '" stroke-width="2" ' + (i ? 'stroke-dasharray="5 4"' : '') + '/>');
      out.push('<line x1="' + (W - 110) + '" x2="' + (W - 92) + '" y1="' + (40 + i * 18) + '" y2="' + (40 + i * 18) + '" stroke="' + ch.colors[i] + '" stroke-width="2" ' + (i ? 'stroke-dasharray="5 4"' : '') + '/>');
      out.push('<text x="' + (W - 88) + '" y="' + (44 + i * 18) + '" font-size="10" fill="' + C.ink + '">' + esc(names[i]) + '</text>');
    });
    out.push('<text x="' + L + '" y="' + (H - 10) + '" font-size="10" fill="' + C.muted + '">' + esc(rows[0][0].v) + '</text>');
    out.push('<text x="' + (W - 120) + '" y="' + (H - 10) + '" font-size="10" text-anchor="end" fill="' + C.muted + '">' + esc(rows[rows.length - 1][0].v) + '</text>');
    out.push('</svg>');
    return out.join('');
  }

  // phones: slimmer row numbers and a narrower frozen name column, so the numbers show without swiping
  var PHONE_NAME_COL = 118;
  function isPhone() { return typeof window.innerWidth === 'number' && window.innerWidth < 600; }
  var wasPhone = isPhone();
  if (window.addEventListener) window.addEventListener('resize', function () { if (isPhone() !== wasPhone) { wasPhone = isPhone(); draw(); } });

  function draw() {
    var page = pageFor(current);
    var phone = isPhone(), rhW = phone ? 26 : 38, widths = page.widths.slice();
    if (phone && page.freezeCols) widths[0] = Math.min(widths[0], PHONE_NAME_COL);
    // an exact table width makes the browser keep the set column widths (otherwise a long note stretches column A)
    var total = widths.reduce(function (a, w) { return a + w; }, rhW);
    var N = widths.length, html = ['<table class="grid' + (phone ? ' phone' : '') + '" style="width:' + total + 'px"><colgroup><col style="width:' + rhW + 'px">'];
    widths.forEach(function (w) { html.push('<col style="width:' + w + 'px">'); });
    html.push('</colgroup><thead><tr><td class="rh"></td>');
    for (var c = 0; c < N; c++) html.push('<td>' + colName(c) + '</td>');
    html.push('</tr></thead><tbody>');
    var controls = {}, links = {};
    (page.controls || []).forEach(function (ct) { controls[ct.row + ':' + ct.col] = ct; });
    (page.links || []).forEach(function (l) { links[l.row + ':' + l.col] = l.tab; });
    var top = 20, tops = [], heights = [];
    page.rows.forEach(function (row) {
      var h = 22; row.forEach(function (cl) { if (cl.s && cl.s.height > h) h = cl.s.height; });
      tops.push(top); heights.push(h); top += h;
    });
    page.rows.forEach(function (row, r) {
      var frozenRow = page.freezeRows && r < page.freezeRows;
      html.push('<tr style="height:' + heights[r] + 'px"><td class="rh' + (frozenRow ? ' frz' : '') + '" style="' + (frozenRow ? 'top:' + tops[r] + 'px' : '') + '">' + (r + 1) + '</td>');
      for (var c = 0; c < N; c++) {
        var cl = row[c] || { v: '', s: {} }, s = cl.s || {};
        var css = ['background:' + (s.bg || '#fff'), 'color:' + (s.color || C.ink), 'font-size:' + Math.round((s.size || 10) * 1.3) + 'px'];
        if (s.bold) css.push('font-weight:600');
        if (s.italic) css.push('font-style:italic');
        if (s.underline) css.push('text-decoration:underline');
        css.push('text-align:' + (s.align || 'left'));
        if (s.borderBottom) css.push('border-bottom:2px solid ' + C.accent);
        if (s.borderTop) css.push('border-top:2px solid ' + C.accent);
        if (s.border) css.push('box-shadow: inset 0 0 0 1px ' + C.line);
        var cls = [];
        if (s.wrap) cls.push('wrap');
        if (!s.wrap && typeof cl.v === 'string' && cl.v && (s.align || 'left') === 'left' && nextEmpty(row, c)) cls.push('overflow');
        if (frozenRow) { cls.push('frz'); css.push('top:' + tops[r] + 'px'); }
        if (page.freezeCols && c < page.freezeCols) { cls.push('frzc'); css.push('left:' + rhW + 'px'); }
        var key = (r + 1) + ':' + (c + 1), inner;
        if (controls[key]) {
          var ct = controls[key];
          inner = '<select data-key="' + ct.key + '">' + ct.list.map(function (o) { return '<option' + (o === cl.v ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>';
        } else if (cl.spark) inner = sparkSVG(cl.spark);
        else {
          inner = esc(Layout.fmtValue(cl.v, cl.f));
          if (links[key]) inner = '<a data-tab="' + esc(links[key]) + '">' + inner + '</a>';
        }
        html.push('<td class="' + cls.join(' ') + '" style="' + css.join(';') + '"' + (cl.note ? ' title="' + esc(cl.note) + '"' : '') + '>' + inner + '</td>');
      }
      html.push('</tr>');
    });
    for (var extra = 0; extra < 4; extra++) {
      html.push('<tr><td class="rh">' + (page.rows.length + extra + 1) + '</td>');
      for (var e = 0; e < N; e++) html.push('<td></td>');
      html.push('</tr>');
    }
    html.push('</tbody></table>');
    // charts (in the sheet they float beside the tables)
    var charts = [];
    if (page.ribbon) charts.push('<div class="chart wide" id="ribbon"><div class="ctitle">Channel ribbon: ' + esc(page.ribbon.metric.toLowerCase()) +
      ' by sub-channel, biggest on top each ' + (choice.trends.grain === 'Month' ? 'month' : 'week') + '. Labels: value (share) and change vs the one before. ' +
      '<span class="cnote">In Google Sheets: ' + LEDGER.menu + ' → Channel ribbon. The sheet itself shows a 100% stacked chart of the same table.</span></div>' + Layout.ribbonSVG(page.ribbon, { width: 980, height: 520 }) + '</div>');
    (page.charts || []).forEach(function (ch) { if (ch.kind === 'line') charts.push('<div class="chart">' + lineChart(page, ch) + '</div>'); });
    if (charts.length) html.push('<div class="charts">' + charts.join('') + '</div>');
    wrap.innerHTML = html.join('');

    wrap.querySelectorAll('select').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var ch = choice[current], k = sel.dataset.key;
        ch[k] = sel.value;
        if (current === 'report') { if (k === 'periodType') ch.period = ''; if (k !== 'saved') ch.saved = 'Live'; }
        if (current === 'targets' && k === 'month') ch.day = '';
        draw();
      });
    });
    wrap.querySelectorAll('a[data-tab]').forEach(function (a) { a.addEventListener('click', function () { open(viewOfTab(a.dataset.tab)); }); });
  }

  function open(view) { current = view; drawTabs(); draw(); wrap.scrollTop = 0; }
  function drawTabs() {
    var el = document.getElementById('tabs'), html = [];
    LEDGER.viewTabs.forEach(function (k) { html.push('<button class="' + (k === current ? 'on' : '') + '" data-tab="' + esc(T[k]) + '">' + esc(T[k]) + '</button>'); });
    LEDGER.dataTabs.forEach(function (k) { html.push('<button class="data" title="Data tab (in the real sheet)">' + T[k] + '</button>'); });
    el.innerHTML = html.join('');
    el.querySelectorAll('button[data-tab]').forEach(function (b) { b.addEventListener('click', function () { open(viewOfTab(b.dataset.tab)); }); });
  }

  var toastTimer;
  function toast(t) { var el = document.getElementById('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.remove('on'); }, 3000); }
  var menu = document.getElementById('ledgerMenu'), drop = document.getElementById('ledgerDrop');
  menu.addEventListener('click', function (e) { e.stopPropagation(); var on = drop.style.display === 'block'; drop.style.display = on ? 'none' : 'block'; menu.classList.toggle('open', !on); });
  document.addEventListener('click', function () { drop.style.display = 'none'; menu.classList.remove('open'); });
  drop.addEventListener('click', function (e) {
    var act = e.target.dataset.act;
    if (act === 'reset') { resetChoices(); saved = D.saved.slice(); open('report'); toast('Choices are back to the defaults.'); }
    else if (act === 'refresh') toast('In the real sheet this re-reads the CSV tabs and runs the checks. The preview uses the bundled data.');
    else if (act === 'rebuild') { draw(); toast('Views rebuilt.'); }
    else if (act === 'save') {
      var ch = Object.assign({}, choice.report, { saved: 'Live' }), model = Core.reportModel(ledger, settings, ch), d = new Date();
      var label = Core.nice(Core.iso(d)) + ', ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2);
      saved = saved.concat(Core.snapshotRows(model, label).map(function (r) { return r.map(String); }));
      open('report'); toast('Saved. Open it from "Saved on" (this preview forgets it when you close the page).');
    }
    else if (act === 'ribbon') { open('trends'); var r = document.getElementById('ribbon'); if (r && r.scrollIntoView) r.scrollIntoView(); }
    else if (act === 'help') toast('Pick values in the white boxes at the top of each tab. Grey ⏳ = still maturing.');
  });

  drawTabs();
  draw();
})();
