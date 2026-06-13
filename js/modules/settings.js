/**
 * @module settings
 * @description Settings panel: API key management, dietary profile editor,
 * theme toggle, language selector, and portion settings.
 * All keys stored securely in localStorage — never sent to non-Google servers.
 */

'use strict';

import { getApiKeys, setApiKeys, getDietaryProfile, setDietaryProfile, getTheme, setTheme } from '../utils/storage.js';
import { isValidApiKey, escapeHTML } from '../utils/validator.js';
import { SUPPORTED_LANGUAGES, setActiveLanguage, getActiveLanguage } from '../services/translate.js';
import { trackThemeToggled, trackLanguageChanged } from '../services/analytics.js';
import { announce } from '../utils/accessibility.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const DIET_TYPES = [
  { value: 'omnivore', label: '🍗 Omnivore', desc: 'Everything' },
  { value: 'vegetarian', label: '🥗 Vegetarian', desc: 'No meat/fish' },
  { value: 'vegan', label: '🌱 Vegan', desc: 'No animal products' },
  { value: 'pescatarian', label: '🐟 Pescatarian', desc: 'Fish, no meat' },
  { value: 'keto', label: '🥩 Keto', desc: 'High fat, low carb' },
  { value: 'paleo', label: '🦖 Paleo', desc: 'Whole foods' },
  { value: 'gluten-free', label: '🌾 Gluten-Free', desc: 'No gluten' },
  { value: 'halal', label: '☪️ Halal', desc: 'Halal certified' },
  { value: 'kosher', label: '✡️ Kosher', desc: 'Kosher certified' },
];

const COMMON_ALLERGIES = [
  'Nuts', 'Peanuts', 'Dairy', 'Eggs', 'Gluten', 'Soy',
  'Shellfish', 'Fish', 'Sesame', 'Sulfites',
];

const CUISINE_OPTIONS = [
  'Italian', 'Indian', 'Mexican', 'Japanese', 'Chinese',
  'Mediterranean', 'American', 'Thai', 'French', 'Greek',
  'Middle Eastern', 'Korean', 'Vietnamese', 'Spanish',
];

// ─── Initialization ───────────────────────────────────────────────────────────

/**
 * Initializes the settings panel by rendering its contents and binding events.
 */
export function initSettings() {
  renderSettingsPanel();
  bindSettingsEvents();
}

