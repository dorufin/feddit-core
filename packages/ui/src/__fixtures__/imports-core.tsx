// Deliberate boundary violation (tests/boundaries.test.ts): ui imports core.
import { db } from '@feddit-core/core/db/read';

export const violation = db;
