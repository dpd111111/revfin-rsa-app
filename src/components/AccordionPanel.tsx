import React from 'react';
import { ChevronDown, ChevronUp, MapPin, ExternalLink } from 'lucide-react';
import { RSATicket } from '../types';
import { buildGoogleMapsUrl } from '../mockData';

interface AccordionPanelProps {
  title: string;
  subtitle?: string;
  countLabel?: string;
  isOpen: boolean;
  onToggle: () => void;
  action?: React.ReactNode;
  children: React.ReactNode;
}

export const AccordionPanel: React.FC<AccordionPanelProps> = ({
  title,
  subtitle,
  countLabel,
  isOpen,
  onToggle,
  action,
  children,
}) => {
  return (
    <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 sm:px-5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          className="flex-1 min-w-0 text-left flex items-center justify-between gap-2 min-h-[44px]"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {title}
              </h2>
              {countLabel && (
                <span className="text-xs font-mono font-semibold text-slate-500 tabular-nums shrink-0">
                  {countLabel}
                </span>
              )}
            </div>
            {subtitle && (
              <p className="text-xs text-slate-500 truncate mt-0.5">{subtitle}</p>
            )}
          </div>
          <span
            className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            {isOpen ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>
        {action && <div className="shrink-0">{action}</div>}
      </div>

      {isOpen && (
        <div className="px-4 pb-4 pt-3 sm:px-5 sm:pb-5 border-t border-slate-100">
          {children}
        </div>
      )}
    </section>
  );
};

interface TicketAccordionCardProps {
  ticket: RSATicket;
  isExpanded: boolean;
  onToggle: () => void;
  prefixLabel?: string;
  statusText?: string;
  statusClassName?: string;
  muted?: boolean;
  children: React.ReactNode;
}

/**
 * Mobile-first collapsible ticket card.
 * Collapsed by default: Ticket ID, Status, Rider Name, Zone, Open in Google Maps button, and ▲/▼ toggle.
 */
export const TicketAccordionCard: React.FC<TicketAccordionCardProps> = ({
  ticket,
  isExpanded,
  onToggle,
  prefixLabel,
  statusText,
  statusClassName = 'text-slate-700',
  muted = false,
  children,
}) => {
  const hasRealCoords =
    Number.isFinite(ticket.gpsLocation.lat) &&
    Number.isFinite(ticket.gpsLocation.lng) &&
    (ticket.gpsLocation.lat !== 0 || ticket.gpsLocation.lng !== 0);

  const mapsLink =
    ticket.googleMapsUrl ||
    buildGoogleMapsUrl(ticket.gpsLocation.lat, ticket.gpsLocation.lng);

  const displayStatus =
    statusText ||
    (ticket.isAfter4PmQueued && ticket.status !== 'COMPLETED'
      ? `Waiting #${ticket.waitingListPosition || 1}`
      : ticket.status.replace(/_/g, ' '));

  return (
    <div
      className={`rounded-2xl border transition-colors ${
        muted
          ? 'bg-slate-50/70 border-slate-200 opacity-85'
          : 'bg-white border-slate-200'
      }`}
    >
      {/* Compact Collapsed Header */}
      <div className="p-3.5 sm:p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={isExpanded}
            className="flex-1 min-w-0 text-left space-y-1"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              {prefixLabel && (
                <span className="font-mono font-bold text-emerald-700 shrink-0">
                  {prefixLabel}
                </span>
              )}
              <span className="font-mono font-bold text-slate-900 text-sm">
                {ticket.id}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className={`font-mono text-[11px] font-bold ${statusClassName}`}>
                {displayStatus}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-600">
              <span className="font-semibold text-slate-900 truncate max-w-[160px] sm:max-w-xs">
                {ticket.riderName}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="truncate">{ticket.zone}</span>
              {ticket.raisedBy !== 'RIDER' && (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-indigo-700 font-semibold">
                    {ticket.raisedBy === 'TL' ? 'TL' : 'Manager'}
                  </span>
                </>
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={onToggle}
            aria-expanded={isExpanded}
            aria-label={isExpanded ? 'Collapse ticket details' : 'Expand ticket details'}
            className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 transition-colors"
          >
            {isExpanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Always-accessible 1-Tap Google Maps Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {hasRealCoords ? (
            <a
              href={mapsLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>Open in Google Maps</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          ) : (
            <span className="text-[11px] text-slate-400 font-mono">GPS unavailable</span>
          )}

          <button
            type="button"
            onClick={onToggle}
            className="text-xs font-semibold text-slate-600 hover:text-slate-900 py-1.5 px-2 whitespace-nowrap"
          >
            {isExpanded ? 'Hide Details ▲' : 'View Details ▼'}
          </button>
        </div>
      </div>

      {/* Expanded Details Body */}
      {isExpanded && (
        <div className="px-3.5 pb-4 pt-3 sm:px-4 border-t border-slate-100 space-y-3.5">
          {children}
        </div>
      )}
    </div>
  );
};
