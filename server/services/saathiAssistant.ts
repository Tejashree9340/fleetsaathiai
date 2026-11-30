import crypto from 'node:crypto';
import { FunctionDeclaration, GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import {
  AssistantCommandResponse,
  CityNode,
  CustomerDraft,
  Driver,
  Incident,
  Language,
  ReplacementCandidate,
  SaathiIntent,
  TruckStatus,
} from '../../shared/types.js';
import { CITIES, mapDistanceKm } from '../data/corridors.js';
import { extractTruckNumber } from '../parser/voiceParser.js';
import { FleetStore, StoreUndoSnapshot } from '../store/fleetStore.js';
import {
  answerDocumentVoiceQuery,
  buildDailyBriefing,
} from './operationsEngine.js';

interface ParsedSaathiIntent {
  intent: SaathiIntent;
  confidence: number;
  statusFilter?: 'all' | TruckStatus;
  truckNumber?: string;
  incidentRef?: number;
  cityName?: string;
  driverQuery?: string;
  source: 'gemini' | 'rules';
}

interface PendingConfirmation {
  token: string;
  managerId: string;
  actorName: string;
  language: Language;
  intent:
    | 'approve_replacement'
    | 'reject_replacement'
    | 'escalate_incident'
    | 'call_driver'
    | 'resolve_incident'
    | 'draft_customer_delay';
  incidentId?: string;
  driverId?: string;
  truckNumber?: string;
  transcript: string;
  expiresAt: number;
}

interface UndoRecord {
  token: string;
  managerId: string;
  snapshot: StoreUndoSnapshot;
  expiresAt: number;
}

const CITY_ALIASES: Array<{ city: CityNode; tokens: string[] }> = [
  {
    city: CITIES.find((c) => c.id === 'BLR')!,
    tokens: ['bengaluru', 'bangalore', 'बेंगलुरु', 'ಬೆಂಗಳೂರು', 'பெங்களூரு', 'బెంగళూరు'],
  },
  {
    city: CITIES.find((c) => c.id === 'TMK')!,
    tokens: ['tumakuru', 'tumkur', 'तुमकुर', 'ತುಮಕೂರು', 'தும்கூர்', 'తుమకూరు'],
  },
  {
    city: CITIES.find((c) => c.id === 'MYS')!,
    tokens: ['mysuru', 'mysore', 'मैसूर', 'ಮೈಸೂರು', 'மைசூர்', 'మైసూరు'],
  },
  {
    city: CITIES.find((c) => c.id === 'HSR')!,
    tokens: ['hosur', 'होसूर', 'ಹೊಸೂರು', 'ஓசூர்', 'హోసూరు'],
  },
  {
    city: CITIES.find((c) => c.id === 'SLM')!,
    tokens: ['salem', 'सेलम', 'ಸೇಲಂ', 'சேலம்', 'సేలం'],
  },
  {
    city: CITIES.find((c) => c.id === 'CBE')!,
    tokens: ['coimbatore', 'कोयंबटूर', 'ಕೊಯಮತ್ತೂರು', 'கோயம்புத்தூர்', 'కోయంబత్తూరు'],
  },
  {
    city: CITIES.find((c) => c.id === 'CHN')!,
    tokens: ['chennai', 'चेन्नई', 'ಚೆನ್ನೈ', 'சென்னை', 'చెన్నై'],
  },
  {
    city: CITIES.find((c) => c.id === 'HYD')!,
    tokens: ['hyderabad', 'हैदराबाद', 'ಹೈದರಾಬಾದ್', 'ஹைதராபாத்', 'హైదరాబాద్'],
  },
];

function extractCity(text: string): CityNode | undefined {
  const lower = text.toLowerCase();
  for (const entry of CITY_ALIASES) {
    if (entry.tokens.some((tok) => lower.includes(tok))) {
      return entry.city;
    }
  }
  return undefined;
}

function extractIncidentNumber(text: string): number | undefined {
  const m = text.match(
    /(?:incident|case|issue|घटना|मामला|केस|ಪ್ರಕರಣ|வழக்கு|కేసు)\s*#?\s*(\d+)/i
  );
  if (m) return Number(m[1]);
  const hashOnly = text.match(/#(\d+)/);
  if (hashOnly) return Number(hashOnly[1]);
  return undefined;
}

function extractDriverQuery(text: string, drivers: Driver[]): string | undefined {
  const lower = text.toLowerCase();
  // Explicit full-name match first
  const exactFull = drivers.find((d) => lower.includes(d.name.toLowerCase()));
  if (exactFull) return exactFull.name;

  // Extract token after approve/call/reject/assign/बदली/कॉल
  const explicitNameMatch = text.match(
    /(?:approve|assign|call|contact|कॉल|अप्रूव|मंजूर|कॉल करो)\s+(?:driver\s+)?([a-zA-Z\u0900-\u097F\u0C80-\u0CFF]{2,}(?:\s+[a-zA-Z]{1,})?)/i
  );
  if (explicitNameMatch) {
    const candidateWord = explicitNameMatch[1]
      .replace(/\b(as|for|to|the|replacement|driver|incident|truck)\b/gi, '')
      .trim();
    if (candidateWord.length >= 2) {
      return candidateWord;
    }
  }

  // Fallback: match any driver's first or last name token in transcript
  for (const d of drivers) {
    const parts = d.name.toLowerCase().split(/\s+/);
    for (const part of parts) {
      if (part.length >= 3 && new RegExp(`\\b${part}\\b`, 'i').test(lower)) {
        return part;
      }
    }
  }
  return undefined;
}

function resolveMatchingDrivers(query: string | undefined, drivers: Driver[]): Driver[] {
  if (!query) return [];
  const q = query.trim().toLowerCase();
  const exact = drivers.filter((d) => d.name.toLowerCase() === q);
  if (exact.length > 0) return exact;
  return drivers.filter((d) => {
    const lowerName = d.name.toLowerCase();
    const parts = lowerName.split(/\s+/);
    return parts.some((p) => p === q) || lowerName.includes(q);
  });
}

function getUnknownHelpMessage(lang: Language): string {
  if (lang === 'hi') {
    return 'मैं अभी यह काम नहीं कर सकता। आप ये 3 चीज़ें पूछ सकते हैं: 1) "सभी देरी वाले ट्रक दिखाओ", 2) "ट्रक KA01AB1234 कहाँ है?", 3) "घटना 3 के लिए रमेश को अप्रूव करो"।';
  }
  if (lang === 'kn') {
    return 'ನಾನು ಇದನ್ನು ಇನ್ನೂ ಮಾಡಲು ಸಾಧ್ಯವಿಲ್ಲ. ನೀವು ಈ 3 ಆದೇಶಗಳನ್ನು ಪ್ರಯತ್ನಿಸಬಹುದು: 1) "ತಡವಾದ ಟ್ರಕ್‌ಗಳನ್ನು ತೋರಿಸು", 2) "ಟ್ರಕ್ KA01AB1234 ಎಲ್ಲಿದೆ?", 3) "ಘಟನೆ 3 ಕ್ಕೆ ಬದಲಿ ಚಾಲಕರನ್ನು ಅನುಮೋದಿಸಿ".';
  }
  return 'I can\'t do that yet. Here are 3 things I can do: 1) "Show all delayed trucks", 2) "Where is truck KA01AB1234?", 3) "Approve Ramesh as replacement for incident 3".';
}

export function parseSaathiIntentRules(
  transcript: string,
  drivers: Driver[],
  hasPendingConfirmation: boolean
): ParsedSaathiIntent {
  const clean = transcript.trim();
  const lower = clean.toLowerCase();

  // 1. Confirmation / Cancel / Undo controls
  if (
    hasPendingConfirmation &&
    /^(confirm|yes confirm|yes|ok|ok confirm|proceed|do it|go ahead|हाँ|हां|पुष्टि|कंफर्म|ಹೌದು|ಸರಿ|ஆம்|అవును)[.! ]*$/i.test(
      clean
    )
  ) {
    return { intent: 'confirm_action', confidence: 0.98, source: 'rules' };
  }
  if (
    hasPendingConfirmation &&
    /^(cancel|no|abort|stop|don't|dont|रद्द|नहीं|मत करो|ಬೇಡ|ரத்து|వద్దు)[.! ]*$/i.test(
      clean
    )
  ) {
    return { intent: 'cancel_action', confidence: 0.98, source: 'rules' };
  }
  if (/^(confirm|yes confirm|पुष्टि करो|कंफर्म करो)\b/i.test(lower)) {
    return { intent: 'confirm_action', confidence: 0.95, source: 'rules' };
  }
  if (/^(cancel action|cancel that|abort action|रद्द करो)\b/i.test(lower)) {
    return { intent: 'cancel_action', confidence: 0.95, source: 'rules' };
  }
  if (/^(undo|undo last|revert|roll back|वापस लो|अंडू)\b/i.test(lower)) {
    return { intent: 'undo_action', confidence: 0.95, source: 'rules' };
  }

  const truckNumber = extractTruckNumber(clean) ?? undefined;
  const incidentRef = extractIncidentNumber(clean);
  const city = extractCity(clean);
  const driverQuery = extractDriverQuery(clean, drivers);

  // 2. WRITE Intents
  // 2a. Send customer delay update (creates draft; never auto-sends)
  if (
    /(customer|client|consignee|ग्राहक|कस्टमर|ಗ್ರಾಹಕ).*(delay|update|message|notify|send|draft|संदेश|अपडेट)|(delay update|delay message|send.*update|draft.*delay)/i.test(
      lower
    )
  ) {
    return {
      intent: 'draft_customer_delay',
      confidence: truckNumber ? 0.93 : 0.84,
      truckNumber,
      incidentRef,
      source: 'rules',
    };
  }

  // 2b. Approve replacement
  if (
    /(approve|assign|appoint|confirm replacement|अप्रूव|मंजूर|ಅನುಮೋದಿಸಿ|நியமிக்கவும்|ఆమోదించు)/i.test(
      lower
    )
  ) {
    return {
      intent: 'approve_replacement',
      confidence: driverQuery || incidentRef ? 0.92 : 0.78,
      driverQuery,
      incidentRef,
      truckNumber,
      source: 'rules',
    };
  }

  // 2c. Reject / Try next replacement
  if (
    /(reject|skip|decline|try.*next|next driver|रिजेक्ट|अस्वीकार|अगला ड्राइवर|ತಿರಸ್ಕರಿಸು|ಮುಂದಿನ)/i.test(
      lower
    )
  ) {
    return {
      intent: 'reject_replacement',
      confidence: 0.9,
      incidentRef,
      driverQuery,
      source: 'rules',
    };
  }

  // 2d. Escalate incident
  if (/(escalate|एस्कलेट|गंभीर अलर्ट|ಎಸ್ಕಲೇಟ್)/i.test(lower)) {
    return {
      intent: 'escalate_incident',
      confidence: incidentRef ? 0.93 : 0.85,
      incidentRef,
      truckNumber,
      source: 'rules',
    };
  }

  // 2e. Mark incident resolved
  if (
    /(resolve|resolved|mark.*done|close incident|close case|निपटा|सुलझा|रिजॉल्व|ಪರಿಹರಿಸು)/i.test(
      lower
    )
  ) {
    return {
      intent: 'resolve_incident',
      confidence: incidentRef ? 0.93 : 0.84,
      incidentRef,
      truckNumber,
      source: 'rules',
    };
  }

  // 2f. Call driver
  if (/(^|\b)(call|dial|phone|रिंग|कॉल|फोन करो|ಕರೆ ಮಾಡು)(\b|$)/i.test(lower)) {
    return {
      intent: 'call_driver',
      confidence: driverQuery ? 0.91 : 0.76,
      driverQuery,
      source: 'rules',
    };
  }

  // 3. READ Intents
  // 3a. Time saved metrics
  if (
    /(how much time|time.*save|minutes saved|time saved|kitna time|कितना समय|समय बचा|ಸಮಯ ಉಳಿತಾಯ)/i.test(
      lower
    )
  ) {
    return { intent: 'time_saved_metrics', confidence: 0.94, source: 'rules' };
  }

  // 3b. Fit all trucks
  if (
    /(fit all|show all trucks|reset map|all corridors|clear filter|सभी ट्रक दिखाओ|सब दिखाओ|ಎಲ್ಲಾ ಟ್ರಕ್)/i.test(
      lower
    )
  ) {
    return { intent: 'fit_all', confidence: 0.94, statusFilter: 'all', source: 'rules' };
  }

  // 3c. Filter trucks by status (delayed / broken down / moving / idle)
  if (
    /(delayed|delay|late|jam|देरी|लेट|ತಡವಾದ)/i.test(lower) &&
    /(truck|trucks|show|list|filter|gaadi|गाड़ी|गाड़ियाँ|दिखाओ|ತೋರಿಸು|all)/i.test(lower)
  ) {
    return {
      intent: 'filter_trucks',
      confidence: 0.93,
      statusFilter: 'delayed',
      source: 'rules',
    };
  }
  if (
    /(broken down|breakdown|broken|stopped|खराब|टूटी|ಕೆಟ್ಟಿದೆ)/i.test(lower) &&
    /(truck|trucks|show|list|filter|gaadi|गाड़ी|दिखाओ|ತೋರಿಸು|all)/i.test(lower)
  ) {
    return {
      intent: 'filter_trucks',
      confidence: 0.93,
      statusFilter: 'breakdown',
      source: 'rules',
    };
  }
  if (
    /(moving|running|active|चलती|चला|ಚಲಿಸುವ)/i.test(lower) &&
    /(truck|trucks|show|list|filter|gaadi|गाड़ी|दिखाओ|ತೋರಿಸು|all)/i.test(lower)
  ) {
    return {
      intent: 'filter_trucks',
      confidence: 0.92,
      statusFilter: 'moving',
      source: 'rules',
    };
  }
  if (
    /(idle|standby|खाली खड़ी)/i.test(lower) &&
    /(truck|trucks|show|list|filter|दिखाओ)/i.test(lower)
  ) {
    return {
      intent: 'filter_trucks',
      confidence: 0.9,
      statusFilter: 'idle',
      source: 'rules',
    };
  }

  // 3d. Latest critical incident
  if (
    /(latest critical|critical incident|emergency incident|most urgent|ताजा गंभीर|क्रिटिकल घटना)/i.test(
      lower
    )
  ) {
    return { intent: 'open_latest_critical', confidence: 0.93, source: 'rules' };
  }

  // 3e. Open specific incident N
  if (
    incidentRef !== undefined &&
    /(open|show|inspect|view|check|खोलो|दिखाओ|ತೋರಿಸು)/i.test(lower)
  ) {
    return {
      intent: 'open_incident',
      confidence: 0.93,
      incidentRef,
      source: 'rules',
    };
  }

  // 3f. Who is available near <city>?
  if (
    /(who is available|available drivers|standby drivers|relief.*near|driver.*near|कौन उपलब्ध|खाली ड्राइवर|ಯಾರು ಲಭ್ಯ)/i.test(
      lower
    )
  ) {
    return {
      intent: 'find_available_drivers',
      confidence: city ? 0.94 : 0.85,
      cityName: city?.name,
      source: 'rules',
    };
  }

  // 3g. Zoom to <city>
  if (city && /(zoom|fly|go to|focus|show|ज़ूम|दिखाओ|ಜೂಮ್)/i.test(lower)) {
    return {
      intent: 'zoom_city',
      confidence: 0.93,
      cityName: city.name,
      source: 'rules',
    };
  }

  // 3h. Where is truck <NUMBER>?
  if (truckNumber) {
    return {
      intent: 'locate_truck',
      confidence: 0.94,
      truckNumber,
      source: 'rules',
    };
  }

  // 3h2. Daily Manager Briefing ("Brief me")
  if (
    /(brief me|daily briefing|morning briefing|good morning briefing|ब्रीफिंग|सुबह की रिपोर्ट|ಬೆಳಗಿನ ವರದಿ|ದೈನಂದಿನ ವರದಿ)/i.test(
      lower
    )
  ) {
    return { intent: 'brief_me', confidence: 0.95, source: 'rules' };
  }

  // 3h3. Document expiry queries ("Which documents are expiring?")
  if (
    /(expir|document|documents|permit|insurance|fitness|puc|licen[cs]e|कागज़|कागजात|दस्तावेज़|ದಾಖಲೆ)/i.test(
      lower
    )
  ) {
    return { intent: 'check_documents', confidence: 0.93, source: 'rules' };
  }

  // 3i. What happened today / Summarise today's incidents
  if (
    /(what happened|summarise|summarize|summary|today.*incident|incidents today|briefing|आज क्या हुआ|आज की घटना|सारांश|ಇಂದು ಏನಾಯಿತು)/i.test(
      lower
    )
  ) {
    return { intent: 'summarize_today', confidence: 0.93, source: 'rules' };
  }

  // 4. Low confidence vague utterances vs clearly unsupported commands
  if (clean.split(/\s+/).length <= 2 && !/(pizza|weather|music|song|flight|movie|joke)/i.test(lower)) {
    return { intent: 'clarify', confidence: 0.45, source: 'rules' };
  }

  if (/(incident|truck|driver|replacement|delay|breakdown|गाड़ी|ट्रक|ड्राइवर)/i.test(lower)) {
    return { intent: 'clarify', confidence: 0.58, source: 'rules' };
  }

  return { intent: 'unknown', confidence: 0.82, source: 'rules' };
}

const SAATHI_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'filter_trucks',
    description: 'Filter trucks displayed on the live map and fleet table by status.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          description: 'One of: all, delayed, breakdown, moving, idle, replacement_en_route',
        },
      },
      required: ['status'],
    },
  },
  {
    name: 'locate_truck',
    description: 'Locate a specific truck by registration number on the map and report status and ETA.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        truck_number: { type: Type.STRING, description: 'Truck registration like KA01AB1234' },
      },
      required: ['truck_number'],
    },
  },
  {
    name: 'summarize_today',
    description: 'Summarize today fleet incidents from live backend records.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'open_incident',
    description: 'Open a specific incident card by its number (e.g., 3).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        incident_number: { type: Type.NUMBER, description: 'Incident number such as 3' },
      },
      required: ['incident_number'],
    },
  },
  {
    name: 'open_latest_critical',
    description: 'Open the latest critical or escalated incident.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'find_available_drivers',
    description: 'List ranked available standby drivers near a city.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        city: { type: Type.STRING, description: 'City name like Tumakuru, Bengaluru, Chennai' },
      },
      required: ['city'],
    },
  },
  {
    name: 'zoom_city',
    description: 'Zoom the live corridor map to a city.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        city: { type: Type.STRING, description: 'City name such as Chennai or Bengaluru' },
      },
      required: ['city'],
    },
  },
  {
    name: 'fit_all',
    description: 'Reset filters and fit all 24 corridor trucks in the map viewport.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'time_saved_metrics',
    description: 'Read manager minutes saved and resolution speed metrics.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'approve_replacement',
    description: 'Prepare confirmation to approve a replacement driver for an incident.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        driver_name: { type: Type.STRING },
        incident_number: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'reject_replacement',
    description: 'Prepare confirmation to reject current replacement candidate and try the next driver.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        incident_number: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'escalate_incident',
    description: 'Prepare confirmation to escalate an incident for immediate human intervention.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        incident_number: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'call_driver',
    description: 'Prepare confirmation to place a call to a named driver.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        driver_name: { type: Type.STRING },
      },
      required: ['driver_name'],
    },
  },
  {
    name: 'resolve_incident',
    description: 'Prepare confirmation to mark an incident resolved.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        incident_number: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'draft_customer_delay',
    description: 'Prepare confirmation to create a customer delay notification draft (never auto-sent).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        truck_number: { type: Type.STRING },
      },
    },
  },
  {
    name: 'brief_me',
    description: 'Deliver the spoken daily manager briefing covering incidents, completed trips, delays, open critical items, and expiring documents.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'check_documents',
    description: 'Check expiring, expired, or specific fleet/driver documents (permit, insurance, licence, fitness, PUC).',
    parameters: { type: Type.OBJECT, properties: {} },
  },
];

