import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import {
  Driver,
  IssueType,
  Language,
  Truck,
  Urgency,
  VoiceParseResult,
} from '../../shared/types.js';
import { resolveLocationOnMap } from '../data/corridors.js';

const TRUCK_NUMBER_REGEX =
  /\b([A-Z]{2})[\s-]?(\d{2})[\s-]?([A-Z]{1,2})[\s-]?(\d{4})\b/i;

// Multilingual rules covering Hindi, Kannada, English, Tamil, Telugu (+ Hinglish/Kanglish)
const ISSUE_KEYWORDS: Record<IssueType, string[]> = {
  accident: [
    // English
    'accident', 'crash', 'collision', 'collided', 'overturned', 'injured', 'hurt', 'ambulance', 'police',
    // Hindi / Hinglish
    'takkar', 'thok', 'bheed', 'टक्कर', 'एक्सीडेंट', 'एक्सिडेंट', 'दुर्घटना', 'घायल', 'अस्पताल',
    // Kannada
    'ಅಪಘಾತ', 'ಆಕ್ಸಿಡೆಂಟ್', 'ಡಿಕ್ಕಿ', 'ಗಾಯ',
    // Tamil
    'விபத்து', 'மோதல்', 'காயம்', 'ஆம்புலன்ஸ்', 'ஆக்சிடென்ட்',
    // Telugu
    'ప్రమాదం', 'యాక్సిడెంట్', 'ఢీకొట్టింది', 'గాయం', 'ఆసుపత్రి',
  ],
  breakdown: [
    // English
    'breakdown', 'broke down', 'puncture', 'tyre', 'tire', 'engine', 'brake', 'clutch', 'radiator',
    'battery', 'overheat', 'smoke', 'stalled',
    // Hindi / Hinglish
    'kharab', 'kharaab', 'band ho', 'band pad', 'fata', 'खराब', 'बंद', 'टायर', 'पंक्चर', 'इंजन', 'ब्रेक', 'धुआं',
    // Kannada
    'ಕೆಟ್ಟು', 'ಕೆಟ್ಟಿದೆ', 'ಪಂಕ್ಚರ್', 'ಟೈರ್', 'ಎಂಜಿನ್', 'ಬ್ರೇಕ್', 'ನಿಂತಿದೆ',
    // Tamil
    'பழுதாகி', 'பஞ்சர்', 'டயர்', 'இன்ஜின்', 'பிரೇக்', 'புகை', 'நின்றுவிட்டது', 'கெட்டுவிட்டது',
    // Telugu
    'చెడిపోయింది', 'పంక్చర్', 'టైర్', 'ఇంజిన్', 'బ్రేక్', 'పొగ', 'ఆగిపోయింది', 'బ్రేక్‌డౌన్',
  ],
  driver_unavailable: [
    // English
    'unavailable', 'sick', 'fever', 'ill', 'emergency', 'leave', 'relief', 'replace', "can't drive", 'cannot drive',
    // Hindi / Hinglish
    'bukhar', 'tabiyat', 'beemar', 'bimar', 'chutti', 'chhutti', 'nahi chala', 'बुखार', 'तबीयत', 'बीमार', 'छुट्टी', 'नहीं चला', 'बदली',
    // Kannada
    'ಹುಷಾರಿಲ್ಲ', 'ಜ್ವರ', 'ಆರೋಗ್ಯ', 'ರಜೆ', 'ಓಡಿಸಲು ಆಗಲ್ಲ', 'ಬದಲಿ',
    // Tamil
    'காய்ச்சல்', 'உடல்நிலை', 'ஓட்ட முடியாது', 'விடுப்பு', 'மாற்று ஓட்டுநர்', 'டிரைவர் இல்லை',
    // Telugu
    'జ్వరం', 'ఆరోగ్యం', 'నడపలేను', 'సెలవు', 'మరో డ్రైవర్', 'బదులు డ్రైవర్',
  ],
  missing_goods: [
    // English
    'missing', 'shortage', 'short', 'stolen', 'theft', 'seal broken', 'damaged cargo', 'box missing',
    // Hindi / Hinglish
    'chori', 'gayab', 'kam hai', 'chhuta', 'चोरी', 'गायब', 'कम', 'बॉक्स', 'सामान',
    // Kannada
    'ಕಾಣೆಯಾಗಿದೆ', 'ಕಳ್ಳತನ', 'ಕಡಿಮೆ', 'ಬಾಕ್ಸ್', 'ಸಾಮಾನು',
    // Tamil
    'காணவில்லை', 'திருட்டு', 'குறைவு', 'பொருள்', 'பெட்டி',
    // Telugu
    'కనిపించడం లేదు', 'దొంగతనం', 'తక్కువ', 'సరుకు', 'బాక్స్',
  ],
  delay: [
    // English
    'delay', 'delayed', 'late', 'traffic', 'jam', 'toll', 'checkpost', 'rain', 'weather', 'stuck', 'slow',
    // Hindi / Hinglish
    'deri', 'ruka', 'jaam', 'barish', 'जाम', 'देरी', 'लेट', 'टोल', 'बारिश', 'रुका',
    // Kannada
    'ಟ್ರಾಫಿಕ್', 'ಜಾಮ್', 'ತಡ', 'ಮಳೆ', 'ಟೋಲ್',
    // Tamil
    'டிராபிக்', 'தாமதம்', 'நெரிசல்', 'மழை', 'டோல்', 'மெதுவாக',
    // Telugu
    'ట్రాఫిక్', 'ఆలస్యం', 'జామ్', 'వర్షం', 'టోల్', 'లేట్',
  ],
  sos: [
    'sos', 'emergency help', 'help me', 'save me',
    'madad', 'bachao', 'बचाओ', 'मदद',
    'sahaya', 'ಸಹಾಯ', 'ಕಾಪಾಡಿ',
  ],
  other: [],
};

