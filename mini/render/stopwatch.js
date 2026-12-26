// How long the graphics card works on each picture, and whether it is still busy with the one
// before. The answers come some pictures later. They are asked for and never waited for.
export function stopwatch(gl) {
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'); // Safari has none
  const open = [];
  let free = 0;

  function time(draw) {
    const query = timer && gl.createQuery();
    if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
    draw();
    if (query) gl.endQuery(timer.TIME_ELAPSED_EXT);
    const fence = query ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const work = { start: performance.now(), behind: open.length > 0 };
    open.push({ work, query, fence });
    return work;
  }

  // Look at every refresh. The card takes the pictures in turn, so one begins when it
  // is handed over or when the one before is done. Without a timer, or when the card
  // claims more time than there was, we know the last refresh it was busy at.
  function poll(refresh) {
    const now = performance.now();
    const broken = timer && gl.getParameter(timer.GPU_DISJOINT_EXT);
    const answered = ({ work, query, fence }) =>
      now - work.start > 1000 ||
      (query
        ? broken || gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)
        : gl.clientWaitSync(fence, 0, 0) !== gl.TIMEOUT_EXPIRED);
    while (open.length && answered(open[0])) {
      const { work, query, fence } = open.shift();
      const begin = Math.max(free, work.start);
      const ms = query && !broken ? gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6 : 0;
      work.answered = true;
      if (ms > 0 && ms < now - begin + 2) Object.assign(work, { ms, done: (free = begin + ms) });
      gl.deleteQuery(query);
      gl.deleteSync(fence);
    }
    for (const { work } of open) work.busy = refresh;
    return !open.length && now - free > 10; // whether the card has long been through with all of them
  }
  return { time, poll };
}
