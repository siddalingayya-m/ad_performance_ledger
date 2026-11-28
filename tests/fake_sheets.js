// A small stand-in for Google Sheets, enough to run apps-script/Sheet.js in the tests.
// It enforces the rules that bit us before: ranges must fit the sheet, value shapes must match,
// and a date-looking string written into a non-text cell turns into a date (like real Sheets).
var FAKE = { toasts: [], alerts: [], fetched: [], props: {}, urls: {}, formatCalls: 0, calls: 0 };
var console = (typeof console !== 'undefined') ? console : { log: function (m) { FAKE.log = (FAKE.log || []).concat([m]); } };

function FakeRange(sh, r, c, nr, nc) {
  if (r < 1 || c < 1 || nr < 1 || nc < 1) throw new Error('Bad range ' + [r, c, nr, nc]);
  if (r + nr - 1 > sh.maxRows || c + nc - 1 > sh.maxCols) throw new Error('Range ' + [r, c, nr, nc] + ' is outside ' + sh.name + ' (' + sh.maxRows + 'x' + sh.maxCols + ')');
  this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc;
}
FakeRange.prototype = {
  each: function (fn) { for (var i = 0; i < this.nr; i++) for (var j = 0; j < this.nc; j++) fn(this.sh.cell(this.r + i, this.c + j), i, j); return this; },
  grid: function (vals, prop, name) {
    if (vals.length !== this.nr || vals.some(function (row) { return row.length !== this.nc; }, this)) throw new Error(name + ': shape does not match ' + this.nr + 'x' + this.nc);
    return this.each(function (cl, i, j) { cl[prop] = vals[i][j]; });
  },
  one: function (prop, v) { return this.each(function (cl) { cl[prop] = v; }); },
  setValues: function (vals) {
    return this.grid(vals, 'v', 'setValues').each(function (cl) {
      cl.formula = '';
      if (typeof cl.v === 'string' && cl.fmt !== '@' && /^\d{4}-\d{2}(-\d{2})?$/.test(cl.v)) { var p = cl.v.split('-'); cl.v = new Date(+p[0], +p[1] - 1, +(p[2] || 1)); }
    });
  },
  getValues: function () { var out = []; for (var i = 0; i < this.nr; i++) { var row = []; for (var j = 0; j < this.nc; j++) row.push(this.sh.cell(this.r + i, this.c + j).v); out.push(row); } return out; },
  getDisplayValues: function () { return this.getValues().map(function (r) { return r.map(function (v) { return v === '' ? '' : String(v); }); }); },
  setNumberFormat: function (f) { return this.one('fmt', f); }, setNumberFormats: function (g) { return this.grid(g, 'fmt', 'setNumberFormats'); },
  setBackground: function (v) { return this.one('bg', v); }, setBackgrounds: function (g) { return this.grid(g, 'bg', 'setBackgrounds'); },
  setFontColor: function (v) { return this.one('color', v); }, setFontColors: function (g) { return this.grid(g, 'color', 'setFontColors'); },
  setFontWeight: function (v) { return this.one('weight', v); }, setFontWeights: function (g) { return this.grid(g, 'weight', 'setFontWeights'); },
  setFontStyles: function (g) { return this.grid(g, 'style', 'setFontStyles'); }, setFontSizes: function (g) { return this.grid(g, 'size', 'setFontSizes'); },
  setHorizontalAlignments: function (g) { return this.grid(g, 'align', 'setHorizontalAlignments'); }, setWraps: function (g) { return this.grid(g, 'wrap', 'setWraps'); },
  setFontLines: function (g) { return this.grid(g, 'line', 'setFontLines'); },
  setFontFamily: function (v) { return this.one('font', v); }, setFontSize: function (v) { return this.one('size', v); },
  setVerticalAlignment: function () { return this; }, setBorder: function () { return this.one('border', true); },
  setDataValidation: function (rule) { return this.one('validation', rule); }, clearDataValidations: function () { return this.one('validation', null); },
  setFormula: function (f) { return this.one('formula', f); }, setNotes: function (g) { return this.grid(g, 'note', 'setNotes'); },
  getRow: function () { return this.r; }, getColumn: function () { return this.c; }, getSheet: function () { return this.sh; }
};

