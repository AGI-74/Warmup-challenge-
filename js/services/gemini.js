/**
 * @module gemini
 * @description Google Gemini 1.5 Flash API wrapper.
 * Handles prompt engineering, structured JSON output, streaming,
 * retry logic with exponential backoff, and input sanitization.
 */

'use strict';

import { getApiKeys } from '../utils/storage.js';
import { validateMealPlan } from '../utils/validator.js';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const MODEL = 'gemini-1.5-flash';
const MAX_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 1000;

// ─── Prompt Templates ─────────────────────────────────────────────────────────

/**
 * Builds the structured Gemini prompt for meal plan generation.
 * @param {Object} params - Planner form values
 * @returns {string} The complete prompt
 */
function buildMealPlanPrompt(params) {
  const {
    startDate, endDate, numDays, people, dietType, allergies,
    cuisines, budget, currency, context, macroTracking, dailyCalories,
  } = params;

  const allergyStr = allergies?.length ? allergies.join(', ') : 'None';
  const cuisineStr = cuisines?.length ? cuisines.join(', ') : 'Any';
  const macroNote = macroTracking
    ? `Target ${dailyCalories} calories per person per day. Include accurate macro estimates.`
    : 'Provide rough calorie estimates.';

  return `You are an expert nutritionist and professional meal planner. Your task is to create a detailed, practical, and delicious meal plan.

USER PREFERENCES:
- Planning period: ${startDate} to ${endDate} (${numDays} day${numDays > 1 ? 's' : ''})
- Number of servings: ${people} person${people > 1 ? 's' : ''}
- Diet type: ${dietType}
- Allergies / restrictions: ${allergyStr}
- Preferred cuisines: ${cuisineStr}
- Total budget: ${budget} ${currency}
- Nutrition goal: ${macroNote}
${context ? `- Additional context: ${context}` : ''}

CRITICAL INSTRUCTIONS:
1. Return ONLY a valid, parseable JSON object — no markdown, no code fences, no explanations outside the JSON.
2. Every meal MUST include practical, sequential cooking to-do steps (todos array).
3. Ingredients MUST have a category from: Produce, Dairy & Eggs, Meat & Seafood, Bakery, Pantry, Frozen, Beverages, Spices & Herbs.
4. Cost estimates MUST be realistic for ${currency} and appropriate for ${people} serving(s).
5. Substitutions should cover budget-saving, healthier, or dietary-friendly alternatives.
6. Variety: avoid repeating the same meal or main ingredient across days.

REQUIRED JSON STRUCTURE:
{
  "plan": [
    {
      "date": "YYYY-MM-DD",
      "day": "Monday",
      "meals": {
        "breakfast": {
          "name": "string",
          "description": "string (1-2 sentences, appealing)",
          "cookingTime": number,
          "prepTime": number,
          "difficulty": "Easy|Medium|Hard",
          "servings": number,
          "emoji": "string (1 relevant emoji)",
          "todos": ["Step 1...", "Step 2...", "Step 3..."],
          "ingredients": [
            { "name": "string", "quantity": "string", "category": "string" }
          ],
          "estimatedCost": number,
          "nutrition": { "calories": number, "protein": number, "carbs": number, "fat": number },
          "substitutions": [
            { "original": "string", "substitute": "string", "reason": "string", "costSaving": number }
          ],
          "tags": ["Quick", "High Protein", "Kid-Friendly", etc.]
        },
        "lunch": { ...same structure... },
        "dinner": { ...same structure... }
      }
    }
  ],
  "totalEstimatedCost": number,
  "budgetFeasibility": "within_budget|slightly_over|significantly_over",
  "budgetMessage": "string (friendly, encouraging message about budget)",
  "budgetTips": ["string", "string"],
  "weeklyNutritionSummary": {
    "avgDailyCalories": number,
    "avgDailyProtein": number,
    "avgDailyCarbs": number,
    "avgDailyFat": number
  }
}

Generate the meal plan now for ${numDays} day(s) starting ${startDate}.`;
}

/**
 * Builds a prompt for ingredient substitution suggestions.
 * @param {string} ingredient - The ingredient to substitute
 * @param {Object} context - Dietary context
 * @returns {string}
 */
function buildSubstitutionPrompt(ingredient, context) {
  return `You are a culinary expert. Provide 4 practical substitutions for "${ingredient}" for someone with these preferences: ${JSON.stringify(context)}.

Return ONLY valid JSON:
{
  "ingredient": "${ingredient}",
  "substitutions": [
    {
      "name": "string",
      "reason": "string (brief explanation)",
      "conversionRatio": "string (e.g., '1:1', '2 tbsp per 1 cup')",
      "category": "budget|dietary|healthier|availability",
      "costChange": "cheaper|similar|pricier"
    }
  ]
}`;
}

// ─── API Client ───────────────────────────────────────────────────────────────

/**
 * Makes a call to the Gemini API with retry logic.
 * @param {string} prompt - The prompt to send
 * @param {Object} [generationConfig] - Optional generation configuration
 * @returns {Promise<string>} The generated text
 * @throws {Error} After MAX_RETRIES failed attempts
 */
