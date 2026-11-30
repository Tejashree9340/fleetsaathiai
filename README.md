# FleetSaathi AI

Voice-first fleet incident coordination and driver replacement control room built for small Indian transport fleets (5–50 trucks).

A driver speaks a road problem in **Hindi**, **Kannada**, **English**, **Tamil**, **Telugu**, or other Indian languages; FleetSaathi AI extracts structured incident telemetry, reads the confirmation back aloud in the driver's language, alerts the manager on a live South India corridor map, ranks the top 3 standby replacement drivers, and enforces hard safety escalations on accidents or low-confidence reports. Managers also have **Saathi**, a push-to-talk voice assistant on every Manager Control Room screen.

---

## Quick Start (Zero Env Vars Required)

```bash
npm install
npm run dev
```

Open **`http://localhost:3000`** in **Google Chrome** and allow microphone permissions when testing the Driver Voice View or Manager Saathi Assistant.

> **Keyless by Default:** FleetSaathi AI runs completely out-of-the-box with zero API keys, zero OAuth secrets, and zero external databases.

### Optional Gemini Upgrade
If you set `GEMINI_API_KEY` in `.env` (or environment variables), the server automatically uses `@google/genai` (`gemini-4-hydrogen` with structured JSON schema & function calling) to enhance multilingual parsing and Saathi intent matching. If `GEMINI_API_KEY` is absent or any API error occurs, it silently falls back to the built-in deterministic rule-based parsers.

### Optional Google Sign-In Setup
Guest login is always primary (`Continue as guest`), so no Google credentials are needed to use or judge the app. If you wish to enable the secondary **Sign in with Google** button:
1. Create a Web OAuth 2.0 Client ID in Google Cloud Console.
2. Add `http://localhost:3000` (and your hosted origin) to **Authorized JavaScript origins**.
3. Set `VITE_GOOGLE_CLIENT_ID="<your-client-id>"` (and optionally `GOOGLE_CLIENT_ID="<your-client-id>"` on the server for ID token verification via `google-auth-library`).
4. Privacy: Only `name`, `email`, and `avatar` are read from Google for the active session; no third-party tracking or Workspace scopes are requested. When `VITE_GOOGLE_CLIENT_ID` is omitted, the Google button stays hidden cleanly.

---

## Saathi Manager Voice Assistant

On every Manager Control Room view, a push-to-talk **Saathi** mic button sits bottom-right (also triggered via **`Space`** when focused inside the assistant panel, plus a **"Type instead"** box).

### Example Commands (English & Hindi)
- **Read / Query (executes immediately):**
  - `"Show all delayed trucks"` / `"सभी देरी वाले ट्रक दिखाओ"`
  - `"Where is truck KA01AB1234?"` / `"ट्रक KA01AB1234 कहाँ है?"`
  - `"What happened today?"` / `"आज क्या हुआ?"`
  - `"Open incident 3"` / `"Who is available near Tumakuru?"`
  - `"Zoom to Chennai"` / `"Fit all trucks"` / `"How much time did we save today?"`
- **Write / Dispatch (server-enforced 10s confirmation + 30s Undo):**
  - `"Approve Ramesh as replacement for incident 3"` / `"घटना 3 के लिए रमेश को अप्रूव करो"` → Say/type **`"Confirm"`** within 10s
  - `"Reject replacement for incident 3"` / `"Escalate incident 3"` / `"Call driver Imran Khan"` / `"Mark incident 3 resolved"`
  - `"Send a delay update to the customer for truck KA01AB1234"` → Creates an **editable review draft only** (never auto-sent)

### Confirmation & Safety Design
- **Two-Step Confirmation (10s Expiry):** Every state-changing voice command returns `requires_confirmation: true` and an `action_preview` card without modifying fleet state. Execution occurs only after explicit `"Confirm"` within 10 seconds, followed by a **30-second Undo** bar.
- **Ambiguity & Low-Confidence Guard:** Confidence `< 0.7` or ambiguous driver matches (e.g., two drivers sharing a first name) trigger a clarifying question with zero mutation.
- **Accident & Critical Refusal:** Voice commands targeting `accident` or `critical` incidents are refused (`refuse_safety`) with a reminder that the manager must handle emergencies personally.
- **Voice Audit Logging:** Every Saathi utterance, parsed intent, and outcome logs to the Audit Trail with `source: "voice"` and displays a Voice mic badge.

