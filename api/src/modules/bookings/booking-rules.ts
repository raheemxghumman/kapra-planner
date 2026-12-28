import { ProductCategory } from '../catalogue/catalogue.enums.js';
import { ServiceType } from '../tailors/tailors.enums.js';

/** Pieces a tailor does not work on. */
const NOT_SEWN = new Set([
  ProductCategory.Shoes,
  ProductCategory.Bag,
  ProductCategory.Jewellery,
  ProductCategory.Accessory,
]);

/**
 * Can this kind of work be done on the attached look? Returns the reason when it cannot.
 *
 *   stitching, bridal -> the look needs unstitched fabric (ready-made clothes are already sewn)
 *   alteration        -> the look needs a ready-made piece (loose fabric has nothing to alter)
 *   embroidery        -> fabric or clothes, but not only shoes, bags or jewellery
 *
 * No look attached is fine: the customer brings their own fabric or clothes.
 */
export function lookProblem(service: ServiceType, categories: ProductCategory[]): string | null {
  if (!categories.length) return null;
  const sewn = categories.filter((category) => !NOT_SEWN.has(category));
  if (!sewn.length) return 'A tailor cannot work on shoes, bags or jewellery';

  const hasFabric = sewn.includes(ProductCategory.Unstitched);
  const hasReadyMade = sewn.some((category) => category !== ProductCategory.Unstitched);
  if ((service === ServiceType.Stitching || service === ServiceType.Bridal) && !hasFabric) {
    return 'This look is ready-made, so there is no fabric to stitch. Choose an alteration, or book without the look and bring your own fabric';
  }
  if (service === ServiceType.Alteration && !hasReadyMade) {
    return 'This look is unstitched fabric, so there is nothing to alter yet. Choose a stitching service';
  }
  return null;
}

export const DAY_MS = 86_400_000;
export const MAX_DAYS_AHEAD = 60;
/** Tailors take fabric and visit between these hours, Pakistan time (the last visit starts at 8 pm). */
const FIRST_HOUR = 9;
const LAST_HOUR = 20;
/** Pakistan is UTC+5 all year. */
const PAKISTAN_MS = 5 * 3_600_000;

export function appointmentProblem(appointment: Date, now = new Date()): string | null {
  const ahead = appointment.getTime() - now.getTime();
  if (!(ahead >= DAY_MS / 2 && ahead <= MAX_DAYS_AHEAD * DAY_MS)) {
    return `Pick a date between tomorrow and ${MAX_DAYS_AHEAD} days from now`;
  }
  const local = new Date(appointment.getTime() + PAKISTAN_MS);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  if (minutes < FIRST_HOUR * 60 || minutes > LAST_HOUR * 60) {
    return 'Pick a time between 9 am and 8 pm (Pakistan time)';
  }
  return null;
}

/** The work starts when the tailor has the fabric, not when the booking is accepted. */
export function dueDate(appointment: Date, days: number, now = new Date()): string {
  const start = Math.max(appointment.getTime(), now.getTime());
  return new Date(start + days * DAY_MS + PAKISTAN_MS).toISOString().slice(0, 10);
}
