// Long sums, done a little at a time between the pictures, and kept.
const slice = 2; // ms at a time
const pause = 4; // ms between two of them
const room = 400; // so many answers are kept beside those that are wanted

/** `told` hears of new answers. */
export function desk(told, { clock = () => performance.now(), later = setTimeout } = {}) {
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
    later(work, pause);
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
