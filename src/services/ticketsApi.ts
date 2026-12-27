import { RSATicket, TicketStatus, TicketRaisedBy, AutoWhatsAppStatus } from '../types';
import { buildGoogleMapsUrl } from '../mockData';
import { WHATSAPP_API_BASE_URL } from './whatsappApi';

const API_BASE = WHATSAPP_API_BASE_URL;
const REQUEST_TIMEOUT_MS = 12000;

function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => {
    window.clearTimeout(timer);
  });
}

const VALID_STATUSES: TicketStatus[] = [
  'NEW_PENDING_BATTERY_CHECK',
  'BATTERY_SWAP_DISPATCHED',
  'ASSIGNED_TO_TECH',
  'TECH_EN_ROUTE',
  'WORK_IN_PROGRESS',
  'AWAITING_PAYMENT',
  'AWAITING_PHOTO',
  'AWAITING_TECH_RATING',
  'COMPLETED',
];

function normalizeTicket(raw: Record<string, unknown>): RSATicket {
  const zone = typeof raw.zone === 'string' && raw.zone.trim() ? raw.zone.trim() : 'Cyber City';

  const rawGps =
    raw.gpsLocation && typeof raw.gpsLocation === 'object'
      ? (raw.gpsLocation as Record<string, unknown>)
      : undefined;

  const latCandidate =
    typeof rawGps?.lat === 'number'
      ? rawGps.lat
      : typeof raw.lat === 'number'
      ? raw.lat
      : typeof raw.latitude === 'number'
      ? raw.latitude
      : Number(rawGps?.lat ?? raw.lat ?? raw.latitude);

  const lngCandidate =
    typeof rawGps?.lng === 'number'
      ? rawGps.lng
      : typeof raw.lng === 'number'
      ? raw.lng
      : typeof raw.longitude === 'number'
      ? raw.longitude
      : Number(rawGps?.lng ?? raw.lng ?? raw.longitude);

  const lat = Number.isFinite(latCandidate) ? latCandidate : 0;
  const lng = Number.isFinite(lngCandidate) ? lngCandidate : 0;

  const address =
    (typeof rawGps?.address === 'string' && rawGps.address.trim()) ||
    (typeof raw.address === 'string' && raw.address.trim()) ||
    (lat !== 0 || lng !== 0 ? `GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})` : 'GPS not captured');

  const googleMapsUrl =
    (typeof raw.googleMapsUrl === 'string' && raw.googleMapsUrl.trim()) ||
    (typeof raw.mapsLink === 'string' && raw.mapsLink.trim()) ||
    buildGoogleMapsUrl(lat, lng);

  const id =
    (typeof raw.id === 'string' && raw.id.trim()) ||
    (typeof raw.ticketId === 'string' && raw.ticketId.trim()) ||
    (typeof raw._id === 'string' && raw._id.trim()) ||
    `RSA-${Math.floor(1000 + Math.random() * 9000)}`;

  const rawStatus = typeof raw.status === 'string' ? raw.status.trim().toUpperCase() : '';
  const status: TicketStatus = VALID_STATUSES.includes(rawStatus as TicketStatus)
    ? (rawStatus as TicketStatus)
    : 'NEW_PENDING_BATTERY_CHECK';

  const rawRaisedBy = typeof raw.raisedBy === 'string' ? raw.raisedBy.trim().toUpperCase() : 'RIDER';
  const raisedBy: TicketRaisedBy =
    rawRaisedBy === 'TL' || rawRaisedBy === 'MANAGER' ? rawRaisedBy : 'RIDER';

  const raisedByLabel =
    (typeof raw.raisedByLabel === 'string' && raw.raisedByLabel.trim()) ||
    (raisedBy === 'TL' ? 'TL' : raisedBy === 'MANAGER' ? 'Manager' : 'Rider');

  const riderMobileRaw =
    (typeof raw.riderMobile === 'string' && raw.riderMobile) ||
    (typeof raw.riderPhone === 'string' && raw.riderPhone) ||
    '';
  const cleanDigits = riderMobileRaw.replace(/\D/g, '');
  const riderMobile = cleanDigits.length > 10 ? cleanDigits.slice(-10) : cleanDigits;

  const validWaStatuses: AutoWhatsAppStatus[] = [
    'SENDING',
    'SENT',
    'WAITING',
    'CANCELLED',
    'ERROR',
  ];
  const rawWa = typeof raw.whatsappApiStatus === 'string' ? raw.whatsappApiStatus.toUpperCase() : '';
  const whatsappApiStatus: AutoWhatsAppStatus | undefined = validWaStatuses.includes(
    rawWa as AutoWhatsAppStatus
  )
    ? (rawWa as AutoWhatsAppStatus)
    : undefined;

  return {
    id,
    createdAt:
      typeof raw.createdAt === 'string' && raw.createdAt.trim() ? raw.createdAt : 'Just now',
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt.trim() ? raw.updatedAt : 'Just now',
    raisedBy,
    raisedByLabel,
    riderMobile,
    riderName:
      typeof raw.riderName === 'string' && raw.riderName.trim() ? raw.riderName : 'Rider',
    bikeId: typeof raw.bikeId === 'string' && raw.bikeId.trim() ? raw.bikeId : 'EV-BIKE',
    batterySerialId:
      typeof raw.batterySerialId === 'string' && raw.batterySerialId.trim()
        ? raw.batterySerialId
        : (typeof raw.batteryId === 'string' && raw.batteryId.trim()) || 'N/A',
    zone,
    vehicleAllotmentDays:
      typeof raw.vehicleAllotmentDays === 'number' && Number.isFinite(raw.vehicleAllotmentDays)
        ? raw.vehicleAllotmentDays
        : 2,
    gpsLocation: {
      lat,
      lng,
      address,
    },
    googleMapsUrl,
    videoFileName: typeof raw.videoFileName === 'string' ? raw.videoFileName : '',
    videoPreviewUrl:
      typeof raw.videoPreviewUrl === 'string' ? raw.videoPreviewUrl : undefined,
    issueSummary:
      (typeof raw.issueSummary === 'string' && raw.issueSummary.trim()) ||
      (typeof raw.issue === 'string' && raw.issue.trim()) ||
      'EV Roadside Breakdown',
    status,
    isAfter4PmQueued: Boolean(raw.isAfter4PmQueued),
    waitingListPosition:
      typeof raw.waitingListPosition === 'number' ? raw.waitingListPosition : undefined,
    tlDecision:
      raw.tlDecision === 'APPROVED' || raw.tlDecision === 'REJECTED'
        ? raw.tlDecision
        : undefined,
    tlDecisionBy: typeof raw.tlDecisionBy === 'string' ? raw.tlDecisionBy : undefined,
    tlDecisionAt: typeof raw.tlDecisionAt === 'string' ? raw.tlDecisionAt : undefined,
    whatsappApiStatus,
    whatsappApiNotice:
      typeof raw.whatsappApiNotice === 'string' ? raw.whatsappApiNotice : undefined,
    batteryVerificationResult:
      raw.batteryVerificationResult === 'BATTERY_FAULTY_SWAP' ||
      raw.batteryVerificationResult === 'BATTERY_OK_TECH_ASSIGNED'
        ? raw.batteryVerificationResult
        : undefined,
    verifiedByFieldManagerId:
      typeof raw.verifiedByFieldManagerId === 'string'
        ? raw.verifiedByFieldManagerId
        : undefined,
    verifiedByFieldManagerName:
      typeof raw.verifiedByFieldManagerName === 'string'
        ? raw.verifiedByFieldManagerName
        : undefined,
    assignedTechId: typeof raw.assignedTechId === 'string' ? raw.assignedTechId : undefined,
    assignedTechName:
      typeof raw.assignedTechName === 'string' ? raw.assignedTechName : undefined,
    assignedTechMobile:
      typeof raw.assignedTechMobile === 'string' ? raw.assignedTechMobile : undefined,
    queueOrder: typeof raw.queueOrder === 'number' ? raw.queueOrder : undefined,
    etaMinutes:
      raw.etaMinutes === 15 || raw.etaMinutes === 30 || raw.etaMinutes === 45
        ? raw.etaMinutes
        : undefined,
    etaSelectedAt: typeof raw.etaSelectedAt === 'string' ? raw.etaSelectedAt : undefined,
    workStartedAt: typeof raw.workStartedAt === 'string' ? raw.workStartedAt : undefined,
    workCompletedAt:
      typeof raw.workCompletedAt === 'string' ? raw.workCompletedAt : undefined,
    repairChargeAmount:
      typeof raw.repairChargeAmount === 'number' && Number.isFinite(raw.repairChargeAmount)
        ? raw.repairChargeAmount
        : 0,
    zeroChargeReason:
      typeof raw.zeroChargeReason === 'string' ? raw.zeroChargeReason : undefined,
    below199Reason: typeof raw.below199Reason === 'string' ? raw.below199Reason : undefined,
    below199ProofPhotoUrl:
      typeof raw.below199ProofPhotoUrl === 'string' ? raw.below199ProofPhotoUrl : undefined,
    upiTransactionRef:
      typeof raw.upiTransactionRef === 'string' ? raw.upiTransactionRef : undefined,
    paymentCollectedAt:
      typeof raw.paymentCollectedAt === 'string' ? raw.paymentCollectedAt : undefined,
    repairPhotoDataUrl:
      typeof raw.repairPhotoDataUrl === 'string' ? raw.repairPhotoDataUrl : undefined,
    riderToTechRating:
      raw.riderToTechRating && typeof raw.riderToTechRating === 'object'
        ? (raw.riderToTechRating as RSATicket['riderToTechRating'])
        : undefined,
    techToRiderRating:
      raw.techToRiderRating && typeof raw.techToRiderRating === 'object'
        ? (raw.techToRiderRating as RSATicket['techToRiderRating'])
        : undefined,
  };
}

