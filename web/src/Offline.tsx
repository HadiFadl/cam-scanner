import { tr } from "../../ui/i18n";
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
      const worker =
        registration.installing ?? registration.waiting ?? registration.active;
      if (!worker) throw Error();
      const state = await new Promise<ServiceWorkerState>((resolve, reject) => {
        const timeout = window.setTimeout(() => finish(), 90000);
        function finish(result?: ServiceWorkerState) {
          window.clearTimeout(timeout);
          worker!.removeEventListener("statechange", changed);
          if (result) resolve(result);
          else reject(Error());
        }
        function changed() {
          const state = worker!.state;
          if (state === "redundant") finish();
          if (
            state === "activated" ||
            (state === "installed" &&
              registration.active &&
              registration.active !== worker)
          )
            finish(state);
        }
        worker.addEventListener("statechange", changed);
        changed();
      });
      if (state === "installed") {
        set(
          "Update downloaded. Close all SmartScan tabs and reopen to finish.",
        );
        return;
      }
      const channel = new MessageChannel();
      const valid = await new Promise<boolean>((resolve) => {
        const finish = (ok: boolean) => {
          clearTimeout(timeout);
          channel.port1.close();
          resolve(ok);
        };
        const timeout = setTimeout(() => finish(false), 45000);
        channel.port1.onmessage = (e) => finish(e.data === true);
        try {
          worker.postMessage("verify", [channel.port2]);
        } catch {
          finish(false);
        }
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
        {tr("Prepare for offline use")}
      </button>
      <span role="status">{tr(message)}</span>
      <p>
        {tr(
          "Downloads processing libraries and OCR packs. Browser storage can be evicted. Keep a separate backup.",
        )}
      </p>
    </section>
  );
}
