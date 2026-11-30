import crypto from 'node:crypto';
import fs from 'node:fs';
import { isIP } from 'node:net';
import { NextFunction, Request, Response, Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { OAuth2Client } from 'google-auth-library';
import multer from 'multer';
import { z } from 'zod';
import {
  AuthRole,
  AuthUser,
  DocumentType,
  FleetDocument,
  Incident,
  IncidentPhotoAttachment,
  Language,
  PlaceCategory,
} from '../../shared/types.js';
import { ROUTE_GRAPH } from '../data/corridors.js';
import { parseTripEndTranscript } from '../parser/tripReportParser.js';
import { parseVoiceTranscript } from '../parser/voiceParser.js';
import { handleDriverAssistantCommand } from '../services/driverAssistant.js';
import {
  AllowedMimeType,
  detectFileSignature,
  getUploadErrorMessage,
  MAX_DOC_BYTES,
  MAX_IMAGE_BYTES,
  resolveSafeUploadPath,
} from '../services/fileSecurity.js';
import {
  buildDailyBriefing,
  buildDriverSupportInsights,
  describeIncidentPhotoWithGemini,
  formatWhatsAppShareText,
  generateCustomerDelayDraft,
} from '../services/operationsEngine.js';
import { defaultPlacesService, PlacesService } from '../services/placesService.js';
import { SaathiSafetyCoordinator } from '../services/saathiAssistant.js';
import { handleVoiceAgentCommand } from '../services/voiceAgent.js';
import { FleetStore } from '../store/fleetStore.js';

function sendError(res: Response, status: number, code: string, message: string) {
  return res.status(status).json({ error: { code, message } });
}

interface AuthenticatedRequest extends Request {
  sessionUser?: AuthUser;
  sessionToken?: string;
}

const LanguageEnum = z.enum([
  'hi',
  'kn',
  'en',
  'ta',
  'te',
  'mr',
  'ml',
  'bn',
  'gu',
  'pa',
]);

const AuthRoleEnum = z.enum(['driver', 'fleet_manager', 'corporate', 'other']);

const LoginBodySchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.'),
  role: AuthRoleEnum,
  companyName: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  truckCount: z.enum(['1-5', '6-20', '21-50', '50+']).optional(),
  languages: z.array(LanguageEnum).min(1).max(3).optional(),
  authProvider: z.enum(['guest', 'google']).optional(),
  credential: z.string().optional(),
});

const AgentCommandBodySchema = z.object({
  command: z.string().trim().min(2, 'Voice command must be at least 2 characters.'),
  language: LanguageEnum.default('en'),
});

const AssistantCommandBodySchema = z.object({
  transcript: z.string().trim().min(1, 'Transcript is required.'),
  language: LanguageEnum.default('en'),
  confirmationToken: z.string().optional(),
});

const AssistantTokenBodySchema = z.object({
  token: z.string().min(1).optional(),
  language: LanguageEnum.default('en'),
});

const AssistantUndoBodySchema = z.object({
  undoToken: z.string().min(1, 'undoToken is required'),
  language: LanguageEnum.default('en'),
});

const VoiceParseBodySchema = z.object({
  transcript: z.string().trim().min(2, 'Transcript must contain at least 2 characters.'),
  language: LanguageEnum.default('hi'),
  driverId: z.string().optional(),
});

const CreateIncidentBodySchema = z.object({
  truckId: z.string().optional(),
  truckNumber: z.string().optional(),
  driverId: z.string().nullable().optional(),
  driverName: z.string().optional(),
  language: LanguageEnum.default('hi'),
  transcript: z.string().trim().min(2),
  location: z.string().trim().min(1),
  locationCoords: z
    .object({
      lat: z.number(),
      lng: z.number(),
      x: z.number(),
      y: z.number(),
    })
    .optional(),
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
  summary_english: z.string().trim().min(3),
  needs_human: z.boolean().default(false),
  confidence: z.number().min(0).max(1),
  clientMutationId: z.string().optional(),
});

const TripReportBodySchema = z.object({
  transcript: z.string().trim().min(2, 'Transcript is required.'),
  language: LanguageEnum.default('en'),
  confirm: z.boolean().optional(),
  driverId: z.string().optional(),
  driverName: z.string().optional(),
  truckId: z.string().optional(),
  clientMutationId: z.string().optional(),
});

const ShareFormatBodySchema = z.object({
  kind: z.enum(['incident', 'trip_log', 'briefing', 'customer_draft']),
  incidentId: z.string().optional(),
  tripReportId: z.string().optional(),
  language: LanguageEnum.optional(),
  customText: z.string().optional(),
  truckNumber: z.string().optional(),
});

const SosBodySchema = z.object({
  truckId: z.string().optional(),
  truckNumber: z.string().optional(),
  driverId: z.string().optional(),
  driverName: z.string().optional(),
  language: LanguageEnum.default('en'),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  note: z.string().optional(),
  clientMutationId: z.string().optional(),
});

const CustomerDraftBodySchema = z.object({
  truckId: z.string().optional(),
  truckNumber: z.string().optional(),
  incidentId: z.string().optional(),
  language: LanguageEnum.default('en'),
  reason: z.string().optional(),
});

const DocumentReminderBodySchema = z.object({
  language: LanguageEnum.default('en'),
});

const DocumentUploadMetaSchema = z.object({
  docType: z.enum([
    'driving_licence',
    'rc',
    'insurance',
    'permit',
    'fitness_certificate',
    'puc',
    'other',
  ]),
  expiryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expiry date must use YYYY-MM-DD format.'),
  docNumber: z.string().trim().max(40).optional(),
  replaceDocId: z.string().optional(),
  language: LanguageEnum.optional(),
  clientMutationId: z.string().optional(),
});

const DocumentReviewSchema = z.object({
  decision: z.enum(['verified', 'rejected']),
  reason: z.string().trim().max(240).optional(),
});

const RequestPhotosSchema = z.object({
  note: z.string().trim().max(240).optional(),
});

const CallbackCreateSchema = z.object({
  reason: z.string().trim().min(2, 'Callback reason is required.').max(120),
  preferredTime: z.string().trim().min(1).max(60).default('ASAP'),
  note: z.string().trim().max(300).optional(),
  truckNumber: z.string().trim().max(32).optional(),
  phone: z.string().trim().max(32).optional(),
});

const SyncBatchBodySchema = z.object({
  items: z
    .array(
      z.object({
        clientMutationId: z.string().min(1),
        kind: z.enum([
          'incident',
          'trip_report',
          'sos',
          'doc_upload',
          'incident_photo',
        ]),
        createdAt: z.string(),
        payload: z.record(z.string(), z.unknown()),
      })
    )
    .max(50),
});

const PatchIncidentSchema = z.object({
  status: z.enum([
    'open',
    'replacement_pending',
    'outreach_in_progress',
    'replacement_confirmed',
    'escalated',
    'resolved',
  ]),
});

const ApproveBodySchema = z.object({
  driverId: z.string().min(1, 'driverId is required'),
  simulateDecline: z.boolean().optional(),
});

const RejectBodySchema = z.object({
  driverId: z.string().optional(),
});

const EscalateBodySchema = z.object({
  reason: z.string().optional(),
});

const PlacesQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radius: z.coerce.number().min(1).max(30).default(5),
  types: z.string().default('fuel,hotel,hospital'),
});

