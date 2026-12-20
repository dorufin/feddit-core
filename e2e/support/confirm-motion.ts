import type { Locator } from '@playwright/test';

/** The animations running now on a toggle's icon: Join's, Save's and Pin's confirmation (confirm-motion.css). */
export const iconMoves = (button: Locator) =>
  button.locator('svg.lucide').evaluate((icon) => icon.getAnimations().map((animation) => (animation as CSSAnimation).animationName));
