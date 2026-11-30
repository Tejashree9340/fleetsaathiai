import { FunctionDeclaration, GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import {
  DriverAssistantIntent,
  DriverAssistantResponse,
  FleetDocument,
  Language,
  NearbyPlace,
  PlaceCategory,
} from '../../shared/types.js';
import { getDriverStrings } from '../../src/i18n/driverStrings.js';
import { answerDocumentVoiceQuery } from './operationsEngine.js';
import { defaultPlacesService, haversineKm, PlacesService } from './placesService.js';

export function parseDriverAssistantRules(
  transcript: string,
  hasPendingHospitalAlert: boolean
): { intent: DriverAssistantIntent; confidence: number; source: 'rules' } {
  const clean = transcript.trim();
  const lower = clean.toLowerCase();

  // Confirm / Cancel pending hospital alert to manager
  if (
    hasPendingHospitalAlert &&
    /^(yes|yeah|yep|ok|okay|confirm|tell manager|alert manager|haan|ha|हाँ|हां|ಹೌದು|ಸರಿ|ஆம்|అవును)[.! ]*$/i.test(
      clean
    )
  ) {
    return { intent: 'confirm_hospital_alert', confidence: 0.97, source: 'rules' };
  }
  if (
    hasPendingHospitalAlert &&
    /^(no|cancel|nope|don't|mat|nahi|नहीं|ಬೇಡ|வேண்டாம்|వద్దు)[.! ]*$/i.test(clean)
  ) {
    return { intent: 'cancel_hospital_alert', confidence: 0.97, source: 'rules' };
  }

  // Spoken SOS trigger ("help", "SOS", "madad", "bachao", "sahaya")
  if (
    /^(help|sos|emergency)[.! ]*$/i.test(clean) ||
    /\b(sos|bachao|madad|sahaya|बचाओ|मदद करो|ಸಹಾಯ)\b/i.test(lower)
  ) {
    return { intent: 'sos_trigger', confidence: 0.96, source: 'rules' };
  }

  // Document validity / expiry / upload / missing check
  if (
    /(permit|insurance|licen[cs]e|fitness|puc|rc|document|documents|paper|papers|uploaded|missing.*doc|कागज़|कागज|परमिट|बीमा|लाइसेंस|अपलोड|ದಾಖಲೆ|ಪರ್ಮಿಟ್|ವಿಮೆ|ಪರವಾನಗಿ|ಅಪ್‌ಲೋಡ್)/i.test(
      lower
    )
  ) {
    return { intent: 'check_documents', confidence: 0.94, source: 'rules' };
  }

  // Navigate to selected place
  if (
    /^(navigate|open directions|directions|start navigation|rasta dikhao|रास्ता दिखाओ|दिशा|ನ್ಯಾವಿಗೇಟ್|வழிகாட்டு|నావిగేట్)/i.test(
      lower
    ) ||
    /\b(say navigate|open google maps|start route)\b/i.test(lower)
  ) {
    return { intent: 'navigate_place', confidence: 0.94, source: 'rules' };
  }

  // Nearest hospital (English, Hindi, Hinglish, Kannada, Tamil, Telugu)
  if (
    /(hospital|clinic|doctor|medical|emergency|ambulance|अस्पताल|हॉस्पिटल|दवाखाना|डॉक्टर|ಆಸ್ಪತ್ರೆ|ಮದ್ದು|மருத்துவமனை|டாக்டர்|ఆసుపత్రి|డాక్టర్|tabiyat|injury|chot)/i.test(
      lower
    )
  ) {
    return { intent: 'nearest_hospital', confidence: 0.95, source: 'rules' };
  }

  // Nearest petrol bunk / fuel
  if (
    /(petrol|diesel|fuel|bunk|pump|gas station|petrol pump|paas ka petrol|hattira petrol|पेट्रोल|डीजल|पंप|बंक|ಪೆಟ್ರೋಲ್|ಡೀಸೆಲ್|ಬಂಕ್|பெட்ரோல்|டீசல்|పెట్రోల్|డీజిల్)/i.test(
      lower
    )
  ) {
    return { intent: 'nearest_fuel', confidence: 0.95, source: 'rules' };
  }

  // Nearest hotel / dhaba / food / tea
  if (
    /(hotel|dhaba|restaurant|food|eat|khana|tea|chai|lunch|dinner|tiffin|rest|होटल|ढाबा|खाना|चाय|ಹೋಟೆಲ್|ಊಟ|உணவகம்|டீ|హోటల్|భోజనం)/i.test(
      lower
    )
  ) {
    return { intent: 'nearest_hotel', confidence: 0.93, source: 'rules' };
  }

  // Nearest truck parking / lay-by
  if (
    /(parking|rest stop|lay-by|truck stop|park|पार्किंग|रुकना|ಪಾರ್ಕಿಂಗ್|நிறுத்தம்|పార్కింగ్)/i.test(
      lower
    )
  ) {
    return { intent: 'nearest_parking', confidence: 0.9, source: 'rules' };
  }

  // How far is the drop?
  if (
    /(how far.*drop|distance.*drop|drop.*far|kitna.*door|kitni.*door|eta.*drop|drop.*eta|एटा|कितनी दूर|ಎಷ್ಟು ದೂರ|எவ்வளவு தூரம்|ఎంత దూరం)/i.test(
      lower
    )
  ) {
    return { intent: 'drop_distance', confidence: 0.93, source: 'rules' };
  }

  // Where is my pickup?
  if (
    /(pickup|pick up|origin|loading point|पिकअप|लोडिंग|ಪಿಕಪ್|பிக்கப்|పికప్)/i.test(
      lower
    )
  ) {
    return { intent: 'locate_pickup', confidence: 0.92, source: 'rules' };
  }

  // Where is my drop?
  if (
    /(drop|destination|unloading|delivery point|ड्रॉप|मंज़िल|ಡ್ರಾಪ್|டிராப்|డ్రాప్)/i.test(
      lower
    )
  ) {
    return { intent: 'locate_drop', confidence: 0.92, source: 'rules' };
  }

  if (clean.split(/\s+/).length <= 2) {
    return { intent: 'clarify', confidence: 0.45, source: 'rules' };
  }

  return { intent: 'unknown', confidence: 0.65, source: 'rules' };
}

const DRIVER_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'nearest_fuel',
    description: 'Find the nearest petrol bunk / diesel station to the driver.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'nearest_hospital',
    description: 'Find the nearest hospital or clinic and offer urgent manager alert.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'nearest_hotel',
    description: 'Find the nearest highway hotel or dhaba.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'nearest_parking',
    description: 'Find the nearest truck parking / HGV rest stop.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'locate_pickup',
    description: 'Show and fly map to the trip pickup location.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'locate_drop',
    description: 'Show and fly map to the trip drop location.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'drop_distance',
    description: 'Calculate remaining distance and ETA to the drop destination.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'navigate_place',
    description: 'Open navigation directions for the highlighted stop.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
];

const AllowedGeminiIntents = z.enum([
  'nearest_fuel',
  'nearest_hospital',
  'nearest_hotel',
  'nearest_parking',
  'locate_pickup',
  'locate_drop',
  'drop_distance',
  'navigate_place',
]);

async function tryDriverIntentGemini(
  transcript: string
): Promise<{ intent: DriverAssistantIntent; confidence: number; source: 'gemini' } | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `You are FleetSaathi Driver Map Voice Assistant for Indian truck drivers (English, Hindi, Hinglish, Kannada, Tamil, Telugu).
Map the driver's spoken request to one function call if applicable.
Utterance: "${transcript}"`,
      config: {
        tools: [{ functionDeclarations: DRIVER_TOOL_DECLARATIONS }],
      },
    });
    const fnName = resp.functionCalls?.[0]?.name;
    const valid = AllowedGeminiIntents.safeParse(fnName);
    if (!valid.success) return null;
    return { intent: valid.data, confidence: 0.92, source: 'gemini' };
  } catch {
    return null;
  }
}

