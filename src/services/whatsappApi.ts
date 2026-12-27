import { AutoWhatsAppStatus } from '../types';
import { buildGoogleMapsUrl } from '../mockData';

// Keep Render API URL and Meta WhatsApp template names UNCHANGED
export const WHATSAPP_API_BASE_URL = 'https://devi-rsa-api.onrender.com';
export const META_TEMPLATE_TICKET_REGISTER = 'devi_rsa_ticket_register';
export const META_TEMPLATE_TECH_ASSIGNED = 'devi_rsa_tech_assigned';

/**
 * Formats any Indian phone number strictly with '91' prefix,
 * with NO '+' sign, NO spaces, and NO dashes (e.g. 919876543210).
 */
export function formatPhoneWith91(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) {
    return `91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return `91${digits.slice(1)}`;
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits;
  }
  if (digits.length > 10) {
    return `91${digits.slice(-10)}`;
  }
  return `91${digits}`;
}

export interface ApiCallResult {
  ok: boolean;
  status: AutoWhatsAppStatus;
  message: string;
  data?: Record<string, unknown>;
}

/**
 * Removes duplicate prefixes like "WhatsApp API: WhatsApp API:" from any message.
 */
function cleanApiText(text: string): string {
  return text
    .replace(/^(live\s+)?(auto\s+)?whatsapp(\s+api)?(\s+notice)?:\s*/gi, '')
    .replace(/^(live\s+)?(auto\s+)?whatsapp(\s+api)?(\s+notice)?:\s*/gi, '')
    .trim();
}

/**
 * Maps backend status values ("cancelled_6pm", "waiting", "registered") into clean UI status & copy.
 */
function interpretTicketCreateResponse(
  parsed: Record<string, unknown> | undefined,
  formattedPhone: string
): { status: AutoWhatsAppStatus; message: string } {
  const rawStatus =
    typeof parsed?.status === 'string'
      ? parsed.status.trim().toLowerCase()
      : typeof parsed?.type === 'string'
      ? parsed.type.trim().toLowerCase()
      : '';
  const rawMessage =
    typeof parsed?.message === 'string' ? cleanApiText(parsed.message) : '';

  if (rawStatus === 'cancelled_6pm' || rawStatus.includes('cancel')) {
    return {
      status: 'CANCELLED',
      message:
        rawMessage ||
        `6:00 PM cutoff reached — cancellation alert sent automatically to ${formattedPhone}.`,
    };
  }

  if (rawStatus === 'waiting' || rawStatus.includes('wait') || rawStatus.includes('queue')) {
    return {
      status: 'WAITING',
      message:
        rawMessage ||
        `Waiting list alert sent automatically to ${formattedPhone}.`,
    };
  }

  if (rawStatus === 'registered' || rawStatus === 'sent' || rawStatus === 'success') {
    return {
      status: 'SENT',
      message:
        rawMessage ||
        `Ticket registered (${META_TEMPLATE_TICKET_REGISTER}) — sent to ${formattedPhone}.`,
    };
  }

  return {
    status: 'SENT',
    message:
      rawMessage ||
      `Ticket registered (${META_TEMPLATE_TICKET_REGISTER}) — sent to ${formattedPhone}.`,
  };
}

/**
 * 1. Automatically triggered whenever a new ticket is created/registered (Rider, TL, or Manager).
 * POST https://devi-rsa-api.onrender.com/api/ticket/create
 */
export async function notifyTicketCreated(params: {
  riderPhone: string;
  ticketId: string;
  activeTicketsCount: number;
}): Promise<ApiCallResult> {
  const formattedPhone = formatPhoneWith91(params.riderPhone);
  const body = {
    riderPhone: formattedPhone,
    ticketId: params.ticketId,
    activeTicketsCount: params.activeTicketsCount,
  };

  try {
    const response = await fetch(`${WHATSAPP_API_BASE_URL}/api/ticket/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    let parsed: Record<string, unknown> | undefined;
    try {
      parsed = (await response.json()) as Record<string, unknown>;
    } catch {
      parsed = undefined;
    }

    if (!response.ok) {
      const errRaw =
        (typeof parsed?.message === 'string' && parsed.message) ||
        (typeof parsed?.error === 'string' && parsed.error) ||
        `Server returned status ${response.status}`;
      return {
        ok: false,
        status: 'ERROR',
        message: cleanApiText(errRaw),
        data: parsed,
      };
    }

    const interpreted = interpretTicketCreateResponse(parsed, formattedPhone);
    return {
      ok: true,
      status: interpreted.status,
      message: interpreted.message,
      data: parsed,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error';
    return {
      ok: false,
      status: 'ERROR',
      message: `Unable to reach backend (${reason})`,
    };
  }
}

/**
 * 2. Triggered when Team Leader (TL) Approves, Rejects, sends a direct WhatsApp alert,
 *    or when a technician is assigned (devi_rsa_tech_assigned with Google Maps link).
 * POST https://devi-rsa-api.onrender.com/api/whatsapp/send
 */
export async function sendWhatsAppTemplate(payload: {
  to: string;
  templateName: string;
  params: string[];
}): Promise<ApiCallResult> {
  const formattedTo = formatPhoneWith91(payload.to);
  const resolvedTemplate =
    payload.templateName.trim() === 'ticket_registered'
      ? META_TEMPLATE_TICKET_REGISTER
      : payload.templateName.trim() || META_TEMPLATE_TICKET_REGISTER;

  const body = {
    to: formattedTo,
    templateName: resolvedTemplate,
    params: payload.params.map((p) => p.trim()).filter((p) => p.length > 0),
  };

  try {
    const response = await fetch(`${WHATSAPP_API_BASE_URL}/api/whatsapp/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    let parsed: Record<string, unknown> | undefined;
    try {
      parsed = (await response.json()) as Record<string, unknown>;
    } catch {
      parsed = undefined;
    }

    if (!response.ok) {
      const errRaw =
        (typeof parsed?.message === 'string' && parsed.message) ||
        (typeof parsed?.error === 'string' && parsed.error) ||
        `Server returned status ${response.status}`;
      return {
        ok: false,
        status: 'ERROR',
        message: cleanApiText(errRaw),
        data: parsed,
      };
    }

    const successRaw =
      (typeof parsed?.message === 'string' && cleanApiText(parsed.message)) ||
      `Template "${resolvedTemplate}" sent to ${formattedTo}`;

    return {
      ok: true,
      status: 'SENT',
      message: successRaw,
      data: parsed,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error';
    return {
      ok: false,
      status: 'ERROR',
      message: `Unable to reach backend (${reason})`,
    };
  }
}

/**
 * 3. Automatic WhatsApp alert to Technician when assigned a ticket,
 *    passing exact GPS Google Maps link in devi_rsa_tech_assigned.
 */
export async function notifyTechnicianAssigned(params: {
  techMobile: string;
  ticketId: string;
  riderName: string;
  riderMobile: string;
  zone: string;
  lat: number;
  lng: number;
  googleMapsUrl?: string;
}): Promise<ApiCallResult> {
  const mapsLink = params.googleMapsUrl || buildGoogleMapsUrl(params.lat, params.lng);
  return sendWhatsAppTemplate({
    to: params.techMobile,
    templateName: META_TEMPLATE_TECH_ASSIGNED,
    params: [
      params.ticketId,
      `${params.riderName} (${params.riderMobile})`,
      `${params.zone} - ${mapsLink}`,
    ],
  });
}
