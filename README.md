# Pitboard

Mobile-first RC racing pit tool — fleet management, setup sheets, race results, post-run QA, and AI-powered setup recommendations.

## Stack

- **Vite + React** — fast dev builds, hot reload
- **Tailwind CSS** — mobile-first utility styles
- **Zustand** — persistent state via LocalStorage
- **vite-plugin-pwa** — installable PWA with offline support
- **Express** — proxy server for LiveRC fetching + Anthropic API

---

## Prerequisites

Install [Node.js 20+](https://nodejs.org) before running any commands.

---

## Setup

```bash
cd pitboard

# Install all dependencies
npm install

# Copy env template and add your Anthropic key
copy .env.example .env
# Edit .env — set ANTHROPIC_API_KEY=sk-ant-...

# Start Vite dev server only (no AI proxy)
npm run dev

# Start both Vite dev server + Express proxy (required for AI chat + LiveRC)
npm run dev:all
```

Open [http://localhost:5173](http://localhost:5173).

---

## AI Configuration

Two modes — pick one:

**Option A — Proxy server (recommended, key stays private)**
1. Set `ANTHROPIC_API_KEY` in `.env`
2. Run `npm run dev:all` (starts both Vite on :5173 and Express on :3001)

**Option B — Direct browser calls (key stored locally)**
1. Open Settings tab in the app
2. Paste your `sk-ant-...` key into the API Key field
3. Run `npm run dev` only — no server needed

---

## Build Phases

| Phase | Status | Description |
|-------|--------|-------------|
| 1 | ✅ | Scaffold — Vite + React + Tailwind + Zustand, PWA manifest, layout shell |
| 2 | ✅ | Fleet + Setup Sheet — car selector, all 6 setup sections, inline editing, LocalStorage |
| 3 | ✅ | AI Chat + Changes — context injection, `RECOMMEND_CHANGES` parser, Changes tab |
| 4 | ✅ | Results — paste/parse lap times, stats, crash/ignore flagging, lap notes |
| 5 | ✅ | Post-Run QA — 9-question step-through, answer persistence, send-to-AI |
| 6 | ✅ | LiveRC proxy — Express server, HTML parser, URL + paste + manual entry |
| 7 | ✅ | Settings — track/driver defaults, driver profiles, API key, reset |
| 8 | 🔜 | Polish — PWA install prompt, dark mode, PDF export |

---

## Project Structure

```
pitboard/
├── public/
│   ├── manifest.json       PWA manifest
│   ├── icon-192.svg        App icon (small)
│   └── icon-512.svg        App icon (large / maskable)
├── src/
│   ├── components/
│   │   ├── CarSelector.jsx  Persistent top car picker
│   │   ├── NavBar.jsx       Bottom 7-tab navigation with Changes badge
│   │   └── Modal.jsx        Slide-up modal sheet
│   ├── screens/
│   │   ├── FleetScreen.jsx      Add / edit / archive / duplicate cars
│   │   ├── SetupSheetScreen.jsx All 6 setup sections, inline editing, AI highlights
│   │   ├── ResultsScreen.jsx    Paste / URL / manual lap times, stats, flagging
│   │   ├── PostRunQAScreen.jsx  9-question step-through, send-to-AI
│   │   ├── ChangesScreen.jsx    Pending AI changes, apply / reject
│   │   ├── ChatScreen.jsx       Full-context AI chat with recommendation parsing
│   │   └── SettingsScreen.jsx   Defaults, profiles, API key, data reset
│   ├── store/
│   │   └── index.js         Zustand store — all state + actions
│   ├── utils/
│   │   ├── setupSchema.js   Setup section/field definitions
│   │   ├── buildContext.js  AI system prompt builder + block parser
│   │   └── lapParser.js     Lap time text parser + LiveRC HTML parser
│   ├── App.jsx              Tab router + layout shell
│   ├── main.jsx
│   └── index.css
├── server.cjs               Express proxy (LiveRC + Anthropic API)
├── vite.config.js
├── tailwind.config.js
└── package.json
```

---

## AI Recommendation Format

When the AI recommends setup changes it appends a block the app parses automatically:

```
RECOMMEND_CHANGES:[{"field":"geometry.camberF","label":"Camber Front","from":"-1.5","to":"-2.0","reason":"More front grip on high-bite surface."}]
```

Field format is always `section.fieldKey` matching the setup schema (e.g. `suspension.shockOilR`, `drivetrain.spur`).

---

## Deployment

```bash
npm run build          # outputs dist/
NODE_ENV=production npm run server   # serves dist/ + /api routes
```

Deploy `dist/` + `server.cjs` to Railway, Fly.io, or any Node host. Set `ANTHROPIC_API_KEY` as an environment variable.
