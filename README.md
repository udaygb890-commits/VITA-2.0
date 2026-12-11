# VITA 2.0

VITA is a local voice-first health journal and dataset explorer for the PS03 Datathon. Use fictional details for the demo.

## Run on Windows

Open PowerShell in this directory with Node.js 24 installed. Keep the supplied CSVs in the adjacent `datasets` folder, or copy `.env.example` to `.env` and set `VITA_DATASETS` to their directory.

```powershell
npm.cmd start
```

Open [VITA](http://127.0.0.1:4173). The server creates `vita.sqlite` locally. Installation requires no third-party packages.

## Demo

1. Use the microphone in a browser that supports Web Speech recognition, or select **Try an example**.
2. Select **Review entries**. Answer a follow-up if useful, edit or remove the drafts, fill in dates where known, and select **Confirm and save**.
3. Inspect the health timeline and switch the journal summary between today, seven days, and thirty days. The summary groups entries by their logging time. Download it as text or use the browser's read-aloud option when available.
4. In **Reports**, load the fictional clinician example, review its excerpts, and confirm selected instructions. Choose a report period and download the visit summary.
5. Upload the fictional sample in **Wearable imports** and select a measurement type and date range. Reimporting the file skips exact duplicates. Use the data explorer to inspect observations and compare held-out model results.
6. Restart the server and reopen the journal to see the saved records.

### Physical microphone check

1. Start VITA with `npm.cmd start` and open `http://127.0.0.1:4173` in a desktop browser with Web Speech recognition enabled. Connect a working microphone and select it in your system settings.
2. Select the microphone button and allow microphone access for the local site when asked. Say, “I had poha for breakfast. I walked to the bus stop.” Watch the transcript appear, then select the microphone again to finish.
3. Select **Review entries** and verify separate meal and activity drafts. If VITA asks how long you walked, answer “About twenty minutes,” then check the refreshed draft. Make any correction before confirming.
4. Confirm the drafts and check the timeline and **Reports**. If browser transcription is unavailable, review the browser’s site microphone permission and test the same workflow with a typed note.

### Longitudinal insights and fictional data

Load the seven-day fictional profile from the demo control to explore repeated symptoms, symptom and activity associations, meal patterns, and wearable readings. Each insight shows the supporting records, limits, and a next step. Confirmed fictional clinician instructions appear in the personal workflow after document review and confirmation. Explicit ISO follow-up dates are shown in the app, with no notification or appointment scheduling.

The fictional profile is stored separately. Removing it clears only the seeded fictional entries and measurements. Insights and visit reports have separate scopes so fictional readings stay out of journal insights. Use the print action in the visit report to open your browser’s print dialog.

## Wearable CSV format

Use the header `timestamp,type,value`, at most 2,000 measurements, and a file under 96 KB. Include a time zone in each timestamp, such as `2026-12-10T18:30:00+05:30`. Types are `steps` (whole count), `heart_rate` (bpm), `sleep` (minutes), and `spo2` (percentage). The importer validates the whole file before writing a batch. Raw Kaggle exports use separate schemas and remain in the historical explorer and inventory.

## Implementation and checks

The browser frontend uses HTML, CSS, and JavaScript. Node serves the frontend and JSON API over loopback. The journal uses SQLite through `node:sqlite`. `POST /api/conversation` returns editable drafts and a follow-up. `POST /api/events` stores a confirmed batch transactionally. The data intelligence endpoint reads independent, precomputed model evaluations so training runs outside the core server.

For Gemini extraction, set `GEMINI_API_KEY` in `.env` and optionally set `VITA_GEMINI_MODEL`. Restart, then opt in for a fictional conversation. The browser sends the key nowhere. With no configured key or a service failure, extraction uses the local rule set. The clinician workflow accepts pasted or uploaded plain text. Start the first line with **Fictional** and use **Instructions**, **Directions**, or **Follow-up** fields. Clinician text stays in the local app.

You can optionally keep recent conversation turns in local SQLite and clear that history from the UI. Saved context and confirmed-entry lookups are processed locally. A correction to a confirmed entry requires a separate review and confirmation.

Run `npm.cmd test` to verify the text extraction and start an isolated test server. The test checks the served page, live dataset responses, confirmation and date validation, wearable import validation and deduplication, model results, and persistence after a restart. Run `node datasets.mjs` to print the full schema and missing-value inventory.

Run `npm.cmd run test:browser` to exercise the web app in a headless Edge profile and temporary SQLite database. Pass an alternate Chromium executable after `--` when needed. The test supplies a synthetic speech transcript to check the browser flow independently of microphone hardware and speech services.

## Limitations

Local extraction uses English phrase matching and preserves the caller's wording. It can miss events and can suggest more than one category for a clause. Event dates need user review. Browser speech recognition depends on browser support, microphone permission, and potentially the browser vendor's speech service.

The journal uses one local demo profile. Clinician files and visit downloads are plain text. Awareness cards apply keyword rules to confirmed symptom entries; their presence or absence cannot establish a medical condition. Read-aloud depends on browser speech synthesis support.

The [data sources and limitations](DATA_SOURCES.md) include commands to reproduce both classifier studies and the earlier stroke baseline.
