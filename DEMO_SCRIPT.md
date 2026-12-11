# VITA 2.0 — 3-Minute Live Demonstration Script

**Product:** VITA — *Your health, one conversation at a time.*  
**URL:** `http://127.0.0.1:4173`

---

## Pre-Demo Checklist
1. Start the server with `npm.cmd start`. Point `VITA_DATASETS` at your local source CSV folder if you plan to show the observed-data charts.
2. Open `http://127.0.0.1:4173` in Chrome or Microsoft Edge.
3. Ensure the **7-Day Fictional Demo Profile** is initially off so you can demonstrate loading it live.

---

## Minute 1: Voice-First Capture & Human-in-the-Loop Confirmation (0:00 – 1:00)
1. Open **Overview** for the recorded-data dashboard, then choose **VITA AI** to show the voice orb, live transcript, and listening state.
2. **Demonstrate Voice / Natural Multi-Event Input**:
   - Click the central microphone (or **Try an example**) and speak/enter:  
     *"I had two idlis this morning. I walked home after work. During my workout I felt mild chest tightness for five minutes. I took a 500 mg paracetamol tablet."*
   - Check **Allow Gemini to process this fictional conversation** (if `.env` has `GEMINI_API_KEY`) or leave unchecked to show **Offline Fallback**.
   - Click **Review entries**.
3. **Show Review & Clarification**:
   - Point out the **Live Gemini AI** (or **Offline Fallback**) badge and the extracted multi-event drafts (`Meal`, `Activity`, `Symptom`, `Medication`).
   - Answer the conversational follow-up question if prompted (e.g., *"About 20 minutes."* -> **Regenerate drafts**).
   - Click **Confirm and save** — emphasize that nothing enters SQLite without explicit user confirmation.

---

## Minute 2: 7-Day Fictional Demo Profile & Preventive Awareness (1:00 – 2:00)
1. **Load the 7-Day Fictional Demo Profile**:
   - Return to **Overview** and click **Load 7-Day Fictional Demo Profile**.
   - Open **Health Timeline** and show the date groups, category icons, and **Fictional Demo** and **User Logged** source badges.
   - Filter the timeline by **Record type** (`Symptoms`) or **Date** to show instant filtering.
2. **Preventive Awareness Engine**:
   - Open **Preventive Insights** and select the **Fictional Demo** scope.
   - Highlight the **Time-sensitive guidance** card for recurring exertional chest tightness:
     - Show the **dated supporting evidence** (clickable links jumping directly to timeline records).
     - Point out **Limitations** and conservative **Next step** (NHS/AHA escalation guidance — never diagnosing or prescribing).
   - Show the **Meal journaling pattern** and **7-day Wearable** trend summaries.

---

## Minute 3: Clinician Reports & Scientific Credibility (2:00 – 3:00)
1. **Wearable Trends & Clinician Visit Summary**:
   - Open **Wearable Intelligence** and choose a fictional step, heart-rate, or sleep series. Hover over readings or choose them from the selector.
   - In **Medical Documents**, choose **Use fictional example**, preview the extracts, then confirm the selected instructions. Open **Reports** and choose **Print visit summary** or download the summary.
2. **Health Intelligence Dashboard**:
   - Open **Research & Analytics**. Switch between diabetes and stroke, then compare classifiers and inspect their confusion matrices and feature importance.
   - Emphasize that all statistics, confusion matrices, and metrics come from real held-out evaluations on public datasets (253,680 diabetes rows; 5,110 stroke rows) and are strictly separated from personal health records.

---

## Manual Physical Microphone Testing Instructions
1. Open `http://127.0.0.1:4173` in **Google Chrome** or **Microsoft Edge** (desktop or Android).
2. Click the central circular microphone button (`#mic`).
3. When prompted by the browser, click **Allow** for microphone access.
4. Confirm the UI transitions to **`Listening…`** with the pulsing ring and animated waveform.
5. Speak clearly (e.g., *"I had poha for breakfast and walked for fifteen minutes"*). Verify words appear in **Live transcript** and populate the note field.
6. Click the microphone button again to stop recording, then click **Review entries** to verify extraction and confirmation.
