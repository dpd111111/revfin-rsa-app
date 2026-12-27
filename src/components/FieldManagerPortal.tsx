import React, { useState } from 'react';
import {
  BatteryWarning,
  BatteryCharging,
  KeyRound,
  LogOut,
  Phone,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Wrench,
  Video,
  PlusCircle,
  UserCheck,
  Radio,
  Bike,
  Battery,
  ArrowLeft,
  ChevronRight,
  Activity,
  Users,
} from 'lucide-react';
import {
  AppDataset,
  GpsLocation,
  OnFieldManager,
  RouteZone,
  RSATicket,
  TeamLead,
} from '../types';
import { WhatsAppDispatchPanel } from './WhatsAppDispatchPanel';
import { GpsLocationCapture } from './GpsLocationCapture';
import { TLPanel } from './TLPanel';
import { AccordionPanel, TicketAccordionCard } from './AccordionPanel';

type FieldSection = 'PENDING' | 'DISPATCHES' | 'CREATE' | 'TECH_LOAD';

interface FieldManagerPortalProps {
  dataset: AppDataset;
  loggedInFieldManagerId: string | null;
  onLoginFieldManager: (managerId: string) => void;
  onLogoutFieldManager: () => void;
  onCompleteFirstTimePassword: (managerId: string, newPassword: string) => void;
  onVerifyBatteryFaultySwap: (ticketId: string, manager: OnFieldManager) => void;
  onVerifyBatteryOkAutoAssign: (
    ticketId: string,
    manager: OnFieldManager
  ) => { ok: boolean; message: string; ticketId?: string };
  getTechActiveCount: (techId: string) => number;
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
  ) => RSATicket;
  onCreateTicketAsManager: (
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
    manager: OnFieldManager
  ) => RSATicket;
  onTlTicketDecision?: (
    ticketId: string,
    decision: 'APPROVED' | 'REJECTED',
    tl: TeamLead
  ) => Promise<{ ok: boolean; message: string }>;
}

