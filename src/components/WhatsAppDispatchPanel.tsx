import React from 'react';
import {
  CheckCircle2,
  Clock,
  XCircle,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { RSATicket } from '../types';

interface WhatsAppDispatchPanelProps {
  ticket: RSATicket;
  compact?: boolean;
}

/**
 * 100% Automatic Read-Only WhatsApp Dispatch Status Strip.
 * Clean single-row layout without manual wa.me, Preview, Copy, or Send API buttons.
 */
export const WhatsAppDispatchPanel: React.FC<WhatsAppDispatchPanelProps> = ({
  ticket,
  compact = false,
}) => {
  const status = ticket.whatsappApiStatus || (ticket.isAfter4PmQueued ? 'WAITING' : 'SENT');

  const config = (() => {
    switch (status) {
      case 'SENDING':
        return {
          label: 'Auto WhatsApp: Sending...',
          accent: 'text-slate-700',
          boxClass: 'bg-slate-50 border-slate-200 text-slate-700',
          icon: <Loader2 className="w-3.5 h-3.5 text-slate-600 animate-spin shrink-0 mt-0.5" />,
          defaultMsg: 'Dispatching automatic WhatsApp notification...',
        };
      case 'WAITING':
        return {
          label: 'Auto WhatsApp: Waiting',
          accent: 'text-amber-800',
          boxClass: 'bg-amber-50/70 border-amber-200 text-amber-950',
          icon: <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />,
          defaultMsg: 'Waiting list alert dispatched automatically.',
        };
      case 'CANCELLED':
        return {
          label: 'Auto WhatsApp: Cancelled',
          accent: 'text-rose-800',
          boxClass: 'bg-rose-50/70 border-rose-200 text-rose-950',
          icon: <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />,
          defaultMsg: '6:00 PM cutoff — cancellation alert sent automatically.',
        };
      case 'ERROR':
        return {
          label: 'Auto WhatsApp: Pending',
          accent: 'text-rose-700',
          boxClass: 'bg-rose-50/50 border-rose-200 text-rose-900',
          icon: <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />,
          defaultMsg: 'Automatic notification pending retry.',
        };
      case 'SENT':
      default:
        return {
          label: 'Auto WhatsApp: Sent',
          accent: 'text-emerald-800',
          boxClass: 'bg-emerald-50/60 border-emerald-200 text-emerald-950',
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />,
          defaultMsg: 'Ticket registered (devi_rsa_ticket_register) — notification sent.',
        };
    }
  })();

  return (
    <div
      className={`rounded-xl border ${config.boxClass} ${
        compact ? 'px-3 py-2' : 'p-3'
      } flex items-start gap-2 text-xs leading-snug`}
    >
      {config.icon}
      <div className="min-w-0 flex-1">
        <span className={`font-semibold ${config.accent}`}>{config.label}</span>
        <span className="mx-1.5 opacity-40" aria-hidden="true">
          ·
        </span>
        <span className="opacity-90 break-words">
          {ticket.whatsappApiNotice || config.defaultMsg}
        </span>
      </div>
    </div>
  );
};
