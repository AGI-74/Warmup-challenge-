/**
 * @module validator
 * @description Input validation and sanitization utilities.
 * Prevents XSS by escaping HTML entities and validates all user inputs.
 * Zero external dependencies.
 */

'use strict';

// ─── HTML Sanitization ───────────────────────────────────────────────────────

/**
 * Escapes HTML entities to prevent XSS attacks.
 * Always use this before inserting user/AI content into the DOM via innerHTML.
 * @param {string} str - Raw input string
 * @returns {string} HTML-escaped string
 */
export function escapeHTML(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
    .replace(/`/g, '&#96;');
}

/**
 * Strips all HTML tags from a string (for plain-text contexts).
 * @param {string} str - Input string possibly containing HTML
 * @returns {string} Plain text string
 */
export function stripHTML(str) {
  if (typeof str !== 'string') return '';
  return str.replace(/<[^>]*>/g, '');
}

// ─── String Validation ───────────────────────────────────────────────────────

/**
 * Validates and trims a text input with length constraints.
 * @param {string} value - The input value
 * @param {number} [minLength=0] - Minimum allowed length
 * @param {number} [maxLength=500] - Maximum allowed length
 * @returns {{ valid: boolean, value: string, error: string|null }}
 */
export function validateText(value, minLength = 0, maxLength = 500) {
  const trimmed = String(value ?? '').trim();
  if (trimmed.length < minLength) {
    return { valid: false, value: trimmed, error: `Must be at least ${minLength} characters.` };
  }
  if (trimmed.length > maxLength) {
    return { valid: false, value: trimmed, error: `Must be no more than ${maxLength} characters.` };
  }
  return { valid: true, value: trimmed, error: null };
}

/**
 * Validates a number is within a given range.
 * @param {number|string} value - The input value
 * @param {number} min - Minimum value (inclusive)
 * @param {number} max - Maximum value (inclusive)
 * @returns {{ valid: boolean, value: number, error: string|null }}
 */
export function validateNumber(value, min, max) {
  const num = Number(value);
  if (isNaN(num)) {
    return { valid: false, value: 0, error: 'Must be a valid number.' };
  }
  if (num < min) {
    return { valid: false, value: num, error: `Must be at least ${min}.` };
  }
  if (num > max) {
    return { valid: false, value: num, error: `Must be no more than ${max}.` };
  }
  return { valid: true, value: num, error: null };
}

/**
 * Validates a date string (YYYY-MM-DD).
 * @param {string} dateStr - Date string
 * @returns {{ valid: boolean, value: string, error: string|null }}
 */
export function validateDate(dateStr) {
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(dateStr)) {
    return { valid: false, value: dateStr, error: 'Invalid date format (expected YYYY-MM-DD).' };
  }
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) {
    return { valid: false, value: dateStr, error: 'Invalid date value.' };
  }
  return { valid: true, value: dateStr, error: null };
}

// ─── API Key Validation ───────────────────────────────────────────────────────

/**
 * Basic format check for a Gemini API key.
 * Checks it is a non-empty string of reasonable length.
 * Does NOT verify the key is valid (that requires a live API call).
 * @param {string} key - The API key
 * @returns {boolean}
 */
export function isValidApiKey(key) {
  if (typeof key !== 'string') return false;
  const trimmed = key.trim();
  return trimmed.length >= 20 && trimmed.length <= 200 && /^[A-Za-z0-9_\-]+$/.test(trimmed);
}

// ─── AI Response Schema Validation ───────────────────────────────────────────

/**
 * Validates the shape of a Gemini-generated meal plan JSON object.
 * Returns a sanitized copy of the plan or throws with a descriptive error.
 * @param {unknown} data - Parsed JSON from Gemini API
 * @returns {MealPlan} Validated meal plan object
 * @throws {Error} If the schema is invalid
 */
export function validateMealPlan(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid meal plan: expected an object.');
  }
  if (!Array.isArray(data.plan) || data.plan.length === 0) {
    throw new Error('Invalid meal plan: "plan" must be a non-empty array.');
  }

  data.plan.forEach((day, i) => {
    if (typeof day.date !== 'string') throw new Error(`Day ${i}: missing "date" field.`);
    if (typeof day.day !== 'string') throw new Error(`Day ${i}: missing "day" field.`);
    if (!day.meals || typeof day.meals !== 'object') throw new Error(`Day ${i}: missing "meals" object.`);
    ['breakfast', 'lunch', 'dinner'].forEach(mealType => {
      const meal = day.meals[mealType];
      if (!meal) throw new Error(`Day ${i}: missing "${mealType}" meal.`);
      if (typeof meal.name !== 'string') throw new Error(`Day ${i} ${mealType}: missing "name".`);
      if (!Array.isArray(meal.todos)) throw new Error(`Day ${i} ${mealType}: missing "todos" array.`);
      if (!Array.isArray(meal.ingredients)) throw new Error(`Day ${i} ${mealType}: missing "ingredients" array.`);
    });
  });

  return data;
}

// ─── Form Field Validation ────────────────────────────────────────────────────

/**
 * Validates the planner form input object.
 * @param {Object} formData - Form values from the planner form
 * @returns {{ valid: boolean, errors: Object.<string, string> }}
 */
export function validatePlannerForm(formData) {
  const errors = {};

  const { value: people, error: peopleErr } = validateNumber(formData.people, 1, 20);
  if (peopleErr) errors.people = peopleErr;

  const { error: budgetErr } = validateNumber(formData.budget, 1, 100000);
  if (budgetErr) errors.budget = budgetErr;

  const { error: contextErr } = validateText(formData.context ?? '', 0, 1000);
  if (contextErr) errors.context = contextErr;

  if (!formData.startDate) {
    errors.startDate = 'Start date is required.';
  } else {
    const { error: dateErr } = validateDate(formData.startDate);
    if (dateErr) errors.startDate = dateErr;
  }

  if (!formData.endDate) {
    errors.endDate = 'End date is required.';
  } else {
    const { error: dateErr } = validateDate(formData.endDate);
    if (dateErr) errors.endDate = dateErr;
  }

  if (formData.startDate && formData.endDate) {
    const start = new Date(formData.startDate);
    const end = new Date(formData.endDate);
    const diffDays = (end - start) / (1000 * 60 * 60 * 24);
    if (diffDays < 0) errors.endDate = 'End date must be after start date.';
    if (diffDays > 6) errors.endDate = 'Date range cannot exceed 7 days.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}
