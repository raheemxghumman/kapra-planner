import type { ProductCategory } from '../types/catalogue';
import type { ServiceType } from '../types/tailors';

const NOT_SEWN: ProductCategory[] = ['shoes', 'bag', 'jewellery', 'accessory'];

export const isFabric = (category: ProductCategory) => category === 'unstitched';
/** Clothes that are already sewn: a tailor can alter them, not stitch them. */
export const isReadyMade = (category: ProductCategory) => !isFabric(category) && !NOT_SEWN.includes(category);

/**
 * Why this kind of work cannot be done on the attached look, or null when it can. The server
 * checks the same rules (api: booking-rules.ts); here they switch off the wrong services early.
 */
export function lookProblem(service: ServiceType, categories: ProductCategory[]): string | null {
  if (!categories.length) return null;
  const fabric = categories.some(isFabric);
  const readyMade = categories.some(isReadyMade);
  if (!fabric && !readyMade) return 'Not for shoes, bags or jewellery';
  if ((service === 'stitching' || service === 'bridal') && !fabric) return 'Needs unstitched fabric; this look is ready-made';
  if (service === 'alteration' && !readyMade) return 'For ready-made clothes; this look is unstitched fabric';
  return null;
}

/** The button that takes a look to the tailors, or null when a tailor has nothing to do with it. */
export function tailorLink(products: { category: ProductCategory; gender: string }[], carry = ''): { label: string; to: string } | null {
  const fabric = products.find((product) => isFabric(product.category));
  if (!fabric && !products.some((product) => isReadyMade(product.category))) return null;
  const speciality = !fabric ? 'alterations' : fabric.gender === 'men' ? 'men_eastern' : 'women_eastern';
  return { label: fabric ? 'Get it stitched' : 'Get it altered', to: `/tailors?${carry ? `${carry}&` : ''}speciality=${speciality}` };
}
