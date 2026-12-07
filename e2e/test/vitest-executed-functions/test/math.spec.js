import { it } from 'vitest';
import { add } from '../src/math.js';
import { expectSum } from './helpers.js';

it('should add two numbers', () => {
  expectSum(add(40, 2), 42);
});
