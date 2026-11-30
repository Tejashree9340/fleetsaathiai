import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import {
  AgentCommandResponse,
  AuthRole,
  Language,
} from '../../shared/types.js';
import { extractTruckNumber } from '../parser/voiceParser.js';
import { FleetStore } from '../store/fleetStore.js';

function runDriverAgentRules(
  command: string,
  language: Language,
  store: FleetStore,
  driverName: string
): AgentCommandResponse {
  const lower = command.toLowerCase();
  const trucks = store.getTrucks();
  const incidents = store.getIncidents();

  const truckNum = extractTruckNumber(command);
  const myTruck =
    (truckNum
      ? trucks.find((t) => t.number.toUpperCase() === truckNum)
      : undefined) ??
    trucks.find((t) => t.number === 'KA01AB1234') ??
    trucks[0];

  const myIncident =
    incidents.find(
      (i) => i.truckId === myTruck.id && i.status !== 'resolved'
    ) ?? incidents.find((i) => i.status !== 'resolved');

  // Status / replacement check
  if (
    /status|replacement|relief|who|driver|बदली|स्टेटस|स्थिति|मैनेजर|ಬದಲಿ|ಸ್ಥಿತಿ|நிலை|స్థితి/.test(
      lower
    )
  ) {
    if (myIncident?.assignedReplacementDriverName) {
      const msg =
        language === 'hi'
          ? `${myIncident.truckNumber} के लिए बदली ड्राइवर ${myIncident.assignedReplacementDriverName} की पुष्टि हो गई है और वे ${myIncident.location} आ रहे हैं।`
          : language === 'kn'
            ? `${myIncident.truckNumber} ಗೆ ಬದಲಿ ಚಾಲಕ ${myIncident.assignedReplacementDriverName} ದೃಢಪಟ್ಟಿದ್ದಾರೆ ಮತ್ತು ${myIncident.location} ಕಡೆಗೆ ಬರುತ್ತಿದ್ದಾರೆ.`
            : `Replacement driver ${myIncident.assignedReplacementDriverName} is confirmed for ${myIncident.truckNumber} and is en route to ${myIncident.location}.`;
      return {
        reply_text: msg,
        spoken_language: language,
        action: { type: 'none' },
        source: 'rules',
      };
    }
    if (myIncident) {
      const msg =
        language === 'hi'
          ? `${myIncident.truckNumber} की सूचना दर्ज है (${myIncident.location})। वर्तमान स्थिति: ${myIncident.status.replace(/_/g, ' ')}।`
          : language === 'kn'
            ? `${myIncident.truckNumber} ದೂರು ದಾಖಲಾಗಿದೆ (${myIncident.location}). ಪ್ರಸ್ತುತ ಸ್ಥಿತಿ: ${myIncident.status.replace(/_/g, ' ')}.`
            : `Your report for ${myIncident.truckNumber} near ${myIncident.location} is active with status ${myIncident.status.replace(/_/g, ' ')}.`;
      return {
        reply_text: msg,
        spoken_language: language,
        action: { type: 'none' },
        source: 'rules',
      };
    }
  }

  // Trip / ETA / Cargo query
  if (/eta|trip|cargo|route|destination|समय|कहाँ|माल|ಮಾರ್ಗ|ಸರಕು/.test(lower)) {
    const trip = myTruck.trip;
    const msg = trip
      ? language === 'hi'
        ? `नमस्ते ${driverName}, ट्रक ${myTruck.number} ${trip.origin} से ${trip.destination} जा रहा है। माल: ${trip.cargo}, अनुमानित समय ${trip.etaMinutes} मिनट।`
        : language === 'kn'
          ? `ನಮಸ್ಕಾರ ${driverName}, ಟ್ರಕ್ ${myTruck.number} ${trip.origin} ನಿಂದ ${trip.destination} ಗೆ ಹೋಗುತ್ತಿದೆ. ಸರಕು: ${trip.cargo}, ಉಳಿದ ಸಮಯ ${trip.etaMinutes} ನಿಮಿಷ.`
          : `Truck ${myTruck.number} is carrying ${trip.cargo} from ${trip.origin} to ${trip.destination}. Estimated arrival in ${trip.etaMinutes} minutes.`
      : `Truck ${myTruck.number} is currently on standby.`;
    return {
      reply_text: msg,
      spoken_language: language,
      action: { type: 'none' },
      source: 'rules',
    };
  }

  // Manager / call query
  if (/manager|call|help|connect|फोन|कॉल|मदद|ಮ್ಯಾನೇಜರ್|ಸಹಾಯ/.test(lower)) {
    const msg =
      language === 'hi'
        ? 'फ्लीट कंट्रोल डेस्क +91 80 4120 9900 पर उपलब्ध है। आप किसी भी समस्या को सीधे माइक बटन से भी दर्ज कर सकते हैं।'
        : language === 'kn'
          ? 'ಫ್ಲೀಟ್ ಕಂಟ್ರೋಲ್ ಡೆಸ್ಕ್ +91 80 4120 9900 ನಲ್ಲಿ ಲಭ್ಯವಿದೆ. ನೀವು ಮೈಕ್ ಬಟನ್ ಒತ್ತಿ ದೂರು ಕೂಡ ನೀಡಬಹುದು.'
          : 'The Fleet Control Desk is ready at +91 80 4120 9900, or tap the big microphone button to log an incident directly.';
    return {
      reply_text: msg,
      spoken_language: language,
      action: { type: 'none' },
      source: 'rules',
    };
  }

  const fallback =
    language === 'hi'
      ? `नमस्ते ${driverName}, मैं आपका ड्राइवर वॉइस एआई एजेंट हूँ। आप अपनी ट्रिप, बदली ड्राइवर की स्थिति या सहायता के बारे में पूछ सकते हैं।`
      : language === 'kn'
        ? `ನಮಸ್ಕಾರ ${driverName}, ನಾನು ನಿಮ್ಮ ಚಾಲಕ ವಾಯ್ಸ್ ಎಐ ಏಜೆಂಟ್. ನಿಮ್ಮ ಟ್ರಿಪ್, ಬದಲಿ ಚಾಲಕ ಸ್ಥಿತಿ ಅಥವಾ ಸಹಾಯದ ಬಗ್ಗೆ ಕೇಳಬಹುದು.`
        : `Hello ${driverName}, I am your Driver Voice AI Agent. Ask about your trip ETA, cargo, replacement driver status, or manager contact.`;

  return {
    reply_text: fallback,
    spoken_language: language,
    action: { type: 'none' },
    source: 'rules',
  };
}

