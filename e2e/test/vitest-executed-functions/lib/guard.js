export function guard(n) {
  throw new Error(`${n} is negative`);
}
