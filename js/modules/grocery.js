/**
 * @module grocery
 * @description Grocery list module.
 * Aggregates ingredients from all planned meals, groups by category,
 * supports check-off, print, and Web Share API sharing.
 */

'use strict';

import { getCheckedGroceries, setCheckedGroceries } from '../utils/storage.js';
import { escapeHTML } from '../utils/validator.js';
import { announce } from '../utils/accessibility.js';
import { trackGroceryExported, trackGroceryItemChecked } from '../services/analytics.js';

// ─── Category Config ──────────────────────────────────────────────────────────

const CATEGORY_ORDER = [
  'Produce', 'Meat & Seafood', 'Dairy & Eggs',
  'Bakery', 'Pantry', 'Frozen', 'Spices & Herbs',
  'Beverages', 'Snacks', 'Other',
];

const CATEGORY_ICONS = {
  'Produce': '🥦',
  'Meat & Seafood': '🥩',
  'Dairy & Eggs': '🥛',
  'Bakery': '🍞',
  'Pantry': '🫙',
  'Frozen': '🧊',
  'Spices & Herbs': '🌿',
  'Beverages': '🧃',
  'Snacks': '🍿',
  'Other': '📦',
};

// ─── State ────────────────────────────────────────────────────────────────────

let _groceryList = {}; // { category: [{ name, quantity, meals }] }

// ─── Init ─────────────────────────────────────────────────────────────────────

/**
 * Initializes the grocery module by listening for plan-generated events.
 */
export function initGrocery() {
  renderEmptyGroceryState();
  bindGroceryEvents();

  document.addEventListener('cookmate:plan-generated', (e) => {
    buildGroceryList(e.detail.plan);
    renderGroceryList();
  });
}

// ─── List Builder ─────────────────────────────────────────────────────────────

/**
 * Extracts and aggregates all ingredients from a meal plan.
 * Merges duplicate ingredients (by name, case-insensitive).
 * @param {Object} plan - Validated meal plan object
 */
