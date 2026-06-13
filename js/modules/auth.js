/**
 * @module auth
 * @description Google Sign-In / Sign-Out UI module.
 * Manages user authentication state and updates the header UI.
 */

'use strict';

import { initFirebase, signInWithGoogle, signOutUser, onAuthChange, getCurrentUser } from '../services/firebase.js';
import { trackSignIn, trackSignOut } from '../services/analytics.js';
import { announce } from '../utils/accessibility.js';
import { escapeHTML } from '../utils/validator.js';

// ─── Auth Module ──────────────────────────────────────────────────────────────

/** @type {function[]} Listeners for auth state changes within the app */
const _appAuthListeners = [];

/**
 * Initializes the auth module: loads Firebase and binds UI events.
 * @returns {Promise<void>}
 */
export async function initAuth() {
  const initialized = await initFirebase();

  const signInBtn = document.getElementById('btn-sign-in');
  const signOutBtn = document.getElementById('btn-sign-out');
  const authContainer = document.getElementById('auth-container');

  if (!signInBtn || !authContainer) return;

  signInBtn.addEventListener('click', handleSignIn);
  signOutBtn?.addEventListener('click', handleSignOut);

  if (initialized) {
    onAuthChange(updateAuthUI);
  } else {
    // Firebase not configured — hide auth UI elements
    authContainer.style.display = 'none';
    document.querySelectorAll('[data-requires-auth]').forEach(el => {
      el.style.display = 'none';
    });
  }
}

// ─── Handlers ─────────────────────────────────────────────────────────────────

async function handleSignIn() {
  const signInBtn = document.getElementById('btn-sign-in');
  try {
    signInBtn.disabled = true;
    signInBtn.textContent = 'Signing in...';
    const user = await signInWithGoogle();
    trackSignIn();
    announce(`Signed in as ${user.displayName}`, 'polite');
  } catch (err) {
    console.error('[auth] Sign-in failed:', err);
    if (err.code !== 'auth/popup-closed-by-user') {
      showAuthError('Sign-in failed. Please try again.');
    }
  } finally {
    const btn = document.getElementById('btn-sign-in');
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Sign in with Google';
    }
  }
}

async function handleSignOut() {
  try {
    await signOutUser();
    trackSignOut();
    announce('Signed out successfully.', 'polite');
  } catch (err) {
    console.error('[auth] Sign-out failed:', err);
  }
}

// ─── UI Update ────────────────────────────────────────────────────────────────

/**
 * Updates the header auth UI based on user state.
 * @param {Object|null} user - Firebase User object or null
 */
function updateAuthUI(user) {
  const signInBtn = document.getElementById('btn-sign-in');
  const signOutBtn = document.getElementById('btn-sign-out');
  const userAvatar = document.getElementById('user-avatar');
  const userName = document.getElementById('user-name');
  const saveBtn = document.getElementById('btn-save-plan');
  const loadedPlans = document.getElementById('saved-plans-section');

  if (user) {
    // Signed in state
    signInBtn?.setAttribute('hidden', '');
    signOutBtn?.removeAttribute('hidden');

    if (userAvatar) {
      if (user.photoURL) {
        userAvatar.innerHTML = `<img src="${escapeHTML(user.photoURL)}" alt="${escapeHTML(user.displayName ?? 'User')}" width="32" height="32" referrerpolicy="no-referrer">`;
      } else {
        const initial = (user.displayName?.[0] ?? user.email?.[0] ?? '?').toUpperCase();
        userAvatar.innerHTML = `<span class="avatar-initial" aria-hidden="true">${escapeHTML(initial)}</span>`;
      }
      userAvatar.removeAttribute('hidden');
    }

    if (userName) {
      userName.textContent = user.displayName ?? user.email ?? 'User';
      userName.removeAttribute('hidden');
    }

    saveBtn?.removeAttribute('hidden');
    loadedPlans?.removeAttribute('hidden');

    // Show cloud-dependent elements
    document.querySelectorAll('[data-requires-auth]').forEach(el => {
      el.removeAttribute('hidden');
    });
  } else {
    // Signed out state
    signInBtn?.removeAttribute('hidden');
    signOutBtn?.setAttribute('hidden', '');
    userAvatar?.setAttribute('hidden', '');
    userName?.setAttribute('hidden', '');
    saveBtn?.setAttribute('hidden', '');
    loadedPlans?.setAttribute('hidden', '');

    // Hide cloud-dependent elements
    document.querySelectorAll('[data-requires-auth]').forEach(el => {
      el.setAttribute('hidden', '');
    });
  }

  // Notify app-level listeners
  _appAuthListeners.forEach(cb => cb(user));
}

// ─── Error Display ────────────────────────────────────────────────────────────

function showAuthError(message) {
  const toast = document.getElementById('toast');
  if (toast) {
    toast.textContent = message;
    toast.className = 'toast toast--error show';
    setTimeout(() => toast.classList.remove('show'), 4000);
  }
}

// ─── Public Helpers ───────────────────────────────────────────────────────────

/**
 * Subscribe to auth state changes at the app level.
 * @param {function(Object|null): void} callback
 * @returns {function(): void} Unsubscribe
 */
export function onAppAuthChange(callback) {
  _appAuthListeners.push(callback);
  callback(getCurrentUser());
  return () => {
    const i = _appAuthListeners.indexOf(callback);
    if (i > -1) _appAuthListeners.splice(i, 1);
  };
}

/**
 * Returns true if a user is currently signed in.
 * @returns {boolean}
 */
export function isSignedIn() {
  return getCurrentUser() !== null;
}
