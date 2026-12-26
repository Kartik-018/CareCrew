import { entitySchemas, type EntityName } from '@carecrew/core';
import type { ListOptions } from './types';

export const ENTITY_NAMES = Object.keys(entitySchemas) as EntityName[];

/** Any record, for code that treats every type the same way. */
export type AnyRecord = { id: string; clinicId: string; createdAt: string; updatedAt: string };

export const fieldOf = (value: AnyRecord, key: string): unknown => (value as unknown as Record<string, unknown>)[key];

/** Whether a record fits the ranges and lists of a query. */
export function fits(value: AnyRecord, { oneOf = {}, from = {}, until = {} }: Pick<ListOptions<AnyRecord>, 'oneOf' | 'from' | 'until'>): boolean {
  const every = (rules: object, isRight: (own: unknown, rule: unknown) => boolean) => Object.entries(rules).every(([key, rule]) => rule === undefined || isRight(fieldOf(value, key), rule));
  return (
    every(oneOf, (own, allowed) => (allowed as unknown[]).includes(own)) &&
    every(from, (own, first) => own !== undefined && compare(own, first) >= 0) &&
    every(until, (own, end) => own !== undefined && compare(own, end) < 0)
  );
}

function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === undefined) return -1;
  if (b === undefined) return 1;
  return (a as string | number) < (b as string | number) ? -1 : 1;
}

/** Empty values come first. Records with the same value keep the order in which they were made. */
export const byField = (key: string, descending: boolean) => (a: AnyRecord, b: AnyRecord): number =>
  (descending ? -1 : 1) * (compare(fieldOf(a, key), fieldOf(b, key)) || compare(a.id, b.id));
