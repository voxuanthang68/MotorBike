export const PHONE_MAX_LENGTH = 10;
export const PHONE_REGEX = /^0\d{9}$/;
export const CCCD_LENGTH = 12;
export const GPLX_LENGTH = 12;
export const PASSPORT_REGEX = /^[A-Z0-9]{6,9}$/;
export const IDP_REGEX = /^[A-Z0-9-]{6,15}$/;
export const LICENSE_PLATE_REGEX = /^\d{2}[A-Z][A-Z0-9]-\d{3}\.?\d{2}$/;

/**
 * Format & limit Vietnamese motorbike license plate to strictly 5 digits after '-' (e.g. 43E1-12345 or 43E1-123.45).
 */
export function sanitizeLicensePlateInput(raw: string): string {
  const upper = String(raw || '').toUpperCase().replace(/[^A-Z0-9.-]/g, '');
  if (!upper) return '';
  if (upper.includes('-')) {
    const [rawPrefix, ...rest] = upper.split('-');
    const prefix = rawPrefix.replace(/[^A-Z0-9]/g, '').slice(0, 4);
    const suffixRaw = rest.join('');
    const digits = suffixRaw.replace(/\D/g, '').slice(0, 5);
    if (suffixRaw.includes('.') && digits.length > 3) {
      return `${prefix}-${digits.slice(0, 3)}.${digits.slice(3, 5)}`;
    }
    return `${prefix}-${digits}`;
  }
  const clean = upper.replace(/[^A-Z0-9]/g, '');
  if (clean.length <= 4) return clean;
  const prefix = clean.slice(0, 4);
  const digits = clean.slice(4).replace(/\D/g, '').slice(0, 5);
  return digits ? `${prefix}-${digits}` : prefix;
}

export function validateLicensePlate(raw: string, required = true): string | null {
  const value = String(raw || '').trim().toUpperCase();
  if (!value) {
    return required ? 'Vui lòng nhập biển số xe.' : null;
  }
  if (!LICENSE_PLATE_REGEX.test(value)) {
    return 'Biển số xe không hợp lệ (VD: 43E1-12345 hoặc 43E1-123.45, phần số sau dấu "-" phải gồm đúng 5 chữ số).';
  }
  return null;
}

/**
 * Strip all non-digit characters and enforce max length (10 digits) while typing/pasting.
 */
export function sanitizePhoneInput(raw: string): string {
  return String(raw || '').replace(/\D/g, '').slice(0, PHONE_MAX_LENGTH);
}

/**
 * Strip all non-digit characters and enforce max length (12 digits) for CCCD / GPLX.
 */
export function sanitizeCccdInput(raw: string): string {
  return String(raw || '').replace(/\D/g, '').slice(0, CCCD_LENGTH);
}

export function sanitizeGplxInput(raw: string): string {
  return String(raw || '').replace(/\D/g, '').slice(0, GPLX_LENGTH);
}

/**
 * Sanitize international Passport (6-9 uppercase alphanumeric) and IDP (6-15 uppercase alphanumeric/hyphen).
 */
export function sanitizePassportInput(raw: string): string {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 9);
}

export function sanitizeIdpInput(raw: string): string {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 15);
}

/**
 * Strip all non-digit characters and leading zeros for integer inputs (Odometer, fees, prices, quantities).
 * Prevents typing letters (e, +, -, .) and prevents "0076783" leading-zero glitches.
 */
export function sanitizeIntegerInput(raw: string, maxDigits = 12): string {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, maxDigits);
  if (!digits) return '';
  return digits.replace(/^0+/, '');
}

export function parseCleanInt(raw: string, maxDigits = 12): number {
  const clean = sanitizeIntegerInput(raw, maxDigits);
  return clean ? Number(clean) : 0;
}

export function displayCleanInt(val?: number | string | null): string {
  if (val === undefined || val === null || val === '') return '';
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return '';
  return String(Math.floor(n));
}

/**
 * Validate Vietnamese phone number on form submit.
 * Returns Vietnamese error message if invalid, or null if valid.
 */
export function validatePhone(raw: string, required = true): string | null {
  const value = String(raw || '').trim();
  if (!value) {
    return required ? 'Vui lòng nhập số điện thoại.' : null;
  }
  if (/[^0-9]/.test(value)) {
    return 'Số điện thoại chỉ được chứa chữ số (0-9), không được nhập chữ hoặc ký tự đặc biệt.';
  }
  if (value.length > PHONE_MAX_LENGTH) {
    return `Số điện thoại không được vượt quá ${PHONE_MAX_LENGTH} chữ số.`;
  }
  if (!PHONE_REGEX.test(value)) {
    return 'Số điện thoại không hợp lệ (phải gồm đúng 10 chữ số và bắt đầu bằng số 0).';
  }
  return null;
}

export function validateCccd(raw: string, required = true): string | null {
  const value = String(raw || '').trim();
  if (!value) {
    return required ? 'Vui lòng nhập số CCCD.' : null;
  }
  if (/[^0-9]/.test(value)) {
    return 'Số CCCD chỉ được chứa chữ số (0-9), không được nhập chữ hoặc ký tự đặc biệt.';
  }
  if (value.length !== CCCD_LENGTH) {
    return `Số CCCD không hợp lệ (phải gồm đúng ${CCCD_LENGTH} chữ số).`;
  }
  return null;
}

export function validateGplx(raw: string, required = true): string | null {
  const value = String(raw || '').trim();
  if (!value) {
    return required ? 'Vui lòng nhập số GPLX.' : null;
  }
  if (/[^0-9]/.test(value)) {
    return 'Số GPLX chỉ được chứa chữ số (0-9), không được nhập chữ hoặc ký tự đặc biệt.';
  }
  if (value.length !== GPLX_LENGTH) {
    return `Số GPLX không hợp lệ (phải gồm đúng ${GPLX_LENGTH} chữ số).`;
  }
  return null;
}

export function validatePassport(raw: string, required = true): string | null {
  const value = String(raw || '').trim().toUpperCase();
  if (!value) {
    return required ? 'Vui lòng nhập số Hộ chiếu (Passport).' : null;
  }
  if (!PASSPORT_REGEX.test(value)) {
    return 'Số Hộ chiếu không hợp lệ (gồm 6-9 ký tự chữ cái viết hoa và chữ số, VD: P12345678).';
  }
  return null;
}

export function validateIdp(raw: string, required = true): string | null {
  const value = String(raw || '').trim().toUpperCase();
  if (!value) {
    return required ? 'Vui lòng nhập số Bằng lái Quốc tế (IDP 1968).' : null;
  }
  if (!IDP_REGEX.test(value)) {
    return 'Số Bằng lái Quốc tế (IDP) không hợp lệ (6-15 ký tự chữ, số hoặc dấu gạch ngang).';
  }
  return null;
}
