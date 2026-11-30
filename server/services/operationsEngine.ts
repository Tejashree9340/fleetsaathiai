import { GoogleGenAI } from '@google/genai';
import {
  CustomerDelayDraft,
  DailyBriefing,
  DocumentReminderDraft,
  DocumentType,
  Driver,
  DriverSupportInsight,
  FleetDocument,
  FleetMetrics,
  Incident,
  Language,
  ShareFormatRequest,
  ShareFormatResponse,
  TripReport,
  Truck,
} from '../../shared/types.js';

const DOC_TYPE_LABELS: Record<DocumentType, Record<'en' | 'hi' | 'kn', string>> = {
  driving_licence: {
    en: 'Driving Licence',
    hi: 'ड्राइविंग लाइसेंस',
    kn: 'ಚಾಲನಾ ಪರವಾನಗಿ',
  },
  rc: {
    en: 'RC (Registration Certificate)',
    hi: 'आरसी (पंजीकरण प्रमाणपत्र)',
    kn: 'ಆರ್‌ಸಿ (ನೋಂದಣಿ ಪ್ರಮಾಣಪತ್ರ)',
  },
  insurance: {
    en: 'Motor Insurance',
    hi: 'वाहन बीमा',
    kn: 'ವಾಹನ ವಿಮೆ',
  },
  permit: {
    en: 'National / State Permit',
    hi: 'परमिट',
    kn: 'ಪರ್ಮಿಟ್',
  },
  fitness_certificate: {
    en: 'Fitness Certificate (FC)',
    hi: 'फ़िटनेस प्रमाणपत्र',
    kn: 'ಫಿಟ್‌ನೆಸ್ ಪ್ರಮಾಣಪತ್ರ',
  },
  puc: {
    en: 'PUC (Pollution Under Control)',
    hi: 'पीयूसी (प्रदूषण प्रमाणपत्र)',
    kn: 'ಪಿಯುಸಿ ಪ್ರಮಾಣಪತ್ರ',
  },
  other: {
    en: 'Other Document',
    hi: 'अन्य दस्तावेज़',
    kn: 'ಇತರ ದಾಖಲೆ',
  },
};

export function formatDocTypeLabel(docType: DocumentType, lang: Language): string {
  const key = lang === 'hi' || lang === 'kn' ? lang : 'en';
  return DOC_TYPE_LABELS[docType][key];
}

/**
 * Strips any phone numbers (Indian mobile/landline or generic international digits)
 * so third-party phone numbers are never included in WhatsApp share text.
 */
export function stripPhoneNumbers(text: string): string {
  return text
    .replace(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/g, '[phone omitted]')
    .replace(/\+?\d[\d\s()-]{7,}\d/g, (m) => {
      // Preserve vehicle registrations or ISO dates, strip long phone-like sequences
      const digitsOnly = m.replace(/\D/g, '');
      if (digitsOnly.length >= 9) return '[phone omitted]';
      return m;
    });
}

