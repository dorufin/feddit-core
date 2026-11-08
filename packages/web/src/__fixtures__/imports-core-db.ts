// Deliberate boundary violation (tests/boundaries.test.ts): web reaches core/db through a resolved import.
import { db } from '@feddit-core/core/db/read';

export const violation = db;