---

## Driver Map ("My Trip Map") & Nearby Places

On the Driver screen, the **My Trip Map** tab (also reachable from the **My Trip Map** quick button) shows the driver's assigned trip on Leaflet + OpenStreetMap (with automatic SVG fallback if tiles are blocked):
- **Live Trip Route:** Green **Pickup** pin, Red **Drop** pin, corridor polyline, live animated truck marker, remaining distance & ETA, and plain Google Maps turn-by-turn deep links (`https://www.google.com/maps/dir/?api=1&destination=LAT,LNG`) — zero paid map SDKs or API keys required.
- **Nearby Places Layers:** Toggle chips (48px+ touch targets) for **Petrol Bunks**, **Hotels & Dhabas**, **Hospitals**, and optional **Truck Parking**, with `2 / 5 / 10 km` radius, zoom-out clustering, pulsing nearest stop indicator, **"Plan my stops"** strip ahead toward the drop, mobile bottom sheet (`Navigate` + `tel:` `Call`), and **Map data (c) OpenStreetMap contributors** attribution.
- **Overpass API Proxy & Offline Fallback:** `GET /api/places` queries the free OpenStreetMap Overpass API (`6s` timeout, `10m` in-memory cache by rounded coordinates). If Overpass is unreachable or slow, it silently serves deterministic corridor fallback stops (`Offline sample data` badge) with zero errors.
- **Location Privacy:** Browser Geolocation stays in the browser; only 2-decimal rounded coordinates (~1 km grid) are cached/sent to `GET /api/places` to query nearby stops, and when offline or unpermitted the map falls back seamlessly to the simulated truck position.
- **Driver Map Voice Commands (English, Hindi & Kannada examples):**
  - `"Nearest petrol bunk"` / `"पास का पेट्रोल पंप कहाँ है"` / `"ಹತ್ತಿರದ ಪೆಟ್ರೋಲ್ ಬಂಕ್ ಎಲ್ಲಿದೆ"` → flies map to nearest fuel bunk & speaks distance.
  - `"Nearest hospital"` / `"नज़दीकी अस्पताल"` / `"ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆ"` → speaks nearest hospital + phone number and asks `"Say Yes to alert your manager"`; confirming logs an alert and pins the hospital on the Manager Live Map.
  - `"Is my permit valid?"` / `"क्या मेरा परमिट वैध है?"` / `"ನನ್ನ ಪರ್ಮಿಟ್ ಮಾನ್ಯವಾಗಿದೆಯೇ?"` → reads out licence, permit, and insurance validity.

---

## Road Safety, Voice Operations & Offline Capabilities

