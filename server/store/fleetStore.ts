import { Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  AuditEntry,
  CallbackRequest,
  CustomerDelayDraft,
  CustomerDraft,
  DocumentReminderDraft,
  DocumentType,
  Driver,
  DriverNotification,
  DriverSelectedPlaceHighlight,
  FleetDocument,
  FleetMetrics,
  Incident,
  IncidentPhotoAttachment,
  IssueType,
  Language,
  NearbyPlace,
  ReplacementCandidate,
  TripReport,
  Truck,
  Urgency,
} from '../../shared/types.js';
import { interpolateCorridor, resolveLocationOnMap } from '../data/corridors.js';
import {
  classifyDocumentExpiry,
  createSeedDocuments,
  createSeedDrivers,
  createSeedIncidents,
  createSeedTripLogs,
  createSeedTrucks,
} from '../data/seed.js';
import {
  AllowedMimeType,
  deleteStoredUploadFile,
  ensureSampleSeedAssets,
  MAX_FILES_PER_DOC_TYPE,
  MAX_FILES_PER_DRIVER,
  MAX_INCIDENT_PHOTOS,
  sanitizeFilename,
  saveSanitizedUploadBuffer,
} from '../services/fileSecurity.js';
import { buildDocumentReminderDraft } from '../services/operationsEngine.js';
import { rankReplacementDrivers } from '../services/replacementRanker.js';

type SSEEventType =
  | 'truck_position'
  | 'incident_created'
  | 'incident_updated'
  | 'replacement_status'
  | 'driver_place_highlight'
  | 'sos_created'
  | 'trip_report_saved'
  | 'document_alert'
  | 'callback_created'
  | 'callback_updated'
  | 'driver_notification'
  | 'metrics_update';

export interface StoreUndoSnapshot {
  kind:
    | 'approve_replacement'
    | 'reject_replacement'
    | 'escalate_incident'
    | 'resolve_incident'
    | 'call_driver'
    | 'draft_customer_delay';
  summary: string;
  incident?: Incident;
  driver?: Driver;
  truck?: Truck;
  draftId?: string;
}

const STATE_FILE = path.resolve(process.cwd(), 'server/data/runtime-state.json');

export class FleetStore {
  private trucks: Truck[] = [];
  private drivers: Driver[] = [];
  private incidents: Incident[] = [];
  private tripLogs: TripReport[] = [];
  private documents: FleetDocument[] = [];
  private documentReminders: DocumentReminderDraft[] = [];
  private docFileKeys = new Map<string, string>();
  private attachmentFileKeys = new Map<string, string>();
  private callbackRequests: CallbackRequest[] = [];
  private driverNotifications: DriverNotification[] = [];
  private processedMutationIds = new Set<string>();
  private audit: AuditEntry[] = [];
  private customerDrafts: CustomerDraft[] = [];
  private driverPlaceHighlights: DriverSelectedPlaceHighlight[] = [];
  private sseClients = new Set<Response>();
  private tickHandle: NodeJS.Timeout | null = null;
  private outreachTimers = new Set<NodeJS.Timeout>();
  private outreachTimerByIncident = new Map<string, NodeJS.Timeout>();
  private demoTimers = new Set<NodeJS.Timeout>();
  private demoActive = false;

  constructor(options?: { enablePersistence?: boolean; startLoop?: boolean }) {
    const enablePersistence = options?.enablePersistence ?? false;
    if (enablePersistence && fs.existsSync(STATE_FILE)) {
      try {
        const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
        if (Array.isArray(raw.trucks) && Array.isArray(raw.drivers)) {
          this.trucks = raw.trucks;
          this.drivers = raw.drivers;
          this.incidents = raw.incidents ?? createSeedIncidents();
          this.audit = raw.audit ?? [];
        } else {
          this.resetToSeed(false);
        }
      } catch {
        this.resetToSeed(false);
      }
    } else {
      this.resetToSeed(false);
    }

    if (options?.startLoop !== false) {
      this.startSimulation();
    }
  }

  public resetToSeed(broadcast = true): void {
    this.clearTimers();
    this.demoActive = false;
    // Clean up custom uploaded files from previous run (never touch sample assets)
    for (const [id, key] of this.docFileKeys.entries()) {
      const existing = this.documents.find((d) => d.id === id);
      if (existing && !existing.isSample) {
        deleteStoredUploadFile(key);
      }
    }
    for (const key of this.attachmentFileKeys.values()) {
      deleteStoredUploadFile(key);
    }
    this.docFileKeys.clear();
    this.attachmentFileKeys.clear();

    this.trucks = createSeedTrucks();
    this.drivers = createSeedDrivers();
    this.incidents = createSeedIncidents();
    this.tripLogs = createSeedTripLogs(this.trucks, this.drivers);
    this.documents = createSeedDocuments(this.drivers, this.trucks);
    this.attachSampleDocumentAssets();
    this.documentReminders = [];
    this.callbackRequests = [];
    this.driverNotifications = [];
    this.processedMutationIds.clear();
    this.customerDrafts = [];
    this.driverPlaceHighlights = [];
    this.audit = [
      {
        id: 'aud-seed-1',
        timestamp: new Date(Date.now() - 40 * 60_000).toISOString(),
        actor: 'System',
        action: 'FLEET_INITIALIZED',
        targetId: 'fleet',
        details: 'Loaded 24 South India corridor trucks, 16 drivers, and 8 shift history records.',
        category: 'incident',
        source: 'system',
      },
      {
        id: 'aud-seed-2',
        timestamp: new Date(Date.now() - 22 * 60_000).toISOString(),
        actor: 'Voice Parser (Rules)',
        action: 'INCIDENT_LOGGED',
        targetId: 'inc-seed-1',
        details: 'KA02EF9012 delay at Vellore toll logged via Hindi voice report.',
        category: 'voice',
        source: 'voice',
        transcript: 'Sir Vellore toll plaza par bahut bada jam laga hai, 45 minute se gaadi ruki hai.',
        parsedIntent: 'driver_report:delay',
        outcome: 'Incident #1 logged',
      },
    ];

    if (broadcast) {
      this.broadcast('truck_position', { trucks: this.trucks });
      this.broadcast('metrics_update', this.getMetrics());
    }
  }

  private clearTimers(): void {
    for (const t of this.outreachTimers) clearTimeout(t);
    this.outreachTimers.clear();
    this.outreachTimerByIncident.clear();
    for (const t of this.demoTimers) clearTimeout(t);
    this.demoTimers.clear();
  }

  public startSimulation(): void {
    if (this.tickHandle) return;
    this.tickHandle = setInterval(() => {
      this.stepSimulation();
    }, 1000);
  }

