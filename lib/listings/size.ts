/**
 * Listing sizes — lib/listings/size.ts
 * ============================================================================
 * Client brief, bug #2/#15: a vendor typed millimetres into centimetre boxes
 * and an 18 m table went live, then filled a whole house in the planner.
 * Vendors now pick the unit they measure in; sizes are stored in cm (to the
 * mm), and a side over 6 m or under 1 cm needs an explicit confirmation.
 */

export type SizeUnit = "mm" | "cm" | "in";
export const SIZE_UNITS: { id: SizeUnit; label: string; perCm: number }[] = [
  { id: "mm", label: "mm", perCm: 10 },
  { id: "cm", label: "cm", perCm: 1 },
  { id: "in", label: "in", perCm: 1 / 2.54 },
];
export const MAX_SIDE_CM = 600;
export const MIN_SIDE_CM = 1;
/** with confirmation (room dividers, long sofas, wall units) */
export const HARD_MAX_SIDE_CM = 2000;

export interface DimsCm { width: number; depth: number; height: number }

const perCm = (u: SizeUnit) => SIZE_UNITS.find(x => x.id === u)!.perCm;
/** A typed value in `unit` → cm, to the millimetre. */
export const toCm = (v: number, unit: SizeUnit) => Math.round((v / perCm(unit)) * 10) / 10;

export function dimsToCm(d: { width: string; depth: string; height: string }, unit: SizeUnit): DimsCm | null {
  const out = { width: Number(d.width), depth: Number(d.depth), height: Number(d.height) };
  if (![d.width, d.depth, d.height].every(v => String(v).trim()) || !Object.values(out).every(n => Number.isFinite(n) && n > 0)) return null;
  return { width: toCm(out.width, unit), depth: toCm(out.depth, unit), height: toCm(out.height, unit) };
}

const metres = (cm: number) => (cm >= 100 ? `${Math.round(cm) / 100} m` : `${cm} cm`);

/**
 * null: fine. { needsConfirm }: unusual, the vendor must tick "yes, really".
 * { error }: impossible even with confirmation.
 */
export function sizeProblem(c: DimsCm | null): null | { error: string } | { needsConfirm: string } {
  if (!c) return { error: "Enter the width, depth and height." };
  const sides = [c.width, c.depth, c.height];
  if (sides.some(v => v > HARD_MAX_SIDE_CM)) return { error: `No side can be over ${HARD_MAX_SIDE_CM / 100} m. Check the unit (mm, cm or in).` };
  if (sides.some(v => v < 0.1)) return { error: "A side under 1 mm is not possible. Check the unit." };
  if (sides.some(v => v > MAX_SIDE_CM || v < MIN_SIDE_CM)) {
    return { needsConfirm: `That is ${metres(c.width)} wide × ${metres(c.depth)} deep × ${metres(c.height)} high. Did you mean millimetres?` };
  }
  return null;
}

/** For the API: keep only plausible sizes (or confirmed unusual ones). */
export function cleanDims(raw: unknown, confirmed: boolean): DimsCm | null {
  const d = raw as Partial<Record<keyof DimsCm, unknown>> | null;
  const c = { width: Number(d?.width), depth: Number(d?.depth), height: Number(d?.height) };
  const max = confirmed ? HARD_MAX_SIDE_CM : MAX_SIDE_CM, min = confirmed ? 0.1 : MIN_SIDE_CM;
  if (!Object.values(c).every(n => Number.isFinite(n) && n >= min && n <= max)) return null;
  return { width: Math.round(c.width * 10) / 10, depth: Math.round(c.depth * 10) / 10, height: Math.round(c.height * 10) / 10 };
}

/** Does a piece fit in a room? (planner: refuse anything bigger than the room) */
export function fitsInRoom(piece: { w: number; d: number; h?: number }, room: { w: number; d: number; h?: number }): boolean {
  const a = [piece.w, piece.d].sort((x, y) => x - y), b = [room.w, room.d].sort((x, y) => x - y);
  return a[0] <= b[0] && a[1] <= b[1] && (!piece.h || !room.h || piece.h <= room.h);
}
