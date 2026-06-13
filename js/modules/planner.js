/**
 * @module planner
 * @description Multi-day meal planner UI module.
 * Handles the planning form, Gemini API calls, and rendering
 * of the generated meal plan with interactive cooking to-do checklists.
 */

'use strict';

import { generateMealPlan, getGeminiErrorMessage } from '../services/gemini.js';
import { saveMealPlan } from '../services/firebase.js';
import { getDietaryProfile, getBudgetPrefs, setMealPlanCache, getMealPlanCache, getCheckedTodos, setCheckedTodos } from '../utils/storage.js';
import { validatePlannerForm, escapeHTML } from '../utils/validator.js';
import { announce } from '../utils/accessibility.js';
import { trackPlanGenerated, trackPlanSaved, trackTodoChecked } from '../services/analytics.js';
import { isSignedIn } from './auth.js';

// ─── State ────────────────────────────────────────────────────────────────────

let _currentPlan = null;

// ─── Init ─────────────────────────────────────────────────────────────────────

/**
 * Initializes the planner view.
 */
export function initPlanner() {
  renderPlannerForm();
  bindPlannerEvents();

  // Restore cached plan if available
  const cached = getMealPlanCache();
  if (cached) {
    _currentPlan = cached;
    renderMealPlan(cached);
  }
}

// ─── Form Rendering ───────────────────────────────────────────────────────────

function renderPlannerForm() {
  const container = document.getElementById('planner-form-container');
  if (!container) return;

  const profile = getDietaryProfile();
  const budgetPrefs = getBudgetPrefs();
  const today = new Date().toISOString().split('T')[0];
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];

  const currencies = [
    { code: 'USD', symbol: '$', label: 'USD - US Dollar' },
    { code: 'EUR', symbol: '€', label: 'EUR - Euro' },
    { code: 'GBP', symbol: '£', label: 'GBP - British Pound' },
    { code: 'INR', symbol: '₹', label: 'INR - Indian Rupee' },
    { code: 'AUD', symbol: 'A$', label: 'AUD - Australian Dollar' },
    { code: 'CAD', symbol: 'C$', label: 'CAD - Canadian Dollar' },
    { code: 'JPY', symbol: '¥', label: 'JPY - Japanese Yen' },
  ];

  container.innerHTML = `
    <form id="planner-form" novalidate aria-label="Meal planning form">
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label" for="start-date">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            Start Date
          </label>
          <input type="date" id="start-date" name="startDate" class="form-input" value="${today}" min="${today}" aria-required="true" aria-describedby="start-date-err">
          <span id="start-date-err" class="form-error" role="alert" aria-live="polite"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="end-date">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            End Date <span class="form-label__badge">Max 7 days</span>
          </label>
          <input type="date" id="end-date" name="endDate" class="form-input" value="${tomorrow}" min="${today}" aria-required="true" aria-describedby="end-date-err">
          <span id="end-date-err" class="form-error" role="alert" aria-live="polite"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="people-count">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>
            Serving Size
          </label>
          <input type="number" id="people-count" name="people" class="form-input" min="1" max="20" value="${profile.servings ?? 2}" aria-required="true" aria-describedby="people-err">
          <span id="people-err" class="form-error" role="alert" aria-live="polite"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="budget-input">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>
            Budget
          </label>
          <div class="budget-input-wrap">
            <select id="currency-select" class="form-select form-select--prefix" aria-label="Currency">
              ${currencies.map(c => `<option value="${c.code}" ${budgetPrefs.currency === c.code ? 'selected' : ''}>${c.symbol} ${c.code}</option>`).join('')}
            </select>
            <input type="number" id="budget-input" name="budget" class="form-input form-input--with-prefix" min="1" max="100000" step="0.01" value="${budgetPrefs.budget ?? 100}" aria-required="true" aria-describedby="budget-err" placeholder="Total budget">
          </div>
          <span id="budget-err" class="form-error" role="alert" aria-live="polite"></span>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label" for="context-input">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="17" y1="10" x2="3" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="17" y1="18" x2="3" y2="18"/></svg>
          Tell AI about your day <span class="form-label__optional">(optional)</span>
        </label>
        <textarea id="context-input" name="context" class="form-input form-textarea" rows="3"
          placeholder="e.g. 'Busy weekday with 2 picky kids, want quick meals under 30 minutes. I have rice and pasta at home already.'"
          maxlength="1000" aria-describedby="context-hint context-count"></textarea>
        <div class="form-meta">
          <span id="context-hint" class="form-hint">The more context you give, the better your plan will be!</span>
          <span id="context-count" class="form-count" aria-live="polite">0 / 1000</span>
        </div>
      </div>

      <!-- Dietary quick summary -->
      <div class="profile-summary" id="profile-summary-bar">
        <span class="profile-summary__label">Your profile:</span>
        <span id="profile-diet-badge" class="badge">${escapeHTML(profile.dietType ?? 'omnivore')}</span>
        ${profile.allergies?.length ? `<span class="badge badge--warn">⚠️ ${profile.allergies.slice(0,3).map(escapeHTML).join(', ')}${profile.allergies.length > 3 ? ` +${profile.allergies.length - 3}` : ''}</span>` : ''}
        <button type="button" class="btn-link" id="btn-edit-profile" aria-label="Edit dietary profile in settings">Edit profile →</button>
      </div>

      <div class="form-actions">
        <button type="submit" id="btn-generate" class="btn btn--primary btn--lg">
          <svg class="btn-icon-spin" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg>
          <span id="btn-generate-text">✨ Generate Meal Plan</span>
        </button>
        <button type="button" id="btn-clear-plan" class="btn btn--ghost" ${!getMealPlanCache() ? 'hidden' : ''} aria-label="Clear current meal plan">
          Clear Plan
        </button>
      </div>
    </form>
  `;
}

