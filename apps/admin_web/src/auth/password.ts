export function validatePasswordStrength(password: string) {
  const rules = [
    { key: 'minLength', valid: password.length >= 8, message: 'At least 8 characters' },
    { key: 'uppercase', valid: /[A-Z]/.test(password), message: 'At least one uppercase letter' },
    { key: 'lowercase', valid: /[a-z]/.test(password), message: 'At least one lowercase letter' },
    { key: 'number', valid: /\d/.test(password), message: 'At least one number' },
    { key: 'special', valid: /[^A-Za-z0-9]/.test(password), message: 'At least one special character' },
  ] as const;

  return {
    isValid: rules.every((rule) => rule.valid),
    messages: rules.filter((rule) => !rule.valid).map((rule) => rule.message),
  };
}