export interface FetchTicketsResult {
  ok: boolean;
  tickets: RSATicket[];
  wakingUp?: boolean;
  error?: string;
}

/**
 * 1. GET https://devi-rsa-api.onrender.com/api/tickets
 * Fetches all active and closed tickets from the shared backend.
 */
export async function fetchAllTickets(): Promise<FetchTicketsResult> {
  try {
    const response = await fetchWithTimeout(`${API_BASE}/api/tickets`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      return {
        ok: false,
        tickets: [],
        wakingUp: response.status >= 500,
        error: `Backend returned ${response.status}`,
      };
    }

    const parsed: unknown = await response.json();
    let list: unknown[] = [];
    if (Array.isArray(parsed)) {
      list = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.tickets)) list = obj.tickets;
      else if (Array.isArray(obj.data)) list = obj.data;
    }

    const normalized = list
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(normalizeTicket);

    return { ok: true, tickets: normalized };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      tickets: [],
      wakingUp: true,
      error: isAbort
        ? 'Backend waking up (Render free tier)...'
        : err instanceof Error
        ? err.message
        : 'Network error',
    };
  }
}

/**
 * 2. POST https://devi-rsa-api.onrender.com/api/tickets
 * Saves a newly created ticket (with GPS lat/lng, Google Maps link, battery ID, issue, zone, raisedBy).
 */