function renderSettingsPanel() {
  const container = document.getElementById('view-settings');
  if (!container) return;

  const profile = getDietaryProfile();
  const keys = getApiKeys();
  const currentTheme = getTheme();
  const currentLang = getActiveLanguage();

  container.innerHTML = `
    <div class="settings-container">
      <h1 class="page-title">⚙️ Settings</h1>

      <!-- API Keys Section -->
      <section class="settings-card" aria-labelledby="api-keys-heading">
        <div class="settings-card__header">
          <h2 id="api-keys-heading">🔑 API Keys</h2>
          <p class="settings-card__desc">Your keys are stored locally on your device. They are only sent to Google's official APIs.</p>
        </div>
        <div class="api-key-grid">
          ${renderApiKeyField('gemini', 'Gemini API Key', keys.gemini, 'Get from Google AI Studio → aistudio.google.com', true)}
          ${renderApiKeyField('firebase.apiKey', 'Firebase API Key', keys.firebase?.apiKey, 'Firebase Console → Project Settings')}
          ${renderApiKeyField('firebase.projectId', 'Firebase Project ID', keys.firebase?.projectId, 'Firebase Console → Project Settings')}
          ${renderApiKeyField('firebase.appId', 'Firebase App ID', keys.firebase?.appId, 'Firebase Console → Project Settings')}
          ${renderApiKeyField('maps', 'Google Maps API Key', keys.maps, 'Google Cloud Console → Maps JavaScript API')}
          ${renderApiKeyField('translate', 'Google Translate API Key', keys.translate, 'Google Cloud Console → Cloud Translation API')}
          ${renderApiKeyField('calendarApiKey', 'Google Calendar API Key', keys.calendarApiKey, 'Google Cloud Console → Calendar API')}
          ${renderApiKeyField('calendarClientId', 'Google Calendar Client ID', keys.calendarClientId, 'Google Cloud Console → OAuth 2.0 Client IDs')}
        </div>
        <div class="settings-actions">
          <button id="btn-save-api-keys" class="btn btn--primary" aria-label="Save all API keys">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
            Save API Keys
          </button>
          <button id="btn-clear-api-keys" class="btn btn--ghost btn--danger" aria-label="Clear all stored API keys">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
            Clear All Keys
          </button>
        </div>
        <div id="api-key-status" class="api-key-status" role="status" aria-live="polite"></div>
      </section>

      <!-- Dietary Profile -->
      <section class="settings-card" aria-labelledby="dietary-heading">
        <div class="settings-card__header">
          <h2 id="dietary-heading">🥦 Dietary Profile</h2>
          <p class="settings-card__desc">Personalize your meal plans based on your dietary needs and preferences.</p>
        </div>

        <div class="form-group">
          <label class="form-label" for="diet-type-select">Diet Type</label>
          <div class="diet-grid" role="radiogroup" aria-label="Diet type selection" id="diet-type-select">
            ${DIET_TYPES.map(dt => `
              <label class="diet-option ${profile.dietType === dt.value ? 'active' : ''}" title="${escapeHTML(dt.desc)}">
                <input type="radio" name="dietType" value="${escapeHTML(dt.value)}" ${profile.dietType === dt.value ? 'checked' : ''} class="sr-only">
                <span class="diet-option__label">${escapeHTML(dt.label)}</span>
                <span class="diet-option__desc">${escapeHTML(dt.desc)}</span>
              </label>
            `).join('')}
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Allergies & Intolerances</label>
          <div class="tag-grid" id="allergy-tags" role="group" aria-label="Select your allergies">
            ${COMMON_ALLERGIES.map(a => `
              <label class="tag ${profile.allergies?.includes(a) ? 'active' : ''}">
                <input type="checkbox" name="allergy" value="${escapeHTML(a)}" ${profile.allergies?.includes(a) ? 'checked' : ''} class="sr-only">
                ${escapeHTML(a)}
              </label>
            `).join('')}
          </div>
          <input type="text" id="custom-allergy" class="form-input" placeholder="Add custom allergy/restriction..." maxlength="50" aria-label="Add a custom allergy or restriction">
        </div>

        <div class="form-group">
          <label class="form-label">Preferred Cuisines</label>
          <div class="tag-grid" id="cuisine-tags" role="group" aria-label="Select preferred cuisines">
            ${CUISINE_OPTIONS.map(c => `
              <label class="tag ${profile.cuisines?.includes(c) ? 'active' : ''}">
                <input type="checkbox" name="cuisine" value="${escapeHTML(c)}" ${profile.cuisines?.includes(c) ? 'checked' : ''} class="sr-only">
                ${escapeHTML(c)}
              </label>
            `).join('')}
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="servings-input">Default Servings</label>
            <input type="number" id="servings-input" class="form-input" min="1" max="20" value="${profile.servings ?? 2}" aria-describedby="servings-hint">
            <span id="servings-hint" class="form-hint">Number of people you're cooking for</span>
          </div>
          <div class="form-group">
            <label class="form-label">Macro Tracking</label>
            <label class="toggle-switch">
              <input type="checkbox" id="macro-tracking-toggle" ${profile.macroTracking ? 'checked' : ''} role="switch" aria-checked="${profile.macroTracking ? 'true' : 'false'}">
              <span class="toggle-switch__track" aria-hidden="true"></span>
              <span class="toggle-switch__label">Track macros & calories</span>
            </label>
          </div>
        </div>

        <div class="form-group ${!profile.macroTracking ? 'hidden' : ''}" id="calorie-target-group">
          <label class="form-label" for="calorie-target">Daily Calorie Target (per person)</label>
          <input type="number" id="calorie-target" class="form-input" min="1000" max="5000" step="50" value="${profile.dailyCalories ?? 2000}">
        </div>

        <button id="btn-save-profile" class="btn btn--primary">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"/></svg>
          Save Profile
        </button>
      </section>

      <!-- Appearance -->
      <section class="settings-card" aria-labelledby="appearance-heading">
        <div class="settings-card__header">
          <h2 id="appearance-heading">🎨 Appearance</h2>
        </div>
        <div class="form-group">
          <label class="form-label">Theme</label>
          <div class="theme-options" role="radiogroup" aria-label="Theme selection">
            ${[
              { value: 'light', label: '☀️ Light', desc: 'Clean and bright' },
              { value: 'dark', label: '🌙 Dark', desc: 'Easy on the eyes' },
              { value: 'system', label: '💻 System', desc: 'Match device setting' },
            ].map(t => `
              <label class="theme-option ${currentTheme === t.value ? 'active' : ''}">
                <input type="radio" name="theme" value="${t.value}" ${currentTheme === t.value ? 'checked' : ''} class="sr-only">
                <span class="theme-option__icon">${t.label.split(' ')[0]}</span>
                <span class="theme-option__label">${t.label.split(' ').slice(1).join(' ')}</span>
                <span class="theme-option__desc">${t.desc}</span>
              </label>
            `).join('')}
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="language-select">Language</label>
          <select id="language-select" class="form-select" aria-label="Select language">
            ${SUPPORTED_LANGUAGES.map(lang => `
              <option value="${lang.code}" ${currentLang === lang.code ? 'selected' : ''}>
                ${lang.flag} ${lang.nativeName} (${lang.name})
              </option>
            `).join('')}
          </select>
          ${!getApiKeys().translate ? '<p class="form-hint form-hint--warn">⚠️ Add a Google Translate API key above to enable translations.</p>' : ''}
        </div>
      </section>

      <!-- Data Management -->
      <section class="settings-card" aria-labelledby="data-heading">
        <div class="settings-card__header">
          <h2 id="data-heading">🗃️ Data</h2>
        </div>
        <div class="settings-actions">
          <button id="btn-clear-cache" class="btn btn--ghost">
            🗑️ Clear Local Plan Cache
          </button>
          <button id="btn-export-data" class="btn btn--ghost">
            📤 Export My Data
          </button>
        </div>
        <p class="form-hint">All your data is stored locally on your device. Nothing is sent to our servers.</p>
      </section>
    </div>
  `;
}

