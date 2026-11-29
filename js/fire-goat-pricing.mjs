export const FIRE_GOAT_CUTOFF = Date.parse('2026-12-07T00:00:00+08:00');
export const FIRE_GOAT_PROMO_CENTS = 3800;
export const FIRE_GOAT_REGULAR_CENTS = 5800;

export function fireGoatAmount(now = Date.now()) {
  return now < FIRE_GOAT_CUTOFF ? FIRE_GOAT_PROMO_CENTS : FIRE_GOAT_REGULAR_CENTS;
}