  public stopSimulation(): void {
    if (this.tickHandle) {
      clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
    this.clearTimers();
    for (const client of this.sseClients) {
      try {
        client.end();
      } catch {
        // ignore closed streams
      }
    }
    this.sseClients.clear();
  }

  public stepSimulation(): void {
    const nowIso = new Date().toISOString();
    for (const truck of this.trucks) {
      if (!truck.trip) continue;

      if (truck.status === 'moving' || truck.status === 'delayed') {
        const speed = truck.status === 'moving' ? 0.0085 : 0.0032;
        let nextProgress = truck.trip.progress + speed * truck.trip.direction;
        if (nextProgress >= 1) {
          nextProgress = 1;
          truck.trip.direction = -1;
          const prevOrigin = truck.trip.origin;
          truck.trip.origin = truck.trip.destination;
          truck.trip.destination = prevOrigin;
        } else if (nextProgress <= 0) {
          nextProgress = 0;
          truck.trip.direction = 1;
          const prevOrigin = truck.trip.origin;
          truck.trip.origin = truck.trip.destination;
          truck.trip.destination = prevOrigin;
        }
        truck.trip.progress = Math.round(nextProgress * 10000) / 10000;
        const pos = interpolateCorridor(
          truck.trip.routeCorridorId,
          truck.trip.progress,
          truck.trip.direction
        );
        const trail = [
          ...truck.position.trail,
          { lat: pos.lat, lng: pos.lng, x: pos.x, y: pos.y },
        ].slice(-8);
        truck.position = {
          lat: pos.lat,
          lng: pos.lng,
          x: pos.x,
          y: pos.y,
          headingDeg: pos.headingDeg,
          trail,
        };
        if (truck.trip.etaMinutes > 0 && Math.random() < 0.2) {
          truck.trip.etaMinutes = Math.max(5, truck.trip.etaMinutes - 1);
        }
        truck.lastUpdated = nowIso;
      } else if (truck.status === 'replacement_en_route' && truck.replacementRoute) {
        truck.replacementRoute.progress = Math.min(
          1,
          Math.round((truck.replacementRoute.progress + 0.04) * 100) / 100
        );
        truck.lastUpdated = nowIso;
      }
    }

    this.broadcast('truck_position', { trucks: this.trucks });
  }

  public registerSseClient(res: Response): void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    this.sseClients.add(res);
    // Initial snapshot push
    res.write(
      `event: truck_position\ndata: ${JSON.stringify({ trucks: this.trucks })}\n\n`
    );
    res.write(
      `event: metrics_update\ndata: ${JSON.stringify(this.getMetrics())}\n\n`
    );

    res.on('close', () => {
      this.sseClients.delete(res);
    });
  }

