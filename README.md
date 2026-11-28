# Ad Performance Ledger

**One Google Sheet that turns ad spend from Google, Bing and Meta, plus every lead, call and sale, into a daily, weekly and monthly report everyone can trust, judged on qualified leads and ROI, not just cost per lead.**

It imports the raw exports, puts every row under one sub-channel, works out every number the same way, holds back numbers that are still maturing, and rebuilds every view from one menu.

> All numbers below come from a sample dataset for a sample brand, "Brand Z", which sells two products (P1, P2) through lead forms and calls. No real company data is used anywhere.

## Try it
1. **In your browser, no sign-in (10 seconds):** https://ad-performance-ledger.vercel.app
   A faithful preview of the sheet: switch tabs, change the dropdowns, open the channel ribbon.
2. **See the real Google Sheet:** https://docs.google.com/spreadsheets/d/1GhHztFcHkkEoO9-eCVmGki9FmUkiQxr6zmueykseS5w/edit?usp=sharing
   Every tab is already built. Just look around.
3. **Use it yourself (optional):** https://docs.google.com/spreadsheets/d/1GhHztFcHkkEoO9-eCVmGki9FmUkiQxr6zmueykseS5w/copy
   This makes your own copy, with the script included. Then the dropdowns and the **Ledger** menu work. Google will warn that the script is "unverified". That's normal for a personal script; it only works on this sheet.

---

## The problem
Spend sits in three ad platforms. Leads, calls and sales sit in lead-system exports. Building the report by hand took hours every day, and two people building it got two different answers.

Cost per lead alone also points the wrong way. In the demo's September 2026 (a month whose numbers are final):

| Sub-channel | CPL | Qualified % | Cost per qualified lead | ROI |
|---|---|---|---|---|
| Meta Leadgen | ₹993 | 28.2% | ₹3,524 | −66.0% |
| Google Generic | ₹1,055 | 38.8% | ₹2,717 | −42.0% |
| Google Brand | ₹340 | 57.6% | ₹590 | +284.3% |

Meta Leadgen *looks* cheaper than Google Generic on CPL. Per qualified lead it costs 30% more, and it loses more money. The Ledger puts quality and ROI next to CPL on every row, so this is the first thing you see.

A second trap is **maturity**. A lead takes up to 7 days to get a call and up to 30 days to turn into a sale. So last week always looks low on quality and last month looks low on sales. The Ledger greys out those numbers (⏳) until they're final, instead of letting them look like a bad week.

## What it does
| Tab | What you get |
|---|---|
| 🏠 **Home** | What the sheet is, how to use it, data status (green / amber / red), dates covered, links to every tab, and **how each number is worked out**: the formula for Spend, Leads, CPL, Qualified %, CPQL, Conversion % (CVR), Commission, ROI, pace and projection, each with a worked example from the data (e.g. CPL = ₹45,08,142 ÷ 5,366 = ₹840) |
| 📊 **Channel Report** | Pick day / week / month, the period, what to compare with (previous period or same period last year) and the product. Every sub-channel with Spend, Leads, CPL, CPL change, Qualified %, CPQL, Sales, ROI, Qualified, Conversion % and Commission; platform subtotals and a total. CPL coloured green / amber / red. Hover over a column header to see its formula. **Saved on** reopens a copy of the report as it stood on an earlier date. |
| 📈 **Trends** | One metric for 12 weeks or 13 months as a heatmap (each row coloured against itself), with a trend line and last-vs-before change. A channel-mix table with a 100% stacked chart, plus a **ranked ribbon chart** (biggest channel on top each week) for leads, spend, qualified leads or sales. |
| 🎯 **Month Targets** | Will the month land on budget and on its lead target? Four cards (budget used, leads achieved, projected spend, projected leads) marked On track / At risk; what's needed per day from here; the day's biggest movers; a table by sub-channel; a day-by-day table and two pacing charts. Pick an earlier day to replay the month. |
| 🗒️ **Leadership Summary** | One printable page: last 4 weeks or 6 months, Brand / Non-brand / Total, Leads, CPL, CPQL, Qualified %, Conversion % and ROI against plan, with three headlines written automatically. Numbers that aren't final stay blank. |
| ⚙️ **Setup & Checks** | 22 data checks with Pass / Warn / Fail and how to fix each one (missing days, repeated rows, unknown codes, leads with no spend, spend with no leads and more), then every setting: maturity days, commission %, CPL bands, CPL targets, as-of date. |

