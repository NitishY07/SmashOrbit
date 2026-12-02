export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

export function validateName(name: string): string | null {
  const n = normalizeName(name);
  if (!n) return "Enter your full name.";
  if (n.length < 2) return "Name must be at least 2 characters.";
  if (n.length > 80) return "Name must be 80 characters or fewer.";
  if (/[0-9<>{}[\]\\]/.test(n)) return "Use letters only in your name.";
  return null;
}

/** Strips spaces, +91 and a leading 0, leaving 10 digits. */
export function normalizeMobile(input: string): string {
  let digits = input.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

export function validateMobile(input: string): string | null {
  if (!input.trim()) return "Enter your mobile number.";
  const m = normalizeMobile(input);
  if (!/^[6-9]\d{9}$/.test(m)) return "Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.";
  return null;
}

export function validateUpiId(input: string): string | null {
  if (!input.trim()) return null;
  if (!/^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,64}$/.test(input.trim())) {
    return "Enter a UPI ID like yourname@okaxis.";
  }
  return null;
}
