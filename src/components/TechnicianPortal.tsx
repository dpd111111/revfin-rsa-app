import React, { useRef, useState } from 'react';
import {
  Wrench,
  Clock,
  QrCode,
  Camera,
  Star,
  CheckCircle2,
  KeyRound,
  LogOut,
  Phone,
  Lock,
  AlertTriangle,
  Battery,
  Play,
  IndianRupee,
  Calendar,
  Upload,
  ArrowLeft,
  ChevronRight,
  CheckCheck,
  Package,
  Plus,
  Minus,
} from 'lucide-react';
import {
  AppDataset,
  DailySession,
  LocalInventoryHandlers,
  MasterPart,
  MasterTool,
  PendingShortage,
  RSATicket,
  UsedPartEntry,
} from '../types';
import { verifyPasswordHash } from '../utils/crypto';
import { getIstDateKey } from '../utils/istTime';
import { AccordionPanel, TicketAccordionCard } from './AccordionPanel';
import { TechnicianShiftFlow } from './TechnicianShiftFlow';

type TechSection = 'ACTIVE_QUEUE' | 'COMPLETED_JOBS';

interface TechnicianPortalProps {
  dataset: AppDataset;
  loggedInTechId: string | null;
  onLoginTech: (techId: string) => void;
  onLogoutTech: () => void;
  onCompleteFirstTimePassword: (techId: string, newPassword: string) => void;
  onStartTicketSelectEta: (ticketId: string, etaMinutes: 15 | 30 | 45) => void;
  onStartWork: (ticketId: string) => void;
  onUpdateTicketAllotmentDays: (ticketId: string, days: number) => void;
  onCompleteWorkGenerateQr: (
    ticketId: string,
    billingDetails: {
      finalAmount: number;
      zeroChargeReason?: string;
      below199Reason?: string;
      below199ProofPhotoUrl?: string;
      partsUsed?: UsedPartEntry[];
    }
  ) => void;
  onConfirmPaymentCollected: (ticketId: string) => void;
  onSubmitLiveRepairPhoto: (ticketId: string, photoDataUrl: string) => void;
  onRateRiderAndCloseTicket: (ticketId: string, stars: number, feedback: string) => void;
  masterTools: MasterTool[];
  masterParts: MasterPart[];
  dailySessions: DailySession[];
  pendingShortages: PendingShortage[];
  isCloudReady?: boolean;
  onRequestGoogleLink?: () => void;
  onNotify?: (type: 'success' | 'error', message: string) => void;
  localHandlers?: LocalInventoryHandlers;
  bypassShiftTimeLocks?: boolean;
}

