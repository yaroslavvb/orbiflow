// page-popups.js — one card, menu or list is up at a time: what opens puts the others away.

export function createPagePopups({ parts }) {
  /** Dismiss every floating popup, menu and card except `keep` ('' closes all). */
  function closePopups(keep = '') {
    if (keep !== 'path') parts.paths?.pathPop.close(false);
    if (keep !== 'view') parts.viewCard?.viewPop.close(false);
    if (keep !== 'centre') parts.centre?.centrePop.close(false);
    if (keep !== 'tc') parts.timeColor?.tcDialog.close(false);
    if (keep !== 'print') parts.printMenu?.closePrintMenu(false);
    if (keep !== 'views') parts.views?.closeViewsNote(false);
    if (keep !== 'sv') parts.surfaceViews?.close(false);
  }
  /** The views' list, and the view's card with it (page-view-card.js). */
  const closeViewsNote = (restoreFocus = false) => { parts.views.closeViewsNote(restoreFocus); parts.viewCard?.viewPop.close(false); };

  return { closePopups, closeViewsNote };
}