function buildGroceryList(plan) {
  const merged = {}; // key: name.toLowerCase() → { name, category, quantities[], meals[] }

  plan.plan.forEach(day => {
    Object.entries(day.meals).forEach(([mealType, meal]) => {
      meal.ingredients?.forEach(ing => {
        const key = ing.name.toLowerCase().trim();
        if (merged[key]) {
          // Accumulate quantities (we track all occurrences)
          merged[key].quantities.push(ing.quantity);
          if (!merged[key].meals.includes(mealType)) merged[key].meals.push(mealType);
        } else {
          merged[key] = {
            name: ing.name,
            category: normalizeCategory(ing.category),
            quantities: [ing.quantity],
            meals: [mealType],
          };
        }
      });
    });
  });

  // Group by category
  _groceryList = {};
  Object.values(merged).forEach(item => {
    const cat = item.category;
    if (!_groceryList[cat]) _groceryList[cat] = [];
    _groceryList[cat].push({
      id: `grocery-${item.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
      name: item.name,
      quantities: item.quantities,
      meals: item.meals,
    });
  });

  // Sort items within each category alphabetically
  Object.keys(_groceryList).forEach(cat => {
    _groceryList[cat].sort((a, b) => a.name.localeCompare(b.name));
  });
}

/**
 * Normalizes a category string to a known category, defaulting to 'Other'.
 * @param {string} category
 * @returns {string}
 */
function normalizeCategory(category) {
  if (!category) return 'Other';
  const normalized = category.trim();
  return CATEGORY_ORDER.includes(normalized) ? normalized : 'Other';
}

// ─── Rendering ────────────────────────────────────────────────────────────────

function renderEmptyGroceryState() {
  const container = document.getElementById('grocery-content');
  if (!container) return;
  container.innerHTML = `
    <div class="empty-state">
      <div class="empty-state__icon">🛒</div>
      <h2 class="empty-state__title">No Grocery List Yet</h2>
      <p class="empty-state__desc">Generate a meal plan first, then your grocery list will appear here automatically.</p>
      <button class="btn btn--primary" id="btn-go-to-planner">
        ✨ Create Meal Plan
      </button>
    </div>
  `;
  document.getElementById('btn-go-to-planner')?.addEventListener('click', () => {
    document.getElementById('nav-planner')?.click();
  });
}

/**
 * Renders the complete grocery list view.
 */
function renderGroceryList() {
  const container = document.getElementById('grocery-content');
  if (!container) return;

  const checked = getCheckedGroceries();
  const totalItems = Object.values(_groceryList).reduce((sum, items) => sum + items.length, 0);
  const checkedCount = checked.length;

  container.innerHTML = `
    <div class="grocery-header">
      <div class="grocery-header__left">
        <h1 class="page-title">🛒 Grocery List</h1>
        <div class="grocery-progress-summary" aria-label="Shopping progress">
          <div class="grocery-progress-bar-container">
            <div class="grocery-progress-bar">
              <div class="grocery-progress-fill" style="width: ${totalItems ? Math.round((checkedCount / totalItems) * 100) : 0}%"></div>
            </div>
          </div>
          <span id="grocery-progress-text" class="grocery-progress-text">
            ${checkedCount} of ${totalItems} items
          </span>
        </div>
      </div>
      <div class="grocery-header__actions" role="group" aria-label="Grocery list actions">
        <button id="btn-print-grocery" class="btn btn--sm btn--ghost" aria-label="Print grocery list">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
          Print
        </button>
        <button id="btn-share-grocery" class="btn btn--sm btn--ghost" aria-label="Share grocery list">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
          Share
        </button>
        <button id="btn-find-stores" class="btn btn--sm btn--primary" aria-label="Find nearby grocery stores">
          📍 Find Stores
        </button>
        <button id="btn-uncheck-all" class="btn btn--sm btn--ghost btn--danger" aria-label="Uncheck all grocery items">
          Reset
        </button>
      </div>
    </div>

    <div class="grocery-categories" id="grocery-categories-list">
      ${CATEGORY_ORDER
        .filter(cat => _groceryList[cat]?.length)
        .map(cat => renderCategory(cat, _groceryList[cat], checked))
        .join('')}
    </div>
  `;

  bindGroceryListEvents();
}

/**
 * Renders a single grocery category section.
 * @param {string} category - Category name
 * @param {Array} items - List of grocery items
 * @param {string[]} checked - Array of checked item IDs
 * @returns {string} HTML string
 */
function renderCategory(category, items, checked) {
  const icon = CATEGORY_ICONS[category] ?? '📦';
  const checkedInCategory = items.filter(item => checked.includes(item.id)).length;

  return `
    <section class="grocery-category" aria-labelledby="cat-${category.replace(/\s+/g, '-').toLowerCase()}">
      <div class="grocery-category__header">
        <h2 class="grocery-category__title" id="cat-${category.replace(/\s+/g, '-').toLowerCase()}">
          <span aria-hidden="true">${icon}</span>
          ${escapeHTML(category)}
        </h2>
        <span class="grocery-category__count">
          ${checkedInCategory}/${items.length}
        </span>
      </div>
      <ul class="grocery-items" role="list">
        ${items.map(item => renderGroceryItem(item, checked.includes(item.id))).join('')}
      </ul>
    </section>
  `;
}

/**
 * Renders a single grocery item.
 * @param {Object} item - Grocery item
 * @param {boolean} isChecked - Whether item is checked
 * @returns {string} HTML string
 */
function renderGroceryItem(item, isChecked) {
  const quantityDisplay = [...new Set(item.quantities)].join(' + ');
  const mealBadges = item.meals.map(m =>
    `<span class="meal-source-badge meal-source-badge--${m}">${m.charAt(0).toUpperCase() + m.slice(1)}</span>`
  ).join('');

  return `
    <li class="grocery-item ${isChecked ? 'grocery-item--checked' : ''}">
      <label class="grocery-item__label" for="${item.id}">
        <input type="checkbox" id="${item.id}" class="grocery-checkbox" data-item-id="${item.id}" ${isChecked ? 'checked' : ''}
          aria-label="${escapeHTML(item.name)}, ${escapeHTML(quantityDisplay)}">
        <span class="grocery-checkmark" aria-hidden="true"></span>
        <div class="grocery-item__content">
          <span class="grocery-item__name">${escapeHTML(item.name)}</span>
          <div class="grocery-item__meta">
            <span class="grocery-item__qty">${escapeHTML(quantityDisplay)}</span>
            <div class="meal-sources" aria-label="Used in">${mealBadges}</div>
          </div>
        </div>
      </label>
    </li>
  `;
}

// ─── Event Binding ────────────────────────────────────────────────────────────

function bindGroceryEvents() {
  // Re-bind when grocery list is re-rendered
}

function bindGroceryListEvents() {
  // Checkbox change
  document.getElementById('grocery-categories-list')?.addEventListener('change', (e) => {
    if (!e.target.classList.contains('grocery-checkbox')) return;
    const itemId = e.target.getAttribute('data-item-id');
    const current = getCheckedGroceries();
    const updated = e.target.checked
      ? [...new Set([...current, itemId])]
      : current.filter(id => id !== itemId);
    setCheckedGroceries(updated);
    e.target.closest('.grocery-item')?.classList.toggle('grocery-item--checked', e.target.checked);
    updateGroceryProgress(updated);
    if (e.target.checked) trackGroceryItemChecked();
  });

  // Print
  document.getElementById('btn-print-grocery')?.addEventListener('click', printGroceryList);

  // Share
  document.getElementById('btn-share-grocery')?.addEventListener('click', shareGroceryList);

  // Find stores
  document.getElementById('btn-find-stores')?.addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent('cookmate:find-stores'));
  });

  // Uncheck all
  document.getElementById('btn-uncheck-all')?.addEventListener('click', () => {
    setCheckedGroceries([]);
    document.querySelectorAll('.grocery-checkbox').forEach(cb => { cb.checked = false; });
    document.querySelectorAll('.grocery-item').forEach(el => el.classList.remove('grocery-item--checked'));
    updateGroceryProgress([]);
    announce('All items unchecked.', 'polite');
  });
}

// ─── Progress ─────────────────────────────────────────────────────────────────

function updateGroceryProgress(checked) {
  const totalItems = Object.values(_groceryList).reduce((sum, items) => sum + items.length, 0);
  const pct = totalItems ? Math.round((checked.length / totalItems) * 100) : 0;
  const fill = document.querySelector('.grocery-progress-fill');
  const text = document.getElementById('grocery-progress-text');
  if (fill) fill.style.width = `${pct}%`;
  if (text) text.textContent = `${checked.length} of ${totalItems} items`;
}

// ─── Print ────────────────────────────────────────────────────────────────────

function printGroceryList() {
  const printContent = buildPrintableList();
  const printWindow = window.open('', '_blank', 'width=800,height=600');
  if (!printWindow) return;

  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>CookMate AI — Grocery List</title>
      <style>
        body { font-family: Georgia, serif; max-width: 600px; margin: 40px auto; color: #1a1a1a; }
        h1 { font-size: 24px; border-bottom: 2px solid #4ADE80; padding-bottom: 8px; }
        h2 { font-size: 16px; margin-top: 24px; color: #16A34A; }
        ul { list-style: none; padding: 0; }
        li { padding: 6px 0; border-bottom: 1px solid #eee; display: flex; align-items: center; gap: 8px; }
        li::before { content: '□'; font-size: 16px; color: #aaa; }
        .qty { color: #666; font-size: 13px; }
        .footer { margin-top: 40px; font-size: 12px; color: #999; }
        @media print { body { margin: 20px; } }
      </style>
    </head>
    <body>
      ${printContent}
    </body>
    </html>
  `);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
  trackGroceryExported({ method: 'print' });
}

function buildPrintableList() {
  let html = `<h1>🛒 Grocery List</h1><p>Generated by CookMate AI on ${new Date().toLocaleDateString()}</p>`;
  CATEGORY_ORDER.filter(cat => _groceryList[cat]?.length).forEach(cat => {
    html += `<h2>${CATEGORY_ICONS[cat] ?? ''} ${cat}</h2><ul>`;
    _groceryList[cat].forEach(item => {
      const qty = [...new Set(item.quantities)].join(' + ');
      html += `<li>${item.name} <span class="qty">${qty}</span></li>`;
    });
    html += '</ul>';
  });
  html += `<div class="footer">Generated by CookMate AI</div>`;
  return html;
}

// ─── Share ────────────────────────────────────────────────────────────────────

async function shareGroceryList() {
  const text = buildShareableText();

  if (navigator.share) {
    try {
      await navigator.share({ title: 'My Grocery List from CookMate AI', text });
      trackGroceryExported({ method: 'share' });
      announce('Grocery list shared.', 'polite');
    } catch (err) {
      if (err.name !== 'AbortError') copyToClipboard(text);
    }
  } else {
    copyToClipboard(text);
  }
}

function buildShareableText() {
  let text = '🛒 My Grocery List (CookMate AI)\n\n';
  CATEGORY_ORDER.filter(cat => _groceryList[cat]?.length).forEach(cat => {
    text += `${CATEGORY_ICONS[cat] ?? ''} ${cat.toUpperCase()}\n`;
    _groceryList[cat].forEach(item => {
      const qty = [...new Set(item.quantities)].join(' + ');
      text += `• ${item.name} – ${qty}\n`;
    });
    text += '\n';
  });
  return text.trim();
}

function copyToClipboard(text) {
  navigator.clipboard.writeText(text).then(() => {
    showToast('📋 Grocery list copied to clipboard!', 'success');
    trackGroceryExported({ method: 'copy' });
  }).catch(() => {
    showToast('Could not copy to clipboard.', 'error');
  });
}

function showToast(msg, type = 'success') {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.className = `toast toast--${type} show`;
  setTimeout(() => toast.classList.remove('show'), 4000);
}
