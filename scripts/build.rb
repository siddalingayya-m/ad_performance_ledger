# One build step. Run from the tool folder:
#   ruby scripts/build.rb        -> build everything
#   ruby scripts/build.rb test   -> build, then run all tests
#
#  1. Copies the dummy CSVs this tool needs into data/
#  2. Builds preview/data.js with the same logic the sheet uses, then preview/standalone.html (opens by double-click)
#  3. Builds apps-script/Ledger.gs (one paste-ready file for Google Sheets)
#  4. (test) works out the expected numbers straight from the CSVs in Ruby, then runs the tests
#     with macOS's built-in JavaScript engine (nothing to install)
require 'json'
require 'csv'
require 'date'
require 'fileutils'
Encoding.default_external = Encoding::UTF_8
Encoding.default_internal = Encoding::UTF_8

ROOT = File.expand_path('..', __dir__)
SHARED = File.expand_path('../data/clean', ROOT)
JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc'
SOURCES = %w[dim_tracking_codes search_daily meta_daily youtube_daily leads targets_monthly]
path = ->(rel) { File.join(ROOT, rel) }
CORE = %w[src/settings.js src/core.js src/layout.js]

# 1. Data
FileUtils.mkdir_p(path.('data'))
SOURCES.each do |f|
  src = File.join(SHARED, "#{f}.csv")
  FileUtils.cp(src, path.("data/#{f}.csv")) if File.exist?(src)
end

def jsc(files)
  out = Dir.chdir(ROOT) { IO.popen([JSC] + files, err: [:child, :out], &:read) }
  [out, $?.success?]
end

# 2. Preview data (the daily cube and health, made by core.js itself) + standalone page
out, ok = jsc(CORE + ['scripts/preview_data.js'])
abort("Preview data failed:\n#{out}") unless ok && out.start_with?('{')
data = JSON.parse(out)
data['refreshedAt'] = Time.now.strftime('%-d %b %Y, %H:%M')
File.write(path.('preview/data.js'), 'window.LEDGER_DATA = ' + JSON.generate(data) + ";\n")

# Only "</script" can end an inline script early; anything wider (like every "</") breaks regular expressions in the code.
safe = ->(s) { s.gsub(%r{</script}i, '<\/script') }
page = File.read(path.('preview/index.html'))
{ '../src/settings.js' => 'src/settings.js', '../src/core.js' => 'src/core.js', '../src/layout.js' => 'src/layout.js',
  'data.js' => 'preview/data.js', 'preview.js' => 'preview/preview.js' }.each do |ref, file|
  page = page.sub(%(<script src="#{ref}"></script>)) { "<script>\n#{safe.(File.read(path.(file)))}\n</script>" }
end
File.write(path.('preview/standalone.html'), page)
File.write(path.('index.html'), page)   # the page Vercel serves (same file, at the root)

# 3. Paste-ready Apps Script. Plain ASCII: every special character is a \uXXXX escape, so copy-paste can't garble it.
ascii = lambda do |s|
  s.gsub(/[^\x00-\x7F]/) do |ch|
    cp = ch.ord
    if cp > 0xFFFF
      cp -= 0x10000
      format('\u%04X\u%04X', 0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF))
    else
      format('\u%04X', cp)
    end
  end
end
gs = "// Ad Performance Ledger - paste this whole file into Extensions > Apps Script (Code.gs).\n" \
     "// Built by scripts/build.rb from src/ and apps-script/Sheet.js. Do not edit here.\n\n"
(CORE + ['apps-script/Sheet.js']).each { |f| gs << File.read(path.(f)) << "\n" }
File.write(path.('apps-script/Ledger.gs'), ascii.(gs))
File.write(path.('apps-script/Ledger_copy_me.txt'), ascii.(gs))   # same file; a .txt opens in TextEdit with a double-click
puts 'Built: data/, preview/data.js, preview/standalone.html + index.html, apps-script/Ledger.gs'

exit unless ARGV.include?('test')

