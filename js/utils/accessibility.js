/**
 * @module accessibility
 * @description Accessibility helpers: focus trap, ARIA announcer,
 * keyboard navigation, and reduced-motion detection.
 * Implements WCAG 2.1 AA patterns.
 */

'use strict';

// ─── ARIA Live Region Announcer ───────────────────────────────────────────────

/** @type {HTMLElement|null} */
let _liveRegion = null;

/**
 * Initializes the ARIA live region for screen reader announcements.
 * Must be called once on app init.
 */
export function initAnnouncer() {
  _liveRegion = document.getElementById('aria-live');
  if (!_liveRegion) {
    _liveRegion = document.createElement('div');
    _liveRegion.id = 'aria-live';
    _liveRegion.setAttribute('aria-live', 'polite');
    _liveRegion.setAttribute('aria-atomic', 'true');
    _liveRegion.className = 'sr-only';
    document.body.appendChild(_liveRegion);
  }
}

/**
 * Announces a message to screen readers via the ARIA live region.
 * @param {string} message - Text to announce
 * @param {'polite'|'assertive'} [priority='polite'] - Announcement priority
 */
export function announce(message, priority = 'polite') {
  if (!_liveRegion) initAnnouncer();
  _liveRegion.setAttribute('aria-live', priority);
  // Clear then set — forces re-announcement of identical messages
  _liveRegion.textContent = '';
  requestAnimationFrame(() => {
    _liveRegion.textContent = message;
  });
}

// ─── Focus Trap ───────────────────────────────────────────────────────────────

const FOCUSABLE_SELECTORS = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(', ');

/**
 * Creates a focus trap within a container element.
 * Returns a cleanup function to remove the trap.
 * @param {HTMLElement} container - The modal or panel to trap focus within
 * @returns {{ activate: Function, deactivate: Function }}
 */
export function createFocusTrap(container) {
  let _isActive = false;
  let _previouslyFocused = null;

  function getFocusableElements() {
    return Array.from(container.querySelectorAll(FOCUSABLE_SELECTORS))
      .filter(el => !el.closest('[aria-hidden="true"]') && el.offsetParent !== null);
  }

  function handleKeydown(event) {
    if (!_isActive || event.key !== 'Tab') return;

    const focusable = getFocusableElements();
    if (focusable.length === 0) { event.preventDefault(); return; }

    const firstEl = focusable[0];
    const lastEl = focusable[focusable.length - 1];

    if (event.shiftKey) {
      if (document.activeElement === firstEl) {
        event.preventDefault();
        lastEl.focus();
      }
    } else {
      if (document.activeElement === lastEl) {
        event.preventDefault();
        firstEl.focus();
      }
    }
  }

  function handleEscapeKey(event) {
    if (event.key === 'Escape') {
      const closeBtn = container.querySelector('[data-modal-close]');
      if (closeBtn) closeBtn.click();
    }
  }

  return {
    activate() {
      _isActive = true;
      _previouslyFocused = document.activeElement;
      document.addEventListener('keydown', handleKeydown);
      document.addEventListener('keydown', handleEscapeKey);
      // Move focus into the trap
      const firstFocusable = getFocusableElements()[0];
      if (firstFocusable) {
        setTimeout(() => firstFocusable.focus(), 50);
      }
    },
    deactivate() {
      _isActive = false;
      document.removeEventListener('keydown', handleKeydown);
      document.removeEventListener('keydown', handleEscapeKey);
      // Restore focus to element that was focused before modal opened
      if (_previouslyFocused && typeof _previouslyFocused.focus === 'function') {
        _previouslyFocused.focus();
      }
    },
  };
}

// ─── Reduced Motion Detection ─────────────────────────────────────────────────

/**
 * Returns true if the user has requested reduced motion via OS settings.
 * Use this to disable animations for accessibility.
 * @returns {boolean}
 */
export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Subscribes to changes in the prefers-reduced-motion media query.
 * @param {function(boolean): void} callback
 * @returns {function(): void} Unsubscribe function
 */
export function onReducedMotionChange(callback) {
  const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
  const handler = (e) => callback(e.matches);
  mql.addEventListener('change', handler);
  return () => mql.removeEventListener('change', handler);
}

// ─── Keyboard Navigation ──────────────────────────────────────────────────────

/**
 * Adds roving tabindex to a group of elements (e.g., tab list, radio group).
 * Arrow keys move focus within the group; Enter/Space activate.
 * @param {HTMLElement} container - Parent element containing the group
 * @param {string} itemSelector - CSS selector for focusable items
 * @param {function(HTMLElement): void} [onActivate] - Callback on Enter/Space
 * @returns {function(): void} Cleanup function
 */
export function setupRovingTabindex(container, itemSelector, onActivate) {
  function getItems() {
    return Array.from(container.querySelectorAll(itemSelector));
  }

  function setActive(item) {
    getItems().forEach(el => {
      el.setAttribute('tabindex', el === item ? '0' : '-1');
    });
    item.focus();
  }

  function handleKeydown(event) {
    const items = getItems();
    const current = document.activeElement;
    const index = items.indexOf(current);
    if (index === -1) return;

    let next = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      next = items[(index + 1) % items.length];
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      next = items[(index - 1 + items.length) % items.length];
    } else if ((event.key === 'Enter' || event.key === ' ') && onActivate) {
      event.preventDefault();
      onActivate(current);
    }
    if (next) setActive(next);
  }

  container.addEventListener('keydown', handleKeydown);
  return () => container.removeEventListener('keydown', handleKeydown);
}

// ─── Skip Link ────────────────────────────────────────────────────────────────

/**
 * Ensures the skip-to-main-content link is functional.
 * Call once on init.
 */
export function initSkipLink() {
  const skipLink = document.getElementById('skip-link');
  const main = document.getElementById('main-content');
  if (!skipLink || !main) return;

  skipLink.addEventListener('click', (e) => {
    e.preventDefault();
    main.setAttribute('tabindex', '-1');
    main.focus();
    main.removeAttribute('tabindex');
  });
}