function renderApiKeyField(keyPath, label, currentValue, hint, required = false) {
  const safeValue = currentValue ? '••••••••••••' + (currentValue.slice(-4) ?? '') : '';
  return `
    <div class="api-key-field">
      <label class="form-label" for="key-${keyPath}">${escapeHTML(label)} ${required ? '<span class="required" aria-label="required">*</span>' : ''}</label>
      <div class="api-key-input-wrap">
        <input type="password" id="key-${keyPath}" data-key-path="${escapeHTML(keyPath)}" class="form-input api-key-input"
          placeholder="${currentValue ? 'Key saved (enter new to update)' : 'Enter API key...'}"
          autocomplete="off" spellcheck="false" maxlength="200"
          aria-describedby="hint-${keyPath}">
        <button type="button" class="btn-icon btn-toggle-visibility" data-target="key-${keyPath}" aria-label="Toggle key visibility">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
        </button>
      </div>
      <span id="hint-${keyPath}" class="form-hint">${escapeHTML(hint)}</span>
    </div>
  `;
}

// ─── Event Binding ────────────────────────────────────────────────────────────

function bindSettingsEvents() {
  // API key save
  document.getElementById('btn-save-api-keys')?.addEventListener('click', saveApiKeys);
  document.getElementById('btn-clear-api-keys')?.addEventListener('click', clearApiKeys);

  // Profile save
  document.getElementById('btn-save-profile')?.addEventListener('click', saveProfile);

  // Macro toggle show/hide
  document.getElementById('macro-tracking-toggle')?.addEventListener('change', (e) => {
    const group = document.getElementById('calorie-target-group');
    if (group) group.classList.toggle('hidden', !e.target.checked);
    e.target.setAttribute('aria-checked', String(e.target.checked));
  });

  // Theme change
  document.querySelectorAll('input[name="theme"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      const theme = e.target.value;
      applyTheme(theme);
      setTheme(theme);
      trackThemeToggled({ theme });
      // Update active class
      document.querySelectorAll('.theme-option').forEach(opt => opt.classList.remove('active'));
      e.target.closest('.theme-option')?.classList.add('active');
    });
  });

  // Diet type
  document.querySelectorAll('input[name="dietType"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      document.querySelectorAll('.diet-option').forEach(opt => opt.classList.remove('active'));
      e.target.closest('.diet-option')?.classList.add('active');
    });
  });

  // Tag toggles (allergies + cuisines)
  document.querySelectorAll('.tag input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', (e) => {
      e.target.closest('.tag')?.classList.toggle('active', e.target.checked);
    });
  });

  // Toggle API key visibility
  document.querySelectorAll('.btn-toggle-visibility').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      const input = document.getElementById(targetId);
      if (!input) return;
      input.type = input.type === 'password' ? 'text' : 'password';
      btn.setAttribute('aria-label', input.type === 'password' ? 'Show key' : 'Hide key');
    });
  });

  // Language change
  document.getElementById('language-select')?.addEventListener('change', (e) => {
    setActiveLanguage(e.target.value);
    trackLanguageChanged({ language: e.target.value });
    announce(`Language changed to ${e.target.options[e.target.selectedIndex].text}`, 'polite');
  });

  // Data management
  document.getElementById('btn-clear-cache')?.addEventListener('click', () => {
    import('../utils/storage.js').then(({ remove }) => {
      remove('meal_plan_cache');
      remove('grocery_cache');
      showSettingsStatus('Local plan cache cleared.', 'success');
    });
  });

  document.getElementById('btn-export-data')?.addEventListener('click', exportUserData);
}

