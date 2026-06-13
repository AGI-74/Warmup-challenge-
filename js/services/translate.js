/**
 * @module translate
 * @description Google Cloud Translation API wrapper.
 * Provides UI string translation, language detection, and caching.
 * Translated strings cached in sessionStorage to minimize API calls.
 */

'use strict';

import { getApiKeys, getLanguage, setLanguage, sessionGet, sessionSet } from '../utils/storage.js';

// ─── Supported Languages ──────────────────────────────────────────────────────

export const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', flag: '🇺🇸' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', flag: '🇮🇳' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', flag: '🇪🇸' },
  { code: 'fr', name: 'French', nativeName: 'Français', flag: '🇫🇷' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', flag: '🇩🇪' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', flag: '🇸🇦' },
  { code: 'zh', name: 'Chinese', nativeName: '中文', flag: '🇨🇳' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', flag: '🇧🇷' },
];

// ─── State ────────────────────────────────────────────────────────────────────

let _currentLang = 'en';
const _translationListeners = [];

// ─── Cache Helpers ────────────────────────────────────────────────────────────

const CACHE_KEY = 'translate_cache';

function _getCache() {
  return sessionGet(CACHE_KEY, {});
}

function _setCache(cache) {
  sessionSet(CACHE_KEY, cache);
}

function _makeCacheKey(text, targetLang) {
  return `${targetLang}:${text.slice(0, 50)}`;
}

// ─── Translation API ──────────────────────────────────────────────────────────

/**
 * Translates a string to the target language using Google Translate API.
 * Returns original string if translation fails or API key is missing.
 * @param {string} text - Text to translate
 * @param {string} targetLang - Target language code (e.g., 'hi', 'es')
 * @returns {Promise<string>} Translated text
 */
export async function translateText(text, targetLang) {
  if (!text || targetLang === 'en') return text;

  const cacheKey = _makeCacheKey(text, targetLang);
  const cache = _getCache();
  if (cache[cacheKey]) return cache[cacheKey];

  const keys = getApiKeys();
  if (!keys.translate) return text; // Graceful degradation

  try {
    const url = `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(keys.translate)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: text, target: targetLang, format: 'text' }),
    });

    if (!response.ok) return text;

    const data = await response.json();
    const translated = data?.data?.translations?.[0]?.translatedText ?? text;

    // Cache the result
    const updatedCache = _getCache();
    updatedCache[cacheKey] = translated;
    _setCache(updatedCache);

    return translated;
  } catch {
    return text; // Always fall back gracefully
  }
}

/**
 * Translates multiple strings in a single API call (batch translation).
 * @param {string[]} texts - Array of strings to translate
 * @param {string} targetLang - Target language code
 * @returns {Promise<string[]>} Array of translated strings (same order)
 */
export async function translateBatch(texts, targetLang) {
  if (!texts.length || targetLang === 'en') return texts;

  const keys = getApiKeys();
  if (!keys.translate) return texts;

  // Check cache for each item
  const cache = _getCache();
  const results = new Array(texts.length);
  const toTranslate = [];
  const toTranslateIndices = [];

  texts.forEach((text, i) => {
    const cacheKey = _makeCacheKey(text, targetLang);
    if (cache[cacheKey]) {
      results[i] = cache[cacheKey];
    } else {
      toTranslate.push(text);
      toTranslateIndices.push(i);
    }
  });

  if (toTranslate.length === 0) return results;

  try {
    const url = `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(keys.translate)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: toTranslate, target: targetLang, format: 'text' }),
    });

    if (!response.ok) {
      toTranslateIndices.forEach((i) => { results[i] = texts[i]; });
      return results;
    }

    const data = await response.json();
    const translations = data?.data?.translations ?? [];
    const updatedCache = _getCache();

    toTranslateIndices.forEach((origIdx, batchIdx) => {
      const translated = translations[batchIdx]?.translatedText ?? texts[origIdx];
      results[origIdx] = translated;
      updatedCache[_makeCacheKey(texts[origIdx], targetLang)] = translated;
    });

    _setCache(updatedCache);
  } catch {
    toTranslateIndices.forEach((i) => { results[i] = texts[i]; });
  }

  return results;
}

// ─── Language Management ──────────────────────────────────────────────────────

/**
 * Initializes the translation service and detects browser language.
 * Sets the active language from storage or browser preference.
 */
export function initTranslate() {
  const stored = getLanguage();
  if (stored && stored !== 'en') {
    _currentLang = stored;
  } else {
    // Auto-detect browser language
    const browserLang = navigator.language?.split('-')[0] ?? 'en';
    const supported = SUPPORTED_LANGUAGES.find(l => l.code === browserLang);
    _currentLang = supported ? browserLang : 'en';
  }
}

/**
 * Sets the active language and notifies all listeners.
 * @param {string} langCode - Language code
 */
export function setActiveLanguage(langCode) {
  const supported = SUPPORTED_LANGUAGES.find(l => l.code === langCode);
  if (!supported) return;
  _currentLang = langCode;
  setLanguage(langCode);
  _translationListeners.forEach(cb => cb(langCode));

  // Set document lang attribute for screen readers
  document.documentElement.lang = langCode;
  // Set RTL for Arabic
  document.documentElement.dir = langCode === 'ar' ? 'rtl' : 'ltr';
}

/**
 * Returns the currently active language code.
 * @returns {string}
 */
export function getActiveLanguage() {
  return _currentLang;
}

/**
 * Subscribes to language change events.
 * @param {function(string): void} callback
 * @returns {function(): void} Unsubscribe function
 */
export function onLanguageChange(callback) {
  _translationListeners.push(callback);
  return () => {
    const idx = _translationListeners.indexOf(callback);
    if (idx > -1) _translationListeners.splice(idx, 1);
  };
}

/**
 * Returns true if Translation API key is configured.
 * @returns {boolean}
 */
export function isTranslationAvailable() {
  return Boolean(getApiKeys().translate);
}