The **Ledger** menu: Refresh data · Rebuild views · Save a copy of the Channel Report · Channel ribbon (chart) · Reset demo · Help.

## How it works (in plain words)
1. **Read the exports.** These are Google and Bing ad-group spend, Meta and YouTube ad spend, the lead list (with when each lead got a call and made a purchase), the code list and the monthly plan. They come from tabs in the sheet or from a web folder.
2. **Map every row to one sub-channel** through its tracking code: Google Brand / Generic / Competitor / YouTube, Bing Brand / Generic, Meta Leadgen / Sales / Awareness. A code nobody recognises is kept under "Unmapped codes" and flagged, **never dropped**. You can fix a mapping by hand on the `data_codes` tab, and your fix survives every refresh.
3. **Never count twice.** Re-importing a day replaces it. A repeated row is kept once and reported.
4. **Count calls and sales "as of" a date.** A call counts once it has happened by the as-of date; a sale the same way. Each sale belongs to the day its lead came in.
5. **Work out every number as total ÷ total** (never an average of averages). CPL = spend ÷ leads · CPQL = spend ÷ qualified leads · ROI = (30% commission − spend) ÷ spend.
6. **Mark what's still maturing:** quality until 7 days after a period ends, sales and ROI until 30 days after.
7. **Draw the views** from one small daily table (date × sub-channel × product), so every dropdown change redraws in seconds.

### Built to be checked
- **994 automated checks.**
  - Every Channel Report number and every worked formula example on Home (5 periods × all / P1 / P2) is compared with sums worked out separately, in another language, straight from the raw CSVs.
  - The sheet code runs end to end against a stand-in for Google Sheets.
  - The web preview is clicked through.
  - Every text colour is tested for readability.
- One build step makes everything from the same source: `ruby scripts/build.rb test`. It uses only what ships with a Mac.

### Files
| Path | What |
|---|---|
| `src/` | The logic (`core.js`), the look of every tab (`layout.js`), settings and fixed lists |
| `apps-script/Ledger.gs` | The one file to paste into Google Sheets (built from `src/` + `apps-script/Sheet.js`) |
| `index.html` | The web demo (same pages as the sheet) |
| `data/` | The sample data |
| `docs/SETUP_DEMO_SHEET.md` | How to set up the Google Sheet in about 15 minutes |
| `tests/` | The checks |

## Screenshots
**📊 Channel Report**
![Channel Report](docs/screenshots/channel-report.png)

**📈 Trends**
![Trends](docs/screenshots/trends.png)

**Channel ribbon**
![Channel ribbon](docs/screenshots/ribbon.png)

**🎯 Month Targets**
![Month Targets](docs/screenshots/month-targets.png)

**🗒️ Leadership Summary**
![Leadership Summary](docs/screenshots/leadership-summary.png)

**⚙️ Setup & Checks**
![Setup & Checks](docs/screenshots/setup-checks.png)

**🏠 Home**
![Home](docs/screenshots/home.png)

**data_daily (one of the data tabs the menu fills)**
![data_daily](docs/screenshots/data-daily.png)

## Built with Claude
I'm a performance marketer, not a software engineer. I built this with Claude (Anthropic's AI) through prompts, reviews and testing. I decided what the report must show and how each number is defined; Claude wrote the code. A version of this sheet saved my team hours every day at work. This is a fresh rebuild on made-up data, so anyone can open it.