// ─── Event Binding ────────────────────────────────────────────────────────────

function bindPlannerEvents() {
  document.getElementById('planner-form')?.addEventListener('submit', handleGenerate);

  document.getElementById('context-input')?.addEventListener('input', (e) => {
    const count = document.getElementById('context-count');
    if (count) count.textContent = `${e.target.value.length} / 1000`;
  });

  document.getElementById('btn-clear-plan')?.addEventListener('click', clearPlan);
  document.getElementById('btn-edit-profile')?.addEventListener('click', () => {
    document.getElementById('nav-settings')?.click();
  });

  // Save button (cloud sync)
  document.getElementById('btn-save-plan')?.addEventListener('click', handleSavePlan);
}

// ─── Generation ───────────────────────────────────────────────────────────────

async function handleGenerate(e) {
  e.preventDefault();

  const formData = {
    startDate: document.getElementById('start-date')?.value ?? '',
    endDate: document.getElementById('end-date')?.value ?? '',
    people: parseInt(document.getElementById('people-count')?.value ?? '2', 10),
    budget: parseFloat(document.getElementById('budget-input')?.value ?? '100'),
    currency: document.getElementById('currency-select')?.value ?? 'USD',
    context: document.getElementById('context-input')?.value ?? '',
  };

  // Validate
  const { valid, errors } = validatePlannerForm(formData);
  clearFormErrors();
  if (!valid) {
    displayFormErrors(errors);
    announce('Please fix the form errors before generating.', 'assertive');
    return;
  }

  const profile = getDietaryProfile();
  const start = new Date(formData.startDate);
  const end = new Date(formData.endDate);
  const numDays = Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1;

  const params = {
    ...formData,
    numDays,
    dietType: profile.dietType ?? 'omnivore',
    allergies: profile.allergies ?? [],
    cuisines: profile.cuisines ?? [],
    macroTracking: profile.macroTracking ?? false,
    dailyCalories: profile.dailyCalories ?? 2000,
  };

  setGenerateLoading(true);
  showProgressOverlay('Initializing your meal plan...');

  try {
    const plan = await generateMealPlan(params, (msg) => updateProgressMessage(msg));

    _currentPlan = plan;
    setMealPlanCache(plan);

    // Update budget module
    document.dispatchEvent(new CustomEvent('cookmate:plan-generated', { detail: { plan, currency: formData.currency, budget: formData.budget } }));

    renderMealPlan(plan);
    document.getElementById('btn-clear-plan')?.removeAttribute('hidden');
    document.getElementById('btn-save-plan')?.removeAttribute('hidden');

    trackPlanGenerated({ numDays, dietType: profile.dietType, currency: formData.currency });
    announce(`Meal plan generated! ${numDays} days planned.`, 'polite');

    // Smooth scroll to results
    document.getElementById('plan-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    const msg = getGeminiErrorMessage(err);
    showToast(msg, 'error');
    announce(msg, 'assertive');
  } finally {
    setGenerateLoading(false);
    hideProgressOverlay();
  }
}

// ─── Plan Rendering ───────────────────────────────────────────────────────────

/**
 * Renders the full meal plan in the planner view.
 * @param {Object} plan - Validated meal plan object
 */
export function renderMealPlan(plan) {
  const container = document.getElementById('plan-results');
  if (!container) return;

  const checkedTodos = getCheckedTodos();

  container.innerHTML = `
    <div class="plan-header">
      <h2 class="plan-title">Your Meal Plan</h2>
      <div class="plan-meta">
        <span class="plan-days-badge">${plan.plan.length} Day${plan.plan.length > 1 ? 's' : ''}</span>
        <span class="budget-badge ${plan.budgetFeasibility === 'within_budget' ? 'budget-badge--ok' : 'budget-badge--over'}">
          ${plan.budgetFeasibility === 'within_budget' ? '✅' : '⚠️'} ${escapeHTML(plan.budgetMessage ?? '')}
        </span>
      </div>
      <div class="plan-actions" role="group" aria-label="Plan actions">
        <button id="btn-save-plan" class="btn btn--sm btn--primary" ${!isSignedIn() ? 'hidden' : ''} aria-label="Save plan to cloud">
          ☁️ Save to Cloud
        </button>
        <button id="btn-export-calendar" class="btn btn--sm btn--ghost" aria-label="Export to Google Calendar">
          📅 Add to Calendar
        </button>
      </div>
    </div>

    ${plan.weeklyNutritionSummary ? `
      <div class="nutrition-summary-bar" role="region" aria-label="Weekly nutrition summary">
        <span class="nutrition-item">🔥 ${plan.weeklyNutritionSummary.avgDailyCalories} cal/day</span>
        <span class="nutrition-item">💪 ${plan.weeklyNutritionSummary.avgDailyProtein}g protein</span>
        <span class="nutrition-item">🌾 ${plan.weeklyNutritionSummary.avgDailyCarbs}g carbs</span>
        <span class="nutrition-item">🥑 ${plan.weeklyNutritionSummary.avgDailyFat}g fat</span>
      </div>
    ` : ''}

    <div class="days-tabs" role="tablist" aria-label="Days of meal plan" id="days-tablist">
      ${plan.plan.map((day, i) => `
        <button class="day-tab ${i === 0 ? 'active' : ''}" role="tab" id="tab-day-${i}"
          aria-selected="${i === 0}" aria-controls="panel-day-${i}" data-day-index="${i}">
          <span class="day-tab__name">${escapeHTML(day.day)}</span>
          <span class="day-tab__date">${formatDate(day.date)}</span>
        </button>
      `).join('')}
    </div>

    ${plan.plan.map((day, i) => `
      <div class="day-panel ${i === 0 ? 'active' : ''}" id="panel-day-${i}" role="tabpanel" aria-labelledby="tab-day-${i}" ${i !== 0 ? 'hidden' : ''}>
        <div class="meals-grid">
          ${['breakfast', 'lunch', 'dinner'].map(mealType => renderMealCard(day, mealType, checkedTodos)).join('')}
        </div>
      </div>
    `).join('')}
  `;

  bindPlanInteractions(plan);
}

/**
 * Renders a single meal card.
 * @param {Object} day - Day object
 * @param {string} mealType - 'breakfast'|'lunch'|'dinner'
 * @param {string[]} checkedTodos - Array of checked todo IDs
 * @returns {string} HTML string
 */
function renderMealCard(day, mealType, checkedTodos) {
  const meal = day.meals[mealType];
  if (!meal) return '';

  const MEAL_ICONS = { breakfast: '🌅', lunch: '☀️', dinner: '🌙' };
  const icon = MEAL_ICONS[mealType];

  return `
    <article class="meal-card meal-card--${mealType}" aria-label="${escapeHTML(mealType)} on ${escapeHTML(day.day)}">
      <div class="meal-card__header">
        <div class="meal-card__type">
          <span class="meal-icon" aria-hidden="true">${icon}</span>
          <span class="meal-type-label">${mealType.charAt(0).toUpperCase() + mealType.slice(1)}</span>
        </div>
        <div class="meal-card__meta">
          <span class="meal-meta-item" title="Cooking time">⏱️ ${(meal.prepTime ?? 0) + (meal.cookingTime ?? 0)} min</span>
          <span class="meal-meta-item meal-difficulty meal-difficulty--${(meal.difficulty ?? 'medium').toLowerCase()}">${escapeHTML(meal.difficulty ?? 'Medium')}</span>
        </div>
      </div>

      <div class="meal-card__body">
        <div class="meal-card__emoji-name">
          <span class="meal-emoji" aria-hidden="true">${meal.emoji ?? '🍽️'}</span>
          <h3 class="meal-name">${escapeHTML(meal.name)}</h3>
        </div>
        <p class="meal-description">${escapeHTML(meal.description ?? '')}</p>

        ${meal.tags?.length ? `
          <div class="meal-tags" aria-label="Meal tags">
            ${meal.tags.slice(0, 4).map(tag => `<span class="meal-tag">${escapeHTML(tag)}</span>`).join('')}
          </div>
        ` : ''}

        ${meal.nutrition ? `
          <div class="meal-nutrition" role="region" aria-label="Nutrition info">
            <span class="nutrition-pill">🔥 ${meal.nutrition.calories} cal</span>
            <span class="nutrition-pill">P ${meal.nutrition.protein}g</span>
            <span class="nutrition-pill">C ${meal.nutrition.carbs}g</span>
            <span class="nutrition-pill">F ${meal.nutrition.fat}g</span>
          </div>
        ` : ''}

        <div class="meal-cost">
          <span class="cost-label">Est. cost:</span>
          <span class="cost-value">$${(meal.estimatedCost ?? 0).toFixed(2)}</span>
        </div>
      </div>

      <div class="meal-card__todos">
        <h4 class="todos-heading">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>
          Cooking Steps
        </h4>
        <ol class="todo-list" aria-label="Cooking steps for ${escapeHTML(meal.name)}">
          ${(meal.todos ?? []).map((todo, idx) => {
            const todoId = `todo-${day.date}-${mealType}-${idx}`;
            const isChecked = checkedTodos.includes(todoId);
            return `
              <li class="todo-item ${isChecked ? 'todo-item--done' : ''}">
                <label class="todo-label" for="${todoId}">
                  <input type="checkbox" id="${todoId}" class="todo-checkbox" data-todo-id="${todoId}" data-meal-type="${mealType}" ${isChecked ? 'checked' : ''} aria-label="Step ${idx + 1}: ${escapeHTML(todo)}">
                  <span class="todo-checkmark" aria-hidden="true"></span>
                  <span class="todo-text">${escapeHTML(todo)}</span>
                </label>
              </li>
            `;
          }).join('')}
        </ol>
        <div class="todo-progress">
          <div class="todo-progress-bar" data-meal="${day.date}-${mealType}" aria-hidden="true">
            <div class="todo-progress-fill" style="width: ${getProgressPercent(meal.todos, checkedTodos, day.date, mealType)}%"></div>
          </div>
          <span class="todo-progress-text" data-progress-text="${day.date}-${mealType}">
            ${getCheckedCount(meal.todos, checkedTodos, day.date, mealType)} / ${meal.todos?.length ?? 0} steps done
          </span>
        </div>
      </div>

      <div class="meal-card__actions">
        <button class="btn btn--sm btn--ghost btn-substitutions" data-date="${day.date}" data-meal-type="${mealType}" aria-label="View substitutions for ${escapeHTML(meal.name)}">
          🔄 Substitutions
        </button>
        <button class="btn btn--sm btn--ghost btn-view-ingredients" data-date="${day.date}" data-meal-type="${mealType}" aria-expanded="false" aria-label="View ingredients for ${escapeHTML(meal.name)}">
          🛒 Ingredients (${meal.ingredients?.length ?? 0})
        </button>
      </div>

      <div class="meal-ingredients-panel hidden" id="ingredients-${day.date}-${mealType}" aria-label="Ingredients list">
        <ul class="ingredients-list">
          ${(meal.ingredients ?? []).map(ing => `
            <li class="ingredient-item">
              <span class="ingredient-qty">${escapeHTML(ing.quantity)}</span>
              <span class="ingredient-name">${escapeHTML(ing.name)}</span>
              <span class="ingredient-category">${escapeHTML(ing.category ?? '')}</span>
            </li>
          `).join('')}
        </ul>
      </div>
    </article>
  `;
}

// ─── Plan Interactions ────────────────────────────────────────────────────────

function bindPlanInteractions(plan) {
  // Day tab navigation
  document.querySelectorAll('.day-tab').forEach(tab => {
    tab.addEventListener('click', () => switchDay(tab));
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); switchDay(tab); }
    });
  });

  // Todo checkboxes
  document.querySelectorAll('.todo-checkbox').forEach(cb => {
    cb.addEventListener('change', (e) => {
      const todoId = e.target.getAttribute('data-todo-id');
      const mealType = e.target.getAttribute('data-meal-type');
      handleTodoChange(todoId, e.target.checked, mealType);
    });
  });

  // Ingredient toggle
  document.querySelectorAll('.btn-view-ingredients').forEach(btn => {
    btn.addEventListener('click', () => {
      const { date, mealType } = btn.dataset;
      const panel = document.getElementById(`ingredients-${date}-${mealType}`);
      const expanded = btn.getAttribute('aria-expanded') === 'true';
      panel?.classList.toggle('hidden', expanded);
      btn.setAttribute('aria-expanded', String(!expanded));
    });
  });

  // Substitutions button
  document.querySelectorAll('.btn-substitutions').forEach(btn => {
    btn.addEventListener('click', () => {
      const { date, mealType } = btn.dataset;
      const day = plan.plan.find(d => d.date === date);
      const meal = day?.meals?.[mealType];
      if (meal) {
        document.dispatchEvent(new CustomEvent('cookmate:open-substitutions', { detail: { meal, mealType, date } }));
      }
    });
  });

  // Calendar export
  document.getElementById('btn-export-calendar')?.addEventListener('click', async () => {
    document.dispatchEvent(new CustomEvent('cookmate:export-calendar', { detail: { plan } }));
  });

  // Save plan
  document.getElementById('btn-save-plan')?.addEventListener('click', handleSavePlan);
}

