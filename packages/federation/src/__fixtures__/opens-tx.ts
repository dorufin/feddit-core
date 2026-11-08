// Deliberate boundary violation (tests/boundaries.test.ts): a raw transaction in federation outside inbound/ and delivery/.
import { tx } from '@feddit-core/core/tx/tx';

export const violation = tx;
