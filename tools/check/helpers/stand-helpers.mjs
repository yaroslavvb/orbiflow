import { pick as pickDevices } from '../../lib/devices.mjs';
import { waitFrames } from '../harness.mjs';

// ---- where things stand: on a wide window the picture is all of it and the keys stand on a card over its top right
// corner (his notes of Fri 11 Dec 2026, 16:38 and 18:24), and nothing that floats lies on a key (the survey of the live
// page of Sat 12 Dec, items 3 to 8). The lists these sections go through: his screens (tools/lib/devices.mjs), the panes,
// and everything that opens over the page.
export function standHelpers() {
  const wide = (host) => pickDevices(host).filter((d) => d.viewport.width >= 900), phones = () => pickDevices('all').filter((d) => d.viewport.width < 600);
  const near = (a, b, e = 1) => !!a && !!b && ['l', 't', 'r', 'b'].every((k) => Math.abs(a[k] - b[k]) <= e);
  const px = (b) => (b ? `${Math.round(b.r - b.l)}×${Math.round(b.b - b.t)} at ${Math.round(b.l)}, ${Math.round(b.t)}` : 'not in sight');
  /** The line that Spacesheep's viewer adds at the end of the page it frames: it sticks to the window's foot, and is
   *  clear until the page is scrolled to its end (read from the live space on Sat 12 Dec 2026). */
  const addLine = (pg) => pg.evaluate(() => {
    const d = document.createElement('div'), bg = document.createElement('div'), line = document.createElement('span');
    d.setAttribute('data-ss-chrome', '1'); d.setAttribute('data-ss-colophon', '');
    d.style.cssText = 'display:block;position:sticky;bottom:0;z-index:2147483000;box-sizing:border-box;padding:22px 16px 10px;text-align:center;pointer-events:none;font:400 12px/18px sans-serif';
    bg.style.cssText = 'position:absolute;inset:0;z-index:-1;background:linear-gradient(to bottom,transparent,#111 22px)';
    line.textContent = 'Made by asking an agent'; line.style.cssText = 'position:relative;color:#fff';
    d.append(bg, line); document.body.append(d);
    const measure = () => {
      const de = document.documentElement, room = Math.max(de.scrollHeight, document.body.scrollHeight) - innerHeight, o = room <= 2 ? 1 : Math.max(0, (Math.min(1, scrollY / room) - 0.4) / 0.6);
      line.style.opacity = o.toFixed(3); bg.style.opacity = Math.min(1, o * 6).toFixed(3); line.style.visibility = o > 0 ? 'visible' : 'hidden';
    };
    addEventListener('scroll', measure, { passive: true }); addEventListener('resize', measure); measure(); setTimeout(measure, 600);
  });
  const FLOATS = ['#print-menu', '#views-note', '#tc-pop', '#path-pop', '#key-note', '#custom-pop', '#unf-pop', '#about .about-sheet', '#famous .famous-sheet'];
  /** What is in sight and where it stands: the picture, the keys that are to hold still, everything that floats with the
   *  keys it lies on, and the keys whose middle something else lies on. A sheet over the whole page (the catalogue, the
   *  ⓘ's card) makes the page behind it deaf: what it lies on is asked all the same, whether its keys can be pressed is not. */
  const look = (pg) => pg.evaluate((FLOATS) => {
    const W = document.documentElement.clientWidth, H = innerHeight, q = (s) => document.querySelector(s);
    const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const seen = (el) => !!el && !el.hidden && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 3;
    const on = (a, b) => a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1, name = (el) => el.id || el.className || el.tagName;
    const keys = [...document.querySelectorAll('button, input, select, a[href], [role="slider"], .jrail')].filter((k) => seen(k) && !k.closest('[data-ss-colophon]'));
    const floats = FLOATS.map(q).filter(seen), modal = q('dialog[open]');
    const clipped = (k) => { const b = box(k), x = (b.l + b.r) / 2, y = (b.t + b.b) / 2; for (let p = k.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll|hidden|clip/.test(s.overflowX + s.overflowY)) { const c = box(p); if (x < c.l || x > c.r || y < c.t || y > c.b) return true; } } return x < 0 || y < 0 || x > W || y > H; };
    const under = [];
    if (!modal) for (const k of keys) {
      if (k.disabled || clipped(k)) continue;
      const b = box(k), hit = document.elementFromPoint((b.l + b.r) / 2, (b.t + b.b) / 2);
      if (!hit || hit === k || k.contains(hit) || (hit.contains(k) && !hit.matches('html, body, main.app, .slot-main, .stage'))) continue;
      if (hit.closest('label, .custom-field') && hit.closest('label, .custom-field').contains(k)) continue;
      // (in a row that slides, with a key that stays at its end over the others, what is under that key is out of sight like what is past the row's edge)
      const end = hit.closest('button');
      if (end && end.parentElement === k.parentElement && getComputedStyle(end).position === 'sticky') continue;
      under.push(`${name(k)} under ${name(hit)}`);
    }
    const line = q('body > [data-ss-colophon]'), c = getComputedStyle(q('.app'), '::after'), a = box(q('.app')), n = (v) => parseFloat(v) || 0;
    const card = c.content !== 'none' && c.display !== 'none' ? { l: a.l + n(c.left), t: a.t + n(c.top), r: a.r - n(c.right), b: a.b - n(c.bottom) } : null;
    const at = (x, y) => { const el = document.elementFromPoint(x, y); return !el ? '' : el.closest('#slot-main') ? 'picture' : name(el); };
    const p = box(q('#slot-main'));
    return { W, H, pic: p, full: seen(q('#full-btn')) ? box(q('#full-btn')) : null, field: box(q('.custom-field')), tabs: seen(q('#tab-pattern')) ? box(q('#tab-pattern')) : null, dec: seen(q('#dec')), card, under,
      resets: [['#reset2', '#stage2'], ['#reset3', '#stage3']].filter(([s]) => seen(q(s))).map(([s, on]) => ({ ...box(q(s)), own: box(q(on)) })), side: q('#work').dataset.dec === '1' ? box(q('#slot-small')) : null,
      floats: floats.map((f) => ({ name: name(f), ...box(f), out: box(f).l < -0.5 || box(f).t < -0.5 || box(f).r > W + 0.5 || box(f).b > H + 0.5, covers: keys.filter((k) => !f.contains(k) && !k.contains(f) && !clipped(k) && on(box(f), box(k))).map(name) })),
      line: line ? { ...box(line), seen: [...line.children].some((e) => Number(getComputedStyle(e).opacity) > 0.02 && getComputedStyle(e).visibility !== 'hidden') } : null,
      beside: card ? [at(card.l - 12, (card.t + card.b) / 2), at((card.l + card.r) / 2, card.b + 14), at(p.l + (p.r - p.l) * 0.3, p.t + (p.b - p.t) * 0.6)] : null, onCard: card ? at(card.r - 14, box(q('.top h1')).t + 12) : null,
      sideways: document.documentElement.scrollWidth - W, down: document.documentElement.scrollHeight - H - (line ? box(line).b - box(line).t : 0) };
  }, FLOATS);
  /** How the column stands, in a few words where something is out of line: with the scissors on all of it begins at one
   *  edge and ends at one, and over the picture the line of figures has the card for its ground and none of its own. */
  const outOfLine = (pg) => pg.evaluate(() => {
    const r = (q) => { const e = document.querySelector(q); return e && e.getClientRects().length ? e.getBoundingClientRect() : null; }, said = [];
    const spread = (side, list) => { const at = list.map(([n, q]) => [n, r(q)]).filter((x) => x[1]).map(([n, b]) => [n, b[side]]), v = at.map((x) => x[1]); if (Math.max(...v) - Math.min(...v) > 1.5) said.push(at.map(([n, x]) => `${n} at ${Math.round(x)}`).join(', ')); };
    spread('left', [['the title', '.top h1'], ['the field', '.custom-field'], ['the tabs', '.win-bar .tabs'], ['the first feature', '#feats .feat'], ['what to do next', '#sub3'], ['the other picture', '.work[data-dec="1"] #slot-small'], ['the cards', '#cards'], ['the page\'s line', '#status']]);
    spread('right', [['the full-screen key', '#full-btn'], ['the other picture', '.work[data-dec="1"] #slot-small'], ['the cards', '#cards'], ['Start over', '#startover']]);
    if (document.getElementById('work').dataset.dec === '0') for (const q of ['#fps-meter', '#fps-hide']) { const c = getComputedStyle(document.querySelector(q)); if (c.backgroundImage !== 'none' || !/rgba\(.*, 0\)|transparent/.test(c.backgroundColor)) said.push(`${q} has a ground of its own`); }
    return said.join('; ');
  });
  // (with both pictures up, each one's round arrow stands on that picture)
  const strayed = (g) => (g.resets.length === 2 && g.resets.every((r) => r.l >= r.own.l && r.r <= r.own.r && r.t >= r.own.t && r.b <= r.own.b) ? '' : g.resets.map((r) => `${px(r)}, its picture ${px(r.own)}`).join(' and '));
  const pressWith = (pg, touch) => (sel, o = {}) => (touch ? pg.tap(sel, o) : pg.click(sel, o));
  const hold = async (pg, sel) => { const b = await pg.locator(sel).boundingBox(); await pg.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await pg.mouse.down(); await pg.waitForTimeout(650); await pg.mouse.up(); };
  const still = (pg) => pg.evaluate(() => Promise.race([new Promise((r) => setTimeout(r, 1500)), Promise.all(document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().endTime < 3000).map((a) => a.finished.catch(() => null)))]).then(() => true));
  /** Everything that opens over the page, by the key that opens it; one whose key is not in sight in a pane is another pane's. */
  const OPENS = [
    ['the prints', '#print-pick', (pg, press) => press('#print-pick'), '#print-menu'],
    ['all the prints, by a hold', '#print-pick', (pg) => hold(pg, '#print-pick'), '#print-menu'],
    ['the views', '#views-key', (pg, press) => press('#views-key'), '#views-note'],
    ['Time + Color', '#print-tc', (pg, press) => press('#print-tc'), '#tc-pop'],
    ['Play\'s card', '#go2', (pg) => hold(pg, '#go2'), '#path-pop'],
    ['the question mark', '.guest:not([hidden]) .jask', (pg, press) => press('.guest:not([hidden]) .jask'), '.guest:not([hidden]) > .jpop'],
    ['the ⓘ', '#info-btn', (pg, press) => press('#info-btn'), '#about .about-sheet'],
    ['the catalogue', '#famous-key', (pg, press) => press('#famous-key'), '#famous .famous-sheet'],
  ];
  const up = (pg, sel) => pg.evaluate((s) => { const el = document.querySelector(s); return !!el && !el.hidden && el.getClientRects().length > 0 && el.checkVisibility({ visibilityProperty: true }); }, sel);
  /** The panes on one page, in the order a hand goes through them: [its name, how to come to it from the one before]. */
  const guest = (pg, id, on) => pg.waitForFunction(([id, on]) => document.getElementById(id).hidden === !on, [id, on], { timeout: 20000 });
  const PANES = [
    ['the pattern', null],
    ['the Surface', (pg, press) => press('#tab-surface')],
    ['Unfold', async (pg, press) => { await press('#unf-open'); await guest(pg, 'unfview', true); }],
    // (one key carries both views since his note of Mon 14 Dec 2026, 10:00: from Unfold, the switch at the end of its strip brings Zip it up, and the key shuts it)
    ['Zip it up', async (pg, press) => { await press('#unf-kind'); await guest(pg, 'unfview', false); await guest(pg, 'zipview', true); }],
    ['the scissors, no cut', async (pg, press) => { await press('#unf-open'); await guest(pg, 'zipview', false); await press('#dec'); }],
    ['one cut', async (pg, press) => { for (const i of [0, 1]) { await pg.locator('#feats button').nth(i)[(await pg.evaluate(() => matchMedia('(pointer: coarse)').matches)) ? 'tap' : 'click'](); await waitFrames(pg, 3); } await press('#cut'); await pg.waitForFunction(() => window.orbiflow.state().cuts.length === 1); }],
  ];
  // (three cuts, as a link has them)
  const THREE = 'k=333333&p=12a.34b.05c.acb&c=3.84969_-0.468_1/3.84969_0.369_2/3.84969_0_3&chart=klein&print=jets';
  return { wide, phones, near, outOfLine, strayed, px, addLine, look, pressWith, hold, still, OPENS, PANES, THREE, up, guest };
}
