/**
 * Apps Script loads every file in src/ into ONE global scope: two top-level functions with
 * the same name silently overwrite each other (the last file loaded wins). This guards it.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(full);
    return /\.(js|gs)$/.test(entry.name) ? [full] : [];
  });
}

describe('global namespace of the Apps Script project (src/)', () => {
  const declarations = jsFiles(SRC).flatMap((file) => {
    const source = fs.readFileSync(file, 'utf8');
    return Array.from(source.matchAll(/^function\s+([A-Za-z0-9_$]+)\s*\(/gm), (m) => ({
      name: m[1],
      file: path.relative(SRC, file).replace(/\\/g, '/')
    }));
  });

  test('every top-level function name is unique across files', () => {
    const seen = {};
    const duplicates = [];
    declarations.forEach(({ name, file }) => {
      if (seen[name]) duplicates.push(name + ' (' + seen[name] + ', ' + file + ')');
      else seen[name] = file;
    });
    expect(duplicates).toEqual([]);
  });

  test('no top-level const/let/class in our code (load order across files is not guaranteed)', () => {
    const ours = jsFiles(SRC).filter((f) => !/[\\/]prospr[\\/]/.test(f));
    const offenders = ours.filter((f) => /^(const|let|class)\s/m.test(fs.readFileSync(f, 'utf8')));
    expect(offenders.map((f) => path.relative(SRC, f))).toEqual([]);
  });
});
