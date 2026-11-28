# Set up the demo Google Sheet (about 15 minutes, once)

You need a Google account and the files in this folder. You don't need any code skills.

## 1. Make the sheet and add the data
1. Go to **sheets.new**. A blank Google Sheet opens. Name it **Ad Performance Ledger (demo)**.
2. **File → Import → Upload** and pick `data/dim_tracking_codes.csv`.
   - Import location: **Insert new sheet(s)**.
   - Separator: **Comma**. Leave "Convert text to numbers, dates, and formulas" **ticked**.
   - Click **Import data**. A tab called `dim_tracking_codes` appears.
3. Do step 2 again for the other five files:
   - `data/search_daily.csv`
   - `data/meta_daily.csv`
   - `data/youtube_daily.csv`
   - `data/leads.csv` (the biggest file, about 1 lakh rows; give it a minute)
   - `data/targets_monthly.csv`

   Keep the tab names exactly as they are. The script finds the data by these names.
4. Leave the empty **Sheet1** tab. The script removes it.

## 2. Add the script
1. **Extensions → Apps Script.** A code editor opens in a new browser tab.
2. Delete everything in `Code.gs`.
3. On your Mac, open `apps-script/Ledger.gs` in TextEdit, select all (⌘A), copy (⌘C), and paste it into `Code.gs` (⌘V).
4. Click **💾 Save**. Name the project **Ledger** if it asks.

## 3. First run
1. In the Apps Script tab, pick **ledgerRefresh** from the function list at the top, then click **▶ Run**.
2. Google asks for permission the first time. Click **Review permissions**, pick your account, then **Advanced → Go to Ledger (unsafe) → Allow**.
   - "Unsafe" only means Google hasn't reviewed your own script. It only works on this sheet. (It can also read a web link, but only if you fill the optional "Data link" setting.)
3. Wait until the log at the bottom says **Execution completed** (1–3 minutes).
4. Go back to the sheet and reload the page once. A **Ledger** menu appears at the top.

## 4. Quick check (2 minutes)
Each of these should be true. If one isn't, copy the message you see and send it to Claude.
| Where | What you should see |
|---|---|
| Tabs at the bottom | 🏠 Home · 📊 Channel Report · 📈 Trends · 🎯 Month Targets · 🗒️ Leadership Summary · ⚙️ Setup & Checks, then the `data_…` tabs. The 6 imported tabs are now hidden. |
| 🏠 Home | Status **"Usable, with warnings"** (amber). This is expected: the sample data has 18 leads on unknown codes on purpose, and YouTube campaigns were paused. |
| 📊 Channel Report | Oct 2026, **All channels**: Spend **₹49,22,214**, Leads **5,864**, CPL **₹839** |
| 📊 Channel Report | Change **Product** to P1. The table redraws within a few seconds. |
| 📊 Channel Report | **Saved on** lists one demo copy: "15 Oct 2026 (demo) · Oct 2026 (so far) · All". |
| 📈 Trends | Coloured grid with small trend lines on the right, and a stacked chart beside the "Channel mix" table |
| Menu **Ledger → Channel ribbon (chart)** | A pop-up with the ribbon chart |
| 🎯 Month Targets | Change **Up to day** to 20: the cards change and a line appears saying what is needed per day |

Then put it back: **Ledger → Reset demo**.

## 5. Share it
1. Click **🏠 Home** so the sheet opens there for visitors.
2. **Share → General access → Anyone with the link → Viewer.** Copy the link.
3. For the **"Make a copy"** link, take the same link and change the end from `/edit…` to `/copy`.
   Anyone who opens it gets their own copy, with the script included, and can use every dropdown and menu.
4. Put both links in `README.md`, where it says `ADD_SHEET_LINK` and `ADD_COPY_LINK`.

Visitors with a view-only link can switch tabs and scroll, but **can't use the dropdowns**. That's how Google works. The web demo (Vercel) and the "Make a copy" link are for trying things.

## 6. Screenshots for the README
In the sheet, open each tab, press **⌘ Shift 4** and drag over the top part (the title plus about 25 rows). The Mac saves the picture on your Desktop. Rename the pictures and put them in `docs/screenshots/`:
| What | File |
|---|---|
| 🏠 Home | `home.png` |
| 📊 Channel Report | `channel-report.png` |
| 📈 Trends (grid) | `trends.png` |
| Ribbon pop-up (Ledger → Channel ribbon) | `ribbon.png` |
| 🎯 Month Targets (cards and day table) | `month-targets.png` |
| 🗒️ Leadership Summary | `leadership-summary.png` |
| ⚙️ Setup & Checks | `setup-checks.png` |

## If something goes wrong
- **"Missing data: …"**: a CSV tab has a different name. Rename it to exactly the name in the message, then **Ledger → Refresh data**.
- **"Exceeded maximum execution time"**: run **ledgerRefresh** once more. The second run is faster.
- **A dropdown doesn't change anything**: wait 2–3 seconds. Dropdowns only work for people who can edit the sheet (you, or anyone using a copy).
- **A ⚠️ line on ⚙️ Setup & Checks**: a value you typed isn't allowed. The sheet used the default instead. Fix the yellow cell, then **Ledger → Rebuild views**.
- **To start fresh**: **Ledger → Reset demo**. The imported data tabs are never changed.
