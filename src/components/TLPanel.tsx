import React, { useState } from 'react';
import {
  UserCheck,
  Lock,
  LogOut,
  PlusCircle,
  AlertTriangle,
  Battery,
  Bike,
  Phone,
  CheckCircle2,
  ThumbsUp,
  ThumbsDown,
  Send,
  Loader2,
  AlertCircle,
  ArrowLeft,
  ChevronRight,
  Activity,
  FileText,
} from 'lucide-react';
import { AppDataset, GpsLocation, LocalInventoryHandlers, RouteZone, RSATicket, TeamLead } from '../types';
import { verifyPasswordHash } from '../utils/crypto';
import { WhatsAppDispatchPanel } from './WhatsAppDispatchPanel';
import { GpsLocationCapture } from './GpsLocationCapture';
import { AccordionPanel, TicketAccordionCard } from './AccordionPanel';
import {
  formatPhoneWith91,
  META_TEMPLATE_TICKET_REGISTER,
  sendWhatsAppTemplate,
} from '../services/whatsappApi';

type TlSection = 'ALL_TICKETS' | 'TL_TICKETS' | 'CREATE' | 'DIRECT_ALERT';

interface TLPanelProps {
  dataset: AppDataset;
  loggedInTlId: string | null;
  onLoginTl: (tlId: string) => void;
  onLogoutTl: () => void;
  onCreateTicketAsTl: (
    ticketData: {
      riderMobile: string;
      riderName: string;
      bikeId: string;
      batterySerialId: string;
      zone: RouteZone;
      gpsLocation: GpsLocation;
      videoFileName: string;
      issueSummary: string;
    },
    tl: TeamLead
  ) => RSATicket | Promise<RSATicket>;
  onTlTicketDecision?: (
    ticketId: string,
    decision: 'APPROVED' | 'REJECTED',
    tl: TeamLead
  ) => Promise<{ ok: boolean; message: string }>;
  onNotify?: (type: 'success' | 'error', message: string) => void;
  localHandlers?: LocalInventoryHandlers;
}

