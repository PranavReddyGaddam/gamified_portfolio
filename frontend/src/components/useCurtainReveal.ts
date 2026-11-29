import { useEffect, type RefObject } from "react";

/**
 * Draws a curtain back over each paragraph inside `root` as it scrolls up
 * into view, tied to the scroll position rather than played once: scroll
 * back and the curtain closes again.
 *
 * Each paragraph gets a `--reveal` from 0 to 1, which the CSS turns into a
 * soft-edged mask sweeping down the text. A paragraph is fully open once its
 * bottom has risen past a line just above the bottom of the scroll area, so
 * the text being read is always whole and only the text arriving is veiled.
 *
 * The scroll area is the nearest scrolling ancestor (the modal panel), not
 * the page, which is locked while a modal is open.
 */
export const useCurtainReveal = (
  root: RefObject<HTMLElement | null>,
  /** Re-runs when the content changes, e.g. a different story opens. */
  key: unknown
) => {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const scroller = el.closest<HTMLElement>(".pm-scroll");
    if (!scroller) return;

    const items = Array.from(el.querySelectorAll<HTMLElement>("[data-curtain]"));
    if (!items.length) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      const view = scroller.getBoundingClientRect();
      // The line text must clear to be fully open: a little above the
      // bottom edge, so the last line is never read through the veil.
      const line = view.bottom - Math.min(80, view.height * 0.1);
      // At the very end of the panel nothing more can rise, so whatever is
      // left is opened rather than stranded half-veiled.
      const atEnd =
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;

      for (const item of items) {
        const r = item.getBoundingClientRect();
        const p = atEnd
          ? 1
          : Math.min(1, Math.max(0, (line - r.top) / Math.max(r.height, 1)));
        item.style.setProperty("--reveal", p.toFixed(3));
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    items.forEach((item) => item.classList.add("is-curtained"));
    update();

    scroller.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // Photographs unfolding above a paragraph move it without a scroll.
    const ro = new ResizeObserver(schedule);
    ro.observe(el);

    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      ro.disconnect();
      items.forEach((item) => {
        item.classList.remove("is-curtained");
        item.style.removeProperty("--reveal");
      });
    };
  }, [root, key]);
};