// ─── Actions ──────────────────────────────────────────────────────────────────

function saveApiKeys() {
  const existing = getApiKeys();
  const updated = { ...existing };

  document.querySelectorAll('.api-key-input').forEach(input => {
    const val = input.value.trim();
    if (!val) return; // Don't overwrite with empty

    const keyPath = input.getAttribute('data-key-path');
    if (keyPath.includes('.')) {
      const [parent, child] = keyPath.split('.');
      updated[parent] = { ...(updated[parent] ?? {}), [child]: val };
    } else {
      updated[keyPath] = val;
    }
  });

  setApiKeys(updated);
  showSettingsStatus('✅ API keys saved securely to your device.', 'success');
  announce('API keys saved.', 'polite');

  // Clear input values after saving (security)
  document.querySelectorAll('.api-key-input').forEach(input => {
    input.value = '';
    input.placeholder = 'Key saved (enter new to update)';
  });
}

function clearApiKeys() {
  if (!confirm('Are you sure you want to remove all stored API keys?')) return;
  setApiKeys({});
  showSettingsStatus('API keys cleared from device.', 'warning');
  announce('All API keys have been removed.', 'assertive');
}

function saveProfile() {
  const profile = {
    dietType: document.querySelector('input[name="dietType"]:checked')?.value ?? 'omnivore',
    allergies: Array.from(document.querySelectorAll('input[name="allergy"]:checked')).map(cb => cb.value),
    cuisines: Array.from(document.querySelectorAll('input[name="cuisine"]:checked')).map(cb => cb.value),
    servings: parseInt(document.getElementById('servings-input')?.value ?? '2', 10),
    macroTracking: document.getElementById('macro-tracking-toggle')?.checked ?? false,
    dailyCalories: parseInt(document.getElementById('calorie-target')?.value ?? '2000', 10),
  };

  setDietaryProfile(profile);
  showSettingsStatus('✅ Dietary profile saved.', 'success');
  announce('Dietary profile saved.', 'polite');
}

function exportUserData() {
  import('../utils/storage.js').then(({ getMealPlanCache, getDietaryProfile, getBudgetPrefs }) => {
    const data = {
      exportedAt: new Date().toISOString(),
      mealPlan: getMealPlanCache(),
      profile: getDietaryProfile(),
      budgetPrefs: getBudgetPrefs(),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cookmate-data-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

function showSettingsStatus(message, type = 'success') {
  const status = document.getElementById('api-key-status');
  if (!status) return;
  status.textContent = message;
  status.className = `api-key-status api-key-status--${type}`;
  setTimeout(() => { status.textContent = ''; status.className = 'api-key-status'; }, 5000);
}

// ─── Theme Management ─────────────────────────────────────────────────────────

/**
 * Applies a theme to the document root.
 * @param {'light'|'dark'|'system'} theme
 */
export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'system') {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
  } else {
    root.setAttribute('data-theme', theme);
  }
}

/**
 * Initializes theme from storage on app load.
 */
export function initTheme() {
  const stored = getTheme();
  applyTheme(stored);

  // Listen for system theme changes
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (getTheme() === 'system') applyTheme('system');
  });
}
