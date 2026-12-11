/**
 * Static guards for project rules that are about structure rather than behaviour.
 * They read the source files; nothing is executed.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
const filesIn = (dir) => fs.readdirSync(path.join(SRC, dir)).filter((f) => f.endsWith('.js')).map((f) => dir + '/' + f);

/** Body of a top-level function declaration (up to the next top-level declaration). */
function functionBody(source, name) {
  const start = source.indexOf('\nfunction ' + name + '(');
  if (start === -1) return null;
  const next = source.indexOf('\nfunction ', start + 1);
  return source.slice(start, next === -1 ? undefined : next);
}

describe('layering', () => {
  test.each(filesIn('core'))('%s uses no UI, properties, cache, lock or session (a library would share them across clients)', (file) => {
    const source = read(file);
    expect(source).not.toMatch(/\b(PropertiesService|CacheService|LockService|Session)\./);
    expect(source).not.toMatch(/\.getUi\(|\.toast\(|Browser\./);
  });

  test.each(['core/VarianceEngine.js', 'core/EmailDraft.js'])('%s is pure: no Apps Script services at all', (file) => {
    expect(read(file)).not.toMatch(/\b(SpreadsheetApp|Utilities|PropertiesService|LockService|Session|GmailApp|DriveApp)\b/);
  });
});

describe('admin gate', () => {
  test('privileged entry points go through runAdminAction_', () => {
    const source = read('shell/Entrypoints.js');
    ['generateMonthlyComparisonReport', 'createClientEmailDraft'].forEach((name) => {
      expect(functionBody(source, name)).toMatch(/return runAdminAction_\(/);
    });
  });

  test('runAdminAction_ checks the session before running anything', () => {
    const body = functionBody(read('shell/Entrypoints.js'), 'runAdminAction_');
    expect(body.indexOf('requireAdmin_()')).toBeGreaterThan(-1);
    expect(body.indexOf('requireAdmin_()')).toBeLessThan(body.indexOf('fn()'));
  });

  test('Gmail is only used to create a draft, in one place; nothing is ever sent', () => {
    const ours = ['Config.js', ...filesIn('core'), ...filesIn('shell'), ...filesIn('tools')];
    const usingGmail = ours.filter((file) => /GmailApp/.test(read(file)));
    expect(usingGmail).toEqual(['core/Report.js']);
    expect(read('core/Report.js').match(/GmailApp\.\w+/g)).toEqual(['GmailApp.createDraft']);
    ours.forEach((file) => expect(read(file)).not.toMatch(/\.sendEmail\(|\.send\(\)|MailApp/));
  });

  test('no hard-coded admin code', () => {
    ['Config.js', ...filesIn('core'), ...filesIn('shell'), ...filesIn('tools')].forEach((file) => {
      expect(read(file)).not.toMatch(/PROSPR2025/);
    });
  });
});
