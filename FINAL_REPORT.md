# VITA 2.0 — Final Project Report

**Tagline:** *Your health, one conversation at a time.*

---

## 1. Problem Statement
Personal health tracking is often fragmented across manual meal logs, wearable CSV exports, unstructured symptom notes, and static clinician instructions. Users rarely have a unified, low-friction way to capture daily health context in natural language, review extracted events before persistence, and surface longitudinal patterns—such as recurring exertional symptoms—with transparent evidence and conservative safety boundaries.

## 2. Proposed Solution
**VITA** is a local-first, voice-first health journal and preventive awareness workspace built on Node.js and SQLite. Users speak or type natural multi-event notes (meals, activities, symptoms, medications, sleep, wellbeing), review and confirm structured drafts (powered by Gemini when consented and configured, with deterministic offline fallback), and explore:
- A chronological **Health Timeline** with provenance badges (`User Logged`, `Imported Wearable`, `Fictional Demo`) and category/source/date filtering.
- A **Longitudinal Preventive Awareness Engine** that links recurring symptoms, symptom-activity associations, meal/sleep/medication/wearable patterns, and clinician instructions to concrete dated evidence, explicit limitations, and conservative escalation guidance.
- **Visit Reports** (daily, weekly, monthly) with print-ready summaries for clinicians.
- A **Health Intelligence** explorer grounded in real public datasets and held-out ML evaluations, strictly separated from personal health records.

## 3. Architecture
- **Backend (`server.mjs`, Node.js `http` + `node:sqlite`)**:
  - `gemini.mjs` & `extraction.mjs`: Structured multi-event extraction with Gemini (`gemini-3.5-flash-lite` via `GEMINI_API_KEY` when consented) and deterministic local extraction fallback, plus conversational follow-up for missing duration, severity, or meal timing.
  - `conversation-store.mjs`: Optional workspace conversation memory, anchored confirmed-entry discussion, and optimistic-concurrency correction drafts.
  - `longitudinal.mjs`: 7-day and 30-day multi-record pattern analysis with timezone-aware date resolution, evidence attachment, and conservative escalation cards.
  - `clinician-reports.mjs`: HMAC-signed fictional clinician document preview/confirmation and daily/weekly/monthly visit report generation.
  - `demo-profile.mjs`: Isolated 7-day fictional demonstration profile (`demo_events`, `demo_measurements`) with negative IDs and `fictional` provenance.
  - `datasets.mjs` & `data-intelligence.mjs`: Streaming CSV analytics, dataset inventory, Indian food reference search, and persistent SQLite `dataset_cache` keyed by directory file sizes and mtimes.
- **Frontend (`public/index.html`, `public/app.js`, `public/voice.js`, `public/reports.js`, `public/intelligence.js`, `public/style.css`)**:
  - Vanilla ES modules, Web Speech API (`SpeechRecognition` / `SpeechSynthesis`), HTML5 Canvas charts, and a deep navy, white, and teal dark theme with clean white-paper `@media print` report output.

## 4. Dataset Utilisation
All dataset statistics are computed directly from supplied CSVs in `VITA_DATASETS` (never fabricated):
- **Diabetes Health Indicators (`diabetes_012_health_indicators_BRFSS2015.csv`)**: 253,680 rows across 21 predictors (`No diabetes or pregnancy only`: 213,703; `Prediabetes`: 4,631; `Diabetes`: 35,346).
- **Stroke Prediction (`healthcare-dataset-stroke-data.csv`)**: 5,110 total rows (training split: 3,889 negative / 199 positive; holdout split: 972 negative / 50 positive).
- **Fitbit Activity (`dailyActivity_merged.csv`, `hourlySteps_merged.csv`)**: Participant daily step means and hourly step patterns.
- **Indian Food Nutrition (`Indian_Food_Nutrition_Processed.csv`)**: Dish name reference lookup.
- **Global Air Quality (`AQI and Lat Long of Countries.csv`)**: 16,695 rows (302 malformed) for environmental health context.

## 5. Actual ML Evaluation Results
Held-out evaluations are stored in `stroke-evaluation.json` and `model-results.json` (trained with `train-models.py` / `evaluate-stroke.mjs`, scikit-learn 1.10.0, seed 42):
- **Stroke Held-Out Evaluation (`stroke-evaluation.json`)**:
  - Split: 972 negative, 50 positive in holdout.
  - Model: Accuracy `0.7329`, Precision `0.1271`, Recall `0.7600`, F1 `0.2178` (Confusion matrix: TN `711`, FP `261`, FN `12`, TP `38`).
  - Majority Baseline: Accuracy `0.9511`, Precision `0`, Recall `0`, F1 `0` (TN `972`, FP `0`, FN `50`, TP `0`).

