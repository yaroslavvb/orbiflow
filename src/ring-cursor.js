// How far the episode log has read in one of the meters' rings, lists whose oldest entries fall out. An entry is told by
// its id where it has one, else by its number under `key`, else by its place in the list.

const PENDING_MAX = 512;         // events held back between two reports, of each of the meter's logs

export const ringCursor = (key) => ({ idx: 0, serial: -1, idSerial: 0, key });
export const resetRingCursor = (c) => { Object.assign(c, ringCursor(c.key)); };

/** The whole list counts as read. */
export function syncRingCursor(c, list) {
  const arr = Array.isArray(list) ? list : [], last = arr[arr.length - 1];
  c.idx = arr.length;
  c.serial = arr.length && typeof last[c.key] === 'number' ? last[c.key] : -1;
  c.idSerial = arr.length && typeof last.id === 'number' && last.id > 0 ? last.id : 0;
}

/** The entries of the list that are new to the cursor, which moves past them. */
export function sliceNewRing(list, cursorObj) {
  if (!Array.isArray(list) || list.length === 0) return [];
  const key = cursorObj.key;
  if (list[0] && typeof list[0].id === 'number' && list[0].id > 0) {
    const out = [];
    let maxId = cursorObj.idSerial || 0;
    for (const item of list) if (item && typeof item.id === 'number' && item.id > (cursorObj.idSerial || 0)) { out.push(item); if (item.id > maxId) maxId = item.id; }
    cursorObj.idSerial = maxId; cursorObj.idx = list.length;
    if (list[list.length - 1] && typeof list[list.length - 1][key] === 'number') cursorObj.serial = list[list.length - 1][key];
    return out;
  }
  if (list[0] && typeof list[0][key] === 'number') {
    const out = [];
    let maxSerial = cursorObj.serial;
    for (const item of list) if (item && item[key] > cursorObj.serial) { out.push(item); if (item[key] > maxSerial) maxSerial = item[key]; }
    cursorObj.serial = maxSerial; cursorObj.idx = list.length;
    return out;
  }
  const startIdx = cursorObj.idx <= list.length ? cursorObj.idx : 0;
  cursorObj.idx = list.length;
  return list.slice(startIdx);
}

/** Takes into `pending` what may fall out of a list before the report: all but its newest eight. */
export function drainOld(list, cursor, pending) {
  if (!Array.isArray(list) || list.length <= 8 || pending.length >= PENDING_MAX) return;
  for (const item of sliceNewRing(list.slice(0, list.length - 8), cursor)) if (pending.length < PENDING_MAX) pending.push(item);
}