function switchDay(tab) {
  const index = parseInt(tab.getAttribute('data-day-index') ?? '0', 10);
  document.querySelectorAll('.day-tab').forEach(t => {
    const active = t === tab;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.day-panel').forEach((panel, i) => {
    panel.classList.toggle('active', i === index);
    i === index ? panel.removeAttribute('hidden') : panel.setAttribute('hidden', '');
  });
}

function handleTodoChange(todoId, checked, mealType) {
  const current = getCheckedTodos();
  const updated = checked
    ? [...new Set([...current, todoId])]
    : current.filter(id => id !== todoId);

  setCheckedTodos(updated);

  // Update visual progress
  const li = document.querySelector(`#${todoId}`)?.closest('.todo-item');
  li?.classList.toggle('todo-item--done', checked);

  // Update progress bar
  const [, date, meal] = todoId.split('-todo-')[0].split('/') ?? [null, todoId.split('-')[1], todoId.split('-')[2]];

  if (checked) trackTodoChecked({ mealType });
}

async function handleSavePlan() {
  if (!_currentPlan) return;
  try {
    const planId = await saveMealPlan(_currentPlan);
    showToast('✅ Meal plan saved to cloud!', 'success');
    trackPlanSaved({ numDays: _currentPlan.plan?.length ?? 1 });
    announce('Meal plan saved to your Google account.', 'polite');
  } catch (err) {
    showToast('Could not save: ' + err.message, 'error');
  }
}