1. **Hands-Free Driver Mode ("Hey Saathi"):** Full-screen high-contrast dark interface (28px+ text, 72px+ controls, safety parking disclaimer) with push-to-start listening, spoken replies, follow-up auto-listening, 20-second silence auto-stop, and instant stop on `"stop"` / `"bas"` / `"nillisu"`.
2. **Trip-End Voice Completion Report:** Drivers speak damaged goods, shortages, diesel fuel litres, odometer, and delays (`EN`/`HI`/`KN`, including spoken Hindi/Kannada number words). A spoken read-back confirms before saving to the Manager **Trip Logs** tab and marking the truck/driver available.
3. **Morning Daily Briefing ("Good morning"):** Manager home card and `"Brief me"` Saathi command summarizing real incident, trip, and document expiry counts with Play/Pause audio and EN/HI/KN selector.
4. **WhatsApp & Share Preview Modal:** Formats briefings, incidents, trip logs, and drafts with bold headings and status indicators while stripping third-party phone numbers. Nothing is auto-sent (`Copy text`, `Web Share`, `wa.me` deep link).
5. **Driver SOS Emergency Guard:** Accidental-tap-proof **3-second press-and-hold** button or spoken `"help"`/`"SOS"`/`"madad"`/`"bachao"`/`"sahaya"` with a **5-second cancelable countdown**. Triggers a full-screen red alert on the Manager screen with `tel:` driver link, nearest hospital, and Acknowledge action. *Disclaimer: FleetSaathi SOS is an in-app fleet emergency alert and does not replace national emergency service `112`.*
6. **Offline Queue & Resilience:** Driver reports, trip logs, and SOS alerts persist in IndexedDB (`Queued` / `Syncing` / `Sent`) when signal drops and sync idempotently via `POST /api/sync` when online. Includes a `"Simulate offline"` toggle under Driver Developer controls.
7. **Customer Delay Notice Draft:** One-tap `"Draft customer update"` on delayed/breakdown incidents and fleet rows generates an editable polite notice in **English, Hindi, or Kannada** (review only, logged in Audit Trail).
8. **Document Expiry Alerts, Upload & Manager Verification:** Tracks driver licences and truck RC, Insurance, Permit, Fitness, and PUC (`Valid` green, `Expiring <=30d` orange, `Expired` red, `Missing` neutral) across 7 categories. Drivers can upload PDF/JPEG/PNG/WebP documents from camera, gallery, or drag-and-drop (with spoken expiry date input, Wi-Fi-only toggle, and `"Delete my files"`), while Managers can view files inside the authenticated in-app viewer (`-`/`100%`/`+` zoom or PDF iframe) and **Verify** or **Reject (with reason)**.
9. **One-Tap Calling & Callback Requests (No In-App Telephony):** Uses honest `tel:` links with phone numbers displayed in text for desktop usability — Drivers have `"Call Manager (+91 80 4120 9900)"`, `"Call 112 (Emergency)"`, nearest hospital phone on `My Trip Map`, and `"Request Callback"` (`reason`, `preferredTime`, optional `note`); Managers see `"Call driver"` links on incident cards, SOS alerts, trip logs, fleet rows, and the `Callbacks` tab with **Mark done**.
10. **Incident Photo Reporting (Max 4 Photos):** Drivers can attach up to 4 compressed photos with optional typed/spoken captions during incident reporting (`"Report with photos"`), after logging an incident, or **after SOS confirmation** (never blocking or delaying SOS, and never altering `needs_human` escalation). Managers see thumbnail strips, an inspection lightbox, `"Request more photos"`, and an optional `"Describe this photo"` Gemini button (rendered only when `GEMINI_API_KEY` is set, clearly labeled `"AI suggestion, check the photo"`).
11. **File Security & Demo Storage Caveats:** All uploads are checked by file magic bytes (content signature, never trusting file extensions), client-compressed, stripped of JPEG `APP1`/`APP13`/`COM`, PNG `eXIf`/`tEXt`/`iTXt`/`zTXt`, and WebP `EXIF`/`XMP` metadata, capped at **5 MB docs / 3 MB images / 100 MB disk**, isolated by role & owner (`Bearer` token on `/api/documents/:id/file` and `/api/attachments/:id/file`), and preceded by the privacy warning: *"Upload only what your manager needs. Do not upload Aadhaar or bank details."* **Not built (out of scope for hackathon):** Exotel/Twilio in-app telephony, cloud object storage + antivirus scanning, and persistent database/production SSO auth (demo files live locally in `server/uploads/`).
12. **Driver Support Insights (Privacy & Fairness First):** Manager-only (`403` for drivers) coaching and workload planning view showing trips completed, on-time rate, incidents reported, average handling time, and document status — **intentionally free of leaderboards, rankings, or punitive overall numeric scores** to protect driver dignity.

---

## Architecture

```text
+-----------------------------------+        REST + SSE (/api/stream)       +-----------------------------------+
|         Browser Client            | <===================================> |     Express + TypeScript Server   |
| React 19 + Vite + Zustand + Leaflet|                                      |  Port 3000 · Zod · Rate Limiter   |
+-----------------------------------+                                       +-----------------------------------+
| - Driver + Hands-Free + Offline IDB|                                      | - FleetStore (24 trucks, 16 drvs) |
| - Manager Control Room + Saathi   |                                      | - 1s Simulation Tick -> SSE       |
| - 24-Truck South India Map        |                                      | - Overpass Proxy + Docs + Briefing|
| - Role-Isolated Auth (Guest/Google)|                                      | - Idempotent /api/sync & Uploads  |
+-----------------------------------+                                       +-----------------------------------+
```

