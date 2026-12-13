const WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2] as const;

/** Keeps digits only: "30-71234567-1" -> "30712345671". */
export function normalizeCuit(value: string): string {
  return value.replace(/\D/g, "");
}

/** "30712345671" -> "30-71234567-1". Anything that is not 11 digits is returned as its digits. */
export function formatCuit(value: string): string {
  const digits = normalizeCuit(value);
  if (digits.length !== 11) return digits;
  return `${digits.slice(0, 2)}-${digits.slice(2, 10)}-${digits.slice(10)}`;
}

/**
 * 11 digits and a correct check digit (mod 11, weights 5,4,3,2,7,6,5,4,3,2).
 * `11 - (sum mod 11)` gives the digit; 11 becomes 0 and 10 has no valid digit, so it is invalid.
 */
export function isValidCuit(value: string): boolean {
  const digits = normalizeCuit(value);
  if (digits.length !== 11) return false;
  let sum = 0;
  for (const [index, weight] of WEIGHTS.entries()) sum += Number(digits[index]) * weight;
  const expected = 11 - (sum % 11);
  if (expected === 10) return false;
  return Number(digits[10]) === (expected === 11 ? 0 : expected);
}
