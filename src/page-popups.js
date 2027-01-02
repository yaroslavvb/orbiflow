// page-popups.js — one card, menu or list is up at a time: what opens puts the others away. (The card at the cost does by a tap; one that a mouse brings by resting there stands beside what is open: sig-cost.js.)

export function createPagePopups({ parts }) {
  /** Dismiss every floating popup, menu and card except `keep` ('' closes all). */
  function closePopups(keep = '') {
    if (keep !== 'path') parts.paths?.pathPop.close(false);
    if (keep !== 'centre') parts.centre?.centrePop.close(false);
    if (keep !== 'tc') parts.timeColor?.tcDialog.close(false);
    if (keep !== 'print') parts.printMenu?.closePrintMenu(false);
    if (keep !== 'views') parts.views?.closeViewsNote(false);
    if (keep !== 'sv') parts.surfaceViews?.close(false);
    if (keep !== 'cost') parts.sigField?.shutCost();
  }
  const closeViewsNote = (restoreFocus = false) => parts.views.closeViewsNote(restoreFocus);

  return { closePopups, closeViewsNote };
}