const CRITICAL_HINTS = [
  'fire', 'aag', 'आग', 'ಬೆಂಕಿ', 'தீ', 'మంట',
  'injured', 'घायल', 'ಗಾಯ', 'காயம்', 'గాయం',
  'highway block', 'police', 'ambulance', 'perishable', 'pharma', 'dairy',
  'urgent', 'bahut zaroori', 'जल्दी', 'ತುರ್ತು', 'அவசரம்', 'అత్యవసరం',
];

export function extractTruckNumber(transcript: string): string | null {
  const match = transcript.toUpperCase().match(TRUCK_NUMBER_REGEX);
  if (!match) return null;
  return `${match[1]}${match[2]}${match[3]}${match[4]}`;
}

export function detectIssueType(transcript: string): {
  issue_type: IssueType;
  matchedKeywords: number;
} {
  const lower = transcript.toLowerCase();
  const priorityOrder: IssueType[] = [
    'sos',
    'accident',
    'missing_goods',
    'driver_unavailable',
    'breakdown',
    'delay',
  ];

  let bestType: IssueType = 'other';
  let bestCount = 0;

  for (const type of priorityOrder) {
    const kws = ISSUE_KEYWORDS[type];
    let count = 0;
    for (const kw of kws) {
      if (lower.includes(kw)) {
        count += 1;
      }
    }
    if (count > bestCount) {
      bestCount = count;
      bestType = type;
    }
  }

  return { issue_type: bestType, matchedKeywords: bestCount };
}

export function scoreUrgency(
  issueType: IssueType,
  transcript: string,
  truck: Truck | null
): Urgency {
  const lower = transcript.toLowerCase();
  if (issueType === 'sos' || issueType === 'accident') return 'critical';
  if (CRITICAL_HINTS.some((h) => lower.includes(h))) return 'critical';

  if (
    issueType === 'breakdown' &&
    truck?.trip?.cargo &&
    /pharma|dairy|produce|frozen/i.test(truck.trip.cargo)
  ) {
    return 'critical';
  }

  if (
    issueType === 'breakdown' ||
    issueType === 'driver_unavailable' ||
    issueType === 'missing_goods'
  ) {
    return 'high';
  }
  if (issueType === 'delay') return 'medium';
  return 'low';
}

