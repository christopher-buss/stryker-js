import { expect, it } from 'vitest';
import { half } from '../src/half.js';

it('should halve a number', () => {
  expect(half(4)).toBe(2);
});
