import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import { Language, TripReport } from '../../shared/types.js';

const NUMBER_WORDS: Record<string, number> = {
  // English
  zero: 0,
  none: 0,
  no: 0,
  nil: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
  // Hindi / Hinglish
  shunya: 0,
  ek: 1,
  do: 2,
  teen: 3,
  chaar: 4,
  char: 4,
  paanch: 5,
  panch: 5,
  chhah: 6,
  che: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  bees: 20,
  tees: 30,
  chalis: 40,
  pachas: 50,
  saath: 60,
  sattar: 70,
  assi: 80,
  nabbe: 90,
  sau: 100,
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पाँच: 5,
  पांच: 5,
  छह: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  दस: 10,
  पंद्रह: 15,
  बीस: 20,
  तीस: 30,
  चालीस: 40,
  पचास: 50,
  साठ: 60,
  सत्तर: 70,
  अस्सी: 80,
  पचासी: 85,
  नब्बे: 90,
  सौ: 100,
  pachasi: 85,
  // Kannada (script + transliterated)
  sonne: 0,
  ondu: 1,
  eradu: 2,
  mooru: 3,
  naalku: 4,
  aidu: 5,
  aaru: 6,
  elu: 7,
  entu: 8,
  ombattu: 9,
  hattu: 10,
  ಒಂದು: 1,
  ಎರಡು: 2,
  ಮೂರು: 3,
  ನಾಲ್ಕು: 4,
  ಐದು: 5,
  ಆರು: 6,
  ಏಳು: 7,
  ಎಂಟು: 8,
  ಒಂಬತ್ತು: 9,
  ಹತ್ತು: 10,
  ಇಪ್ಪತ್ತು: 20,
  ಮೂವತ್ತು: 30,
  ನಲವತ್ತು: 40,
  ಐವತ್ತು: 50,
  ಅರವತ್ತು: 60,
  ಎಪ್ಪತ್ತು: 70,
  ಎಂಬತ್ತು: 80,
  ಎಂಭತ್ತೈದು: 85,
  ತೊಂಬತ್ತು: 90,
  ನೂರು: 100,
};

function parseTokenNumber(token: string): number | null {
  const clean = token.trim().toLowerCase();
  if (/^\d+(?:\.\d+)?$/.test(clean)) return Number(clean);
  if (clean in NUMBER_WORDS) return NUMBER_WORDS[clean];
  return null;
}

export function normalizeSpokenNumbers(text: string): string {
  // Replace standalone number words (ASCII or Unicode word boundaries) with digits for easy metric extraction
  const tokens = text.split(/(\s+|,|।|\.)/);
  return tokens
    .map((tok) => {
      const val = parseTokenNumber(tok);
      return val !== null ? String(val) : tok;
    })
    .join('');
}

function extractMetricBeforeOrAfter(
  normalized: string,
  keywordsPattern: RegExp
): number | null {
  // e.g., "2 bags damaged" or "damaged 2 bags" or "85 litres fuel" or "fuel 85"
  const afterRegex = new RegExp(
    `(?:${keywordsPattern.source})[^\\d]{0,16}(\\d+(?:\\.\\d+)?)`,
    'i'
  );
  const beforeRegex = new RegExp(
    `(\\d+(?:\\.\\d+)?)\\s*(?:bags?|boxes?|crates?|cartons?|items?|packets?|litres?|liters?|l|km|mins?|minutes?|बोरी|बोरियां|बोरियाँ|पेटी|डिब्बे|नग|घंटे|मिनट|लीटर|ಬಾಕ್ಸ್|ಚೀಲ|ಚೀಲಗಳು|ಲೀಟರ್|ನಿಮಿಷ)?\\s*(?:${keywordsPattern.source})`,
    'i'
  );
  const m1 = normalized.match(beforeRegex);
  if (m1) return Number(m1[1]);
  const m2 = normalized.match(afterRegex);
  if (m2) return Number(m2[1]);
  return null;
}

