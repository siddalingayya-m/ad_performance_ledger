// Ad Performance Ledger - paste this whole file into Extensions > Apps Script (Code.gs).
// Built by scripts/build.rb from src/ and apps-script/Sheet.js. Do not edit here.

// Ad Performance Ledger - settings and fixed lists.
// Everything a person might want to change lives in LEDGER_DEFAULTS and is copied onto the Settings tab,
// where it can be edited. The sheet reads the Settings tab back on every run.

var LEDGER = {
  name: 'Ad Performance Ledger',
  menu: 'Ledger',
  tabs: {
    home: '\u{1F3E0} Home',
    report: '\u{1F4CA} Channel Report',
    trends: '\u{1F4C8} Trends',
    targets: '\u{1F3AF} Month Targets',
    summary: '\u{1F5D2}\uFE0F Leadership Summary',
    setup: '\u2699\uFE0F Setup & Checks',
    spend: 'data_spend',
    leads: 'data_leads',
    daily: 'data_daily',
    targetsData: 'data_targets',
    codes: 'data_codes',
    history: 'data_saved',
    meta: 'data_meta'          // hidden: facts saved at refresh time
  },
  viewTabs: ['home', 'report', 'trends', 'targets', 'summary', 'setup'],
  dataTabs: ['spend', 'leads', 'daily', 'targetsData', 'codes', 'history'],
  // Source files (the shared dummy data). A tab with this exact name, or a file at the data link, is read on refresh.
  sources: ['dim_tracking_codes', 'search_daily', 'meta_daily', 'youtube_daily', 'leads', 'targets_monthly'],
  // Trends
  trendMetrics: ['CPL', 'Leads', 'Spend', 'Qualified %', 'CPQL', 'Conversion %', 'ROI'],
  ribbonMetrics: ['Leads', 'Spend', 'Qualified', 'Sales'],
  trendLength: { Week: 12, Month: 13 },
  ribbonLength: { Week: 6, Month: 6 },
  // one fixed colour per sub-channel for the ribbon and the stacked chart (same order as subChannels)
  seriesColors: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948', '#8a8a85'],
  platforms: ['Google', 'Bing', 'Meta'],
  // Sub-channels in report order. brand: counts as Brand in the leadership split. funnel: lead-gen or awareness.
  subChannels: [
    { name: 'Google Brand', platform: 'Google', brand: true, funnel: 'Lead-gen' },
    { name: 'Google Generic', platform: 'Google', brand: false, funnel: 'Lead-gen' },
    { name: 'Google Competitor', platform: 'Google', brand: false, funnel: 'Lead-gen' },
    { name: 'Google YouTube', platform: 'Google', brand: false, funnel: 'Awareness' },
    { name: 'Bing Brand', platform: 'Bing', brand: true, funnel: 'Lead-gen' },
    { name: 'Bing Generic', platform: 'Bing', brand: false, funnel: 'Lead-gen' },
    { name: 'Meta Leadgen', platform: 'Meta', brand: false, funnel: 'Lead-gen' },
    { name: 'Meta Sales', platform: 'Meta', brand: false, funnel: 'Lead-gen' },
    { name: 'Meta Awareness', platform: 'Meta', brand: false, funnel: 'Awareness' }
  ],
  unmapped: 'Unmapped codes',
  products: ['All', 'P1', 'P2'],
  periodTypes: ['Day', 'Week', 'Month'],
  compareTo: ['Previous period', 'Same period last year'],
  dayListLength: 120,      // how many recent days the Day dropdown offers
  // Look
  font: 'Lexend',
  colors: {
    accent: '#1E4D40',      // deep forest green: title bar, header text, controls
    accentSoft: '#E6EFEB',  // control strip and platform subtotal rows
    total: '#D3E3DC',       // grand total row
    headerBg: '#F3F5F4',
    band: '#FAFBFA',
    line: '#DDE3E0',
    ink: '#1F2623',
    muted: '#515D58',       // maturing numbers
    good: '#D8EEDD', goodInk: '#17592E',
    warn: '#FBEBC8', warnInk: '#704800',
    bad: '#F7D9D6', badInk: '#8F2118',
    input: '#FFF7D6'        // cells the user can edit
  }
};

var LEDGER_DEFAULTS = [
  // key, label, value, note
  ['as_of', 'As-of date', 'Latest data date', 'The "today" the numbers are read at. Leave as "Latest data date", or type a date (YYYY-MM-DD).'],
  ['qualified_days', 'Qualified leads are final after (days)', 7, 'A call can happen up to this many days after the lead.'],
  ['sales_days', 'Sales are final after (days)', 30, 'A sale can happen up to this many days after the lead.'],
  ['commission_pct', 'Commission (% of sale amount)', 30, 'Revenue = this % of the sale amount. ROI = (commission - spend) / spend.'],
  ['cpl_green_below', 'CPL is green below (\u20B9)', 1500, 'CPL colour band.'],
  ['cpl_red_above', 'CPL is red above (\u20B9)', 2500, 'Between the two = amber.'],
  ['cpl_target_p1', 'CPL target, P1 (\u20B9)', 1000, 'Used in the Leadership Summary target column.'],
  ['cpl_target_p2', 'CPL target, P2 (\u20B9)', 800, 'Used in the Leadership Summary target column.'],
  ['data_link', 'Data link (folder with the CSV files)', '', 'Optional. A public web folder holding the source CSVs. Blank = read the source tabs in this sheet.']
];

if (typeof module !== 'undefined') module.exports = { LEDGER: LEDGER, LEDGER_DEFAULTS: LEDGER_DEFAULTS };

// Ad Performance Ledger - the logic. No Google calls in here, so the same file runs in
// Google Sheets, in the preview page and in the tests.
//
// Flow: source tables -> buildLedger() -> tidy tables (spend, leads, daily cube)
//       daily cube + settings + the four dropdown choices -> reportModel() -> layout.js draws it.

