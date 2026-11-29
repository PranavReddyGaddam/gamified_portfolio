import { useEffect, useRef, useState, type CSSProperties } from "react";

type Props = {
  /** Sport id, which picks the ball that rides the rule. */
  ball: string;
  open: boolean;
  onChange: (open: boolean) => void;
  /** Fired on first contact, so the photographs can start loading early. */
  onPrime?: () => void;
};

/**
 * Each sport's slider reads as a line of commentary: the opening is always
 * there, and the ball draws out the call. Any sport without one falls back
 * to the plain label.
 */
const CALLS: Record<string, [string, string]> = {
  nba: ["“Oh, blocked by James...", " LeBron James with the rejection!”"],
  cricket: ["“Kohli goes down the ground...", " Kohli goes out of the ground!”"],
  football: ["“Ankara Messi...", " Gol, Gol, Gol, Gol!”"],
  tennis: ["“Federer challenges...", " it's in!”"],
};
const FALLBACK: [string, string] = ["The Story", " in Pictures"];

/**
 * A two-state slider for a sport write-up: the story on its own, or with
 * its photographs laid back in.
 *
 * A native range input does the work, transparent over a hairline rule, so
 * drag, click and keyboard all come for free; the ball is drawn underneath
 * and rolls as it moves. It follows the pointer while dragging and settles
 * at whichever end is nearer on release.
 */
const PhotoSlider = ({ ball, open, onChange, onPrime }: Props) => {
  const [lead, call] = CALLS[ball] ?? FALLBACK;
  const [pos, setPos] = useState(open ? 1 : 0);
  const [dragging, setDragging] = useState(false);
  const [track, setTrack] = useState(0);
  const ruleRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Where a press started, to tell a tap on the ball from a drag.
  const pressStart = useRef<number | null>(null);

  // The suffix's natural width, which the curtain opens up to. Re-measured
  // when it changes size, e.g. once the web font has loaded.
  const suffixRef = useRef<HTMLSpanElement>(null);
  const [suffixWidth, setSuffixWidth] = useState(0);
  useEffect(() => {
    const el = suffixRef.current;
    if (!el) return;
    const measure = () => setSuffixWidth(el.scrollWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [call]);

  // On a narrow screen a long call will not fit beside its opening, so the
  // call drops to a line of its own, still drawn out left to right.
  const labelRef = useRef<HTMLParagraphElement>(null);
  const leadRef = useRef<HTMLSpanElement>(null);
  const [stacked, setStacked] = useState(false);
  useEffect(() => {
    const label = labelRef.current;
    const leadEl = leadRef.current;
    if (!label || !leadEl) return;
    const check = () =>
      setStacked(
        leadEl.scrollWidth + (suffixRef.current?.scrollWidth ?? 0) >
          label.clientWidth
      );
    check();
    const ro = new ResizeObserver(check);
    ro.observe(label);
    ro.observe(leadEl);
    return () => ro.disconnect();
  }, [call]);

  useEffect(() => {
    if (!dragging) setPos(open ? 1 : 0);
  }, [open, dragging]);

  // The roll is distance over circumference, so it needs the track length.
  useEffect(() => {
    const el = ruleRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setTrack(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const settle = (value: number) => {
    setDragging(false);
    const start = pressStart.current;
    pressStart.current = null;
    // Pressed and let go without travelling: a tap, which flips it.
    if (start !== null && Math.abs(value - start) < 0.02) {
      onChange(!open);
      return;
    }
    const next = value >= 0.5;
    setPos(next ? 1 : 0);
    if (next !== open) onChange(next);
  };

  const BALL = 18;
  const turn = (pos * Math.max(track - BALL, 0)) / (Math.PI * BALL) * 360;

  return (
    <div className="sp-slider">
      <p
        ref={labelRef}
        className={`sp-slider-label${stacked ? " is-stacked" : ""}`}
        aria-hidden="true"
      >
        <span ref={leadRef}>{lead}</span>
        {/* A curtain tied to the ball: the call opens to the same fraction
            of its width as the ball has travelled along the rule, so dragging
            draws it out behind the ball. */}
        <span
          className="sp-slider-callrow"
          style={stacked && suffixWidth ? { width: `${suffixWidth}px` } : undefined}
        >
        <span
          className={`sp-slider-suffix${dragging ? " is-dragging" : ""}`}
          style={
            {
              width: suffixWidth ? `${pos * suffixWidth}px` : undefined,
              "--pos": pos,
            } as CSSProperties
          }
        >
          <span ref={suffixRef}>{call}</span>
        </span>
        </span>
      </p>

      <div
        ref={ruleRef}
        className={`sp-slider-rule${dragging ? " is-dragging" : ""}`}
        style={{ "--pos": pos, "--turn": `${turn}deg` } as CSSProperties}
      >
        <input
          ref={inputRef}
          type="range"
          min={0}
          max={1}
          step="any"
          value={pos}
          aria-label="Photographs — drag right to show them in the story"
          aria-valuetext={open ? "Story with photographs" : "Story only"}
          onPointerDown={(e) => {
            onPrime?.();
            pressStart.current = Number(e.currentTarget.value);
            setDragging(true);
            // A drag can end anywhere on the page, so the release is heard
            // there, and attached now so even the quickest tap is caught.
            const end = () => {
              window.removeEventListener("pointerup", end);
              window.removeEventListener("pointercancel", end);
              settle(Number(inputRef.current?.value ?? 0));
            };
            window.addEventListener("pointerup", end);
            window.addEventListener("pointercancel", end);
          }}
          onFocus={onPrime}
          onChange={(e) => setPos(Number(e.target.value))}
          onKeyDown={(e) => {
            // Snap rather than step: there are only two places to be.
            const on = ["ArrowRight", "ArrowUp", "End", "PageUp"];
            const off = ["ArrowLeft", "ArrowDown", "Home", "PageDown"];
            if (on.includes(e.key)) onChange(true);
            else if (off.includes(e.key)) onChange(false);
            else if (e.key === "Enter" || e.key === " ") onChange(!open);
            else return;
            e.preventDefault();
          }}
        />
        <span className="sp-slider-pos" aria-hidden="true">
          <span className={`sp-ball sp-ball--${ball}`} />
        </span>
      </div>
    </div>
  );
};

export default PhotoSlider;