function runManagerAgentRules(
  command: string,
  language: Language,
  store: FleetStore,
  actorName: string
): AgentCommandResponse {
  const lower = command.toLowerCase();
  const trucks = store.getTrucks();
  const incidents = store.getIncidents();
  const metrics = store.getMetrics();
  const activeIncidents = incidents.filter((i) => i.status !== 'resolved');

  // 1. Focus specific truck
  const mentionedTruck = extractTruckNumber(command);
  if (mentionedTruck) {
    const truck = trucks.find(
      (t) => t.number.toUpperCase() === mentionedTruck
    );
    if (truck) {
      const tripInfo = truck.trip
        ? `${truck.trip.origin} to ${truck.trip.destination} carrying ${truck.trip.cargo}, ETA ${truck.trip.etaMinutes} minutes`
        : 'currently idle at hub';
      return {
        reply_text: `Focusing map on ${truck.number} (${truck.status.replace(/_/g, ' ')}). Route: ${tripInfo}.`,
        spoken_language: language,
        action: { type: 'focus_truck', payload: { truckId: truck.id } },
        source: 'rules',
      };
    }
  }

  // 2. Approve top replacement driver
  if (/approve|assign|dispatch|send relief|confirm replacement/.test(lower)) {
    const target =
      activeIncidents.find(
        (i) => !i.needs_human && i.status === 'replacement_pending'
      ) ?? activeIncidents.find((i) => !i.needs_human);

    if (!target) {
      return {
        reply_text:
          'There is no open non-escalated incident waiting for replacement approval right now.',
        spoken_language: language,
        action: { type: 'none' },
        source: 'rules',
      };
    }

    const candidates = store.getReplacementsForIncident(target.id);
    if (candidates.length === 0) {
      return {
        reply_text: `No available standby drivers found for ${target.truckNumber}. Consider escalating to the hub supervisor.`,
        spoken_language: language,
        action: { type: 'focus_truck', payload: { truckId: target.truckId } },
        source: 'rules',
      };
    }

    const top = candidates[0];
    store.approveReplacement(target.id, top.driver.id, {
      actor: `${actorName} (Voice AI Agent)`,
    });
    return {
      reply_text: `Approved ${top.driver.name} for ${target.truckNumber} at ${target.location}. Calling ${top.driver.name} now.`,
      spoken_language: language,
      action: {
        type: 'approve_top_replacement',
        payload: { incidentId: target.id, driverId: top.driver.id },
      },
      source: 'rules',
    };
  }

  // 3. Escalate latest incident
  if (/escalate|emergency|human|red alert/.test(lower)) {
    const target = activeIncidents[0];
    if (!target) {
      return {
        reply_text: 'No active incidents to escalate.',
        spoken_language: language,
        action: { type: 'none' },
        source: 'rules',
      };
    }
    store.escalateIncident(
      target.id,
      'Escalated via Manager Voice AI Agent.',
      `${actorName} (Voice AI Agent)`
    );
    return {
      reply_text: `Escalated ${target.truckNumber} at ${target.location} to priority human intervention.`,
      spoken_language: language,
      action: {
        type: 'escalate_latest',
        payload: { incidentId: target.id },
      },
      source: 'rules',
    };
  }

  // 4. Who is the best / top replacement candidate?
  if (/who|candidate|rank|replacement|relief|best driver/.test(lower)) {
    const target =
      activeIncidents.find((i) => !i.needs_human) ?? activeIncidents[0];
    if (!target) {
      return {
        reply_text: 'All incidents are currently resolved; no relief drivers needed.',
        spoken_language: language,
        action: { type: 'none' },
        source: 'rules',
      };
    }
    const candidates = store.getReplacementsForIncident(target.id);
    if (candidates.length === 0) {
      return {
        reply_text: `No standby relief drivers available for ${target.truckNumber}.`,
        spoken_language: language,
        action: { type: 'none' },
        source: 'rules',
      };
    }
    const top = candidates[0];
    return {
      reply_text: `Top replacement for ${target.truckNumber} is ${top.driver.name}, ${top.distanceKm} km away with ${top.driver.hoursDrivenToday} hours driven today. Say "Approve top replacement" to dispatch.`,
      spoken_language: language,
      action: { type: 'focus_truck', payload: { truckId: target.truckId } },
      source: 'rules',
    };
  }

  // 5. Map filtering
  if (/breakdown|broken|stopped/.test(lower)) {
    return {
      reply_text: `Showing ${metrics.trucksBreakdown} breakdown trucks on the live map.`,
      spoken_language: language,
      action: { type: 'filter_map', payload: { status: 'breakdown' } },
      source: 'rules',
    };
  }
  if (/delay|delayed|jam|late/.test(lower)) {
    return {
      reply_text: `Filtering map to ${metrics.trucksDelayed} delayed trucks.`,
      spoken_language: language,
      action: { type: 'filter_map', payload: { status: 'delayed' } },
      source: 'rules',
    };
  }
  if (/moving|active|running/.test(lower) && /show|filter|only/.test(lower)) {
    return {
      reply_text: `Showing ${metrics.trucksMoving} moving trucks across South India corridors.`,
      spoken_language: language,
      action: { type: 'filter_map', payload: { status: 'moving' } },
      source: 'rules',
    };
  }
  if (/fit all|reset filter|all trucks|clear filter|show all/.test(lower)) {
    return {
      reply_text: `Showing all ${trucks.length} trucks and fitting the South India corridor map.`,
      spoken_language: language,
      action: { type: 'fit_all' },
      source: 'rules',
    };
  }

  // 6. Tab navigation
  if (/audit|log|history/.test(lower)) {
    return {
      reply_text: 'Opening the immutable Audit Trail.',
      spoken_language: language,
      action: { type: 'open_tab', payload: { tab: 'audit' } },
      source: 'rules',
    };
  }
  if (/csv|export|record|download/.test(lower)) {
    return {
      reply_text: 'Opening Shift Incident Records for CSV export.',
      spoken_language: language,
      action: { type: 'open_tab', payload: { tab: 'records' } },
      source: 'rules',
    };
  }

  // 7. Default: Live Fleet Briefing
  const criticalNote =
    metrics.openCriticalIncidents > 0
      ? `Alert: ${metrics.openCriticalIncidents} critical case requires immediate human attention.`
      : 'Zero critical escalations open.';
  return {
    reply_text: `Fleet briefing for ${actorName}: ${metrics.trucksMoving} trucks moving, ${metrics.trucksDelayed} delayed, ${metrics.trucksBreakdown} in breakdown, and ${activeIncidents.length} active incidents. ${criticalNote}`,
    spoken_language: language,
    action: { type: 'none' },
    source: 'rules',
  };
}

