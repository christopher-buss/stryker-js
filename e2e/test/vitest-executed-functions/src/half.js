import { guard } from '../lib/guard.js';

export function half(n) {
  if (n < 0) {
    return guard(n);
  }
  return n / 2;
}
