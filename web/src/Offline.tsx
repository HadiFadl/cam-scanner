import { useState } from "react";
export function Offline() {
  const [message, set] = useState(""),
    [busy, lock] = useState(false);
  async function prepare() {
    lock(true);
    set("Preparing local resources…");
    try {
      if (!navigator.serviceWorker) throw Error();
      const registration = await navigator.serviceWorker.register(
        import.meta.env.BASE_URL + "sw.js",
      );
      const installing = registration.installing;
      if (installing)
        await new Promise<void>((resolve, reject) => {
          installing.addEventListener("statechange", () => {
            if (installing.state === "redundant") reject(Error());
            if (
              installing.state === "activated" ||
              installing.state === "installed"
            )
              resolve();
          });
        });
      if (registration.active && registration.waiting) {
        set(
          "Update downloaded. Close all SmartScan tabs and reopen to finish.",
        );
        return;
      }
      const ready = await navigator.serviceWorker.ready;
      const channel = new MessageChannel();
      const valid = await new Promise<boolean>((resolve) => {
        const timeout = setTimeout(() => resolve(false), 45000);
        channel.port1.onmessage = (e) => {
          clearTimeout(timeout);
          resolve(e.data === true);
        };
        ready.active!.postMessage("verify", [channel.port2]);
      });
      if (!valid) throw Error();
      set("Offline resources verified");
    } catch {
      set("Offline setup failed. Check connection and free space, then retry.");
    } finally {
      lock(false);
    }
  }
  return (
    <section>
      <button disabled={busy} onClick={prepare}>
        Prepare for offline use
      </button>
      <span role="status">{message}</span>
      <p>
        Downloads processing libraries and OCR packs. Browser storage can be
        evicted. Keep a separate backup.
      </p>
    </section>
  );
}