function buildTripReadback(params: {
  lang: Language;
  damagedCount: number;
  shortageCount: number;
  fuelLitres: number | null;
  delayMinutes: number;
  needsClarification: boolean;
  clarifyingQuestion?: string;
}): string {
  if (params.needsClarification && params.clarifyingQuestion) {
    return params.clarifyingQuestion;
  }

  const { lang, damagedCount, shortageCount, fuelLitres, delayMinutes } = params;
  if (lang === 'hi') {
    const parts = [
      'ट्रिप पूरी हुई',
      `${damagedCount} सामान क्षतिग्रस्त`,
      shortageCount > 0 ? `${shortageCount} सामान कम` : '',
      fuelLitres !== null ? `${fuelLitres} लीटर ईंधन` : '',
      delayMinutes > 0 ? `${delayMinutes} मिनट देरी` : '',
    ].filter(Boolean);
    return `मैंने समझा: ${parts.join(', ')}। क्या यह सही है?`;
  }

  if (lang === 'kn') {
    const parts = [
      'ಟ್ರಿಪ್ ಪೂರ್ಣಗೊಂಡಿದೆ',
      `${damagedCount} ವಸ್ತು ಹಾನಿ`,
      shortageCount > 0 ? `${shortageCount} ಕಡಿಮೆ` : '',
      fuelLitres !== null ? `${fuelLitres} ಲೀಟರ್ ಇಂಧನ` : '',
      delayMinutes > 0 ? `${delayMinutes} ನಿಮಿಷ ತಡ` : '',
    ].filter(Boolean);
    return `ನಾನು ಅರ್ಥಮಾಡಿಕೊಂಡಿದ್ದು: ${parts.join(', ')}. ಇದು ಸರಿಯೇ?`;
  }

  const parts = [
    'Trip complete',
    `${damagedCount} ${damagedCount === 1 ? 'item' : 'items'} damaged`,
    shortageCount > 0 ? `${shortageCount} short` : '',
    fuelLitres !== null ? `${fuelLitres} litres fuel` : '',
    delayMinutes > 0 ? `${delayMinutes} min delay` : '',
  ].filter(Boolean);
  return `I understood: ${parts.join(', ')}. Correct?`;
}

function buildClarifyingQuestion(lang: Language): string {
  if (lang === 'hi') {
    return 'कृपया स्पष्ट बताएं: क्या कोई सामान क्षतिग्रस्त या कम हुआ, और कितना लीटर डीज़ल भरवाया गया?';
  }
  if (lang === 'kn') {
    return 'ದಯವಿಟ್ಟು ಸ್ಪಷ್ಟಪಡಿಸಿ: ಎಷ್ಟು ಬಾಕ್ಸ್ ಹಾನಿಯಾಗಿದೆ ಅಥವಾ ಕಡಿಮೆಯಾಗಿದೆ, ಮತ್ತು ಎಷ್ಟು ಲೀಟರ್ ಡೀಸೆಲ್ ಹಾಕಲಾಗಿದೆ?';
  }
  return 'Could you clarify if any items were damaged or short, and how many litres of fuel were filled?';
}

export interface ParseTripReportInput {
  transcript: string;
  language: Language;
  tripId: string;
  truckId: string;
  truckNumber: string;
  driverId: string | null;
  driverName: string;
  routeLabel: string;
  cargo: string;
  clientMutationId?: string;
}

export interface ParsedTripReportDraft {
  report: Omit<TripReport, 'id' | 'createdAt'>;
}

const GeminiTripSchema = z.object({
  damaged_count: z.number().int().min(0).max(999),
  damaged_note: z.string(),
  shortage_count: z.number().int().min(0).max(999),
  shortage_note: z.string(),
  fuel_litres: z.number().min(0).max(2000).nullable(),
  odometer_km: z.number().min(0).max(9999999).nullable(),
  delay_minutes: z.number().int().min(0).max(1440),
  notes: z.string(),
  confidence: z.number().min(0).max(1),
});