export function buildReadbackText(params: {
  language: Language;
  truckNumber: string;
  location: string;
  issueType: IssueType;
  needsHuman: boolean;
}): string {
  const { language, truckNumber, location, issueType, needsHuman } = params;

  if (needsHuman && (issueType === 'accident' || issueType === 'sos')) {
    if (language === 'hi') {
      return `समझ गया। ट्रक ${truckNumber}, स्थान ${location}, दुर्घटना की सूचना मिली है। हम तुरंत आपको आपके मैनेजर से जोड़ रहे हैं। क्या यह सही है?`;
    }
    if (language === 'kn') {
      return `ಅರ್ಥವಾಯಿತು. ಟ್ರಕ್ ${truckNumber}, ಸ್ಥಳ ${location}, ಅಪಘಾತ ವರದಿಯಾಗಿದೆ. ಈಗಲೇ ನಿಮ್ಮ ಮ್ಯಾನೇಜರ್‌ಗೆ ಸಂಪರ್ಕಿಸುತ್ತಿದ್ದೇವೆ. ಇದು ಸರಿಯೇ?`;
    }
    if (language === 'ta') {
      return `புரிந்தது. லாரி ${truckNumber}, இடம் ${location}, விபத்து தகவல் பதிவாகியுள்ளது. உடனே உங்கள் மேலாளருடன் இணைக்கிறோம். இது சரியா?`;
    }
    if (language === 'te') {
      return `అర్థమైంది. ట్రక్ ${truckNumber}, స్థలం ${location}, ప్రమాద సమాచారం అందింది. వెంటనే మిమ్మల్ని మీ మేనేజర్‌తో కలుపుతున్నాము. ఇది సరైనదేనా?`;
    }
    return `Understood. Truck ${truckNumber} near ${location} reported an accident. Connecting you to your manager now. Please confirm.`;
  }

  const issueLabels: Record<
    IssueType,
    Partial<Record<Language, string>> & { en: string }
  > = {
    breakdown: {
      hi: 'गाड़ी खराब / ब्रेकडाउन',
      kn: 'ವಾಹನ ಬ್ರೇಕ್‌ಡೌನ್',
      ta: 'வாகன பழுது (பிரேக்டவுன்)',
      te: 'వాహనం బ్రేక్‌డౌన్',
      en: 'vehicle breakdown',
    },
    driver_unavailable: {
      hi: 'ड्राइवर उपलब्ध नहीं / तबीयत खराब',
      kn: 'ಚಾಲಕ ಲಭ್ಯವಿಲ್ಲ / ಅನಾರೋಗ್ಯ',
      ta: 'ஓட்டுநர் உடல்நலக்குறைவு / மாற்று தேவை',
      te: 'డ్రైవర్ అందుబాటులో లేరు',
      en: 'driver unavailable',
    },
    delay: {
      hi: 'ट्रैफिक या देरी',
      kn: 'ಟ್ರಾಫಿಕ್ ಅಥವಾ ವಿಳಂಬ',
      ta: 'போக்குவரத்து தாமதம்',
      te: 'ట్రాఫిక్ ఆలస్యం',
      en: 'route delay',
    },
    missing_goods: {
      hi: 'सामान कम या गायब',
      kn: 'ಸಾಮಾನು ಕಾಣೆಯಾಗಿದೆ',
      ta: 'சரக்கு காணவில்லை',
      te: 'సరుకు కనిపించడం లేదు',
      en: 'missing cargo',
    },
    accident: {
      hi: 'दुर्घटना',
      kn: 'ಅಪಘಾತ',
      ta: 'விபத்து',
      te: 'ప్రమాదం',
      en: 'accident',
    },
    sos: {
      hi: 'आपातकालीन SOS',
      kn: 'ತುರ್ತು SOS',
      ta: 'அவசர SOS',
      te: 'అత్యవసర SOS',
      en: 'emergency SOS',
    },
    other: {
      hi: 'सड़क सहायता अनुरोध',
      kn: 'ಸಹಾಯ ವಿನಂತಿ',
      ta: 'சாலை உதவி கோரிக்கை',
      te: 'సహాయ అభ్యర్థన',
      en: 'roadside assistance request',
    },
  };

  const label = issueLabels[issueType][language] ?? issueLabels[issueType].en;

  if (language === 'hi') {
    return `समझ गया। ट्रक ${truckNumber}, स्थान ${location}, समस्या: ${label}। क्या मैं यह मैनेजर को भेज दूं?`;
  }
  if (language === 'kn') {
    return `ಅರ್ಥವಾಯಿತು. ಟ್ರಕ್ ${truckNumber}, ಸ್ಥಳ ${location}, ಸಮಸ್ಯೆ: ${label}. ಇದನ್ನು ಮ್ಯಾನೇಜರ್‌ಗೆ ಕಳುಹಿಸಲೇ?`;
  }
  if (language === 'ta') {
    return `புரிந்தது. லாரி ${truckNumber}, இடம் ${location}, பிரச்சனை: ${label}. இதை மேலாளருக்கு அனுப்பலாமா?`;
  }
  if (language === 'te') {
    return `అర్థమైంది. ట్రక్ ${truckNumber}, స్థలం ${location}, సమస్య: ${label}. దీనిని మేనేజర్‌కు పంపమంటారా?`;
  }
  return `Understood. Truck ${truckNumber} near ${location} has a ${label}. Should I notify the manager now?`;
}

