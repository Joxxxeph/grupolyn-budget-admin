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

  test('VarianceEngine is pure: no Apps Script services at all', () => {
    expect(read('core/VarianceEngine.js')).not.toMatch(/\b(SpreadsheetApp|Utilities|PropertiesService|LockService|Session|GmailApp|DriveApp)\b/);
  });
});

describe('admin gate', () => {
  test('privileged entry points go through runAdminAction_', () => {
    const source = read('shell/Entrypoints.js');
    ['generateMonthlyComparisonReport'].forEach((name) => {
      expect(functionBody(source, name)).toMatch(/return runAdminAction_\(/);
    });
  });

  test('runAdminAction_ checks the session before running anything', () => {
    const body = functionBody(read('shell/Entrypoints.js'), 'runAdminAction_');
    expect(body.indexOf('requireAdmin_()')).toBeGreaterThan(-1);
    expect(body.indexOf('requireAdmin_()')).toBeLessThan(body.indexOf('fn()'));
  });

  test('our code has no Gmail usage and no hard-coded admin code', () => {
    const ours = ['Config.js', ...filesIn('core'), ...filesIn('shell'), ...filesIn('tools')];
    ours.forEach((file) => {
      const source = read(file);
      expect(source).not.toMatch(/GmailApp/);
      expect(source).not.toMatch(/PROSPR2025/);
    });
  });
});