const GeminiAgentSchema = z.object({
  reply_text: z.string(),
  action_type: z.enum([
    'none',
    'filter_map',
    'focus_truck',
    'fit_all',
    'approve_top_replacement',
    'escalate_latest',
    'open_tab',
  ]),
  status_filter: z.string().optional(),
  truck_number: z.string().optional(),
  tab: z.string().optional(),
});

export async function handleVoiceAgentCommand(params: {
  command: string;
  language: Language;
  role: AuthRole;
  actorName: string;
  store: FleetStore;
}): Promise<AgentCommandResponse> {
  const { command, language, role, actorName, store } = params;

  // Strict role isolation: driver only runs driver agent; manager/corporate/other run manager agent
  const ruleResult =
    role === 'driver'
      ? runDriverAgentRules(command, language, store, actorName)
      : runManagerAgentRules(command, language, store, actorName);

  store.addAudit({
    actor: `${actorName} (${role})`,
    action: 'VOICE_AGENT_COMMAND',
    targetId: ruleResult.action.type,
    details: `Spoke "${command}" -> ${ruleResult.reply_text}`,
    category: 'agent',
  });

  // If rule engine already executed a concrete mutation (approve/escalate) or no Gemini key, return immediately
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (
    !apiKey ||
    ruleResult.action.type === 'approve_top_replacement' ||
    ruleResult.action.type === 'escalate_latest'
  ) {
    return ruleResult;
  }

  // Optional Gemini conversational polish when GEMINI_API_KEY is configured
  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const metrics = store.getMetrics();
    const activeIncidents = store
      .getIncidents()
      .filter((i) => i.status !== 'resolved')
      .slice(0, 4)
      .map((i) => `${i.truckNumber} (${i.issue_type}, ${i.location}, ${i.status})`)
      .join('; ');

    const prompt =
      role === 'driver'
        ? `You are Fleet Sarthi AI Driver Voice Agent speaking to driver ${actorName}.
Spoken command: "${command}"
Active incidents: ${activeIncidents || 'None'}
Rule agent answer: "${ruleResult.reply_text}"
Respond concisely in 1-2 natural spoken sentences (no markdown). Keep action_type="none".`
        : `You are Fleet Sarthi AI Fleet Manager Voice Agent speaking to ${actorName} (role: ${role}).
Spoken command: "${command}"
Live fleet metrics: ${metrics.trucksMoving} moving, ${metrics.trucksDelayed} delayed, ${metrics.trucksBreakdown} breakdown, ${metrics.openCriticalIncidents} critical.
Active incidents: ${activeIncidents || 'None'}
Rule agent result: "${ruleResult.reply_text}"
Return concise 1-2 sentence spoken reply (no markdown) and matching action_type.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply_text: { type: Type.STRING },
            action_type: { type: Type.STRING },
            status_filter: { type: Type.STRING },
            truck_number: { type: Type.STRING },
            tab: { type: Type.STRING },
          },
          required: ['reply_text', 'action_type'],
        },
      },
    });

    const raw = (response.text ?? '').trim();
    if (!raw) return ruleResult;
    const parsed = GeminiAgentSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return ruleResult;

    return {
      reply_text: parsed.data.reply_text || ruleResult.reply_text,
      spoken_language: language,
      action: ruleResult.action,
      source: 'gemini',
    };
  } catch {
    return ruleResult;
  }
}