  private broadcast(event: SSEEventType, payload: unknown): void {
    if (this.sseClients.size === 0) return;
    const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of this.sseClients) {
      try {
        client.write(frame);
      } catch {
        this.sseClients.delete(client);
      }
    }
  }

  public addAudit(entry: Omit<AuditEntry, 'id' | 'timestamp'>): AuditEntry {
    const item: AuditEntry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.audit.unshift(item);
    return item;
  }

  public getTrucks(): Truck[] {
    return this.trucks;
  }

  public getTruckById(id: string): Truck | undefined {
    return this.trucks.find((t) => t.id === id);
  }

  public getDrivers(): Driver[] {
    return this.drivers;
  }

  public addDriver(driver: Driver): void {
    this.drivers.push(driver);
  }

  public getIncidents(): Incident[] {
    return this.incidents;
  }

  public getIncidentById(id: string): Incident | undefined {
    return this.incidents.find((i) => i.id === id);
  }

  public getIncidentByNumberOrId(ref: string | number): Incident | undefined {
    if (typeof ref === 'number') {
      return (
        this.incidents.find((i) => i.incidentNumber === ref) ??
        this.incidents[ref - 1]
      );
    }
    const clean = ref.trim();
    const byId = this.incidents.find((i) => i.id === clean);
    if (byId) return byId;
    const numMatch = clean.match(/^#?(\d+)$/);
    if (numMatch) {
      const n = Number(numMatch[1]);
      return (
        this.incidents.find((i) => i.incidentNumber === n) ??
        this.incidents[n - 1]
      );
    }
    return undefined;
  }

  public getAudit(): AuditEntry[] {
    return this.audit;
  }

  public getCustomerDrafts(): CustomerDraft[] {
    return this.customerDrafts;
  }

  public getTripLogs(): TripReport[] {
    return this.tripLogs;
  }

  public getDocuments(): FleetDocument[] {
    return this.documents;
  }

  public getDocumentById(id: string): FleetDocument | undefined {
    return this.documents.find((d) => d.id === id);
  }

  public getDocumentStorageKey(docId: string): string | undefined {
    return this.docFileKeys.get(docId);
  }

  public getExpiringDocuments(): FleetDocument[] {
    return this.documents.filter(
      (d) => d.status === 'expiring_soon' || d.status === 'expired'
    );
  }

  private attachSampleDocumentAssets(): void {
    try {
      const { sampleDlKey, samplePermitKey, sampleInsuranceKey } =
        ensureSampleSeedAssets();
      for (const doc of this.documents) {
        if (doc.id === 'doc-dl-drv-1' || doc.id === 'doc-dl-drv-2') {
          doc.hasFile = true;
          doc.isSample = true;
          doc.fileName = 'sample_driving_licence_placeholder.png';
          doc.mimeType = 'image/png';
          doc.fileSize = 4200;
          doc.uploadedAt = new Date(Date.now() - 86_400_000 * 12).toISOString();
          doc.verificationStatus = 'verified';
          this.docFileKeys.set(doc.id, sampleDlKey);
        } else if (doc.id === 'doc-permit-trk-1' || doc.id === 'doc-permit-trk-2') {
          doc.hasFile = true;
          doc.isSample = true;
          doc.fileName = 'sample_national_permit.pdf';
          doc.mimeType = 'application/pdf';
          doc.fileSize = 650;
          doc.uploadedAt = new Date(Date.now() - 86_400_000 * 6).toISOString();
          doc.verificationStatus = 'pending';
          this.docFileKeys.set(doc.id, samplePermitKey);
        } else if (doc.id === 'doc-insurance-trk-1') {
          doc.hasFile = true;
          doc.isSample = true;
          doc.fileName = 'sample_insurance_placeholder.png';
          doc.mimeType = 'image/png';
          doc.fileSize = 4200;
          doc.uploadedAt = new Date(Date.now() - 86_400_000 * 4).toISOString();
          doc.verificationStatus = 'pending';
          this.docFileKeys.set(doc.id, sampleInsuranceKey);
        }
      }
    } catch {
      // ignore if disk unavailable
    }
  }

  public uploadDocument(input: {
    userId: string;
    userName: string;
    driverId?: string;
    truckId?: string;
    docType: DocumentType;
    docNumber?: string;
    expiryDate: string;
    originalName: string;
    mimeType: AllowedMimeType;
    buffer: Buffer;
    replaceDocId?: string;
    actor: string;
  }):
    | { doc: FleetDocument; exifStripped: boolean }
    | { errorCode: 'MAX_PER_TYPE' | 'MAX_PER_DRIVER' | 'DISK_FULL' } {
    const ownedUploads = this.documents.filter(
      (d) =>
        !d.isSample &&
        d.hasFile &&
        (d.uploadedByUserId === input.userId ||
          (input.driverId && d.driverId === input.driverId))
    );

    const existingTarget = input.replaceDocId
      ? this.documents.find((d) => d.id === input.replaceDocId)
      : undefined;

    if (!existingTarget) {
      if (ownedUploads.length >= MAX_FILES_PER_DRIVER) {
        return { errorCode: 'MAX_PER_DRIVER' };
      }
      const typeUploads = ownedUploads.filter((d) => d.docType === input.docType);
      if (typeUploads.length >= MAX_FILES_PER_DOC_TYPE) {
        return { errorCode: 'MAX_PER_TYPE' };
      }
    }

    let saved: { storageKey: string; fileSize: number; exifStripped: boolean };
    try {
      saved = saveSanitizedUploadBuffer(input.buffer, input.mimeType);
    } catch (err) {
      if ((err as Error & { code?: string }).code === 'DISK_QUOTA_EXCEEDED') {
        return { errorCode: 'DISK_FULL' };
      }
      throw err;
    }

    const driver = input.driverId
      ? this.drivers.find((d) => d.id === input.driverId)
      : this.drivers.find(
          (d) => d.name.toLowerCase() === input.userName.toLowerCase()
        );
    const truck = input.truckId
      ? this.trucks.find((t) => t.id === input.truckId)
      : driver?.truckId
        ? this.trucks.find((t) => t.id === driver.truckId)
        : undefined;

    const cleanFileName = sanitizeFilename(input.originalName, input.mimeType);
    const { daysRemaining, status } = classifyDocumentExpiry(input.expiryDate);
    const nowIso = new Date().toISOString();

    if (existingTarget) {
      const oldKey = this.docFileKeys.get(existingTarget.id);
      if (oldKey && !existingTarget.isSample) {
        deleteStoredUploadFile(oldKey);
      }
      existingTarget.expiryDate = input.expiryDate;
      existingTarget.daysRemaining = daysRemaining;
      existingTarget.status = status;
      existingTarget.docNumber =
        input.docNumber?.trim() || existingTarget.docNumber;
      existingTarget.uploadedByUserId = input.userId;
      existingTarget.uploadedAt = nowIso;
      existingTarget.fileName = cleanFileName;
      existingTarget.mimeType = input.mimeType;
      existingTarget.fileSize = saved.fileSize;
      existingTarget.hasFile = true;
      existingTarget.isSample = false;
      existingTarget.verificationStatus = 'pending';
      existingTarget.verificationReason = undefined;
      existingTarget.verifiedBy = undefined;
      existingTarget.verifiedAt = undefined;
      if (!existingTarget.driverId && driver?.id) {
        existingTarget.driverId = driver.id;
        existingTarget.driverName = driver.name;
      }
      this.docFileKeys.set(existingTarget.id, saved.storageKey);

      this.addAudit({
        actor: input.actor,
        action: 'DOCUMENT_UPLOADED',
        targetId: existingTarget.id,
        details: `Replaced ${existingTarget.docType} file (${cleanFileName}, ${Math.round(saved.fileSize / 1024)} KB${saved.exifStripped ? ', EXIF stripped' : ''}).`,
        category: 'documents',
      });
      this.broadcast('document_alert', { doc: existingTarget });
      return { doc: existingTarget, exifStripped: saved.exifStripped };
    }

    const isDriverDoc = input.docType === 'driving_licence';
    const docId = `doc-up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newDoc: FleetDocument = {
      id: docId,
      ownerType: isDriverDoc || !truck ? 'driver' : 'truck',
      ownerId: isDriverDoc ? driver?.id ?? input.userId : truck?.id ?? input.userId,
      ownerName: isDriverDoc
        ? driver?.name ?? input.userName
        : truck?.number ?? driver?.name ?? input.userName,
      driverId: driver?.id,
      driverName: driver?.name ?? input.userName,
      truckId: truck?.id,
      truckNumber: truck?.number,
      docType: input.docType,
      docNumber:
        input.docNumber?.trim() ||
        `${input.docType.slice(0, 3).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`,
      expiryDate: input.expiryDate,
      daysRemaining,
      status,
      uploadedByUserId: input.userId,
      uploadedAt: nowIso,
      fileName: cleanFileName,
      mimeType: input.mimeType,
      fileSize: saved.fileSize,
      hasFile: true,
      verificationStatus: 'pending',
      isSample: false,
    };

    this.documents.unshift(newDoc);
    this.docFileKeys.set(docId, saved.storageKey);

    this.addAudit({
      actor: input.actor,
      action: 'DOCUMENT_UPLOADED',
      targetId: docId,
      details: `Uploaded ${newDoc.docType} (${cleanFileName}, ${Math.round(saved.fileSize / 1024)} KB${saved.exifStripped ? ', EXIF stripped' : ''}) expires ${newDoc.expiryDate}.`,
      category: 'documents',
    });
    this.broadcast('document_alert', { doc: newDoc });
    return { doc: newDoc, exifStripped: saved.exifStripped };
  }

  public deleteDocumentById(docId: string, actor: string): boolean {
    const idx = this.documents.findIndex((d) => d.id === docId);
    if (idx === -1) return false;
    const doc = this.documents[idx];
    const key = this.docFileKeys.get(docId);
    if (key && !doc.isSample) {
      deleteStoredUploadFile(key);
    }
    this.docFileKeys.delete(docId);

    if (doc.id.startsWith('doc-up-')) {
      this.documents.splice(idx, 1);
    } else {
      doc.hasFile = false;
      doc.fileName = undefined;
      doc.mimeType = undefined;
      doc.fileSize = undefined;
      doc.uploadedAt = undefined;
      doc.isSample = false;
    }

    this.addAudit({
      actor,
      action: 'DOCUMENT_DELETED',
      targetId: docId,
      details: `Deleted uploaded file for ${doc.ownerName} ${doc.docType}.`,
      category: 'documents',
    });
    this.broadcast('document_alert', { deletedId: docId });
    return true;
  }

  public deleteDriverFiles(params: {
    userId: string;
    driverId?: string;
    actor: string;
  }): number {
    let deletedCount = 0;
    const targets = this.documents.filter(
      (d) =>
        d.hasFile &&
        !d.isSample &&
        (d.uploadedByUserId === params.userId ||
          (params.driverId && d.driverId === params.driverId))
    );

    for (const doc of targets) {
      if (this.deleteDocumentById(doc.id, params.actor)) {
        deletedCount++;
      }
    }

    if (deletedCount > 0) {
      this.addAudit({
        actor: params.actor,
        action: 'DRIVER_FILES_DELETED',
        targetId: params.driverId ?? params.userId,
        details: `Driver deleted ${deletedCount} uploaded file(s) from FleetSaathi.`,
        category: 'documents',
      });
    }
    return deletedCount;
  }

  public reviewDocument(params: {
    docId: string;
    decision: 'verified' | 'rejected';
    reason?: string;
    actor: string;
  }): FleetDocument | null {
    const doc = this.getDocumentById(params.docId);
    if (!doc) return null;

    doc.verificationStatus = params.decision;
    doc.verificationReason =
      params.decision === 'rejected'
        ? params.reason?.trim() || 'Document unclear or expired — please upload a clearer copy.'
        : undefined;
    doc.verifiedBy = params.actor;
    doc.verifiedAt = new Date().toISOString();

    const notif: DriverNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      driverId: doc.driverId,
      userId: doc.uploadedByUserId,
      kind:
        params.decision === 'verified'
          ? 'document_verified'
          : 'document_rejected',
      title:
        params.decision === 'verified'
          ? `${doc.docType.replace(/_/g, ' ').toUpperCase()} Verified`
          : `${doc.docType.replace(/_/g, ' ').toUpperCase()} Rejected — Re-upload Needed`,
      message:
        params.decision === 'verified'
          ? `Manager verified ${doc.ownerName}'s ${doc.docType.replace(/_/g, ' ')} (${doc.docNumber}).`
          : `Rejected: ${doc.verificationReason}`,
      documentId: doc.id,
      createdAt: new Date().toISOString(),
    };
    this.driverNotifications.unshift(notif);
    this.driverNotifications = this.driverNotifications.slice(0, 40);

    this.addAudit({
      actor: params.actor,
      action:
        params.decision === 'verified'
          ? 'DOCUMENT_VERIFIED'
          : 'DOCUMENT_REJECTED',
      targetId: doc.id,
      details: `${params.decision === 'verified' ? 'Verified' : 'Rejected'} ${doc.ownerName} ${doc.docType}${doc.verificationReason ? ` (${doc.verificationReason})` : ''}.`,
      category: 'documents',
    });

    this.broadcast('document_alert', { doc });
    this.broadcast('driver_notification', notif);
    return doc;
  }

  public addIncidentAttachments(params: {
    incidentId: string;
    userId: string;
    driverId?: string | null;
    photos: Array<{
      buffer: Buffer;
      mimeType: AllowedMimeType;
      originalName: string;
      caption: string;
      location?: { lat: number; lng: number };
    }>;
    actor: string;
  }):
    | { incident: Incident; added: IncidentPhotoAttachment[] }
    | { errorCode: 'NOT_FOUND' | 'MAX_INCIDENT_PHOTOS' | 'DISK_FULL' } {
    const incident = this.getIncidentById(params.incidentId);
    if (!incident) return { errorCode: 'NOT_FOUND' };

    const existing = incident.attachments ?? [];
    if (existing.length + params.photos.length > MAX_INCIDENT_PHOTOS) {
      return { errorCode: 'MAX_INCIDENT_PHOTOS' };
    }

    const added: IncidentPhotoAttachment[] = [];
    for (const p of params.photos) {
      let saved: { storageKey: string; fileSize: number; exifStripped: boolean };
      try {
        saved = saveSanitizedUploadBuffer(p.buffer, p.mimeType);
      } catch (err) {
        if ((err as Error & { code?: string }).code === 'DISK_QUOTA_EXCEEDED') {
          return { errorCode: 'DISK_FULL' };
        }
        throw err;
      }

      const attId = `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const att: IncidentPhotoAttachment = {
        id: attId,
        incidentId: incident.id,
        truckId: incident.truckId,
        uploadedByUserId: params.userId,
        driverId: params.driverId ?? incident.driverId,
        caption: p.caption.trim(),
        mimeType: p.mimeType,
        fileSize: saved.fileSize,
        fileName: sanitizeFilename(p.originalName, p.mimeType),
        createdAt: new Date().toISOString(),
        location: p.location,
      };
      this.attachmentFileKeys.set(attId, saved.storageKey);
      added.push(att);
    }

    incident.attachments = [...existing, ...added];

    this.addAudit({
      actor: params.actor,
      action: 'INCIDENT_PHOTO_ATTACHED',
      targetId: incident.id,
      details: `Attached ${added.length} photo(s) to ${incident.truckNumber} incident #${incident.incidentNumber ?? incident.id} (EXIF stripped).`,
      category: 'incident',
    });

    this.broadcast('incident_updated', incident);
    return { incident, added };
  }

  public getAttachmentById(
    attachmentId: string
  ): { attachment: IncidentPhotoAttachment; incident: Incident } | null {
    for (const inc of this.incidents) {
      const att = inc.attachments?.find((a) => a.id === attachmentId);
      if (att) return { attachment: att, incident: inc };
    }
    return null;
  }

  public getAttachmentStorageKey(attachmentId: string): string | undefined {
    return this.attachmentFileKeys.get(attachmentId);
  }

  public setAttachmentAiCaption(
    attachmentId: string,
    aiCaption: string
  ): IncidentPhotoAttachment | null {
    const found = this.getAttachmentById(attachmentId);
    if (!found) return null;
    found.attachment.aiCaption = aiCaption;
    this.broadcast('incident_updated', found.incident);
    return found.attachment;
  }

  public requestMoreIncidentPhotos(params: {
    incidentId: string;
    note?: string;
    actor: string;
  }): Incident | null {
    const incident = this.getIncidentById(params.incidentId);
    if (!incident) return null;
    const nowIso = new Date().toISOString();
    incident.photoRequestedAt = nowIso;
    incident.photoRequestNote =
      params.note?.trim() ||
      'Manager requested clearer photos of the damaged part or cargo.';

    const notif: DriverNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      driverId: incident.driverId,
      kind: 'photo_requested',
      title: `Photo Request · ${incident.truckNumber}`,
      message: incident.photoRequestNote,
      incidentId: incident.id,
      createdAt: nowIso,
    };
    this.driverNotifications.unshift(notif);
    this.driverNotifications = this.driverNotifications.slice(0, 40);

    this.addAudit({
      actor: params.actor,
      action: 'INCIDENT_MORE_PHOTOS_REQUESTED',
      targetId: incident.id,
      details: `Manager requested more photos for ${incident.truckNumber}: ${incident.photoRequestNote}`,
      category: 'incident',
    });

    this.broadcast('incident_updated', incident);
    this.broadcast('driver_notification', notif);
    return incident;
  }

  public getCallbackRequests(): CallbackRequest[] {
    return this.callbackRequests;
  }

  public createCallbackRequest(input: {
    driverId: string | null;
    userId?: string;
    driverName: string;
    truckNumber: string;
    phone: string;
    reason: string;
    preferredTime: string;
    note?: string;
    actor: string;
  }): CallbackRequest {
    const cb: CallbackRequest = {
      id: `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      driverId: input.driverId,
      userId: input.userId,
      driverName: input.driverName,
      truckNumber: input.truckNumber,
      phone: input.phone,
      reason: input.reason.trim(),
      preferredTime: input.preferredTime.trim() || 'ASAP',
      note: input.note?.trim() || undefined,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.callbackRequests.unshift(cb);

    this.addAudit({
      actor: input.actor,
      action: 'CALLBACK_REQUESTED',
      targetId: cb.id,
      details: `${cb.driverName} (${cb.truckNumber}) requested callback: ${cb.reason} (${cb.preferredTime}).`,
      category: 'dispatch',
    });

    this.broadcast('callback_created', cb);
    return cb;
  }

  public markCallbackDone(id: string, actor: string): CallbackRequest | null {
    const cb = this.callbackRequests.find((c) => c.id === id);
    if (!cb) return null;
    cb.status = 'done';
    cb.completedAt = new Date().toISOString();
    cb.completedBy = actor;

    this.addAudit({
      actor,
      action: 'CALLBACK_DONE',
      targetId: cb.id,
      details: `Marked callback request from ${cb.driverName} (${cb.truckNumber}) as done.`,
      category: 'dispatch',
    });

    this.broadcast('callback_updated', cb);
    return cb;
  }

  public getDriverNotifications(): DriverNotification[] {
    return this.driverNotifications;
  }

  public hasProcessedMutation(clientMutationId?: string): boolean {
    if (!clientMutationId) return false;
    return this.processedMutationIds.has(clientMutationId);
  }

  public markMutationProcessed(clientMutationId?: string): void {
    if (clientMutationId) {
      this.processedMutationIds.add(clientMutationId);
    }
  }

  public getDriverPlaceHighlights(): DriverSelectedPlaceHighlight[] {
    return this.driverPlaceHighlights;
  }

  public recordDriverPlaceHighlight(input: {
    truckId: string;
    truckNumber: string;
    driverName: string;
    reason: 'hospital' | 'breakdown';
    driverLat: number;
    driverLng: number;
    place: NearbyPlace;
    actor?: string;
  }): DriverSelectedPlaceHighlight {
    const highlight: DriverSelectedPlaceHighlight = {
      id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      truckId: input.truckId,
      truckNumber: input.truckNumber,
      driverName: input.driverName,
      reason: input.reason,
      driverLat: input.driverLat,
      driverLng: input.driverLng,
      place: input.place,
      createdAt: new Date().toISOString(),
    };

    // Replace previous highlight for same truck or prepend
    this.driverPlaceHighlights = [
      highlight,
      ...this.driverPlaceHighlights.filter((h) => h.truckId !== input.truckId),
    ].slice(0, 12);

    this.addAudit({
      actor: input.actor ?? input.driverName,
      action:
        input.reason === 'hospital'
          ? 'DRIVER_HOSPITAL_SELECTED'
          : 'DRIVER_BREAKDOWN_STOP_SELECTED',
      targetId: input.truckNumber,
      details: `${input.driverName} (${input.truckNumber}) selected ${input.place.name} (${input.place.distanceKm} km away) during ${input.reason} workflow.`,
      category: input.reason === 'hospital' ? 'safety' : 'incident',
      source: 'ui',
      outcome: `${input.place.name} pinned on Manager Live Map`,
    });

    this.broadcast('driver_place_highlight', highlight);
    return highlight;
  }

  public getMetrics(): FleetMetrics {
    const resolvedWithTime = this.incidents.filter((i) => i.resolvedAt);
    let avgResolutionMinutes = 16;
    if (resolvedWithTime.length > 0) {
      const totalMins = resolvedWithTime.reduce((acc, inc) => {
        const diff =
          (new Date(inc.resolvedAt!).getTime() -
            new Date(inc.createdAt).getTime()) /
          60_000;
        return acc + Math.max(2, diff);
      }, 0);
      avgResolutionMinutes = Math.round(totalMins / resolvedWithTime.length);
    }

    const openCriticalIncidents = this.incidents.filter(
      (i) =>
        i.status !== 'resolved' &&
        (i.urgency === 'critical' || i.needs_human || i.status === 'escalated')
    ).length;

    const trucksMoving = this.trucks.filter((t) => t.status === 'moving').length;
    const trucksIdle = this.trucks.filter((t) => t.status === 'idle').length;
    const trucksDelayed = this.trucks.filter((t) => t.status === 'delayed').length;
    const trucksBreakdown = this.trucks.filter((t) => t.status === 'breakdown').length;
    const trucksReplacement = this.trucks.filter(
      (t) => t.status === 'replacement_en_route'
    ).length;

    const incidentsToday = this.incidents.length;
    // Assume 30 manual phone-chain minutes saved per AI-assisted incident
    const managerMinutesSaved = Math.max(
      0,
      incidentsToday * 30 - incidentsToday * Math.min(8, Math.round(avgResolutionMinutes / 3))
    );

    return {
      incidentsToday,
      avgResolutionMinutes,
      managerMinutesSaved,
      openCriticalIncidents,
      trucksMoving,
      trucksIdle,
      trucksDelayed,
      trucksBreakdown,
      trucksReplacement,
    };
  }

  public createIncident(input: {
    truckId?: string;
    truckNumber?: string;
    driverId?: string | null;
    driverName?: string;
    language: Language;
    transcript: string;
    location: string;
    locationCoords?: { lat: number; lng: number; x: number; y: number };
    issue_type: IssueType;
    urgency: Urgency;
    summary_english: string;
    needs_human: boolean;
    confidence: number;
    actor?: string;
  }): Incident {
    const truck =
      (input.truckId
        ? this.trucks.find((t) => t.id === input.truckId)
        : undefined) ??
      (input.truckNumber
        ? this.trucks.find(
            (t) => t.number.toUpperCase() === input.truckNumber!.toUpperCase()
          )
        : undefined) ??
      this.trucks[0];

    const driver =
      (input.driverId
        ? this.drivers.find((d) => d.id === input.driverId)
        : undefined) ??
      (truck.driverId
        ? this.drivers.find((d) => d.id === truck.driverId)
        : undefined) ??
      null;

    // Server-side safety check enforced again on creation
    const safetyTriggered =
      input.issue_type === 'accident' ||
      input.issue_type === 'sos' ||
      input.urgency === 'critical' ||
      input.confidence < 0.7 ||
      input.needs_human;

    let escalation_reason: string | undefined;
    if (input.issue_type === 'sos') {
      escalation_reason = 'SOS emergency alert triggered by driver — immediate manager intervention required.';
    } else if (input.issue_type === 'accident') {
      escalation_reason = 'Accident reported — immediate human manager intervention required.';
    } else if (input.urgency === 'critical') {
      escalation_reason = 'Critical urgency detected — routed directly to manager.';
    } else if (input.confidence < 0.7) {
      escalation_reason = `Low parser confidence (${Math.round(input.confidence * 100)}%) — manual verification required.`;
    }

    const coords =
      input.locationCoords ??
      (() => {
        const loc = resolveLocationOnMap(input.location);
        return loc.city.includes('Unconfirmed')
          ? {
              lat: truck.position.lat,
              lng: truck.position.lng,
              x: truck.position.x,
              y: truck.position.y,
            }
          : { lat: loc.lat, lng: loc.lng, x: loc.x, y: loc.y };
      })();

    const suggestedSteps = this.buildSuggestedSteps(
      input.issue_type,
      safetyTriggered,
      truck.number
    );

    const nextNumber =
      this.incidents.reduce(
        (max, inc) => Math.max(max, inc.incidentNumber ?? 0),
        0
      ) + 1;

    const incident: Incident = {
      id: `inc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      incidentNumber: nextNumber,
      truckId: truck.id,
      truckNumber: truck.number,
      driverId: driver?.id ?? null,
      driverName: input.driverName ?? driver?.name ?? 'Fleet Driver',
      language: input.language,
      transcript: input.transcript,
      location: input.location,
      locationCoords: coords,
      issue_type: input.issue_type,
      urgency: input.urgency,
      summary_english: input.summary_english,
      needs_human: safetyTriggered,
      escalation_reason,
      confidence: input.confidence,
      status: safetyTriggered
        ? 'escalated'
        : input.issue_type === 'breakdown' ||
            input.issue_type === 'driver_unavailable'
          ? 'replacement_pending'
          : 'open',
      rejectedDriverIds: [],
      outreachState: 'idle',
      createdAt: new Date().toISOString(),
      tripSummary: truck.trip
        ? `${truck.trip.origin} -> ${truck.trip.destination} · ${truck.trip.cargo}`
        : undefined,
      suggestedSteps,
    };

    this.incidents.unshift(incident);

    // Update affected truck position & status on live map
    if (
      input.issue_type === 'breakdown' ||
      input.issue_type === 'accident' ||
      input.issue_type === 'sos'
    ) {
      truck.status = 'breakdown';
      truck.position = {
        ...truck.position,
        lat: coords.lat,
        lng: coords.lng,
        x: coords.x,
        y: coords.y,
      };
    } else if (input.issue_type === 'delay') {
      truck.status = 'delayed';
    } else if (input.issue_type === 'driver_unavailable') {
      truck.status = 'idle';
    }
    truck.lastUpdated = new Date().toISOString();

    this.addAudit({
      actor: input.actor ?? `${incident.driverName} (Voice)`,
      action:
        input.issue_type === 'sos'
          ? 'SOS_EMERGENCY_TRIGGERED'
          : safetyTriggered
            ? 'SAFETY_ESCALATION_CREATED'
            : 'INCIDENT_CREATED',
      targetId: incident.id,
      details: `${truck.number}: ${incident.summary_english}${escalation_reason ? ` [${escalation_reason}]` : ''}`,
      category: safetyTriggered ? 'safety' : 'incident',
    });

    this.broadcast('incident_created', incident);
    if (input.issue_type === 'sos') {
      this.broadcast('sos_created', incident);
    }
    this.broadcast('truck_position', { trucks: this.trucks });
    this.broadcast('metrics_update', this.getMetrics());

    return incident;
  }

  public createSosIncident(input: {
    truckId?: string;
    truckNumber?: string;
    driverId?: string | null;
    driverName?: string;
    language: Language;
    lat?: number;
    lng?: number;
    note?: string;
    clientMutationId?: string;
    actor?: string;
  }): Incident {
    const truck =
      (input.truckId ? this.trucks.find((t) => t.id === input.truckId) : undefined) ??
      (input.truckNumber
        ? this.trucks.find((t) => t.number.toUpperCase() === input.truckNumber!.toUpperCase())
        : undefined) ??
      this.trucks[0];

    const coords =
      typeof input.lat === 'number' && typeof input.lng === 'number'
        ? {
            lat: input.lat,
            lng: input.lng,
            x: truck.position.x,
            y: truck.position.y,
          }
        : {
            lat: truck.position.lat,
            lng: truck.position.lng,
            x: truck.position.x,
            y: truck.position.y,
          };

    const incident = this.createIncident({
      truckId: truck.id,
      truckNumber: truck.number,
      driverId: input.driverId ?? truck.driverId,
      driverName: input.driverName,
      language: input.language,
      transcript: input.note?.trim() || 'SOS emergency trigger activated by driver',
      location: `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)} (${truck.trip?.origin ?? 'Corridor'} route)`,
      locationCoords: coords,
      issue_type: 'sos',
      urgency: 'critical',
      summary_english: `URGENT SOS from ${input.driverName ?? 'driver'} on ${truck.number} at ${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)}.`,
      needs_human: true,
      confidence: 1,
      actor: input.actor ?? `${input.driverName ?? 'Driver'} (SOS)`,
    });

    this.markMutationProcessed(input.clientMutationId);
    return incident;
  }

  public acknowledgeSos(incidentId: string, actor = 'Fleet Manager'): Incident | null {
    const incident = this.getIncidentById(incidentId);
    if (!incident) return null;

    incident.escalation_reason = `SOS acknowledged by ${actor} at ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}.`;
    this.addAudit({
      actor,
      action: 'SOS_ACKNOWLEDGED',
      targetId: incident.id,
      details: `${actor} acknowledged SOS emergency for ${incident.truckNumber} (${incident.driverName}).`,
      category: 'safety',
    });

    this.broadcast('incident_updated', incident);
    return incident;
  }

  public saveTripReport(
    draft: Omit<TripReport, 'id' | 'createdAt'>,
    actor = 'Driver Voice'
  ): TripReport {
    const report: TripReport = {
      id: `triplog-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: new Date().toISOString(),
      ...draft,
      status: 'completed',
    };

    this.tripLogs.unshift(report);
    this.markMutationProcessed(draft.clientMutationId);

    // Mark truck idle/available & assigned driver available
    const truck = this.getTruckById(report.truckId);
    if (truck) {
      truck.status = 'idle';
      if (truck.trip) {
        truck.trip.progress = 1;
        truck.trip.etaMinutes = 0;
      }
      truck.lastUpdated = report.createdAt;
    }
    if (report.driverId) {
      const drv = this.drivers.find((d) => d.id === report.driverId);
      if (drv) {
        drv.status = 'available';
      }
    }

    this.addAudit({
      actor,
      action: 'TRIP_REPORT_SAVED',
      targetId: report.id,
      details: `${report.truckNumber} trip completed (${report.routeLabel}): ${report.damaged_items.count} damaged, ${report.shortage.count} short, ${report.fuel_litres ?? 0}L fuel.`,
      category: 'voice',
      source: 'voice',
      transcript: report.transcript,
      parsedIntent: 'trip_end_report',
      outcome: 'Truck marked available',
    });

    this.broadcast('trip_report_saved', report);
    this.broadcast('truck_position', { trucks: this.trucks });
    this.broadcast('metrics_update', this.getMetrics());
    return report;
  }

  public createDocumentReminder(
    docId: string,
    language: Language,
    actor = 'Fleet Manager'
  ): DocumentReminderDraft | null {
    const doc = this.documents.find((d) => d.id === docId);
    if (!doc) return null;
    const base = buildDocumentReminderDraft(doc, language);
    const draft: DocumentReminderDraft = {
      id: `docrem-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: new Date().toISOString(),
      status: 'draft_ready',
      ...base,
    };
    this.documentReminders.unshift(draft);
    this.addAudit({
      actor,
      action: 'DOCUMENT_REMINDER_DRAFT_CREATED',
      targetId: doc.id,
      details: `Prepared renewal reminder draft for ${doc.ownerName} ${doc.docType} (not auto-sent).`,
      category: 'dispatch',
    });
    return draft;
  }

  public recordGeneratedCustomerDraft(
    draftInput: Omit<CustomerDelayDraft, 'id' | 'createdAt' | 'status'>,
    actor = 'Fleet Manager'
  ): CustomerDelayDraft {
    const draft: CustomerDelayDraft = {
      id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: new Date().toISOString(),
      status: 'draft_ready',
      ...draftInput,
    };
    this.customerDrafts.unshift(draft);
    this.addAudit({
      actor,
      action: 'CUSTOMER_DELAY_DRAFT_CREATED',
      targetId: draft.truckNumber,
      details: `Prepared ${draft.language.toUpperCase()} customer delay update draft for ${draft.truckNumber} (not auto-sent).`,
      category: 'dispatch',
    });
    return draft;
  }

  private buildSuggestedSteps(
    issueType: IssueType,
    safetyTriggered: boolean,
    truckNumber: string
  ): string[] {
    if (issueType === 'sos') {
      return [
        `Call driver of ${truckNumber} immediately to verify safety`,
        'Dispatch highway emergency / nearest hospital assistance if needed',
        'Acknowledge SOS on dashboard once voice contact is confirmed',
      ];
    }
    if (safetyTriggered) {
      return [
        `Call driver of ${truckNumber} immediately to verify safety`,
        'Dispatch highway emergency / local supervisor if needed',
        'Hold automated replacement until driver safety is confirmed',
      ];
    }
    switch (issueType) {
      case 'breakdown':
        return [
          'Approve top ranked standby driver for cargo transfer or relief',
          'Dispatch nearest corridor mechanic to inspect vehicle',
          'Update consignee ETA if transfer takes > 45 mins',
        ];
      case 'driver_unavailable':
        return [
          'Approve highest-ranked rested relief driver nearby',
          'Confirm handoff keys & e-way bill at nearest staging point',
        ];
      case 'missing_goods':
        return [
          'Hold departure and verify seal number with warehouse supervisor',
          'Collect dock tally photo before resuming transit',
        ];
      case 'delay':
        return [
          'Inform consignee of updated ETA',
          'Monitor corridor flow; reroute only if blockage > 60 mins',
        ];
      default:
        return ['Review driver transcript and call driver to confirm details'];
    }
  }

  public updateIncidentStatus(
    id: string,
    status: Incident['status'],
    actor = 'Fleet Manager'
  ): Incident | null {
    const incident = this.getIncidentById(id);
    if (!incident) return null;

    incident.status = status;
    if (status === 'resolved') {
      incident.resolvedAt = new Date().toISOString();
      const truck = this.getTruckById(incident.truckId);
      if (truck && (truck.status === 'breakdown' || truck.status === 'delayed')) {
        truck.status = 'moving';
        truck.replacementRoute = undefined;
      }
    }

    this.addAudit({
      actor,
      action: 'INCIDENT_STATUS_UPDATED',
      targetId: incident.id,
      details: `Status changed to ${status} for ${incident.truckNumber}.`,
      category: 'incident',
    });

    this.broadcast('incident_updated', incident);
    this.broadcast('truck_position', { trucks: this.trucks });
    this.broadcast('metrics_update', this.getMetrics());
    return incident;
  }

  public getReplacementsForIncident(id: string): ReplacementCandidate[] {
    const incident = this.getIncidentById(id);
    if (!incident) return [];
    return rankReplacementDrivers(incident, this.drivers);
  }

  public approveReplacement(
    incidentId: string,
    driverId: string,
    options?: { simulateDecline?: boolean; actor?: string }
  ): { incident: Incident; candidate: Driver } | { error: string } {
    const incident = this.getIncidentById(incidentId);
    if (!incident) return { error: 'Incident not found' };
    const candidate = this.drivers.find((d) => d.id === driverId);
    if (!candidate) return { error: 'Driver not found' };

    const actor = options?.actor ?? 'Fleet Manager';
    incident.status = 'outreach_in_progress';
    incident.outreachCandidateId = candidate.id;
    incident.outreachState = 'calling';
    candidate.status = 'outreach_calling';

    this.addAudit({
      actor,
      action: 'REPLACEMENT_APPROVED_OUTREACH_STARTED',
      targetId: incident.id,
      details: `Approved ${candidate.name} (${candidate.homeCity}); automated call initiated.`,
      category: 'dispatch',
    });

    this.broadcast('replacement_status', {
      incidentId: incident.id,
      driverId: candidate.id,
      driverName: candidate.name,
      state: 'calling',
      message: `Calling ${candidate.name}...`,
    });
    this.broadcast('incident_updated', incident);

    // Simulate telephony response in ~1.8s
    const prevTimer = this.outreachTimerByIncident.get(incident.id);
    if (prevTimer) {
      clearTimeout(prevTimer);
      this.outreachTimers.delete(prevTimer);
    }

    const timer = setTimeout(() => {
      this.outreachTimers.delete(timer);
      this.outreachTimerByIncident.delete(incident.id);
      if (options?.simulateDecline) {
        incident.outreachState = 'declined';
        incident.status = 'replacement_pending';
        incident.rejectedDriverIds = [
          ...(incident.rejectedDriverIds ?? []),
          candidate.id,
        ];
        candidate.status = 'available';

        this.addAudit({
          actor: 'Telephony Outreach',
          action: 'REPLACEMENT_DECLINED',
          targetId: incident.id,
          details: `${candidate.name} could not accept shift; advancing to next candidate.`,
          category: 'dispatch',
        });

        this.broadcast('replacement_status', {
          incidentId: incident.id,
          driverId: candidate.id,
          driverName: candidate.name,
          state: 'declined',
          message: `${candidate.name} declined. Moving to next ranked driver.`,
        });
        this.broadcast('incident_updated', incident);
        return;
      }

      incident.outreachState = 'accepted';
      incident.status = 'replacement_confirmed';
      incident.assignedReplacementDriverId = candidate.id;
      incident.assignedReplacementDriverName = candidate.name;
      incident.resolvedAt = new Date().toISOString();
      candidate.status = 'assigned_replacement';
      candidate.truckId = incident.truckId;

      const truck = this.getTruckById(incident.truckId);
      if (truck) {
        truck.status = 'replacement_en_route';
        truck.driverId = candidate.id;
        truck.replacementRoute = {
          from: {
            lat: candidate.location.lat,
            lng: candidate.location.lng,
            x: candidate.location.x,
            y: candidate.location.y,
            city: candidate.location.city,
          },
          to: {
            lat: incident.locationCoords.lat,
            lng: incident.locationCoords.lng,
            x: incident.locationCoords.x,
            y: incident.locationCoords.y,
            city: incident.location,
          },
          driverName: candidate.name,
          progress: 0.1,
        };
        truck.lastUpdated = new Date().toISOString();
      }

      this.addAudit({
        actor: 'Telephony Outreach',
        action: 'REPLACEMENT_CONFIRMED',
        targetId: incident.id,
        details: `${candidate.name} accepted dispatch for ${incident.truckNumber} toward ${incident.location}.`,
        category: 'dispatch',
      });

      this.broadcast('replacement_status', {
        incidentId: incident.id,
        driverId: candidate.id,
        driverName: candidate.name,
        state: 'accepted',
        message: `${candidate.name} accepted! Replacement en route to ${incident.location}.`,
      });
      this.broadcast('incident_updated', incident);
      this.broadcast('truck_position', { trucks: this.trucks });
      this.broadcast('metrics_update', this.getMetrics());
    }, 1800);

    this.outreachTimers.add(timer);
    this.outreachTimerByIncident.set(incident.id, timer);
    return { incident, candidate };
  }

  public rejectCandidate(
    incidentId: string,
    driverId?: string,
    actor = 'Fleet Manager'
  ): { incident: Incident; remainingCandidates: ReplacementCandidate[] } | null {
    const incident = this.getIncidentById(incidentId);
    if (!incident) return null;

    if (driverId) {
      incident.rejectedDriverIds = [
        ...(incident.rejectedDriverIds ?? []),
        driverId,
      ];
      const drv = this.drivers.find((d) => d.id === driverId);
      if (drv && drv.status === 'outreach_calling') {
        drv.status = 'available';
      }
    }

    incident.outreachState = 'idle';
    incident.status = 'replacement_pending';

    this.addAudit({
      actor,
      action: 'REPLACEMENT_CANDIDATE_REJECTED',
      targetId: incident.id,
      details: `Manager skipped candidate ${driverId ?? 'current'} for ${incident.truckNumber}.`,
      category: 'dispatch',
    });

    this.broadcast('incident_updated', incident);
    return {
      incident,
      remainingCandidates: this.getReplacementsForIncident(incident.id),
    };
  }

  public escalateIncident(
    incidentId: string,
    reason = 'Manager escalated for direct intervention.',
    actor = 'Fleet Manager'
  ): Incident | null {
    const incident = this.getIncidentById(incidentId);
    if (!incident) return null;

    incident.needs_human = true;
    incident.status = 'escalated';
    incident.escalation_reason = reason;

    this.addAudit({
      actor,
      action: 'INCIDENT_ESCALATED',
      targetId: incident.id,
      details: `${incident.truckNumber}: ${reason}`,
      category: 'safety',
    });

    this.broadcast('incident_updated', incident);
    this.broadcast('metrics_update', this.getMetrics());
    return incident;
  }

  public toCsv(): string {
    const headers = [
      'Incident ID',
      'Created At',
      'Truck Number',
      'Driver',
      'Language',
      'Location',
      'Issue Type',
      'Urgency',
      'Status',
      'Needs Human',
      'Confidence',
      'Replacement Driver',
      'Summary',
    ];
    const escapeCell = (v: unknown) => {
      const s = String(v ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const rows = this.incidents.map((i) =>
      [
        i.id,
        i.createdAt,
        i.truckNumber,
        i.driverName,
        i.language.toUpperCase(),
        i.location,
        i.issue_type,
        i.urgency,
        i.status,
        i.needs_human ? 'YES' : 'NO',
        i.confidence.toFixed(2),
        i.assignedReplacementDriverName ?? '',
        i.summary_english,
      ]
        .map(escapeCell)
        .join(',')
    );

    const tripHeaders = [
      'Trip Log ID',
      'Completed At',
      'Truck Number',
      'Driver',
      'Route',
      'Cargo',
      'Damaged Count',
      'Shortage Count',
      'Fuel Litres',
      'Delay Minutes',
      'Notes',
    ];
    const tripRows = this.tripLogs.map((l) =>
      [
        l.id,
        l.createdAt,
        l.truckNumber,
        l.driverName,
        l.routeLabel,
        l.cargo,
        l.damaged_items.count,
        l.shortage.count,
        l.fuel_litres ?? '',
        l.delay_minutes,
        l.notes,
      ]
        .map(escapeCell)
        .join(',')
    );

    return [
      headers.map(escapeCell).join(','),
      ...rows,
      '',
      ['--- TRIP COMPLETION LOGS ---'].map(escapeCell).join(','),
      tripHeaders.map(escapeCell).join(','),
      ...tripRows,
    ].join('\n');
  }

  public initiateDriverCall(
    driverId: string,
    actor = 'Fleet Manager'
  ): { driver: Driver } | null {
    const driver = this.drivers.find((d) => d.id === driverId);
    if (!driver) return null;

    this.addAudit({
      actor,
      action: 'DRIVER_CALL_INITIATED',
      targetId: driver.id,
      details: `Initiated manager voice call to ${driver.name} (${driver.phone}).`,
      category: 'dispatch',
    });

    this.broadcast('replacement_status', {
      incidentId: driver.truckId ?? 'direct-call',
      driverId: driver.id,
      driverName: driver.name,
      state: 'calling',
      message: `Calling ${driver.name} (${driver.phone})...`,
    });

    return { driver };
  }

  public createCustomerDelayDraft(
    truckNumber: string,
    actor = 'Fleet Manager'
  ): CustomerDraft | null {
    const truck = this.trucks.find(
      (t) => t.number.toUpperCase() === truckNumber.toUpperCase()
    );
    if (!truck) return null;

    const eta = truck.trip?.etaMinutes ? truck.trip.etaMinutes + 35 : 90;
    const route = truck.trip
      ? `${truck.trip.origin} to ${truck.trip.destination}`
      : 'active corridor';
    const cargo = truck.trip?.cargo ?? 'consignment';

    const draft: CustomerDraft = {
      id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      truckNumber: truck.number,
      customerName: `${truck.trip?.destination ?? 'Consignee'} Receiving Desk`,
      etaMinutes: eta,
      message: `Namaste from Fleet Sarthi AI Dispatch. Truck ${truck.number} (${cargo}) on the ${route} route is experiencing a corridor delay. Revised ETA is approximately ${eta} minutes. We will share live updates if needed.`,
      createdAt: new Date().toISOString(),
      status: 'draft_ready',
    };

    this.customerDrafts.unshift(draft);
    this.addAudit({
      actor,
      action: 'CUSTOMER_DELAY_DRAFT_CREATED',
      targetId: truck.number,
      details: `Prepared customer delay update draft for ${truck.number} (not auto-sent).`,
      category: 'dispatch',
    });

    return draft;
  }

  public captureUndoSnapshot(
    kind: StoreUndoSnapshot['kind'],
    summary: string,
    refs: { incidentId?: string; driverId?: string; truckId?: string; draftId?: string }
  ): StoreUndoSnapshot {
    const inc = refs.incidentId ? this.getIncidentById(refs.incidentId) : undefined;
    const drv = refs.driverId
      ? this.drivers.find((d) => d.id === refs.driverId)
      : undefined;
    const trk = refs.truckId ? this.getTruckById(refs.truckId) : undefined;

    return {
      kind,
      summary,
      incident: inc ? structuredClone(inc) : undefined,
      driver: drv ? structuredClone(drv) : undefined,
      truck: trk ? structuredClone(trk) : undefined,
      draftId: refs.draftId,
    };
  }

  public restoreUndoSnapshot(snapshot: StoreUndoSnapshot): void {
    if (snapshot.incident) {
      const timer = this.outreachTimerByIncident.get(snapshot.incident.id);
      if (timer) {
        clearTimeout(timer);
        this.outreachTimers.delete(timer);
        this.outreachTimerByIncident.delete(snapshot.incident.id);
      }
      const idx = this.incidents.findIndex((i) => i.id === snapshot.incident!.id);
      if (idx !== -1) {
        this.incidents[idx] = structuredClone(snapshot.incident);
        this.broadcast('incident_updated', this.incidents[idx]);
      }
    }
    if (snapshot.driver) {
      const idx = this.drivers.findIndex((d) => d.id === snapshot.driver!.id);
      if (idx !== -1) {
        this.drivers[idx] = structuredClone(snapshot.driver);
      }
    }
    if (snapshot.truck) {
      const idx = this.trucks.findIndex((t) => t.id === snapshot.truck!.id);
      if (idx !== -1) {
        this.trucks[idx] = structuredClone(snapshot.truck);
      }
    }
    if (snapshot.draftId) {
      this.customerDrafts = this.customerDrafts.filter((d) => d.id !== snapshot.draftId);
    }

    this.broadcast('truck_position', { trucks: this.trucks });
    this.broadcast('metrics_update', this.getMetrics());
  }

  public isDemoRunning(): boolean {
    return this.demoActive;
  }

  public setDemoActive(active: boolean): void {
    this.demoActive = active;
  }
}

export const fleetStore = new FleetStore({ enablePersistence: false, startLoop: false });
