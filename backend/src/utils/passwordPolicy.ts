const COMMON_BREACHED_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '11111111',
  '00000000',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'qwertyuiop',
  'admin123',
  'admin1234',
  'welcome1',
  'welcome123',
  'letmein123',
  'iloveyou',
  'abc12345',
  'chryspar123',
  'kopisenja123',
]);

export interface PasswordValidationResult {
  valid: boolean;
  message?: string;
}

/**
 * OWASP ASVS V2.1 password validation:
 * Minimum 12 characters, or >= 8 characters with breached-password check.
 */
export function validatePasswordPolicy(password: string): PasswordValidationResult {
  if (typeof password !== 'string' || password.length < 8) {
    return {
      valid: false,
      message: 'Password minimal 8 karakter (disarankan minimal 12 karakter).',
    };
  }

  const normalized = password.trim().toLowerCase();
  if (COMMON_BREACHED_PASSWORDS.has(normalized)) {
    return {
      valid: false,
      message: 'Password terlalu umum atau pernah bocor. Gunakan kombinasi yang lebih kuat.',
    };
  }

  if (password.length < 12 && /^(.)\1+$/.test(password)) {
    return {
      valid: false,
      message: 'Password tidak boleh hanya terdiri dari karakter yang sama.',
    };
  }

  return { valid: true };
}
