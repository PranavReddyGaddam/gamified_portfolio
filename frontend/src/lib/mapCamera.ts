/** Where the map is looking: the point at its centre, and pixels per map unit. */
export type Camera = { x: number; y: number; k: number };

/**
 * A flight between two views that pulls back, travels, then drops in, rather
 * than sliding across at one height. Van Wijk and Nuij, "Smooth and efficient
 * zooming and panning" (2003). `view` is the map's width on screen.
 */
export const flight = (from: Camera, to: Camera, view: number) => {
  const RHO = 1.3;
  const w0 = view / from.k;
  const w1 = view / to.k;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = Math.hypot(dx, dy);

  if (d < 0.5) {
    const s = Math.log(w1 / w0) / RHO;
    return {
      length: Math.abs(s),
      at: (t: number): Camera => ({
        x: from.x + dx * t,
        y: from.y + dy * t,
        k: view / (w0 * Math.exp(RHO * t * s)),
      }),
    };
  }

  const r2 = RHO * RHO;
  const b0 = (w1 * w1 - w0 * w0 + r2 * r2 * d * d) / (2 * w0 * r2 * d);
  const b1 = (w1 * w1 - w0 * w0 - r2 * r2 * d * d) / (2 * w1 * r2 * d);
  const a0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
  const a1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
  const length = (a1 - a0) / RHO;
  return {
    length: Math.abs(length),
    at: (t: number): Camera => {
      const s = t * length;
      const u =
        (w0 / (r2 * d)) *
        (Math.cosh(a0) * Math.tanh(RHO * s + a0) - Math.sinh(a0));
      return {
        x: from.x + u * dx,
        y: from.y + u * dy,
        k: (view * Math.cosh(RHO * s + a0)) / (w0 * Math.cosh(a0)),
      };
    },
  };
};