const GeminiToolArgsSchema = z.object({
  status: z.string().optional(),
  truck_number: z.string().optional(),
  incident_number: z.number().optional(),
  city: z.string().optional(),
  driver_name: z.string().optional(),
});

async function tryParseWithGemini(
  transcript: string,
  drivers: Driver[]
): Promise<ParsedSaathiIntent | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `You are Saathi, the Fleet Manager voice assistant for an Indian transport fleet.
Known drivers: ${drivers.map((d) => d.name).join(', ')}.
Known cities: ${CITIES.map((c) => c.name).join(', ')}.
Map the manager's command to exactly one tool call if it clearly matches one of the supported functions. Do NOT call a tool if the request is unrelated (e.g. ordering food, weather, unrelated chat).
Manager utterance: "${transcript}"`,
      config: {
        tools: [{ functionDeclarations: SAATHI_TOOL_DECLARATIONS }],
      },
    });

    const fc = response.functionCalls?.[0];
    if (!fc?.name) return null;
    const argsParsed = GeminiToolArgsSchema.safeParse(fc.args ?? {});
    if (!argsParsed.success) return null;
    const args = argsParsed.data;

    const validIntentMap: Record<string, SaathiIntent> = {
      filter_trucks: 'filter_trucks',
      locate_truck: 'locate_truck',
      summarize_today: 'summarize_today',
      open_incident: 'open_incident',
      open_latest_critical: 'open_latest_critical',
      find_available_drivers: 'find_available_drivers',
      zoom_city: 'zoom_city',
      fit_all: 'fit_all',
      time_saved_metrics: 'time_saved_metrics',
      approve_replacement: 'approve_replacement',
      reject_replacement: 'reject_replacement',
      escalate_incident: 'escalate_incident',
      call_driver: 'call_driver',
      resolve_incident: 'resolve_incident',
      draft_customer_delay: 'draft_customer_delay',
      brief_me: 'brief_me',
      check_documents: 'check_documents',
    };

    const intent = validIntentMap[fc.name];
    if (!intent) return null;

    const validStatus = (
      ['all', 'moving', 'idle', 'delayed', 'breakdown', 'replacement_en_route'] as const
    ).find((s) => s === args.status);

    return {
      intent,
      confidence: 0.9,
      statusFilter: validStatus,
      truckNumber: args.truck_number?.toUpperCase(),
      incidentRef: args.incident_number,
      cityName: args.city,
      driverQuery: args.driver_name,
      source: 'gemini',
    };
  } catch {
    return null;
  }
}

