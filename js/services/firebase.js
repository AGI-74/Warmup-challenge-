/**
 * @module firebase
 * @description Firebase SDK initialization, Google Auth, Firestore CRUD,
 * and Analytics integration. Uses Firebase v10 modular SDK via CDN.
 * All Firestore security rules enforce per-user data isolation.
 */

'use strict';

import { getApiKeys } from '../utils/storage.js';

// ─── State ────────────────────────────────────────────────────────────────────

/** @type {import('firebase/app').FirebaseApp|null} */
let _app = null;
/** @type {import('firebase/auth').Auth|null} */
let _auth = null;
/** @type {import('firebase/firestore').Firestore|null} */
let _db = null;
/** @type {import('firebase/analytics').Analytics|null} */
let _analytics = null;
/** @type {function[]} Auth state change listeners */
const _authListeners = [];

// ─── Initialization ───────────────────────────────────────────────────────────

/**
 * Lazily initializes Firebase using credentials stored in settings.
 * Safe to call multiple times — re-uses existing app instance.
 * @returns {Promise<boolean>} True if initialized successfully
 */
export async function initFirebase() {
  const keys = getApiKeys();
  const config = keys.firebase;

  if (!config?.apiKey || !config?.projectId) {
    console.info('[firebase] No Firebase config found. Cloud features disabled.');
    return false;
  }

  if (_app) return true; // Already initialized

  try {
    // Dynamic import of Firebase SDK from CDN (avoids bundler requirement)
    const { initializeApp, getApps, getApp } = await import(
      'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js'
    );
    const { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } = await import(
      'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js'
    );
    const { getFirestore, enableIndexedDbPersistence, doc, setDoc, getDoc, getDocs, collection, query, where, orderBy, limit, deleteDoc, serverTimestamp } = await import(
      'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js'
    );
    const { getAnalytics, isSupported } = await import(
      'https://www.gstatic.com/firebasejs/10.12.0/firebase-analytics.js'
    );

    // Initialize app (or get existing)
    _app = getApps().length > 0 ? getApp() : initializeApp(config);
    _auth = getAuth(_app);
    _db = getFirestore(_app);

    // Cache Firebase module functions for later use
    _firebaseModules = {
      GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged,
      doc, setDoc, getDoc, getDocs, collection, query, where, orderBy, limit, deleteDoc, serverTimestamp,
    };

    // Enable offline persistence
    try {
      await enableIndexedDbPersistence(_db);
    } catch (err) {
      if (err.code === 'failed-precondition') {
        console.warn('[firebase] Offline persistence unavailable (multiple tabs open).');
      } else if (err.code === 'unimplemented') {
        console.warn('[firebase] Offline persistence not supported in this browser.');
      }
    }

    // Initialize Analytics if supported
    const analyticsSupported = await isSupported();
    if (analyticsSupported) {
      _analytics = getAnalytics(_app);
    }

    // Set up auth state change observer
    _auth.onAuthStateChanged((user) => {
      _authListeners.forEach(cb => cb(user));
    });

    console.info('[firebase] Initialized successfully.');
    return true;
  } catch (err) {
    console.error('[firebase] Initialization failed:', err);
    _app = null;
    return false;
  }
}

/** @type {Object|null} Cached Firebase module functions */
let _firebaseModules = null;

// ─── Auth ─────────────────────────────────────────────────────────────────────

/**
 * Signs in the user with Google via popup.
 * @returns {Promise<Object>} Firebase User object
 * @throws {Error} If Firebase is not initialized or sign-in fails
 */
export async function signInWithGoogle() {
  if (!_auth || !_firebaseModules) throw new Error('FIREBASE_NOT_INITIALIZED');

  const { GoogleAuthProvider, signInWithPopup } = _firebaseModules;
  const provider = new GoogleAuthProvider();
  provider.addScope('profile');
  provider.addScope('email');

  const result = await signInWithPopup(_auth, provider);
  return result.user;
}

/**
 * Signs out the current user.
 * @returns {Promise<void>}
 */
export async function signOutUser() {
  if (!_auth || !_firebaseModules) return;
  await _firebaseModules.signOut(_auth);
}