---

## API Reference

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service status, truck/driver counts, Gemini & Google Sign-In flags |
| `POST` | `/api/auth/login` | Guest or verified Google ID token sign-in with role isolation |
| `GET` | `/api/fleet/trucks` | List all 24 corridor trucks |
| `GET` | `/api/fleet/drivers` | List all 16 fleet drivers |
| `GET` | `/api/routes` | South India corridor graph (cities + highway polylines) |
| `GET` | `/api/places` | Proxy OpenStreetMap Overpass places (`fuel`, `hotel`, `hospital`, `parking`) with 10m cache + offline fallback |
| `POST` | `/api/driver-assistant/command` | Parse Driver Map & Hands-Free voice commands (stops, documents, SOS trigger) |
| `POST` | `/api/driver-map/highlight` | Share driver-selected hospital/breakdown stop with Manager Live Map via SSE |
| `POST` | `/api/voice/parse` | Parse driver transcript into structured incident + read-back |
| `POST` | `/api/incidents` | Log confirmed driver incident (triggers map update + SSE) |
| `GET` | `/api/incidents` | List all incidents |
| `POST` | `/api/incidents/:id/attachments` | Upload up to 4 JPEG/PNG/WebP incident photos (magic-byte check + EXIF strip) |
| `GET` | `/api/attachments/:attachmentId/file` | Authenticated download/view for incident photo (`driver` owner or `manager`) |
| `POST` | `/api/incidents/:id/request-photos` | Manager requests additional incident photos and notifies driver via SSE |
| `POST` | `/api/attachments/:attachmentId/describe` | Optional Gemini photo suggestion (only active when `GEMINI_API_KEY` is set) |
| `POST` | `/api/trips/:id/report` | Preview (`confirm: false`) or save (`confirm: true`) trip-end voice report |
| `GET` | `/api/trips/logs` | List completed trip voice logs (manager only) |
| `GET` | `/api/briefing/daily` | Compute daily manager briefing in EN/HI/KN |
| `POST` | `/api/share/format` | Format WhatsApp-ready summary with phone numbers scrubbed |
| `POST` | `/api/sos` & `/api/sos/:id/acknowledge` | Trigger guarded driver SOS (`driver`) and acknowledge alert (`manager`) |
| `GET` | `/api/documents`, `/api/documents/expiring` & `POST .../reminder-draft` | Role-scoped fleet/driver document expiry tracking & editable reminder drafts |
| `POST` | `/api/documents/upload` & `POST .../review` | Upload compliance PDF/image (5 MB / 3 MB, EXIF stripped) & manager Verify/Reject |
| `GET` | `/api/documents/:id/file` & `DELETE /api/documents/:id` & `.../my-files` | Role-scoped authenticated document file access and `"Delete my files"` cleanup |
| `GET` & `POST` | `/api/callbacks` & `/api/callbacks/:id/done` | Driver callback requests with manager `Mark done` + SSE + audit trail |
| `GET` | `/api/notifications` | Driver notifications (document verification status & photo requests) |
| `POST` | `/api/drafts/customer` | Generate editable customer delay update draft in EN/HI/KN |
| `GET` | `/api/scorecard` | Manager-only non-punitive Driver Support Insights |
| `POST` | `/api/sync` | Idempotent offline driver mutation batch sync (`incident`, `trip_report`, `sos`, `doc_upload`, `incident_photo`) |
| `POST` | `/api/assistant/command` | Parse Saathi manager voice command & enforce safety/confirm gates |
| `GET` | `/api/audit` | Immutable action audit trail (includes `source: 'voice'` entries) |
| `GET` | `/api/records.csv` | Download shift incident & trip completion records as CSV |
| `GET` | `/api/stream` | SSE stream (`truck_position`, `incident_created`, `sos_created`, `callback_created`, `document_reviewed`, `photo_requested`, `metrics_update`) |

---

## Testing

```bash
npm test
npm run lint
npm run build
```