export class SaathiSafetyCoordinator {
  private pendingByToken = new Map<string, PendingConfirmation>();
  private latestTokenByManager = new Map<string, string>();
  private undoByToken = new Map<string, UndoRecord>();
  private readonly confirmationTtlMs: number;
  private readonly undoTtlMs: number;
  private readonly now: () => number;

  constructor(options?: {
    confirmationTtlMs?: number;
    undoTtlMs?: number;
    now?: () => number;
  }) {
    this.confirmationTtlMs = options?.confirmationTtlMs ?? 10_000;
    this.undoTtlMs = options?.undoTtlMs ?? 30_000;
    this.now = options?.now ?? (() => Date.now());
  }

  private getActivePending(managerId: string, tokenOverride?: string): PendingConfirmation | undefined {
    const token = tokenOverride ?? this.latestTokenByManager.get(managerId);
    if (!token) return undefined;
    return this.pendingByToken.get(token);
  }

  private clearPending(pending: PendingConfirmation): void {
    this.pendingByToken.delete(pending.token);
    if (this.latestTokenByManager.get(pending.managerId) === pending.token) {
      this.latestTokenByManager.delete(pending.managerId);
    }
  }

  private isSafetyBlockedIncident(incident: Incident): boolean {
    return incident.issue_type === 'accident' || incident.urgency === 'critical';
  }

  private safetyRefusalMessage(incident: Incident, lang: Language): string {
    const num = incident.incidentNumber ? `#${incident.incidentNumber}` : incident.id;
    if (lang === 'hi') {
      return `सुरक्षा नियम: घटना ${num} (${incident.truckNumber}) एक ${incident.issue_type === 'accident' ? 'एक्सीडेंट' : 'गंभीर (क्रिटिकल)'} मामला है। इसे वॉइस से ऑटो-हैंडल नहीं किया जा सकता—कृपया मैनेजर स्वयं सीधे संभालें।`;
    }
    if (lang === 'kn') {
      return `ಸುರಕ್ಷತಾ ನಿಯಮ: ಘಟನೆ ${num} (${incident.truckNumber}) ಗಂಭೀರ/ಅಪಘಾತ ಪ್ರಕರಣವಾಗಿದೆ. ಇದನ್ನು ಧ್ವನಿ ಆದೇಶದಿಂದ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ನಿರ್ವಹಿಸಲಾಗುವುದಿಲ್ಲ — ದಯವಿಟ್ಟು ಮ್ಯಾನೇಜರ್ ನೇರವಾಗಿ ಪರಿಶೀಲಿಸಿ.`;
    }
    return `Safety policy: Incident ${num} (${incident.truckNumber}) is an ${incident.issue_type === 'accident' ? 'accident' : 'critical'} case. It cannot be auto-handled by voice and must be handled personally by the manager.`;
  }