var fakeSheetId = 100;
function FakeSheet(name, grid) {
  this.name = name; this.cells = {}; this.maxRows = 1000; this.maxCols = 26; this.frozenRows = 0; this.frozenCols = 0;
  this.hidden = false; this.id = fakeSheetId++; this.widths = {}; this.heights = {};
  if (grid) {
    this.maxRows = Math.max(grid.length, 1); this.maxCols = Math.max(grid[0].length, 1);
    for (var r = 0; r < grid.length; r++) for (var c = 0; c < grid[r].length; c++) this.cell(r + 1, c + 1).v = grid[r][c];
  }
}
FakeSheet.prototype = {
  cell: function (r, c) { var k = r + ':' + c; return this.cells[k] || (this.cells[k] = { v: '', fmt: '' }); },
  getName: function () { return this.name; }, getSheetId: function () { return this.id; },
  getRange: function (r, c, nr, nc) { return new FakeRange(this, r, c, nr || 1, nc || 1); },
  lastRowCol: function () {
    var lr = 0, lc = 0;
    for (var k in this.cells) { var cl = this.cells[k]; if (cl.v !== '' && cl.v !== null) { var p = k.split(':'); lr = Math.max(lr, +p[0]); lc = Math.max(lc, +p[1]); } }
    return [lr, lc];
  },
  getLastRow: function () { return this.lastRowCol()[0]; },
  getDataRange: function () { var l = this.lastRowCol(); return this.getRange(1, 1, Math.max(l[0], 1), Math.max(l[1], 1)); },
  getMaxRows: function () { return this.maxRows; }, getMaxColumns: function () { return this.maxCols; },
  insertRowsAfter: function (a, n) { this.maxRows += n; }, insertColumnsAfter: function (a, n) { this.maxCols += n; },
  deleteRows: function (from, n) { if (from + n - 1 > this.maxRows) throw new Error('deleteRows outside sheet'); this.maxRows -= n; this.drop(); },
  deleteColumns: function (from, n) { if (from + n - 1 > this.maxCols) throw new Error('deleteColumns outside sheet'); this.maxCols -= n; this.drop(); },
  drop: function () { for (var k in this.cells) { var p = k.split(':'); if (+p[0] > this.maxRows || +p[1] > this.maxCols) delete this.cells[k]; } },
  clear: function () { this.cells = {}; }, clearConditionalFormatRules: function () {},
  setFrozenRows: function (n) { this.frozenRows = n; }, setFrozenColumns: function (n) { this.frozenCols = n; },
  getFrozenRows: function () { return this.frozenRows; }, getFrozenColumns: function () { return this.frozenCols; },
  setHiddenGridlines: function () {}, setColumnWidth: function (c, w) { this.widths[c] = w; }, setRowHeight: function (r, h) { FAKE.calls++; this.heights[r] = h; },
  setRowHeights: function (r, n, h) { FAKE.calls++; for (var i = 0; i < n; i++) this.heights[r + i] = h; },
  hideSheet: function () { this.hidden = true; }, setTabColor: function (c) { this.tab = c; },
  charts: null,
  getCharts: function () { return (this.charts || []).slice(); },
  removeChart: function (c) { this.charts.splice(this.charts.indexOf(c), 1); },
  insertChart: function (c) { (this.charts || (this.charts = [])).push(c); },
  newChart: function () {
    var sheet = this, spec = { ranges: [], options: {} };
    var b = {
      asAreaChart: function () { spec.type = 'area'; return b; }, asLineChart: function () { spec.type = 'line'; return b; },
      addRange: function (r) { if (r.getSheet() !== sheet) throw new Error('chart range on another sheet'); spec.ranges.push(r); return b; },
      setNumHeaders: function (n) { spec.headers = n; return b; }, setOption: function (k, v) { spec.options[k] = v; return b; },
      setPosition: function (r, c) { if (r > sheet.maxRows || c > sheet.maxCols) throw new Error('chart anchored outside the sheet'); spec.at = [r, c]; return b; },
      build: function () { return spec; }
    };
    return b;
  }
};

