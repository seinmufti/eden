/**
 * Like setInterval, also in a background tab. Browsers slow a page's own timers
 * there to one a minute, but not a worker's. Returns the clean-up function.
 */
export function every(ms: number, run: () => void) {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms})`], { type: "text/javascript" }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = run;
    return () => worker.terminate();
  } catch {
    const timer = setInterval(run, ms);
    return () => clearInterval(timer);
  }
}