function localizedPlaceReply(
  lang: Language,
  category: PlaceCategory,
  place: NearbyPlace
): string {
  const dist = `${place.distanceKm} km`;
  if (category === 'hospital') {
    const phonePart = place.phone ? ` Phone: ${place.phone}.` : '';
    if (lang === 'hi') {
      return `सबसे नज़दीकी अस्पताल ${place.name} है, यहाँ से ${dist} दूर।${place.phone ? ` फ़ोन: ${place.phone}।` : ''} क्या मैं आपके मैनेजर को तुरंत अलर्ट करूँ? "हाँ" बोलें।`;
    }
    if (lang === 'kn') {
      return `ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆ ${place.name}, ${dist} ದೂರದಲ್ಲಿದೆ.${place.phone ? ` ಫೋನ್: ${place.phone}.` : ''} ನಿಮ್ಮ ಮ್ಯಾನೇಜರ್‌ಗೆ ತಿಳಿಸಬೇಕೇ? "ಹೌದು" ಎಂದು ಹೇಳಿ.`;
    }
    if (lang === 'ta') {
      return `அருகிலுள்ள மருத்துவமனை ${place.name} (${dist} தூரத்தில்).${place.phone ? ` தொலைபேசி: ${place.phone}.` : ''} மேலாளருக்கு தெரிவிக்க "ஆம்" என்று சொல்லுங்கள்.`;
    }
    if (lang === 'te') {
      return `దగ్గరలోని ఆసుపత్రి ${place.name}, ${dist} దూరంలో ఉంది.${place.phone ? ` ఫోన్: ${place.phone}.` : ''} మేనేజర్‌కు సమాచారం పంపాలా? "అవును" అని చెప్పండి.`;
    }
    return `Nearest hospital is ${place.name}, ${dist} away.${phonePart} Say "Yes" to alert your manager, or say "Navigate" for directions.`;
  }

  if (lang === 'hi') {
    const catHi =
      category === 'fuel' ? 'पेट्रोल पंप' : category === 'hotel' ? 'होटल/ढाबा' : 'ट्रक पार्किंग';
    return `सबसे नज़दीकी ${catHi} ${place.name} है, ${dist} दूर। रास्ता खोलने के लिए "नेविगेट" बोलें।`;
  }
  if (lang === 'kn') {
    const catKn =
      category === 'fuel' ? 'ಪೆಟ್ರೋಲ್ ಬಂಕ್' : category === 'hotel' ? 'ಹೋಟೆಲ್/ಢಾಬಾ' : 'ಪಾರ್ಕಿಂಗ್';
    return `ಹತ್ತಿರದ ${catKn} ${place.name}, ${dist} ದೂರದಲ್ಲಿದೆ. ದಾರಿಗಾಗಿ "ನ್ಯಾವಿಗೇಟ್" ಎಂದು ಹೇಳಿ.`;
  }
  const catEn =
    category === 'fuel'
      ? 'petrol bunk'
      : category === 'hotel'
        ? 'hotel or dhaba'
        : 'truck parking stop';
  return `Nearest ${catEn} is ${place.name}, ${dist} away. Say "Navigate" to open directions.`;
}