export function buildEnglishSummary(params: {
  truckNumber: string;
  driverName: string;
  location: string;
  issueType: IssueType;
  cargo?: string;
}): string {
  const issuePhrase: Record<IssueType, string> = {
    breakdown: 'suffered a mechanical/tyre breakdown',
    driver_unavailable: 'needs immediate driver relief (driver unavailable)',
    delay: 'is experiencing a corridor delay',
    missing_goods: 'reported missing or short cargo',
    accident: 'reported a road accident requiring immediate human escalation',
    sos: 'triggered an urgent SOS emergency alert requiring immediate manager attention',
    other: 'reported an operational issue needing review',
  };
  const cargoNote = params.cargo ? ` carrying ${params.cargo}` : '';
  return `${params.truckNumber}${cargoNote} (Driver: ${params.driverName}) ${issuePhrase[params.issueType]} near ${params.location}.`;
}

export function parseWithRules(params: {
  transcript: string;
  language: Language;
  driverId?: string;
  trucks: Truck[];
  drivers: Driver[];
}): VoiceParseResult {
  const { transcript, language, driverId, trucks, drivers } = params;
  const trimmed = transcript.trim();

  const extractedNumber = extractTruckNumber(trimmed);
  let matchedTruck: Truck | null = null;
  if (extractedNumber) {
    matchedTruck =
      trucks.find(
        (t) => t.number.replace(/[^A-Z0-9]/gi, '').toUpperCase() === extractedNumber
      ) ?? null;
  }

  let matchedDriver: Driver | null = null;
  if (driverId) {
    matchedDriver = drivers.find((d) => d.id === driverId) ?? null;
  }
  if (!matchedDriver) {
    const lower = trimmed.toLowerCase();
    matchedDriver =
      drivers.find((d) => lower.includes(d.name.toLowerCase().split(' ')[0])) ??
      null;
  }
  if (!matchedTruck && matchedDriver?.truckId) {
    matchedTruck = trucks.find((t) => t.id === matchedDriver!.truckId) ?? null;
  }
  if (!matchedDriver && matchedTruck?.driverId) {
    matchedDriver = drivers.find((d) => d.id === matchedTruck!.driverId) ?? null;
  }

  const resolvedTruck = matchedTruck ?? trucks[0] ?? null;
  const resolvedDriver =
    matchedDriver ??
    (resolvedTruck?.driverId
      ? drivers.find((d) => d.id === resolvedTruck.driverId) ?? drivers[0] ?? null
      : drivers[0] ?? null);

  const { issue_type, matchedKeywords } = detectIssueType(trimmed);
  const locationInfo = resolveLocationOnMap(trimmed);
  const hasExplicitLocation = !locationInfo.city.includes('Unconfirmed');

  const urgency = scoreUrgency(issue_type, trimmed, resolvedTruck);

  let confidence = 0.52;
  if (matchedKeywords > 0) confidence += 0.22;
  if (matchedKeywords > 1) confidence += 0.08;
  if (extractedNumber || matchedTruck) confidence += 0.08;
  if (hasExplicitLocation) confidence += 0.08;
  if (trimmed.length < 10) confidence -= 0.15;
  if (issue_type === 'other') confidence = Math.min(confidence, 0.58);
  confidence = Math.round(Math.max(0.35, Math.min(0.96, confidence)) * 100) / 100;

  const needs_human =
    issue_type === 'accident' || urgency === 'critical' || confidence < 0.7;

  const truckNumber = resolvedTruck?.number ?? extractedNumber ?? 'KA01AB1234';
  const driverName = resolvedDriver?.name ?? 'Fleet Driver';
  const locationLabel = hasExplicitLocation
    ? locationInfo.city
    : resolvedTruck?.trip
      ? `${resolvedTruck.trip.origin}–${resolvedTruck.trip.destination} Corridor`
      : locationInfo.city;
  const locationCoords = hasExplicitLocation
    ? {
        lat: locationInfo.lat,
        lng: locationInfo.lng,
        x: locationInfo.x,
        y: locationInfo.y,
      }
    : resolvedTruck?.position
      ? {
          lat: resolvedTruck.position.lat,
          lng: resolvedTruck.position.lng,
          x: resolvedTruck.position.x,
          y: resolvedTruck.position.y,
        }
      : {
          lat: locationInfo.lat,
          lng: locationInfo.lng,
          x: locationInfo.x,
          y: locationInfo.y,
        };

  const summary_english = buildEnglishSummary({
    truckNumber,
    driverName,
    location: locationLabel,
    issueType: issue_type,
    cargo: resolvedTruck?.trip?.cargo,
  });

  const readback_text = buildReadbackText({
    language,
    truckNumber,
    location: locationLabel,
    issueType: issue_type,
    needsHuman: needs_human,
  });

  return {
    driver: resolvedDriver,
    truck: resolvedTruck,
    trip: resolvedTruck?.trip ?? null,
    location: locationLabel,
    locationCoords,
    issue_type,
    urgency,
    summary_english,
    needs_human,
    confidence,
    readback_text,
    readback_language: language,
    parser_source: 'rules',
  };
}

