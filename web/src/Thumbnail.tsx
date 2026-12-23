import { useEffect, useRef } from "react";
import { raster, type Page } from "./model";
// Keep only one preview decoder active while scrolling through a large library.
let queue = Promise.resolve();
export function Thumbnail({ page }: { page: Page }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current!;
    let live = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      queue = queue
        .then(async () => {
          if (!live) return;
          const canvas = await raster(page, 96);
          if (live) element.replaceChildren(canvas);
        })
        .catch(() => {
          if (live) element.textContent = "—";
        });
    });
    observer.observe(element);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [page]);
  return <div className="thumbnail" aria-hidden="true" ref={ref} />;
}
