import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { gsap } from "gsap";
import {
  PiAirplaneFill,
  PiArrowLeft,
  PiArrowRight,
  PiCarProfileFill,
  PiMinus,
  PiPlay,
  PiPlus,
  PiStop,
  PiX,
} from "react-icons/pi";
import {
  arrival,
  home,
  placeCoords,
  trips,
  type FunItem,
  type FunRow,
  type Trip,
} from "../data/fun";
import { flight, type Camera } from "../lib/mapCamera";
import { project, type Point } from "../lib/usProjection";
import DetailModal from "./DetailModal";

/** Outline of one state. Path numbers are tenths of a map unit; box is not. */
type StateShape = {
  name: string;
  box: [number, number, number, number];
  d: string;
};
type Visit = { year: string; when: string; item: FunItem };
type Place = {
  name: string;
  state: string;
  star: boolean;
  home: boolean;
  p: Point;
  visits: Visit[];
};
type Stop = {
  place: Place;
  year: string;
  /** What the postmark says. */
  mark: string;
  /** Passing back through, or home again: worth less of a pause. */
  again: boolean;
};
type Leg = {
  a: Point;
  c: Point;
  b: Point;
  year: string;
  stop: number;
  by: "car" | "plane";
};

const ALL = "all";
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
/** The whole country, insets included. */
const COUNTRY: StateShape["box"] = [-30, 8, 955, 600];
/** Close enough together that going between them is a drive. */
const EAST = ["New York", "New Jersey", "Pennsylvania", "District of Columbia"];
const MAX_K = 14;
const PLACE_K = 3.8;

const calm = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

/** "May 2026"; for the tags that are not months, "Home, 2024". */
const dated = (tag: string | undefined, year: string) =>
  !tag ? year : MONTHS.includes(tag) ? `${tag} ${year}` : `${tag}, ${year}`;

/**
 * The row's year lists turned inside out, each place once with every visit,
 * and the trips laid out as stops and the legs between them.
 */
const readTrips = (row: FunRow) => {
  const places = new Map<string, Place>();
  const stops: Stop[] = [];
  const legs: Leg[] = [];
  const stars = new Set(row.favourites?.map((f) => f.title));

  const years = [...row.years].sort((a, b) => a.year.localeCompare(b.year));
  for (const { year, items } of years) {
    for (const item of items) {
      const coords = placeCoords[item.title];
      if (!coords) continue;
      let place = places.get(item.title);
      if (!place) {
        place = {
          name: item.title,
          state: item.by,
          star: stars.has(item.title),
          home: item.title === home,
          p: project(coords),
          visits: [],
        };
        places.set(item.title, place);
      }
      place.visits.push({ year, when: dated(item.tag, year), item });
    }
  }

  const travel = (trip: Trip, start?: string, end?: string) => {
    const names = end ? [...trip.stops, end] : trip.stops;
    let from = start ? places.get(start) : undefined;
    const been = new Set([start]);
    names.forEach((name, i) => {
      const place = places.get(name);
      if (!place) return;
      const again = been.has(name) || (Boolean(end) && i === names.length - 1);
      been.add(name);
      if (from && from !== place) {
        const [a, b] = [from.p, place.p];
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        // Within a state, or up and down the East Coast, is a drive;
        // anywhere else is a flight.
        const by =
          from.state === place.state ||
          (EAST.includes(from.state) && EAST.includes(place.state))
            ? "car"
            : "plane";
        // Legs bow towards the top of the map, a road far less than a
        // flight, and the way back takes its own line so both can be seen.
        const bend =
          trip.bends?.[i] ??
          (by === "car" ? (again ? -0.07 : 0.07) : again ? 0.1 : 0.2);
        const side = dx >= 0 ? bend : -bend;
        legs.push({
          a,
          b,
          c: [(a[0] + b[0]) / 2 + dy * side, (a[1] + b[1]) / 2 - dx * side],
          year: trip.year,
          stop: stops.length,
          by,
        });
      }
      from = place;
      stops.push({
        place,
        year: trip.year,
        mark: again
          ? "Back"
          : trip.month
            ? dated(trip.month, trip.year)
            : (place.visits[0]?.when ?? trip.year),
        again,
      });
    });
  };
  travel(arrival);
  trips.forEach((t) =>
    travel(t, t.from ?? home, t.back === null ? undefined : (t.back ?? home))
  );

  return { places: [...places.values()], stops, legs };
};