const GeminiParseSchema = z.object({
  truckNumber: z.string().nullable().optional(),
  location: z.string(),
  issue_type: z.enum([
    'breakdown',
    'driver_unavailable',
    'delay',
    'missing_goods',
    'accident',
    'sos',
    'other',
  ]),
  urgency: z.enum(['low', 'medium', 'high', 'critical']),
  summary_english: z.string(),
  confidence: z.number().min(0).max(1),
  readback_text: z.string(),
});

const LANG_FULL_NAME: Record<Language, string> = {
  hi: 'Hindi (Devanagari)',
  kn: 'Kannada',
  en: 'English',
  ta: 'Tamil',
  te: 'Telugu',
  mr: 'Marathi',
  ml: 'Malayalam',
  bn: 'Bengali',
  gu: 'Gujarati',
  pa: 'Punjabi',
};

export async function parseVoiceTranscript(params: {
  transcript: string;
  language: Language;
  driverId?: string;
  trucks: Truck[];
  drivers: Driver[];
}): Promise<VoiceParseResult> {
  const baseline = parseWithRules(params);
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    return baseline;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const langName = LANG_FULL_NAME[params.language] ?? 'English';
    const knownTrucks = params.trucks.map((t) => t.number).join(', ');
    const prompt = `Extract structured fleet incident telemetry from this driver voice report.
Language spoken: ${langName}
Driver transcript: "${params.transcript}"
Known fleet trucks: ${knownTrucks}
Known South India cities/highways: Bengaluru, Tumakuru, Hosur, Mysuru, Chennai, Hyderabad, Salem, Coimbatore, NH48, NH44, NH275, NH544.

Return concise JSON:
- truckNumber: exact matching truck registration if spoken, else null
- location: city or highway mentioned (in English)
- issue_type: one of breakdown, driver_unavailable, delay, missing_goods, accident, other
- urgency: one of low, medium, high, critical
- summary_english: 1 crisp sentence in English for fleet manager (max 25 words)
- confidence: 0.0 to 1.0
- readback_text: short 1-2 sentence confirmation spoken back to the driver in ${langName}.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            truckNumber: { type: Type.STRING, nullable: true },
            location: { type: Type.STRING },
            issue_type: { type: Type.STRING },
            urgency: { type: Type.STRING },
            summary_english: { type: Type.STRING },
            confidence: { type: Type.NUMBER },
            readback_text: { type: Type.STRING },
          },
          required: [
            'location',
            'issue_type',
            'urgency',
            'summary_english',
            'confidence',
            'readback_text',
          ],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) return baseline;

    const parsedJson = JSON.parse(rawText);
    const validated = GeminiParseSchema.safeParse(parsedJson);
    if (!validated.success) {
      return baseline;
    }

    const g = validated.data;
    const cleanedNum = g.truckNumber
      ? g.truckNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase()
      : null;
    const truck =
      (cleanedNum
        ? params.trucks.find((t) => t.number.toUpperCase() === cleanedNum)
        : undefined) ?? baseline.truck;

    const driver =
      (truck?.driverId
        ? params.drivers.find((d) => d.id === truck.driverId)
        : undefined) ?? baseline.driver;

    const locCoords = resolveLocationOnMap(`${g.location} ${params.transcript}`);
    const locationCoords = !locCoords.city.includes('Unconfirmed')
      ? {
          lat: locCoords.lat,
          lng: locCoords.lng,
          x: locCoords.x,
          y: locCoords.y,
        }
      : baseline.locationCoords;

    const needs_human =
      g.issue_type === 'accident' ||
      g.urgency === 'critical' ||
      g.confidence < 0.7;

    return {
      driver,
      truck,
      trip: truck?.trip ?? baseline.trip,
      location: g.location || baseline.location,
      locationCoords,
      issue_type: g.issue_type,
      urgency: g.urgency,
      summary_english: g.summary_english || baseline.summary_english,
      needs_human,
      confidence: Math.round(g.confidence * 100) / 100,
      readback_text:
        needs_human && g.issue_type === 'accident'
          ? buildReadbackText({
              language: params.language,
              truckNumber: truck?.number ?? 'Truck',
              location: g.location || baseline.location,
              issueType: g.issue_type,
              needsHuman: true,
            })
          : g.readback_text || baseline.readback_text,
      readback_language: params.language,
      parser_source: 'gemini',
    };
  } catch {
    return baseline;
  }
}