var FakeSS = {
  sheets: [], active: null,
  getSheetByName: function (n) { for (var i = 0; i < this.sheets.length; i++) if (this.sheets[i].name === n) return this.sheets[i]; return null; },
  insertSheet: function (n) { if (this.getSheetByName(n)) throw new Error('Sheet exists: ' + n); var s = new FakeSheet(n); this.sheets.push(s); return s; },
  getSheets: function () { return this.sheets.slice(); },
  setActiveSheet: function (s) { this.active = s; return s; },
  moveActiveSheet: function (pos) { var i = this.sheets.indexOf(this.active); this.sheets.splice(i, 1); this.sheets.splice(pos - 1, 0, this.active); },
  deleteSheet: function (s) { this.sheets.splice(this.sheets.indexOf(s), 1); },
  toast: function (m) { FAKE.toasts.push(m); }, getSpreadsheetTimeZone: function () { return 'Asia/Kolkata'; }
};

function menuChain() { var m = { addItem: function () { return m; }, addSeparator: function () { return m; }, addToUi: function () { FAKE.menu = true; } }; return m; }
var SpreadsheetApp = {
  getActive: function () { return FakeSS; },
  getUi: function () { return { createMenu: function () { return menuChain(); }, alert: function () { FAKE.alerts.push([].slice.call(arguments).join(' | ')); }, showModalDialog: function (h, t) { FAKE.dialog = { html: h.html, title: t }; }, ButtonSet: { OK: 'OK' } }; },
  newDataValidation: function () {
    var rule = { list: null };
    var b = { requireValueInList: function (l) { rule.list = l; return b; }, setAllowInvalid: function (x) { rule.allowInvalid = x; return b; }, build: function () { return rule; } };
    return b;
  },
  BorderStyle: { SOLID: 'solid', SOLID_MEDIUM: 'medium' }
};
var HtmlService = { createHtmlOutput: function (h) { var o = { html: h, setWidth: function () { return o; }, setHeight: function () { return o; } }; return o; } };
var PropertiesService = { getDocumentProperties: function () { return {
  getProperty: function (k) { return FAKE.props.hasOwnProperty(k) ? FAKE.props[k] : null; },
  setProperty: function (k, v) { if (String(v).length > 9000) throw new Error('Property too big: ' + String(v).length); FAKE.props[k] = String(v); } }; } };
var Utilities = {
  formatDate: function (d, tz, f) {
    FAKE.formatCalls++;
    function p(n) { return (n < 10 ? '0' : '') + n; }
    if (f === 'yyyy-MM-dd') return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    return d.getDate() + ' Nov 2026, 10:00';
  },
  parseCsv: function (t) { return Core.parseCSV(t); }
};
var UrlFetchApp = { fetch: function (url) {
  FAKE.fetched.push(url);
  var body = FAKE.urls[url];
  return { getResponseCode: function () { return body === undefined ? 404 : 200; }, getContentText: function () { return body; } };
} };

// Make a grid look like Sheets' File > Import with "convert text to numbers and dates" ticked.
function asImported(csvText) {
  return Core.parseCSV(csvText).map(function (row, r) {
    return row.map(function (v) {
      if (r === 0 || v === '') return v;
      var m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
      if (/^\d{4}-\d{2}$/.test(v)) { var p = v.split('-'); return new Date(+p[0], +p[1] - 1, 1); }
      if (/^-?\d+(\.\d+)?$/.test(v)) return parseFloat(v);
      return v;
    });
  });
}
function resetFake() { FakeSS.sheets = []; FakeSS.active = null; FAKE.toasts = []; FAKE.alerts = []; FAKE.fetched = []; FAKE.props = {}; FAKE.urls = {}; }