function clearPlan() {
  _currentPlan = null;
  setMealPlanCache(null);
  const results = document.getElementById('plan-results');
  if (results) results.innerHTML = '';
  document.getElementById('btn-clear-plan')?.setAttribute('hidden', '');
  document.getElementById('btn-save-plan')?.setAttribute('hidden', '');
  announce('Meal plan cleared.', 'polite');
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function setGenerateLoading(loading) {
  const btn = document.getElementById('btn-generate');
  const textEl = document.getElementById('btn-generate-text');
  if (!btn) return;
  btn.disabled = loading;
  btn.classList.toggle('loading', loading);
  if (textEl) textEl.textContent = loading ? 'Generating...' : '✨ Generate Meal Plan';
}

function showProgressOverlay(msg) {
  const overlay = document.getElementById('progress-overlay');
  const msgEl = document.getElementById('progress-message');
  if (overlay) overlay.removeAttribute('hidden');
  if (msgEl) msgEl.textContent = msg;
}

function updateProgressMessage(msg) {
  const msgEl = document.getElementById('progress-message');
  if (msgEl) msgEl.textContent = msg;
}

function hideProgressOverlay() {
  document.getElementById('progress-overlay')?.setAttribute('hidden', '');
}

function clearFormErrors() {
  document.querySelectorAll('.form-error').forEach(el => { el.textContent = ''; });
  document.querySelectorAll('.form-input.error').forEach(el => el.classList.remove('error'));
}

function displayFormErrors(errors) {
  Object.entries(errors).forEach(([field, msg]) => {
    const errEl = document.getElementById(`${field}-err`) ?? document.getElementById(`${field.replace(/([A-Z])/g, '-$1').toLowerCase()}-err`);
    const input = document.getElementById(field) ?? document.getElementById(field.replace(/([A-Z])/g, '-$1').toLowerCase());
    if (errEl) errEl.textContent = msg;
    if (input) input.classList.add('error');
  });
}

function formatDate(dateStr) {
  try {
    return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch { return dateStr; }
}

function getProgressPercent(todos, checked, date, mealType) {
  if (!todos?.length) return 0;
  const done = todos.filter((_, i) => checked.includes(`todo-${date}-${mealType}-${i}`)).length;
  return Math.round((done / todos.length) * 100);
}

function getCheckedCount(todos, checked, date, mealType) {
  if (!todos?.length) return 0;
  return todos.filter((_, i) => checked.includes(`todo-${date}-${mealType}-${i}`)).length;
}

function showToast(msg, type = 'success') {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.className = `toast toast--${type} show`;
  setTimeout(() => toast.classList.remove('show'), 4000);
}

/**
 * Returns the current meal plan (if generated).
 * @returns {Object|null}
 */
export function getCurrentPlan() {
  return _currentPlan;
}