| Study | Model | Accuracy | Precision | Recall | F1 | ROC-AUC |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Diabetes | Logistic regression | 0.6445 | 0.4471 | 0.5251 | 0.4278 | 0.7734 |
| Diabetes | Random forest | 0.7165 | 0.4297 | 0.5021 | 0.4337 | 0.7651 |
| Stroke | Logistic regression | 0.7280 | 0.1346 | 0.8400 | 0.2320 | 0.8454 |
| Stroke | Random forest | 0.8777 | 0.1901 | 0.4600 | 0.2690 | 0.8473 |

Diabetes statistics are macro-averaged, with one-vs-rest ROC-AUC. Stroke precision, recall, and F1 refer to the positive stroke label. Both studies used seeded stratified group splits. The independent audit found no split overlap by row or identical predictor profile and reproduced the earlier stroke baseline. Held-out metrics, confusion matrices, and permutation importance reproduced from the source files. The original result artifacts were preserved. These are educational evaluations of recorded outcomes from cross-sectional data. The datasets lack symptom fields and external validation. [Evaluation methods and limitations](DATA_SOURCES.md)

## 6. Innovation
- **Human-in-the-Loop Voice Confirmation**: Extracted drafts and follow-up clarifications are never silently persisted; users inspect, edit, and explicitly confirm every record before SQLite storage.
- **Strict Provenance & Scope Separation**: `User Logged`, `Imported Wearable`, and `Fictional Demo` records are visually badged and mathematically isolated in longitudinal insights and clinician reports.
- **Evidence-Linked Preventive Awareness**: Every insight carries concrete dated evidence, explicit methodological limitations, and non-diagnostic conservative escalation guidance (NHS/AHA references).

## 7. Implemented Features
- Voice-first capture with 8 distinct UI states (`Ready to listen`, `Listening`, `Processing`, `Clarification required`, `Extracted records ready for confirmation`, `Records successfully saved`, `Offline fallback`, `Voice / request error`), animated waveform, and live transcript.
- Dual-mode extraction with clear **Live Gemini AI** vs. **Offline Fallback** badges.
- Today's Summary glance cards (`Today's entries`, `Latest heart rate`, `Latest steps`, `Preventive awareness`).
- Filterable Health Timeline (by type, source, and date) with category icons and inline `Discuss` / `Edit` actions.
- One-click **Load 7-Day Fictional Demo Profile** with recurring exertional chest-tightness pattern, meals, activities, and wearables.
- Wearable CSV importer + interactive trend chart + print-ready clinician visit summaries.
- Persistent SQLite `dataset_cache` reducing repeat `/api/datasets` latency from ~17s to ~10ms.

## 8. Test Results
- `npm test`: **17/17 tests passing** (0 failed, 0 skipped) across `test/conversation-phase3.test.mjs`, `test/data-intelligence.test.mjs`, `test/demo-profile.test.mjs`, `test/journal.test.mjs`, `test/longitudinal.test.mjs`, `test/reports.test.mjs`, and `test/voice.test.mjs`.
- `npm run test:browser`: **Passed** in headless Edge using synthetic transcription. Coverage includes explicit save, the timeline, wearable upload and chart, visit reports and print trigger, demo load and removal, linked insight evidence, the model dashboard, and mobile width.
- **Live Gemini:** A server-side check using a fictional idli breakfast and walk returned validated meal and activity drafts. Network-denied execution exercised the offline fallback. The configured key stayed on the server and was excluded from the console output.
- **Persistence and release:** The integration suite restarted SQLite and verified journal, wearable, clinician, and demo data. The submission archive contains the source, fictional sample, aggregate research artifacts, and documentation. Set `VITA_DATASETS` to a directory containing the approved source CSVs to enable raw-data analytics and its integration tests.

## 9. Known Limitations
- Browser voice recognition relies on Web Speech support and microphone permission. The browser smoke test used synthetic speech. Use the physical microphone checklist in the [demo script](DEMO_SCRIPT.md) to verify the presentation device.
- Live Gemini extraction requires a valid `GEMINI_API_KEY` in `.env` and explicit user consent; otherwise, deterministic offline extraction is used.
- A cold inventory scan reads every supplied CSV. SQLite caches the resulting inventory, invalidating it when source files change. Reports and journal capture remain available during dataset work.

## 10. Future Scope
- Direct Bluetooth/HealthKit/Google Fit wearable sync adapters.
- Multi-language Indian voice transcription and regional dietary databases.
- Clinician-side FHIR export for verified visit summaries.

## 11. Startup Instructions
```powershell
Copy-Item .env.example .env
npm.cmd start
# Open http://127.0.0.1:4173
npm.cmd test
npm.cmd run test:browser
```

Copy the example only when creating a new configuration. Set `GEMINI_API_KEY` locally for live extraction, or use the default offline workflow.
