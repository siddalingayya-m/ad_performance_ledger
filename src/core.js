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
    var s = String(v).replace(/[ ​]/g, ' ').trim();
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
    var s = String(v).replace(/[₹,\s]/g, '');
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
    str = String(str).replace(/^﻿/, '');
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
        var n = (typeof v === 'number') ? v : /^\s*[₹]?\s*\d[\d,]*(\.\d+)?\s*%?\s*$/.test(String(v)) ? num(String(v).replace('%', '')) : NaN;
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
    if (a.slice(0, 7) === b.slice(0, 7)) return +a.slice(8) + '–' + nice(b);
    if (a.slice(0, 4) === b.slice(0, 4)) return +a.slice(8) + ' ' + MONTHS[+a.slice(5, 7) - 1] + ' – ' + nice(b);
    return nice(a) + ' – ' + nice(b);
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
      add('Days covered', s, nice(dates[0]) + ' – ' + nice(last), dates.length, last < asOf ? 'Warn' : 'Pass',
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
      'Later numbers show in grey with ⏳ and can still go up.');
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
      lines.push('Leads ' + (Math.round(ch * 100) === 0 ? 'held steady at ' : (ch > 0 ? 'rose ' : 'fell ') + Math.abs(Math.round(ch * 100)) + '% to ') + fmtNum(lead[n - 1]) + ' in the last ' + word + ' (' + last.label + '), at a CPL of ₹' + fmtNum(cpl[n - 1]) +
        (cpl[n - 2] ? ' (' + changeWords(cpl[n - 1] / cpl[n - 2] - 1) + ').' : '.'));
    }
    if (b[0].values[n - 1] && tot[0].values[n - 1]) {
      lines.push('Brand brought ' + Math.round(b[0].values[n - 1] / tot[0].values[n - 1] * 100) + '% of leads at ₹' + fmtNum(b[1].values[n - 1]) + ' CPL; non-brand CPL was ₹' + fmtNum(nb[1].values[n - 1]) + '.');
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
  function savedLabel(r) { return r[0] + ' · ' + r[2] + ' · ' + r[5]; }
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