# 4a. Expected numbers, worked out here in Ruby without any of the JavaScript logic
as_of = Date.parse('2026-10-31')
codes = {}
CSV.foreach(path.('data/dim_tracking_codes.csv'), headers: true) { |r| codes[r['tracking_code']] = r['sub_channel'] }
def sub_of(codes, c)
  codes[c] || 'Unmapped codes'
end
periods = {
  'oct2026' => [Date.parse('2026-10-01'), Date.parse('2026-10-31')],
  'sep2026' => [Date.parse('2026-09-01'), Date.parse('2026-09-30')],
  'week19oct' => [Date.parse('2026-10-19'), Date.parse('2026-10-25')],
  'day15oct' => [Date.parse('2026-10-15'), Date.parse('2026-10-15')],
  'oct2025' => [Date.parse('2025-10-01'), Date.parse('2025-10-31')]
}
# product of each code, for the product filter on spend
CSV_PRODUCT = {}
CSV.foreach(path.('data/dim_tracking_codes.csv'), headers: true) { |r| CSV_PRODUCT[r['tracking_code']] = r['product'] }
expected = {}
spend_rows = %w[search_daily meta_daily youtube_daily].flat_map do |file|
  CSV.read(path.("data/#{file}.csv"), headers: true).map { |r| [Date.parse(r['date']), r['tracking_code'], r['spend'].to_f] }
end
lead_rows = CSV.read(path.('data/leads.csv'), headers: true).map do |r|
  [Date.parse(r['lead_date']), r['tracking_code'], r['product'], r['qualified_after_days'], r['sale_after_days'], r['sale_amount'].to_f]
end
periods.each do |key, (a, b)|
  %w[All P1 P2].each do |prod|
    t = Hash.new { |h, k| h[k] = Hash.new(0.0) }
    spend_rows.each do |d, c, s|
      next if d < a || d > b || (prod != 'All' && CSV_PRODUCT[c] != prod)
      t[sub_of(codes, c)]['spend'] += s
    end
    lead_rows.each do |d, c, p, q, sa, amt|
      next if d < a || d > b || d > as_of || (prod != 'All' && p != prod)
      x = t[sub_of(codes, c)]
      x['leads'] += 1
      x['qualified'] += 1 if q && !q.empty? && d + q.to_i <= as_of
      if sa && !sa.empty? && d + sa.to_i <= as_of
        x['sales'] += 1
        x['saleAmount'] += amt
      end
    end
    expected["#{key}|#{prod}"] = t
  end
end
expected['totalLeads'] = lead_rows.count { |r| r[0] <= as_of }
expected['totalSpend'] = spend_rows.sum { |r| r[2] }
plan = CSV.read(path.('data/targets_monthly.csv'), headers: true).select { |r| r['month'] == '2026-10' }
expected['planOct'] = { 'budget' => plan.sum { |r| r['budget_plan'].to_f }, 'leads' => plan.sum { |r| r['leads_target'].to_i } }
p1 = plan.select { |r| r['product'] == 'P1' }
expected['planOctP1'] = { 'budget' => p1.sum { |r| r['budget_plan'].to_f }, 'leads' => p1.sum { |r| r['leads_target'].to_i } }
File.write(path.('tests/expected.js'), 'var EXPECTED = ' + JSON.generate(expected) + ";\n")

# 4b. Run the tests: the logic, the sheet writer on the source files, and the exact paste-ready file
runs = [CORE + ['tests/expected.js', 'tests/tests.js'],
        CORE + ['apps-script/Sheet.js', 'tests/fake_sheets.js', 'tests/sheet_writer_test.js'],
        ['apps-script/Ledger.gs', 'tests/fake_sheets.js', 'tests/sheet_writer_test.js'],
        ['tests/preview_test.js']]
all_ok = runs.all? do |files|
  out, ok = jsc(files)
  puts out
  ok && !out.include?('FAIL') && !out.include?('Exception')
end
puts(all_ok ? 'ALL TESTS PASS' : 'SOME TESTS FAILED')
exit(all_ok ? 0 : 1)