export const FieldManagerPortal: React.FC<FieldManagerPortalProps> = ({
  dataset,
  loggedInFieldManagerId,
  onLoginFieldManager,
  onLogoutFieldManager,
  onCompleteFirstTimePassword,
  onVerifyBatteryFaultySwap,
  onVerifyBatteryOkAutoAssign,
  getTechActiveCount,
  loggedInTlId,
  onLoginTl,
  onLogoutTl,
  onCreateTicketAsTl,
  onCreateTicketAsManager,
  onTlTicketDecision,
}) => {
  const [panelMode, setPanelMode] = useState<'FIELD_MANAGER' | 'TL_LOGIN'>('FIELD_MANAGER');

  // Clean empty login inputs
  const [mobileInput, setMobileInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [dispatchFeedback, setDispatchFeedback] = useState<string | null>(null);

  // Click-to-View Grid Navigation + Accordion states
  const [activeSection, setActiveSection] = useState<FieldSection | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [expandedTickets, setExpandedTickets] = useState<Record<string, boolean>>({});

  // Manager + Create Ticket form state (empty defaults + mandatory real GPS capture)
  const [mgrRiderMobile, setMgrRiderMobile] = useState('');
  const [mgrRiderName, setMgrRiderName] = useState('');
  const [mgrBikeId, setMgrBikeId] = useState('');
  const [mgrZone, setMgrZone] = useState<RouteZone>(dataset.zones[0] || 'Cyber City');
  const [mgrBatteryId, setMgrBatteryId] = useState('');
  const [mgrIssue, setMgrIssue] = useState('');
  const [mgrGpsLocation, setMgrGpsLocation] = useState<GpsLocation | null>(null);

  const toggleTicket = (id: string) =>
    setExpandedTickets((prev) => ({ ...prev, [id]: !prev[id] }));

  const currentManager = dataset.fieldManagers.find(
    (m) => m.id === loggedInFieldManagerId
  );

  const matchedManagerByMobile = dataset.fieldManagers.find(
    (m) => m.mobile === mobileInput.replace(/\D/g, '').slice(0, 10)
  );

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!matchedManagerByMobile) {
      setAuthError('No On-Field Manager account found for this 10-digit mobile number.');
      return;
    }

    if (matchedManagerByMobile.requireFirstTimeSetup) {
      if (newPasswordInput.trim().length < 4) {
        setAuthError('Please create a password with at least 4 characters.');
        return;
      }
      if (newPasswordInput !== confirmPasswordInput) {
        setAuthError('New password and confirmation do not match.');
        return;
      }
      onCompleteFirstTimePassword(matchedManagerByMobile.id, newPasswordInput.trim());
      onLoginFieldManager(matchedManagerByMobile.id);
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      return;
    }

    if (passwordInput !== (matchedManagerByMobile.password || '')) {
      setAuthError('Invalid password. Please check your credentials and try again.');
      return;
    }

    onLoginFieldManager(matchedManagerByMobile.id);
    setPasswordInput('');
  };

  // Management Panel Switcher (On-Field Manager vs Team Lead)
  const ManagementTopControls = () => (
    <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 rounded-xl w-full sm:max-w-md mx-auto sm:mx-0">
      <button
        type="button"
        onClick={() => setPanelMode('FIELD_MANAGER')}
        className={`px-3 py-2 min-h-[42px] text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
          panelMode === 'FIELD_MANAGER'
            ? 'bg-white text-slate-900 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <Radio className="w-3.5 h-3.5 shrink-0" />
        <span>On-Field Manager</span>
      </button>
      <button
        type="button"
        onClick={() => setPanelMode('TL_LOGIN')}
        className={`px-3 py-2 min-h-[42px] text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
          panelMode === 'TL_LOGIN'
            ? 'bg-white text-indigo-700 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <UserCheck className="w-3.5 h-3.5 shrink-0" />
        <span>Team Lead (TL)</span>
      </button>
    </div>
  );

  // Team Lead view inside Field tab
  if (panelMode === 'TL_LOGIN') {
    return (
      <div className="space-y-4">
        <ManagementTopControls />
        <TLPanel
          dataset={dataset}
          loggedInTlId={loggedInTlId}
          onLoginTl={onLoginTl}
          onLogoutTl={onLogoutTl}
          onCreateTicketAsTl={onCreateTicketAsTl}
          onTlTicketDecision={onTlTicketDecision}
        />
      </div>
    );
  }

  // Unauthenticated Field Manager Login
  if (!currentManager) {
    return (
      <div className="max-w-lg mx-auto space-y-4">
        <ManagementTopControls />

        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 space-y-5">
          <div className="space-y-1 border-b border-slate-100 pb-4">
            <div className="text-xs font-medium text-amber-700">
              Revfin RSA · On-Field Manager (/field)
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              Field Manager Sign-In
            </h1>
            <p className="text-xs text-slate-500">
              Verify incoming battery IDs, dispatch swap vans, and assign route technicians.
            </p>
          </div>

          {dataset.fieldManagers.length === 0 && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
              No On-Field Managers added yet. Ask Operations Manager (<span className="font-mono">/ops → Team</span>) to add your mobile number first.
            </div>
          )}

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Registered 10-Digit Mobile Number
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  inputMode="numeric"
                  required
                  maxLength={10}
                  value={mobileInput}
                  onChange={(e) => {
                    setMobileInput(e.target.value.replace(/\D/g, '').slice(0, 10));
                    setAuthError(null);
                  }}
                  placeholder="Enter 10-digit mobile number"
                  className="w-full min-h-[46px] pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            {matchedManagerByMobile?.requireFirstTimeSetup ? (
              <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                  <KeyRound className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>First-Time Setup: Create Password for {matchedManagerByMobile.name}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="password"
                    required
                    value={newPasswordInput}
                    onChange={(e) => setNewPasswordInput(e.target.value)}
                    placeholder="Create password"
                    className="min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                  />
                  <input
                    type="password"
                    required
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    placeholder="Confirm password"
                    className="min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                  />
                </div>
              </div>
            ) : (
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
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter password"
                    className="w-full min-h-[46px] pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </div>
            )}

            {authError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2 text-xs font-medium text-red-900">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm transition-colors"
            >
              {matchedManagerByMobile?.requireFirstTimeSetup
                ? 'Save Password & Enter Field Portal'
                : 'Sign In to Field Manager Portal'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const mgrHasValidGps =
    mgrGpsLocation !== null &&
    Number.isFinite(mgrGpsLocation.lat) &&
    Number.isFinite(mgrGpsLocation.lng);

  const canMgrSubmit =
    mgrRiderMobile.replace(/\D/g, '').length === 10 &&
    Boolean(mgrBatteryId.trim()) &&
    Boolean(mgrIssue.trim()) &&
    mgrHasValidGps;

  const handleManagerCreateTicket = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = mgrRiderMobile.replace(/\D/g, '').slice(0, 10);
    if (!canMgrSubmit || !mgrGpsLocation) return;

    const created = onCreateTicketAsManager(
      {
        riderMobile: digits,
        riderName: mgrRiderName.trim() || dataset.riders[digits]?.name || 'Rider',
        bikeId:
          mgrBikeId.trim().toUpperCase() || dataset.riders[digits]?.bikeId || 'EV-BIKE',
        batterySerialId: mgrBatteryId.trim().toUpperCase(),
        zone: mgrZone,
        gpsLocation: mgrGpsLocation,
        videoFileName: '',
        issueSummary: mgrIssue.trim() || 'Ticket logged by On-Field Manager',
      },
      currentManager
    );

    setDispatchFeedback(
      created.isAfter4PmQueued
        ? `Ticket ${created.id} created (Waiting List #${created.waitingListPosition || 1}).`
        : `Ticket ${created.id} created and synced live.`
    );
    setMgrRiderMobile('');
    setMgrRiderName('');
    setMgrBikeId('');
    setMgrBatteryId('');
    setMgrIssue('');
    setMgrGpsLocation(null);
    setActiveSection('PENDING');
  };

  const pendingVerificationTickets = dataset.tickets.filter(
    (t) => t.status === 'NEW_PENDING_BATTERY_CHECK'
  );
  const activeFieldTickets = dataset.tickets.filter(
    (t) => t.status !== 'NEW_PENDING_BATTERY_CHECK'
  );

  const openSection = (section: FieldSection) => {
    setActiveSection(section);
    setPanelOpen(true);
  };

  const sectionTitles: Record<FieldSection, string> = {
    PENDING: `Battery Check (${pendingVerificationTickets.length})`,
    DISPATCHES: `Active Dispatches (${activeFieldTickets.length})`,
    CREATE: '+ Create Rider Ticket',
    TECH_LOAD: `Technician Load (${dataset.technicians.length})`,
  };

  return (
    <div className="space-y-4">
      <ManagementTopControls />

      {/* Compact Field Manager Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-amber-700 truncate">
            Revfin RSA · {currentManager.zone}
          </div>
          <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate mt-0.5">
            {currentManager.name}
          </h1>
        </div>

        <button
          type="button"
          onClick={onLogoutFieldManager}
          className="px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-700 hover:text-slate-900 border border-slate-200 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      {dispatchFeedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 text-xs font-medium text-emerald-950">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="break-words">{dispatchFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setDispatchFeedback(null)}
            className="text-emerald-800 underline shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {/* CLICK-TO-VIEW 2×2 SUMMARY GRID (when no section is open) */}
      {activeSection === null ? (
        <div className="space-y-3">
          <p className="text-xs font-medium text-slate-500 px-1">
            Tap any card below to open that section
          </p>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => openSection('PENDING')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                  <BatteryWarning className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {pendingVerificationTickets.length}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">Battery Check</div>
                <div className="text-[11px] text-slate-500 truncate">Pending triage</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openSection('DISPATCHES')}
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
                  {activeFieldTickets.length}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">Dispatches</div>
                <div className="text-[11px] text-slate-500 truncate">ETA &amp; status</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openSection('CREATE')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                  <PlusCircle className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900">+ Create Ticket</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Log rider breakdown</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openSection('TECH_LOAD')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {dataset.technicians.length}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">Technicians</div>
                <div className="text-[11px] text-slate-500 truncate">Queue load</div>
              </div>
            </button>
          </div>
        </div>
      ) : (
        /* SELECTED SECTION VIEW ONLY */
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2.5">
            <button
              type="button"
              onClick={() => setActiveSection(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Field Menu</span>
            </button>
            <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
              {sectionTitles[activeSection]}
            </div>
          </div>

          {/* SECTION 1: PENDING BATTERY VERIFICATION */}
          {activeSection === 'PENDING' && (
            <AccordionPanel
              title="Verify Battery Serial ID"
              subtitle="Tap a ticket to inspect battery, swap, or assign tech"
              countLabel={`${pendingVerificationTickets.length} pending`}
              isOpen={panelOpen}
              onToggle={() => setPanelOpen((v) => !v)}
            >
              {pendingVerificationTickets.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No incoming tickets pending battery check. New SOS requests from{' '}
                  <span className="font-mono">/rider</span> appear here automatically.
                </div>
              ) : (
                <div className="space-y-3">
                  {pendingVerificationTickets.map((ticket) => (
                    <TicketAccordionCard
                      key={ticket.id}
                      ticket={ticket}
                      isExpanded={Boolean(expandedTickets[ticket.id])}
                      onToggle={() => toggleTicket(ticket.id)}
                      statusClassName="text-red-600"
                    >
                      <div className="space-y-3 text-xs">
                        {ticket.isAfter4PmQueued && (
                          <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 font-medium text-amber-900 flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                            <span>Waiting List Position #{ticket.waitingListPosition || 1}</span>
                          </div>
                        )}

                        <div className="text-sm font-semibold text-slate-900">
                          {ticket.issueSummary}
                        </div>

                        <div className="space-y-1 text-slate-600">
                          <div>
                            Rider: <strong className="text-slate-900">{ticket.riderName}</strong> (
                            <span className="font-mono">{ticket.riderMobile}</span>)
                          </div>
                          <div>
                            Bike: <strong className="font-mono text-slate-900">{ticket.bikeId}</strong> ·
                            Battery:{' '}
                            <strong className="font-mono text-slate-900">
                              {ticket.batterySerialId}
                            </strong>
                          </div>
                          <div className="text-[11px] text-slate-500 break-words">
                            GPS: {ticket.gpsLocation.address} (
                            {ticket.gpsLocation.lat.toFixed(5)}, {ticket.gpsLocation.lng.toFixed(5)})
                          </div>
                        </div>

                        {ticket.videoFileName && (
                          <div className="flex items-center gap-1.5 text-slate-600">
                            <Video className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span className="font-mono truncate">{ticket.videoFileName}</span>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              onVerifyBatteryFaultySwap(ticket.id, currentManager);
                              setDispatchFeedback(
                                `Ticket ${ticket.id}: Battery ${ticket.batterySerialId} marked FAULTY. Swap dispatched.`
                              );
                            }}
                            className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                          >
                            <BatteryWarning className="w-4 h-4 text-amber-700 shrink-0" />
                            <span>Battery Faulty (Swap)</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const res = onVerifyBatteryOkAutoAssign(ticket.id, currentManager);
                              setDispatchFeedback(res.message);
                            }}
                            className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                          >
                            <BatteryCharging className="w-4 h-4 shrink-0" />
                            <span>Battery OK → Assign Tech</span>
                          </button>
                        </div>

                        <WhatsAppDispatchPanel ticket={ticket} compact />
                      </div>
                    </TicketAccordionCard>
                  ))}
                </div>
              )}
            </AccordionPanel>
          )}

          {/* SECTION 2: ACTIVE DISPATCHES */}
          {activeSection === 'DISPATCHES' && (
            <AccordionPanel
              title="Active Dispatches & History"
              subtitle="Tap any ticket to inspect ETA, tech, & WhatsApp status"
              countLabel={`${activeFieldTickets.length}`}
              isOpen={panelOpen}
              onToggle={() => setPanelOpen((v) => !v)}
            >
              {activeFieldTickets.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No active dispatches yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {activeFieldTickets.map((t) => (
                    <TicketAccordionCard
                      key={t.id}
                      ticket={t}
                      isExpanded={Boolean(expandedTickets[t.id])}
                      onToggle={() => toggleTicket(t.id)}
                      statusClassName={
                        t.status === 'COMPLETED'
                          ? 'text-emerald-700'
                          : t.isAfter4PmQueued
                          ? 'text-amber-700'
                          : 'text-indigo-700'
                      }
                    >
                      <div className="space-y-2.5 text-xs">
                        <div className="font-semibold text-slate-900">{t.issueSummary}</div>
                        <div className="text-slate-600">
                          Rider: <strong className="text-slate-900">{t.riderName}</strong> (
                          <span className="font-mono">{t.bikeId}</span>)
                        </div>
                        {t.assignedTechName && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600 font-mono text-[11px]">
                            <span className="inline-flex items-center gap-1">
                              <Wrench className="w-3 h-3 shrink-0" />
                              {t.assignedTechName} (Q#{t.queueOrder || 1})
                            </span>
                            {t.etaMinutes && !t.isAfter4PmQueued && (
                              <span className="text-amber-700 font-bold inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                ETA {t.etaMinutes}m
                              </span>
                            )}
                          </div>
                        )}
                        <WhatsAppDispatchPanel ticket={t} compact />
                      </div>
                    </TicketAccordionCard>
                  ))}
                </div>
              )}
            </AccordionPanel>
          )}

          {/* SECTION 3: CREATE TICKET AS MANAGER */}
          {activeSection === 'CREATE' && (
            <AccordionPanel
              title="+ Create Ticket as Field Manager"
              subtitle="Capture live GPS before submitting"
              isOpen={panelOpen}
              onToggle={() => setPanelOpen((v) => !v)}
            >
              <form onSubmit={handleManagerCreateTicket} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength={10}
                    value={mgrRiderMobile}
                    onChange={(e) => {
                      const d = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setMgrRiderMobile(d);
                      if (d.length === 10 && dataset.riders[d]) {
                        setMgrRiderName(dataset.riders[d].name);
                        setMgrBikeId(dataset.riders[d].bikeId);
                        setMgrZone(dataset.riders[d].zone);
                      }
                    }}
                    placeholder="Rider 10-Digit Mobile *"
                    className="min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono focus:bg-white"
                  />
                  <input
                    type="text"
                    required
                    value={mgrRiderName}
                    onChange={(e) => setMgrRiderName(e.target.value)}
                    placeholder="Rider Full Name *"
                    className="min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:bg-white"
                  />
                  <div className="relative">
                    <Bike className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={mgrBikeId}
                      onChange={(e) => setMgrBikeId(e.target.value)}
                      placeholder="EV Bike ID *"
                      className="w-full min-h-[44px] pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono uppercase focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    value={mgrZone}
                    onChange={(e) => setMgrZone(e.target.value as RouteZone)}
                    className="min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:bg-white"
                  >
                    {dataset.zones.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                  <div className="relative">
                    <Battery className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={mgrBatteryId}
                      onChange={(e) => setMgrBatteryId(e.target.value)}
                      placeholder="Battery Serial ID *"
                      className="w-full min-h-[44px] pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono uppercase focus:bg-white"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={mgrIssue}
                    onChange={(e) => setMgrIssue(e.target.value)}
                    placeholder="Breakdown Issue Summary *"
                    className="min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:bg-white"
                  />
                </div>

                <GpsLocationCapture
                  zone={mgrZone}
                  gpsLocation={mgrGpsLocation}
                  onCapture={(loc) => setMgrGpsLocation(loc)}
                  compact
                />

                <div className="space-y-1.5">
                  <button
                    type="submit"
                    disabled={!canMgrSubmit}
                    className="w-full min-h-[48px] rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors"
                  >
                    Create Ticket &amp; Dispatch Automatically
                  </button>
                  {!mgrHasValidGps && (
                    <p className="text-xs font-medium text-amber-700 text-center">
                      Please capture live GPS location before submitting.
                    </p>
                  )}
                </div>
              </form>
            </AccordionPanel>
          )}

          {/* SECTION 4: TECHNICIAN LOAD */}
          {activeSection === 'TECH_LOAD' && (
            <AccordionPanel
              title="Technician Load & Proximity"
              countLabel={`${dataset.technicians.length}`}
              isOpen={panelOpen}
              onToggle={() => setPanelOpen((v) => !v)}
            >
              {dataset.technicians.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No technicians added yet — Operations Manager can add technicians in{' '}
                  <span className="font-mono">/ops → Team</span>.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {dataset.technicians.map((tech) => {
                    const load = getTechActiveCount(tech.id);
                    return (
                      <div key={tech.id} className="py-3 first:pt-0 last:pb-0 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 truncate">
                            {tech.name}{' '}
                            <span className="font-normal text-slate-500">· {tech.zone}</span>
                          </span>
                          <span
                            className={`font-mono font-bold tabular-nums shrink-0 ${
                              load > 0 ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {load} Active
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-500 font-mono text-[11px] tabular-nums">
                          <span>{tech.mobile}</span>
                          <span>{tech.distanceKm} km away</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </AccordionPanel>
          )}
        </div>
      )}
    </div>
  );
};
