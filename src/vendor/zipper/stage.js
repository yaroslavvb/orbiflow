// stage.js — Zip it up's 3D pane: the renderer (render3d.js) and the Scene on it (geo/scene.js).
//
//   const stage = createStage(canvas, labelLayer, isUsed);
//   stage.setScene(scene, frame, immediate)   a new surface (its topology), framed: at once, or by an eased step
//   stage.refresh()                  the scene's state changed: new positions, holes, lines and markers, one draw
//   stage.scene                      the Scene on it, null before the first (the view's state() reads its lines, for the checks)
//   stage.extraMarkers               null, or a function that gives more markers than the scene's own
//   stage.R                          the renderer

import { createRenderer } from './render3d.js';
import { THEME, setDark } from './theme.js';
import { createTurning } from './turning.js';

export function createStage(canvas, labelLayer, isUsed) {
  const R = createRenderer(canvas, { labelLayer, cuts: true, isUsed });
  const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const stage = { R, scene: null, extraMarkers: null };
  function applyTheme() {
    setDark(!!(mq && mq.matches));
    R.setStyle({ front: THEME.front, back: THEME.back, opacity: THEME.opacity, background: null });
  }
  function draw() {
    const lines = stage.scene.lines(), marks = stage.scene.markers();
    if (stage.extraMarkers) marks.push(...stage.extraMarkers());
    R.setCuts(stage.scene.cuts()); R.setLines(lines); R.setMarkers(marks);
    R.render();
  }
  stage.setScene = (scene, frame, immediate) => {
    stage.scene = scene;
    const { positions, indices, round } = scene.finish();
    R.setSurface({ positions, indices, round, tint: scene.tint ? scene.tint() : undefined });
    R.setFrame(frame, immediate);
    draw();
  };
  stage.refresh = () => {
    if (!stage.scene) return;
    R.updatePositions(stage.scene.update());
    draw();
  };
  createTurning(R, canvas.parentElement, canvas);       // how a drag turns the view: a turntable
  if (mq) { const on = () => { applyTheme(); stage.refresh(); }; if (mq.addEventListener) mq.addEventListener('change', on); else if (mq.addListener) mq.addListener(on); }
  applyTheme();
  return stage;
}
