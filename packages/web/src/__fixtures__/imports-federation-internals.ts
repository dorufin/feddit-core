// Deliberate boundary violation (tests/boundaries.test.ts): web reaches past federation's HTTP seam.
import { createFedditCoreFederation } from '@feddit-core/federation/federation';

export const violation = createFedditCoreFederation;