var Core = (function () {
  var DAY = 86400000;

  // ---------- small helpers ----------
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // Any date-like value -> 'YYYY-MM-DD' (or '' if it can't be read).
  function iso(v) {
    if (v === null || v === undefined || v === '') return '';
    if (Object.prototype.toString.call(v) === '[object Date]') {
      if (isNaN(v.getTime())) return '';
      return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    }
    var s = String(v).replace(/[\u00A0\u200B]/g, ' ').trim();
    var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]);
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);            // day first: 14/03/2026
    if (m) return m[3] + '-' + pad(+m[2]) + '-' + pad(+m[1]);
    return '';
  }
  function toTime(d) { var p = d.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function fromTime(t) { var d = new Date(t); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function addDays(d, n) { return fromTime(toTime(d) + n * DAY); }
  function daysBetween(a, b) { return Math.round((toTime(b) - toTime(a)) / DAY); }
  function weekday(d) { return (new Date(toTime(d)).getUTCDay() + 6) % 7; } // Mon = 0
  function mondayOf(d) { return addDays(d, -weekday(d)); }
  function monthStart(d) { return d.slice(0, 8) + '01'; }
  function monthEnd(d) {
    var y = +d.slice(0, 4), m = +d.slice(5, 7);
    return fromTime(Date.UTC(y, m, 1) - DAY);
  }
  function addMonths(d, n) {
    var y = +d.slice(0, 4), m = +d.slice(5, 7) - 1 + n;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + pad(m + 1) + '-01';
  }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function nice(d) { return +d.slice(8, 10) + ' ' + MONTHS[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4); }
  function niceMonth(d) { return MONTHS[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4); }

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var s = String(v).replace(/[\u20B9,\s]/g, '');
    if (s === '') return 0;
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }
  function text(v) { return v === null || v === undefined ? '' : String(v).trim().replace(/\.0$/, ''); }
  function blankNum(v) { return v === null || v === undefined || String(v).trim() === ''; }

  // ---------- reading tables ----------
  // CSV text -> [[cell, ...], ...] (handles quotes and commas inside quotes)
  function parseCSV(str) {
    var rows = [], row = [], cell = '', q = false, i, c;
    str = String(str).replace(/^\uFEFF/, '');
    for (i = 0; i < str.length; i++) {
      c = str[i];
      if (q) {
        if (c === '"') { if (str[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && str[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  // [[header...], [row...]] -> [{header: value}]
  function objects(grid) {
    if (!grid || !grid.length) return [];
    var head = grid[0].map(function (h) { return String(h).trim().toLowerCase(); });
    var out = [];
    for (var r = 1; r < grid.length; r++) {
      var o = {}, empty = true;
      for (var c = 0; c < head.length; c++) {
        o[head[c]] = grid[r][c];
        if (grid[r][c] !== '' && grid[r][c] !== null && grid[r][c] !== undefined) empty = false;
      }
      if (!empty) out.push(o);
    }
    return out;
  }

  // Settings tab rows [key, label, value, note] -> settings object, with safe fallbacks.
  function readSettings(rows) {
    var s = { warnings: [] }, given = {};
    var known = {};
    LEDGER_DEFAULTS.forEach(function (d) { known[d[0]] = true; });
    // the key may sit in the first or second column (the Setup tab shows the label first)
    (rows || []).forEach(function (r) {
      if (!r) return;
      if (known[String(r[0]).trim()]) given[String(r[0]).trim()] = r[2];
      else if (known[String(r[1]).trim()]) given[String(r[1]).trim()] = r[2];
    });
    LEDGER_DEFAULTS.forEach(function (d) {
      var key = d[0], def = d[2], v = given.hasOwnProperty(key) ? given[key] : def;
      if (key === 'as_of') {
        var a = iso(v);
        s.asOf = a || '';  // '' = latest data date
        if (!a && v !== '' && String(v).trim() !== def) s.warnings.push(d[1] + ': "' + v + '" is not a date, so the latest data date is used.');
      } else if (key === 'data_link') {
        s.dataLink = text(v);
      } else {
        var n = (typeof v === 'number') ? v : /^\s*[\u20B9]?\s*\d[\d,]*(\.\d+)?\s*%?\s*$/.test(String(v)) ? num(String(v).replace('%', '')) : NaN;
        if (!(n >= 0) || (key.indexOf('_days') > 0 && (n > 365 || n !== Math.round(n)))) {
          if (!blankNum(v)) s.warnings.push(d[1] + ': "' + v + '" is not allowed, so ' + def + ' is used.');
          n = def;
        }
        s[key] = n;
      }
    });
    if (s.cpl_red_above < s.cpl_green_below) {
      s.warnings.push('The red CPL line is below the green one, so the defaults are used.');
      s.cpl_green_below = 1500; s.cpl_red_above = 2500;
    }
    return s;
  }
  function defaultSettings() { return readSettings([]); }

  // ---------- build the tidy tables ----------
  // src: { dim_tracking_codes, search_daily, meta_daily, youtube_daily, leads, targets_monthly, budget_monthly, budgets_daily }
  // each a grid ([[header], [row]...]). Returns the tidy tables and facts for the Data Check.
  function buildLedger(src, settings) {
    settings = settings || defaultSettings();
    var subInfo = {};
    LEDGER.subChannels.forEach(function (s) { subInfo[s.name] = s; });

    // 1. code -> sub-channel mapping
    var codes = {}, codeRows = [], codeExtra = {};
    objects(src.dim_tracking_codes).forEach(function (o) {
      var code = text(o.tracking_code);
      if (!code) return;
      var sub = text(o.sub_channel);
      var platform = subInfo[sub] ? subInfo[sub].platform : text(o.platform);
      codes[code] = { platform: platform, sub: sub, product: text(o.product), campaign: text(o.campaign_name) };
      codeExtra[code] = [text(o.campaign_id), text(o.campaign_name), text(o.adset_name), text(o.ad_name)];
    });
    // edits made on the data_codes tab win over the source file (that is how a person fixes a mapping)
    var over = src.overrides || {};
    Object.keys(over).forEach(function (code) {
      var sub = text(over[code]);
      if (!sub) return;
      var info = subInfo[sub];
      if (codes[code]) { codes[code].sub = sub; codes[code].platform = info ? info.platform : codes[code].platform; }
      else codes[code] = { platform: info ? info.platform : 'Other', sub: sub, product: '', campaign: '' };
    });
    codeRows = Object.keys(codes).sort().map(function (code) {
      var m = codes[code], extra = codeExtra[code] || ['', '', '', ''];
      return [code, m.platform, m.sub, m.product].concat(extra);
    });
    function mapCode(code) {
      var m = codes[code];
      if (m && subInfo[m.sub]) return m;
      return { platform: 'Other', sub: LEDGER.unmapped, product: m ? m.product : '', campaign: '' };
    }

    // 2. spend: one row per date x code. A repeated date x code replaces the earlier row (never adds twice).
    var spendMap = {}, facts = { duplicateSpendRows: 0, spendRowsBySource: {}, datesBySource: {}, unknownSpendCodes: {} };
    function addSpend(name, grid, platformOf) {
      var rows = objects(grid), dates = {};
      facts.spendRowsBySource[name] = rows.length;
      rows.forEach(function (o) {
        var d = iso(o.date), code = text(o.tracking_code);
        if (!d || !code) return;
        var key = d + '|' + code;
        if (spendMap[key]) facts.duplicateSpendRows++;
        var m = mapCode(code);
        if (m.sub === LEDGER.unmapped) facts.unknownSpendCodes[code] = true;
        spendMap[key] = { date: d, code: code, platform: m.platform, sub: m.sub, product: m.product,
          spend: num(o.spend), impressions: num(o.impressions), clicks: num(o.clicks), source: platformOf(o) };
        dates[d] = true;
      });
      facts.datesBySource[name] = Object.keys(dates).sort();
    }
    addSpend('search_daily', src.search_daily, function (o) { return text(o.platform) || 'Google'; });
    addSpend('meta_daily', src.meta_daily, function () { return 'Meta'; });
    addSpend('youtube_daily', src.youtube_daily, function () { return 'Google'; });

    // 3. as-of date: the Settings date, or the latest date that has any data
    var latest = '';
    Object.keys(spendMap).forEach(function (k) { if (spendMap[k].date > latest) latest = spendMap[k].date; });
    var leadObjs = objects(src.leads);
    leadObjs.forEach(function (o) { var d = iso(o.lead_date); if (d > latest) latest = d; });
    var asOf = settings.asOf || latest;

    // 4. leads: one row per date x code x product, counted as of the as-of date. Every lead is kept.
    var leadMap = {}, leadDates = {};
    facts.unmappedLeads = 0; facts.unmappedLeadCodes = {}; facts.leadRows = leadObjs.length; facts.leadsAfterAsOf = 0;
    var share = settings.commission_pct / 100;
    leadObjs.forEach(function (o) {
      var d = iso(o.lead_date), code = text(o.tracking_code);
      if (!d) return;
      if (d > asOf) { facts.leadsAfterAsOf++; return; }
      var m = mapCode(code), product = text(o.product) || m.product || '';
      if (m.sub === LEDGER.unmapped) { facts.unmappedLeads++; facts.unmappedLeadCodes[code] = (facts.unmappedLeadCodes[code] || 0) + 1; }
      var key = d + '|' + code + '|' + product;
      var r = leadMap[key] || (leadMap[key] = { date: d, code: code, platform: m.platform, sub: m.sub, product: product,
        leads: 0, qualified: 0, sales: 0, saleAmount: 0 });
      r.leads++;
      if (!blankNum(o.qualified_after_days) && addDays(d, num(o.qualified_after_days)) <= asOf) r.qualified++;
      if (!blankNum(o.sale_after_days) && addDays(d, num(o.sale_after_days)) <= asOf) { r.sales++; r.saleAmount += num(o.sale_amount); }
      leadDates[d] = true;
    });
    facts.datesBySource.leads = Object.keys(leadDates).sort();

    // 5. leads with no spend on that day (kept, just counted for the Data Check)
    facts.leadsWithoutSpend = 0;
    Object.keys(leadMap).forEach(function (k) {
      var r = leadMap[k];
      if (!spendMap[r.date + '|' + r.code]) facts.leadsWithoutSpend += r.leads;
    });

    // 6. daily cube: date x sub-channel x product (what every view reads)
    var cube = {};
    function cell(d, sub, product, platform) {
      var key = d + '|' + sub + '|' + product;
      return cube[key] || (cube[key] = { date: d, platform: platform, sub: sub, product: product,
        spend: 0, impressions: 0, clicks: 0, leads: 0, qualified: 0, sales: 0, saleAmount: 0 });
    }
    var spendRows = Object.keys(spendMap).sort().map(function (k) {
      var r = spendMap[k];
      if (r.date <= asOf) {
        var c = cell(r.date, r.sub, r.product, r.platform);
        c.spend += r.spend; c.impressions += r.impressions; c.clicks += r.clicks;
      }
      return [r.date, r.code, r.platform, r.sub, r.product, round2(r.spend), r.impressions, r.clicks];
    });
    var leadRows = Object.keys(leadMap).sort().map(function (k) {
      var r = leadMap[k], c = cell(r.date, r.sub, r.product, r.platform);
      c.leads += r.leads; c.qualified += r.qualified; c.sales += r.sales; c.saleAmount += r.saleAmount;
      return [r.date, r.code, r.platform, r.sub, r.product, r.leads, r.qualified, r.sales, r.saleAmount, round2(r.saleAmount * share)];
    });
    var dailyRows = Object.keys(cube).sort().map(function (k) {
      var c = cube[k];
      return [c.date, c.platform, c.sub, c.product, round2(c.spend), c.impressions, c.clicks, c.leads, c.qualified, c.sales, c.saleAmount];
    });

    // 7. monthly plan (budget, CPL target, leads target per sub-channel and product), used by Month Targets and Leadership Summary
    var targetRows = objects(src.targets_monthly).map(function (o) {
      return [monthKey(o.month), text(o.sub_channel), text(o.product), num(o.budget_plan), num(o.cpl_target), num(o.leads_target)];
    });
    facts.sourcesFound = LEDGER.sources.filter(function (s) { return src[s] && src[s].length > 1; });
    facts.sourceRows = {};
    LEDGER.sources.forEach(function (s) { facts.sourceRows[s] = src[s] ? Math.max(src[s].length - 1, 0) : 0; });

    var first = dailyRows.length ? dailyRows[0][0] : asOf;
    var ledger = {
      asOf: asOf, firstDate: first, latestDataDate: latest, facts: facts,
      codes: codeRows, spend: spendRows, leads: leadRows, daily: dailyRows, targets: targetRows
    };
    ledger.checks = checks(ledger, settings);
    return ledger;
  }
  function monthKey(v) { var d = iso(v); return d ? d.slice(0, 7) : text(v); }   // a month imported as a date -> YYYY-MM
  function round2(n) { return Math.round(n * 100) / 100; }

  // ---------- periods ----------
  function periodOf(type, start, asOf) {
    var end = type === 'Day' ? start : type === 'Week' ? addDays(start, 6) : monthEnd(start);
    var label = type === 'Day' ? nice(start)
      : type === 'Week' ? weekLabel(start, end)
      : niceMonth(start);
    var complete = end <= asOf;
    if (!complete) label += ' (so far)';
    return { type: type, start: start, end: end, label: label, complete: complete };
  }
  function weekLabel(a, b) {
    if (a.slice(0, 7) === b.slice(0, 7)) return +a.slice(8) + '\u2013' + nice(b);
    if (a.slice(0, 4) === b.slice(0, 4)) return +a.slice(8) + ' ' + MONTHS[+a.slice(5, 7) - 1] + ' \u2013 ' + nice(b);
    return nice(a) + ' \u2013 ' + nice(b);
  }
  // Newest first. Only periods that have started on or before the as-of date and end on or after the first data date.
  function periodList(type, asOf, firstDate) {
    var out = [], start;
    if (type === 'Day') {
      for (var i = 0; i < LEDGER.dayListLength; i++) {
        var d = addDays(asOf, -i);
        if (d < firstDate) break;
        out.push(periodOf('Day', d, asOf));
      }
    } else if (type === 'Week') {
      for (start = mondayOf(asOf); addDays(start, 6) >= firstDate; start = addDays(start, -7)) out.push(periodOf('Week', start, asOf));
    } else {
      for (start = monthStart(asOf); monthEnd(start) >= firstDate; start = addMonths(start, -1)) out.push(periodOf('Month', start, asOf));
    }
    return out;
  }
  function findPeriod(type, label, asOf, firstDate) {
    var list = periodList(type, asOf, firstDate);
    for (var i = 0; i < list.length; i++) if (list[i].label === label) return list[i];
    return null;
  }
  function latestComplete(type, asOf, firstDate) {
    var list = periodList(type, asOf, firstDate);
    for (var i = 0; i < list.length; i++) if (list[i].complete) return list[i];
    return list[0] || null;
  }
  function comparePeriod(p, mode, asOf) {
    var start;
    if (mode === 'Same period last year') start = p.type === 'Month' ? addMonths(p.start, -12) : addDays(p.start, -364);
    else start = p.type === 'Day' ? addDays(p.start, -1) : p.type === 'Week' ? addDays(p.start, -7) : addMonths(p.start, -1);
    var c = periodOf(p.type, start, asOf);
    if (!p.complete) {   // a part-finished period is compared with the same number of days
      c.end = addDays(c.start, daysBetween(p.start, asOf));
      c.label = c.label.replace(' (so far)', '') + ' (same days)';
    }
    return c;
  }

  // ---------- metrics ----------
  function emptySum() { return { spend: 0, impressions: 0, clicks: 0, leads: 0, qualified: 0, sales: 0, saleAmount: 0 }; }
  function addTo(a, b) { for (var k in a) a[k] += b[k] || 0; }
  // every ratio is total / total; anything that would be 0 or impossible is null (shown blank)
  function metrics(t, settings) {
    var share = settings.commission_pct / 100, commission = t.saleAmount * share;
    function ratio(a, b) { return b > 0 && a > 0 ? a / b : null; }
    return {
      spend: t.spend || null, leads: t.leads || null, cpl: ratio(t.spend, t.leads),
      qualified: t.qualified || null, qualifiedPct: ratio(t.qualified, t.leads), cpql: ratio(t.spend, t.qualified),
      sales: t.sales || null, conversionPct: ratio(t.sales, t.leads), commission: commission || null,
      roi: t.spend > 0 ? (commission - t.spend) / t.spend : null
    };
  }

  // Sum the cube for a period: { subName: sum }. product 'All' = every product.
  function sumPeriod(daily, start, end, product) {
    var out = {};
    for (var i = 0; i < daily.length; i++) {
      var r = daily[i];   // [date, platform, sub, product, spend, impressions, clicks, leads, qualified, sales, saleAmount]
      var d = typeof r[0] === 'string' ? r[0] : iso(r[0]);
      if (d < start || d > end) continue;
      if (product !== 'All' && r[3] !== product) continue;
      var s = out[r[2]] || (out[r[2]] = emptySum());
      s.spend += num(r[4]); s.impressions += num(r[5]); s.clicks += num(r[6]); s.leads += num(r[7]);
      s.qualified += num(r[8]); s.sales += num(r[9]); s.saleAmount += num(r[10]);
    }
    return out;
  }

  // The Channel Report: choice = { periodType, period (label), compareTo, product }
  function reportModel(ledger, settings, choice) {
    var asOf = ledger.asOf, first = ledger.firstDate, notes = [];
    var type = LEDGER.periodTypes.indexOf(choice.periodType) >= 0 ? choice.periodType : 'Month';
    var p = choice.period ? findPeriod(type, choice.period, asOf, first) : null;
    if (!p) { if (choice.period) notes.push('That period is not in the list, so the latest complete one is shown.'); p = latestComplete(type, asOf, first); }
    var mode = LEDGER.compareTo.indexOf(choice.compareTo) >= 0 ? choice.compareTo : LEDGER.compareTo[0];
    var product = LEDGER.products.indexOf(choice.product) >= 0 ? choice.product : 'All';
    var c = comparePeriod(p, mode, asOf);
    var endCut = p.end > asOf ? asOf : p.end;
    var cur = sumPeriod(ledger.daily, p.start, endCut, product), prev = sumPeriod(ledger.daily, c.start, c.end, product);
    var hasPrev = c.end >= first;

    var rows = [], grand = emptySum(), grandPrev = emptySum();
    function row(kind, name, platform, s, sp) {
      var m = metrics(s, settings), mp = metrics(sp, settings);
      return { kind: kind, name: name, platform: platform, now: m, before: mp,
        cplChange: hasPrev && m.cpl !== null && mp.cpl !== null ? m.cpl / mp.cpl - 1 : null };
    }
    LEDGER.platforms.forEach(function (pl) {
      var subs = LEDGER.subChannels.filter(function (s) { return s.platform === pl; });
      var tot = emptySum(), totPrev = emptySum(), subRows = [];
      subs.forEach(function (s) {
        var a = cur[s.name] || emptySum(), b = prev[s.name] || emptySum();
        addTo(tot, a); addTo(totPrev, b);
        subRows.push(row('sub', s.name, pl, a, b));
      });
      rows.push(row('platform', pl, pl, tot, totPrev));
      rows = rows.concat(subRows);
      addTo(grand, tot); addTo(grandPrev, totPrev);
    });
    var un = cur[LEDGER.unmapped] || emptySum(), unPrev = prev[LEDGER.unmapped] || emptySum();
    addTo(grand, un); addTo(grandPrev, unPrev);
    rows.push(row('unmapped', LEDGER.unmapped, 'Other', un, unPrev));
    rows.push(row('total', 'All channels', '', grand, grandPrev));

    // maturity: a period's numbers are final once (period end + N days) <= as-of date
    var qFinal = addDays(p.end, settings.qualified_days), sFinal = addDays(p.end, settings.sales_days);
    return {
      period: p, compare: c, compareTo: mode, product: product, periodType: type, hasCompare: hasPrev,
      asOf: asOf, rows: rows, notes: notes,
      maturing: { qualified: qFinal > asOf, sales: sFinal > asOf, qualifiedFinalOn: qFinal, salesFinalOn: sFinal },
      periodLabels: periodList(type, asOf, first).map(function (x) { return x.label; })
    };
  }

  function cplBand(cpl, settings) {
    if (cpl === null || cpl === undefined) return '';
    return cpl < settings.cpl_green_below ? 'good' : cpl > settings.cpl_red_above ? 'bad' : 'warn';
  }

  // ---------- data checks (Setup & Checks tab; Home shows the summary) ----------
  // Each check: { check, source, result, count, status: Pass / Warn / Fail / Info, fix }
  function checks(ledger, settings) {
    var f = ledger.facts, out = [], asOf = ledger.asOf;
    function add(check, source, result, count, status, fix) { out.push({ check: check, source: source, result: result, count: count, status: status, fix: fix || '' }); }
    LEDGER.sources.forEach(function (s) {
      var n = f.sourceRows[s] || 0;
      add('File found', s, n ? n + ' rows read' : 'Not found or empty', n, n ? 'Pass' : 'Fail',
        n ? '' : 'Import ' + s + '.csv as a tab with exactly this name, or fill the data link below, then Refresh data.');
    });
    ['search_daily', 'meta_daily', 'youtube_daily', 'leads'].forEach(function (s) {
      var dates = f.datesBySource[s] || [];
      if (!dates.length) return;
      var last = dates[dates.length - 1], gap = daysBetween(dates[0], last) + 1 - dates.length;
      add('Days covered', s, nice(dates[0]) + ' \u2013 ' + nice(last), dates.length, last < asOf ? 'Warn' : 'Pass',
        last < asOf ? 'No rows after ' + nice(last) + '. Fine if those campaigns were paused; otherwise add the missing export.' : '');
      add('Missing days inside the range', s, gap ? gap + ' day(s) with no rows' : 'None', gap, gap ? 'Warn' : 'Pass',
        gap ? 'Add the export for the missing day(s), then Refresh data.' : '');
    });
    add('Repeated spend rows', 'spend files', f.duplicateSpendRows ? f.duplicateSpendRows + ' repeated date + code row(s); each kept once' : 'None',
      f.duplicateSpendRows, f.duplicateSpendRows ? 'Warn' : 'Pass', f.duplicateSpendRows ? 'Nothing to do: repeats replace, never add. Check the export if it keeps happening.' : '');
    var unk = Object.keys(f.unmappedLeadCodes);
    add('Leads on unknown codes', 'leads', unk.length ? f.unmappedLeads + ' lead(s) on ' + unk.join(', ') : 'None', f.unmappedLeads, unk.length ? 'Warn' : 'Pass',
      unk.length ? 'Kept under "' + LEDGER.unmapped + '". To map one, add the code and its sub-channel on ' + LEDGER.tabs.codes + ', then Refresh data.' : '');
    var unkSpend = Object.keys(f.unknownSpendCodes);
    add('Spend on unknown codes', 'spend files', unkSpend.length ? unkSpend.join(', ') : 'None', unkSpend.length, unkSpend.length ? 'Warn' : 'Pass',
      unkSpend.length ? 'Add the code on ' + LEDGER.tabs.codes + ', then Refresh data.' : '');
    var share = f.leadRows ? f.leadsWithoutSpend / f.leadRows : 0;
    add('Leads on a day with no spend', 'leads + spend', f.leadsWithoutSpend + ' lead(s) (' + (share * 100).toFixed(1) + '%)', f.leadsWithoutSpend, share > 0.02 ? 'Warn' : 'Pass',
      'Normal in small numbers: a lead can arrive a day or two after an ad stops. All of them are kept.');
    // spend but no leads in the last 30 days, by sub-channel
    var from = addDays(asOf, -29), last30 = sumPeriod(ledger.daily, from, asOf, 'All');
    var dry = LEDGER.subChannels.filter(function (s) { var t = last30[s.name]; return t && t.spend > 0 && !t.leads; }).map(function (s) { return s.name; });
    add('Spend with no leads (last 30 days)', 'spend + leads', dry.length ? dry.join(', ') : 'None', dry.length, dry.length ? 'Warn' : 'Pass',
      dry.length ? 'Expected for awareness campaigns; for lead campaigns, check tracking.' : '');
    // mature days with leads but no calls at all
    var byDay = {};
    ledger.daily.forEach(function (r) { var d = r[0]; if (addDays(d, settings.qualified_days) > asOf) return; var x = byDay[d] || (byDay[d] = [0, 0]); x[0] += num(r[7]); x[1] += num(r[8]); });
    var noCalls = Object.keys(byDay).filter(function (d) { return byDay[d][0] > 0 && byDay[d][1] === 0; });
    add('Days with leads but no calls', 'leads', noCalls.length ? noCalls.length + ' day(s), latest ' + nice(noCalls.sort().pop()) : 'None', noCalls.length, noCalls.length ? 'Warn' : 'Pass',
      noCalls.length ? 'Check that the call file for those days was imported.' : '');
    add('Leads after the as-of date', 'leads', f.leadsAfterAsOf ? f.leadsAfterAsOf + ' lead(s) left out' : 'None', f.leadsAfterAsOf, f.leadsAfterAsOf ? 'Info' : 'Pass',
      f.leadsAfterAsOf ? 'They count once the as-of date in Settings moves past them.' : '');
    add('Still maturing', 'all', 'Qualified final up to ' + nice(addDays(asOf, -settings.qualified_days)) + '; sales up to ' + nice(addDays(asOf, -settings.sales_days)), '', 'Info',
      'Later numbers show in grey with \u23F3 and can still go up.');
    return out;
  }
  // Home's short version: the worst status and the items that need a look
  function health(ledger) {
    var list = ledger.checks || [], items = list.filter(function (c) { return c.status === 'Warn' || c.status === 'Fail'; });
    var worst = items.some(function (i) { return i.status === 'Fail'; }) ? 'Fail' : items.length ? 'Warn' : 'Pass';
    return { status: worst, items: items.map(function (c) { return { status: c.status, text: c.check + ' (' + c.source + '): ' + c.result }; }) };
  }

  // ---------- shared helpers for the views ----------
  var METRIC_KEYS = { 'CPL': 'cpl', 'Leads': 'leads', 'Spend': 'spend', 'Qualified %': 'qualifiedPct', 'CPQL': 'cpql', 'Conversion %': 'conversionPct', 'ROI': 'roi',
    'Qualified': 'qualified', 'Sales': 'sales' };
  var WAIT = { qualifiedPct: 'qualified', cpql: 'qualified', qualified: 'qualified', conversionPct: 'sales', roi: 'sales', sales: 'sales', commission: 'sales' };
  var LOWER_BETTER = { cpl: true, cpql: true };
  function waitFor(key, p, settings, asOf) {
    var w = WAIT[key];
    if (!w) return false;
    return addDays(p.end, w === 'qualified' ? settings.qualified_days : settings.sales_days) > asOf;
  }
  // last n complete periods, oldest first
  function lastComplete(type, n, asOf, first) {
    return periodList(type, asOf, first).filter(function (p) { return p.complete; }).slice(0, n).reverse();
  }
  function groupSum(sums, names) {
    var t = emptySum();
    names.forEach(function (n) { if (sums[n]) addTo(t, sums[n]); });
    return t;
  }
  var ALL_NAMES = LEDGER.subChannels.map(function (s) { return s.name; }).concat([LEDGER.unmapped]);

  // ---------- Trends ----------
  // choice = { metric, grain: Week / Month, product, ribbon: Leads / Spend / Qualified / Sales }
  function trendsModel(ledger, settings, choice) {
    var asOf = ledger.asOf, first = ledger.firstDate;
    var metric = LEDGER.trendMetrics.indexOf(choice.metric) >= 0 ? choice.metric : LEDGER.trendMetrics[0];
    var grain = choice.grain === 'Month' ? 'Month' : 'Week';
    var product = LEDGER.products.indexOf(choice.product) >= 0 ? choice.product : 'All';
    var ribbon = LEDGER.ribbonMetrics.indexOf(choice.ribbon) >= 0 ? choice.ribbon : LEDGER.ribbonMetrics[0];
    var key = METRIC_KEYS[metric];
    var periods = lastComplete(grain, LEDGER.trendLength[grain], asOf, first);
    var sums = periods.map(function (p) { return sumPeriod(ledger.daily, p.start, p.end, product); });
    var waiting = periods.map(function (p) { return waitFor(key, p, settings, asOf); });
    var rows = LEDGER.subChannels.map(function (s) { return { kind: 'sub', name: s.name, platform: s.platform, values: sums.map(function (x) { return metrics(x[s.name] || emptySum(), settings)[key]; }) }; });
    rows.push({ kind: 'total', name: 'All channels', platform: '', values: sums.map(function (x) { return metrics(groupSum(x, ALL_NAMES), settings)[key]; }) });
    rows.forEach(function (r) {
      var ok = r.values.filter(function (v, i) { return v !== null && !waiting[i]; });
      r.min = ok.length ? Math.min.apply(null, ok) : null; r.max = ok.length ? Math.max.apply(null, ok) : null;
      var n = r.values.length, a = r.values[n - 1], b = r.values[n - 2];
      r.change = a !== null && b !== null && b !== undefined && b !== 0 ? a / b - 1 : null;
      if (key === 'roi' && a !== null && b !== null && b !== undefined) r.change = a - b;   // ROI change in points
    });
    // ribbon: share of the chosen count per sub-channel over the last few periods
    var rp = lastComplete(grain, LEDGER.ribbonLength[grain], asOf, first);
    var rkey = METRIC_KEYS[ribbon];
    var rs = rp.map(function (p) { return sumPeriod(ledger.daily, p.start, p.end, product); });
    var series = LEDGER.subChannels.map(function (s, i) {
      return { name: s.name, color: LEDGER.seriesColors[i], values: rs.map(function (x) { var v = (x[s.name] || emptySum())[rkey === 'spend' ? 'spend' : rkey]; return Math.round(v || 0); }) };
    }).filter(function (s) { return s.values.some(function (v) { return v > 0; }); });
    return {
      metric: metric, key: key, grain: grain, product: product, asOf: asOf, periods: periods, waiting: waiting, rows: rows,
      lowerBetter: !!LOWER_BETTER[key], neutral: key === 'spend' || key === 'leads',
      ribbon: { metric: ribbon, periods: rp, series: series, waiting: rp.map(function (p) { return waitFor(rkey, p, settings, asOf); }) }
    };
  }

  // ---------- Month Targets ----------
  // choice = { month: 'Oct 2026', day: 1..31, product }
  function targetsModel(ledger, settings, choice) {
    var asOf = ledger.asOf, first = ledger.firstDate, notes = [];
    var product = LEDGER.products.indexOf(choice.product) >= 0 ? choice.product : 'All';
    var planMonths = {};
    (ledger.targets || []).forEach(function (t) { planMonths[t[0]] = true; });
    var months = periodList('Month', asOf, first).filter(function (p) { return planMonths[p.start.slice(0, 7)]; });
    var label = function (p) { return p.label.replace(' (so far)', ''); };
    var m = null;
    months.forEach(function (p) { if (label(p) === choice.month) m = p; });
    if (!m) { if (choice.month) notes.push('No plan for that month, so the latest month is shown.'); m = months[0]; }
    if (!m) return null;
    var D = daysBetween(m.start, m.end) + 1, lastDay = daysBetween(m.start, m.end < asOf ? m.end : asOf) + 1;
    var day = Math.round(num(choice.day)) || lastDay;
    if (day < 1 || day > lastDay) { notes.push('Day ' + choice.day + ' has no data yet, so day ' + lastDay + ' is used.'); day = lastDay; }
    var mk = m.start.slice(0, 7), plan = { budget: 0, leads: 0 }, planBySub = {};
    ledger.targets.forEach(function (t) {
      if (t[0] !== mk || (product !== 'All' && t[2] !== product)) return;
      plan.budget += num(t[3]); plan.leads += num(t[5]);
      var ps = planBySub[t[1]] || (planBySub[t[1]] = { budget: 0, leads: 0 });
      ps.budget += num(t[3]); ps.leads += num(t[5]);
    });
    var upTo = addDays(m.start, day - 1);
    // day by day
    var byDay = {}, bySub = {}, dayBefore = addDays(upTo, -1), subDay = {}, subPrev = {};
    ledger.daily.forEach(function (r) {
      var d = r[0];
      if (d < m.start || d > upTo || (product !== 'All' && r[3] !== product)) return;
      var x = byDay[d] || (byDay[d] = { spend: 0, leads: 0 });
      x.spend += num(r[4]); x.leads += num(r[7]);
      var s = bySub[r[2]] || (bySub[r[2]] = { spend: 0, leads: 0 });
      s.spend += num(r[4]); s.leads += num(r[7]);
      if (d === upTo) { var a = subDay[r[2]] || (subDay[r[2]] = { spend: 0, leads: 0 }); a.spend += num(r[4]); a.leads += num(r[7]); }
      if (d === dayBefore) { var b = subPrev[r[2]] || (subPrev[r[2]] = { spend: 0, leads: 0 }); b.spend += num(r[4]); b.leads += num(r[7]); }
    });
    var days = [], runS = 0, runL = 0, dBudget = plan.budget / D, dLeads = plan.leads / D;
    for (var i = 1; i <= D; i++) {
      var d = addDays(m.start, i - 1), x = byDay[d] || { spend: 0, leads: 0 }, has = i <= day;
      if (has) { runS += x.spend; runL += x.leads; }
      days.push({ date: d, day: i, has: has, budget: dBudget, spend: has ? x.spend : null, runSpend: has ? runS : null, runBudget: dBudget * i,
        pace: has && dBudget ? runS / (dBudget * i) : null, leads: has ? x.leads : null, leadTarget: dLeads, runLeads: has ? runL : null, runTarget: dLeads * i,
        achieved: has && dLeads ? runL / (dLeads * i) : null });
    }
    var projSpend = runS / day * D, projLeads = runL / day * D, closed = day === D;
    var spendRatio = plan.budget ? projSpend / plan.budget : null, leadRatio = plan.leads ? projLeads / plan.leads : null;
    var spendStatus = spendRatio === null ? '' : spendRatio > 1.1 ? 'Over budget' : spendRatio < 0.9 ? 'Under-spending' : 'On track';
    var leadStatus = leadRatio === null ? '' : leadRatio >= 0.95 ? 'On track' : 'At risk';
    var movers = Object.keys(subDay).concat(Object.keys(subPrev)).filter(function (n, i, a) { return a.indexOf(n) === i; }).map(function (n) {
      var a = subDay[n] || { spend: 0, leads: 0 }, b = subPrev[n] || { spend: 0, leads: 0 };
      return { name: n, leads: a.leads, leadsBefore: b.leads, change: a.leads - b.leads, spend: a.spend, spendBefore: b.spend };
    }).filter(function (x) { return x.change !== 0; }).sort(function (a, b) { return Math.abs(b.change) - Math.abs(a.change); }).slice(0, 4);
    var subs = LEDGER.subChannels.map(function (s) {
      var a = bySub[s.name] || { spend: 0, leads: 0 }, p = planBySub[s.name] || { budget: 0, leads: 0 };
      return { name: s.name, spend: a.spend, budget: p.budget, used: p.budget ? a.spend / p.budget : null, leads: a.leads, target: p.leads,
        achieved: p.leads ? a.leads / p.leads : null, projLeads: a.leads / day * D, cpl: a.leads ? a.spend / a.leads : null, cplTarget: p.leads ? p.budget / p.leads : null };
    }).filter(function (s) { return s.spend || s.budget || s.leads; });
    return {
      month: label(m), monthLabels: months.map(label), day: day, dayLabels: (function () { var l = []; for (var j = lastDay; j >= 1; j--) l.push(String(j)); return l; })(),
      daysInMonth: D, upTo: upTo, closed: closed, product: product, asOf: asOf, notes: notes,
      plan: plan, spent: runS, leads: runL, projSpend: projSpend, projLeads: projLeads, spendStatus: spendStatus, leadStatus: leadStatus,
      budgetUsed: plan.budget ? runS / plan.budget : null, leadsAchieved: plan.leads ? runL / plan.leads : null,
      needDailySpend: closed ? null : (plan.budget - runS) / (D - day), needDailyLeads: closed ? null : Math.max(plan.leads - runL, 0) / (D - day),
      days: days, movers: movers, subs: subs
    };
  }

  // ---------- Leadership Summary ----------
  // choice = { grain: Weekly / Monthly, product }
  var SUMMARY_METRICS = ['Leads', 'CPL', 'CPQL', 'Qualified %', 'Conversion %', 'ROI'];
  function summaryModel(ledger, settings, choice) {
    var asOf = ledger.asOf, first = ledger.firstDate;
    var grain = choice.grain === 'Monthly' ? 'Monthly' : 'Weekly', type = grain === 'Monthly' ? 'Month' : 'Week';
    var product = LEDGER.products.indexOf(choice.product) >= 0 ? choice.product : 'All';
    var periods = lastComplete(type, type === 'Month' ? 6 : 4, asOf, first);
    var brand = LEDGER.subChannels.filter(function (s) { return s.brand; }).map(function (s) { return s.name; });
    var nonBrand = LEDGER.subChannels.filter(function (s) { return !s.brand; }).map(function (s) { return s.name; });
    var groups = [['Brand', brand], ['Non-brand', nonBrand], ['Total', ALL_NAMES]];
    var sums = periods.map(function (p) { return sumPeriod(ledger.daily, p.start, p.end, product); });
    var last = periods[periods.length - 1];
    // plan for the latest period (a week takes its days' share of the month plan)
    function planFor(names, p) {
      var t = { budget: 0, leads: 0 };
      for (var d = p.start; d <= p.end; d = addDays(d, 1)) {
        var mk = d.slice(0, 7), dim = daysBetween(mk + '-01', monthEnd(mk + '-01')) + 1;
        (ledger.targets || []).forEach(function (r) {
          if (r[0] !== mk || names.indexOf(r[1]) < 0 || (product !== 'All' && r[2] !== product)) return;
          t.budget += num(r[3]) / dim; t.leads += num(r[5]) / dim;
        });
      }
      return t;
    }
    var blocks = groups.map(function (g) {
      var ms = sums.map(function (x) { return metrics(groupSum(x, g[1]), settings); });
      var plan = planFor(g[1], last);
      return { name: g[0], rows: SUMMARY_METRICS.map(function (label) {
        var key = METRIC_KEYS[label];
        return { label: label, key: key, values: ms.map(function (m, i) { return waitFor(key, periods[i], settings, asOf) ? 'wait' : m[key]; }),
          target: key === 'leads' ? (plan.leads ? Math.round(plan.leads) : null) : key === 'cpl' ? (plan.leads ? plan.budget / plan.leads : null) : null };
      }) };
    });
    // three headline sentences
    var tot = blocks[2].rows, b = blocks[0].rows, nb = blocks[1].rows, n = periods.length;
    var lead = tot[0].values, cpl = tot[1].values, lines = [];
    var word = type === 'Month' ? 'month' : 'week';
    if (n >= 2 && lead[n - 1] && lead[n - 2]) {
      var ch = lead[n - 1] / lead[n - 2] - 1;
      lines.push('Leads ' + (Math.round(ch * 100) === 0 ? 'held steady at ' : (ch > 0 ? 'rose ' : 'fell ') + Math.abs(Math.round(ch * 100)) + '% to ') + fmtNum(lead[n - 1]) + ' in the last ' + word + ' (' + last.label + '), at a CPL of \u20B9' + fmtNum(cpl[n - 1]) +
        (cpl[n - 2] ? ' (' + changeWords(cpl[n - 1] / cpl[n - 2] - 1) + ').' : '.'));
    }
    if (b[0].values[n - 1] && tot[0].values[n - 1]) {
      lines.push('Brand brought ' + Math.round(b[0].values[n - 1] / tot[0].values[n - 1] * 100) + '% of leads at \u20B9' + fmtNum(b[1].values[n - 1]) + ' CPL; non-brand CPL was \u20B9' + fmtNum(nb[1].values[n - 1]) + '.');
    }
    var roiIdx = -1;
    for (var i = n - 1; i >= 0; i--) if (tot[5].values[i] !== 'wait' && tot[5].values[i] !== null) { roiIdx = i; break; }
    if (roiIdx >= 0) {
      lines.push('Latest final ROI (' + periods[roiIdx].label + '): ' + pctText(tot[5].values[roiIdx]) + ' overall; brand ' + pctText(b[5].values[roiIdx]) + ', non-brand ' + pctText(nb[5].values[roiIdx]) + '.');
    } else {
      lines.push('ROI for these ' + word + 's is still maturing (sales take up to ' + settings.sales_days + ' days); switch to Monthly to see final ROI.');
    }
    var tgt = tot[0].target;
    if (tgt && lead[n - 1]) lines[0] += ' That is ' + Math.round(lead[n - 1] / tgt * 100) + '% of the plan.';
    return { grain: grain, product: product, periods: periods, blocks: blocks, headlines: lines, asOf: asOf };
  }
  function fmtNum(v) {
    var s = String(Math.round(Math.abs(v))), l3 = s.slice(-3), rest = s.slice(0, -3);
    return (v < 0 ? '-' : '') + (rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' : '') + l3;
  }
  function changeWords(c) { var p = Math.round(Math.abs(c) * 100); return p === 0 ? 'flat' : (c < 0 ? 'down ' : 'up ') + p + '%'; }
  function pctText(v) { return v === null || v === 'wait' ? 'n/a' : (v >= 0 ? '+' : '') + (v * 100).toFixed(1) + '%'; }

  // ---------- saved versions of the Channel Report ----------
  var SNAP_HEADER = ['saved_on', 'period_type', 'period', 'compare_to', 'compare_label', 'product', 'as_of', 'row_kind', 'name', 'platform',
    'spend', 'leads', 'cpl', 'cpl_change', 'qualified_pct', 'cpql', 'sales', 'roi', 'qualified', 'conversion_pct', 'commission',
    'qualified_maturing', 'sales_maturing', 'qualified_final_on', 'sales_final_on'];
  function snapshotRows(model, savedOn) {
    var m = model.maturing;
    return model.rows.map(function (r) {
      var v = r.now;
      return [savedOn, model.periodType, model.period.label, model.compareTo, model.compare.label, model.product, model.asOf, r.kind, r.name, r.platform,
        v.spend, v.leads, v.cpl, r.cplChange, v.qualifiedPct, v.cpql, v.sales, v.roi, v.qualified, v.conversionPct, v.commission,
        m.qualified ? 'yes' : 'no', m.sales ? 'yes' : 'no', m.qualifiedFinalOn, m.salesFinalOn].map(function (x) { return x === null || x === undefined ? '' : x; });
    });
  }
  function savedLabel(r) { return r[0] + ' \u00B7 ' + r[2] + ' \u00B7 ' + r[5]; }
  function savedList(rows) {
    var seen = {}, out = [];
    (rows || []).forEach(function (r) { var l = savedLabel(r); if (!seen[l]) { seen[l] = true; out.push(l); } });
    return out.reverse();   // newest first
  }
  function modelFromSaved(rows, label) {
    var mine = (rows || []).filter(function (r) { return savedLabel(r) === label; });
    if (!mine.length) return null;
    var h = mine[0], blank = function (x) { return x === '' || x === null || x === undefined ? null : num(x); };
    return {
      saved: label, savedOn: h[0], periodType: h[1], period: { label: h[2] }, compareTo: h[3], compare: { label: h[4] }, product: h[5], asOf: iso(h[6]) || String(h[6]),
      hasCompare: true, notes: [], periodLabels: [h[2]],
      maturing: { qualified: h[21] === 'yes', sales: h[22] === 'yes', qualifiedFinalOn: iso(h[23]) || String(h[23]), salesFinalOn: iso(h[24]) || String(h[24]) },
      rows: mine.map(function (r) {
        return { kind: r[7], name: r[8], platform: r[9], cplChange: blank(r[13]), now: { spend: blank(r[10]), leads: blank(r[11]), cpl: blank(r[12]), qualifiedPct: blank(r[14]),
          cpql: blank(r[15]), sales: blank(r[16]), roi: blank(r[17]), qualified: blank(r[18]), conversionPct: blank(r[19]), commission: blank(r[20]) } };
      })
    };
  }

  return {
    iso: iso, addDays: addDays, nice: nice, niceMonth: niceMonth, num: num, parseCSV: parseCSV, objects: objects,
    readSettings: readSettings, defaultSettings: defaultSettings, buildLedger: buildLedger,
    periodList: periodList, findPeriod: findPeriod, latestComplete: latestComplete, comparePeriod: comparePeriod,
    sumPeriod: sumPeriod, metrics: metrics, reportModel: reportModel, cplBand: cplBand, health: health, checks: checks,
    trendsModel: trendsModel, targetsModel: targetsModel, summaryModel: summaryModel, fmtNum: fmtNum,
    snapshotRows: snapshotRows, savedList: savedList, modelFromSaved: modelFromSaved, SNAP_HEADER: SNAP_HEADER,
    mondayOf: mondayOf, monthEnd: monthEnd, daysBetween: daysBetween
  };
})();

if (typeof module !== 'undefined') module.exports = Core;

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
    if (pct === 0) return cell('\u25AC 0' + (isPoints ? ' pts' : '%'), '', { align: 'center', color: C.muted });
    var up = ch > 0, good = lowerBetter ? !up : up;
    return cell((up ? '\u25B2 ' : '\u25BC ') + pct + (isPoints ? ' pts' : '%'), '', { align: 'center', color: good ? C.goodInk : C.badInk });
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
      : 'Spend, leads and results for each sub-channel. Numbers as of ' + Core.nice(model.asOf) + (refreshedAt ? ' \u00B7 refreshed ' + refreshedAt : '') + '.';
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
      model.saved ? '' : 'Change a white box to update the table. ' + LEDGER.menu + ' \u2192 Save a copy keeps today\'s view.'
    ]);
    rows = rows.concat(panel.rows);
    rows.push(blankRow(n));

    var head = REPORT_COLS.map(function (col, i) {
      var waiting = col.wait && model.maturing[col.wait];
      var s = copy(HEAD); s.align = i ? 'right' : 'left';
      var hc = cell((waiting ? '\u23F3 ' : '') + col.label, '', s);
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
          var label = r.kind === 'sub' || r.kind === 'unmapped' ? '\u2003' + r.name : r.kind === 'platform' ? r.name + ' (all)' : r.name;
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
      rows.push(fill([cell('\u23F3 Still maturing: ' + parts.join('; ') + '. Grey numbers can still go up.', '', NOTE)], n));
    } else {
      rows.push(fill([cell('\u2714 Every number in this period is final.', '', NOTE)], n));
    }
    rows.push(fill([cell('CPL colour: green below \u20B9' + fmtIN(settings.cpl_green_below) + ' \u00B7 amber \u20B9' + fmtIN(settings.cpl_green_below) +
      '\u2013' + fmtIN(settings.cpl_red_above) + ' \u00B7 red above \u20B9' + fmtIN(settings.cpl_red_above) +
      '. CPL vs before: \u25B2 red = costlier, \u25BC green = cheaper.', '', MUTED)], n));
    rows.push(fill([cell('Platform and "All channels" rows are totals divided by totals, never averages. Sales and commission belong to the day the lead came in. "' +
      LEDGER.unmapped + '" holds leads whose code is not in the mapping (fix it on the ' + T.codes + ' tab).', '', MUTED)], n));
    model.notes.forEach(function (t) { rows.push(fill([cell('\u26A0\uFE0F ' + t, '', { color: C.badInk, size: 9 })], n)); });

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
    rows = rows.concat(titleRows(T.trends, 'How each sub-channel moves over the last ' + P + ' complete ' + (model.grain === 'Week' ? 'weeks (Mon\u2013Sun)' : 'months') +
      '. Each row is coloured against itself, so a channel\'s good and bad periods stand out. As of ' + Core.nice(model.asOf) + '.', n));
    rows.push(blankRow(n));
    var dirText = model.neutral ? 'Deeper green = more.' : 'Green = better, red = worse (' + (model.lowerBetter ? 'lower is better' : 'higher is better') + ').';
    var panel = controlPanel(CONTROL_ROW, n, [
      { label: 'Metric', value: model.metric, list: LEDGER.trendMetrics, key: 'metric' },
      { label: 'Grain', value: model.grain, list: ['Week', 'Month'], key: 'grain' },
      { label: 'Product', value: model.product, list: LEDGER.products, key: 'product' },
      { label: 'Mix chart shows', value: model.ribbon.metric, list: LEDGER.ribbonMetrics, key: 'ribbon' }
    ], [model.metric + ' by sub-channel, ' + (model.product === 'All' ? 'all products' : model.product) + '.', dirText,
      'Grey \u23F3 cells are still maturing and are left out of the colours.', 'Ribbon chart: ' + LEDGER.menu + ' \u2192 Channel ribbon.']);
    rows = rows.concat(panel.rows);
    rows.push(blankRow(n));

    var head = [cell('Sub-channel', '', copy(HEAD))];
    model.periods.forEach(function (p, i) {
      var s = copy(HEAD); s.align = 'right';
      head.push(cell((model.waiting[i] ? '\u23F3 ' : '') + shortLabel(p), '', s));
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
      var r = [cell(shortLabel(p) + (rb.waiting[i] ? ' \u23F3' : ''), '', {})];
      rb.series.forEach(function (s) { r.push(cell(s.values[i], rb.metric === 'Spend' ? 'rupee' : 'int', { align: 'right' })); });
      rows.push(fill(r, Math.max(n, mixCols)));
    });
    var mixLastRow = rows.length;
    rows.push(blankRow(Math.max(n, mixCols)));
    rows.push(fill([cell('The chart beside this table shows each sub-channel\'s share. ' + LEDGER.menu + ' \u2192 Channel ribbon draws the ranked ribbon (biggest on top each ' + model.grain.toLowerCase() + ').', '', MUTED)], Math.max(n, mixCols)));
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
    function fmt(v) { return (money ? '\u20B9' : '') + (money && v >= 100000 ? (v / 100000).toFixed(1) + 'L' : fmtIN(v)); }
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
      s.push('<text x="' + (x + barW / 2) + '" y="' + (H - 18) + '" text-anchor="middle" font-size="12" fill="' + C.muted + '">' + shortLabel(p) + (rb.waiting[c] ? ' \u23F3' : '') + '</text>');
      rb.series.forEach(function (sr) {
        var q = pos[c][sr.name], v = sr.values[c];
        s.push('<rect x="' + x + '" y="' + q.y + '" width="' + barW + '" height="' + Math.max(q.h, 0) + '" fill="' + sr.color + '"><title>' + sr.name + ': ' + fmt(v) + '</title></rect>');
        if (q.h >= 15) {
          var lab = fmt(v) + ' (' + Math.round(v / (totals[c] || 1) * 100) + '%)';
          if (c > 0 && sr.values[c - 1]) { var ch = Math.round((v / sr.values[c - 1] - 1) * 100); lab += ' ' + (ch >= 0 ? '\u25B2' : '\u25BC') + Math.abs(ch) + '%'; }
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
      card('Budget used', model.budgetUsed, 'pct1', '', '\u20B9' + fmtIN(model.spent) + ' of \u20B9' + fmtIN(model.plan.budget)),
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
      r4.push(c.status ? cell('\u25CF ' + c.status, '', { bg: C[c.tone], color: C[c.tone + 'Ink'], bold: true, size: 9 }) : cell('', '', { bg: bg }), cell('', '', { bg: c.status ? C[c.tone] : bg }), cell('', '', {}));
    });
    [r1, r2, r3, r4].forEach(function (r) { rows.push(fill(r.slice(0, n), n)); });
    rows.push(blankRow(n));
    if (!model.closed) {
      rows.push(fill([cell('To land on plan from here: spend \u20B9' + fmtIN(model.needDailySpend) + ' a day and bring ' + fmtIN(Math.ceil(model.needDailyLeads)) + ' leads a day for the remaining ' +
        (model.daysInMonth - model.day) + ' day(s).', '', NOTE)], n));
      rows.push(blankRow(n));
    }

    // biggest movers on the chosen day
    rows.push(fill([cell('Biggest movers on ' + Core.nice(model.upTo) + ' (leads vs the day before)', '', SECTION)], n));
    if (model.movers.length) {
      model.movers.forEach(function (mv) {
        var up = mv.change > 0;
        rows.push(fill([cell(mv.name, '', { bold: true }), cell((up ? '\u25B2 +' : '\u25BC ') + mv.change + ' leads', '', { color: up ? C.goodInk : C.badInk, bold: true }),
          cell(mv.leadsBefore + ' \u2192 ' + mv.leads + ' leads \u00B7 spend \u20B9' + fmtIN(mv.spendBefore) + ' \u2192 \u20B9' + fmtIN(mv.spend), '', { color: C.ink })], n));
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
    rows.push(fill([cell('Pace = running spend \u00F7 running budget: green within \u00B110%, amber 10\u201325% off, red beyond. Grey rows are days after the chosen day.', '', MUTED)], n));
    model.notes.forEach(function (t) { rows.push(fill([cell('\u26A0\uFE0F ' + t, '', { color: C.badInk, size: 9 })], n)); });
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
      '. Strict: quality and ROI stay blank (\u23F3) until final. As of ' + Core.nice(model.asOf) + '.', n));
    rows.push(blankRow(n));
    var panel = controlPanel(CONTROL_ROW, n, [
      { label: 'View', value: model.grain, list: ['Weekly', 'Monthly'], key: 'grain' },
      { label: 'Product', value: model.product, list: LEDGER.products, key: 'product' }
    ], ['', 'Print: File \u2192 Print, landscape, fit to width.']);
    rows = rows.concat(panel.rows);
    rows.push(blankRow(n));
    rows.push(fill([cell('Headlines', '', SECTION)], n));
    model.headlines.forEach(function (h) { rows.push(fill([cell('\u2022 ' + h, '', { color: C.ink, size: 10, height: 24 })], n)); });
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
          if (v === 'wait') { s.color = C.muted; s.align = 'center'; row.push(cell('\u23F3', '', s)); return; }
          if (r.key === 'cpl' && v !== null) { var band = Core.cplBand(v, settings); s.color = C[band + 'Ink']; s.bold = true; }
          if (r.key === 'roi' && v !== null) { s.color = v >= 0 ? C.goodInk : C.badInk; s.bold = true; }
          row.push(cell(v, SUM_FORMAT[r.key], s));
        });
        var ts = copy(base); ts.align = 'right'; ts.color = C.accent; ts.bold = true;
        row.push(r.target === null ? cell('\u2014', '', { align: 'right', color: C.muted, bg: base.bg }) : cell(r.target, SUM_FORMAT[r.key], ts));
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
    // one line each, running across the empty columns B\u2013C (column A is narrow since the formulas table was added)
    var body = { color: C.ink, wrap: false };
    rows.push(fill([cell('What it does', '', SECTION)], n));
    [
      'Brings spend from three ad platforms and every lead, call and sale into one place.',
      'Puts every row under one sub-channel and works out each number the same way everywhere.',
      'Holds back numbers that are still maturing (calls take up to 7 days, sales up to 30) and greys them out.'
    ].forEach(function (t) { rows.push(fill([cell('\u2022 ' + t, '', body)], n)); });
    rows.push(blankRow(n));
    rows.push(fill([cell('How to use it', '', SECTION)], n));
    [
      '1. Open a tab below and pick values in the white boxes at the top. The tab redraws itself.',
      '2. Grey numbers with \u23F3 are still maturing. Green / amber / red follow the CPL bands in ' + T.setup + '.',
      '3. After new data arrives: menu ' + LEDGER.menu + ' \u2192 Refresh data. (View-only? File \u2192 Make a copy first.)'
    ].forEach(function (t) { rows.push(fill([cell(t, '', body)], n)); });
    rows.push(blankRow(n));

    rows.push(fill([cell('Data status', '', SECTION)], n));
    var chip = health.status === 'Pass' ? ['good', '\u25CF All checks pass'] : health.status === 'Warn' ? ['warn', '\u25CF Usable, with warnings'] : ['bad', '\u25CF Problem found'];
    rows.push([cell('Status', '', { bold: true }), cell(chip[1], '', { bg: C[chip[0]], color: C[chip[0] + 'Ink'], bold: true }), cell(''), cell('')]);
    rows.push([cell('Numbers as of', '', { bold: true }), cell(Core.nice(ledger.asOf), '', {}), cell(''), cell('')]);
    rows.push([cell('Data covers', '', { bold: true }), cell(Core.nice(ledger.firstDate) + ' \u2013 ' + Core.nice(ledger.latestDataDate), '', {}), cell(''), cell('')]);
    rows.push([cell('Last refresh', '', { bold: true }), cell(refreshedAt || '\u2013', '', {}), cell(''), cell('')]);
    health.items.forEach(function (i) {
      rows.push([cell(''), cell((i.status === 'Fail' ? '\u2716 ' : '\u26A0\uFE0F ') + i.text, '', { color: i.status === 'Fail' ? C.badInk : C.warnInk, wrap: true }), cell(''), cell('')]);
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
    rows.push(fill([cell('Every total (platform, channel group, all channels) is total \u00F7 total, never an average of percentages. Blank = nothing to divide by.', '', MUTED)], n));
    rows.push(blankRow(n));
    rows.push(fill([cell('Data tabs at the end (' + LEDGER.dataTabs.map(function (k) { return T[k]; }).join(', ') +
      ') are filled by the menu. The only one to edit by hand is ' + T.codes + ' (which sub-channel a code belongs to).', '', MUTED)], n));
    rows.push(fill([cell('Built by a performance marketer with Claude (AI). Made-up data; no real company, brand or numbers.', '', MUTED)], n));
    return { name: T.home, widths: [190, 470, 380, 20], rows: rows, freezeRows: 0, freezeCols: 0, links: linkRows };
  }

  // [metric, formula in words, example(numbers, settings)]
  function rs(v) { return '\u20B9' + fmtIN(v); }
  function pc(v, d) { return (v * 100).toFixed(d === undefined ? 1 : d) + '%'; }
  var FORMULAS = [
    ['Spend', 'Sum of ad spend from Google, Bing and Meta', function (x) { return rs(x.spend); }],
    ['Leads', 'Count of form fills (every lead is kept, even on an unknown code)', function (x) { return fmtIN(x.leads); }],
    ['CPL (cost per lead)', 'Spend \u00F7 Leads', function (x) { return rs(x.spend) + ' \u00F7 ' + fmtIN(x.leads) + ' = ' + rs(x.cpl); }],
    ['Qualified', 'Leads that got a call (final 7 days after the period ends)', function (x) { return fmtIN(x.qualified); }],
    ['Qualified %', 'Qualified \u00F7 Leads', function (x) { return fmtIN(x.qualified) + ' \u00F7 ' + fmtIN(x.leads) + ' = ' + pc(x.qualifiedPct); }],
    ['CPQL (cost per qualified lead)', 'Spend \u00F7 Qualified', function (x) { return rs(x.spend) + ' \u00F7 ' + fmtIN(x.qualified) + ' = ' + rs(x.cpql); }],
    ['Sales', 'Leads that bought (final 30 days after the period ends)', function (x) { return fmtIN(x.sales); }],
    ['Conversion % (CVR)', 'Sales \u00F7 Leads', function (x) { return fmtIN(x.sales) + ' \u00F7 ' + fmtIN(x.leads) + ' = ' + pc(x.conversionPct, 2); }],
    ['Commission (revenue)', 'Sale amount \u00D7 commission % (Setup & Checks)', function (x, s) { return rs(x.commission / (s.commission_pct / 100)) + ' \u00D7 ' + s.commission_pct + '% = ' + rs(x.commission); }],
    ['ROI', '(Commission \u2212 Spend) \u00F7 Spend', function (x) { return '(' + rs(x.commission) + ' \u2212 ' + rs(x.spend) + ') \u00F7 ' + rs(x.spend) + ' = ' + (x.roi >= 0 ? '+' : '') + pc(x.roi); }],
    ['CPL vs before', '(CPL now \u00F7 CPL in the period compared with) \u2212 1', function (x) { return x.cplBefore ? '(' + rs(x.cpl) + ' \u00F7 ' + rs(x.cplBefore) + ') \u2212 1 = ' + (x.cpl >= x.cplBefore ? '+' : '') + pc(x.cpl / x.cplBefore - 1) : ''; }],
    ['Pace (Month Targets)', 'Running spend \u00F7 running budget (budget spread evenly over the month)', function () { return 'Green within \u00B110%'; }],
    ['Projected month-end', 'So far \u00F7 days gone \u00D7 days in the month', function () { return 'e.g. 1,000 leads by day 10 of a 30-day month: 1,000 \u00F7 10 \u00D7 30 = 3,000'; }]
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
    var n = 6, rows = titleRows(T.setup, 'Can you trust the numbers? Every check runs on each Refresh data. Below them: the settings (change a yellow cell, then ' + LEDGER.menu + ' \u2192 Rebuild views).', n);
    rows.push(blankRow(n));
    var list = checkList || [];
    var counts = { Pass: 0, Warn: 0, Fail: 0, Info: 0 };
    list.forEach(function (c) { counts[c.status]++; });
    rows.push(fill([cell('Data checks', '', SECTION), cell(counts.Pass + ' pass \u00B7 ' + counts.Warn + ' warn \u00B7 ' + counts.Fail + ' fail', '', { color: C.ink, bold: true })], n));
    rows.push(['Check', 'Source', 'Result', 'Count', 'Status', 'How to fix'].map(function (h, i) { var s = copy(HEAD); if (i === 3) s.align = 'right'; if (i === 4) s.align = 'center'; return cell(h, '', s); }));
    if (!list.length) rows.push(fill([cell('Run ' + LEDGER.menu + ' \u2192 Refresh data to run the checks.', '', MUTED)], n));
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
    (settings.warnings || []).forEach(function (w) { rows.push(fill([cell(''), cell(''), cell('\u26A0\uFE0F ' + w, '', { color: C.badInk })], n)); });
    rows.push(fill([cell('A new as-of date or new maturity days need ' + LEDGER.menu + ' \u2192 Refresh data (the counts are redone).', '', MUTED)], n));
    rows.push(blankRow(n));

    rows.push(fill([cell('Sub-channels', '', SECTION)], n));
    rows.push(['Sub-channel', 'Platform', 'Counts as', 'Funnel', '', ''].map(function (h) { return cell(h, '', copy(HEAD)); }));
    LEDGER.subChannels.forEach(function (s) { rows.push([cell(s.name), cell(s.platform), cell(s.brand ? 'Brand' : 'Non-brand'), cell(s.funnel), cell(''), cell('')]); });
    rows.push(fill([cell('Which code belongs to which sub-channel is on the ' + T.codes + ' tab. Change its sub_channel column (use a name from this list), then ' +
      LEDGER.menu + ' \u2192 Refresh data. Your edits are kept on every refresh.', '', MUTED)], n));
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
    rupee: '[>=10000000]"\u20B9"##\\,##\\,##\\,##0;[>=100000]"\u20B9"##\\,##\\,##0;"\u20B9"##,##0',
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
    if (f === 'rupee') return '\u20B9' + fmtIN(v);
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
    'Viewing a shared copy? Use File \u2192 Make a copy to change anything.', SpreadsheetApp.getUi().ButtonSet.OK);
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
    ss.toast('Reading and mapping the data\u2026', LEDGER.name, 30);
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
  function lap(what) { if (typeof console !== 'undefined' && console.log) console.log(what + ' \u2013 ' + elapsed().toFixed(1) + 's'); }
  function halfway(loud) {
    var msg = 'The data is in. To finish, run ' + LEDGER.menu + ' \u2192 Rebuild views (or ledgerRebuild in Apps Script). It draws the tabs in about a minute.';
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
    if (!ledger) { ss.toast('No data yet: use ' + LEDGER.menu + ' \u2192 Refresh data.', LEDGER.name, 6); return; }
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
    if (!ledger) { SpreadsheetApp.getUi().alert('No data yet: use ' + LEDGER.menu + ' \u2192 Refresh data first.'); return; }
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
    if (!ledger) { SpreadsheetApp.getUi().alert('No data yet: use ' + LEDGER.menu + ' \u2192 Refresh data first.'); return; }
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