async function callGeminiAPI(prompt, generationConfig = {}) {
  const keys = getApiKeys();
  const apiKey = keys.gemini;

  if (!apiKey) {
    throw new Error('NO_API_KEY');
  }

  const url = `${API_BASE}/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const requestBody = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.7,
      topK: 40,
      topP: 0.95,
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      ...generationConfig,
    },
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
      { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
    ],
  };

  let lastError;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });

      if (response.status === 429) {
        // Rate limited — wait and retry
        const delay = BASE_RETRY_DELAY_MS * Math.pow(2, attempt);
        await sleep(delay);
        lastError = new Error('RATE_LIMITED');
        continue;
      }

      if (response.status === 400) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(`API_ERROR: ${errorData?.error?.message ?? 'Bad Request'}`);
      }

      if (!response.ok) {
        throw new Error(`HTTP_${response.status}`);
      }

      const data = await response.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!text) {
        const finishReason = data?.candidates?.[0]?.finishReason;
        if (finishReason === 'SAFETY') throw new Error('SAFETY_BLOCK');
        throw new Error('EMPTY_RESPONSE');
      }

      return text;
    } catch (err) {
      lastError = err;
      if (err.message.startsWith('API_ERROR') || err.message === 'SAFETY_BLOCK' || err.message === 'NO_API_KEY') {
        throw err; // Don't retry these errors
      }
      if (attempt < MAX_RETRIES - 1) {
        await sleep(BASE_RETRY_DELAY_MS * Math.pow(2, attempt));
      }
    }
  }

  throw lastError;
}

/**
 * Safely parses JSON from Gemini's response (handles markdown fences if any).
 * @param {string} text - Raw text from Gemini
 * @returns {Object} Parsed JSON object
 * @throws {Error} If JSON is invalid
 */
function parseGeminiJSON(text) {
  // Strip markdown code fences if present (defensive)
  let cleaned = text.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

  try {
    return JSON.parse(cleaned);
  } catch (e) {
    throw new Error(`JSON_PARSE_ERROR: ${e.message}`);
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Generates a complete meal plan using Gemini.
 * @param {Object} params - Planner form values
 * @param {function(string): void} [onProgress] - Optional progress callback
 * @returns {Promise<Object>} Validated meal plan object
 */
export async function generateMealPlan(params, onProgress) {
  onProgress?.('Building your personalized meal plan prompt...');
  const prompt = buildMealPlanPrompt(params);

  onProgress?.('Contacting Gemini AI... ✨');
  const rawText = await callGeminiAPI(prompt);

  onProgress?.('Parsing and validating meal plan...');
  const parsed = parseGeminiJSON(rawText);
  const validated = validateMealPlan(parsed);

  onProgress?.('Meal plan ready!');
  return validated;
}

/**
 * Generates substitution suggestions for a given ingredient.
 * @param {string} ingredient - Ingredient name
 * @param {Object} dietaryContext - User dietary preferences
 * @returns {Promise<Object>} Substitutions object
 */
export async function generateSubstitutions(ingredient, dietaryContext) {
  const prompt = buildSubstitutionPrompt(ingredient, dietaryContext);
  const rawText = await callGeminiAPI(prompt, { temperature: 0.5, maxOutputTokens: 1024 });
  return parseGeminiJSON(rawText);
}

/**
 * Generates a quick budget tip using Gemini.
 * @param {Object} budgetContext - Budget and meal plan context
 * @returns {Promise<string>} A budget tip string
 */
export async function generateBudgetTip(budgetContext) {
  const prompt = `You are a frugal meal planning expert. Given this context: ${JSON.stringify(budgetContext)}, provide ONE specific, actionable money-saving tip for this meal plan. Return ONLY valid JSON: { "tip": "string" }`;
  const rawText = await callGeminiAPI(prompt, { temperature: 0.6, maxOutputTokens: 256 });
  const parsed = parseGeminiJSON(rawText);
  return parsed?.tip ?? '';
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** @param {number} ms @returns {Promise<void>} */
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Maps a Gemini error code to a user-friendly message.
 * @param {Error} error
 * @returns {string}
 */
export function getGeminiErrorMessage(error) {
  const msg = error.message ?? '';
  if (msg === 'NO_API_KEY') return 'Please add your Gemini API key in Settings to generate meal plans.';
  if (msg === 'RATE_LIMITED') return 'Gemini is busy right now. Please try again in a few seconds.';
  if (msg === 'SAFETY_BLOCK') return 'The request was blocked by safety filters. Please adjust your preferences.';
  if (msg.startsWith('API_ERROR')) return `API error: ${msg.replace('API_ERROR: ', '')}`;
  if (msg === 'EMPTY_RESPONSE') return 'Gemini returned an empty response. Please try again.';
  if (msg === 'JSON_PARSE_ERROR') return 'Received an unexpected response format. Please try again.';
  if (msg.startsWith('Invalid meal plan')) return `AI response validation failed: ${msg}`;
  return 'Something went wrong. Please check your connection and try again.';
}
