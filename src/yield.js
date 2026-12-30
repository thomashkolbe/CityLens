// Hand control back to the event loop so the progress UI can paint, without freezing when the tab
// is in the background. A 0 ms setTimeout is throttled to ~1 s in a hidden tab, which would stall
// a per-step async loop (parsing) by a second per step; a MessageChannel post is not subject to
// that throttle, so loading and parsing keep moving even while the window or tab is not visible.
const { port1, port2 } = new MessageChannel();
port2.onmessage = () => {};
// In Node these open ports would otherwise keep the process alive; they are inert in the browser.
port1.unref?.();
port2.unref?.();

export function yieldToEventLoop() {
  return new Promise((resolve) => port1.postMessage(0));
}