  public async handleCommand(params: {
    transcript: string;
    language: Language;
    managerId: string;
    actorName: string;
    store: FleetStore;
    confirmationToken?: string;
  }): Promise<AssistantCommandResponse> {
    const { transcript, language, managerId, actorName, store, confirmationToken } = params;
    const drivers = store.getDrivers();
    const activePending = this.getActivePending(managerId, confirmationToken);

    let parsed = parseSaathiIntentRules(transcript, drivers, Boolean(activePending));

    // Only consult Gemini if keyless rules didn't hit a confirmation/cancel/undo control
    if (
      parsed.intent !== 'confirm_action' &&
      parsed.intent !== 'cancel_action' &&
      parsed.intent !== 'undo_action'
    ) {
      const geminiParsed = await tryParseWithGemini(transcript, drivers);
      if (geminiParsed) {
        parsed = geminiParsed;
      }
    }

    // Handle Confirm / Cancel / Undo
    if (parsed.intent === 'confirm_action') {
      return this.confirmPending({
        managerId,
        actorName,
        language,
        store,
        token: confirmationToken,
        transcript,
      });
    }
    if (parsed.intent === 'cancel_action') {
      return this.cancelPending({
        managerId,
        actorName,
        language,
        store,
        token: confirmationToken,
        transcript,
      });
    }
    if (parsed.intent === 'undo_action') {
      const latestUndo = Array.from(this.undoByToken.values())
        .filter((u) => u.managerId === managerId)
        .sort((a, b) => b.expiresAt - a.expiresAt)[0];
      if (!latestUndo) {
        const msg =
          language === 'hi'
            ? 'वापस लेने के लिए कोई हालिया कार्रवाई नहीं मिली।'
            : 'There is no recent action available to undo.';
        store.addAudit({
          actor: actorName,
          action: 'SAATHI_VOICE_COMMAND',
          targetId: 'undo_action',
          details: msg,
          category: 'voice',
          source: 'voice',
          transcript,
          parsedIntent: 'undo_action',
          outcome: 'no_undo_available',
        });
        return {
          intent: 'undo_action',
          params: {},
          reply_text: msg,
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          source: parsed.source,
        };
      }
      return this.undoAction({
        undoToken: latestUndo.token,
        managerId,
        actorName,
        language,
        store,
        transcript,
      });
    }

    // Confidence < 0.7 -> ask clarifying question, do nothing
    if (parsed.confidence < 0.7 || parsed.intent === 'clarify') {
      const reply =
        language === 'hi'
          ? 'मैं पूरी तरह समझ नहीं पाया। कृपया ट्रक नंबर, शहर या घटना नंबर स्पष्ट बताएं — जैसे "घटना 3 खोलो" या "ट्रक KA01AB1234 कहाँ है?"'
          : language === 'kn'
            ? 'ನನಗೆ ಸ್ಪಷ್ಟವಾಗಿ ಅರ್ಥವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಟ್ರಕ್ ಸಂಖ್ಯೆ, ನಗರ ಅಥವಾ ಘಟನೆ ಸಂಖ್ಯೆಯನ್ನು ತಿಳಿಸಿ — ಉದಾ. "ಘಟನೆ 3 ತೋರಿಸು".'
            : 'I\'m not fully sure what you mean. Could you clarify the truck number, city, or incident number (for example, "Open incident 3" or "Where is truck KA01AB1234?")?';
      store.addAudit({
        actor: actorName,
        action: 'SAATHI_CLARIFICATION_REQUESTED',
        targetId: 'clarify',
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript,
        parsedIntent: parsed.intent,
        outcome: 'clarification_needed',
      });
      return {
        intent: 'clarify',
        params: {},
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        clarification_needed: true,
        source: parsed.source,
      };
    }

    // Unknown command -> "I can't do that yet" + 3 supported commands
    if (parsed.intent === 'unknown') {
      const reply = getUnknownHelpMessage(language);
      store.addAudit({
        actor: actorName,
        action: 'SAATHI_UNSUPPORTED_COMMAND',
        targetId: 'unknown',
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript,
        parsedIntent: 'unknown',
        outcome: 'unsupported',
      });
      return {
        intent: 'unknown',
        params: {},
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        source: parsed.source,
      };
    }

    // READ Intents (execute immediately)
    if (parsed.intent === 'filter_trucks') {
      const status = parsed.statusFilter ?? 'delayed';
      const matches =
        status === 'all'
          ? store.getTrucks()
          : store.getTrucks().filter((t) => t.status === status);
      const label = status.replace(/_/g, ' ');
      const reply =
        language === 'hi'
          ? `मानचित्र और फ़्लीट तालिका में ${matches.length} ${label} ट्रक दिखाए जा रहे हैं।`
          : language === 'kn'
            ? `ನಕ್ಷೆ ಮತ್ತು ಪಟ್ಟಿಯಲ್ಲಿ ${matches.length} ${label} ಟ್ರಕ್‌ಗಳನ್ನು ತೋರಿಸಲಾಗುತ್ತಿದೆ.`
            : `Showing ${matches.length} ${label} trucks on the live map and fleet table.`;

      store.addAudit({
        actor: actorName,
        action: 'SAATHI_FILTER_TRUCKS',
        targetId: status,
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript,
        parsedIntent: `filter_trucks:${status}`,
        outcome: `${matches.length} trucks shown`,
      });
      return {
        intent: 'filter_trucks',
        params: { status, count: matches.length },
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        client_effect: { type: 'filter_map', payload: { status } },
        source: parsed.source,
      };
    }

    if (parsed.intent === 'fit_all') {
      const total = store.getTrucks().length;
      const reply =
        language === 'hi'
          ? `सभी ${total} ट्रकों को मानचित्र पर फिट किया जा रहा है।`
          : `Fitting all ${total} corridor trucks on the live map.`;
      store.addAudit({
        actor: actorName,
        action: 'SAATHI_FIT_ALL',
        targetId: 'fleet',
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript,
        parsedIntent: 'fit_all',
        outcome: `${total} trucks fitted`,
      });
      return {
        intent: 'fit_all',
        params: { count: total },
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        client_effect: { type: 'fit_all' },
        source: parsed.source,
      };
    }

    if (parsed.intent === 'zoom_city') {
      const targetCity =
        (parsed.cityName
          ? CITIES.find((c) => c.name.toLowerCase() === parsed.cityName!.toLowerCase())
          : undefined) ?? CITIES[0];
      const reply =
        language === 'hi'
          ? `मानचित्र को ${targetCity.name} (${targetCity.highways.join(', ')}) पर ज़ूम किया जा रहा है।`
          : `Zooming live map to ${targetCity.name} (${targetCity.highways.join(', ')}).`;
      store.addAudit({
        actor: actorName,
        action: 'SAATHI_ZOOM_CITY',
        targetId: targetCity.id,
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript,
        parsedIntent: `zoom_city:${targetCity.name}`,
        outcome: `Zoomed to ${targetCity.name}`,
      });
      return {
        intent: 'zoom_city',
        params: { city: targetCity.name, lat: targetCity.lat, lng: targetCity.lng },
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        client_effect: {
          type: 'zoom_city',
          payload: { city: targetCity.name, lat: targetCity.lat, lng: targetCity.lng },
        },
        source: parsed.source,
      };
    }

    if (parsed.intent === 'locate_truck') {
      const truck = parsed.truckNumber
        ? store.getTrucks().find((t) => t.number.toUpperCase() === parsed.truckNumber)
        : undefined;
      if (!truck) {
        const reply = `I couldn't find truck ${parsed.truckNumber ?? ''} in the active fleet. Please check the registration number.`;
        store.addAudit({
          actor: actorName,
          action: 'SAATHI_LOCATE_TRUCK',
          targetId: parsed.truckNumber ?? 'unknown',
          details: reply,
          category: 'voice',
          source: 'voice',
          transcript,
          parsedIntent: 'locate_truck',
          outcome: 'not_found',
        });
        return {
          intent: 'locate_truck',
          params: { truckNumber: parsed.truckNumber },
          reply_text: reply,
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          clarification_needed: true,
          source: parsed.source,
        };
      }
      const routeText = truck.trip
        ? `${truck.trip.origin} to ${truck.trip.destination}, carrying ${truck.trip.cargo}, ETA ${truck.trip.etaMinutes} minutes`
        : 'parked idle at hub';
      const reply =
        language === 'hi'
          ? `ट्रक ${truck.number} अभी ${truck.status.replace(/_/g, ' ')} स्थिति में है। मार्ग: ${truck.trip ? `${truck.trip.origin} से ${truck.trip.destination}, ETA ${truck.trip.etaMinutes} मिनट` : 'हब पर खड़ा है'}।`
          : `Truck ${truck.number} is ${truck.status.replace(/_/g, ' ')}. Route: ${routeText}.`;
      store.addAudit({
        actor: actorName,
        action: 'SAATHI_LOCATE_TRUCK',
        targetId: truck.number,
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript,
        parsedIntent: `locate_truck:${truck.number}`,
        outcome: `Focused ${truck.number}`,
      });
      return {
        intent: 'locate_truck',
        params: { truckId: truck.id, truckNumber: truck.number, status: truck.status },
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        client_effect: { type: 'focus_truck', payload: { truckId: truck.id } },
        source: parsed.source,
      };
    }

    if (parsed.intent === 'summarize_today') {
      const incidents = store.getIncidents();
      const active = incidents.filter((i) => i.status !== 'resolved');
      const critical = active.filter((i) => i.needs_human || i.urgency === 'critical');
      const resolved = incidents.filter((i) => i.status === 'resolved');
      const highlight = active[0]
        ? ` Top active case: #${active[0].incidentNumber ?? 1} ${active[0].truckNumber} (${active[0].summary_english})`
        : '';
      const reply =
        language === 'hi'
          ? `आज कुल ${incidents.length} घटनाएँ दर्ज हुईं: ${active.length} सक्रिय, ${critical.length} गंभीर/एक्सीडेंट, और ${resolved.length} हल हो चुकी हैं।`
          : `Today's summary: ${incidents.length} total incidents — ${active.length} open (${critical.length} critical/human-escalation), ${resolved.length} resolved.${highlight}`;
      store.addAudit({
        actor: actorName,
        action: 'SAATHI_SUMMARIZE_TODAY',
        targetId: 'incidents',
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript,
        parsedIntent: 'summarize_today',
        outcome: `${incidents.length} incidents summarized`,
      });
      return {
        intent: 'summarize_today',
        params: {
          total: incidents.length,
          open: active.length,
          critical: critical.length,
          resolved: resolved.length,
        },
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        source: parsed.source,
      };
    }

    if (parsed.intent === 'brief_me') {
      const briefing = buildDailyBriefing({
        incidents: store.getIncidents(),
        tripLogs: store.getTripLogs(),
        trucks: store.getTrucks(),
        documents: store.getDocuments(),
        metrics: store.getMetrics(),
        language,
      });
      store.addAudit({
        actor: actorName,
        action: 'SAATHI_DAILY_BRIEFING',
        targetId: 'briefing',
        details: briefing.summaryText,
        category: 'voice',
        source: 'voice',
        transcript,
        parsedIntent: 'brief_me',
        outcome: 'Delivered daily briefing',
      });
      return {
        intent: 'brief_me',
        params: { briefing },
        reply_text: briefing.summaryText,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        source: parsed.source,
      };
    }

    if (parsed.intent === 'check_documents') {
      const docAnswer = answerDocumentVoiceQuery({
        query: transcript,
        language,
        documents: store.getDocuments(),
      });
      store.addAudit({
        actor: actorName,
        action: 'SAATHI_CHECK_DOCUMENTS',
        targetId: 'documents',
        details: docAnswer.replyText,
        category: 'voice',
        source: 'voice',
        transcript,
        parsedIntent: 'check_documents',
        outcome: `${docAnswer.matchedDocs.length} matching docs`,
      });
      return {
        intent: 'check_documents',
        params: { count: docAnswer.matchedDocs.length },
        reply_text: docAnswer.replyText,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        client_effect: { type: 'open_tab', payload: { tab: 'documents' } },
        source: parsed.source,
      };
    }

    if (parsed.intent === 'open_incident') {
      const inc =
        parsed.incidentRef !== undefined
          ? store.getIncidentByNumberOrId(parsed.incidentRef)
          : store.getIncidents().find((i) => i.status !== 'resolved');
      if (!inc) {
        const reply = `Incident #${parsed.incidentRef ?? '?'} was not found in today's records.`;
        store.addAudit({
          actor: actorName,
          action: 'SAATHI_OPEN_INCIDENT',
          targetId: String(parsed.incidentRef ?? ''),
          details: reply,
          category: 'voice',
          source: 'voice',
          transcript,
          parsedIntent: 'open_incident',
          outcome: 'not_found',
        });
        return {
          intent: 'open_incident',
          params: { incidentRef: parsed.incidentRef },
          reply_text: reply,
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          clarification_needed: true,
          source: parsed.source,
        };
      }
      const num = inc.incidentNumber ?? parsed.incidentRef ?? 1;
      const reply = `Opened incident #${num} for ${inc.truckNumber} at ${inc.location} (${inc.status.replace(/_/g, ' ')}): ${inc.summary_english}`;
      store.addAudit({
        actor: actorName,
        action: 'SAATHI_OPEN_INCIDENT',
        targetId: inc.id,
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript,
        parsedIntent: `open_incident:#${num}`,
        outcome: `Opened ${inc.id}`,
      });
      return {
        intent: 'open_incident',
        params: { incidentId: inc.id, incidentNumber: num },
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        client_effect: {
          type: 'open_incident',
          payload: { incidentId: inc.id, truckId: inc.truckId },
        },
        source: parsed.source,
      };
    }

    if (parsed.intent === 'open_latest_critical') {
      const incidents = store.getIncidents();
      const critical =
        incidents.find(
          (i) => i.status !== 'resolved' && (i.urgency === 'critical' || i.needs_human)
        ) ?? incidents.find((i) => i.status !== 'resolved');
      if (!critical) {
        const reply = 'There are no open critical or escalated incidents right now.';
        store.addAudit({
          actor: actorName,
          action: 'SAATHI_OPEN_CRITICAL',
          targetId: 'none',
          details: reply,
          category: 'voice',
          source: 'voice',
          transcript,
          parsedIntent: 'open_latest_critical',
          outcome: 'none_open',
        });
        return {
          intent: 'open_latest_critical',
          params: {},
          reply_text: reply,
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          source: parsed.source,
        };
      }
      const num = critical.incidentNumber ?? 1;
      const reply = `Opened critical incident #${num}: ${critical.truckNumber} at ${critical.location}. ${critical.summary_english}`;
      store.addAudit({
        actor: actorName,
        action: 'SAATHI_OPEN_CRITICAL',
        targetId: critical.id,
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript,
        parsedIntent: 'open_latest_critical',
        outcome: `Opened ${critical.id}`,
      });
      return {
        intent: 'open_latest_critical',
        params: { incidentId: critical.id, incidentNumber: num },
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        client_effect: {
          type: 'open_incident',
          payload: { incidentId: critical.id, truckId: critical.truckId },
        },
        source: parsed.source,
      };
    }

    if (parsed.intent === 'find_available_drivers') {
      const city =
        (parsed.cityName
          ? CITIES.find((c) => c.name.toLowerCase() === parsed.cityName!.toLowerCase())
          : undefined) ?? CITIES.find((c) => c.id === 'TMK')!;
      const available: ReplacementCandidate[] = store
        .getDrivers()
        .filter((d) => d.status === 'available')
        .map((d) => {
          const distanceKm = mapDistanceKm(d.location, { lat: city.lat, lng: city.lng });
          const score = Math.max(
            20,
            Math.round(100 - distanceKm * 0.25 - d.hoursDrivenToday * 4)
          );
          return {
            driver: d,
            score,
            distanceKm,
            languageMatch: true,
            reason: `${d.homeCity} (${distanceKm} km from ${city.name}), ${d.hoursDrivenToday}h driven today, speaks ${d.languages.join(', ').toUpperCase()}.`,
          };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);

      const summaryList = available
        .map(
          (c, i) =>
            `${i + 1}) ${c.driver.name} (${c.distanceKm} km away, ${c.driver.hoursDrivenToday}h driven)`
        )
        .join('; ');
      const reply =
        available.length > 0
          ? `Available drivers near ${city.name}: ${summaryList}.`
          : `No standby drivers are currently available near ${city.name}.`;

      store.addAudit({
        actor: actorName,
        action: 'SAATHI_AVAILABLE_DRIVERS',
        targetId: city.name,
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript,
        parsedIntent: `find_available_drivers:${city.name}`,
        outcome: `${available.length} candidates listed`,
      });
      return {
        intent: 'find_available_drivers',
        params: { city: city.name },
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        available_drivers: available,
        client_effect: {
          type: 'zoom_city',
          payload: { city: city.name, lat: city.lat, lng: city.lng },
        },
        source: parsed.source,
      };
    }

    if (parsed.intent === 'time_saved_metrics') {
      const m = store.getMetrics();
      const reply =
        language === 'hi'
          ? `आज Fleet Sarthi AI ने ${m.incidentsToday} घटनाओं में लगभग ${m.managerMinutesSaved} मैनेजर मिनट बचाए हैं (औसत समाधान समय ${m.avgResolutionMinutes} मिनट)।`
          : `We saved approximately ${m.managerMinutesSaved} manager minutes today across ${m.incidentsToday} incidents, with an average resolution time of ${m.avgResolutionMinutes} minutes.`;
      store.addAudit({
        actor: actorName,
        action: 'SAATHI_METRICS_READ',
        targetId: 'metrics',
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript,
        parsedIntent: 'time_saved_metrics',
        outcome: `${m.managerMinutesSaved} mins saved`,
      });
      return {
        intent: 'time_saved_metrics',
        params: {
          managerMinutesSaved: m.managerMinutesSaved,
          avgResolutionMinutes: m.avgResolutionMinutes,
        },
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        source: parsed.source,
      };
    }

    // WRITE Intents — NEVER execute here; validate, enforce safety, queue 10s confirmation!
    return this.prepareWriteConfirmation({
      parsed,
      transcript,
      language,
      managerId,
      actorName,
      store,
    });
  }

  private prepareWriteConfirmation(params: {
    parsed: ParsedSaathiIntent;
    transcript: string;
    language: Language;
    managerId: string;
    actorName: string;
    store: FleetStore;
  }): AssistantCommandResponse {
    const { parsed, transcript, language, managerId, actorName, store } = params;
    const drivers = store.getDrivers();
    const incidents = store.getIncidents();

    const findTargetIncident = (): Incident | undefined => {
      if (parsed.incidentRef !== undefined) {
        return store.getIncidentByNumberOrId(parsed.incidentRef);
      }
      if (parsed.truckNumber) {
        return (
          incidents.find(
            (i) => i.truckNumber.toUpperCase() === parsed.truckNumber && i.status !== 'resolved'
          ) ?? incidents.find((i) => i.truckNumber.toUpperCase() === parsed.truckNumber)
        );
      }
      return (
        incidents.find((i) => i.status === 'replacement_pending') ??
        incidents.find((i) => i.status !== 'resolved')
      );
    };

    // Resolve driver ambiguity for approve_replacement & call_driver
    let resolvedDriver: Driver | undefined;
    if (parsed.intent === 'approve_replacement' || parsed.intent === 'call_driver') {
      if (parsed.driverQuery) {
        const matches = resolveMatchingDrivers(parsed.driverQuery, drivers);
        if (matches.length > 1) {
          const names = matches.map((d) => d.name).join(', ');
          const reply = `I found ${matches.length} drivers matching "${parsed.driverQuery}": ${names}. Which full name did you mean?`;
          store.addAudit({
            actor: actorName,
            action: 'SAATHI_AMBIGUITY_CLARIFICATION',
            targetId: parsed.driverQuery,
            details: reply,
            category: 'voice',
            source: 'voice',
            transcript,
            parsedIntent: parsed.intent,
            outcome: 'ambiguous_driver_asked_clarification',
          });
          return {
            intent: 'clarify',
            params: { driverQuery: parsed.driverQuery, matches: matches.map((m) => m.name) },
            reply_text: reply,
            spoken_language: language,
            requires_confirmation: false,
            action_preview: null,
            clarification_needed: true,
            source: parsed.source,
          };
        }
        if (matches.length === 0) {
          const reply = `I couldn't find a driver named "${parsed.driverQuery}". Please check the driver's name.`;
          store.addAudit({
            actor: actorName,
            action: 'SAATHI_CLARIFICATION_REQUESTED',
            targetId: parsed.driverQuery,
            details: reply,
            category: 'voice',
            source: 'voice',
            transcript,
            parsedIntent: parsed.intent,
            outcome: 'driver_not_found',
          });
          return {
            intent: 'clarify',
            params: { driverQuery: parsed.driverQuery },
            reply_text: reply,
            spoken_language: language,
            requires_confirmation: false,
            action_preview: null,
            clarification_needed: true,
            source: parsed.source,
          };
        }
        resolvedDriver = matches[0];
      }
    }

    if (parsed.intent === 'approve_replacement') {
      const incident = findTargetIncident();
      if (!incident) {
        return {
          intent: 'clarify',
          params: {},
          reply_text: 'Please specify which open incident number you want to approve a replacement for.',
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          clarification_needed: true,
          source: parsed.source,
        };
      }
      if (this.isSafetyBlockedIncident(incident)) {
        const refusal = this.safetyRefusalMessage(incident, language);
        store.addAudit({
          actor: actorName,
          action: 'SAATHI_SAFETY_REFUSAL',
          targetId: incident.id,
          details: refusal,
          category: 'safety',
          source: 'voice',
          transcript,
          parsedIntent: 'approve_replacement',
          outcome: 'refused_accident_or_critical',
        });
        return {
          intent: 'refuse_safety',
          params: { incidentId: incident.id, issueType: incident.issue_type },
          reply_text: refusal,
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          source: parsed.source,
        };
      }
      if (!resolvedDriver) {
        const candidates = store.getReplacementsForIncident(incident.id);
        resolvedDriver = candidates[0]?.driver;
      }
      if (!resolvedDriver) {
        return {
          intent: 'clarify',
          params: { incidentId: incident.id },
          reply_text: `No available standby drivers found for ${incident.truckNumber}. Say "Escalate incident ${incident.incidentNumber ?? ''}" instead.`,
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          clarification_needed: true,
          source: parsed.source,
        };
      }

      const num = incident.incidentNumber ?? 1;
      return this.queueConfirmation({
        managerId,
        actorName,
        language,
        intent: 'approve_replacement',
        incidentId: incident.id,
        driverId: resolvedDriver.id,
        truckNumber: incident.truckNumber,
        transcript,
        source: parsed.source,
        preview: {
          title: `Approve ${resolvedDriver.name} for Incident #${num}`,
          description: `Assign ${resolvedDriver.name} (${resolvedDriver.homeCity}) as relief driver for ${incident.truckNumber} at ${incident.location} and start outreach call.`,
          targetLabel: `${incident.truckNumber} · Incident #${num}`,
          riskLevel: 'medium',
        },
        replyText:
          language === 'hi'
            ? `क्या आप घटना #${num} (${incident.truckNumber}) के लिए ${resolvedDriver.name} को बदली ड्राइवर के रूप में मंजूर करना चाहते हैं? 10 सेकंड में "Confirm" कहें।`
            : `Confirm approving ${resolvedDriver.name} as replacement driver for incident #${num} (${incident.truckNumber})? Say "Confirm" within 10 seconds.`,
        store,
      });
    }

    if (parsed.intent === 'reject_replacement') {
      const incident = findTargetIncident();
      if (!incident) {
        return {
          intent: 'clarify',
          params: {},
          reply_text: 'Please specify which incident replacement you want to skip.',
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          clarification_needed: true,
          source: parsed.source,
        };
      }
      if (this.isSafetyBlockedIncident(incident)) {
        const refusal = this.safetyRefusalMessage(incident, language);
        store.addAudit({
          actor: actorName,
          action: 'SAATHI_SAFETY_REFUSAL',
          targetId: incident.id,
          details: refusal,
          category: 'safety',
          source: 'voice',
          transcript,
          parsedIntent: 'reject_replacement',
          outcome: 'refused_accident_or_critical',
        });
        return {
          intent: 'refuse_safety',
          params: { incidentId: incident.id },
          reply_text: refusal,
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          source: parsed.source,
        };
      }
      const candidates = store.getReplacementsForIncident(incident.id);
      const targetDriverId =
        incident.outreachCandidateId ?? candidates[0]?.driver.id;
      const targetDriverName =
        drivers.find((d) => d.id === targetDriverId)?.name ?? 'current candidate';
      const num = incident.incidentNumber ?? 1;

      return this.queueConfirmation({
        managerId,
        actorName,
        language,
        intent: 'reject_replacement',
        incidentId: incident.id,
        driverId: targetDriverId,
        truckNumber: incident.truckNumber,
        transcript,
        source: parsed.source,
        preview: {
          title: `Skip ${targetDriverName} & try next driver`,
          description: `Reject ${targetDriverName} for incident #${num} (${incident.truckNumber}) and advance to the next ranked relief driver.`,
          targetLabel: `${incident.truckNumber} · Incident #${num}`,
          riskLevel: 'low',
        },
        replyText: `Confirm skipping ${targetDriverName} and advancing to the next driver for incident #${num}? Say "Confirm" within 10 seconds.`,
        store,
      });
    }

    if (parsed.intent === 'escalate_incident') {
      const incident = findTargetIncident();
      if (!incident) {
        return {
          intent: 'clarify',
          params: {},
          reply_text: 'Which incident number should I escalate?',
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          clarification_needed: true,
          source: parsed.source,
        };
      }
      const num = incident.incidentNumber ?? 1;
      return this.queueConfirmation({
        managerId,
        actorName,
        language,
        intent: 'escalate_incident',
        incidentId: incident.id,
        truckNumber: incident.truckNumber,
        transcript,
        source: parsed.source,
        preview: {
          title: `Escalate Incident #${num} (${incident.truckNumber})`,
          description: `Mark incident #${num} as human-escalated emergency and trigger the manager priority banner.`,
          targetLabel: `${incident.truckNumber} · Incident #${num}`,
          riskLevel: 'high',
        },
        replyText: `Confirm escalating incident #${num} (${incident.truckNumber}) to immediate human priority? Say "Confirm" within 10 seconds.`,
        store,
      });
    }

    if (parsed.intent === 'resolve_incident') {
      const incident = findTargetIncident();
      if (!incident) {
        return {
          intent: 'clarify',
          params: {},
          reply_text: 'Which incident number would you like to mark resolved?',
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          clarification_needed: true,
          source: parsed.source,
        };
      }
      if (this.isSafetyBlockedIncident(incident)) {
        const refusal = this.safetyRefusalMessage(incident, language);
        store.addAudit({
          actor: actorName,
          action: 'SAATHI_SAFETY_REFUSAL',
          targetId: incident.id,
          details: refusal,
          category: 'safety',
          source: 'voice',
          transcript,
          parsedIntent: 'resolve_incident',
          outcome: 'refused_accident_or_critical',
        });
        return {
          intent: 'refuse_safety',
          params: { incidentId: incident.id },
          reply_text: refusal,
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          source: parsed.source,
        };
      }
      const num = incident.incidentNumber ?? 1;
      return this.queueConfirmation({
        managerId,
        actorName,
        language,
        intent: 'resolve_incident',
        incidentId: incident.id,
        truckNumber: incident.truckNumber,
        transcript,
        source: parsed.source,
        preview: {
          title: `Mark Incident #${num} Resolved`,
          description: `Close incident #${num} (${incident.truckNumber}) and return the truck to active corridor status.`,
          targetLabel: `${incident.truckNumber} · Incident #${num}`,
          riskLevel: 'medium',
        },
        replyText: `Confirm marking incident #${num} (${incident.truckNumber}) as resolved? Say "Confirm" within 10 seconds.`,
        store,
      });
    }

    if (parsed.intent === 'call_driver') {
      if (!resolvedDriver) {
        return {
          intent: 'clarify',
          params: {},
          reply_text: 'Which driver would you like me to call?',
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          clarification_needed: true,
          source: parsed.source,
        };
      }
      return this.queueConfirmation({
        managerId,
        actorName,
        language,
        intent: 'call_driver',
        driverId: resolvedDriver.id,
        transcript,
        source: parsed.source,
        preview: {
          title: `Call ${resolvedDriver.name}`,
          description: `Place outbound dispatch call to ${resolvedDriver.name} at ${resolvedDriver.phone} (${resolvedDriver.location.city}).`,
          targetLabel: `${resolvedDriver.name} · ${resolvedDriver.phone}`,
          riskLevel: 'low',
        },
        replyText: `Confirm placing a call to ${resolvedDriver.name} at ${resolvedDriver.phone}? Say "Confirm" within 10 seconds.`,
        store,
      });
    }

    // draft_customer_delay
    const targetTruckNum =
      parsed.truckNumber ??
      findTargetIncident()?.truckNumber ??
      store.getTrucks().find((t) => t.status === 'delayed')?.number ??
      'KA01AB1234';
    const truck = store
      .getTrucks()
      .find((t) => t.number.toUpperCase() === targetTruckNum.toUpperCase());
    if (!truck) {
      return {
        intent: 'clarify',
        params: { truckNumber: targetTruckNum },
        reply_text: `Truck ${targetTruckNum} was not found. Which truck should I draft the customer delay update for?`,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        clarification_needed: true,
        source: parsed.source,
      };
    }

    return this.queueConfirmation({
      managerId,
      actorName,
      language,
      intent: 'draft_customer_delay',
      truckNumber: truck.number,
      transcript,
      source: parsed.source,
      preview: {
        title: `Draft Customer Delay Update for ${truck.number}`,
        description: `Generate a delay message draft for ${truck.trip?.destination ?? 'customer'} receiving desk. This creates a review draft only and is NEVER auto-sent.`,
        targetLabel: `${truck.number} · Draft Only`,
        riskLevel: 'low',
      },
      replyText: `Confirm preparing a customer delay update draft for truck ${truck.number}? It will not be sent automatically. Say "Confirm" within 10 seconds.`,
      store,
    });
  }

  private queueConfirmation(args: {
    managerId: string;
    actorName: string;
    language: Language;
    intent: PendingConfirmation['intent'];
    incidentId?: string;
    driverId?: string;
    truckNumber?: string;
    transcript: string;
    source: 'gemini' | 'rules';
    preview: {
      title: string;
      description: string;
      targetLabel: string;
      riskLevel: 'low' | 'medium' | 'high';
    };
    replyText: string;
    store: FleetStore;
  }): AssistantCommandResponse {
    const token = `conf-${crypto.randomBytes(8).toString('hex')}`;
    const expiresAt = this.now() + this.confirmationTtlMs;

    const pending: PendingConfirmation = {
      token,
      managerId: args.managerId,
      actorName: args.actorName,
      language: args.language,
      intent: args.intent,
      incidentId: args.incidentId,
      driverId: args.driverId,
      truckNumber: args.truckNumber,
      transcript: args.transcript,
      expiresAt,
    };

    this.pendingByToken.set(token, pending);
    this.latestTokenByManager.set(args.managerId, token);

    args.store.addAudit({
      actor: args.actorName,
      action: 'SAATHI_CONFIRMATION_PENDING',
      targetId: args.incidentId ?? args.truckNumber ?? args.driverId ?? args.intent,
      details: `${args.preview.title} — awaiting confirmation within 10s.`,
      category: 'voice',
      source: 'voice',
      transcript: args.transcript,
      parsedIntent: args.intent,
      outcome: 'awaiting_confirmation',
    });

    return {
      intent: args.intent,
      params: {
        incidentId: args.incidentId,
        driverId: args.driverId,
        truckNumber: args.truckNumber,
      },
      reply_text: args.replyText,
      spoken_language: args.language,
      requires_confirmation: true,
      action_preview: args.preview,
      confirmation_token: token,
      expires_at: expiresAt,
      source: args.source,
      executed: false,
    };
  }

  public confirmPending(params: {
    managerId: string;
    actorName: string;
    language: Language;
    store: FleetStore;
    token?: string;
    transcript?: string;
  }): AssistantCommandResponse {
    const { managerId, actorName, language, store, token, transcript } = params;
    const pending = this.getActivePending(managerId, token);

    if (!pending) {
      const reply = 'There is no pending action to confirm.';
      store.addAudit({
        actor: actorName,
        action: 'SAATHI_CONFIRM_NONE',
        targetId: 'none',
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript: transcript ?? 'confirm',
        parsedIntent: 'confirm_action',
        outcome: 'no_pending_action',
      });
      return {
        intent: 'confirm_action',
        params: {},
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        executed: false,
        source: 'rules',
      };
    }

    this.clearPending(pending);

    // Enforce 10-second confirmation timeout
    if (this.now() > pending.expiresAt) {
      const reply =
        'Confirmation window of 10 seconds expired. Action cancelled — no changes were made.';
      store.addAudit({
        actor: actorName,
        action: 'SAATHI_CONFIRMATION_EXPIRED',
        targetId: pending.incidentId ?? pending.truckNumber ?? pending.intent,
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript: transcript ?? 'confirm',
        parsedIntent: pending.intent,
        outcome: 'expired_aborted',
      });
      return {
        intent: pending.intent,
        params: {},
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        executed: false,
        expired: true,
        source: 'rules',
      };
    }

    // Re-check safety hold on execution as well
    if (pending.incidentId) {
      const inc = store.getIncidentById(pending.incidentId);
      if (
        inc &&
        this.isSafetyBlockedIncident(inc) &&
        pending.intent !== 'escalate_incident'
      ) {
        const refusal = this.safetyRefusalMessage(inc, language);
        store.addAudit({
          actor: actorName,
          action: 'SAATHI_SAFETY_REFUSAL',
          targetId: inc.id,
          details: refusal,
          category: 'safety',
          source: 'voice',
          transcript: transcript ?? 'confirm',
          parsedIntent: pending.intent,
          outcome: 'refused_accident_or_critical',
        });
        return {
          intent: 'refuse_safety',
          params: { incidentId: inc.id },
          reply_text: refusal,
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          executed: false,
          source: 'rules',
        };
      }
    }

    // Execute confirmed action & record 30s Undo snapshot
    const undoToken = `undo-${crypto.randomBytes(8).toString('hex')}`;
    const undoExpiresAt = this.now() + this.undoTtlMs;
    const actorTag = `${actorName} (Saathi Voice)`;

    if (pending.intent === 'approve_replacement' && pending.incidentId && pending.driverId) {
      const inc = store.getIncidentById(pending.incidentId);
      const snapshot = store.captureUndoSnapshot(
        'approve_replacement',
        `Approved replacement for ${pending.truckNumber ?? ''}`,
        {
          incidentId: pending.incidentId,
          driverId: pending.driverId,
          truckId: inc?.truckId,
        }
      );
      const result = store.approveReplacement(pending.incidentId, pending.driverId, {
        actor: actorTag,
      });
      if ('error' in result) {
        return {
          intent: 'approve_replacement',
          params: {},
          reply_text: result.error,
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          executed: false,
          source: 'rules',
        };
      }
      this.undoByToken.set(undoToken, {
        token: undoToken,
        managerId,
        snapshot,
        expiresAt: undoExpiresAt,
      });
      const reply = `Confirmed. Approved ${result.candidate.name} for ${result.incident.truckNumber}. Initiating outreach call now.`;
      store.addAudit({
        actor: actorTag,
        action: 'SAATHI_ACTION_CONFIRMED',
        targetId: result.incident.id,
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript: transcript ?? 'confirm',
        parsedIntent: 'approve_replacement',
        outcome: `Approved ${result.candidate.name}`,
      });
      return {
        intent: 'approve_replacement',
        params: {
          incidentId: result.incident.id,
          driverId: result.candidate.id,
          driverName: result.candidate.name,
        },
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        undo_token: undoToken,
        undo_expires_at: undoExpiresAt,
        client_effect: {
          type: 'open_incident',
          payload: { incidentId: result.incident.id, truckId: result.incident.truckId },
        },
        executed: true,
        source: 'rules',
      };
    }

    if (pending.intent === 'reject_replacement' && pending.incidentId) {
      const inc = store.getIncidentById(pending.incidentId);
      const snapshot = store.captureUndoSnapshot(
        'reject_replacement',
        `Rejected replacement candidate for ${pending.truckNumber ?? ''}`,
        {
          incidentId: pending.incidentId,
          driverId: pending.driverId,
          truckId: inc?.truckId,
        }
      );
      const out = store.rejectCandidate(pending.incidentId, pending.driverId, actorTag);
      if (!out) {
        return {
          intent: 'reject_replacement',
          params: {},
          reply_text: 'Incident no longer exists.',
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          executed: false,
          source: 'rules',
        };
      }
      this.undoByToken.set(undoToken, {
        token: undoToken,
        managerId,
        snapshot,
        expiresAt: undoExpiresAt,
      });
      const nextCand = out.remainingCandidates[0];
      const reply = nextCand
        ? `Confirmed. Skipped previous candidate for ${out.incident.truckNumber}. Next ranked driver is ${nextCand.driver.name} (${nextCand.distanceKm} km away).`
        : `Confirmed. Candidate skipped for ${out.incident.truckNumber}. No remaining candidates available.`;
      store.addAudit({
        actor: actorTag,
        action: 'SAATHI_ACTION_CONFIRMED',
        targetId: out.incident.id,
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript: transcript ?? 'confirm',
        parsedIntent: 'reject_replacement',
        outcome: nextCand ? `Next candidate ${nextCand.driver.name}` : 'No candidates left',
      });
      return {
        intent: 'reject_replacement',
        params: { incidentId: out.incident.id },
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        undo_token: undoToken,
        undo_expires_at: undoExpiresAt,
        client_effect: { type: 'refresh_state' },
        executed: true,
        source: 'rules',
      };
    }

    if (pending.intent === 'escalate_incident' && pending.incidentId) {
      const inc = store.getIncidentById(pending.incidentId);
      const snapshot = store.captureUndoSnapshot(
        'escalate_incident',
        `Escalated incident ${pending.truckNumber ?? ''}`,
        { incidentId: pending.incidentId, truckId: inc?.truckId }
      );
      const updated = store.escalateIncident(
        pending.incidentId,
        'Escalated by Manager via Saathi voice command.',
        actorTag
      );
      if (!updated) {
        return {
          intent: 'escalate_incident',
          params: {},
          reply_text: 'Incident not found.',
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          executed: false,
          source: 'rules',
        };
      }
      this.undoByToken.set(undoToken, {
        token: undoToken,
        managerId,
        snapshot,
        expiresAt: undoExpiresAt,
      });
      const reply = `Confirmed. Incident #${updated.incidentNumber ?? ''} (${updated.truckNumber}) is now escalated for immediate human handling.`;
      store.addAudit({
        actor: actorTag,
        action: 'SAATHI_ACTION_CONFIRMED',
        targetId: updated.id,
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript: transcript ?? 'confirm',
        parsedIntent: 'escalate_incident',
        outcome: 'Escalated',
      });
      return {
        intent: 'escalate_incident',
        params: { incidentId: updated.id },
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        undo_token: undoToken,
        undo_expires_at: undoExpiresAt,
        client_effect: {
          type: 'open_incident',
          payload: { incidentId: updated.id, truckId: updated.truckId },
        },
        executed: true,
        source: 'rules',
      };
    }

    if (pending.intent === 'resolve_incident' && pending.incidentId) {
      const inc = store.getIncidentById(pending.incidentId);
      const snapshot = store.captureUndoSnapshot(
        'resolve_incident',
        `Marked incident ${pending.truckNumber ?? ''} resolved`,
        { incidentId: pending.incidentId, truckId: inc?.truckId }
      );
      const updated = store.updateIncidentStatus(pending.incidentId, 'resolved', actorTag);
      if (!updated) {
        return {
          intent: 'resolve_incident',
          params: {},
          reply_text: 'Incident not found.',
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          executed: false,
          source: 'rules',
        };
      }
      this.undoByToken.set(undoToken, {
        token: undoToken,
        managerId,
        snapshot,
        expiresAt: undoExpiresAt,
      });
      const reply = `Confirmed. Incident #${updated.incidentNumber ?? ''} (${updated.truckNumber}) has been marked resolved.`;
      store.addAudit({
        actor: actorTag,
        action: 'SAATHI_ACTION_CONFIRMED',
        targetId: updated.id,
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript: transcript ?? 'confirm',
        parsedIntent: 'resolve_incident',
        outcome: 'Resolved',
      });
      return {
        intent: 'resolve_incident',
        params: { incidentId: updated.id },
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        undo_token: undoToken,
        undo_expires_at: undoExpiresAt,
        client_effect: { type: 'refresh_state' },
        executed: true,
        source: 'rules',
      };
    }

    if (pending.intent === 'call_driver' && pending.driverId) {
      const snapshot = store.captureUndoSnapshot(
        'call_driver',
        `Call to driver`,
        { driverId: pending.driverId }
      );
      const out = store.initiateDriverCall(pending.driverId, actorTag);
      if (!out) {
        return {
          intent: 'call_driver',
          params: {},
          reply_text: 'Driver not found.',
          spoken_language: language,
          requires_confirmation: false,
          action_preview: null,
          executed: false,
          source: 'rules',
        };
      }
      this.undoByToken.set(undoToken, {
        token: undoToken,
        managerId,
        snapshot,
        expiresAt: undoExpiresAt,
      });
      const reply = `Confirmed. Calling ${out.driver.name} at ${out.driver.phone} now.`;
      store.addAudit({
        actor: actorTag,
        action: 'SAATHI_ACTION_CONFIRMED',
        targetId: out.driver.id,
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript: transcript ?? 'confirm',
        parsedIntent: 'call_driver',
        outcome: `Calling ${out.driver.name}`,
      });
      return {
        intent: 'call_driver',
        params: {
          driverId: out.driver.id,
          driverName: out.driver.name,
          driverPhone: out.driver.phone,
        },
        reply_text: reply,
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        undo_token: undoToken,
        undo_expires_at: undoExpiresAt,
        client_effect: {
          type: 'call_driver',
          payload: {
            driverId: out.driver.id,
            driverName: out.driver.name,
            phone: out.driver.phone,
          },
        },
        executed: true,
        source: 'rules',
      };
    }

    // draft_customer_delay
    const draft: CustomerDraft | null = pending.truckNumber
      ? store.createCustomerDelayDraft(pending.truckNumber, actorTag)
      : null;
    if (!draft) {
      return {
        intent: 'draft_customer_delay',
        params: {},
        reply_text: 'Unable to draft customer delay update.',
        spoken_language: language,
        requires_confirmation: false,
        action_preview: null,
        executed: false,
        source: 'rules',
      };
    }
    const snapshot = store.captureUndoSnapshot(
      'draft_customer_delay',
      `Created delay draft for ${draft.truckNumber}`,
      { draftId: draft.id }
    );
    this.undoByToken.set(undoToken, {
      token: undoToken,
      managerId,
      snapshot,
      expiresAt: undoExpiresAt,
    });
    const reply = `Delay update draft prepared for ${draft.truckNumber}. Please review it in the assistant panel before sending — nothing was auto-sent.`;
    store.addAudit({
      actor: actorTag,
      action: 'SAATHI_ACTION_CONFIRMED',
      targetId: draft.truckNumber,
      details: reply,
      category: 'voice',
      source: 'voice',
      transcript: transcript ?? 'confirm',
      parsedIntent: 'draft_customer_delay',
      outcome: 'Draft created (not sent)',
    });
    return {
      intent: 'draft_customer_delay',
      params: { truckNumber: draft.truckNumber, draftId: draft.id },
      reply_text: reply,
      spoken_language: language,
      requires_confirmation: false,
      action_preview: null,
      customer_draft: draft,
      undo_token: undoToken,
      undo_expires_at: undoExpiresAt,
      client_effect: { type: 'refresh_state' },
      executed: true,
      source: 'rules',
    };
  }

  public cancelPending(params: {
    managerId: string;
    actorName: string;
    language: Language;
    store: FleetStore;
    token?: string;
    transcript?: string;
  }): AssistantCommandResponse {
    const pending = this.getActivePending(params.managerId, params.token);
    if (!pending) {
      return {
        intent: 'cancel_action',
        params: {},
        reply_text: 'No pending action to cancel.',
        spoken_language: params.language,
        requires_confirmation: false,
        action_preview: null,
        executed: false,
        source: 'rules',
      };
    }
    this.clearPending(pending);
    const reply = 'Action cancelled. No fleet changes were made.';
    params.store.addAudit({
      actor: params.actorName,
      action: 'SAATHI_ACTION_CANCELLED',
      targetId: pending.incidentId ?? pending.truckNumber ?? pending.intent,
      details: reply,
      category: 'voice',
      source: 'voice',
      transcript: params.transcript ?? 'cancel',
      parsedIntent: pending.intent,
      outcome: 'cancelled',
    });
    return {
      intent: 'cancel_action',
      params: {},
      reply_text: reply,
      spoken_language: params.language,
      requires_confirmation: false,
      action_preview: null,
      executed: false,
      source: 'rules',
    };
  }

  public undoAction(params: {
    undoToken: string;
    managerId: string;
    actorName: string;
    language: Language;
    store: FleetStore;
    transcript?: string;
  }): AssistantCommandResponse {
    const rec = this.undoByToken.get(params.undoToken);
    if (!rec || rec.managerId !== params.managerId) {
      return {
        intent: 'undo_action',
        params: {},
        reply_text: 'This action can no longer be undone.',
        spoken_language: params.language,
        requires_confirmation: false,
        action_preview: null,
        executed: false,
        source: 'rules',
      };
    }
    this.undoByToken.delete(params.undoToken);
    if (this.now() > rec.expiresAt) {
      const reply = 'The 30-second undo window has expired.';
      params.store.addAudit({
        actor: params.actorName,
        action: 'SAATHI_UNDO_EXPIRED',
        targetId: rec.snapshot.kind,
        details: reply,
        category: 'voice',
        source: 'voice',
        transcript: params.transcript ?? 'undo',
        parsedIntent: 'undo_action',
        outcome: 'undo_window_expired',
      });
      return {
        intent: 'undo_action',
        params: {},
        reply_text: reply,
        spoken_language: params.language,
        requires_confirmation: false,
        action_preview: null,
        executed: false,
        source: 'rules',
      };
    }

    params.store.restoreUndoSnapshot(rec.snapshot);
    const reply = `Undid action: ${rec.snapshot.summary}. Previous fleet state restored.`;
    params.store.addAudit({
      actor: `${params.actorName} (Saathi Voice)`,
      action: 'SAATHI_ACTION_UNDONE',
      targetId: rec.snapshot.incident?.id ?? rec.snapshot.draftId ?? rec.snapshot.kind,
      details: reply,
      category: 'voice',
      source: 'voice',
      transcript: params.transcript ?? 'undo',
      parsedIntent: 'undo_action',
      outcome: 'reverted',
    });
    return {
      intent: 'undo_action',
      params: { revertedKind: rec.snapshot.kind },
      reply_text: reply,
      spoken_language: params.language,
      requires_confirmation: false,
      action_preview: null,
      client_effect: { type: 'refresh_state' },
      executed: true,
      source: 'rules',
    };
  }
}
