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
    summary: '\u{1F5D2}️ Leadership Summary',
    setup: '⚙️ Setup & Checks',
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
  ['cpl_green_below', 'CPL is green below (₹)', 1500, 'CPL colour band.'],
  ['cpl_red_above', 'CPL is red above (₹)', 2500, 'Between the two = amber.'],
  ['cpl_target_p1', 'CPL target, P1 (₹)', 1000, 'Used in the Leadership Summary target column.'],
  ['cpl_target_p2', 'CPL target, P2 (₹)', 800, 'Used in the Leadership Summary target column.'],
  ['data_link', 'Data link (folder with the CSV files)', '', 'Optional. A public web folder holding the source CSVs. Blank = read the source tabs in this sheet.']
];

if (typeof module !== 'undefined') module.exports = { LEDGER: LEDGER, LEDGER_DEFAULTS: LEDGER_DEFAULTS };