export interface HandleDriverCommandInput {
  transcript: string;
  language: Language;
  lat: number;
  lng: number;
  radiusKm?: number;
  truckNumber?: string;
  pickupName?: string;
  pickupLat?: number;
  pickupLng?: number;
  dropName?: string;
  dropLat?: number;
  dropLng?: number;
  etaMinutes?: number;
  hasPendingHospitalAlert?: boolean;
  placesService?: PlacesService;
  documents?: FleetDocument[];
  driverId?: string;
  truckId?: string;
}

export async function handleDriverAssistantCommand(
  input: HandleDriverCommandInput
): Promise<DriverAssistantResponse> {
  const {
    transcript,
    language,
    lat,
    lng,
    radiusKm = 10,
    truckNumber = 'KA01AB1234',
    pickupName = 'Bengaluru',
    pickupLat = 12.9716,
    pickupLng = 77.5946,
    dropName = 'Tumakuru',
    dropLat = 13.3379,
    dropLng = 77.1173,
    etaMinutes = 48,
    hasPendingHospitalAlert = false,
    placesService = defaultPlacesService,
    documents = [],
    driverId,
    truckId,
  } = input;

  let parsed: {
    intent: DriverAssistantIntent;
    confidence: number;
    source: 'gemini' | 'rules';
  } = parseDriverAssistantRules(transcript, hasPendingHospitalAlert);
  if (
    parsed.intent === 'unknown' ||
    parsed.intent === 'clarify'
  ) {
    const gem = await tryDriverIntentGemini(transcript);
    if (gem) parsed = gem;
  }

  if (parsed.intent === 'confirm_hospital_alert') {
    const langStrings = getDriverStrings(language);
    const reply =
      language === 'hi'
        ? 'ठीक है, मैनेजर को मेडिकल सहायता अलर्ट भेजने के लिए पुष्टि तैयार कर दी है। कृपया स्क्रीन पर Yes दबाएं।'
        : `${langStrings.readbackTitle}: Confirm alerting your fleet manager now?`;
    return {
      intent: 'confirm_hospital_alert',
      reply_text: reply,
      spoken_language: language,
      client_effect: { type: 'trigger_hospital_incident' },
      source: parsed.source,
    };
  }

  if (parsed.intent === 'cancel_hospital_alert') {
    return {
      intent: 'cancel_hospital_alert',
      reply_text:
        language === 'hi'
          ? 'ठीक है, मैनेजर अलर्ट रद्द कर दिया गया है।'
          : 'Okay, manager alert cancelled. Stay safe.',
      spoken_language: language,
      client_effect: { type: 'none' },
      source: parsed.source,
    };
  }

  if (parsed.intent === 'sos_trigger') {
    const reply =
      language === 'hi'
        ? 'SOS आपातकालीन उलटी गिनती शुरू हो रही है। रद्द करने के लिए स्क्रीन पर Cancel दबाएं।'
        : language === 'kn'
          ? 'SOS ತುರ್ತು ಎಣಿಕೆ ಪ್ರಾರಂಭವಾಗಿದೆ. ರದ್ದು ಮಾಡಲು Cancel ಒತ್ತಿರಿ.'
          : 'Starting 5-second SOS emergency alert countdown. Tap Cancel to stop.';
    return {
      intent: 'sos_trigger',
      reply_text: reply,
      spoken_language: language,
      client_effect: { type: 'none' },
      source: parsed.source,
    };
  }

  if (parsed.intent === 'check_documents') {
    const docAnswer = answerDocumentVoiceQuery({
      query: transcript,
      language,
      documents,
      driverId,
      truckId,
    });
    return {
      intent: 'check_documents',
      reply_text: docAnswer.replyText,
      spoken_language: language,
      client_effect: { type: 'none' },
      source: parsed.source,
    };
  }

  if (parsed.intent === 'navigate_place') {
    return {
      intent: 'navigate_place',
      reply_text:
        language === 'hi'
          ? 'दिशा-निर्देश मैप खोल रहा हूँ।'
          : language === 'kn'
            ? 'ನ್ಯಾವಿಗೇಷನ್ ದಾರಿ ತೆರೆಯಲಾಗುತ್ತಿದೆ.'
            : 'Opening turn-by-turn directions in Google Maps.',
      spoken_language: language,
      client_effect: { type: 'navigate_place' },
      source: parsed.source,
    };
  }

  if (
    parsed.intent === 'nearest_fuel' ||
    parsed.intent === 'nearest_hotel' ||
    parsed.intent === 'nearest_hospital' ||
    parsed.intent === 'nearest_parking'
  ) {
    const category: PlaceCategory =
      parsed.intent === 'nearest_fuel'
        ? 'fuel'
        : parsed.intent === 'nearest_hotel'
          ? 'hotel'
          : parsed.intent === 'nearest_parking'
            ? 'parking'
            : 'hospital';

    const lookup = await placesService.getNearbyPlaces({
      lat,
      lng,
      radiusKm: Math.max(radiusKm, 10),
      types: [category],
    });

    const nearest = lookup.places[0];
    if (!nearest) {
      return {
        intent: parsed.intent,
        reply_text:
          language === 'hi'
            ? 'इस क्षेत्र में कोई नज़दीकी स्थान नहीं मिला, कृपया दायरा बढ़ाएं।'
            : 'No matching stop found nearby. Try widening the radius to 10 km.',
        spoken_language: language,
        places: [],
        source: parsed.source,
      };
    }

    const reply = localizedPlaceReply(language, category, nearest);
    const isHospital = category === 'hospital';

    const hospitalReadback =
      language === 'hi'
        ? `ट्रक ${truckNumber}: ड्राइवर ने नज़दीकी अस्पताल ${nearest.name} (${nearest.distanceKm} किमी) मांगा है। मैनेजर को सूचित करें?`
        : `Truck ${truckNumber}: Driver requested nearest hospital ${nearest.name} (${nearest.distanceKm} km away). Alert your manager now?`;

    return {
      intent: parsed.intent,
      reply_text: reply,
      spoken_language: language,
      place: nearest,
      places: lookup.places.slice(0, 5),
      requires_manager_alert_confirmation: isHospital,
      pending_alert_payload: isHospital
        ? {
            issue_type: 'driver_unavailable',
            urgency: 'high',
            summary_english: `${truckNumber} driver requested nearest hospital (${nearest.name}, ${nearest.distanceKm} km away).`,
            readback_text: hospitalReadback,
            location: `${nearest.name} (${nearest.distanceKm} km from truck)`,
            place: nearest,
          }
        : undefined,
      client_effect: {
        type: 'fly_place',
        payload: { placeId: nearest.id, lat: nearest.lat, lng: nearest.lng, category },
      },
      source: parsed.source,
    };
  }

  if (parsed.intent === 'locate_pickup') {
    const dist = haversineKm(lat, lng, pickupLat, pickupLng);
    const reply =
      language === 'hi'
        ? `आपका पिकअप स्थान ${pickupName} है, जो यहाँ से लगभग ${dist} किमी दूर है।`
        : `Your pickup point is ${pickupName}, about ${dist} km from your current position.`;
    return {
      intent: 'locate_pickup',
      reply_text: reply,
      spoken_language: language,
      client_effect: {
        type: 'fly_pickup',
        payload: { lat: pickupLat, lng: pickupLng, name: pickupName },
      },
      source: parsed.source,
    };
  }

  if (parsed.intent === 'locate_drop' || parsed.intent === 'drop_distance') {
    const dist = haversineKm(lat, lng, dropLat, dropLng);
    const reply =
      language === 'hi'
        ? `आपका ड्रॉप स्थान ${dropName} है, यहाँ से लगभग ${dist} किमी दूर। अनुमानित समय ${etaMinutes} मिनट है।`
        : `Your drop destination ${dropName} is ${dist} km away, estimated ${etaMinutes} minutes remaining.`;
    return {
      intent: parsed.intent,
      reply_text: reply,
      spoken_language: language,
      client_effect: {
        type: 'fly_drop',
        payload: { lat: dropLat, lng: dropLng, name: dropName, distanceKm: dist },
      },
      source: parsed.source,
    };
  }

  return {
    intent: parsed.intent,
    reply_text:
      language === 'hi'
        ? 'आप बोल सकते हैं: "पास का पेट्रोल पंप कहाँ है", "नज़दीकी अस्पताल", "होटल या ढाबा", या "ड्रॉप कितनी दूर है"।'
        : 'You can say: "Nearest petrol bunk", "Nearest hospital", "Nearest dhaba", or "How far is the drop?"',
    spoken_language: language,
    source: parsed.source,
  };
}