/**
 * Returns the currently signed-in user, or null.
 * @returns {Object|null}
 */
export function getCurrentUser() {
  return _auth?.currentUser ?? null;
}

/**
 * Subscribes to auth state changes.
 * @param {function(Object|null): void} callback
 * @returns {function(): void} Unsubscribe function
 */
export function onAuthChange(callback) {
  _authListeners.push(callback);
  // Immediately call with current state
  callback(_auth?.currentUser ?? null);
  return () => {
    const idx = _authListeners.indexOf(callback);
    if (idx > -1) _authListeners.splice(idx, 1);
  };
}

// ─── Firestore CRUD ───────────────────────────────────────────────────────────

/**
 * Saves a meal plan to Firestore for the current user.
 * Each plan is stored under: users/{uid}/mealPlans/{planId}
 * @param {Object} mealPlan - Validated meal plan object
 * @param {string} [planId] - Optional custom ID (defaults to timestamp)
 * @returns {Promise<string>} The saved plan document ID
 */
export async function saveMealPlan(mealPlan, planId) {
  const user = getCurrentUser();
  if (!user || !_db || !_firebaseModules) throw new Error('NOT_AUTHENTICATED');

  const { doc, setDoc, serverTimestamp } = _firebaseModules;
  const id = planId ?? `plan_${Date.now()}`;
  const docRef = doc(_db, 'users', user.uid, 'mealPlans', id);

  await setDoc(docRef, {
    ...mealPlan,
    userId: user.uid, // Redundant but aids in security rule debugging
    savedAt: serverTimestamp(),
    version: 1,
  });

  return id;
}

/**
 * Loads a specific meal plan from Firestore.
 * @param {string} planId - Document ID
 * @returns {Promise<Object|null>} Meal plan data or null if not found
 */
export async function loadMealPlan(planId) {
  const user = getCurrentUser();
  if (!user || !_db || !_firebaseModules) return null;

  const { doc, getDoc } = _firebaseModules;
  const docRef = doc(_db, 'users', user.uid, 'mealPlans', planId);
  const snap = await getDoc(docRef);
  return snap.exists() ? snap.data() : null;
}

/**
 * Lists all saved meal plans for the current user (most recent first).
 * @param {number} [maxResults=10] - Maximum plans to return
 * @returns {Promise<Array<{id: string, data: Object}>>}
 */
export async function listMealPlans(maxResults = 10) {
  const user = getCurrentUser();
  if (!user || !_db || !_firebaseModules) return [];

  const { collection, query, orderBy, limit, getDocs } = _firebaseModules;
  const q = query(
    collection(_db, 'users', user.uid, 'mealPlans'),
    orderBy('savedAt', 'desc'),
    limit(maxResults),
  );

  const snapshot = await getDocs(q);
  return snapshot.docs.map(d => ({ id: d.id, data: d.data() }));
}

/**
 * Deletes a meal plan from Firestore.
 * @param {string} planId - Document ID to delete
 * @returns {Promise<void>}
 */
export async function deleteMealPlan(planId) {
  const user = getCurrentUser();
  if (!user || !_db || !_firebaseModules) return;

  const { doc, deleteDoc } = _firebaseModules;
  await deleteDoc(doc(_db, 'users', user.uid, 'mealPlans', planId));
}

/**
 * Saves user dietary profile to Firestore.
 * @param {Object} profile - Dietary profile object
 * @returns {Promise<void>}
 */
export async function saveUserProfile(profile) {
  const user = getCurrentUser();
  if (!user || !_db || !_firebaseModules) return;

  const { doc, setDoc, serverTimestamp } = _firebaseModules;
  await setDoc(doc(_db, 'users', user.uid, 'profile', 'dietary'), {
    ...profile,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

// ─── Analytics ────────────────────────────────────────────────────────────────

/**
 * Returns the Firebase Analytics instance (may be null).
 * @returns {Object|null}
 */
export function getFirebaseAnalytics() {
  return _analytics;
}

/**
 * Returns true if Firebase is currently initialized and ready.
 * @returns {boolean}
 */
export function isFirebaseReady() {
  return _app !== null && _db !== null;
}
