// print-apply.js — another print is put on: what the page's choice, the meters, the fluid, the pane and the address do with it.

import { PRINTS, enginePrint, entryOf, figured, isWoven } from './print-kinds.js';
import { defaultPrintOf, noPrintOn } from './print-on.js';

export function createApplyPrint({
  page, getFluid, getGovernor, getFidelity, getPageFidelity, getPlayCtrl, fluidy, marksDefault, marksOn, sizeFigures,
  evalKagomeStatus, wovenKind, paneBuild, say, address, request, listed, syncPrintUI,
}) {
  /**
   * `kind` is put on; one the surface has nothing to show of gives way to its default. exact: the weave named, and not
   * the one the surface takes best; explicit: he chose it, and it is what he wants from here on; quiet: the address
   * says nothing yet. False where there is no such print. (The Jets and the Pants open without the group's marks where he
   * chooses them. One that comes back by itself, as Unfold is shut, has the marks as he left them.)
   */
  function applyPrint(kind, exact = false, { explicit = true, quiet = false } = {}) {
    if (!PRINTS.includes(kind)) return false;
    const m = page.view.m;
    const print = page.print;
    const fluid = getFluid();
    const governor = getGovernor();
    getFidelity().suppress(450);
    if (explicit) page.choice.printWant = entryOf(kind);
    getPageFidelity().endStreak();
    if (typeof governor.resetForSwitch === 'function') governor.resetForSwitch();
    governor.resetWindow();
    governor.suppressMotionAdaptation(1500);
    const wasFluid = fluidy(), jetsWere = !marksDefault(), waits = page.choice.printAside?.kind === print.kind ? enginePrint(print.kind) : '';
    if (noPrintOn(m, kind)) kind = defaultPrintOf(m);
    else if (isWoven(kind) && !exact) kind = wovenKind();
    print.kind = kind;
    if (figured(kind)) sizeFigures(true);
    if (kind === 'kagome') evalKagomeStatus(true);
    listed(kind);
    syncPrintUI();
    page.pane.collarFor = '';
    const isNowFluid = fluid.applyOnPrintChange(enginePrint(kind), wasFluid, waits);
    getPlayCtrl().syncAnimPause?.();
    if (explicit && !jetsWere && !marksDefault() && marksOn()) { page.choice.marksHis = false; page.pane.scStale = true; }
    getPlayCtrl().refreshSpeed();
    say();
    if (!isNowFluid) paneBuild(false, true);
    if (!quiet) address();
    page.pane.dirty2 = true; request();
    return true;
  }
  return applyPrint;
}
