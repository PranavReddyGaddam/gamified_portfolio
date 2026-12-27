/**
 * Longitude and latitude to a point on the US map.
 *
 * The same composite Albers projection the outlines in data/usMap.json were
 * drawn with (us-atlas: scale 1300, 975 by 610), written out here so adding a
 * place needs only its coordinates. Alaska and Hawaii are the usual insets.
 */
export type Point = [number, number];

const RAD = Math.PI / 180;

const albers = (
  parallels: Point,
  spin: number,
  centre: Point,
  scale: number,
  at: Point
) => {
  const s0 = Math.sin(parallels[0] * RAD);
  const n = (s0 + Math.sin(parallels[1] * RAD)) / 2;
  const c = 1 + s0 * (2 * n - s0);
  const r0 = Math.sqrt(c) / n;
  const raw = (x: number, y: number): Point => {
    const r = Math.sqrt(c - 2 * n * Math.sin(y * RAD)) / n;
    return [r * Math.sin(x * RAD * n), r0 - r * Math.cos(x * RAD * n)];
  };
  const mid = raw(centre[0], centre[1]);
  return ([lon, lat]: Point): Point => {
    const p = raw(((lon + spin + 540) % 360) - 180, lat);
    return [at[0] + scale * (p[0] - mid[0]), at[1] - scale * (p[1] - mid[1])];
  };
};

const K = 1300;
const lower48 = albers([29.5, 45.5], 96, [-0.6, 38.7], K, [487.5, 305]);
const alaska = albers([55, 65], 154, [-2, 58.5], K * 0.35, [
  487.5 - 0.307 * K,
  305 + 0.201 * K,
]);
const hawaii = albers([8, 18], 157, [-3, 19.9], K, [
  487.5 - 0.205 * K,
  305 + 0.212 * K,
]);

export const project = (p: Point): Point =>
  p[1] > 50 ? alaska(p) : p[1] < 24 && p[0] < -140 ? hawaii(p) : lower48(p);
