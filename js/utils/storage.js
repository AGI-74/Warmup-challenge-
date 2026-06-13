/**
 * @module storage
 * @description Safe localStorage/sessionStorage abstraction.
 * Handles quota errors, JSON parse failures, and versioning gracefully.
 * All keys are namespaced under 'cookmate:' to avoid collisions.
 */

'use strict';

const NAMESPACE = 'cookmate:';
const SCHEMA_VERSION = 1;
const VERSION_KEY = `${NAMESPACE}schema_version`;

// ─── Namespace Helpers ────────────────────────────────────────────────────────

/** @param {string} key @returns {string} */
const ns = (key) => `${NAMESPACE}${key}`;

// ─── Core Read/Write ──────────────────────────────────────────────────────────

/**
 * Reads a value from localStorage.
 * @template T
 * @param {string} key - Storage key (without namespace prefix)
 * @param {T} [defaultValue=null] - Value returned if key is missing or parse fails
 * @returns {T}
 */
export function get(key, defaultValue = null) {
  try {
    const raw = localStorage.getItem(ns(key));
    if (raw === null) return defaultValue;
    return JSON.parse(raw);
  } catch {
    return defaultValue;
  }
}

/**
 * Writes a value to localStorage.
 * @param {string} key - Storage key (without namespace prefix)
 * @param {*} value - Any JSON-serializable value
 * @returns {boolean} True on success, false if storage is full or unavailable
 */
export function set(key, value) {
  try {
    localStorage.setItem(ns(key), JSON.stringify(value));
    return true;
  } catch (e) {
    if (e instanceof DOMException && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
      console.warn('[storage] localStorage quota exceeded. Attempting cleanup...');
      _evictOldData();
      try {
        localStorage.setItem(ns(key), JSON.stringify(value));
        return true;
      } catch {
        console.error('[storage] Write failed even after cleanup.');
        return false;
      }
    }
    return false;
  }
}

/**
 * Removes a key from localStorage.
 * @param {string} key - Storage key (without namespace prefix)
 */
export function remove(key) {
  try {
    localStorage.removeItem(ns(key));
  } catch {
    // Silently ignore — removal should never throw in practice
  }
}

/**
 * Clears all CookMate-namespaced keys from localStorage.
 */
export function clearAll() {
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(NAMESPACE)) keysToRemove.push(key);
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}

// ─── Session Storage ──────────────────────────────────────────────────────────

/**
 * Reads from sessionStorage (cleared when tab closes).
 * Used for translation cache.
 * @template T
 * @param {string} key
 * @param {T} [defaultValue=null]
 * @returns {T}
 */
export function sessionGet(key, defaultValue = null) {
  try {
    const raw = sessionStorage.getItem(ns(key));
    if (raw === null) return defaultValue;
    return JSON.parse(raw);
  } catch {
    return defaultValue;
  }
}

/**
 * Writes to sessionStorage.
 * @param {string} key
 * @param {*} value
 * @returns {boolean}
 */
export function sessionSet(key, value) {
  try {
    sessionStorage.setItem(ns(key), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// ─── Versioning & Migration ───────────────────────────────────────────────────

/**
 * Checks schema version and runs migrations if needed.
 * Call once on app init.
 */
export function initStorage() {
  const storedVersion = get('schema_version', 0);
  if (storedVersion < SCHEMA_VERSION) {
    _migrate(storedVersion, SCHEMA_VERSION);
    set('schema_version', SCHEMA_VERSION);
  }
}

/**
 * @param {number} fromVersion
 * @param {number} toVersion
 */
function _migrate(fromVersion, toVersion) {
  // Placeholder for future migrations
  // Example: if (fromVersion < 2) { remove('old_key'); }
  console.info(`[storage] Migrated schema from v${fromVersion} to v${toVersion}.`);
}

// ─── Quota Management ─────────────────────────────────────────────────────────

/**
 * Evicts the oldest meal plan data to free up space.
 * Keeps API keys and settings — only removes meal plan cache.
 */
function _evictOldData() {
  remove('meal_plan_cache');
  remove('grocery_cache');
}

// ─── Convenience Accessors ────────────────────────────────────────────────────

/** @returns {Object} Stored API keys */
export const getApiKeys = () => get('api_keys', {});
/** @param {Object} keys @returns {boolean} */
export const setApiKeys = (keys) => set('api_keys', keys);

/** @returns {Object} User dietary profile */
export const getDietaryProfile = () => get('dietary_profile', {
  dietType: 'omnivore',
  allergies: [],
  cuisines: [],
  servings: 2,
  macroTracking: false,
  dailyCalories: 2000,
});
/** @param {Object} profile @returns {boolean} */
export const setDietaryProfile = (profile) => set('dietary_profile', profile);

/** @returns {Object} Theme preference */
export const getTheme = () => get('theme', 'system');
/** @param {string} theme @returns {boolean} */
export const setTheme = (theme) => set('theme', theme);

/** @returns {Object|null} Most recent meal plan */
export const getMealPlanCache = () => get('meal_plan_cache', null);
/** @param {Object} plan @returns {boolean} */
export const setMealPlanCache = (plan) => set('meal_plan_cache', plan);

/** @returns {string} Language code */
export const getLanguage = () => get('language', 'en');
/** @param {string} lang @returns {boolean} */
export const setLanguage = (lang) => set('language', lang);

/** @returns {Object} Budget preferences */
export const getBudgetPrefs = () => get('budget_prefs', { currency: 'USD', budget: 100 });
/** @param {Object} prefs @returns {boolean} */
export const setBudgetPrefs = (prefs) => set('budget_prefs', prefs);

/** @returns {Array} Checked-off grocery items */
export const getCheckedGroceries = () => get('checked_groceries', []);
/** @param {Array} items @returns {boolean} */
export const setCheckedGroceries = (items) => set('checked_groceries', items);

/** @returns {Array} Checked-off cooking todos */
export const getCheckedTodos = () => get('checked_todos', []);
/** @param {Array} items @returns {boolean} */
export const setCheckedTodos = (items) => set('checked_todos', items);