/**
 * Places visited, on a map of the country.
 *
 * States with a visit are coloured in; the rest stay dotted. A click on a
 * state or a pin flies the camera there, and "Retrace my trips" flies the
 * whole lot in order. The camera lives outside React: every frame moves the
 * outlines, pins and arcs directly, and React only hears about choices.
 *
 * A plain scroll always belongs to the page. Zooming takes a pinch, Ctrl or
 * Cmd with the wheel, a double click, or the buttons.
 */
const PlacesMap = ({ row }: { row: FunRow }) => {
  const { places, stops, legs } = useMemo(() => readTrips(row), [row]);

  const [shapes, setShapes] = useState<StateShape[]>([]);
  const [year, setYear] = useState(ALL);
  const [picked, setPicked] = useState<string | null>(null);
  const [state, setState] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [touring, setTouring] = useState<number | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [seen, setSeen] = useState(false);
  const [reading, setReading] = useState<Place | null>(null);
  const [closing, setClosing] = useState(false);

  const boxRef = useRef<HTMLDivElement>(null);
  const landRef = useRef<SVGGElement>(null);
  const dotsRef = useRef<SVGPatternElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const travellerRef = useRef<SVGGElement>(null);
  const pinRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const legRefs = useRef<(SVGPathElement | null)[]>([]);

  const cam = useRef<Camera>({ x: 462, y: 304, k: 1 });
  const size = useRef({ w: 0, h: 0 });
  /** How much of each arc is drawn, 0 to 1. */
  const drawn = useRef<number[]>(legs.map(() => 0));
  const travelling = useRef<number | null>(null);
  const move = useRef<gsap.core.Tween | null>(null);
  const hold = useRef(0);

  const inYear = useCallback(
    (p: Place) => year === ALL || p.visits.some((v) => v.year === year),
    [year]
  );
  /** Pins also show where that year's trips set out from and came back to. */
  const onMap = useCallback(
    (p: Place) =>
      p.home ||
      inYear(p) ||
      legs.some((l) => l.year === year && (l.a === p.p || l.b === p.p)),
    [inYear, legs, year]
  );
  const shown = useMemo(() => places.filter(inYear), [places, inYear]);
  const place = places.find((p) => p.name === picked) ?? null;

  const byState = useMemo(() => {
    const m = new Map<string, Place[]>();
    shown.forEach((p) => m.set(p.state, [...(m.get(p.state) ?? []), p]));
    return m;
  }, [shown]);

  useEffect(() => {
    let live = true;
    void import("../data/usMap.json").then((m) => {
      if (live) setShapes(m.default as unknown as StateShape[]);
    });
    return () => {
      live = false;
    };
  }, []);

  /* --- drawing --------------------------------------------------------- */

  /** Puts everything where the camera says it is. */
  const paint = useCallback(() => {
    const { w, h } = size.current;
    if (!w) return;
    const { x, y, k } = cam.current;
    const sx = (v: number) => (v - x) * k + w / 2;
    const sy = (v: number) => (v - y) * k + h / 2;

    landRef.current?.setAttribute(
      "transform",
      `translate(${sx(0)} ${sy(0)}) scale(${k / 10})`
    );
    // The dots keep roughly one size on screen, halving as the zoom doubles.
    const step = 2 ** Math.round(Math.log2(k));
    dotsRef.current?.setAttribute("patternTransform", `scale(${10 / step})`);

    if (travellerRef.current) {
      travellerRef.current.style.opacity = travelling.current === null ? "0" : "1";
    }
    legs.forEach((leg, i) => {
      const el = legRefs.current[i];
      if (!el) return;
      const t = drawn.current[i];
      const mix = (p: Point, q: Point): Point => [
        p[0] + (q[0] - p[0]) * t,
        p[1] + (q[1] - p[1]) * t,
      ];
      // The first t of a quadratic curve is itself a quadratic curve.
      const c = mix(leg.a, leg.c);
      const tip = mix(c, mix(leg.c, leg.b));
      el.setAttribute(
        "d",
        t > 0.001
          ? `M${sx(leg.a[0])} ${sy(leg.a[1])}Q${sx(c[0])} ${sy(c[1])} ${sx(tip[0])} ${sy(tip[1])}`
          : ""
      );
      if (travelling.current === i) {
        const [hx, hy] = [tip[0] - c[0], tip[1] - c[1]];
        const [bx, by] = t > 0 ? [hx, hy] : [leg.c[0] - leg.a[0], leg.c[1] - leg.a[1]];
        const heading = (Math.atan2(by, bx) * 180) / Math.PI;
        // The plane is drawn from above, nose up, and grows as it climbs.
        // The car is drawn side on, so it tilts with the road and turns
        // round rather than driving on its roof.
        const turn =
          leg.by === "plane"
            ? `rotate(${heading + 90}) scale(${1 + 0.5 * Math.sin(Math.PI * t)})`
            : bx < 0
              ? `scale(-1 1) rotate(${clamp(180 - ((heading + 360) % 360), -35, 35)})`
              : `rotate(${clamp(heading, -35, 35)})`;
        const el = travellerRef.current;
        if (el) {
          el.dataset.by = leg.by;
          el.setAttribute("transform", `translate(${sx(tip[0])} ${sy(tip[1])}) ${turn}`);
        }
      }
    });

    // Labels take whichever side of their pin is free, most important first;
    // one with no room waits until the zoom makes some.
    type Rect = [number, number, number, number];
    const spots = places.map((p) => [sx(p.p[0]), sy(p.p[1])] as Point);
    const on = places.map(onMap);
    const taken: Rect[] = spots
      .filter((_, i) => on[i])
      .map(([px, py]) => [px - 6, py - 6, px + 6, py + 6]);
    const rank = (p: Place) =>
      p.name === picked ? 0 : p.home ? 1 : p.star ? 2 : 3;
    const order = places.map((_, i) => i).sort((a, b) => rank(places[a]) - rank(places[b]));

    order.forEach((i) => {
      const el = pinRefs.current[i];
      if (!el) return;
      const [px, py] = spots[i];
      el.style.transform = `translate(${px}px, ${py}px)`;
      let side = "none";
      if (on[i]) {
        const lw = (el.lastElementChild as HTMLElement).offsetWidth;
        const options: [string, Rect][] = [
          ["right", [px + 9, py - 9, px + 11 + lw, py + 9]],
          ["left", [px - 11 - lw, py - 9, px - 9, py + 9]],
          ["top", [px - lw / 2, py - 27, px + lw / 2, py - 9]],
          ["bottom", [px - lw / 2, py + 9, px + lw / 2, py + 27]],
        ];
        const free = options.find(
          ([, r]) =>
            r[0] > 4 &&
            r[2] < w - 4 &&
            taken.every(
              (q) => r[2] < q[0] || r[0] > q[2] || r[3] < q[1] || r[1] > q[3]
            )
        );
        if (free) {
          side = free[0];
          taken.push(free[1]);
        }
      }
      if (el.dataset.side !== side) el.dataset.side = side;
    });
  }, [places, legs, onMap, picked]);

  const paintRef = useRef(paint);
  useLayoutEffect(() => {
    paintRef.current = paint;
    paint();
  }, [paint, shapes]);

  /* --- camera ---------------------------------------------------------- */

  const fit = useCallback(
    (box: StateShape["box"], pad: number, most: number): Camera => {
      const { w, h } = size.current;
      const k = Math.min(
        (w - pad * 2) / Math.max(box[2] - box[0], 1),
        (h - pad * 2) / Math.max(box[3] - box[1], 1),
        most
      );
      return { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, k };
    },
    []
  );
  const country = useCallback((): Camera => {
    const { w, h } = size.current;
    // Room at the top for the count and the tour button.
    const bar = 44;
    const pad = w < 560 ? 10 : 20;
    const [x0, y0, x1, y1] = COUNTRY;
    const k = Math.min((w - pad * 2) / (x1 - x0), (h - bar - pad) / (y1 - y0));
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 - (bar - pad) / 2 / k, k };
  }, []);

  /** On a phone the card covers the foot of the map, so aim above it. */
  const over = useCallback((p: Point, k: number): Camera => {
    const lift = size.current.w < 560 ? 62 : 0;
    return { x: p[0], y: p[1] + lift / k, k };
  }, []);

  const put = useCallback(
    (next: Camera) => {
      const least = country().k;
      const k = clamp(next.k, least, MAX_K);
      cam.current = {
        x: clamp(next.x, COUNTRY[0], COUNTRY[2]),
        y: clamp(next.y, COUNTRY[1], COUNTRY[3]),
        k,
      };
      setZoomed(k > least * 1.04);
      paintRef.current();
    },
    [country]
  );

  const fly = useCallback(
    (to: Camera, opts: { each?: (t: number) => void; done?: () => void; least?: number } = {}) => {
      move.current?.kill();
      const land = () => {
        opts.each?.(1);
        put(to);
        opts.done?.();
      };
      if (calm()) {
        land();
        return;
      }
      const from = cam.current;
      const path = flight(from, to, size.current.w);
      const far = Math.hypot(to.x - from.x, to.y - from.y);
      const clock = { t: 0 };
      move.current = gsap.to(clock, {
        t: 1,
        duration: clamp(0.55 + path.length * 0.42, opts.least ?? 0.6, 2.4),
        ease: "power2.inOut",
        onUpdate: () => {
          const at = path.at(clock.t);
          // Share of the ground covered, not of the time: whatever is making
          // the journey then keeps pace with the camera and stays in view.
          opts.each?.(
            far > 0.5 ? clamp(Math.hypot(at.x - from.x, at.y - from.y) / far, 0, 1) : clock.t
          );
          cam.current = at;
          paintRef.current();
        },
        onComplete: land,
      });
    },
    [put]
  );

  /** The view a tab opens on: its places, or the whole country. */
  const viewOf = useCallback(
    (y: string): Camera => {
      const pts = places
        .filter(
          (p) =>
            p.visits.some((v) => v.year === y) ||
            legs.some((l) => l.year === y && (l.a === p.p || l.b === p.p))
        )
        .map((p) => p.p);
      if (y === ALL || !pts.length) return country();
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const least = country().k;
      const v = fit(
        [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        size.current.w < 560 ? 48 : 110,
        PLACE_K
      );
      return v.k < least ? country() : v;
    },
    [places, legs, country, fit]
  );

  /* --- the tour -------------------------------------------------------- */

  const settle = useCallback(() => {
    window.clearTimeout(hold.current);
    travelling.current = null;
    drawn.current = legs.map(() => 1);
    paintRef.current();
    setTouring(null);
  }, [legs]);

  /** Anything the visitor does by hand takes the map back from the tour. */
  const interrupt = useCallback(() => {
    move.current?.kill();
    settle();
  }, [settle]);

  const visitStop = useCallback(
    (i: number, y: string) => {
      const stop = stops[i];
      const next = stops.findIndex((s, n) => n > i && (y === ALL || s.year === y));
      const leg = legs.findIndex((l) => l.stop === i);
      setTouring(i);
      setPicked(stop.place.name);
      travelling.current = leg >= 0 ? leg : null;
      // Drives are short, so they are watched from closer in.
      const drive = legs[leg]?.by === "car";
      const k = drive ? 5.5 : 3.6;
      fly(over(stop.place.p, size.current.w < 560 ? k * 0.72 : k), {
        least: leg < 0 ? 0.6 : drive ? 1.3 : 1.9,
        each: (t) => {
          if (leg >= 0) drawn.current[leg] = t;
        },
        done: () => {
          travelling.current = null;
          paintRef.current();
          hold.current = window.setTimeout(() => {
            if (next >= 0) {
              visitStop(next, y);
            } else {
              settle();
              setPicked(null);
              fly(viewOf(y));
            }
          }, calm() ? 2200 : stop.again ? 350 : 1100);
        },
      });
    },
    [stops, legs, fly, over, settle, viewOf]
  );

  const startTour = () => {
    interrupt();
    setState(null);
    drawn.current = legs.map(() => 0);
    paintRef.current();
    visitStop(stops.findIndex((s) => year === ALL || s.year === year), year);
  };

  /* --- choices --------------------------------------------------------- */

  const goHome = () => {
    interrupt();
    setPicked(null);
    setState(null);
    fly(viewOf(year));
  };

  const pickYear = (y: string) => {
    interrupt();
    setYear(y);
    setPicked(null);
    setState(null);
    fly(viewOf(y));
  };

  const pickPlace = (p: Place) => {
    interrupt();
    setState(p.state);
    setPicked(p.name);
    fly(over(p.p, PLACE_K));
  };

  /** Pins can overlap; a press goes to the one it was closest to. */
  const nearest = (px: number, py: number) => {
    const rect = boxRef.current!.getBoundingClientRect();
    const { x, y, k } = cam.current;
    const mx = x + (px - rect.left - rect.width / 2) / k;
    const my = y + (py - rect.top - rect.height / 2) / k;
    const gap = (p: Place) => Math.hypot(p.p[0] - mx, p.p[1] - my);
    return places.filter(onMap).reduce((a, b) => (gap(b) < gap(a) ? b : a));
  };

  const pickState = (s: StateShape) => {
    if (state === s.name && !picked) {
      goHome();
      return;
    }
    interrupt();
    setPicked(null);
    setState(s.name);
    fly(fit(s.box, size.current.w < 560 ? 36 : 70, 6));
  };

  const step = (by: number) => {
    const list = places.filter(onMap);
    const i = list.findIndex((p) => p.name === picked);
    pickPlace(list[(i + by + list.length) % list.length]);
  };

  const zoomBy = (f: number) => {
    interrupt();
    const { x, y, k } = cam.current;
    const least = country();
    const next = clamp(k * f, least.k, MAX_K);
    fly(next === least.k ? least : { x, y, k: next });
  };

  /* --- hands on the map ------------------------------------------------ */

  /** Zooms about a point on screen, which stays put under the cursor. */
  const zoomAt = useCallback(
    (px: number, py: number, k: number) => {
      const { w, h } = size.current;
      const c = cam.current;
      const next = clamp(k, country().k, MAX_K);
      const mx = c.x + (px - w / 2) / c.k;
      const my = c.y + (py - h / 2) / c.k;
      put({ x: mx - (px - w / 2) / next, y: my - (py - h / 2) / next, k: next });
    },
    [country, put]
  );

  const fingers = useRef(new Map<number, Point>());
  const dragged = useRef(false);

  const onPointerDown = (e: ReactPointerEvent) => {
    if (fingers.current.size === 0) dragged.current = false;
    if (e.button !== 0 || (e.target as Element).closest("[data-map-ui]")) return;
    fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const box = boxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    if (tipRef.current) {
      const tx = clamp(e.clientX - rect.left, 70, rect.width - 70);
      tipRef.current.style.transform = `translate(${tx}px, ${e.clientY - rect.top}px)`;
    }

    const was = fingers.current.get(e.pointerId);
    if (!was) return;
    const now: Point = [e.clientX, e.clientY];

    if (!dragged.current) {
      if (Math.hypot(now[0] - was[0], now[1] - was[1]) < 5) return;
      dragged.current = true;
      interrupt();
    }
    box.setPointerCapture(e.pointerId);

    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const before = Math.hypot(was[0] - other[0], was[1] - other[1]);
      const after = Math.hypot(now[0] - other[0], now[1] - other[1]);
      zoomAt(
        (now[0] + other[0]) / 2 - rect.left,
        (now[1] + other[1]) / 2 - rect.top,
        cam.current.k * (after / Math.max(before, 1))
      );
    }
    const share = other ? 0.5 : 1;
    const { x, y, k } = cam.current;
    // At full extent there is nowhere to pan to.
    if (k > country().k * 1.04) {
      put({
        x: x - ((now[0] - was[0]) * share) / k,
        y: y - ((now[1] - was[1]) * share) / k,
        k,
      });
    }
    fingers.current.set(e.pointerId, now);
  };

  const lift = (e: ReactPointerEvent) => {
    fingers.current.delete(e.pointerId);
  };

  // React's own wheel listener is passive, and this one has to be able to
  // stop the browser zooming the whole page.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      interrupt();
      const rect = box.getBoundingClientRect();
      const by = clamp(e.deltaY, -40, 40);
      zoomAt(
        e.clientX - rect.left,
        e.clientY - rect.top,
        cam.current.k * Math.exp(-by * 0.012)
      );
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, [interrupt, zoomAt]);

  /* --- size and entrance ----------------------------------------------- */

  const countryRef = useRef(country);
  countryRef.current = country;
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const ro = new ResizeObserver(() => {
      const [w, h] = [box.clientWidth, box.clientHeight];
      const least = size.current.w ? countryRef.current().k : 0;
      const wide = !least || cam.current.k <= least * 1.04;
      size.current = { w, h };
      if (wide) cam.current = countryRef.current();
      paintRef.current();
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  // The colour comes up and the arcs draw themselves the first time the map
  // is properly on screen.
  useEffect(() => {
    const box = boxRef.current;
    if (!box || !shapes.length) return;
    let intro: gsap.core.Tween | undefined;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        setSeen(true);
        const clock = { t: 0 };
        const show = () => {
          // A tour started mid-entrance has taken the arcs over.
          if (travelling.current !== null) return;
          drawn.current = legs.map((_, i) =>
            clamp(clock.t * (1 + legs.length * 0.12) - i * 0.12, 0, 1)
          );
          paintRef.current();
        };
        if (calm()) {
          clock.t = 1;
          show();
          return;
        }
        intro = gsap.to(clock, {
          t: 1,
          delay: 0.7,
          duration: 2.4,
          ease: "power1.inOut",
          onUpdate: show,
        });
      },
      { threshold: 0.35 }
    );
    io.observe(box);
    return () => {
      io.disconnect();
      intro?.kill();
    };
  }, [shapes, legs]);

  useEffect(
    () => () => {
      move.current?.kill();
      window.clearTimeout(hold.current);
    },
    []
  );

  /* --- words ----------------------------------------------------------- */

  const states = [...byState.keys()];
  const dc = states.includes("District of Columbia");
  const n = states.length - (dc ? 1 : 0);
  const tally = `${shown.length} places in ${n} ${n === 1 ? "state" : "states"}${dc ? " and DC" : ""}`;

  const here = hovered ? byState.get(hovered) : undefined;
  const tip = !hovered
    ? ""
    : here
      ? here.length === 1
        ? "1 place"
        : `${here.length} places`
      : year === ALL
        ? "Not yet"
        : `Not in ${year}`;

  const story = (p: Place) =>
    p.visits.some((v) => v.item.detail?.photos?.length || v.item.detail?.body?.length);
  const dismiss = useCallback(() => {
    setClosing(true);
    window.setTimeout(() => {
      setReading(null);
      setClosing(false);
    }, 320);
  }, []);

  const stamp = place && shapes.find((s) => s.name === place.state);
  const postmark =
    touring !== null ? stops[touring].mark : place?.visits[place.visits.length - 1].when;

  return (
    <div className={`fun-row fun-row--${row.id}`}>
      <div className="fun-row-head">
        <button
          type="button"
          onClick={() => pickYear(ALL)}
          className={`fun-pill${year === ALL ? " is-active" : ""}`}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="fun-pill-star">
            <path
              d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4-5.8-3-5.8 3 1.1-6.4L2.6 9.4l6.5-.9z"
              fill="currentColor"
            />
          </svg>
          {row.label}
          <span className="fun-pill-count">{places.length}</span>
        </button>
        <div className="fun-years">
          {row.years.map((y) => (
            <button
              key={y.year}
              type="button"
              onClick={() => pickYear(y.year)}
              className={`fun-year${y.year === year ? " is-active" : ""}`}
            >
              {y.year}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={boxRef}
        className={`um${seen ? " is-in" : ""}${zoomed ? " is-zoomed" : ""}${touring !== null ? " is-touring" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={lift}
        onPointerCancel={lift}
        onPointerLeave={() => setHovered(null)}
        onClickCapture={(e) => {
          // The click that ends a drag is not a choice.
          if (!dragged.current) return;
          dragged.current = false;
          e.stopPropagation();
          e.preventDefault();
        }}
        onDoubleClick={(e) => {
          if ((e.target as Element).closest("[data-map-ui], .um-pin")) return;
          zoomBy(1.8);
        }}
      >
        <svg className="um-svg" aria-hidden="true">
          <defs>
            <linearGradient
              id="um-wash"
              gradientUnits="userSpaceOnUse"
              x1="200"
              y1="1200"
              x2="9300"
              y2="4200"
            >
              <stop offset="0" stopColor="#f0a583" />
              <stop offset="0.2" stopColor="#dcc3e4" />
              <stop offset="0.55" stopColor="#bcdcec" />
              <stop offset="0.85" stopColor="#b3dda6" />
            </linearGradient>
            <pattern
              id="um-dots"
              ref={dotsRef}
              width="7"
              height="7"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="3.5" cy="3.5" r="1.15" fill="#cfccbf" />
            </pattern>
          </defs>

          <rect width="100%" height="100%" fill="transparent" onClick={goHome} />
          <g ref={landRef}>
            {shapes.map((s) => {
              const been = byState.has(s.name);
              return (
                <path
                  key={s.name}
                  d={s.d}
                  className={`um-state${been ? " is-been" : ""}${state === s.name ? " is-on" : ""}`}
                  style={{ "--i": been ? states.indexOf(s.name) : 0 } as CSSProperties}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(s.name)}
                  onPointerLeave={() => setHovered(null)}
                  onClick={() => pickState(s)}
                />
              );
            })}
          </g>
          {legs.map((leg, i) => (
            <path
              key={i}
              ref={(el) => {
                legRefs.current[i] = el;
              }}
              className={`um-leg um-leg--${leg.by}${year === ALL || leg.year === year ? "" : " is-off"}`}
            />
          ))}
          <g ref={travellerRef} className="um-traveller">
            <PiAirplaneFill x="-13" y="-13" size={26} className="um-plane" />
            <PiCarProfileFill x="-13" y="-15" size={26} className="um-car" />
          </g>
        </svg>

        {places.map((p, i) => (
          <button
            key={p.name}
            type="button"
            ref={(el) => {
              pinRefs.current[i] = el;
            }}
            className={`um-pin${p.star ? " is-star" : ""}${p.home ? " is-home" : ""}${p.name === picked ? " is-on" : ""}${onMap(p) ? "" : " is-off"}`}
            style={{ "--i": i } as CSSProperties}
            disabled={!onMap(p)}
            aria-label={`${p.name}, ${p.visits.map((v) => v.when).join(", ")}`}
            aria-pressed={p.name === picked}
            onPointerEnter={() => setHovered(null)}
            onClick={(e) => pickPlace(e.detail ? nearest(e.clientX, e.clientY) : p)}
          >
            <span className="um-dot" />
            <span className="um-label">{p.name}</span>
          </button>
        ))}

        <span ref={tipRef} className={`um-tip${hovered ? " is-shown" : ""}`} aria-hidden="true">
          <span>
            {hovered} <em>{tip}</em>
          </span>
        </span>

        <p className="um-tally">{tally}</p>

        <button
          type="button"
          data-map-ui=""
          className="um-tour"
          onClick={touring !== null ? goHome : startTour}
        >
          {touring !== null ? <PiStop aria-hidden="true" /> : <PiPlay aria-hidden="true" />}
          {touring !== null ? "Stop" : year === ALL ? "Retrace my trips" : `Retrace ${year}`}
        </button>

        <div className="um-zoom" data-map-ui="">
          <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.8)}>
            <PiPlus aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            disabled={!zoomed}
            onClick={() => zoomBy(1 / 1.8)}
          >
            <PiMinus aria-hidden="true" />
          </button>
        </div>

        {place ? (
          <div className="um-card" data-map-ui="" key={place.name}>
            <span className="um-stamp" aria-hidden="true">
              {stamp ? (
                <svg
                  viewBox={`${stamp.box[0] * 10} ${stamp.box[1] * 10} ${(stamp.box[2] - stamp.box[0]) * 10} ${(stamp.box[3] - stamp.box[1]) * 10}`}
                >
                  <path d={stamp.d} />
                </svg>
              ) : null}
              <span className="um-postmark">{postmark}</span>
            </span>
            <div className="um-card-text">
              <h4>{place.name}</h4>
              {place.state !== place.name ? <p>{place.state}</p> : null}
              <p className="um-card-when">{place.visits.map((v) => v.when).join(" · ")}</p>
              {story(place) ? (
                <button type="button" className="um-card-open" onClick={() => setReading(place)}>
                  Photos and notes
                </button>
              ) : null}
              {touring === null ? (
                <span className="um-card-nav">
                  <button type="button" aria-label="Previous place" onClick={() => step(-1)}>
                    <PiArrowLeft aria-hidden="true" />
                  </button>
                  <button type="button" aria-label="Next place" onClick={() => step(1)}>
                    <PiArrowRight aria-hidden="true" />
                  </button>
                  <button type="button" aria-label="Back to the whole map" onClick={goHome}>
                    <PiX aria-hidden="true" />
                  </button>
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {reading ? (
        <DetailModal
          crumb={row.label}
          title={reading.name}
          closing={closing}
          onClose={dismiss}
        >
          <h1 className="pm-title">{reading.name}</h1>
          <dl className="pm-meta">
            <div>
              <dt>Where</dt>
              <dd>{reading.state}</dd>
            </div>
            <div>
              <dt>When</dt>
              <dd>{reading.visits.map((v) => v.when).join(", ")}</dd>
            </div>
            {reading.visits.flatMap((v) =>
              (v.item.detail?.facts ?? []).map((f) => (
                <div key={v.when + f.label}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))
            )}
          </dl>
          {reading.visits.map((v) => (
            <div key={v.when}>
              {v.item.detail?.body?.map((text, i) => (
                <p key={i} className={i === 0 ? "pm-lede" : "pm-para"}>
                  {text}
                </p>
              ))}
              {v.item.detail?.photos?.length ? (
                <div className="trip-photos">
                  {v.item.detail.photos.map((src) => (
                    <img key={src} src={src} alt={`${reading.name}, ${v.when}`} loading="lazy" />
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </DetailModal>
      ) : null}
    </div>
  );
};

export default PlacesMap;
