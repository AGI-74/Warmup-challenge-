/**
 * @module analytics
 * @description Firebase Analytics event helpers.
 * Tracks user interactions without collecting any PII.
 * Gracefully no-ops if Firebase Analytics is unavailable.
 */

'use strict';

import { getFirebaseAnalytics } from './firebase.js';

// ─── Event Logger ─────────────────────────────────────────────────────────────

/**
 * Logs a Firebase Analytics custom event.
 * No-ops silently if analytics is not initialized.
 * @param {string} eventName - Event name (snake_case, max 40 chars)
 * @param {Object} [params] - Event parameters (no PII allowed)
 */
async function logEvent(eventName, params = {}) {
  try {
    const analytics = getFirebaseAnalytics();
    if (!analytics) return;

    const { logEvent: firebaseLogEvent } = await import(
      'https://www.gstatic.com/firebasejs/10.12.0/firebase-analytics.js'
    );
    firebaseLogEvent(analytics, eventName, {
      ...params,
      app_version: '1.0.0',
    });
  } catch {
    // Analytics failures must never break the app
  }
}

// ─── Tracked Events ───────────────────────────────────────────────────────────

/**
 * Tracks when a user generates a meal plan.
 * @param {{ numDays: number, dietType: string, currency: string }} params
 */
export const trackPlanGenerated = (params) => logEvent('plan_generated', {
  num_days: params.numDays,
  diet_type: params.dietType,
  currency: params.currency,
});

/**
 * Tracks when a user exports the grocery list.
 * @param {{ method: 'print'|'share'|'copy' }} params
 */
export const trackGroceryExported = (params) => logEvent('grocery_exported', {
  export_method: params.method,
});

/**
 * Tracks when a user opens the budget view.
 * @param {{ currency: string, overBudget: boolean }} params
 */
export const trackBudgetViewed = (params) => logEvent('budget_viewed', {
  currency: params.currency,
  over_budget: params.overBudget,
});

/**
 * Tracks when a user requests ingredient substitutions.
 * @param {{ ingredient: string }} params
 */
export const trackSubstitutionRequested = (params) => logEvent('substitution_requested', {
  ingredient_category: params.ingredient?.split(' ')[0] ?? 'unknown', // No PII
});

/**
 * Tracks when a substitution is applied.
 */
export const trackSubstitutionApplied = () => logEvent('substitution_applied');

/**
 * Tracks theme toggle events.
 * @param {{ theme: 'dark'|'light'|'system' }} params
 */
export const trackThemeToggled = (params) => logEvent('theme_toggled', {
  theme: params.theme,
});

/**
 * Tracks language change events.
 * @param {{ language: string }} params
 */
export const trackLanguageChanged = (params) => logEvent('language_changed', {
  language: params.language,
});

/**
 * Tracks when a meal plan is saved to Firebase.
 * @param {{ numDays: number }} params
 */
export const trackPlanSaved = (params) => logEvent('plan_saved_cloud', {
  num_days: params.numDays,
});

/**
 * Tracks when a user opens the store map.
 */
export const trackStoreMapOpened = () => logEvent('store_map_opened');

/**
 * Tracks when a user exports to Google Calendar.
 * @param {{ eventsCreated: number }} params
 */
export const trackCalendarExported = (params) => logEvent('calendar_exported', {
  events_created: params.eventsCreated,
});

/**
 * Tracks when a user signs in with Google.
 */
export const trackSignIn = () => logEvent('sign_in_google');

/**
 * Tracks when a user signs out.
 */
export const trackSignOut = () => logEvent('sign_out');

/**
 * Tracks a cooking todo item being checked off.
 * @param {{ mealType: string }} params
 */
export const trackTodoChecked = (params) => logEvent('todo_checked', {
  meal_type: params.mealType,
});

/**
 * Tracks a grocery item being checked off.
 */
export const trackGroceryItemChecked = () => logEvent('grocery_item_checked');

/**
 * Tracks when the app loads (for MAU tracking).
 */
export const trackAppLoad = () => logEvent('app_loaded');
