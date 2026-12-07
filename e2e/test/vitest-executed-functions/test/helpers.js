import { expect } from 'vitest';

export function expectSum(actual, expected) {
  expect(actual).toBe(expected);
}

export function describeSum(actual) {
  return `sum ${actual}`;
}