export async function createTicketOnBackend(
  ticket: RSATicket
): Promise<{ ok: boolean; ticket?: RSATicket; error?: string }> {
  const payload = {
    ...ticket,
    ticketId: ticket.id,
    riderPhone: ticket.riderMobile,
    batteryId: ticket.batterySerialId,
    issue: ticket.issueSummary,
    lat: ticket.gpsLocation.lat,
    lng: ticket.gpsLocation.lng,
    address: ticket.gpsLocation.address,
    googleMapsUrl: ticket.googleMapsUrl,
    mapsLink: ticket.googleMapsUrl,
  };

  const attempt = async () => {
    const response = await fetchWithTimeout(`${API_BASE}/api/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return { ok: false, error: `Server returned ${response.status}` };
    }

    try {
      const parsed = (await response.json()) as Record<string, unknown>;
      const rawTicket =
        parsed.ticket && typeof parsed.ticket === 'object'
          ? (parsed.ticket as Record<string, unknown>)
          : parsed.data && typeof parsed.data === 'object'
          ? (parsed.data as Record<string, unknown>)
          : parsed;
      if (rawTicket && (rawTicket.id || rawTicket.ticketId || rawTicket._id)) {
        return { ok: true, ticket: normalizeTicket(rawTicket) };
      }
      return { ok: true, ticket };
    } catch {
      return { ok: true, ticket };
    }
  };

  try {
    const first = await attempt();
    if (first.ok) return first;
    // Automatic single retry for Render cold-start wake-up
    await new Promise((r) => window.setTimeout(r, 1800));
    return await attempt();
  } catch (err) {
    try {
      await new Promise((r) => window.setTimeout(r, 1800));
      return await attempt();
    } catch {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to save ticket to backend',
      };
    }
  }
}

/**
 * 3. PUT https://devi-rsa-api.onrender.com/api/tickets/:id
 * Updates ticket status, assigned technician, billing amount, proof photo, rejection/cancel reason, etc.
 */
export async function updateTicketOnBackend(
  ticketId: string,
  updates: Partial<RSATicket>
): Promise<{ ok: boolean; ticket?: RSATicket; error?: string }> {
  const payload = {
    ...updates,
    updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };

  const attempt = async () => {
    const response = await fetchWithTimeout(
      `${API_BASE}/api/tickets/${encodeURIComponent(ticketId)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    if (!response.ok) {
      return { ok: false, error: `Server returned ${response.status}` };
    }

    try {
      const parsed = (await response.json()) as Record<string, unknown>;
      const rawTicket =
        parsed.ticket && typeof parsed.ticket === 'object'
          ? (parsed.ticket as Record<string, unknown>)
          : parsed.data && typeof parsed.data === 'object'
          ? (parsed.data as Record<string, unknown>)
          : parsed;
      if (rawTicket && (rawTicket.id || rawTicket.ticketId || rawTicket._id)) {
        return { ok: true, ticket: normalizeTicket(rawTicket) };
      }
      return { ok: true };
    } catch {
      return { ok: true };
    }
  };

  try {
    const first = await attempt();
    if (first.ok) return first;
    await new Promise((r) => window.setTimeout(r, 1500));
    return await attempt();
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to update ticket on backend',
    };
  }
}