export const TechnicianPortal: React.FC<TechnicianPortalProps> = ({
  dataset,
  loggedInTechId,
  onLoginTech,
  onLogoutTech,
  onCompleteFirstTimePassword,
  onStartTicketSelectEta,
  onStartWork,
  onUpdateTicketAllotmentDays,
  onCompleteWorkGenerateQr,
  onConfirmPaymentCollected,
  onSubmitLiveRepairPhoto,
  onRateRiderAndCloseTicket,
  masterTools,
  masterParts,
  dailySessions,
  pendingShortages,
  onNotify,
  localHandlers,
  bypassShiftTimeLocks = false,
}) => {
  // Clean empty login inputs
  const [mobileInput, setMobileInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  // Click-to-View Grid Navigation & Accordion states (tickets collapsed by default)
  const [activeSection, setActiveSection] = useState<TechSection | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [expandedTickets, setExpandedTickets] = useState<Record<string, boolean>>({});

  // Per-ticket billing inputs for Step 3
  const [customChargeInputs, setCustomChargeInputs] = useState<Record<string, string>>({});
  const [zeroReasonInputs, setZeroReasonInputs] = useState<Record<string, string>>({});
  const [below199ReasonInputs, setBelow199ReasonInputs] = useState<Record<string, string>>({});
  const [below199PhotoUrls, setBelow199PhotoUrls] = useState<Record<string, string>>({});
  const [below199PhotoNames, setBelow199PhotoNames] = useState<Record<string, string>>({});
  const [partsUsedByTicket, setPartsUsedByTicket] = useState<
    Record<string, Record<string, number>>
  >({});
  const [verifyingAuth, setVerifyingAuth] = useState(false);

  // Live Camera state per ticket
  const [activeCameraTicketId, setActiveCameraTicketId] = useState<string | null>(null);
  const [cameraStreamActive, setCameraStreamActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Rider rating state per ticket
  const [riderStars, setRiderStars] = useState<Record<string, number>>({});
  const [riderFeedback, setRiderFeedback] = useState<Record<string, string>>({});

  const toggleTicket = (id: string) =>
    setExpandedTickets((prev) => ({ ...prev, [id]: !prev[id] }));

  const currentTech = dataset.technicians.find((t) => t.id === loggedInTechId);
  const matchedTechByMobile = dataset.technicians.find(
    (t) => t.mobile === mobileInput.replace(/\D/g, '').slice(0, 10)
  );

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!matchedTechByMobile) {
      setAuthError('No Field Technician account found for this 10-digit mobile number.');
      return;
    }

    if (matchedTechByMobile.requireFirstTimeSetup) {
      if (newPasswordInput.trim().length < 4) {
        setAuthError('Please create a password with at least 4 characters.');
        return;
      }
      if (newPasswordInput !== confirmPasswordInput) {
        setAuthError('New password and confirmation do not match.');
        return;
      }
      onCompleteFirstTimePassword(matchedTechByMobile.id, newPasswordInput.trim());
      onLoginTech(matchedTechByMobile.id);
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      return;
    }

    setVerifyingAuth(true);
    const ok = await verifyPasswordHash(
      passwordInput,
      matchedTechByMobile.passwordHash,
      matchedTechByMobile.passwordSalt,
      matchedTechByMobile.password
    );
    setVerifyingAuth(false);

    if (!ok) {
      setAuthError('Invalid password. Please check your credentials and try again.');
      return;
    }

    onLoginTech(matchedTechByMobile.id);
    setPasswordInput('');
  };

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraStreamActive(false);
    setActiveCameraTicketId(null);
  };

  const startLiveCamera = async (ticketId: string) => {
    setActiveCameraTicketId(ticketId);
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        streamRef.current = stream;
        setCameraStreamActive(true);
        window.setTimeout(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        }, 100);
      } else {
        setCameraStreamActive(false);
      }
    } catch {
      setCameraStreamActive(false);
    }
  };

  const captureLiveFrameOrSimulated = (ticket: RSATicket) => {
    if (cameraStreamActive && videoRef.current) {
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 320;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fillRect(0, 265, 480, 55);
        ctx.fillStyle = '#10b981';
        ctx.font = 'bold 13px monospace';
        ctx.fillText(
          `REVFIN RSA LIVE REPAIR CAM · ${ticket.id} · ${ticket.bikeId}`,
          14,
          286
        );
        ctx.fillStyle = '#ffffff';
        ctx.font = '12px monospace';
        ctx.fillText(
          `GPS: ${ticket.gpsLocation.lat.toFixed(4)}, ${ticket.gpsLocation.lng.toFixed(
            4
          )} · ${new Date().toLocaleTimeString()}`,
          14,
          306
        );
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        stopCameraStream();
        onSubmitLiveRepairPhoto(ticket.id, dataUrl);
        return;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 480, 300);
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 3;
      ctx.strokeRect(16, 16, 448, 268);

      ctx.fillStyle = '#10b981';
      ctx.font = 'bold 15px monospace';
      ctx.fillText('REVFIN RSA · LIVE REPAIR PROOF CAPTURE', 34, 56);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '13px monospace';
      ctx.fillText(`Ticket ID : ${ticket.id} (${ticket.zone})`, 34, 96);
      ctx.fillText(`EV Bike ID: ${ticket.bikeId}`, 34, 122);
      ctx.fillText(`Battery ID: ${ticket.batterySerialId}`, 34, 148);
      ctx.fillText(`Technician: ${ticket.assignedTechName || 'Technician'}`, 34, 174);
      ctx.fillText(
        `GPS Stamp : ${ticket.gpsLocation.lat.toFixed(4)} N, ${ticket.gpsLocation.lng.toFixed(
          4
        )} E`,
        34,
        200
      );
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`Timestamp : ${new Date().toLocaleString()}`, 34, 232);
    }
    const stampedUrl = canvas.toDataURL('image/png');
    stopCameraStream();
    onSubmitLiveRepairPhoto(ticket.id, stampedUrl);
  };

  // Unauthenticated Technician Login
  if (!currentTech) {
    return (
      <div className="max-w-lg mx-auto">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 space-y-5">
          <div className="space-y-1 border-b border-slate-100 pb-4">
            <div className="text-xs font-medium text-emerald-700">
              Revfin RSA · Field Technician (/tech)
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              Technician Sign-In
            </h1>
            <p className="text-xs text-slate-500">
              View assigned breakdown jobs, navigate via Google Maps, and complete repairs.
            </p>
          </div>

          {dataset.technicians.length === 0 && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
              No technicians added yet. Ask Operations Manager (<span className="font-mono">/ops → Team → + Add Technician</span>) to register your mobile number first.
            </div>
          )}

          <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Technician 10-Digit Mobile Number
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

            {matchedTechByMobile?.requireFirstTimeSetup ? (
              <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                  <KeyRound className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>First-Time Setup: Create Password for {matchedTechByMobile.name}</span>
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
              disabled={verifyingAuth}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors"
            >
              {verifyingAuth
                ? 'Verifying...'
                : matchedTechByMobile?.requireFirstTimeSetup
                ? 'Save Password & Open Queue'
                : 'Sign In to Technician Portal'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const activeQueueTickets = dataset.tickets
    .filter(
      (t) =>
        t.assignedTechId === currentTech.id &&
        t.status !== 'COMPLETED' &&
        t.status !== 'BATTERY_SWAP_DISPATCHED'
    )
    .sort((a, b) => (a.queueOrder || 1) - (b.queueOrder || 1));

  const completedTechTickets = dataset.tickets.filter(
    (t) => t.assignedTechId === currentTech.id && t.status === 'COMPLETED'
  );

  const todayKey = getIstDateKey();
  const todaySession =
    dailySessions.find((s) => s.techId === currentTech.id && s.shiftDate === todayKey) || null;
  const todayTechTickets = dataset.tickets.filter(
    (t) => t.assignedTechId === currentTech.id && (!t.shiftDate || t.shiftDate === todayKey)
  );
  const techPendingShortages = pendingShortages.filter(
    (s) => s.techId === currentTech.id && s.status === 'pending'
  );

  const openSection = (sec: TechSection) => {
    setActiveSection(sec);
    setPanelOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Compact Technician Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span className="font-semibold text-emerald-700">{currentTech.zone}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{currentTech.mobile}</span>
          </div>
          <h1 className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 truncate">
            {currentTech.name} · Tech Queue
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {dataset.technicians.length > 1 && (
            <select
              value={currentTech.id}
              onChange={(e) => onLoginTech(e.target.value)}
              className="min-h-[40px] px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium text-slate-800 max-w-[140px]"
            >
              {dataset.technicians.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => {
              stopCameraStream();
              onLogoutTech();
            }}
            className="px-3 py-2 min-h-[40px] rounded-lg text-xs font-semibold text-slate-700 hover:text-slate-900 border border-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* CLICK-TO-VIEW SHIFT VERIFICATION + 2-CARD SUMMARY GRID */}
      {activeSection === null ? (
        <div className="space-y-4">
          <TechnicianShiftFlow
            tech={currentTech}
            todaySession={todaySession}
            masterTools={masterTools}
            masterParts={masterParts}
            todayTechTickets={todayTechTickets}
            activeTicketCount={activeQueueTickets.length}
            techPendingShortages={techPendingShortages}
            onNotify={onNotify}
            localHandlers={localHandlers}
            bypassShiftTimeLocks={bypassShiftTimeLocks}
          />

          <p className="text-xs font-medium text-slate-500 px-1">
            Tap a card below to view your jobs
          </p>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => openSection('ACTIVE_QUEUE')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Wrench className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {activeQueueTickets.length}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">Active Queue</div>
                <div className="text-[11px] text-slate-500 truncate">Open repairs</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openSection('COMPLETED_JOBS')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                  <CheckCheck className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {completedTechTickets.length}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">Completed</div>
                <div className="text-[11px] text-slate-500 truncate">Closed &amp; paid</div>
              </div>
            </button>
          </div>
        </div>
      ) : (
        /* SELECTED TECH SECTION ONLY */
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2.5">
            <button
              type="button"
              onClick={() => {
                stopCameraStream();
                setActiveSection(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Tech Menu</span>
            </button>
            <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
              {activeSection === 'ACTIVE_QUEUE'
                ? `Active Queue (${activeQueueTickets.length})`
                : `Completed Jobs (${completedTechTickets.length})`}
            </div>
          </div>

          {/* ACTIVE QUEUE SECTION */}
          {activeSection === 'ACTIVE_QUEUE' && (
            <AccordionPanel
              title="Assigned Breakdown Queue"
              subtitle="Tap any job to expand workflow, billing & camera steps"
              countLabel={`${activeQueueTickets.length}`}
              isOpen={panelOpen}
              onToggle={() => setPanelOpen((v) => !v)}
            >
              {activeQueueTickets.length === 0 ? (
                <div className="py-10 text-center space-y-1">
                  <div className="text-sm font-bold text-slate-900">
                    0 Active Tickets Assigned
                  </div>
                  <p className="text-xs text-slate-500">
                    New tickets assigned to {currentTech.name} sync automatically every 5 seconds.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {activeQueueTickets.map((ticket, index) => {
                    const isPrimaryUnlocked = index === 0;
                    const starsForRider = riderStars[ticket.id] ?? 5;
                    const feedbackForRider = riderFeedback[ticket.id] ?? '';

                    // Vehicle Allotment Days & Billing Rule Calculation
                    const allotmentDays = ticket.vehicleAllotmentDays ?? 2;
                    const isUnder3Days = allotmentDays < 3;
                    const defaultAmount = isUnder3Days ? 0 : ticket.repairChargeAmount || 240;

                    const rawChargeString =
                      customChargeInputs[ticket.id] !== undefined
                        ? customChargeInputs[ticket.id]
                        : String(defaultAmount);
                    const parsedAmount =
                      rawChargeString.trim() === '' ? NaN : Number(rawChargeString);
                    const isAmountValidNumber = !Number.isNaN(parsedAmount) && parsedAmount >= 0;

                    const isZeroCharge = isAmountValidNumber && parsedAmount === 0;
                    const isBelow199 = isAmountValidNumber && parsedAmount < 199;

                    const zeroReason = (zeroReasonInputs[ticket.id] || '').trim();
                    const below199Reason = (below199ReasonInputs[ticket.id] || '').trim();
                    const below199PhotoUrl = below199PhotoUrls[ticket.id];

                    const passesZeroRule = !isZeroCharge || zeroReason.length > 0;
                    const passesBelow199Rule =
                      !isBelow199 || (below199Reason.length > 0 && Boolean(below199PhotoUrl));

                    const canCompleteWorkAndGenerateQr =
                      isAmountValidNumber && passesZeroRule && passesBelow199Rule;

                    const statusLabel =
                      ticket.isAfter4PmQueued && !isPrimaryUnlocked
                        ? `Waiting #${ticket.waitingListPosition || index}`
                        : isPrimaryUnlocked
                        ? ticket.status.replace(/_/g, ' ')
                        : 'Locked Until #1 Closes';

                    return (
                      <TicketAccordionCard
                        key={ticket.id}
                        ticket={ticket}
                        isExpanded={Boolean(expandedTickets[ticket.id])}
                        onToggle={() => toggleTicket(ticket.id)}
                        prefixLabel={`Q#${index + 1}`}
                        statusText={statusLabel}
                        statusClassName={
                          isPrimaryUnlocked ? 'text-emerald-700' : 'text-slate-500'
                        }
                        muted={!isPrimaryUnlocked}
                      >
                        <div className="space-y-3.5 text-xs">
                          {/* Ticket Details Grid */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-b border-slate-100 pb-3">
                            <div className="space-y-0.5">
                              <div className="text-slate-500 flex items-center gap-1">
                                <Battery className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                <span>Rider &amp; Vehicle</span>
                              </div>
                              <div className="font-semibold text-slate-900">
                                {ticket.riderName} ({ticket.riderMobile})
                              </div>
                              <div className="font-mono text-[11px] text-slate-600">
                                {ticket.bikeId} · {ticket.batterySerialId}
                              </div>
                            </div>

                            <div className="space-y-0.5">
                              <div className="text-slate-500 flex items-center gap-1">
                                <Wrench className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                                <span>Reported Fault</span>
                              </div>
                              <div className="font-semibold text-slate-900">
                                {ticket.issueSummary}
                              </div>
                              <div className="font-mono text-[11px] font-bold text-emerald-700 tabular-nums">
                                Charge: ₹{isAmountValidNumber ? parsedAmount : ticket.repairChargeAmount}
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <div className="text-slate-500 flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                <span>Allotment: {allotmentDays} days</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpdateTicketAllotmentDays(ticket.id, 2);
                                    setCustomChargeInputs((prev) => ({ ...prev, [ticket.id]: '0' }));
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                                    allotmentDays < 3
                                      ? 'bg-amber-600 text-white border-amber-600'
                                      : 'bg-white text-slate-700 border-slate-300'
                                  }`}
                                >
                                  &lt;3d (₹0)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpdateTicketAllotmentDays(ticket.id, 10);
                                    setCustomChargeInputs((prev) => ({
                                      ...prev,
                                      [ticket.id]: '240',
                                    }));
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                                    allotmentDays >= 3
                                      ? 'bg-slate-900 text-white border-slate-900'
                                      : 'bg-white text-slate-700 border-slate-300'
                                  }`}
                                >
                                  10d (₹240)
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Step-by-Step Technician Workflow */}
                          {!isPrimaryUnlocked ? (
                            <div className="p-3.5 rounded-xl bg-slate-100 text-xs text-slate-700 font-medium">
                              {ticket.isAfter4PmQueued
                                ? `Waiting List #${ticket.waitingListPosition || index}: Held sequentially until Queue #1 closes.`
                                : `Held in Sequential Queue #${index + 1}. Close Queue #1 above to unlock this job.`}
                            </div>
                          ) : (
                            <div className="space-y-3.5">
                              {/* STEP 1: Select ETA */}
                              {ticket.status === 'ASSIGNED_TO_TECH' && (
                                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
                                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                                    <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                                    <span>Step 1: Select Arrival ETA</span>
                                  </div>
                                  <div className="grid grid-cols-3 gap-2">
                                    {([15, 30, 45] as const).map((eta) => (
                                      <button
                                        key={eta}
                                        type="button"
                                        onClick={() => onStartTicketSelectEta(ticket.id, eta)}
                                        className="min-h-[44px] px-2 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-mono font-bold flex items-center justify-center gap-1 transition-colors"
                                      >
                                        <Play className="w-3 h-3 shrink-0" />
                                        <span>{eta}m</span>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* STEP 2: Start Work */}
                              {ticket.status === 'TECH_EN_ROUTE' && (
                                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                                  <div className="text-xs space-y-0.5">
                                    <div className="font-bold text-slate-900">
                                      Step 2: En Route (ETA {ticket.etaMinutes} mins)
                                    </div>
                                    <div className="text-slate-600">
                                      Arrived at rider location? Tap below to start repair.
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => onStartWork(ticket.id)}
                                    className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                                  >
                                    Start Work On-Site
                                  </button>
                                </div>
                              )}

                              {/* STEP 3: Billing Verification Rules */}
                              {ticket.status === 'WORK_IN_PROGRESS' && (
                                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <div>
                                      <div className="font-bold text-slate-900">
                                        Step 3: Complete Work &amp; Billing
                                      </div>
                                      <div className="text-slate-600">
                                        {isUnder3Days
                                          ? 'Under 3 days allotment defaults to ₹0.'
                                          : 'Standard allotment (≥ 3 days).'}
                                      </div>
                                    </div>
                                    <span
                                      className={`font-mono font-bold ${
                                        isBelow199 ? 'text-rose-700' : 'text-emerald-700'
                                      }`}
                                    >
                                      {isZeroCharge
                                        ? '₹0 Warranty'
                                        : isBelow199
                                        ? '< ₹199 Audit'
                                        : 'Standard ≥ ₹199'}
                                    </span>
                                  </div>

                                  <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                      Repair Charge Amount (₹)
                                    </label>
                                    <div className="relative">
                                      <IndianRupee className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                                      <input
                                        type="number"
                                        min={0}
                                        value={rawChargeString}
                                        onChange={(e) =>
                                          setCustomChargeInputs((prev) => ({
                                            ...prev,
                                            [ticket.id]: e.target.value,
                                          }))
                                        }
                                        className="w-full min-h-[44px] pl-10 pr-4 py-2 bg-white border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-900"
                                        placeholder="0"
                                      />
                                    </div>
                                  </div>

                                  {isZeroCharge && (
                                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-1.5">
                                      <label className="block text-xs font-bold text-amber-950">
                                        आप पैसे क्यों नहीं ले रहे हैं? (Reason for ₹0 charge) *
                                      </label>
                                      <input
                                        type="text"
                                        required
                                        value={zeroReasonInputs[ticket.id] || ''}
                                        onChange={(e) =>
                                          setZeroReasonInputs((prev) => ({
                                            ...prev,
                                            [ticket.id]: e.target.value,
                                          }))
                                        }
                                        placeholder="जैसे: गाड़ी 3 दिन से कम पुरानी है..."
                                        className="w-full min-h-[42px] px-3 py-2 bg-white border border-amber-300 rounded-lg text-xs text-slate-900"
                                      />
                                    </div>
                                  )}

                                  {isBelow199 && (
                                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 space-y-3">
                                      <div className="flex items-center gap-2 text-xs font-bold text-rose-900">
                                        <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                                        <span>Mandatory Audit (&lt; ₹199 · Current: ₹{parsedAmount})</span>
                                      </div>

                                      <div>
                                        <label className="block text-xs font-bold text-rose-950 mb-1">
                                          1. ₹199 से कम अमाउंट लेने का कारण लिखें *
                                        </label>
                                        <input
                                          type="text"
                                          required
                                          value={below199ReasonInputs[ticket.id] || ''}
                                          onChange={(e) =>
                                            setBelow199ReasonInputs((prev) => ({
                                              ...prev,
                                              [ticket.id]: e.target.value,
                                            }))
                                          }
                                          placeholder="Write mandatory reason..."
                                          className="w-full min-h-[42px] px-3 py-2 bg-white border border-rose-300 rounded-lg text-xs text-slate-900"
                                        />
                                      </div>

                                      <div>
                                        <label className="block text-xs font-bold text-rose-950 mb-1">
                                          2. Upload Proof Photo for &lt;₹199 / ₹0 Charge *
                                        </label>
                                        <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 py-2 bg-white hover:bg-rose-100/40 border border-dashed border-rose-400 rounded-lg cursor-pointer transition-colors">
                                          <div className="flex items-center gap-2 min-w-0">
                                            <Camera className="w-4 h-4 text-rose-700 shrink-0" />
                                            <span className="text-xs font-mono text-slate-800 truncate">
                                              {below199PhotoNames[ticket.id] || 'No proof uploaded'}
                                            </span>
                                          </div>
                                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-700 text-white text-[11px] font-semibold shrink-0">
                                            <Upload className="w-3 h-3" />
                                            <span>Upload</span>
                                          </span>
                                          <input
                                            type="file"
                                            accept="image/*"
                                            onChange={(e) => {
                                              const file = e.target.files?.[0];
                                              if (!file) return;
                                              const url = URL.createObjectURL(file);
                                              setBelow199PhotoNames((prev) => ({
                                                ...prev,
                                                [ticket.id]: file.name,
                                              }));
                                              setBelow199PhotoUrls((prev) => ({
                                                ...prev,
                                                [ticket.id]: url,
                                              }));
                                            }}
                                            className="hidden"
                                          />
                                        </label>

                                        {below199PhotoUrl && (
                                          <div className="mt-2 flex items-center gap-2.5">
                                            <img
                                              src={below199PhotoUrl}
                                              alt="Below 199 verification proof"
                                              referrerPolicy="no-referrer"
                                              className="w-14 h-14 rounded-lg object-cover border border-rose-300"
                                            />
                                            <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                                              <CheckCircle2 className="w-3.5 h-3.5" />
                                              <span>Proof Attached</span>
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  )}

                                  {/* Spare Parts Used in This Repair (feeds Go Offline auto-hisab) */}
                                  <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                                    <div className="flex items-center justify-between gap-2 text-xs">
                                      <span className="font-bold text-slate-900 flex items-center gap-1.5">
                                        <Package className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                        <span>Spare Parts Used in This Repair</span>
                                      </span>
                                      <span className="text-[11px] font-mono text-slate-500">
                                        Auto-Hisab
                                      </span>
                                    </div>
                                    {(() => {
                                      const issuedParts = todaySession?.issuedParts || [];
                                      const selectableParts =
                                        issuedParts.length > 0
                                          ? issuedParts.map((ip) => ({
                                              partId: ip.partId,
                                              name: ip.partName,
                                              maxQty: ip.issuedQty,
                                            }))
                                          : masterParts.map((mp) => ({
                                              partId: mp.id,
                                              name: mp.name,
                                              maxQty: 20,
                                            }));
                                      if (selectableParts.length === 0) {
                                        return (
                                          <p className="text-[11px] text-slate-500">
                                            No issued parts recorded yet. Go Online first to track parts automatically.
                                          </p>
                                        );
                                      }
                                      const currentMap = partsUsedByTicket[ticket.id] || {};
                                      return (
                                        <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 pr-1">
                                          {selectableParts.map((part) => {
                                            const qty = currentMap[part.partId] || 0;
                                            return (
                                              <div
                                                key={part.partId}
                                                className="py-1.5 flex items-center justify-between gap-2 text-[11px]"
                                              >
                                                <div className="min-w-0">
                                                  <div className="font-medium text-slate-800 truncate">
                                                    {part.name}
                                                  </div>
                                                  {issuedParts.length > 0 && (
                                                    <div className="text-[10px] font-mono text-slate-500">
                                                      Issued: {part.maxQty}
                                                    </div>
                                                  )}
                                                </div>
                                                <div className="flex items-center gap-1.5 shrink-0">
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setPartsUsedByTicket((prev) => ({
                                                        ...prev,
                                                        [ticket.id]: {
                                                          ...(prev[ticket.id] || {}),
                                                          [part.partId]: Math.max(0, qty - 1),
                                                        },
                                                      }))
                                                    }
                                                    className="w-7 h-7 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 flex items-center justify-center"
                                                    aria-label={`Decrease ${part.name}`}
                                                  >
                                                    <Minus className="w-3 h-3" />
                                                  </button>
                                                  <span className="w-5 text-center font-mono font-bold text-slate-900">
                                                    {qty}
                                                  </span>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setPartsUsedByTicket((prev) => ({
                                                        ...prev,
                                                        [ticket.id]: {
                                                          ...(prev[ticket.id] || {}),
                                                          [part.partId]: Math.min(
                                                            part.maxQty,
                                                            qty + 1
                                                          ),
                                                        },
                                                      }))
                                                    }
                                                    className="w-7 h-7 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 flex items-center justify-center"
                                                    aria-label={`Increase ${part.name}`}
                                                  >
                                                    <Plus className="w-3 h-3" />
                                                  </button>
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      );
                                    })()}
                                  </div>

                                  <button
                                    type="button"
                                    disabled={!canCompleteWorkAndGenerateQr}
                                    onClick={() => {
                                      const currentMap = partsUsedByTicket[ticket.id] || {};
                                      const issuedParts = todaySession?.issuedParts || [];
                                      const partsUsed: UsedPartEntry[] = Object.entries(currentMap)
                                        .filter(([, qty]) => qty > 0)
                                        .map(([partId, qty]) => {
                                          const fromIssued = issuedParts.find(
                                            (p) => p.partId === partId
                                          );
                                          const fromMaster = masterParts.find(
                                            (p) => p.id === partId
                                          );
                                          return {
                                            partId,
                                            partName:
                                              fromIssued?.partName || fromMaster?.name || partId,
                                            qty,
                                          };
                                        });
                                      onCompleteWorkGenerateQr(ticket.id, {
                                        finalAmount: parsedAmount,
                                        zeroChargeReason: isZeroCharge ? zeroReason : undefined,
                                        below199Reason: isBelow199 ? below199Reason : undefined,
                                        below199ProofPhotoUrl: isBelow199
                                          ? below199PhotoUrl
                                          : undefined,
                                        partsUsed,
                                      });
                                    }}
                                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors"
                                  >
                                    {canCompleteWorkAndGenerateQr
                                      ? `Complete Work & Generate QR (₹${parsedAmount})`
                                      : 'Complete Mandatory Reason & Proof Photo to Unlock'}
                                  </button>
                                </div>
                              )}

                              {/* STEP 4: Dynamic Company UPI QR */}
                              {ticket.status === 'AWAITING_PAYMENT' && (
                                <div className="p-4 rounded-xl bg-slate-900 text-white space-y-3.5">
                                  <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <QrCode className="w-5 h-5 text-emerald-400 shrink-0" />
                                      <div className="min-w-0">
                                        <div className="text-xs font-bold truncate">
                                          Step 4: Company UPI QR
                                        </div>
                                        <div className="text-[11px] text-slate-400 font-mono truncate">
                                          revfin.rsa@hdfcbank
                                        </div>
                                      </div>
                                    </div>
                                    <span className="font-mono text-xs font-bold text-emerald-300 shrink-0">
                                      ₹{ticket.repairChargeAmount}.00
                                    </span>
                                  </div>

                                  <div className="flex justify-center">
                                    <div className="p-3 bg-white rounded-xl inline-block">
                                      <svg
                                        viewBox="0 0 120 120"
                                        className="w-28 h-28 text-slate-950"
                                        aria-label="Dynamic Company UPI QR Code"
                                      >
                                        <rect width="120" height="120" fill="#ffffff" />
                                        <rect x="8" y="8" width="28" height="28" fill="#0f172a" />
                                        <rect x="12" y="12" width="20" height="20" fill="#ffffff" />
                                        <rect x="16" y="16" width="12" height="12" fill="#0f172a" />
                                        <rect x="84" y="8" width="28" height="28" fill="#0f172a" />
                                        <rect x="88" y="12" width="20" height="20" fill="#ffffff" />
                                        <rect x="92" y="16" width="12" height="12" fill="#0f172a" />
                                        <rect x="8" y="84" width="28" height="28" fill="#0f172a" />
                                        <rect x="12" y="88" width="20" height="20" fill="#ffffff" />
                                        <rect x="16" y="92" width="12" height="12" fill="#0f172a" />
                                        <rect x="44" y="12" width="8" height="8" fill="#0f172a" />
                                        <rect x="60" y="12" width="12" height="8" fill="#0f172a" />
                                        <rect x="44" y="28" width="16" height="8" fill="#0f172a" />
                                        <rect x="68" y="28" width="8" height="16" fill="#0f172a" />
                                        <rect x="12" y="44" width="16" height="8" fill="#0f172a" />
                                        <rect x="36" y="44" width="24" height="12" fill="#059669" />
                                        <rect x="68" y="48" width="20" height="8" fill="#0f172a" />
                                        <rect x="96" y="44" width="12" height="16" fill="#0f172a" />
                                        <rect x="16" y="60" width="12" height="12" fill="#0f172a" />
                                        <rect x="40" y="64" width="16" height="16" fill="#0f172a" />
                                        <rect x="64" y="64" width="12" height="20" fill="#059669" />
                                        <rect x="84" y="68" width="24" height="8" fill="#0f172a" />
                                        <rect x="44" y="88" width="12" height="16" fill="#0f172a" />
                                        <rect x="64" y="92" width="20" height="12" fill="#0f172a" />
                                        <rect x="92" y="84" width="16" height="24" fill="#0f172a" />
                                      </svg>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => onConfirmPaymentCollected(ticket.id)}
                                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                                  >
                                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                                    <span>
                                      {ticket.repairChargeAmount === 0
                                        ? 'Confirm ₹0 Warranty → Capture Photo'
                                        : `Payment Collected (₹${ticket.repairChargeAmount}) → Photo`}
                                    </span>
                                  </button>
                                </div>
                              )}

                              {/* STEP 5: Mandatory Live Camera Repair Photo */}
                              {ticket.status === 'AWAITING_PHOTO' && (
                                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                                    <Camera className="w-4 h-4 text-emerald-700 shrink-0" />
                                    <span>Step 5: Live Camera Repair Photo</span>
                                  </div>

                                  {activeCameraTicketId !== ticket.id ? (
                                    <button
                                      type="button"
                                      onClick={() => startLiveCamera(ticket.id)}
                                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                                    >
                                      <Camera className="w-4 h-4" />
                                      <span>Open Live Camera</span>
                                    </button>
                                  ) : (
                                    <div className="space-y-3">
                                      {cameraStreamActive ? (
                                        <div className="relative rounded-xl overflow-hidden bg-black">
                                          <video
                                            ref={videoRef}
                                            autoPlay
                                            playsInline
                                            muted
                                            className="w-full h-48 object-cover"
                                          />
                                        </div>
                                      ) : (
                                        <div className="p-3 rounded-xl bg-slate-900 text-slate-200 font-mono text-[11px] space-y-1">
                                          <div className="text-emerald-400 font-bold">
                                            LIVE VIEWFINDER · {ticket.id}
                                          </div>
                                          <div>
                                            EV: {ticket.bikeId} · Battery: {ticket.batterySerialId}
                                          </div>
                                        </div>
                                      )}

                                      <button
                                        type="button"
                                        onClick={() => captureLiveFrameOrSimulated(ticket)}
                                        className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                                      >
                                        <Camera className="w-4 h-4 shrink-0" />
                                        <span>Capture &amp; Lock Live Photo</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* STEP 6: Rate Rider -> Closes Ticket */}
                              {ticket.status === 'AWAITING_TECH_RATING' && (
                                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                                  <div className="text-xs font-bold text-emerald-950">
                                    Step 6: Rate Rider ({ticket.riderName}) &amp; Close
                                  </div>

                                  {ticket.repairPhotoDataUrl &&
                                    ticket.repairPhotoDataUrl.startsWith('data:image') && (
                                      <img
                                        src={ticket.repairPhotoDataUrl}
                                        alt={`Live repair capture for ${ticket.id}`}
                                        referrerPolicy="no-referrer"
                                        className="w-full max-w-sm rounded-xl border border-emerald-300"
                                      />
                                    )}

                                  <div className="flex items-center gap-1.5">
                                    {[1, 2, 3, 4, 5].map((star) => (
                                      <button
                                        key={star}
                                        type="button"
                                        onClick={() =>
                                          setRiderStars((prev) => ({ ...prev, [ticket.id]: star }))
                                        }
                                        className={`h-10 w-10 rounded-lg border flex items-center justify-center transition-colors ${
                                          star <= starsForRider
                                            ? 'bg-amber-500 border-amber-600 text-white'
                                            : 'bg-white border-slate-200 text-slate-400'
                                        }`}
                                        aria-label={`Rate Rider ${star} stars`}
                                      >
                                        <Star className="w-4 h-4 fill-current" />
                                      </button>
                                    ))}
                                    <span className="ml-1.5 text-xs font-mono font-bold text-slate-900">
                                      {starsForRider}/5
                                    </span>
                                  </div>

                                  <input
                                    type="text"
                                    value={feedbackForRider}
                                    onChange={(e) =>
                                      setRiderFeedback((prev) => ({
                                        ...prev,
                                        [ticket.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="Rider coordination, parking, payment..."
                                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                                  />

                                  <button
                                    type="button"
                                    onClick={() =>
                                      onRateRiderAndCloseTicket(
                                        ticket.id,
                                        starsForRider,
                                        feedbackForRider.trim() ||
                                          'Cooperative rider, safe breakdown spot, instant UPI settlement.'
                                      )
                                    }
                                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                                  >
                                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                    <span>Submit Rating &amp; Close Ticket</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </TicketAccordionCard>
                    );
                  })}
                </div>
              )}
            </AccordionPanel>
          )}

          {/* COMPLETED JOBS SECTION */}
          {activeSection === 'COMPLETED_JOBS' && (
            <AccordionPanel
              title="Closed Repairs"
              countLabel={`${completedTechTickets.length}`}
              isOpen={panelOpen}
              onToggle={() => setPanelOpen((v) => !v)}
            >
              {completedTechTickets.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No completed jobs yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {completedTechTickets.map((t) => (
                    <TicketAccordionCard
                      key={t.id}
                      ticket={t}
                      isExpanded={Boolean(expandedTickets[`done-${t.id}`])}
                      onToggle={() => toggleTicket(`done-${t.id}`)}
                      statusText={`₹${t.repairChargeAmount} Paid`}
                      statusClassName="text-emerald-700"
                    >
                      <div className="space-y-1.5 text-xs text-slate-600">
                        <div className="font-semibold text-slate-900">{t.issueSummary}</div>
                        <div className="font-mono text-[11px]">
                          Bike: {t.bikeId} · Battery: {t.batterySerialId}
                        </div>
                        <div className="flex items-center gap-3 font-mono text-[11px]">
                          <span>
                            Tech→Rider:{' '}
                            {t.techToRiderRating ? `${t.techToRiderRating.stars}★` : 'Done'}
                          </span>
                          <span>
                            Rider→Tech:{' '}
                            {t.riderToTechRating ? `${t.riderToTechRating.stars}★` : 'Pending'}
                          </span>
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