export function buildDailyBriefing(params: {
  incidents: Incident[];
  tripLogs: TripReport[];
  trucks: Truck[];
  documents: FleetDocument[];
  metrics: FleetMetrics;
  language: Language;
  nowMs?: number;
}): DailyBriefing {
  const { incidents, tripLogs, trucks, documents, metrics, language } = params;
  const nowMs = params.nowMs ?? Date.now();
  const cutoffMs = nowMs - 48 * 3_600_000;

  const recentIncidents = incidents.filter(
    (i) => new Date(i.createdAt).getTime() >= cutoffMs
  );
  const incidentsByType: Record<string, number> = {};
  const incidentsByUrgency: Record<string, number> = {};
  for (const inc of recentIncidents) {
    incidentsByType[inc.issue_type] = (incidentsByType[inc.issue_type] ?? 0) + 1;
    incidentsByUrgency[inc.urgency] = (incidentsByUrgency[inc.urgency] ?? 0) + 1;
  }

  const tripsCompleted = tripLogs.length;
  const delayedTrucks = trucks.filter((t) => t.status === 'delayed').length;
  const openCriticalItems = incidents.filter(
    (i) =>
      i.status !== 'resolved' &&
      (i.urgency === 'critical' || i.needs_human || i.status === 'escalated')
  ).length;
  const expiringDocsCount = documents.filter((d) => d.status === 'expiring_soon').length;
  const expiredDocsCount = documents.filter((d) => d.status === 'expired').length;
  const minutesSaved = metrics.managerMinutesSaved;

  const isEmpty =
    recentIncidents.length === 0 &&
    tripsCompleted === 0 &&
    delayedTrucks === 0 &&
    openCriticalItems === 0 &&
    expiringDocsCount === 0 &&
    expiredDocsCount === 0;

  const typeBreakdown = Object.entries(incidentsByType)
    .map(([k, v]) => `${v} ${k.replace(/_/g, ' ')}`)
    .join(', ');

  let summaryText = '';
  if (isEmpty) {
    if (language === 'hi') {
      summaryText =
        'सुप्रभात। अभी तक कोई घटना, देरी वाला ट्रक या समाप्त होने वाले दस्तावेज़ दर्ज नहीं हैं। सभी वाहन सामान्य रूप से चल रहे हैं।';
    } else if (language === 'kn') {
      summaryText =
        'ಶುಭೋದಯ. ಇಲ್ಲಿಯವರೆಗೆ ಯಾವುದೇ ಘಟನೆಗಳು, ತಡವಾದ ಟ್ರಕ್‌ಗಳು ಅಥವಾ ಅವಧಿ ಮೀರಿದ ದಾಖಲೆಗಳಿಲ್ಲ. ಎಲ್ಲಾ ವಾಹನಗಳು ಸಾಮಾನ್ಯವಾಗಿ ಚಲಿಸುತ್ತಿವೆ.';
    } else {
      summaryText =
        'Good morning. No incidents, delayed trucks, or expiring documents have been recorded yet. All corridors are clear.';
    }
  } else if (language === 'hi') {
    const incPart =
      recentIncidents.length === 0
        ? 'पिछली शिफ्ट में कोई घटना दर्ज नहीं हुई'
        : `पिछली शिफ्ट में ${recentIncidents.length} घटनाएँ (${typeBreakdown || 'विविध'})`;
    summaryText = `सुप्रभात। ${incPart}। ${tripsCompleted} ट्रिप पूरी हुईं, ${delayedTrucks} ट्रक देरी में हैं, और ${openCriticalItems} गंभीर मामले ध्यान मांग रहे हैं। दस्तावेज़ जांच: ${expiringDocsCount} दस्तावेज़ 30 दिनों में समाप्त होने वाले हैं और ${expiredDocsCount} समाप्त हो चुके हैं। AI सहायता से लगभग ${minutesSaved} मैनेजर मिनट बचे।`;
  } else if (language === 'kn') {
    const incPart =
      recentIncidents.length === 0
        ? 'ಕಳೆದ ಶಿಫ್ಟ್‌ನಲ್ಲಿ ಯಾವುದೇ ಘಟನೆಗಳು ದಾಖಲಾಗಿಲ್ಲ'
        : `ಕಳೆದ ಶಿಫ್ಟ್‌ನಲ್ಲಿ ${recentIncidents.length} ಘಟನೆಗಳು (${typeBreakdown || 'ಇತರೆ'})`;
    summaryText = `ಶುಭೋದಯ. ${incPart}. ${tripsCompleted} ಟ್ರಿಪ್‌ಗಳು ಪೂರ್ಣಗೊಂಡಿವೆ, ${delayedTrucks} ಟ್ರಕ್‌ಗಳು ತಡವಾಗಿವೆ ಮತ್ತು ${openCriticalItems} ಗಂಭೀರ ಪ್ರಕರಣಗಳು ತೆರೆದಿವೆ. ದಾಖಲೆಗಳು: ${expiringDocsCount} ದಾಖಲೆಗಳು ಶೀಘ್ರದಲ್ಲಿ ಮುಗಿಯಲಿವೆ ಮತ್ತು ${expiredDocsCount} ಅವಧಿ ಮೀರಿವೆ. ಅಂದಾಜು ${minutesSaved} ಮ್ಯಾನೇಜರ್ ನಿಮಿಷಗಳು ಉಳಿತಾಯವಾಗಿವೆ.`;
  } else {
    const incPart =
      recentIncidents.length === 0
        ? '0 incidents recorded in the recent window'
        : `${recentIncidents.length} incidents logged (${typeBreakdown})`;
    summaryText = `Good morning. ${incPart}. ${tripsCompleted} trips completed, ${delayedTrucks} trucks delayed, and ${openCriticalItems} open critical items needing attention. Documents: ${expiringDocsCount} expiring within 30 days and ${expiredDocsCount} expired. Estimated ${minutesSaved} manager minutes saved.`;
  }

  return {
    generatedAt: new Date(nowMs).toISOString(),
    language,
    incidentsYesterdayTotal: recentIncidents.length,
    incidentsByType,
    incidentsByUrgency,
    tripsCompleted,
    delayedTrucks,
    openCriticalItems,
    expiringDocsCount,
    expiredDocsCount,
    minutesSaved,
    summaryText,
    isEmpty,
  };
}

