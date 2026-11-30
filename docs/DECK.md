# FleetSaathi AI — Pitch Deck (8 Slides)

---

## Slide 1: The Problem — The 2:00 AM Highway Breakdown
- Small Indian transport fleets (5–50 trucks) move over 70% of regional road freight, yet run on phone calls and WhatsApp groups.
- When a truck breaks down or a driver falls sick at night:
  - Drivers speak Hindi, Kannada, Tamil, or Telugu—not English ERP forms.
  - Managers lose **30–40 minutes per incident** calling drivers to find who is awake, nearby, and legally rested.
  - High-risk accidents get lost in noisy voice notes with no structured escalation.

---

## Slide 2: Target Users
1. **Fleet Drivers:** Highway drivers on South India corridors needing zero-typing, native-language voice reporting with spoken confirmation.
2. **Fleet Owners & Dispatch Managers:** Operators of 5–50 trucks managing slim margins, tight delivery SLAs, and overnight breakdowns from a single screen.

---

## Slide 3: The Solution — FleetSaathi AI
- **Speak Once:** Driver taps one 128px mic button and speaks in Hindi, Kannada, or English.
- **Spoken Confirmation:** System reads back the parsed truck, location, and issue aloud; only "Yes" logs the incident.
- **Live Corridor Control Room:** 24-truck live SVG map pulses on the affected truck with a 20-second English summary.
- **Ranked Relief Dispatch:** Top 3 standby drivers ranked by distance, hours driven today, and shared language—dispatched only with manager approval.
- **Hard Safety Guardrails:** Accidents, critical loads, or low-confidence audio (<70%) immediately escalate to a human manager.

---

## Slide 4: Product Demo Screenshots to Capture
1. **Landing Screen:** Clean role choice (`I am a Driver` / `I am a Manager`) + `Run Demo`.
2. **Driver Voice View (Hindi/Kannada):** Pulsing mic ring, live waveform, and spoken read-back Yes/No card.
3. **Manager Live Map:** All 24 trucks moving across Bengaluru–Tumakuru–Hosur–Chennai–Hyderabad–Mysuru–Salem–Coimbatore with pulsing red breakdown & amber dashed relief route.
4. **Safety Escalation Banner:** Persistent red alert banner triggered by an accident report, plus Audit Trail & CSV export.

---

## Slide 5: What It Depends On (Demo vs Production)
| Capability | Hackathon Demo | Production Deployment |
| :--- | :--- | :--- |
| **Voice Input** | Browser Web Speech API (`en-IN`, `hi-IN`, `kn-IN`) + type fallback & Hands-Free Mode | Inbound toll-free voice line via **Exotel or Twilio** *(not built yet)* + streaming Indic ASR |
| **Telephony & Messaging** | Honest `tel:` click-to-call + Callback queue + WhatsApp/Share preview *(never auto-sent)* | **Exotel / Twilio** masked voice bridging & call recording *(not built)* + WhatsApp Business API |
| **Documents & Incident Photos** | Local `server/uploads/` storage with magic-byte checks, pure-JS EXIF stripping, 5 MB/3 MB limits & `"Delete my files"` | Encrypted cloud **object storage (GCS/S3) + antivirus/malware scanning** *(not built)* |
| **Accounts & Fleet Database** | Guest login + optional Google Sign-In (`vite` client ID) over seeded 24-truck South India roster | Production **database + multi-tenant auth / SSO** *(not built)* with Vahan RC/DL verification |
| **Fuel & Toll Telemetry** | Honest `"Coming soon"` cards + voice-captured fuel litres at trip end | **FASTag** NETC toll API & fleet **fuel card** integration *(not built)* |

---

## Slide 6: Launch Plan
- **Weeks 1–2 (Pilot):** Onboard **3–5 Bengaluru transport fleets** (15–30 trucks each) running Bengaluru–Tumakuru–Hosur–Chennai lanes in Hindi and Kannada.
- **Months 2–3 (Telephony & Metrics):** Integrate Exotel/Twilio phone calling for feature-phone compatibility; measure speech parsing accuracy, driver confirmation rate, and manager minutes saved.
- **Month 4+ (Scale):** Distribute through Karnataka & Tamil Nadu lorry owner associations and transport hubs (Peenya, Yeshwanthpur, Bommasandra).

---

## Slide 7: Business Model
- **SaaS Subscription:** **₹299 per truck / month** (unlimited driver voice incidents, live dispatch map, replacement ranking, and CSV/audit compliance).
- **Example Fleet:** A 25-truck operator pays ₹7,475/month—paid back by avoiding a single 4-hour perishable delay or missed SLA penalty.
- **Expansion Revenue:** Add-on Fuel card anomaly alerts & FASTag toll reconciliation once integrated.

---

## Slide 8: Risks & Mitigations
- **Highway Noise & Dialect Accuracy:** Mitigated by mandatory spoken read-back confirmation (`Yes/No`) before logging and automatic human escalation whenever confidence drops below `0.70`.
- **Driver Adoption:** Zero app training required—large single-button voice UI in native script, transitioning to regular phone dial-in via Exotel/Twilio.
- **Liability on Accidents:** Strict server-side safety rule ensures accidents and critical emergencies never auto-dispatch and always route immediately to a human manager.
