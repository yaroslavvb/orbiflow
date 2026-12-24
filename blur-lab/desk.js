// Long sums, done a little after each picture, where there is time until the next, and kept.
const slice = 3; // ms at a time
const room = 400; // so many answers are kept beside those that are wanted
const afterPicture = (act) => requestAnimationFrame(() => setTimeout(act));

/** `told` hears of new answers. */
export function desk(told, { clock = () => performance.now(), later = afterPicture } = {}) {
  const known = new Map();
  let wants = [];
  let job;
  let waits = false;

  function next() {
    const want = wants.find(([key]) => !known.has(key));
    job = want && { key: want[0], sum: want[1]() };
  }
  function work() {
    waits = false;
    const end = clock() + slice;
    let news = false;
    if (!wants.some(([key]) => key === job?.key)) next();
    while (job && clock() < end) {
      const { done, value } = job.sum.next();
      if (!done) continue;
      known.set(job.key, value);
      news = true;
      next();
    }
    if (job) wait();
    if (news) told();
  }
  function wait() {
    if (waits) return;
    waits = true;
    later(work);
  }
  return {
    get: (key) => known.get(key),
    /** What is wanted from now on, the most urgent first: [key, what gives a generator]. */
    want(list) {
      wants = list;
      const kept = new Set(list.map(([key]) => key));
      for (const key of known.keys()) {
        if (known.size <= room) break;
        if (!kept.has(key)) known.delete(key);
      }
      if (wants.some(([key]) => !known.has(key))) wait();
    },
  };
}
