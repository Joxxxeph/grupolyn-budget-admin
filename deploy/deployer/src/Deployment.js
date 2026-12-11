/**
 * @file Executes one planned CREATE/UPDATE against a client (real mode only). All side effects
 * come in through `deps`, so the whole sequence is unit-tested with fakes.
 *
 * Safety rules (docs/deployment.md):
 * - CREATE registers the new scriptId BEFORE pushing: if the push fails, the next run updates
 *   that project instead of creating a second one.
 * - UPDATE only touches projects in our registry whose parentId is this spreadsheet,
 *   and backs up their current content first.
 * - After pushing, the content is read back and the library dependency is verified.
 */

/**
 * @param {{spreadsheetId:string}} target
 * @param {{action:string, detail:string}} plan from planTarget_()
 * @param {Object[]} files from buildClientFiles_()
 * @param {string} contentHash
 * @param {{cfg:Object, api:Object, registry:{get:Function, upsert:Function}, backup:Function, now:Function}} deps
 * @returns {{action:string, detail:string, scriptId:string=}}
 */
function executeTarget_(target, plan, files, contentHash, deps) {
  if (plan.action !== 'CREATE' && plan.action !== 'UPDATE') return plan;
  const id = target.spreadsheetId;
  const library = deps.cfg.LIBRARY;
  let entry = deps.registry.get(id);

  try {
    if (plan.action === 'CREATE') {
      const created = deps.api.createProject(deps.cfg.MANAGED_PROJECT_TITLE, id);
      entry = {
        spreadsheetId: id, scriptId: created.scriptId, libraryVersion: '', contentHash: '',
        createdAt: deps.now(), updatedAt: deps.now(), status: 'CREATED_EMPTY'
      };
      deps.registry.upsert(entry);
    } else {
      const project = deps.api.getProject(entry.scriptId);
      if (project.parentId !== id) {
        throw new Error('Project ' + entry.scriptId + ' is not bound to this spreadsheet (parentId ' + project.parentId + '). Not touched.');
      }
      deps.backup(id, entry.scriptId, deps.api.getContent(entry.scriptId));
    }

    deps.api.updateContent(entry.scriptId, files);
    const pushed = deps.api.getContent(entry.scriptId);
    if (!hasLibraryDependency_(pushed.files, library)) {
      throw new Error('Verification failed: the pushed manifest does not declare ' + library.userSymbol + ' v' + library.version + '.');
    }

    deps.registry.upsert(Object.assign({}, entry, {
      libraryVersion: String(library.version), contentHash: contentHash, updatedAt: deps.now(), status: 'OK'
    }));
    return {
      action: plan.action,
      scriptId: entry.scriptId,
      detail: (plan.action === 'CREATE' ? 'Created ' : 'Updated ') + entry.scriptId + ' with ' + library.userSymbol + ' v' + library.version + '.'
    };
  } catch (error) {
    if (entry && entry.scriptId) deps.registry.upsert(Object.assign({}, entry, { updatedAt: deps.now(), status: 'ERROR' }));
    return { action: 'ERROR', scriptId: entry && entry.scriptId, detail: plan.action + ' failed: ' + error.message };
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { executeTarget_ };
}