async function tryGeminiTripParse(
  transcript: string,
  language: Language
): Promise<z.infer<typeof GeminiTripSchema> | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Parse this Indian truck driver's spoken trip-end completion report (${language}) into structured fields.
Convert spoken number words in English, Hindi, or Kannada to integers.
Transcript: "${transcript}"`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            damaged_count: { type: Type.INTEGER },
            damaged_note: { type: Type.STRING },
            shortage_count: { type: Type.INTEGER },
            shortage_note: { type: Type.STRING },
            fuel_litres: { type: Type.NUMBER, nullable: true },
            odometer_km: { type: Type.NUMBER, nullable: true },
            delay_minutes: { type: Type.INTEGER },
            notes: { type: Type.STRING },
            confidence: { type: Type.NUMBER },
          },
          required: [
            'damaged_count',
            'damaged_note',
            'shortage_count',
            'shortage_note',
            'delay_minutes',
            'notes',
            'confidence',
          ],
        },
      },
    });

    const raw = JSON.parse(resp.text ?? '{}');
    const parsed = GeminiTripSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function parseTripEndTranscript(
  input: ParseTripReportInput
): Promise<ParsedTripReportDraft> {
  const clean = input.transcript.trim();
  const normalized = normalizeSpokenNumbers(clean);
  const lower = normalized.toLowerCase();

  const geminiResult = await tryGeminiTripParse(clean, input.language);
  if (geminiResult) {
    const needsClarification = geminiResult.confidence < 0.7;
    const clarifyingQuestion = needsClarification
      ? buildClarifyingQuestion(input.language)
      : undefined;
    const readback = buildTripReadback({
      lang: input.language,
      damagedCount: geminiResult.damaged_count,
      shortageCount: geminiResult.shortage_count,
      fuelLitres: geminiResult.fuel_litres,
      delayMinutes: geminiResult.delay_minutes,
      needsClarification,
      clarifyingQuestion,
    });
    return {
      report: {
        tripId: input.tripId,
        truckId: input.truckId,
        truckNumber: input.truckNumber,
        driverId: input.driverId,
        driverName: input.driverName,
        routeLabel: input.routeLabel,
        cargo: input.cargo,
        status: 'completed',
        damaged_items: {
          count: geminiResult.damaged_count,
          note: geminiResult.damaged_note || (geminiResult.damaged_count === 0 ? 'None' : `${geminiResult.damaged_count} damaged`),
        },
        shortage: {
          count: geminiResult.shortage_count,
          note: geminiResult.shortage_note || (geminiResult.shortage_count === 0 ? 'None' : `${geminiResult.shortage_count} short`),
        },
        fuel_litres: geminiResult.fuel_litres,
        odometer_km: geminiResult.odometer_km,
        delay_minutes: geminiResult.delay_minutes,
        notes: geminiResult.notes || clean,
        transcript: clean,
        language: input.language,
        confidence: geminiResult.confidence,
        needs_clarification: needsClarification,
        clarifying_question: clarifyingQuestion,
        readback_text: readback,
        parser_source: 'gemini',
        clientMutationId: input.clientMutationId,
      },
    };
  }

  // Keyless rule-based parser
  const hasExplicitNoDamage =
    /(no damage|zero damage|0 damage|none damaged|all good|no broken|saaman theek|क्षति नहीं|कोई नुकसान नहीं|ಹಾನಿ ಇಲ್ಲ)/i.test(
      lower
    );
  let damagedCount =
    extractMetricBeforeOrAfter(
      normalized,
      /(?:damaged|damage|broken|leaking|torn|toot|नुकसान|खराब|क्षतिग्रस्त|ಹಾನಿ|ಹಾಳಾಗಿದೆ|ಹಾಳಾಗಿ|ಹಾಳು|ಒಡೆದ)/i
    ) ?? 0;
  if (hasExplicitNoDamage) damagedCount = 0;

  const hasExplicitNoShortage =
    /(no shortage|zero shortage|0 short|nothing missing|full load|पूरा सामान|ಕಡಿಮೆ ಇಲ್ಲ)/i.test(
      lower
    );
  let shortageCount =
    extractMetricBeforeOrAfter(
      normalized,
      /(?:short|shortage|missing|less|kam|कम|गायब|ಕಡಿಮೆ|ಕಾಣೆ)/i
    ) ?? 0;
  if (hasExplicitNoShortage) shortageCount = 0;

  const fuelLitres = extractMetricBeforeOrAfter(
    normalized,
    /(?:fuel|diesel|petrol|litres|liters|litre|liter|डीजल|ईंधन|लीटर|ಡೀಸೆಲ್|ಇಂಧನ|ಲೀಟರ್)/i
  );

  const odometerKm = extractMetricBeforeOrAfter(
    normalized,
    /(?:odometer|odo|reading|meter|मीटर|रीडिंग|ಓಡೋಮೀಟರ್)/i
  );

  const delayMinutes =
    extractMetricBeforeOrAfter(
      normalized,
      /(?:delay|delayed|late|wait|देरी|लेट|मिनट|ತಡ|ನಿಮಿಷ)/i
    ) ?? 0;

  const hasCompletionCue =
    /(complete|completed|reached|unloaded|delivered|finished|done|trip end|पहुँच|पूरी|पूरा|मुकम्मल|ಮುಗಿದಿದೆ|ತಲುಪಿದೆ|ಪೂರ್ಣ)/i.test(
      lower
    );

  const signalCount =
    (hasCompletionCue ? 1 : 0) +
    (fuelLitres !== null ? 1 : 0) +
    (damagedCount > 0 || hasExplicitNoDamage ? 1 : 0) +
    (shortageCount > 0 || hasExplicitNoShortage ? 1 : 0) +
    (delayMinutes > 0 ? 1 : 0) +
    (odometerKm !== null ? 1 : 0);

  let confidence = 0.52;
  if (signalCount >= 3) confidence = 0.93;
  else if (signalCount === 2) confidence = 0.86;
  else if (signalCount === 1 && clean.split(/\s+/).length >= 3) confidence = 0.74;
  else if (clean.split(/\s+/).length <= 2 && signalCount === 0) confidence = 0.42;

  const needsClarification = confidence < 0.7;
  const clarifyingQuestion = needsClarification
    ? buildClarifyingQuestion(input.language)
    : undefined;

  const readback = buildTripReadback({
    lang: input.language,
    damagedCount,
    shortageCount,
    fuelLitres,
    delayMinutes,
    needsClarification,
    clarifyingQuestion,
  });

  return {
    report: {
      tripId: input.tripId,
      truckId: input.truckId,
      truckNumber: input.truckNumber,
      driverId: input.driverId,
      driverName: input.driverName,
      routeLabel: input.routeLabel,
      cargo: input.cargo,
      status: 'completed',
      damaged_items: {
        count: damagedCount,
        note:
          damagedCount > 0
            ? `${damagedCount} item(s) reported damaged in voice report`
            : 'None',
      },
      shortage: {
        count: shortageCount,
        note:
          shortageCount > 0
            ? `${shortageCount} item(s) short-landed`
            : 'None',
      },
      fuel_litres: fuelLitres,
      odometer_km: odometerKm,
      delay_minutes: delayMinutes,
      notes: clean,
      transcript: clean,
      language: input.language,
      confidence,
      needs_clarification: needsClarification,
      clarifying_question: clarifyingQuestion,
      readback_text: readback,
      parser_source: 'rules',
      clientMutationId: input.clientMutationId,
    },
  };
}
