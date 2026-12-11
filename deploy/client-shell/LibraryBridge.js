/**
 * @file Bridge between the client shell and the master library (bonus, see docs/deployment.md).
 *
 * The shell (Menu, Auth, Entrypoints) is the same code as in src/shell and calls
 * generateReport_(ss, cfg) and createReportDraft_(ss, cfg, recipient). In a managed client project
 * those names resolve HERE and go to the shared library, with this client's overrides (generated
 * by the deployer in ClientOverrides).
 * Auth, sessions and the document lock stay local to the client project.
 */
function generateReport_(ss, cfg) {
  return LynBudgetCore.generateReport(ss, Object.assign(cfg, clientOverrides_()));
}

function createReportDraft_(ss, cfg, recipient) {
  return LynBudgetCore.createEmailDraft(ss, Object.assign(cfg, clientOverrides_()), recipient);
}
