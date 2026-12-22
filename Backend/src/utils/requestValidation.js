const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeRequestBody(body) {
  return body && typeof body === "object" && !Array.isArray(body) ? body : {};
}

export function normalizeName(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function hasOnlyFields(body, allowedFields) {
  return (
    body &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    Object.keys(body).every((key) => allowedFields.includes(key))
  );
}

export function validateName(value, label) {
  return !value || value.length > 120
    ? `${label} is required (maximum 120 characters).`
    : null;
}

export function validateEmail(value) {
  return value.length > 254 || !emailPattern.test(value)
    ? "Enter a valid email address."
    : null;
}

export function validatePassword(value) {
  return value.length < 8 || value.length > 72
    ? "Password must be between 8 and 72 characters."
    : null;
}

export function firstValidationError(...errors) {
  return errors.find(Boolean) || null;
}