export function formatWhatsAppShareText(params: {
  req: ShareFormatRequest;
  incident?: Incident;
  tripReport?: TripReport;
  briefing?: DailyBriefing;
}): ShareFormatResponse {
  const { req, incident, tripReport, briefing } = params;

  if (req.kind === 'incident' && incident) {
    const urgencyEmoji =
      incident.urgency === 'critical'
        ? '🚨'
        : incident.urgency === 'high'
          ? '🟠'
          : incident.urgency === 'medium'
            ? '🟡'
            : '🟢';
    const num = incident.incidentNumber ? `#${incident.incidentNumber}` : incident.id;
    const nextStep = incident.suggestedSteps[0] ?? 'Review and confirm action on dashboard';
    const timeStr = new Date(incident.createdAt).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const photoCount = incident.attachments?.length ?? 0;
    const lines = [
      `${urgencyEmoji} *FleetSaathi Incident ${num}*`,
      `*Truck:* ${incident.truckNumber}`,
      `*Driver:* ${incident.driverName}`,
      `*Location:* ${incident.location}`,
      `*Issue:* ${incident.issue_type.replace(/_/g, ' ')} (${incident.urgency.toUpperCase()})`,
      `*Status:* ${incident.status.replace(/_/g, ' ')}`,
      `*Summary:* ${incident.summary_english}`,
      `*Suggested Next Step:* ${nextStep}`,
      ...(photoCount > 0
        ? [`*Photos:* ${photoCount} photo${photoCount === 1 ? '' : 's'} attached`]
        : []),
      `*Logged:* ${timeStr}`,
    ];
    const raw = lines.join('\n');

    return {
      formattedText: stripPhoneNumbers(raw),
      channelHint: 'Review before sending via WhatsApp or clipboard.',
    };
  }

  if (req.kind === 'trip_log' && tripReport) {
    const statusEmoji =
      tripReport.damaged_items.count > 0 || tripReport.shortage.count > 0 ? '⚠️' : '✅';
    const timeStr = new Date(tripReport.createdAt).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const raw = [
      `${statusEmoji} *FleetSaathi Trip Completion Log*`,
      `*Truck:* ${tripReport.truckNumber}`,
      `*Driver:* ${tripReport.driverName}`,
      `*Route:* ${tripReport.routeLabel} (${tripReport.cargo})`,
      `*Damaged Items:* ${tripReport.damaged_items.count} (${tripReport.damaged_items.note})`,
      `*Shortage:* ${tripReport.shortage.count} (${tripReport.shortage.note})`,
      `*Fuel Filled:* ${tripReport.fuel_litres !== null ? `${tripReport.fuel_litres} L` : 'Not reported'}`,
      `*Delay:* ${tripReport.delay_minutes} mins`,
      `*Logged:* ${timeStr}`,
    ].join('\n');

    return {
      formattedText: stripPhoneNumbers(raw),
      channelHint: 'Review before sharing trip completion report.',
    };
  }

  if (req.kind === 'briefing' && briefing) {
    const raw = [
      `📋 *FleetSaathi Daily Manager Briefing*`,
      `*Incidents (recent):* ${briefing.incidentsYesterdayTotal}`,
      `*Trips Completed:* ${briefing.tripsCompleted}`,
      `*Delayed Trucks:* ${briefing.delayedTrucks}`,
      `*Open Critical Items:* ${briefing.openCriticalItems}`,
      `*Expiring Docs (<=30d):* ${briefing.expiringDocsCount} · *Expired:* ${briefing.expiredDocsCount}`,
      `*Manager Mins Saved:* ${briefing.minutesSaved}m`,
      '',
      briefing.summaryText,
    ].join('\n');

    return {
      formattedText: stripPhoneNumbers(raw),
      channelHint: 'Review daily briefing before sharing.',
    };
  }

  const fallback = req.customText?.trim() || 'FleetSaathi Dispatch Update';
  return {
    formattedText: stripPhoneNumbers(
      req.truckNumber ? `🚛 *FleetSaathi Update · ${req.truckNumber}*\n${fallback}` : fallback
    ),
    channelHint: 'Review draft carefully before sending.',
  };
}

