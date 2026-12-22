// page-answers.js — the page's answers to the pattern's plan (plan-pattern.js, ask): a function for each question, which
// is called when the plan comes to it and never before. They are made once, with the loop, so that a frame makes none.
// What only one frame can answer (how far its motion goes, how long its view has stood) is answered beside the question.

export function createPageAnswers({ page, disc, fluid, playCtrl, pageFidelity, marksOn, fluidHasStructuralOverlay }) {
  return {
    // the page's state
    model: () => page.view.m,
    movedAt: () => page.view.movedAt,
    selected: () => page.choice.sel.length,
    active: () => page.choice.active,
    preview: () => page.choice.pv,
    probe: () => page.hand.probe,
    glide: () => page.hand.glide,
    pendingSlide: () => page.hand.pendingSlide,
    slideUntil: () => page.hand.slideUntil,
    decomposing: () => page.layout.decomposing,
    collarFor: () => page.pane.collarFor,
    collarFast: () => page.pane.collarFast,
    tagsSeeded: () => page.pane.tagsSeeded,
    marks: marksOn,
    structuralOverlay: fluidHasStructuralOverlay,
    // the pane: what the hand does to it, and what its painters can do
    moving: () => disc.moving(),
    holding: () => disc.holding(),
    fading: () => disc.fading(),
    chainGL: () => disc.chainGL(),
    glDrew: () => disc.chainGL(),
    canReproject: () => disc.canReprojectGL && disc.canReprojectGL(),
    canCarryNames: () => disc.canCarryNames(),
    rpx: () => disc.Rpx(),
    // the fluid, Play and the device
    fluidDomain: () => fluid.hasDomain(),
    play: () => playCtrl.getPlay(),
    warmLine: () => playCtrl.hasWarmLine(),
    mobile: () => pageFidelity.isMobileFidelityDevice(),
  };
}
