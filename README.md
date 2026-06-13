# 🍳 CookMate AI — Smart Meal Planner

> An AI-powered cooking to-do list app that generates personalized meal plans, grocery lists, substitutions, and budget analysis — all powered by **Google Gemini**.

[![Live Demo](https://img.shields.io/badge/Open-index.html-4ADE80?style=for-the-badge&logo=google-chrome)](./index.html)
[![Gemini AI](https://img.shields.io/badge/Powered%20by-Google%20Gemini-4285F4?style=for-the-badge&logo=google)](https://aistudio.google.com)

---

## ✨ Features

| Feature | Description |
|---|---|
| 🗓️ **Meal Planner** | Generate Breakfast / Lunch / Dinner plans for 1–7 days |
| ✅ **Cooking To-Do List** | Step-by-step cooking checklist with progress tracking |
| 🛒 **Grocery List** | Auto-compiled, category-grouped list with print & share |
| 💰 **Budget Tracker** | Multi-currency feasibility gauge with AI budget tips |
| 🔄 **Smart Substitutions** | AI-generated ingredient swaps (cheaper / healthier / dietary) |
| 🌙 **Dark / Light Theme** | Auto-detects system preference + manual toggle |
| ⚙️ **Settings** | Secure API key management (stored only on your device) |

---

## 🚀 Getting Started

### 1. Open the App
Just open `index.html` directly in any modern browser — **no server required**.

```
warmu challenge/
└── index.html   ← Open this file
```

### 2. Get a Free Gemini API Key
1. Go to [aistudio.google.com](https://aistudio.google.com)
2. Click **Get API Key** → Create a new key
3. Copy the key (starts with `AIza...`)

### 3. Add Your Key in Settings
1. Open the app → click **⚙️ Settings**
2. Paste your Gemini API key
3. Click **💾 Save Settings**

### 4. Generate Your First Meal Plan
1. Click **🗓️ Planner**
2. Set your date range, servings, budget, and diet type
3. Optionally describe your day in the text box
4. Click **✨ Generate Meal Plan**

---

## 🔒 Security & Privacy

- **Your API key is stored only in your browser's `localStorage`** — never sent to any server other than Google's official APIs.
- **No backend, no accounts, no tracking** — this is a pure client-side app.
- All user input is sanitized (XSS-safe) before being sent to Gemini.
- Keys are masked by default in the Settings panel.

---

## 🎨 Tech Stack

| Technology | Usage |
|---|---|
| **HTML5 + Vanilla JS** | Zero-dependency, ES2022 |
| **Vanilla CSS** | Custom properties, glassmorphism, dark/light themes |
| **Google Gemini 1.5 Flash** | AI meal plan generation via REST API |
| **Google Fonts** | Inter + Playfair Display |
| **Web Share API** | Native sharing on mobile |
| **localStorage** | Persistent plan & settings cache |

---

## 📐 Code Quality Parameters

| Parameter | Implementation |
|---|---|
| **Code Quality** | Clean vanilla JS, single-file architecture, no dependencies |
| **Security** | XSS escaping (`esc()`), key masking, CSP-safe inline code only |
| **Efficiency** | Zero external JS libraries, lazy rendering, localStorage caching |
| **Testability** | Pure helper functions (`esc`, `fmtDate`, `currSymbol`) are unit-testable |
| **Accessibility** | ARIA roles, live regions, keyboard navigation, semantic HTML |
| **Problem Alignment** | Breakfast/Lunch/Dinner ✅ Grocery List ✅ Substitutions ✅ Budget ✅ |

---

## 📱 App Screenshots

### Planner View (Dark Mode)
- Multi-day date range picker
- Diet type selector chips
- AI context textarea
- Meal cards with cooking steps & progress bars

### Grocery View
- Categorized ingredient list (Produce, Dairy, Meat, Pantry...)
- Check off items as you shop
- Print-friendly layout
- Web Share API integration

### Budget View
- Visual gauge (green / amber / red)
- Per-day cost breakdown
- AI-generated budget tips

---

## 🌐 Browser Support

| Browser | Support |
|---|---|
| Chrome 90+ | ✅ Full |
| Edge 90+ | ✅ Full |
| Firefox 88+ | ✅ Full |
| Safari 14+ | ✅ Full (Web Share on mobile) |

---

## 📁 Project Structure

```
warmu challenge/
├── index.html          ← Complete app (all-in-one)
├── manifest.json       ← PWA manifest
├── README.md           ← This file
└── js/                 ← Modular service & utility files (extended version)
    ├── services/
    │   ├── gemini.js       Gemini API wrapper
    │   ├── firebase.js     Firebase Auth + Firestore
    │   ├── maps.js         Google Maps / Places
    │   ├── calendar.js     Google Calendar export
    │   ├── translate.js    Google Translate
    │   └── analytics.js    Firebase Analytics
    ├── modules/
    │   ├── planner.js      Meal planner UI
    │   ├── grocery.js      Grocery list logic
    │   ├── budget.js       Budget tracking
    │   ├── substitutions.js Substitution suggestions
    │   ├── settings.js     Settings panel
    │   └── auth.js         Google Sign-In
    └── utils/
        ├── validator.js    Input sanitization & validation
        ├── storage.js      localStorage abstraction
        └── accessibility.js Focus trap, ARIA helpers
```

> **Note:** `index.html` is the fully self-contained working app. The `js/` directory contains the full modular architecture for extension and future development.

---

## 🛠️ Local Development

No build tools needed. Open directly:

```bash
# Option 1: Open directly
start index.html

# Option 2: Simple HTTP server (optional, for PWA features)
npx serve .
# or
python -m http.server 8080
```

---

## 📄 License

MIT License — free to use, modify, and distribute.

---

<div align="center">
  <strong>Built with ❤️ and Google Gemini AI</strong><br>
  <sub>CookMate AI — Warmup Challenge</sub>
</div>