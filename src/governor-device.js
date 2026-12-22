// governor-device.js — the device the quality governor (governor.js) goes by: the flags it was told or found, a touch that
// lasts, and the card's class, told again as soon as a context names the card. What a class is: device-profile.js.

import { detectGovernorDevice, readGlRenderer, readMaxTexSize, classifyGpu, deviceView } from './device-profile.js';

/**
 * The device of one governor, from what createGovernor was given (`opts`): one record, whose fields the governor only reads.
 *   gpuInfo       the profile of the card's class: the level it starts at, its floor, its ceilings, whether it is locked
 *   view          the device as the levers of src/plan-governor.js are handed it (deviceView): the two flags, a touch that
 *                 lasts included, under the class it goes by now. Made again wherever one of those is set, so that no
 *                 lever's call makes one
 *   renderer      the card's name, '' until one is known
 *   touchActive   a finger is on the picture
 */
export function createGovernorDevice(opts) {
  const getGl = typeof opts.getGl === 'function' ? opts.getGl : null;
  const found = opts.isPhone === undefined || opts.isTouch === undefined ? detectGovernorDevice() : {};
  const isPhone = opts.isPhone !== undefined ? !!opts.isPhone : found.isPhone;
  const takesTouch = isPhone || (opts.isTouch !== undefined ? !!opts.isTouch : found.isTouch);
  let maxTextureSize = Number.isFinite(opts.maxTextureSize) ? Number(opts.maxTextureSize) : (found.maxTextureSize || 0);
  let highResTablet = opts.highResTablet !== undefined ? !!opts.highResTablet : !!found.highResTablet;
  let probed = typeof opts.renderer === 'string' || !getGl;

  const device = {
    gpuInfo: null, view: null, touchActive: false,
    renderer: typeof opts.renderer === 'string' ? opts.renderer.trim() : '',
    isTouch: () => takesTouch || device.touchActive,
    probe, nameCard, touch, classify, take,
  };
  const facts = () => ({ isPhone, isTouch: device.isTouch(), maxTextureSize, highResTablet });
  const makeView = () => { device.view = deviceView(facts(), device.gpuInfo.gpuClass); };

  /** Asks the context for the card's name, until one has answered. Gives whether one did so now. */
  function probe() {
    if (probed) return false;
    const gl = getGl();
    if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) return false;
    device.renderer = readGlRenderer(gl);
    if (!maxTextureSize) maxTextureSize = readMaxTexSize(gl);
    probed = true;
    return true;
  }

  /** The card is named by `next`, its name or a context, and `patch` says more of the device. Gives whether there was a name. */
  function nameCard(next, patch) {
    let name = typeof next === 'string' ? next.trim() : '';
    if (!name && next && typeof next === 'object') {
      name = readGlRenderer(next);
      if (!maxTextureSize) maxTextureSize = readMaxTexSize(next);
    }
    if (patch && Number.isFinite(patch.maxTextureSize) && patch.maxTextureSize > 0) maxTextureSize = patch.maxTextureSize;
    if (patch && patch.highResTablet !== undefined) highResTablet = !!patch.highResTablet;
    if (!name) return false;
    device.renderer = name;
    probed = true;
    return true;
  }

  /** A finger is on the picture, or has left it. Gives whether that is news. */
  function touch(active) {
    if (active === device.touchActive) return false;
    device.touchActive = active;
    makeView();
    return true;
  }

  /** The profile of the class the device is of, by what is known of it now. */
  function classify() { return classifyGpu(device.renderer, facts()); }

  /** The device goes by this profile from now on. Gives whether that is another class, or another ceiling. */
  function take(info) {
    const was = device.gpuInfo;
    device.gpuInfo = info;
    makeView();
    return info.gpuClass !== was.gpuClass || info.maxTier !== was.maxTier;
  }

  probe();
  device.gpuInfo = classify();
  makeView();
  return device;
}
