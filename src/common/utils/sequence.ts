/**
 * Generate deterministic PREFIX + ORDER sequential codes without randomness.
 * Probes monotonically until an unused code is confirmed by `exists`.
 */
export async function generateSequentialCode(
  prefix: string,
  initialCount: number,
  exists: (candidate: string) => Promise<boolean>,
  padWidth = 4,
): Promise<string> {
  let seq = Math.max(1, initialCount + 1);
  while (true) {
    const candidate = `${prefix}-${String(seq).padStart(padWidth, '0')}`;
    if (!(await exists(candidate))) {
      return candidate;
    }
    seq++;
  }
}