export async function generateCustomerDelayDraft(params: {
  truck: Truck;
  incident?: Incident;
  language: Language;
  reason?: string;
}): Promise<Omit<CustomerDelayDraft, 'id' | 'createdAt' | 'status'>> {
  const { truck, incident, language } = params;
  const cargo = truck.trip?.cargo ?? 'consignment';
  const origin = truck.trip?.origin ?? 'origin hub';
  const destination = truck.trip?.destination ?? 'receiving hub';
  const eta = (truck.trip?.etaMinutes ?? 60) + 35;
  const reason =
    params.reason?.trim() ||
    incident?.summary_english ||
    'highway corridor congestion';

  let templateMsg = '';
  if (language === 'hi') {
    templateMsg = `नमस्ते, FleetSaathi डिस्पैच की ओर से अपडेट: ट्रक ${truck.number} (${cargo}, ${origin} से ${destination}) मार्ग पर देरी (${reason}) के कारण थोड़ा विलंबित है। नया अनुमानित समय लगभग ${eta} मिनट है। असुविधा के लिए खेद है।`;
  } else if (language === 'kn') {
    templateMsg = `ನಮಸ್ಕಾರ, FleetSaathi ಡಿಸ್ಪ್ಯಾಚ್‌ನಿಂದ ಮಾಹಿತಿ: ಟ್ರಕ್ ${truck.number} (${cargo}, ${origin} ನಿಂದ ${destination}) ಹೆದ್ದಾರಿ ವಿಳಂಬದ ಕಾರಣ (${reason}) ತಡವಾಗುತ್ತಿದೆ. ಹೊಸ ಅಂದಾಜು ಸಮಯ ಸುಮಾರು ${eta} ನಿಮಿಷಗಳು. ಸಹಕಾರಕ್ಕೆ ಧನ್ಯವಾದಗಳು.`;
  } else {
    templateMsg = `Namaste from FleetSaathi Dispatch. Truck ${truck.number} carrying ${cargo} (${origin} to ${destination}) is delayed due to ${reason}. Revised ETA is approximately ${eta} minutes. Thank you for your patience.`;
  }

  let source: 'gemini' | 'rules' = 'rules';
  let finalMsg = templateMsg;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const langName =
        language === 'hi' ? 'Hindi' : language === 'kn' ? 'Kannada' : 'English';
      const resp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Rewrite this polite B2B logistics customer delay update in natural ${langName}. Keep exact truck number ${truck.number}, cargo "${cargo}", and revised ETA ${eta} minutes. Do NOT include any phone numbers. Keep under 3 sentences.\nDraft: ${templateMsg}`,
      });
      const candidate = resp.text?.trim();
      if (candidate && candidate.length > 20 && candidate.includes(truck.number)) {
        finalMsg = stripPhoneNumbers(candidate);
        source = 'gemini';
      }
    } catch {
      // silent fallback to template
    }
  }

  return {
    truckNumber: truck.number,
    customerName: `${destination} Receiving Desk`,
    etaMinutes: eta,
    message: finalMsg,
    language,
    reason,
    cargo,
    source,
  };
}

export function answerDocumentVoiceQuery(params: {
  query: string;
  language: Language;
  documents: FleetDocument[];
  driverId?: string;
  truckId?: string;
}): { replyText: string; matchedDocs: FleetDocument[] } {
  const { query, language, documents, driverId, truckId } = params;
  const lower = query.toLowerCase();

  // Filter scope when driver asks
  const scoped =
    driverId || truckId
      ? documents.filter(
          (d) =>
            (driverId && d.driverId === driverId) ||
            (truckId && d.truckId === truckId)
        )
      : documents;

  let targetType: DocumentType | null = null;
  if (/(permit|परमिट|ಪರ್ಮಿಟ್)/i.test(lower)) targetType = 'permit';
  else if (/(insurance|बीमा|ವಿಮೆ)/i.test(lower)) targetType = 'insurance';
  else if (/(licen[cs]e|dl|लाइसेंस|ಪರವಾನಗಿ)/i.test(lower)) targetType = 'driving_licence';
  else if (/(fitness|fc|फ़िटनेस|ಫಿಟ್)/i.test(lower)) targetType = 'fitness_certificate';
  else if (/(puc|pollution|प्रदूषण|ಪಿಯುಸಿ)/i.test(lower)) targetType = 'puc';
  else if (/(rc|registration|आरसी|ನೋಂದಣಿ)/i.test(lower)) targetType = 'rc';

  const askingMissing =
    /(missing|not uploaded|pending upload|which documents|कौन.*दस्तावेज़.*गायब|बाकी|अधूरे|ಯಾವ ದಾಖಲೆ|ಕಾಣೆ|ಇಲ್ಲ)/i.test(
      lower
    ) && !targetType;
  const askingUploaded = /(upload|uploaded|अपलोड|अप्लोड|ಅಪ್‌ಲೋಡ್|ಸೇರಿಸ)/i.test(lower);
  const askingExpiring =
    /(expir|soon|invalid|renew|समाप्त|खत्म|अवधि|ಮುಗಿಯ|ಅವಧಿ)/i.test(lower) && !targetType;

  if (askingMissing) {
    const requiredTypes: DocumentType[] = [
      'driving_licence',
      'rc',
      'insurance',
      'permit',
      'fitness_certificate',
      'puc',
    ];
    const missingTypes = requiredTypes.filter((dt) => {
      const match = scoped.find((d) => d.docType === dt);
      return !match || match.status === 'missing' || !match.hasFile;
    });

    if (missingTypes.length === 0) {
      return {
        matchedDocs: scoped,
        replyText:
          language === 'hi'
            ? 'सभी आवश्यक दस्तावेज़ (लाइसेंस, आरसी, बीमा, परमिट, फिटनेस और पीयूसी) सिस्टम में अपलोड हैं।'
            : language === 'kn'
              ? 'ಎಲ್ಲಾ ಅಗತ್ಯ ದಾಖಲೆಗಳು (ಲೈಸೆನ್ಸ್, ಆರ್‌ಸಿ, ವಿಮೆ, ಪರ್ಮಿಟ್, ಫಿಟ್‌ನೆಸ್ ಮತ್ತು ಪಿಯುಸಿ) ಅಪ್‌ಲೋಡ್ ಆಗಿವೆ.'
              : 'All required documents (Licence, RC, Insurance, Permit, Fitness, and PUC) have uploaded files on record.',
      };
    }

    const listText = missingTypes.map((dt) => formatDocTypeLabel(dt, language)).join(', ');
    return {
      matchedDocs: scoped.filter((d) => missingTypes.includes(d.docType)),
      replyText:
        language === 'hi'
          ? `${missingTypes.length} दस्तावेज़ों की फ़ाइल अपलोड होना बाकी है: ${listText}। कृपया "My Documents" टैब से अपलोड करें।`
          : language === 'kn'
            ? `${missingTypes.length} ದಾಖಲೆಗಳ ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಬಾಕಿ ಇದೆ: ${listText}. ದಯವಿಟ್ಟು "My Documents" ನಿಂದ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.`
            : `${missingTypes.length} document file(s) are missing or awaiting upload: ${listText}. Open My Documents to upload.`,
    };
  }

  if (targetType) {
    const matches = scoped.filter((d) => d.docType === targetType);
    const primary = matches.find((m) => m.hasFile) ?? matches[0];
    if (!primary || primary.status === 'missing') {
      return {
        matchedDocs: [],
        replyText:
          language === 'hi'
            ? `आपके रिकॉर्ड में ${formatDocTypeLabel(targetType, 'hi')} अपलोड नहीं है। कृपया "My Documents" से अपलोड करें।`
            : language === 'kn'
              ? `ನಿಮ್ಮ ದಾಖಲೆಗಳಲ್ಲಿ ${formatDocTypeLabel(targetType, 'kn')} ಅಪ್‌ಲೋಡ್ ಆಗಿಲ್ಲ. ದಯವಿಟ್ಟು "My Documents" ನಿಂದ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.`
              : `${formatDocTypeLabel(targetType, 'en')} is currently missing for your assignment. Open My Documents to upload it.`,
      };
    }

    const label = formatDocTypeLabel(primary.docType, language);
    const fileNoteEn = primary.hasFile
      ? `File uploaded${primary.verificationStatus === 'verified' ? ' and verified' : primary.verificationStatus === 'rejected' ? ' (needs re-upload)' : ' (pending verification)'}`
      : 'No file uploaded yet';
    const fileNoteHi = primary.hasFile
      ? primary.verificationStatus === 'verified'
        ? 'फ़ाइल अपलोड और सत्यापित है'
        : primary.verificationStatus === 'rejected'
          ? 'फ़ाइल अस्वीकृत है, कृपया दोबारा अपलोड करें'
          : 'फ़ाइल अपलोड हो चुकी है (सत्यापन प्रतीक्षारत)'
      : 'अभी फ़ाइल अपलोड नहीं हुई है';
    const fileNoteKn = primary.hasFile
      ? primary.verificationStatus === 'verified'
        ? 'ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಮತ್ತು ಪರಿಶೀಲಿಸಲಾಗಿದೆ'
        : primary.verificationStatus === 'rejected'
          ? 'ಫೈಲ್ ತಿರಸ್ಕರಿಸಲಾಗಿದೆ, ದಯವಿಟ್ಟು ಮತ್ತೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ'
          : 'ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಆಗಿದೆ (ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ)'
      : 'ಫೈಲ್ ಇನ್ನೂ ಅಪ್‌ಲೋಡ್ ಆಗಿಲ್ಲ';

    if (language === 'hi') {
      const state =
        primary.status === 'expired'
          ? `समाप्त हो चुका है (${primary.expiryDate})`
          : primary.status === 'expiring_soon'
            ? `${primary.daysRemaining} दिनों में समाप्त होगा (${primary.expiryDate})`
            : `वैध है, समाप्ति तिथि ${primary.expiryDate}`;
      return {
        matchedDocs: matches,
        replyText: `${primary.ownerName} का ${label} (${primary.docNumber}) ${state}। ${askingUploaded || primary.hasFile ? fileNoteHi + '।' : ''}`,
      };
    }
    if (language === 'kn') {
      const state =
        primary.status === 'expired'
          ? `ಅವಧಿ ಮುಗಿದಿದೆ (${primary.expiryDate})`
          : primary.status === 'expiring_soon'
            ? `${primary.daysRemaining} ದಿನಗಳಲ್ಲಿ ಮುಗಿಯಲಿದೆ (${primary.expiryDate})`
            : `ಮಾನ್ಯವಾಗಿದೆ, ಕೊನೆಯ ದಿನಾಂಕ ${primary.expiryDate}`;
      return {
        matchedDocs: matches,
        replyText: `${primary.ownerName} ಅವರ ${label} (${primary.docNumber}) ${state}. ${askingUploaded || primary.hasFile ? fileNoteKn + '.' : ''}`,
      };
    }
    const state =
      primary.status === 'expired'
        ? `expired on ${primary.expiryDate}`
        : primary.status === 'expiring_soon'
          ? `expiring in ${primary.daysRemaining} days (${primary.expiryDate})`
          : `valid until ${primary.expiryDate}`;
    return {
      matchedDocs: matches,
      replyText: `${label} (${primary.docNumber}) for ${primary.ownerName} is ${state}. ${fileNoteEn}.`,
    };
  }

  const urgent = (askingExpiring ? scoped : documents).filter(
    (d) => d.status === 'expired' || d.status === 'expiring_soon'
  );
  if (urgent.length === 0) {
    return {
      matchedDocs: [],
      replyText:
        language === 'hi'
          ? 'सभी दस्तावेज़ वैध हैं और 30 दिनों के भीतर कोई समाप्त नहीं हो रहा है।'
          : language === 'kn'
            ? 'ಎಲ್ಲಾ ದಾಖಲೆಗಳು ಮಾನ್ಯವಾಗಿವೆ ಮತ್ತು 30 ದಿನಗಳಲ್ಲಿ ಯಾವುದೂ ಮುಗಿಯುವುದಿಲ್ಲ.'
            : 'All checked documents are valid, with none expiring in the next 30 days.',
    };
  }

  const topList = urgent
    .slice(0, 4)
    .map(
      (d) =>
        `${d.ownerName} ${formatDocTypeLabel(d.docType, language)} (${
          d.status === 'expired' ? 'expired' : `${d.daysRemaining}d left`
        })`
    )
    .join('; ');

  if (language === 'hi') {
    return {
      matchedDocs: urgent,
      replyText: `${urgent.length} दस्तावेज़ों पर ध्यान देने की आवश्यकता है: ${topList}।`,
    };
  }
  if (language === 'kn') {
    return {
      matchedDocs: urgent,
      replyText: `${urgent.length} ದಾಖಲೆಗಳನ್ನು ನವೀಕರಿಸಬೇಕಾಗಿದೆ: ${topList}.`,
    };
  }
  return {
    matchedDocs: urgent,
    replyText: `${urgent.length} documents need renewal attention: ${topList}.`,
  };
}

export function buildDocumentReminderDraft(
  doc: FleetDocument,
  language: Language
): Omit<DocumentReminderDraft, 'id' | 'createdAt' | 'status'> {
  const label = formatDocTypeLabel(doc.docType, language);
  const recipientName = doc.driverName ?? doc.ownerName;

  let message = '';
  if (language === 'hi') {
    message = `नमस्ते ${recipientName}, कृपया ध्यान दें कि ${doc.ownerName} का ${label} (${doc.docNumber}) ${doc.status === 'expired' ? `${doc.expiryDate} को समाप्त हो चुका है` : `${doc.expiryDate} (${doc.daysRemaining} दिन शेष) को समाप्त होने वाला है`}। कृपया नवीनीकरण के लिए फ़्लीट कार्यालय से संपर्क करें।`;
  } else if (language === 'kn') {
    message = `ನಮಸ್ಕಾರ ${recipientName}, ${doc.ownerName} ಅವರ ${label} (${doc.docNumber}) ${doc.status === 'expired' ? `${doc.expiryDate} ರಂದು ಅವಧಿ ಮುಗಿದಿದೆ` : `${doc.expiryDate} (${doc.daysRemaining} ದಿನಗಳು ಬಾಕಿ) ರಂದು ಮುಗಿಯಲಿದೆ`}. ದಯವಿಟ್ಟು ನವೀಕರಣಕ್ಕಾಗಿ ಫ್ಲೀಟ್ ಕಚೇರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.`;
  } else {
    message = `Namaste ${recipientName}, reminder that ${label} (${doc.docNumber}) for ${doc.ownerName} ${doc.status === 'expired' ? `expired on ${doc.expiryDate}` : `is expiring on ${doc.expiryDate} (${doc.daysRemaining} days left)`}. Please coordinate renewal with dispatch before the next long-haul trip.`;
  }

  return {
    documentId: doc.id,
    recipientName,
    docType: doc.docType,
    truckNumber: doc.truckNumber,
    expiryDate: doc.expiryDate,
    language,
    message,
  };
}

export function buildDriverSupportInsights(params: {
  drivers: Driver[];
  incidents: Incident[];
  tripLogs: TripReport[];
  documents: FleetDocument[];
}): DriverSupportInsight[] {
  const { drivers, incidents, tripLogs, documents } = params;

  return drivers.map((drv) => {
    const drvLogs = tripLogs.filter((l) => l.driverId === drv.id);
    const drvIncidents = incidents.filter((i) => i.driverId === drv.id);
    const resolved = drvIncidents.filter((i) => i.resolvedAt);

    let avgIncidentHandlingMinutes = 0;
    if (resolved.length > 0) {
      const total = resolved.reduce((acc, inc) => {
        const mins =
          (new Date(inc.resolvedAt!).getTime() - new Date(inc.createdAt).getTime()) /
          60_000;
        return acc + Math.max(2, mins);
      }, 0);
      avgIncidentHandlingMinutes = Math.round(total / resolved.length);
    }

    const tripsCompleted = drvLogs.length;
    const onTimeLogs = drvLogs.filter((l) => l.delay_minutes <= 15).length;
    const onTimeRatePct =
      tripsCompleted > 0 ? Math.round((onTimeLogs / tripsCompleted) * 100) : 100;

    const drvDocs = documents.filter(
      (d) => d.driverId === drv.id || (drv.truckId && d.truckId === drv.truckId)
    );
    const valid = drvDocs.filter((d) => d.status === 'valid').length;
    const expiringSoon = drvDocs.filter((d) => d.status === 'expiring_soon').length;
    const expired = drvDocs.filter((d) => d.status === 'expired').length;

    let supportNote = 'Steady corridor operations; no pending document renewals.';
    if (expired > 0) {
      supportNote = `${expired} expired document(s) — hold long-haul dispatch until renewal is verified.`;
    } else if (drv.hoursDrivenToday >= 8) {
      supportNote = `Logged ${drv.hoursDrivenToday}h today — plan rest break or relief swap at next hub.`;
    } else if (expiringSoon > 0) {
      supportNote = `${expiringSoon} document(s) expiring within 30 days — schedule renewal window.`;
    } else if (drvIncidents.some((i) => i.issue_type === 'delay' || i.issue_type === 'breakdown')) {
      supportNote = 'Experienced corridor delay/breakdown recently — offer pre-trip vehicle check.';
    }

    return {
      driverId: drv.id,
      driverName: drv.name,
      homeCity: drv.homeCity,
      languages: drv.languages,
      tripsCompleted,
      onTimeRatePct,
      incidentsReported: drvIncidents.length,
      avgIncidentHandlingMinutes,
      documentsStatus: { valid, expiringSoon, expired },
      supportNote,
    };
  });
}

export async function describeIncidentPhotoWithGemini(params: {
  imageBuffer: Buffer;
  mimeType: string;
}): Promise<{ caption: string; label: string } | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [
        {
          inlineData: {
            mimeType: params.mimeType,
            data: params.imageBuffer.toString('base64'),
          },
        },
        {
          text: 'Describe what is visibly damaged, spilled, or blocking the road/cargo in this truck incident photo in 1 concise factual sentence. Do not invent facts or assign blame.',
        },
      ],
    });
    const text = resp.text?.trim();
    if (!text) return null;
    return {
      caption: text,
      label: 'AI suggestion, check the photo',
    };
  } catch {
    return null;
  }
}