export const TLPanel: React.FC<TLPanelProps> = ({
  dataset,
  loggedInTlId,
  onLoginTl,
  onLogoutTl,
  onCreateTicketAsTl,
  onTlTicketDecision,
  onNotify,
  localHandlers,
}) => {
  // Login state
  const [identifierInput, setIdentifierInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  // Click-to-View Grid Navigation + Accordion state
  const [activeSection, setActiveSection] = useState<TlSection | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [expandedTickets, setExpandedTickets] = useState<Record<string, boolean>>({});

  // TL Ticket Decision & Direct WhatsApp Alert state
  const [decisionBusyId, setDecisionBusyId] = useState<string | null>(null);
  const [tlActionBanner, setTlActionBanner] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [directTo, setDirectTo] = useState('');
  const [directTemplate, setDirectTemplate] = useState(META_TEMPLATE_TICKET_REGISTER);
  const [directParam1, setDirectParam1] = useState('');
  const [directParam2, setDirectParam2] = useState('');
  const [sendingDirectAlert, setSendingDirectAlert] = useState(false);

  // Authenticated TL Ticket Creation state (empty defaults, mandatory real GPS capture)
  const [riderMobile, setRiderMobile] = useState('');
  const [riderName, setRiderName] = useState('');
  const [bikeId, setBikeId] = useState('');
  const [zone, setZone] = useState<RouteZone>(dataset.zones[0] || 'Cyber City');
  const [batterySerialId, setBatterySerialId] = useState('');
  const [issueSummary, setIssueSummary] = useState('');
  const [gpsLocation, setGpsLocation] = useState<GpsLocation | null>(null);
  const [submittingTicket, setSubmittingTicket] = useState(false);
  const [lastCreatedTicketId, setLastCreatedTicketId] = useState<string | null>(null);

  const toggleTicket = (id: string) =>
    setExpandedTickets((prev) => ({ ...prev, [id]: !prev[id] }));

  const currentTl = dataset.teamLeads.find((tl) => tl.id === loggedInTlId);

  const [verifyingAuth, setVerifyingAuth] = useState(false);

  const handleTlLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const cleaned = identifierInput.trim();
    const cleanedLower = cleaned.toLowerCase();
    const digitsOnly = cleaned.replace(/\D/g, '').slice(0, 10);

    const matchedTl = dataset.teamLeads.find(
      (tl) =>
        tl.id.toLowerCase() === cleanedLower ||
        (digitsOnly.length === 10 && tl.mobile === digitsOnly)
    );

    if (!matchedTl) {
      setAuthError('No Team Lead account found for this TL ID or mobile number.');
      return;
    }

    setVerifyingAuth(true);
    const ok = await verifyPasswordHash(
      passwordInput,
      matchedTl.passwordHash,
      matchedTl.passwordSalt,
      matchedTl.password
    );
    setVerifyingAuth(false);

    if (!ok) {
      setAuthError('Invalid password. Please check your credentials and try again.');
      return;
    }

    onLoginTl(matchedTl.id);
    setPasswordInput('');
  };

  // Unauthenticated Team Lead Login View
  if (!currentTl) {
    return (
      <div className="max-w-lg mx-auto">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="space-y-1 border-b border-slate-100 pb-4">
            <div className="text-xs font-medium text-indigo-600">
              Revfin RSA · Team Lead Portal
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900">
              Team Lead Sign-In Required
            </h2>
          </div>

          {dataset.teamLeads.length === 0 && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
              No Team Leads added yet. Ask Operations Manager (<span className="font-mono">/ops → Team → + Add TL</span>) to create your TL account first.
            </div>
          )}

          <form onSubmit={(e) => void handleTlLoginSubmit(e)} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                TL ID or Registered 10-Digit Mobile
              </label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={identifierInput}
                  onChange={(e) => {
                    setIdentifierInput(e.target.value);
                    setAuthError(null);
                  }}
                  placeholder="Enter TL ID or 10-digit mobile"
                  className="w-full min-h-[46px] pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    setAuthError(null);
                  }}
                  placeholder="Enter password"
                  className="w-full min-h-[46px] pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            {authError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2 text-xs font-medium text-red-900">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={verifyingAuth}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors"
            >
              {verifyingAuth ? 'Verifying...' : 'Sign In as Team Lead'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const cleanRiderMobile = riderMobile.replace(/\D/g, '').slice(0, 10);
  const existingRider =
    cleanRiderMobile.length === 10 ? dataset.riders[cleanRiderMobile] : undefined;

  const hasValidGps =
    gpsLocation !== null &&
    Number.isFinite(gpsLocation.lat) &&
    Number.isFinite(gpsLocation.lng);

  const handleRiderMobileChange = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 10);
    setRiderMobile(digits);
    if (digits.length === 10 && dataset.riders[digits]) {
      const profile = dataset.riders[digits];
      setRiderName(profile.name);
      setBikeId(profile.bikeId);
      setZone(profile.zone);
    }
  };

  const canSubmitTlTicket =
    cleanRiderMobile.length === 10 &&
    hasValidGps &&
    Boolean(batterySerialId.trim()) &&
    Boolean(issueSummary.trim());

  const handleSubmitTlTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmitTlTicket || !gpsLocation || submittingTicket) return;

    setSubmittingTicket(true);
    try {
      const finalName = existingRider ? existingRider.name : riderName.trim() || 'Rider';
      const finalBike = existingRider
        ? existingRider.bikeId
        : bikeId.trim().toUpperCase() || 'EV-BIKE';

      const created = await onCreateTicketAsTl(
        {
          riderMobile: cleanRiderMobile,
          riderName: finalName,
          bikeId: finalBike,
          batterySerialId: batterySerialId.trim().toUpperCase(),
          zone,
          gpsLocation,
          videoFileName: '',
          issueSummary:
            issueSummary.trim() || `Breakdown raised on behalf of rider by TL (${currentTl.id})`,
        },
        currentTl
      );

      setLastCreatedTicketId(created.id);
      const msg = `Ticket ${created.id} created (Raised by TL: ${currentTl.id}).`;
      setTlActionBanner({ ok: true, message: msg });
      onNotify?.('success', msg);
      setRiderMobile('');
      setRiderName('');
      setBikeId('');
      setBatterySerialId('');
      setIssueSummary('');
      setGpsLocation(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create ticket. Please retry.';
      setTlActionBanner({ ok: false, message: msg });
      onNotify?.('error', msg);
    } finally {
      setSubmittingTicket(false);
    }
  };

  const handleDecisionClick = async (
    ticket: RSATicket,
    decision: 'APPROVED' | 'REJECTED'
  ) => {
    setDecisionBusyId(`${ticket.id}-${decision}`);
    setTlActionBanner(null);
    if (onTlTicketDecision) {
      const res = await onTlTicketDecision(ticket.id, decision, currentTl);
      setTlActionBanner(res);
    } else {
      const templateName =
        decision === 'APPROVED' ? 'ticket_approved' : 'ticket_rejected';
      const res = localHandlers?.sendDirectAlert
        ? await localHandlers.sendDirectAlert({
            to: ticket.riderMobile,
            templateName,
            params: [ticket.id, ticket.riderName],
          })
        : await sendWhatsAppTemplate({
            to: ticket.riderMobile,
            templateName,
            params: [ticket.id, ticket.riderName],
          });
      setTlActionBanner({ ok: res.ok, message: res.message });
    }
    setDecisionBusyId(null);
  };

  const handleSendDirectAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const formatted = formatPhoneWith91(directTo);
    if (formatted.length < 12 || !directTemplate.trim()) {
      setTlActionBanner({
        ok: false,
        message: 'Enter a valid 10-digit mobile number and template name.',
      });
      return;
    }

    setSendingDirectAlert(true);
    setTlActionBanner(null);
    const params = [directParam1.trim(), directParam2.trim()].filter(Boolean);
    const res = localHandlers?.sendDirectAlert
      ? await localHandlers.sendDirectAlert({
          to: formatted,
          templateName: directTemplate.trim(),
          params,
        })
      : await sendWhatsAppTemplate({
          to: formatted,
          templateName: directTemplate.trim(),
          params,
        });
    setSendingDirectAlert(false);
    setTlActionBanner({ ok: res.ok, message: res.message });
  };

  const prefillDirectAlertFromTicket = (ticket: RSATicket) => {
    setDirectTo(ticket.riderMobile);
    setDirectTemplate(META_TEMPLATE_TICKET_REGISTER);
    setDirectParam1(ticket.id);
    setDirectParam2(ticket.riderName);
    setActiveSection('DIRECT_ALERT');
    setPanelOpen(true);
  };

  const tlRaisedTickets = dataset.tickets.filter((t) => t.raisedBy === 'TL');
  const visibleTickets =
    activeSection === 'TL_TICKETS' ? tlRaisedTickets : dataset.tickets;
  const lastCreatedTicket = lastCreatedTicketId
    ? dataset.tickets.find((t) => t.id === lastCreatedTicketId)
    : undefined;

  const openSection = (section: TlSection) => {
    setActiveSection(section);
    setPanelOpen(true);
  };

  const sectionTitles: Record<TlSection, string> = {
    ALL_TICKETS: `All Tickets (${dataset.tickets.length})`,
    TL_TICKETS: `Raised by TL (${tlRaisedTickets.length})`,
    CREATE: '+ Create Rider Ticket',
    DIRECT_ALERT: 'Direct WhatsApp Alert',
  };

  return (
    <div className="space-y-4">
      {/* Compact Authenticated TL Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-indigo-600 font-mono truncate">
            {currentTl.id} · {currentTl.zone}
          </div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 truncate">
            {currentTl.name} · TL Desk
          </h2>
        </div>

        <button
          type="button"
          onClick={onLogoutTl}
          className="px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-700 hover:text-slate-900 border border-slate-200 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      {tlActionBanner && (
        <div
          className={`p-3.5 rounded-xl border flex items-start justify-between gap-2 text-xs font-medium ${
            tlActionBanner.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            {tlActionBanner.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <span className="break-words">{tlActionBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setTlActionBanner(null)}
            className="underline shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {/* CLICK-TO-VIEW 2×2 TL SUMMARY GRID */}
      {activeSection === null ? (
        <div className="space-y-3">
          <p className="text-xs font-medium text-slate-500 px-1">
            Select a TL workspace card below
          </p>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => openSection('ALL_TICKETS')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
                  <Activity className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {dataset.tickets.length}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">All Tickets</div>
                <div className="text-[11px] text-slate-500 truncate">Approve / Reject</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openSection('TL_TICKETS')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="w-9 h-9 rounded-xl bg-violet-50 text-violet-700 flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {tlRaisedTickets.length}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">Raised by TL</div>
                <div className="text-[11px] text-slate-500 truncate">TL-logged SOS</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openSection('CREATE')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
                  <PlusCircle className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900">+ Create Ticket</div>
                <div className="text-[11px] text-slate-500 mt-0.5">On behalf of rider</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openSection('DIRECT_ALERT')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Send className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900">Direct Alert</div>
                <div className="text-[11px] text-slate-500 mt-0.5">WhatsApp template</div>
              </div>
            </button>
          </div>
        </div>
      ) : (
        /* SELECTED TL SECTION ONLY */
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2.5">
            <button
              type="button"
              onClick={() => setActiveSection(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>TL Menu</span>
            </button>
            <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
              {sectionTitles[activeSection]}
            </div>
          </div>

          {/* DIRECT ALERT SECTION */}
          {activeSection === 'DIRECT_ALERT' && (
            <AccordionPanel
              title="Direct WhatsApp Template Alert"
              subtitle="Auto-formats mobile number to 91XXXXXXXXXX"
              isOpen={panelOpen}
              onToggle={() => setPanelOpen((v) => !v)}
            >
              <form onSubmit={handleSendDirectAlert} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Recipient Mobile *
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      required
                      value={directTo}
                      onChange={(e) => setDirectTo(e.target.value)}
                      placeholder="Enter 10-digit mobile"
                      className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:bg-white"
                    />
                    {directTo.replace(/\D/g, '').length >= 10 && (
                      <div className="text-[11px] font-mono text-emerald-700 mt-1">
                        Formatted: {formatPhoneWith91(directTo)}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Template Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={directTemplate}
                      onChange={(e) => setDirectTemplate(e.target.value)}
                      placeholder={META_TEMPLATE_TICKET_REGISTER}
                      className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:bg-white"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {[
                        META_TEMPLATE_TICKET_REGISTER,
                        'devi_rsa_tech_assigned',
                        'ticket_approved',
                        'ticket_rejected',
                      ].map((tpl) => (
                        <button
                          key={tpl}
                          type="button"
                          onClick={() => setDirectTemplate(tpl)}
                          className={`px-2 py-1 rounded-md text-[11px] font-mono font-medium border transition-colors ${
                            directTemplate === tpl
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {tpl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Param 1 (Ticket ID)
                    </label>
                    <input
                      type="text"
                      value={directParam1}
                      onChange={(e) => setDirectParam1(e.target.value)}
                      placeholder="e.g. RSA-9041"
                      className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Param 2 (Rider Name / Note)
                    </label>
                    <input
                      type="text"
                      value={directParam2}
                      onChange={(e) => setDirectParam2(e.target.value)}
                      placeholder="Rider name or status note"
                      className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={sendingDirectAlert}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  {sendingDirectAlert ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>
                    {sendingDirectAlert ? 'Sending Alert...' : 'Send Direct WhatsApp Alert'}
                  </span>
                </button>
              </form>
            </AccordionPanel>
          )}

          {/* CREATE TICKET AS TL */}
          {activeSection === 'CREATE' && (
            <AccordionPanel
              title="+ Create Ticket on Behalf of Rider"
              subtitle={`Logged as Raised by TL (${currentTl.id})`}
              isOpen={panelOpen}
              onToggle={() => setPanelOpen((v) => !v)}
            >
              <form onSubmit={(e) => void handleSubmitTlTicket(e)} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Rider 10-Digit Mobile *
                    </label>
                    <div className="relative">
                      <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        inputMode="numeric"
                        required
                        maxLength={10}
                        value={cleanRiderMobile}
                        onChange={(e) => handleRiderMobileChange(e.target.value)}
                        placeholder="10-digit mobile"
                        className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Rider Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={existingRider ? existingRider.name : riderName}
                      onChange={(e) => setRiderName(e.target.value)}
                      disabled={Boolean(existingRider)}
                      placeholder="Rider full name"
                      className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white disabled:bg-emerald-50/60"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      EV Bike ID *
                    </label>
                    <div className="relative">
                      <Bike className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={existingRider ? existingRider.bikeId : bikeId}
                        onChange={(e) => setBikeId(e.target.value)}
                        disabled={Boolean(existingRider)}
                        placeholder="e.g. HR-26-EV-4092"
                        className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono uppercase text-slate-900 focus:bg-white disabled:bg-emerald-50/60"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Route Zone *
                    </label>
                    <select
                      value={zone}
                      onChange={(e) => setZone(e.target.value as RouteZone)}
                      className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:bg-white"
                    >
                      {dataset.zones.map((z) => (
                        <option key={z} value={z}>
                          {z}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Battery Serial ID *
                    </label>
                    <div className="relative">
                      <Battery className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={batterySerialId}
                        onChange={(e) => setBatterySerialId(e.target.value)}
                        placeholder="Enter battery serial number"
                        className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono uppercase text-slate-900 focus:bg-white"
                      />
                    </div>
                  </div>
                </div>

                <GpsLocationCapture
                  zone={zone}
                  gpsLocation={gpsLocation}
                  onCapture={(loc) => setGpsLocation(loc)}
                  compact
                />

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Breakdown Issue Summary *
                  </label>
                  <input
                    type="text"
                    required
                    value={issueSummary}
                    onChange={(e) => setIssueSummary(e.target.value)}
                    placeholder="Describe motor fault, battery cutoff, puncture, or error code..."
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <button
                    type="submit"
                    disabled={!canSubmitTlTicket || submittingTicket}
                    className="w-full min-h-[48px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    {submittingTicket ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <PlusCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{submittingTicket ? 'Creating Ticket...' : 'Create RSA Ticket as TL'}</span>
                  </button>
                  {!hasValidGps && (
                    <p className="text-xs font-medium text-amber-700 text-center">
                      Please capture live GPS location before submitting.
                    </p>
                  )}
                </div>
              </form>

              {lastCreatedTicket && (
                <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
                  <div className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Ticket {lastCreatedTicket.id} Created (Raised by: TL)</span>
                  </div>
                  <WhatsAppDispatchPanel ticket={lastCreatedTicket} />
                </div>
              )}
            </AccordionPanel>
          )}

          {/* ALL TICKETS OR RAISED BY TL */}
          {(activeSection === 'ALL_TICKETS' || activeSection === 'TL_TICKETS') && (
            <AccordionPanel
              title={activeSection === 'TL_TICKETS' ? 'Tickets Raised by TL' : 'All Breakdown Tickets'}
              subtitle="Tap a ticket to approve, reject, or send alert"
              countLabel={`${visibleTickets.length}`}
              isOpen={panelOpen}
              onToggle={() => setPanelOpen((v) => !v)}
            >
              {visibleTickets.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No tickets synced yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleTickets.map((ticket) => (
                    <TicketAccordionCard
                      key={ticket.id}
                      ticket={ticket}
                      isExpanded={Boolean(expandedTickets[ticket.id])}
                      onToggle={() => toggleTicket(ticket.id)}
                      statusClassName={
                        ticket.status === 'COMPLETED'
                          ? 'text-emerald-700'
                          : ticket.isAfter4PmQueued
                          ? 'text-amber-700'
                          : 'text-indigo-700'
                      }
                    >
                      <div className="space-y-3 text-xs">
                        <div className="font-semibold text-slate-900 text-sm">
                          {ticket.issueSummary}
                        </div>

                        <div className="font-mono text-[11px] text-slate-600 break-words">
                          Rider: {ticket.riderName} ({formatPhoneWith91(ticket.riderMobile)}) · Bike:{' '}
                          {ticket.bikeId} · Battery: {ticket.batterySerialId}
                        </div>

                        {ticket.tlDecision && (
                          <div
                            className={`text-xs font-semibold ${
                              ticket.tlDecision === 'APPROVED'
                                ? 'text-emerald-700'
                                : 'text-rose-700'
                            }`}
                          >
                            TL {ticket.tlDecision === 'APPROVED' ? 'Approved' : 'Rejected'}
                          </div>
                        )}

                        <WhatsAppDispatchPanel ticket={ticket} compact />

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                          <button
                            type="button"
                            disabled={decisionBusyId === `${ticket.id}-APPROVED`}
                            onClick={() => handleDecisionClick(ticket, 'APPROVED')}
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            {decisionBusyId === `${ticket.id}-APPROVED` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ThumbsUp className="w-3.5 h-3.5" />
                            )}
                            <span>Approve &amp; Notify</span>
                          </button>

                          <button
                            type="button"
                            disabled={decisionBusyId === `${ticket.id}-REJECTED`}
                            onClick={() => handleDecisionClick(ticket, 'REJECTED')}
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            {decisionBusyId === `${ticket.id}-REJECTED` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ThumbsDown className="w-3.5 h-3.5" />
                            )}
                            <span>Reject &amp; Notify</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => prefillDirectAlertFromTicket(ticket)}
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Direct Alert</span>
                          </button>
                        </div>
                      </div>
                    </TicketAccordionCard>
                  ))}
                </div>
              )}
            </AccordionPanel>
          )}
        </div>
      )}
    </div>
  );
};
