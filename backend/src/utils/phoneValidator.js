const PHONE_REGEX = /^0\d{9}$/;
const PHONE_MAX_LENGTH = 10;
const CCCD_REGEX = /^\d{12}$/;
const GPLX_REGEX = /^\d{12}$/;
const PASSPORT_REGEX = /^[A-Z0-9]{6,9}$/;
const IDP_REGEX = /^[A-Z0-9-]{6,15}$/;

/**
 * Validate Vietnamese phone number:
 * - Only ASCII digits (0-9), no letters or special characters
 * - Exactly 10 digits, starting with '0'
 */
function validatePhone(rawPhone, { required = true } = {}) {
  if (rawPhone === undefined || rawPhone === null) {
    return {
      valid: !required,
      value: '',
      message: required ? 'Vui lòng nhập số điện thoại.' : ''
    };
  }

  const trimmed = String(rawPhone).trim();
  if (!trimmed) {
    return {
      valid: !required,
      value: '',
      message: required ? 'Vui lòng nhập số điện thoại.' : ''
    };
  }

  if (/[^0-9]/.test(trimmed)) {
    return {
      valid: false,
      value: trimmed,
      message: 'Số điện thoại chỉ được chứa chữ số (0-9), không được nhập chữ hoặc ký tự đặc biệt.'
    };
  }

  if (trimmed.length > PHONE_MAX_LENGTH) {
    return {
      valid: false,
      value: trimmed,
      message: `Số điện thoại không được vượt quá ${PHONE_MAX_LENGTH} chữ số.`
    };
  }

  if (!PHONE_REGEX.test(trimmed)) {
    return {
      valid: false,
      value: trimmed,
      message: 'Số điện thoại không hợp lệ (phải gồm đúng 10 chữ số và bắt đầu bằng số 0).'
    };
  }

  return {
    valid: true,
    value: trimmed,
    message: ''
  };
}

function validateFixedDigits(rawVal, { required = false, length = 12, label = 'Mã số' } = {}) {
  if (rawVal === undefined || rawVal === null) {
    return { valid: !required, value: '', message: required ? `Vui lòng nhập ${label}.` : '' };
  }
  const trimmed = String(rawVal).trim();
  if (!trimmed) {
    return { valid: !required, value: '', message: required ? `Vui lòng nhập ${label}.` : '' };
  }
  if (/[^0-9]/.test(trimmed)) {
    return {
      valid: false,
      value: trimmed,
      message: `${label} chỉ được chứa chữ số (0-9), không được nhập chữ hoặc ký tự đặc biệt.`
    };
  }
  if (trimmed.length > length) {
    return {
      valid: false,
      value: trimmed,
      message: `${label} không được vượt quá ${length} chữ số.`
    };
  }
  if (trimmed.length !== length) {
    return {
      valid: false,
      value: trimmed,
      message: `${label} không hợp lệ (phải gồm đúng ${length} chữ số).`
    };
  }
  return { valid: true, value: trimmed, message: '' };
}

function validateCccd(rawCccd, { required = false, documentType = 'cccd' } = {}) {
  if (documentType === 'passport') {
    const trimmed = String(rawCccd || '').trim().toUpperCase();
    if (!trimmed) {
      return { valid: !required, value: '', message: required ? 'Vui lòng nhập số Hộ chiếu (Passport).' : '' };
    }
    if (!PASSPORT_REGEX.test(trimmed)) {
      return {
        valid: false,
        value: trimmed,
        message: 'Số Hộ chiếu không hợp lệ (gồm 6 đến 9 ký tự chữ in hoa và chữ số, VD: P12345678).'
      };
    }
    return { valid: true, value: trimmed, message: '' };
  }
  return validateFixedDigits(rawCccd, { required, length: 12, label: 'Số CCCD' });
}

function validateDrivingLicense(rawLicense, { required = false, documentType = 'cccd' } = {}) {
  if (documentType === 'passport') {
    const trimmed = String(rawLicense || '').trim().toUpperCase();
    if (!trimmed) {
      return { valid: !required, value: '', message: required ? 'Vui lòng nhập số Bằng lái quốc tế (IDP).' : '' };
    }
    if (!IDP_REGEX.test(trimmed)) {
      return {
        valid: false,
        value: trimmed,
        message: 'Số Bằng lái quốc tế (IDP) không hợp lệ (gồm 6 đến 15 ký tự chữ in hoa, số hoặc dấu gạch ngang).'
      };
    }
    return { valid: true, value: trimmed, message: '' };
  }
  return validateFixedDigits(rawLicense, { required, length: 12, label: 'Số GPLX' });
}

const LICENSE_PLATE_REGEX = /^\d{2}[A-Z][A-Z0-9]-\d{3}\.?\d{2}$/;

function validateLicensePlate(raw, { required = true } = {}) {
  const value = String(raw || '').trim().toUpperCase();
  if (!value) {
    return { valid: !required, value: '', message: required ? 'Vui lòng nhập biển số xe.' : '' };
  }
  if (!LICENSE_PLATE_REGEX.test(value)) {
    return {
      valid: false,
      value,
      message: 'Biển số xe không hợp lệ (VD: 43E1-12345 hoặc 43E1-123.45, phần số sau dấu "-" phải gồm đúng 5 chữ số).'
    };
  }
  return { valid: true, value, message: '' };
}

module.exports = {
  PHONE_REGEX,
  PHONE_MAX_LENGTH,
  CCCD_REGEX,
  GPLX_REGEX,
  PASSPORT_REGEX,
  IDP_REGEX,
  LICENSE_PLATE_REGEX,
  validatePhone,
  validateCccd,
  validateDrivingLicense,
  validateLicensePlate
};
