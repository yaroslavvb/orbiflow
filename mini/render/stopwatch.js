// How long the graphics card works on each picture. The answers come some
// pictures later. They are asked for and never waited for.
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
    const work = { start: performance.now() };
    open.push({ work, query, fence });
    return work;
  }

  // Look at every refresh. The card takes the pictures in turn, so one is done
  // as long after the one before as it took. Without a timer, or when the card
  // claims more time than there was, we know the last refresh it was busy at.
  function look(refresh) {
    const now = performance.now(),
      broken = timer && gl.getParameter(timer.GPU_DISJOINT_EXT);
    const answered = ({ work, query, fence }) =>
      now - work.start > 1000 ||
      (query
        ? broken || gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)
        : gl.clientWaitSync(fence, 0, 0) !== gl.TIMEOUT_EXPIRED);
    while (open.length && answered(open[0])) {
      const { work, query, fence } = open.shift(),
        begin = Math.max(free, work.start),
        ms = query && !broken ? gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6 : 0;
      work.answered = true;
      if (ms > 0 && ms < now - begin + 2) Object.assign(work, { ms, done: (free = begin + ms) });
      gl.deleteQuery(query);
      gl.deleteSync(fence);
    }
    for (const { work } of open) work.busy = refresh;
  }
  return { time, look };
}