const DriverAssistantBodySchema = z.object({
  transcript: z.string().trim().min(1, 'Transcript is required.'),
  language: LanguageEnum.default('en'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusKm: z.number().min(1).max(30).optional(),
  truckNumber: z.string().optional(),
  pickupName: z.string().optional(),
  pickupLat: z.number().optional(),
  pickupLng: z.number().optional(),
  dropName: z.string().optional(),
  dropLat: z.number().optional(),
  dropLng: z.number().optional(),
  etaMinutes: z.number().optional(),
  hasPendingHospitalAlert: z.boolean().optional(),
  driverId: z.string().optional(),
  truckId: z.string().optional(),
});

const DriverHighlightBodySchema = z.object({
  truckId: z.string().min(1),
  truckNumber: z.string().min(1),
  driverName: z.string().optional(),
  reason: z.enum(['hospital', 'breakdown']),
  driverLat: z.number().min(-90).max(90),
  driverLng: z.number().min(-180).max(180),
  place: z.object({
    id: z.string(),
    name: z.string(),
    category: z.enum(['fuel', 'hotel', 'hospital', 'parking']),
    lat: z.number(),
    lng: z.number(),
    distanceKm: z.number(),
    address: z.string().optional(),
    phone: z.string().optional(),
    openNow: z.boolean().nullable().optional(),
    openingHoursText: z.string().optional(),
  }),
});

const MANAGER_ROLES: AuthRole[] = ['fleet_manager', 'corporate', 'other'];
const DRIVER_ROLES: AuthRole[] = ['driver'];

export function createApiRouter(
  store: FleetStore,
  saathiOptions?: {
    confirmationTtlMs?: number;
    undoTtlMs?: number;
    now?: () => number;
    placesService?: PlacesService;
  }
): Router {
  const router = Router();
  const sessions = new Map<string, AuthUser>();
  const saathi = new SaathiSafetyCoordinator(saathiOptions);
  const placesService = saathiOptions?.placesService ?? defaultPlacesService;

  const placesRateLimiter = rateLimit({
    windowMs: 60_000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    keyGenerator: (req) => {
      const forwarded = req.headers.forwarded;
      if (typeof forwarded === 'string') {
        const match = forwarded.match(/for="?([^;,"]+)/i);
        if (match?.[1]) {
          const cleaned = match[1]
            .trim()
            .replace(/^\[([^\]]+)\](?::\d+)?$/, '$1')
            .replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1');
          if (isIP(cleaned) !== 0) {
            return ipKeyGenerator(cleaned);
          }
        }
      }
      return ipKeyGenerator(req.ip ?? req.socket?.remoteAddress ?? '127.0.0.1');
    },
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'PLACES_RATE_LIMITED',
          message: 'Too many nearby places lookups. Please wait a few seconds.',
        },
      });
    },
  });

  const uploadRateLimiter = rateLimit({
    windowMs: 60_000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    keyGenerator: (req) => {
      const forwarded = req.headers.forwarded;
      if (typeof forwarded === 'string') {
        const match = forwarded.match(/for="?([^;,"]+)/i);
        if (match?.[1]) {
          const cleaned = match[1]
            .trim()
            .replace(/^\[([^\]]+)\](?::\d+)?$/, '$1')
            .replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1');
          if (isIP(cleaned) !== 0) {
            return ipKeyGenerator(cleaned);
          }
        }
      }
      return ipKeyGenerator(req.ip ?? req.socket?.remoteAddress ?? '127.0.0.1');
    },
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'UPLOAD_RATE_LIMITED',
          message: 'Too many uploads right now. Please wait a minute before trying again.',
        },
      });
    },
  });

  const uploadMiddleware = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_DOC_BYTES,
      files: 4,
    },
  });

  function runMulter(
    mw: (req: Request, res: Response, cb: (err?: unknown) => void) => void
  ) {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      mw(req, res, (err?: unknown) => {
        if (!err) return next();
        const lang: Language = req.sessionUser?.languages?.[0] ?? 'en';
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return sendError(
              res,
              400,
              'FILE_TOO_LARGE',
              getUploadErrorMessage('DOC_TOO_LARGE', lang)
            );
          }
          if (err.code === 'LIMIT_FILE_COUNT') {
            return sendError(
              res,
              400,
              'TOO_MANY_FILES',
              getUploadErrorMessage('MAX_INCIDENT_PHOTOS', lang)
            );
          }
          return sendError(res, 400, 'UPLOAD_ERROR', err.message);
        }
        return sendError(
          res,
          400,
          'UPLOAD_ERROR',
          err instanceof Error ? err.message : 'File upload failed.'
        );
      });
    };
  }

  function issueSession(user: AuthUser): string {
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, user);
    return token;
  }

  function extractBearerToken(req: Request): string | null {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    return token || null;
  }

  function requireAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) {
    const token = extractBearerToken(req);
    if (!token) {
      return sendError(
        res,
        401,
        'AUTH_REQUIRED',
        'Please sign in to access Fleet Sarthi AI.'
      );
    }
    const user = sessions.get(token);
    if (!user) {
      return sendError(
        res,
        401,
        'INVALID_SESSION',
        'Your session has expired. Please sign in again.'
      );
    }
    req.sessionUser = user;
    req.sessionToken = token;
    next();
  }

  function requireRole(allowedRoles: AuthRole[], forbiddenMessage: string) {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const user = req.sessionUser;
      if (!user) {
        return sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required.');
      }
      if (!allowedRoles.includes(user.role)) {
        return sendError(res, 403, 'FORBIDDEN_ROLE', forbiddenMessage);
      }
      next();
    };
  }

  router.get('/health', (_req: Request, res: Response) => {
    const googleClientId = (
      process.env.GOOGLE_CLIENT_ID ||
      process.env.VITE_GOOGLE_CLIENT_ID ||
      ''
    ).trim();
    res.json({
      status: 'ok',
      service: 'fleet-sarthi-ai',
      geminiEnabled: Boolean(process.env.GEMINI_API_KEY?.trim()),
      googleSignInConfigured: Boolean(googleClientId),
      trucksCount: store.getTrucks().length,
      driversCount: store.getDrivers().length,
      timestamp: new Date().toISOString(),
    });
  });

  // --- Authentication & Session Endpoints ---
  router.post('/auth/login', async (req: Request, res: Response) => {
    const parsed = LoginBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid login details.'
      );
    }

    let resolvedName = parsed.data.name;
    let resolvedEmail: string | undefined;
    let resolvedAvatar: string | undefined;
    let resolvedProvider: 'guest' | 'google' = 'guest';

    const googleClientId = (
      process.env.GOOGLE_CLIENT_ID ||
      process.env.VITE_GOOGLE_CLIENT_ID ||
      ''
    ).trim();

    if (
      parsed.data.authProvider === 'google' &&
      parsed.data.credential &&
      googleClientId
    ) {
      try {
        const client = new OAuth2Client(googleClientId);
        const ticket = await client.verifyIdToken({
          idToken: parsed.data.credential,
          audience: googleClientId,
        });
        const payload = ticket.getPayload();
        if (!payload?.name || !payload?.email) {
          return sendError(
            res,
            401,
            'GOOGLE_TOKEN_INVALID',
            'Google sign-in token could not be verified.'
          );
        }
        resolvedName = payload.name;
        resolvedEmail = payload.email;
        resolvedAvatar = payload.picture;
        resolvedProvider = 'google';
      } catch {
        return sendError(
          res,
          401,
          'GOOGLE_TOKEN_INVALID',
          'Google sign-in verification failed. Please try again or continue as guest.'
        );
      }
    }

    const user: AuthUser = {
      id: `usr-${crypto.randomBytes(6).toString('hex')}`,
      name: resolvedName,
      role: parsed.data.role,
      companyName: parsed.data.companyName || undefined,
      phone: parsed.data.phone || undefined,
      truckCount:
        parsed.data.role === 'driver' ? undefined : parsed.data.truckCount,
      languages: parsed.data.languages ?? ['hi', 'en'],
      email: resolvedEmail,
      avatar: resolvedAvatar,
      authProvider: resolvedProvider,
    };

    const token = issueSession(user);

    store.addAudit({
      actor: `${user.name} (${user.role})`,
      action: 'AUTH_LOGIN',
      targetId: user.id,
      details: `${user.name} signed in via ${resolvedProvider} as ${user.role.replace(/_/g, ' ')}${
        user.companyName ? ` (${user.companyName})` : ''
      }.`,
      category: 'auth',
    });

    return res.status(200).json({ token, user });
  });

  router.get('/auth/session', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    return res.json({ user: req.sessionUser });
  });

  router.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.sessionToken) {
      sessions.delete(req.sessionToken);
    }
    if (req.sessionUser) {
      store.addAudit({
        actor: `${req.sessionUser.name} (${req.sessionUser.role})`,
        action: 'AUTH_LOGOUT',
        targetId: req.sessionUser.id,
        details: `${req.sessionUser.name} signed out.`,
        category: 'auth',
      });
    }
    return res.json({ ok: true });
  });

  // --- Shared Read Telemetry ---
  router.get('/fleet/trucks', (_req: Request, res: Response) => {
    res.json({ trucks: store.getTrucks() });
  });

  router.get('/fleet/trucks/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const truck = store.getTruckById(id);
    if (!truck) {
      return sendError(res, 404, 'TRUCK_NOT_FOUND', `Truck ${id} not found.`);
    }
    const driver = truck.driverId
      ? store.getDrivers().find((d) => d.id === truck.driverId) ?? null
      : null;
    const incidents = store
      .getIncidents()
      .filter((i) => i.truckId === truck.id);
    return res.json({ truck, driver, incidents });
  });

  router.get('/fleet/drivers', (_req: Request, res: Response) => {
    res.json({ drivers: store.getDrivers() });
  });

  router.get('/routes', (_req: Request, res: Response) => {
    res.json(ROUTE_GRAPH);
  });

  // --- Nearby Places Proxy (Overpass + 10m cache + offline corridor fallback) ---
  router.get('/places', placesRateLimiter, async (req: Request, res: Response) => {
    const parsed = PlacesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid places query coordinates or radius.'
      );
    }

    const allowed = new Set<PlaceCategory>(['fuel', 'hotel', 'hospital', 'parking']);
    const requestedTypes = parsed.data.types
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s): s is PlaceCategory => allowed.has(s as PlaceCategory));

    const types: PlaceCategory[] =
      requestedTypes.length > 0 ? requestedTypes : ['fuel', 'hotel', 'hospital'];

    const result = await placesService.getNearbyPlaces({
      lat: parsed.data.lat,
      lng: parsed.data.lng,
      radiusKm: parsed.data.radius,
      types,
    });

    return res.json(result);
  });

  router.get('/driver-map/highlights', (_req: Request, res: Response) => {
    return res.json({ highlights: store.getDriverPlaceHighlights() });
  });

  router.post(
    '/driver-map/highlight',
    requireAuth,
    requireRole(
      DRIVER_ROLES,
      'Only drivers can publish selected stop highlights.'
    ),
    (req: AuthenticatedRequest, res: Response) => {
      const parsed = DriverHighlightBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid highlight payload.'
        );
      }

      const highlight = store.recordDriverPlaceHighlight({
        ...parsed.data,
        driverName: parsed.data.driverName || req.sessionUser?.name || 'Driver',
        actor: req.sessionUser?.name ?? 'Driver',
      });
      return res.status(201).json({ highlight });
    }
  );

  // --- Driver Map Voice Assistant (Multilingual Rules + Optional Gemini) ---
  router.post(
    '/driver-assistant/command',
    requireAuth,
    requireRole(
      DRIVER_ROLES,
      'Driver map voice commands are restricted to Driver accounts.'
    ),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = DriverAssistantBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid driver assistant payload.'
        );
      }
      const result = await handleDriverAssistantCommand({
        ...parsed.data,
        placesService,
        documents: store.getDocuments(),
      });
      return res.json(result);
    }
  );

  // --- Role-Aware Voice AI Agent (Both Drivers & Managers/Corporate/Other) ---
  router.post(
    '/agent/command',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = AgentCommandBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid voice agent command.'
        );
      }

      const user = req.sessionUser!;
      const result = await handleVoiceAgentCommand({
        command: parsed.data.command,
        language: parsed.data.language,
        role: user.role,
        actorName: user.name,
        store,
      });

      return res.json(result);
    }
  );

  // --- Saathi Manager Voice Assistant (Strict Manager RBAC + Confirmation Safety) ---
  router.post(
    '/assistant/command',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Drivers cannot access Saathi Fleet Manager voice assistant.'
    ),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = AssistantCommandBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid assistant command payload.'
        );
      }
      const user = req.sessionUser!;
      const result = await saathi.handleCommand({
        transcript: parsed.data.transcript,
        language: parsed.data.language,
        managerId: user.id,
        actorName: user.name,
        store,
        confirmationToken: parsed.data.confirmationToken,
      });
      return res.json(result);
    }
  );

  router.post(
    '/assistant/confirm',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Drivers cannot confirm Fleet Manager actions.'
    ),
    (req: AuthenticatedRequest, res: Response) => {
      const parsed = AssistantTokenBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid confirm payload.');
      }
      const user = req.sessionUser!;
      const result = saathi.confirmPending({
        managerId: user.id,
        actorName: user.name,
        language: parsed.data.language,
        store,
        token: parsed.data.token,
      });
      return res.json(result);
    }
  );

  router.post(
    '/assistant/cancel',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Drivers cannot cancel Fleet Manager actions.'
    ),
    (req: AuthenticatedRequest, res: Response) => {
      const parsed = AssistantTokenBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid cancel payload.');
      }
      const user = req.sessionUser!;
      const result = saathi.cancelPending({
        managerId: user.id,
        actorName: user.name,
        language: parsed.data.language,
        store,
        token: parsed.data.token,
      });
      return res.json(result);
    }
  );

  router.post(
    '/assistant/undo',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Drivers cannot undo Fleet Manager actions.'
    ),
    (req: AuthenticatedRequest, res: Response) => {
      const parsed = AssistantUndoBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid undo payload.'
        );
      }
      const user = req.sessionUser!;
      const result = saathi.undoAction({
        undoToken: parsed.data.undoToken,
        managerId: user.id,
        actorName: user.name,
        language: parsed.data.language,
        store,
      });
      return res.json(result);
    }
  );

  // --- Driver-Only Voice Incident Reporting ---
  router.post(
    '/voice/parse',
    requireAuth,
    requireRole(
      DRIVER_ROLES,
      'Fleet managers cannot access driver voice incident reporting.'
    ),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = VoiceParseBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid voice parse payload.'
        );
      }

      const result = await parseVoiceTranscript({
        transcript: parsed.data.transcript,
        language: parsed.data.language,
        driverId: parsed.data.driverId,
        trucks: store.getTrucks(),
        drivers: store.getDrivers(),
      });

      store.addAudit({
        actor: result.driver?.name ?? req.sessionUser?.name ?? 'Driver Voice',
        action: 'VOICE_PARSED',
        targetId: result.truck?.number ?? 'unknown',
        details: `Parsed (${result.parser_source}, ${Math.round(result.confidence * 100)}%): ${result.issue_type} [${result.urgency}]`,
        category: 'voice',
      });

      return res.json(result);
    }
  );

  router.post(
    '/incidents',
    requireAuth,
    requireRole(
      DRIVER_ROLES,
      'Fleet managers cannot access driver voice incident reporting.'
    ),
    (req: AuthenticatedRequest, res: Response) => {
      const parsed = CreateIncidentBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid incident payload.'
        );
      }

      const incident = store.createIncident({
        ...parsed.data,
        driverName: parsed.data.driverName || req.sessionUser?.name,
      });
      return res.status(201).json({ incident });
    }
  );

  router.get('/incidents', (_req: Request, res: Response) => {
    res.json({ incidents: store.getIncidents() });
  });

  router.get('/incidents/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const incident = store.getIncidentById(id);
    if (!incident) {
      return sendError(res, 404, 'INCIDENT_NOT_FOUND', `Incident ${id} not found.`);
    }
    return res.json({ incident });
  });

  // --- Manager / Corporate / Other Only Dispatch & Governance Endpoints ---
  router.patch(
    '/incidents/:id',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Drivers cannot access fleet manager dispatch controls.'
    ),
    (req: Request, res: Response) => {
      const id = String(req.params.id);
      const parsed = PatchIncidentSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid status update.'
        );
      }
      const updated = store.updateIncidentStatus(id, parsed.data.status);
      if (!updated) {
        return sendError(res, 404, 'INCIDENT_NOT_FOUND', `Incident ${id} not found.`);
      }
      return res.json({ incident: updated });
    }
  );

  router.get(
    '/incidents/:id/replacements',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Drivers cannot access fleet manager dispatch controls.'
    ),
    (req: Request, res: Response) => {
      const id = String(req.params.id);
      const incident = store.getIncidentById(id);
      if (!incident) {
        return sendError(res, 404, 'INCIDENT_NOT_FOUND', `Incident ${id} not found.`);
      }
      const candidates = store.getReplacementsForIncident(id);
      return res.json({ candidates });
    }
  );

  router.post(
    '/incidents/:id/approve',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Drivers cannot access fleet manager dispatch controls.'
    ),
    (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id);
      const parsed = ApproveBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid approval payload.'
        );
      }
      const outcome = store.approveReplacement(id, parsed.data.driverId, {
        simulateDecline: parsed.data.simulateDecline,
        actor: req.sessionUser
          ? `${req.sessionUser.name} (${req.sessionUser.role})`
          : 'Fleet Manager',
      });
      if ('error' in outcome) {
        return sendError(res, 404, 'APPROVAL_FAILED', outcome.error);
      }
      return res.json(outcome);
    }
  );

  router.post(
    '/incidents/:id/reject',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Drivers cannot access fleet manager dispatch controls.'
    ),
    (req: Request, res: Response) => {
      const id = String(req.params.id);
      const parsed = RejectBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid reject payload.');
      }
      const outcome = store.rejectCandidate(id, parsed.data.driverId);
      if (!outcome) {
        return sendError(res, 404, 'INCIDENT_NOT_FOUND', `Incident ${id} not found.`);
      }
      return res.json(outcome);
    }
  );

  router.post(
    '/incidents/:id/escalate',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Drivers cannot access fleet manager dispatch controls.'
    ),
    (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id);
      const parsed = EscalateBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid escalate payload.');
      }
      const incident = store.escalateIncident(
        id,
        parsed.data.reason,
        req.sessionUser
          ? `${req.sessionUser.name} (${req.sessionUser.role})`
          : undefined
      );
      if (!incident) {
        return sendError(res, 404, 'INCIDENT_NOT_FOUND', `Incident ${id} not found.`);
      }
      return res.json({ incident });
    }
  );

  router.get('/metrics', (_req: Request, res: Response) => {
    res.json(store.getMetrics());
  });

  router.get(
    '/audit',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Drivers cannot access fleet manager dispatch controls.'
    ),
    (_req: Request, res: Response) => {
      res.json({ audit: store.getAudit() });
    }
  );

  router.get(
    '/records.csv',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Drivers cannot access fleet manager dispatch controls.'
    ),
    (_req: Request, res: Response) => {
      const csv = store.toCsv();
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="fleet-sarthi-incidents.csv"'
      );
      res.send(csv);
    }
  );

  router.post('/demo/run', (_req: Request, res: Response) => {
    store.resetToSeed(true);
    store.setDemoActive(true);
    store.addAudit({
      actor: 'Demo Orchestrator',
      action: 'DEMO_STARTED',
      targetId: 'demo',
      details: '90-second guided walkthrough initiated.',
      category: 'demo',
    });

    const driverToken = issueSession({
      id: 'demo-driver',
      name: 'Ramesh Kumar (Demo)',
      role: 'driver',
      languages: ['hi', 'kn', 'en'],
    });

    const managerToken = issueSession({
      id: 'demo-manager',
      name: 'Anitha Rao (Demo)',
      role: 'fleet_manager',
      companyName: 'Deccan Freight Fleet',
      truckCount: '21-50',
      languages: ['en', 'hi', 'kn'],
    });

    res.json({ status: 'started', active: true, driverToken, managerToken });
  });

  router.post('/demo/reset', (_req: Request, res: Response) => {
    store.resetToSeed(true);
    store.addAudit({
      actor: 'Demo Orchestrator',
      action: 'DEMO_RESET',
      targetId: 'demo',
      details: 'Fleet state reset to clean 24-truck South India baseline.',
      category: 'demo',
    });
    res.json({ status: 'reset', active: false });
  });

  router.get('/stream', (req: Request, res: Response) => {
    store.registerSseClient(res);
    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 20_000);
    req.on('close', () => clearInterval(heartbeat));
  });

  // --- Trip-End Voice Report & Trip Logs ---
  router.post(
    '/trips/:id/report',
    requireAuth,
    requireRole(
      DRIVER_ROLES,
      'Only drivers can submit trip-end completion reports.'
    ),
    async (req: AuthenticatedRequest, res: Response) => {
      const tripIdParam = String(req.params.id);
      const parsed = TripReportBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid trip report payload.'
        );
      }

      if (parsed.data.confirm !== false && store.hasProcessedMutation(parsed.data.clientMutationId)) {
        const existing = store
          .getTripLogs()
          .find((l) => l.clientMutationId === parsed.data.clientMutationId);
        return res.status(200).json({
          saved: true,
          duplicate: true,
          report: existing ?? null,
        });
      }

      const trucks = store.getTrucks();
      const matchedTruck =
        (parsed.data.truckId
          ? trucks.find((t) => t.id === parsed.data.truckId)
          : undefined) ??
        trucks.find((t) => t.trip?.id === tripIdParam) ??
        trucks[0];

      const drivers = store.getDrivers();
      const matchedDriver =
        (parsed.data.driverId
          ? drivers.find((d) => d.id === parsed.data.driverId)
          : undefined) ??
        (matchedTruck.driverId
          ? drivers.find((d) => d.id === matchedTruck.driverId)
          : undefined) ??
        drivers[0];

      const routeLabel = matchedTruck.trip
        ? `${matchedTruck.trip.origin} → ${matchedTruck.trip.destination}`
        : 'Corridor Dispatch';
      const cargo = matchedTruck.trip?.cargo ?? 'Freight';

      const draft = await parseTripEndTranscript({
        transcript: parsed.data.transcript,
        language: parsed.data.language,
        tripId: matchedTruck.trip?.id ?? tripIdParam,
        truckId: matchedTruck.id,
        truckNumber: matchedTruck.number,
        driverId: matchedDriver?.id ?? null,
        driverName: parsed.data.driverName || req.sessionUser?.name || matchedDriver?.name || 'Driver',
        routeLabel,
        cargo,
        clientMutationId: parsed.data.clientMutationId,
      });

      // Preview-only mode (for spoken read-back confirmation before saving)
      if (parsed.data.confirm === false) {
        return res.status(200).json({
          saved: false,
          report: draft.report,
        });
      }

      const saved = store.saveTripReport(
        draft.report,
        `${draft.report.driverName} (Trip Report)`
      );
      return res.status(201).json({ saved: true, report: saved });
    }
  );

  router.get(
    '/trips/logs',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Only fleet managers can view fleet-wide trip completion logs.'
    ),
    (_req: Request, res: Response) => {
      return res.json({ logs: store.getTripLogs() });
    }
  );

  // --- Daily Manager Briefing ---
  router.get(
    '/briefing/daily',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Only fleet managers can access the daily manager briefing.'
    ),
    (req: AuthenticatedRequest, res: Response) => {
      const qLang = LanguageEnum.safeParse(req.query.lang);
      const language = qLang.success
        ? qLang.data
        : req.sessionUser?.languages?.[0] ?? 'en';
      const briefing = buildDailyBriefing({
        incidents: store.getIncidents(),
        tripLogs: store.getTripLogs(),
        trucks: store.getTrucks(),
        documents: store.getDocuments(),
        metrics: store.getMetrics(),
        language,
      });
      return res.json({ briefing });
    }
  );

  // --- WhatsApp-Style Summary Share Formatter (Phone numbers scrubbed) ---
  router.post('/share/format', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const parsed = ShareFormatBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid share format request.'
      );
    }

    const incident = parsed.data.incidentId
      ? store.getIncidentById(parsed.data.incidentId)
      : undefined;
    const tripReport = parsed.data.tripReportId
      ? store.getTripLogs().find((l) => l.id === parsed.data.tripReportId)
      : undefined;

    const briefing =
      parsed.data.kind === 'briefing'
        ? buildDailyBriefing({
            incidents: store.getIncidents(),
            tripLogs: store.getTripLogs(),
            trucks: store.getTrucks(),
            documents: store.getDocuments(),
            metrics: store.getMetrics(),
            language: parsed.data.language ?? req.sessionUser?.languages?.[0] ?? 'en',
          })
        : undefined;

    const formatted = formatWhatsAppShareText({
      req: parsed.data,
      incident,
      tripReport,
      briefing,
    });
    return res.json(formatted);
  });

  // --- SOS Emergency Alert ---
  router.post(
    '/sos',
    requireAuth,
    requireRole(DRIVER_ROLES, 'Only drivers can trigger a driver SOS alert.'),
    (req: AuthenticatedRequest, res: Response) => {
      const parsed = SosBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid SOS payload.'
        );
      }

      if (store.hasProcessedMutation(parsed.data.clientMutationId)) {
        const existing = store.getIncidents().find((i) => i.issue_type === 'sos');
        return res.status(200).json({ duplicate: true, incident: existing ?? null });
      }

      const incident = store.createSosIncident({
        ...parsed.data,
        driverName: parsed.data.driverName || req.sessionUser?.name,
        actor: `${req.sessionUser?.name ?? 'Driver'} (SOS)`,
      });
      return res.status(201).json({ incident });
    }
  );

  router.post(
    '/sos/:id/acknowledge',
    requireAuth,
    requireRole(MANAGER_ROLES, 'Only fleet managers can acknowledge SOS alerts.'),
    (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id);
      const actor = req.sessionUser
        ? `${req.sessionUser.name} (${req.sessionUser.role})`
        : 'Fleet Manager';
      const updated = store.acknowledgeSos(id, actor);
      if (!updated) {
        return sendError(res, 404, 'INCIDENT_NOT_FOUND', `SOS incident ${id} not found.`);
      }
      return res.json({ incident: updated });
    }
  );

  // --- Documents, File Uploads & Verification (Role-Scoped + Ownership Enforced) ---
  function findExactDriverForUser(user: AuthUser) {
    const drivers = store.getDrivers();
    const cleanName = user.name.trim().toLowerCase();
    return (
      drivers.find((d) => d.name.toLowerCase() === cleanName) ??
      (user.id === 'demo-driver' ? drivers[0] : undefined)
    );
  }

  function scopeDocumentsForUser(user: AuthUser): FleetDocument[] {
    const allDocs = store.getDocuments();
    if (MANAGER_ROLES.includes(user.role)) return allDocs;
    const exactDriver = findExactDriverForUser(user);
    return allDocs.filter((d) => {
      if (d.uploadedByUserId) {
        return d.uploadedByUserId === user.id;
      }
      if (exactDriver) {
        return (
          d.driverId === exactDriver.id ||
          (Boolean(exactDriver.truckId) && d.truckId === exactDriver.truckId)
        );
      }
      return Boolean(d.isSample) && d.driverId === 'drv-1';
    });
  }

  function canAccessDocumentFile(user: AuthUser, doc: FleetDocument): boolean {
    if (MANAGER_ROLES.includes(user.role)) return true;
    if (doc.uploadedByUserId) {
      return doc.uploadedByUserId === user.id;
    }
    const exactDriver = findExactDriverForUser(user);
    if (exactDriver) {
      return (
        doc.driverId === exactDriver.id ||
        (Boolean(exactDriver.truckId) && doc.truckId === exactDriver.truckId)
      );
    }
    return Boolean(doc.isSample) && doc.driverId === 'drv-1';
  }

  function canAccessIncidentAttachments(user: AuthUser, incident: Incident): boolean {
    if (MANAGER_ROLES.includes(user.role)) return true;
    if (incident.attachments?.some((a) => a.uploadedByUserId === user.id)) {
      return true;
    }
    const exactDriver = findExactDriverForUser(user);
    if (exactDriver) {
      return (
        incident.driverId === exactDriver.id ||
        incident.truckId === exactDriver.truckId
      );
    }
    return user.id === 'demo-driver';
  }

  function canAccessAttachment(
    user: AuthUser,
    attachment: IncidentPhotoAttachment,
    incident: Incident
  ): boolean {
    if (MANAGER_ROLES.includes(user.role)) return true;
    if (attachment.uploadedByUserId) {
      return attachment.uploadedByUserId === user.id;
    }
    return canAccessIncidentAttachments(user, incident);
  }

  router.get('/documents', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const docs = scopeDocumentsForUser(req.sessionUser!);
    return res.json({ documents: docs });
  });

  router.get('/documents/expiring', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const docs = scopeDocumentsForUser(req.sessionUser!).filter(
      (d) => d.status === 'expiring_soon' || d.status === 'expired'
    );
    return res.json({ documents: docs });
  });

  router.post(
    '/documents/upload',
    requireAuth,
    uploadRateLimiter,
    runMulter(uploadMiddleware.single('file')),
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.sessionUser!;
      const reqLang: Language =
        (req.body?.language as Language | undefined) ??
        user.languages?.[0] ??
        'en';

      const clientMutationId =
        typeof req.body?.clientMutationId === 'string'
          ? req.body.clientMutationId
          : undefined;
      if (clientMutationId && store.hasProcessedMutation(clientMutationId)) {
        const existing = scopeDocumentsForUser(user)[0] ?? null;
        return res.status(200).json({ duplicate: true, document: existing, exifStripped: true });
      }

      if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
        return sendError(
          res,
          400,
          'NO_FILE',
          getUploadErrorMessage('NO_FILE', reqLang)
        );
      }

      const detectedMime = detectFileSignature(req.file.buffer);
      if (!detectedMime) {
        return sendError(
          res,
          400,
          'INVALID_FILE_TYPE',
          getUploadErrorMessage('INVALID_TYPE', reqLang)
        );
      }

      if (detectedMime !== 'application/pdf' && req.file.buffer.length > MAX_IMAGE_BYTES) {
        return sendError(
          res,
          400,
          'IMAGE_TOO_LARGE',
          getUploadErrorMessage('IMAGE_TOO_LARGE', reqLang)
        );
      }
      if (req.file.buffer.length > MAX_DOC_BYTES) {
        return sendError(
          res,
          400,
          'DOC_TOO_LARGE',
          getUploadErrorMessage('DOC_TOO_LARGE', reqLang)
        );
      }

      const metaParsed = DocumentUploadMetaSchema.safeParse(req.body ?? {});
      if (!metaParsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          metaParsed.error.issues[0]?.message ?? 'Invalid document metadata.'
        );
      }

      // If replacing an existing doc, ensure caller owns it or is manager
      if (metaParsed.data.replaceDocId) {
        const target = store.getDocumentById(metaParsed.data.replaceDocId);
        if (!target) {
          return sendError(res, 404, 'DOCUMENT_NOT_FOUND', 'Target document not found.');
        }
        if (!canAccessDocumentFile(user, target)) {
          return sendError(
            res,
            403,
            'FORBIDDEN_DOCUMENT_ACCESS',
            'You are not authorized to replace another driver’s document.'
          );
        }
      }

      const exactDriver =
        user.role === 'driver' ? findExactDriverForUser(user) : undefined;

      const outcome = store.uploadDocument({
        userId: user.id,
        userName: user.name,
        driverId: exactDriver?.id,
        truckId: exactDriver?.truckId ?? undefined,
        docType: metaParsed.data.docType as DocumentType,
        expiryDate: metaParsed.data.expiryDate,
        docNumber: metaParsed.data.docNumber,
        replaceDocId: metaParsed.data.replaceDocId,
        buffer: req.file.buffer,
        mimeType: detectedMime,
        originalName: req.file.originalname || 'document',
        actor: `${user.name} (${user.role})`,
      });

      if ('errorCode' in outcome) {
        const status = outcome.errorCode === 'DISK_FULL' ? 507 : 400;
        return sendError(
          res,
          status,
          outcome.errorCode,
          getUploadErrorMessage(outcome.errorCode, reqLang)
        );
      }

      store.markMutationProcessed(clientMutationId);
      return res.status(201).json({
        document: outcome.doc,
        exifStripped: outcome.exifStripped,
      });
    }
  );

  // Register DELETE /documents/my-files BEFORE /documents/:id
  router.delete(
    '/documents/my-files',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.sessionUser!;
      const exactDriver =
        user.role === 'driver' ? findExactDriverForUser(user) : undefined;
      const deletedCount = store.deleteDriverFiles({
        userId: user.id,
        driverId: exactDriver?.id,
        actor: `${user.name} (${user.role})`,
      });
      return res.json({ deletedCount });
    }
  );

  router.get(
    '/documents/:id/file',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.sessionUser!;
      const id = String(req.params.id);
      const doc = store.getDocumentById(id);
      if (!doc || !doc.hasFile) {
        return sendError(res, 404, 'FILE_NOT_FOUND', 'Document file not found.');
      }
      if (!canAccessDocumentFile(user, doc)) {
        return sendError(
          res,
          403,
          'FORBIDDEN_DOCUMENT_ACCESS',
          'You do not have permission to access another driver’s document.'
        );
      }
      const key = store.getDocumentStorageKey(id);
      if (!key) {
        return sendError(res, 404, 'FILE_NOT_FOUND', 'Document file missing on disk.');
      }

      let safePath: string;
      try {
        safePath = resolveSafeUploadPath(key);
      } catch {
        return sendError(res, 400, 'INVALID_PATH', 'Invalid storage key.');
      }
      if (!fs.existsSync(safePath)) {
        return sendError(res, 404, 'FILE_NOT_FOUND', 'Document file missing on disk.');
      }

      store.addAudit({
        actor: `${user.name} (${user.role})`,
        action: 'DOCUMENT_VIEWED',
        targetId: doc.id,
        details: `Viewed ${doc.ownerName} ${doc.docType} file (${doc.fileName ?? 'document'}).`,
        category: 'documents',
      });

      const safeDownloadName = (doc.fileName || 'document').replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `inline; filename="${safeDownloadName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      return fs.createReadStream(safePath).pipe(res);
    }
  );

  router.delete(
    '/documents/:id',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.sessionUser!;
      const id = String(req.params.id);
      const doc = store.getDocumentById(id);
      if (!doc) {
        return sendError(res, 404, 'DOCUMENT_NOT_FOUND', 'Document not found.');
      }
      if (!canAccessDocumentFile(user, doc)) {
        return sendError(
          res,
          403,
          'FORBIDDEN_DOCUMENT_ACCESS',
          'You cannot delete another driver’s document.'
        );
      }
      const deleted = store.deleteDocumentById(id, `${user.name} (${user.role})`);
      if (!deleted) {
        return sendError(res, 404, 'DOCUMENT_NOT_FOUND', 'Document not found.');
      }
      return res.json({ deleted: true });
    }
  );

  router.post(
    '/documents/:id/review',
    requireAuth,
    requireRole(MANAGER_ROLES, 'Only fleet managers can verify or reject documents.'),
    (req: AuthenticatedRequest, res: Response) => {
      const parsed = DocumentReviewSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid review decision.'
        );
      }
      const user = req.sessionUser!;
      const updated = store.reviewDocument({
        docId: String(req.params.id),
        decision: parsed.data.decision,
        reason: parsed.data.reason,
        actor: `${user.name} (${user.role})`,
      });
      if (!updated) {
        return sendError(res, 404, 'DOCUMENT_NOT_FOUND', 'Document not found.');
      }
      return res.json({ document: updated });
    }
  );

  router.post(
    '/documents/:id/reminder-draft',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Only fleet managers can draft document renewal reminders.'
    ),
    (req: AuthenticatedRequest, res: Response) => {
      const parsed = DocumentReminderBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid language.');
      }
      const actor = req.sessionUser
        ? `${req.sessionUser.name} (${req.sessionUser.role})`
        : 'Fleet Manager';
      const draft = store.createDocumentReminder(
        String(req.params.id),
        parsed.data.language,
        actor
      );
      if (!draft) {
        return sendError(res, 404, 'DOCUMENT_NOT_FOUND', 'Document not found.');
      }
      return res.status(201).json({ draft });
    }
  );

  // --- Incident Photo Attachments & Optional Gemini Photo Description ---
  router.post(
    '/incidents/:id/attachments',
    requireAuth,
    uploadRateLimiter,
    runMulter(uploadMiddleware.array('photos', 4)),
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.sessionUser!;
      const reqLang: Language =
        (req.body?.language as Language | undefined) ??
        user.languages?.[0] ??
        'en';
      const incidentId = String(req.params.id);
      const incident = store.getIncidentById(incidentId);
      if (!incident) {
        return sendError(res, 404, 'INCIDENT_NOT_FOUND', 'Incident not found.');
      }
      if (!canAccessIncidentAttachments(user, incident)) {
        return sendError(
          res,
          403,
          'FORBIDDEN_DOCUMENT_ACCESS',
          'You are not authorized to attach photos to this incident.'
        );
      }

      const clientMutationId =
        typeof req.body?.clientMutationId === 'string'
          ? req.body.clientMutationId
          : undefined;
      if (clientMutationId && store.hasProcessedMutation(clientMutationId)) {
        return res.status(200).json({
          duplicate: true,
          incident,
          attachments: incident.attachments ?? [],
        });
      }

      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (files.length === 0) {
        return sendError(
          res,
          400,
          'NO_FILE',
          getUploadErrorMessage('NO_FILE', reqLang)
        );
      }

      let captions: string[] = [];
      if (typeof req.body?.captions === 'string') {
        try {
          const parsedCaps = JSON.parse(req.body.captions);
          if (Array.isArray(parsedCaps)) {
            captions = parsedCaps.map((c) => String(c ?? ''));
          }
        } catch {
          captions = [req.body.captions];
        }
      }

      const latNum = req.body?.lat !== undefined ? Number(req.body.lat) : NaN;
      const lngNum = req.body?.lng !== undefined ? Number(req.body.lng) : NaN;
      const coords =
        Number.isFinite(latNum) &&
        Number.isFinite(lngNum) &&
        latNum >= -90 &&
        latNum <= 90 &&
        lngNum >= -180 &&
        lngNum <= 180
          ? { lat: latNum, lng: lngNum }
          : undefined;

      const validatedPhotos: Array<{
        buffer: Buffer;
        mimeType: AllowedMimeType;
        originalName: string;
        caption: string;
        location?: { lat: number; lng: number };
      }> = [];

      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const mime = detectFileSignature(f.buffer);
        if (!mime || mime === 'application/pdf') {
          return sendError(
            res,
            400,
            'INVALID_FILE_TYPE',
            getUploadErrorMessage('INVALID_TYPE', reqLang)
          );
        }
        if (f.buffer.length > MAX_IMAGE_BYTES) {
          return sendError(
            res,
            400,
            'IMAGE_TOO_LARGE',
            getUploadErrorMessage('IMAGE_TOO_LARGE', reqLang)
          );
        }
        validatedPhotos.push({
          buffer: f.buffer,
          mimeType: mime,
          originalName: f.originalname || `incident_photo_${i + 1}.jpg`,
          caption: (captions[i] ?? '').slice(0, 180),
          location: coords,
        });
      }

      const exactDriver =
        user.role === 'driver' ? findExactDriverForUser(user) : undefined;
      const outcome = store.addIncidentAttachments({
        incidentId,
        userId: user.id,
        driverId: exactDriver?.id,
        photos: validatedPhotos,
        actor: `${user.name} (${user.role})`,
      });

      if ('errorCode' in outcome) {
        const status =
          outcome.errorCode === 'NOT_FOUND'
            ? 404
            : outcome.errorCode === 'DISK_FULL'
              ? 507
              : 400;
        const msg =
          outcome.errorCode === 'NOT_FOUND'
            ? 'Incident not found.'
            : getUploadErrorMessage(outcome.errorCode, reqLang);
        return sendError(res, status, outcome.errorCode, msg);
      }

      store.markMutationProcessed(clientMutationId);
      return res.status(201).json({
        incident: outcome.incident,
        attachments: outcome.added,
      });
    }
  );

  router.get(
    '/incidents/:id/attachments',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.sessionUser!;
      const incident = store.getIncidentById(String(req.params.id));
      if (!incident) {
        return sendError(res, 404, 'INCIDENT_NOT_FOUND', 'Incident not found.');
      }
      if (!canAccessIncidentAttachments(user, incident)) {
        return sendError(
          res,
          403,
          'FORBIDDEN_DOCUMENT_ACCESS',
          'You are not authorized to view attachments for this incident.'
        );
      }
      return res.json({ attachments: incident.attachments ?? [] });
    }
  );

  router.get(
    '/attachments/:attachmentId/file',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.sessionUser!;
      const attachmentId = String(req.params.attachmentId);
      const found = store.getAttachmentById(attachmentId);
      if (!found) {
        return sendError(res, 404, 'FILE_NOT_FOUND', 'Photo attachment not found.');
      }
      if (!canAccessAttachment(user, found.attachment, found.incident)) {
        return sendError(
          res,
          403,
          'FORBIDDEN_DOCUMENT_ACCESS',
          'You do not have permission to view this incident photo.'
        );
      }
      const key = store.getAttachmentStorageKey(attachmentId);
      if (!key) {
        return sendError(res, 404, 'FILE_NOT_FOUND', 'Attachment missing on disk.');
      }
      let safePath: string;
      try {
        safePath = resolveSafeUploadPath(key);
      } catch {
        return sendError(res, 400, 'INVALID_PATH', 'Invalid storage key.');
      }
      if (!fs.existsSync(safePath)) {
        return sendError(res, 404, 'FILE_NOT_FOUND', 'Attachment missing on disk.');
      }

      const safeDownloadName = (found.attachment.fileName || 'photo.jpg').replace(
        /[^a-zA-Z0-9._-]/g,
        '_'
      );
      res.setHeader('Content-Type', found.attachment.mimeType || 'image/jpeg');
      res.setHeader('Content-Disposition', `inline; filename="${safeDownloadName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      return fs.createReadStream(safePath).pipe(res);
    }
  );

  router.post(
    '/incidents/:id/request-photos',
    requireAuth,
    requireRole(MANAGER_ROLES, 'Only fleet managers can request additional photos.'),
    (req: AuthenticatedRequest, res: Response) => {
      const parsed = RequestPhotosSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid photo request note.');
      }
      const user = req.sessionUser!;
      const updated = store.requestMoreIncidentPhotos({
        incidentId: String(req.params.id),
        note: parsed.data.note,
        actor: `${user.name} (${user.role})`,
      });
      if (!updated) {
        return sendError(res, 404, 'INCIDENT_NOT_FOUND', 'Incident not found.');
      }
      return res.json({ incident: updated });
    }
  );

  router.post(
    '/attachments/:attachmentId/describe',
    requireAuth,
    requireRole(MANAGER_ROLES, 'Only fleet managers can generate photo descriptions.'),
    async (req: AuthenticatedRequest, res: Response) => {
      if (!process.env.GEMINI_API_KEY?.trim()) {
        return sendError(
          res,
          503,
          'GEMINI_DISABLED',
          'Gemini photo description is unavailable without GEMINI_API_KEY.'
        );
      }
      const attachmentId = String(req.params.attachmentId);
      const found = store.getAttachmentById(attachmentId);
      if (!found) {
        return sendError(res, 404, 'FILE_NOT_FOUND', 'Photo attachment not found.');
      }
      const key = store.getAttachmentStorageKey(attachmentId);
      if (!key) {
        return sendError(res, 404, 'FILE_NOT_FOUND', 'Photo file missing on disk.');
      }
      const safePath = resolveSafeUploadPath(key);
      if (!fs.existsSync(safePath)) {
        return sendError(res, 404, 'FILE_NOT_FOUND', 'Photo file missing on disk.');
      }
      const buffer = fs.readFileSync(safePath);
      const described = await describeIncidentPhotoWithGemini({
        imageBuffer: buffer,
        mimeType: found.attachment.mimeType,
      });
      if (!described) {
        return sendError(
          res,
          502,
          'DESCRIBE_FAILED',
          'Could not generate photo suggestion. Please inspect the photo directly.'
        );
      }
      store.setAttachmentAiCaption(attachmentId, described.caption);
      return res.json({
        aiCaption: described.caption,
        label: described.label,
      });
    }
  );

  // --- Driver Callback Requests & Notifications ---
  router.get('/callbacks', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.sessionUser!;
    const all = store.getCallbackRequests();
    if (MANAGER_ROLES.includes(user.role)) {
      return res.json({ callbacks: all });
    }
    const exactDriver = findExactDriverForUser(user);
    return res.json({
      callbacks: all.filter(
        (c) =>
          c.userId === user.id ||
          (exactDriver && c.driverId === exactDriver.id)
      ),
    });
  });

  router.post(
    '/callbacks',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const parsed = CallbackCreateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid callback request.'
        );
      }
      const user = req.sessionUser!;
      const exactDriver =
        user.role === 'driver' ? findExactDriverForUser(user) : undefined;
      const trucks = store.getTrucks();
      const matchedTruck =
        (exactDriver?.truckId
          ? trucks.find((t) => t.id === exactDriver.truckId)
          : undefined) ?? trucks[0];

      const callback = store.createCallbackRequest({
        driverId: exactDriver?.id ?? null,
        userId: user.id,
        driverName: exactDriver?.name ?? user.name,
        truckNumber:
          parsed.data.truckNumber?.trim() || matchedTruck?.number || 'KA01AB1234',
        phone:
          parsed.data.phone?.trim() ||
          exactDriver?.phone ||
          user.phone ||
          '+91 98450 11223',
        reason: parsed.data.reason,
        preferredTime: parsed.data.preferredTime,
        note: parsed.data.note,
        actor: `${user.name} (${user.role})`,
      });
      return res.status(201).json({ callback });
    }
  );

  router.post(
    '/callbacks/:id/done',
    requireAuth,
    requireRole(MANAGER_ROLES, 'Only fleet managers can mark callbacks done.'),
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.sessionUser!;
      const updated = store.markCallbackDone(
        String(req.params.id),
        `${user.name} (${user.role})`
      );
      if (!updated) {
        return sendError(res, 404, 'CALLBACK_NOT_FOUND', 'Callback request not found.');
      }
      return res.json({ callback: updated });
    }
  );

  router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.sessionUser!;
    const all = store.getDriverNotifications();
    if (MANAGER_ROLES.includes(user.role)) {
      return res.json({ notifications: all });
    }
    const exactDriver = findExactDriverForUser(user);
    return res.json({
      notifications: all.filter(
        (n) =>
          (n.userId && n.userId === user.id) ||
          (exactDriver && n.driverId === exactDriver.id) ||
          (!n.userId && !n.driverId)
      ),
    });
  });

  // --- Customer Delay Notice Draft (Editable, Never Auto-Sent) ---
  router.post(
    '/drafts/customer',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Only fleet managers can generate customer delay notice drafts.'
    ),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = CustomerDraftBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid customer draft payload.'
        );
      }

      const trucks = store.getTrucks();
      const incident = parsed.data.incidentId
        ? store.getIncidentById(parsed.data.incidentId)
        : undefined;
      const truck =
        (parsed.data.truckId
          ? trucks.find((t) => t.id === parsed.data.truckId)
          : undefined) ??
        (parsed.data.truckNumber
          ? trucks.find(
              (t) => t.number.toUpperCase() === parsed.data.truckNumber!.toUpperCase()
            )
          : undefined) ??
        (incident ? store.getTruckById(incident.truckId) : undefined);

      if (!truck) {
        return sendError(res, 404, 'TRUCK_NOT_FOUND', 'Target truck not found.');
      }

      const generated = await generateCustomerDelayDraft({
        truck,
        incident,
        language: parsed.data.language,
        reason: parsed.data.reason,
      });

      const actor = req.sessionUser
        ? `${req.sessionUser.name} (${req.sessionUser.role})`
        : 'Fleet Manager';
      const draft = store.recordGeneratedCustomerDraft(generated, actor);
      return res.status(201).json({ draft });
    }
  );

  // --- Driver Support Insights Scorecard (Manager Only, Non-Punitive) ---
  router.get(
    '/scorecard',
    requireAuth,
    requireRole(
      MANAGER_ROLES,
      'Driver support insights are restricted to Fleet Manager accounts.'
    ),
    (_req: Request, res: Response) => {
      const insights = buildDriverSupportInsights({
        drivers: store.getDrivers(),
        incidents: store.getIncidents(),
        tripLogs: store.getTripLogs(),
        documents: store.getDocuments(),
      });
      return res.json({
        purpose:
          'Coaching, document compliance readiness, and driver workload planning only.',
        insights,
      });
    }
  );

  // --- Offline Driver Queue Sync (Idempotent via clientMutationId) ---
  router.post(
    '/sync',
    requireAuth,
    requireRole(DRIVER_ROLES, 'Only drivers can sync offline driver queues.'),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = SyncBatchBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid sync batch payload.'
        );
      }

      const results: Array<{
        clientMutationId: string;
        status: 'synced' | 'duplicate' | 'error';
        message?: string;
      }> = [];
      const syncedIncidentIdMap = new Map<string, string>();

      for (const item of parsed.data.items) {
        if (store.hasProcessedMutation(item.clientMutationId)) {
          results.push({
            clientMutationId: item.clientMutationId,
            status: 'duplicate',
            message: 'Already synced.',
          });
          continue;
        }

        try {
          if (item.kind === 'sos') {
            const p = SosBodySchema.parse(item.payload);
            const sosInc = store.createSosIncident({
              ...p,
              driverName: p.driverName || req.sessionUser?.name,
              clientMutationId: item.clientMutationId,
              actor: `${req.sessionUser?.name ?? 'Driver'} (Offline SOS Sync)`,
            });
            if (sosInc) {
              syncedIncidentIdMap.set(item.clientMutationId, sosInc.id);
            }
            results.push({ clientMutationId: item.clientMutationId, status: 'synced' });
          } else if (item.kind === 'incident') {
            const p = CreateIncidentBodySchema.parse(item.payload);
            const createdInc = store.createIncident({
              ...p,
              driverName: p.driverName || req.sessionUser?.name,
              actor: `${p.driverName || req.sessionUser?.name || 'Driver'} (Offline Sync)`,
            });
            syncedIncidentIdMap.set(item.clientMutationId, createdInc.id);
            store.markMutationProcessed(item.clientMutationId);
            results.push({ clientMutationId: item.clientMutationId, status: 'synced' });
          } else if (item.kind === 'trip_report') {
            const p = TripReportBodySchema.parse(item.payload);
            const trucks = store.getTrucks();
            const matchedTruck =
              (p.truckId ? trucks.find((t) => t.id === p.truckId) : undefined) ?? trucks[0];
            const drivers = store.getDrivers();
            const matchedDriver =
              (p.driverId ? drivers.find((d) => d.id === p.driverId) : undefined) ??
              (matchedTruck.driverId
                ? drivers.find((d) => d.id === matchedTruck.driverId)
                : undefined) ??
              drivers[0];
            const draft = await parseTripEndTranscript({
              transcript: p.transcript,
              language: p.language,
              tripId: matchedTruck.trip?.id ?? `trip-${matchedTruck.id}`,
              truckId: matchedTruck.id,
              truckNumber: matchedTruck.number,
              driverId: matchedDriver?.id ?? null,
              driverName: p.driverName || req.sessionUser?.name || matchedDriver?.name || 'Driver',
              routeLabel: matchedTruck.trip
                ? `${matchedTruck.trip.origin} → ${matchedTruck.trip.destination}`
                : 'Corridor Dispatch',
              cargo: matchedTruck.trip?.cargo ?? 'Freight',
              clientMutationId: item.clientMutationId,
            });
            store.saveTripReport(draft.report, `${draft.report.driverName} (Offline Sync)`);
            results.push({ clientMutationId: item.clientMutationId, status: 'synced' });
          } else if (item.kind === 'doc_upload') {
            const rawB64 = String(item.payload.dataBase64 ?? '');
            const base64Clean = rawB64.includes(',') ? rawB64.split(',')[1] : rawB64;
            const buf = Buffer.from(base64Clean, 'base64');
            const mime = detectFileSignature(buf);
            if (!mime) {
              throw new Error('Invalid file signature in queued document.');
            }
            if (mime !== 'application/pdf' && buf.length > MAX_IMAGE_BYTES) {
              throw new Error('Queued image exceeds 3 MB limit.');
            }
            if (buf.length > MAX_DOC_BYTES) {
              throw new Error('Queued document exceeds 5 MB limit.');
            }
            const meta = DocumentUploadMetaSchema.parse(item.payload);
            const user = req.sessionUser!;
            const exactDriver = findExactDriverForUser(user);
            const out = store.uploadDocument({
              userId: user.id,
              userName: user.name,
              driverId: exactDriver?.id,
              truckId: exactDriver?.truckId ?? undefined,
              docType: meta.docType as DocumentType,
              expiryDate: meta.expiryDate,
              docNumber: meta.docNumber,
              replaceDocId: meta.replaceDocId,
              buffer: buf,
              mimeType: mime,
              originalName: String(item.payload.fileName ?? 'document'),
              actor: `${user.name} (Offline Doc Sync)`,
            });
            if ('errorCode' in out) {
              throw new Error(getUploadErrorMessage(out.errorCode, user.languages?.[0] ?? 'en'));
            }
            store.markMutationProcessed(item.clientMutationId);
            results.push({ clientMutationId: item.clientMutationId, status: 'synced' });
          } else if (item.kind === 'incident_photo') {
            const rawIncidentId = String(item.payload.incidentId ?? '');
            const incidentId = syncedIncidentIdMap.get(rawIncidentId) ?? rawIncidentId;
            const photosRaw = Array.isArray(item.payload.photos) ? item.payload.photos : [];
            const photos: Array<{
              buffer: Buffer;
              mimeType: AllowedMimeType;
              originalName: string;
              caption: string;
              location?: { lat: number; lng: number };
            }> = [];
            for (let i = 0; i < photosRaw.length; i++) {
              const pr = photosRaw[i] as Record<string, unknown>;
              const rawB64 = String(pr.dataBase64 ?? '');
              const base64Clean = rawB64.includes(',') ? rawB64.split(',')[1] : rawB64;
              const buf = Buffer.from(base64Clean, 'base64');
              const mime = detectFileSignature(buf);
              if (!mime || mime === 'application/pdf' || buf.length > MAX_IMAGE_BYTES) {
                throw new Error('Invalid or oversized photo in offline queue.');
              }
              photos.push({
                buffer: buf,
                mimeType: mime,
                originalName: String(pr.fileName ?? `photo_${i + 1}.jpg`),
                caption: String(pr.caption ?? ''),
                location:
                  typeof pr.lat === 'number' && typeof pr.lng === 'number'
                    ? { lat: pr.lat, lng: pr.lng }
                    : undefined,
              });
            }
            const user = req.sessionUser!;
            const exactDriver = findExactDriverForUser(user);
            const out = store.addIncidentAttachments({
              incidentId,
              userId: user.id,
              driverId: exactDriver?.id,
              photos,
              actor: `${user.name} (Offline Photo Sync)`,
            });
            if ('errorCode' in out) {
              throw new Error(out.errorCode);
            }
            store.markMutationProcessed(item.clientMutationId);
            results.push({ clientMutationId: item.clientMutationId, status: 'synced' });
          }
        } catch (err) {
          results.push({
            clientMutationId: item.clientMutationId,
            status: 'error',
            message: err instanceof Error ? err.message : 'Sync item failed validation',
          });
        }
      }

      return res.status(200).json({ results });
    }
  );

  return router;
}

