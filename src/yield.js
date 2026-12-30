// Hand control back to the event loop so the progress UI can paint, without freezing when the tab
// is in the background. A 0 ms setTimeout is throttled to ~1 s in a hidden tab, which would stall
// a per-step async loop (parsing) by a second per step; a MessageChannel post is not subject to
// that throttle, so loading and parsing keep moving even while the window or tab is not visible.
//
// Only the browser needs the MessageChannel trick. In Node (the test runner) there is no tab
// throttling at all, and an open channel would keep the process alive (unref does not release it
// in Node), so we fall back to a plain macrotask there.
const browser = typeof window !== 'undefined';

let port1, port2;
const pending = [];
if (browser) {
  ({ port1, port2 } = new MessageChannel());
  // The post is only a trigger: this handler is what settles the promise. One message shifts one
  // resolver, so concurrent yields resolve in the order they were issued.
  port2.onmessage = () => pending.shift()();
}

export function yieldToEventLoop() {
  if (!browser) return new Promise((resolve) => setImmediate(resolve));
  return new Promise((resolve) => {
    pending.push(resolve);
    port1.postMessage(0);
  });
}
