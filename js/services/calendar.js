/**
 * @module calendar
 * @description Google Calendar API integration.
 * Exports meal plans as Google Calendar events via the gapi client.
 * Gracefully degrades if Calendar API key is not configured.
 */

'use strict';

import { getApiKeys } from '../utils/storage.js';

const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const DISCOVERY_DOC = 'https://www.googleapis.com/discovery/v1/apis/calendar/v3/rest';

let _gapiLoaded = false;
let _tokenClient = null;
let _isAuthorized = false;

// ─── GAPI Loader ──────────────────────────────────────────────────────────────

/**
 * Dynamically loads the Google API (gapi) client library.
 * @returns {Promise<boolean>} True if loaded successfully
 */
export async function loadCalendarAPI() {
  const keys = getApiKeys();
  if (!keys.calendarClientId || !keys.calendarApiKey) return false;
  if (_gapiLoaded) return true;

  return new Promise((resolve) => {
    const gapiScript = document.createElement('script');
    gapiScript.src = 'https://apis.google.com/js/api.js';
    gapiScript.onload = () => {
      window.gapi.load('client', async () => {
        try {
          await window.gapi.client.init({
            apiKey: keys.calendarApiKey,
            discoveryDocs: [DISCOVERY_DOC],
          });
          _gapiLoaded = true;
          resolve(true);
        } catch {
          resolve(false);
        }
      });
    };
    gapiScript.onerror = () => resolve(false);
    document.head.appendChild(gapiScript);

    // Load Google Identity Services for OAuth2
    const gisScript = document.createElement('script');
    gisScript.src = 'https://accounts.google.com/gsi/client';
    gisScript.onload = () => {
      _tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: keys.calendarClientId,
        scope: CALENDAR_SCOPE,
        callback: (tokenResponse) => {
          if (tokenResponse.error) {
            console.error('[calendar] OAuth error:', tokenResponse.error);
            return;
          }
          _isAuthorized = true;
        },
      });
    };
    document.head.appendChild(gisScript);
  });
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

/**
 * Requests calendar write access from the user.
 * @returns {Promise<boolean>} True if authorized
 */
export function requestCalendarAccess() {
  return new Promise((resolve) => {
    if (!_tokenClient) { resolve(false); return; }
    if (_isAuthorized) { resolve(true); return; }

    const originalCallback = _tokenClient.callback;
    _tokenClient.callback = (response) => {
      originalCallback(response);
      resolve(!response.error);
    };

    if (window.gapi.client.getToken() === null) {
      _tokenClient.requestAccessToken({ prompt: 'consent' });
    } else {
      _tokenClient.requestAccessToken({ prompt: '' });
    }
  });
}

// ─── Calendar Event Creation ──────────────────────────────────────────────────

/**
 * Exports an entire meal plan as Google Calendar events.
 * Creates 3 events per day (Breakfast, Lunch, Dinner).
 * @param {Object} mealPlan - Validated meal plan object
 * @returns {Promise<{success: number, failed: number, errors: string[]}>}
 */
export async function exportMealPlanToCalendar(mealPlan) {
  if (!_gapiLoaded || !_isAuthorized) {
    throw new Error('CALENDAR_NOT_AUTHORIZED');
  }

  const results = { success: 0, failed: 0, errors: [] };
  const MEAL_TIMES = {
    breakfast: { start: '08:00', end: '08:30' },
    lunch: { start: '12:30', end: '13:00' },
    dinner: { start: '19:00', end: '19:45' },
  };
  const MEAL_COLORS = {
    breakfast: '5', // Banana (yellow)
    lunch: '2',    // Sage (green)
    dinner: '6',   // Tangerine (orange)
  };

  for (const day of mealPlan.plan) {
    for (const [mealType, meal] of Object.entries(day.meals)) {
      const times = MEAL_TIMES[mealType];
      const colorId = MEAL_COLORS[mealType];

      const eventBody = {
        summary: `${meal.emoji ?? '🍽️'} ${meal.name}`,
        description: buildCalendarDescription(meal),
        start: {
          dateTime: `${day.date}T${times.start}:00`,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
        end: {
          dateTime: `${day.date}T${times.end}:00`,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
        colorId,
        reminders: {
          useDefault: false,
          overrides: [{ method: 'popup', minutes: 30 }],
        },
      };

      try {
        await window.gapi.client.calendar.events.insert({
          calendarId: 'primary',
          resource: eventBody,
        });
        results.success++;
      } catch (err) {
        results.failed++;
        results.errors.push(`${day.day} ${mealType}: ${err.message}`);
      }

      // Small delay to avoid rate limiting
      await new Promise(r => setTimeout(r, 100));
    }
  }

  return results;
}

/**
 * Builds the event description from meal data.
 * @param {Object} meal - Meal object
 * @returns {string}
 */
function buildCalendarDescription(meal) {
  const lines = [];
  lines.push(`📝 ${meal.description ?? ''}`);
  lines.push(`⏱️ Prep: ${meal.prepTime ?? 0} min | Cook: ${meal.cookingTime ?? 0} min`);
  lines.push(`💪 Difficulty: ${meal.difficulty ?? 'Medium'}`);
  lines.push('');
  lines.push('🛒 Ingredients:');
  meal.ingredients?.forEach(ing => {
    lines.push(`  • ${ing.quantity} ${ing.name}`);
  });
  lines.push('');
  lines.push('👨‍🍳 Cooking Steps:');
  meal.todos?.forEach((todo, i) => {
    lines.push(`  ${i + 1}. ${todo}`);
  });
  if (meal.nutrition) {
    lines.push('');
    lines.push(`🔢 Nutrition: ${meal.nutrition.calories} cal | P:${meal.nutrition.protein}g C:${meal.nutrition.carbs}g F:${meal.nutrition.fat}g`);
  }
  return lines.join('\n');
}

/**
 * Returns true if Calendar API is configured.
 * @returns {boolean}
 */
export function isCalendarAvailable() {
  const keys = getApiKeys();
  return Boolean(keys.calendarClientId && keys.calendarApiKey);
}
