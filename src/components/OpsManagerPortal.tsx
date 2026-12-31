import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  ShieldCheck,
  Users,
  Activity,
  RotateCcw,
  UserPlus,
  LogOut,
  Scale,
  CheckCircle2,
  AlertTriangle,
  Star,
  SlidersHorizontal,
  Trash2,
  Lock,
  X,
  UserCheck,
  Plus,
  ArrowLeft,
  MapPin,
  IndianRupee,
  ChevronRight,
  CheckCheck,
  KeyRound,
  Loader2,
  ArrowRightLeft,
  ClipboardCheck,
  ShieldAlert,
  Package,
  Clock,
} from 'lucide-react';
import {
  AppDataset,
  DailySession,
  GpsLocation,
  ManagerSession,
  MasterPart,
  MasterTool,
  OnFieldManager,
  PendingShortage,
  RouteZone,
  RSATicket,
  TeamLead,
  Technician,
} from '../types';
import { useIstClock } from '../utils/istTime';
import {
  AuthorizedEmailRecord,
  removeAuthorizedEmail,
  transferPrimaryOwnership,
} from '../services/authAccessService';
import { WhatsAppDispatchPanel } from './WhatsAppDispatchPanel';
import { TLPanel } from './TLPanel';
import { AccordionPanel, TicketAccordionCard } from './AccordionPanel';
import { SecurityAccessPanel } from './SecurityAccessPanel';
import { ApprovalInboxPanel } from './ApprovalInboxPanel';
import { PendingShortagesPanel } from './PendingShortagesPanel';
import { InventoryCatalogPanel } from './InventoryCatalogPanel';

type OpsSection =
  | 'LIVE_TICKETS'
  | 'COMPLETED'
  | 'TEAM'
  | 'ZONES'
  | 'BILLING'
  | 'TL_DESK'
  | 'APPROVALS'
  | 'SHORTAGES'
  | 'CATALOG'
  | 'SECURITY_ACCESS';

interface OpsManagerPortalProps {
  dataset: AppDataset;
  onOpenGovernanceModal: () => void;
  authReady: boolean;
  authChecking: boolean;
  firebaseUser: User | null;
  opsEmail: string | null;
  isPrimaryOwner: boolean;
  onGoogleSignIn: () => Promise<{ ok: boolean; message?: string }>;
  onOpsLogout: () => Promise<void>;
  onRedeemInviteCode: (code: string) => Promise<{ ok: boolean; message: string }>;
  onOwnershipTransferred: () => Promise<void>;
  onAddFieldManager: (manager: Omit<OnFieldManager, 'id' | 'createdAt'>) => void;
  onResetFieldManagerPassword: (managerId: string) => void;
  onRemoveFieldManager: (managerId: string) => void;
  onAddTeamLead: (tl: Omit<TeamLead, 'createdAt'>) => { ok: boolean; message: string };
  onRemoveTeamLead: (tlId: string) => void;
  onAddTechnician: (
    tech: Omit<Technician, 'id' | 'createdAt' | 'ratingAvg' | 'ratingCount' | 'distanceKm'>
  ) => void;
  onResetTechnicianPassword: (techId: string) => void;
  onRemoveTechnician: (techId: string) => void;
  onAddZone: (zoneName: string) => { ok: boolean; message: string };
  onManualOverrideAssign: (ticketId: string, techId: string) => { ok: boolean; message: string };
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
  onTlTicketDecision?: (
    ticketId: string,
    decision: 'APPROVED' | 'REJECTED',
    tl: TeamLead
  ) => Promise<{ ok: boolean; message: string }>;
  managerSession: ManagerSession | null;
  onManagerCredentialLogin: (
    username: string,
    password: string
  ) => Promise<{ ok: boolean; message: string }>;
  onManagerCredentialLogout: () => Promise<void>;
  masterTools: MasterTool[];
  masterParts: MasterPart[];
  dailySessions: DailySession[];
  pendingShortages: PendingShortage[];
  isCloudReady: boolean;
}

export const OpsManagerPortal: React.FC<OpsManagerPortalProps> = ({
  dataset,
  onOpenGovernanceModal,
  authReady,
  authChecking,
  firebaseUser,
  opsEmail,
  isPrimaryOwner,
  onGoogleSignIn,
  onOpsLogout,
  onRedeemInviteCode,
  onOwnershipTransferred,
  onAddFieldManager,
  onResetFieldManagerPassword,
  onRemoveFieldManager,
  onAddTeamLead,
  onRemoveTeamLead,
  onAddTechnician,
  onResetTechnicianPassword,
  onRemoveTechnician,
  onAddZone,
  onManualOverrideAssign,
  getTechActiveCount,
  loggedInTlId,
  onLoginTl,
  onLogoutTl,
  onCreateTicketAsTl,
  onTlTicketDecision,
  managerSession,
  onManagerCredentialLogin,
  onManagerCredentialLogout,
  masterTools,
  masterParts,
  dailySessions,
  pendingShortages,
  isCloudReady,
}) => {
  const ist = useIstClock(30_000);

  // Real Google Sign-In, Manager Credential Login & One-Time Invite Code verification UI state
  const [loginMethod, setLoginMethod] = useState<'GOOGLE' | 'CREDENTIAL'>('GOOGLE');
  const [credUsername, setCredUsername] = useState('');
  const [credPassword, setCredPassword] = useState('');
  const [credBusy, setCredBusy] = useState(false);
  const [credError, setCredError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [securityRefreshSignal, setSecurityRefreshSignal] = useState(0);

  // Click-to-View Grid Navigation (null = compact summary dashboard)
  const [activeSection, setActiveSection] = useState<OpsSection | null>(null);
  const [zoneFilter, setZoneFilter] = useState<RouteZone | 'ALL'>('ALL');
  const [newZoneName, setNewZoneName] = useState('');
  const [overrideNotice, setOverrideNotice] = useState<string | null>(null);

  // Accordion open states for panels & ticket cards (ticket cards collapsed by default)
  const [openPanels, setOpenPanels] = useState<Record<string, boolean>>({
    liveTickets: true,
    techLoad: false,
    completedTickets: true,
    teamTechs: true,
    teamManagers: false,
    teamTls: false,
    teamPin: false,
    zonesList: true,
    billingSummary: true,
    billingTickets: true,
  });
  const [expandedTickets, setExpandedTickets] = useState<Record<string, boolean>>({});

  // Collapsible Add forms inside Team panels
  const [showAddTechForm, setShowAddTechForm] = useState(false);
  const [showAddFmForm, setShowAddFmForm] = useState(false);
  const [showAddTlForm, setShowAddTlForm] = useState(false);

  // Add Field Manager Form State
  const [fmName, setFmName] = useState('');
  const [fmMobile, setFmMobile] = useState('');
  const [fmZone, setFmZone] = useState<RouteZone>(dataset.zones[0] || 'Cyber City');
  const [fmPasswordMode, setFmPasswordMode] = useState<'FIRST_TIME' | 'INITIAL'>('FIRST_TIME');
  const [fmInitialPassword, setFmInitialPassword] = useState('');

  // Add Team Lead (TL) Form State
  const [tlName, setTlName] = useState('');
  const [tlMobile, setTlMobile] = useState('');
  const [tlIdInput, setTlIdInput] = useState('');
  const [tlZone, setTlZone] = useState<RouteZone>(dataset.zones[0] || 'Cyber City');
  const [tlPasswordInput, setTlPasswordInput] = useState('');

  // Add Technician Form State
  const [techName, setTechName] = useState('');
  const [techMobile, setTechMobile] = useState('');
  const [techZone, setTechZone] = useState<RouteZone>(dataset.zones[0] || 'Cyber City');
  const [techPasswordMode, setTechPasswordMode] = useState<'FIRST_TIME' | 'INITIAL'>('FIRST_TIME');
  const [techInitialPassword, setTechInitialPassword] = useState('');
  const [teamActionToast, setTeamActionToast] = useState<string | null>(null);

  // 5-character Security PIN for 2-Step Removal Lock (default "55555")
  const [securityPin, setSecurityPin] = useState('55555');
  const [pinDraft, setPinDraft] = useState('55555');
  const [pendingRemovalTarget, setPendingRemovalTarget] = useState<{
    role: 'FIELD_MANAGER' | 'TECHNICIAN' | 'TEAM_LEAD' | 'AUTHORIZED_EMAIL';
    id: string;
    name: string;
    mobile: string;
    zone: string;
  } | null>(null);
  const [enteredRemovalPin, setEnteredRemovalPin] = useState('');
  const [removalPinError, setRemovalPinError] = useState<string | null>(null);
  const [removingBusy, setRemovingBusy] = useState(false);

  // 2-Step Transfer Primary Ownership Lock (protected by same 5-character Security PIN)
  const [pendingTransferTarget, setPendingTransferTarget] = useState<{
    newOwnerEmail: string;
    authorizedEmails: AuthorizedEmailRecord[];
  } | null>(null);
  const [enteredTransferPin, setEnteredTransferPin] = useState('');
  const [transferPinError, setTransferPinError] = useState<string | null>(null);
  const [transferBusy, setTransferBusy] = useState(false);

  const togglePanel = (key: string) =>
    setOpenPanels((prev) => ({ ...prev, [key]: !prev[key] }));

  const toggleTicket = (id: string) =>
    setExpandedTickets((prev) => ({ ...prev, [id]: !prev[id] }));

  const handleRealGoogleLogin = async () => {
    setSigningIn(true);
    setAuthError(null);
    const res = await onGoogleSignIn();
    if (!res.ok && res.message) {
      setAuthError(res.message);
    }
    setSigningIn(false);
  };

  const handleCredentialLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredBusy(true);
    setCredError(null);
    const res = await onManagerCredentialLogin(credUsername.trim(), credPassword);
    setCredBusy(false);
    if (!res.ok) {
      setCredError(res.message);
    } else {
      setCredUsername('');
      setCredPassword('');
    }
  };

  const handleSubmitInviteCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inviteCodeInput.trim();
    if (!cleaned) return;
    setVerifyingCode(true);
    setInviteError(null);
    const res = await onRedeemInviteCode(cleaned);
    if (!res.ok) {
      setInviteError(res.message);
    } else {
      setInviteCodeInput('');
    }
    setVerifyingCode(false);
  };

  const getTicketStatusColor = (ticket: RSATicket) => {
    if (ticket.status === 'COMPLETED') return 'text-emerald-700';
    if (ticket.isAfter4PmQueued) return 'text-amber-700';
    if (ticket.status === 'NEW_PENDING_BATTERY_CHECK') return 'text-red-600';
    return 'text-indigo-700';
  };

  const hasCredentialSession = Boolean(managerSession);

  // 1. Auth Loading Gate (skip if already signed in via backend manager credentials)
  if (!hasCredentialSession && (!authReady || authChecking)) {
    return (
      <div className="max-w-lg mx-auto">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <div className="text-sm font-semibold text-slate-900">
            Verifying Operations Access...
          </div>
          <p className="text-xs text-slate-500">
            Checking authorization status securely.
          </p>
        </div>
      </div>
    );
  }

  // 2. Unauthenticated Screen: Real Google Sign-In OR Backend-Verified Manager Credential Login
  if (!firebaseUser && !hasCredentialSession) {
    return (
      <div className="max-w-lg mx-auto">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 space-y-5">
          <div className="space-y-1 border-b border-slate-100 pb-4">
            <div className="text-xs font-medium text-indigo-600">
              Revfin RSA · Operations Manager (/ops)
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              Operations Control Sign-In
            </h1>
            <p className="text-xs text-slate-500">
              Sign in with Google or with server-configured Operations Manager credentials.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setLoginMethod('GOOGLE');
                setCredError(null);
              }}
              className={`min-h-[40px] rounded-lg text-xs font-semibold transition-all ${
                loginMethod === 'GOOGLE'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Google Sign-In
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginMethod('CREDENTIAL');
                setAuthError(null);
              }}
              className={`min-h-[40px] rounded-lg text-xs font-semibold transition-all ${
                loginMethod === 'CREDENTIAL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Manager Login
            </button>
          </div>

          {loginMethod === 'GOOGLE' ? (
            <div className="space-y-4">
              {authError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2.5 text-xs font-medium text-red-900">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleRealGoogleLogin()}
                className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-300 text-slate-900 font-semibold text-sm flex items-center justify-center gap-3 shadow-xs transition-colors"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
                ) : (
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                    />
                  </svg>
                )}
                <span>{signingIn ? 'Opening Google Sign-In...' : 'Continue with Google'}</span>
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleCredentialLoginSubmit(e)} className="space-y-4">
              <div>
                <label
                  htmlFor="ops-cred-username"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Manager Username
                </label>
                <input
                  id="ops-cred-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={credUsername}
                  onChange={(e) => {
                    setCredUsername(e.target.value);
                    setCredError(null);
                  }}
                  placeholder="Enter manager username"
                  className="w-full min-h-[46px] px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="ops-cred-password"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="ops-cred-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={credPassword}
                    onChange={(e) => {
                      setCredPassword(e.target.value);
                      setCredError(null);
                    }}
                    placeholder="Enter password"
                    className="w-full min-h-[46px] pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </div>

              {credError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2.5 text-xs font-medium text-red-900">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{credError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={credBusy}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                {credBusy && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                <span>{credBusy ? 'Verifying...' : 'Sign In as Operations Manager'}</span>
              </button>
              <p className="text-[11px] text-slate-500 text-center">
                Credentials are verified securely on the server via environment secrets.
              </p>
            </form>
          )}
        </div>
      </div>
    );
  }

  // 3. Signed in with Google, NOT yet authorized -> Clean "Verify Authorized Email" One-Time Access Code Gate
  if (!opsEmail && !hasCredentialSession) {
    return (
      <div className="max-w-lg mx-auto">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 space-y-5">
          <div className="space-y-1 border-b border-slate-100 pb-4">
            <div className="text-xs font-medium text-amber-700 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>Revfin RSA · Email Authorization Required</span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              Verify Authorized Email
            </h1>
            <p className="text-xs text-slate-500">
              Your Google account is signed in, but not yet authorized for Operations Manager access. Enter a one-time access code provided by the Primary Owner.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-0.5 text-xs">
            <div className="text-slate-500">Signed in Google Email</div>
            <div className="font-mono font-bold text-slate-900 break-all">
              {firebaseUser?.email}
            </div>
          </div>

          <form onSubmit={(e) => void handleSubmitInviteCode(e)} className="space-y-4">
            <div>
              <label
                htmlFor="one-time-access-code"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                One-Time Access Code <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="one-time-access-code"
                  type="text"
                  required
                  autoComplete="off"
                  maxLength={32}
                  value={inviteCodeInput}
                  onChange={(e) => {
                    setInviteCodeInput(e.target.value);
                    setInviteError(null);
                  }}
                  placeholder="Enter one-time access code"
                  className="w-full min-h-[48px] pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5">
                Each invite code works once and expires permanently immediately after verification.
              </p>
            </div>

            {inviteError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2.5 text-xs font-medium text-red-900">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{inviteError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={verifyingCode || !inviteCodeInput.trim()}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              {verifyingCode ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 shrink-0" />
              )}
              <span>{verifyingCode ? 'Verifying Code...' : 'Verify & Authorize Email'}</span>
            </button>
          </form>

          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => void onOpsLogout()}
              className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out / Switch Google Account</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleCreateFieldManager = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = fmMobile.replace(/\D/g, '').slice(0, 10);
    if (!fmName.trim() || digits.length !== 10) return;

    onAddFieldManager({
      name: fmName.trim(),
      mobile: digits,
      zone: fmZone,
      password: fmPasswordMode === 'INITIAL' ? fmInitialPassword || undefined : undefined,
      requireFirstTimeSetup: fmPasswordMode === 'FIRST_TIME' || !fmInitialPassword.trim(),
    });

    setTeamActionToast(`Added On-Field Manager ${fmName.trim()} (${digits}) for ${fmZone}.`);
    setFmName('');
    setFmMobile('');
    setFmInitialPassword('');
    setShowAddFmForm(false);
  };

  const handleCreateTechnician = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = techMobile.replace(/\D/g, '').slice(0, 10);
    if (!techName.trim() || digits.length !== 10) return;

    onAddTechnician({
      name: techName.trim(),
      mobile: digits,
      zone: techZone,
      password: techPasswordMode === 'INITIAL' ? techInitialPassword || undefined : undefined,
      requireFirstTimeSetup: techPasswordMode === 'FIRST_TIME' || !techInitialPassword.trim(),
    });

    setTeamActionToast(`Added Technician ${techName.trim()} (${digits}) for ${techZone}.`);
    setTechName('');
    setTechMobile('');
    setTechInitialPassword('');
    setShowAddTechForm(false);
  };

  const handleCreateTeamLead = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = tlMobile.replace(/\D/g, '').slice(0, 10);
    const cleanId =
      tlIdInput.trim().toUpperCase() || `TL-0${dataset.teamLeads.length + 1}`;
    if (!tlName.trim() || digits.length !== 10 || !tlPasswordInput.trim()) return;

    const result = onAddTeamLead({
      id: cleanId,
      name: tlName.trim(),
      mobile: digits,
      zone: tlZone,
      password: tlPasswordInput.trim(),
    });

    setTeamActionToast(result.message);
    if (result.ok) {
      setTlName('');
      setTlMobile('');
      setTlIdInput('');
      setTlPasswordInput('');
      setShowAddTlForm(false);
    }
  };

  const handleCreateZone = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newZoneName.trim();
    if (!clean) return;
    const res = onAddZone(clean);
    setOverrideNotice(res.message);
    if (res.ok) {
      setNewZoneName('');
    }
  };

  const handleUpdateSecurityPin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = pinDraft.trim();
    if (cleanPin.length !== 5) {
      setTeamActionToast('Security PIN must be exactly 5 characters.');
      return;
    }
    setSecurityPin(cleanPin);
    setTeamActionToast(`5-Character Security PIN updated to "${cleanPin}".`);
  };

  const handleRequestRemoveAuthorizedEmail = (record: AuthorizedEmailRecord) => {
    setPendingRemovalTarget({
      role: 'AUTHORIZED_EMAIL',
      id: record.uid,
      name: record.displayName || record.email,
      mobile: record.email,
      zone: 'Ops Access',
    });
    setEnteredRemovalPin('');
    setRemovalPinError(null);
  };

  const handleConfirmRemoval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingRemovalTarget) return;

    if (enteredRemovalPin !== securityPin) {
      setRemovalPinError('Incorrect 5-character Security PIN. Please try again.');
      return;
    }

    setRemovingBusy(true);
    try {
      if (pendingRemovalTarget.role === 'AUTHORIZED_EMAIL') {
        await removeAuthorizedEmail(pendingRemovalTarget.id);
        setSecurityRefreshSignal((n) => n + 1);
        setTeamActionToast(`Revoked Ops access for ${pendingRemovalTarget.mobile}.`);
      } else if (pendingRemovalTarget.role === 'FIELD_MANAGER') {
        onRemoveFieldManager(pendingRemovalTarget.id);
        setTeamActionToast(
          `Removed On-Field Manager ${pendingRemovalTarget.name} (${pendingRemovalTarget.mobile}).`
        );
      } else if (pendingRemovalTarget.role === 'TEAM_LEAD') {
        onRemoveTeamLead(pendingRemovalTarget.id);
        setTeamActionToast(
          `Removed Team Lead (TL) ${pendingRemovalTarget.name} (${pendingRemovalTarget.mobile}).`
        );
      } else {
        onRemoveTechnician(pendingRemovalTarget.id);
        setTeamActionToast(
          `Removed Technician ${pendingRemovalTarget.name} (${pendingRemovalTarget.mobile}).`
        );
      }

      setPendingRemovalTarget(null);
      setEnteredRemovalPin('');
      setRemovalPinError(null);
    } finally {
      setRemovingBusy(false);
    }
  };

  const handleRequestTransferOwnership = (
    newOwnerEmail: string,
    authorizedEmails: AuthorizedEmailRecord[]
  ) => {
    setPendingTransferTarget({ newOwnerEmail, authorizedEmails });
    setEnteredTransferPin('');
    setTransferPinError(null);
  };

  const handleConfirmTransferOwnership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingTransferTarget || !firebaseUser || !opsEmail) return;

    if (enteredTransferPin !== securityPin) {
      setTransferPinError('Incorrect 5-character Security PIN. Transfer cancelled.');
      return;
    }

    setTransferBusy(true);
    setTransferPinError(null);
    try {
      const result = await transferPrimaryOwnership({
        currentOwnerUid: firebaseUser.uid,
        currentOwnerEmail: opsEmail,
        newOwnerEmail: pendingTransferTarget.newOwnerEmail,
        existingAuthorizedEmails: pendingTransferTarget.authorizedEmails,
      });

      if (!result.ok) {
        setTransferPinError(result.message);
        return;
      }

      setPendingTransferTarget(null);
      setEnteredTransferPin('');
      setTransferPinError(null);
      setActiveSection(null);
      setOverrideNotice(result.message);
      await onOwnershipTransferred();
    } finally {
      setTransferBusy(false);
    }
  };

  const liveTickets = dataset.tickets.filter(
    (t) => t.status !== 'COMPLETED' && t.status !== 'BATTERY_SWAP_DISPATCHED'
  );
  const completedTickets = dataset.tickets.filter(
    (t) => t.status === 'COMPLETED' || t.status === 'BATTERY_SWAP_DISPATCHED'
  );
  const filteredLiveTickets =
    zoneFilter === 'ALL' ? liveTickets : liveTickets.filter((t) => t.zone === zoneFilter);

  const totalTeamCount =
    dataset.fieldManagers.length + dataset.teamLeads.length + dataset.technicians.length;

  const totalCollectedRupees = dataset.tickets
    .filter((t) => t.status === 'COMPLETED' || Boolean(t.paymentCollectedAt))
    .reduce((sum, t) => sum + (t.repairChargeAmount || 0), 0);

  const under199AuditTickets = dataset.tickets.filter(
    (t) => Boolean(t.below199Reason) || Boolean(t.zeroChargeReason)
  );

  const opsActorName = opsEmail || managerSession?.username || 'Operations Manager';
  const pendingApprovalsCount = dailySessions.filter(
    (s) => s.status === 'PENDING_ONLINE_APPROVAL' || s.status === 'PENDING_OFFLINE_APPROVAL'
  ).length;
  const activeShortagesCount = pendingShortages.filter((s) => s.status === 'pending').length;

  const sectionTitleMap: Record<OpsSection, string> = {
    LIVE_TICKETS: `Live Tickets (${liveTickets.length})`,
    COMPLETED: `Completed Tickets (${completedTickets.length})`,
    TEAM: `Team Directory (${totalTeamCount})`,
    ZONES: `Route Zones (${dataset.zones.length})`,
    BILLING: 'Billing & Audit',
    TL_DESK: 'Team Lead (TL) Desk',
    APPROVALS: `Approval Inbox (${pendingApprovalsCount})`,
    SHORTAGES: `Pending Shortages (${activeShortagesCount})`,
    CATALOG: `Tools & Parts (${masterTools.length + masterParts.length})`,
    SECURITY_ACCESS: 'Security & Access',
  };

  return (
    <div className="space-y-4">
      {/* Compact Ops Command Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span className="font-semibold text-indigo-600">
              {isPrimaryOwner ? 'Primary Owner' : 'Operations Manager'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono truncate max-w-[190px] sm:max-w-xs">
              {opsActorName}
            </span>
          </div>
          <h1 className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 truncate">
            Revfin RSA Control Panel
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenGovernanceModal}
            className="px-3 py-2 min-h-[40px] rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Terms</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void (async () => {
                if (hasCredentialSession) {
                  await onManagerCredentialLogout();
                }
                if (firebaseUser) {
                  await onOpsLogout();
                }
              })();
            }}
            className="px-3 py-2 min-h-[40px] rounded-lg text-xs font-semibold text-slate-700 hover:text-slate-900 border border-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {!isCloudReady && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>Connect Google Sync to enable real-time Firestore approvals, inventory, and team persistence.</span>
          </div>
          <button
            type="button"
            onClick={() => void handleRealGoogleLogin()}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap shrink-0"
          >
            Connect Google Sync
          </button>
        </div>
      )}

      {overrideNotice && (
        <div className="p-3.5 rounded-xl bg-slate-900 text-white text-xs font-medium flex items-center justify-between gap-3">
          <span>{overrideNotice}</span>
          <button
            type="button"
            onClick={() => setOverrideNotice(null)}
            className="px-2.5 py-1 rounded-md bg-slate-800 text-slate-200 hover:text-white shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {/* CLICK-TO-VIEW SUMMARY GRID DASHBOARD (shown when no section is open) */}
      {activeSection === null ? (
        <div className="space-y-4">
          <div className="px-1 flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">
              Tap any card below to open that workspace
            </p>
            <span className="text-[11px] font-mono text-slate-500 tabular-nums">
              {dataset.tickets.length} total tickets
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            {/* Card 1: Live Tickets */}
            <button
              type="button"
              onClick={() => setActiveSection('LIVE_TICKETS')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                  <Activity className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {liveTickets.length}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">Live Tickets</div>
                <div className="text-[11px] text-slate-500 truncate">
                  Dispatch &amp; override
                </div>
              </div>
            </button>

            {/* Card 2: Team */}
            <button
              type="button"
              onClick={() => setActiveSection('TEAM')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {totalTeamCount}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">Team</div>
                <div className="text-[11px] text-slate-500 truncate">
                  {dataset.technicians.length} Tech · {dataset.fieldManagers.length} Mgr · {dataset.teamLeads.length} TL
                </div>
              </div>
            </button>

            {/* Card 3: Zones */}
            <button
              type="button"
              onClick={() => setActiveSection('ZONES')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                  <MapPin className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {dataset.zones.length}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">Zones</div>
                <div className="text-[11px] text-slate-500 truncate">
                  Add &amp; manage routes
                </div>
              </div>
            </button>

            {/* Card 4: Billing */}
            <button
              type="button"
              onClick={() => setActiveSection('BILLING')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <IndianRupee className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  ₹{totalCollectedRupees}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">Billing</div>
                <div className="text-[11px] text-slate-500 truncate">
                  {under199AuditTickets.length} audit logs
                </div>
              </div>
            </button>

            {/* Card 5: Completed */}
            <button
              type="button"
              onClick={() => setActiveSection('COMPLETED')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                  <CheckCheck className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {completedTickets.length}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">Completed</div>
                <div className="text-[11px] text-slate-500 truncate">
                  Closed &amp; swap history
                </div>
              </div>
            </button>

            {/* Card 6: TL Desk */}
            <button
              type="button"
              onClick={() => setActiveSection('TL_DESK')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-9 h-9 rounded-xl bg-violet-50 text-violet-700 flex items-center justify-center">
                  <UserCheck className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {dataset.teamLeads.length}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">TL Desk</div>
                <div className="text-[11px] text-slate-500 truncate">
                  TL login &amp; alerts
                </div>
              </div>
            </button>

            {/* Card 7: Shared Approval Inbox */}
            <button
              type="button"
              onClick={() => setActiveSection('APPROVALS')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                  <ClipboardCheck className="w-4 h-4" />
                </span>
                {pendingApprovalsCount > 0 ? (
                  <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-amber-500 text-white font-mono text-[11px] font-bold flex items-center justify-center tabular-nums">
                    {pendingApprovalsCount}
                  </span>
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                )}
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {pendingApprovalsCount}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">Approval Inbox</div>
                <div className="text-[11px] text-slate-500 truncate">
                  Shift Go Online / Offline
                </div>
              </div>
            </button>

            {/* Card 8: Shared Pending Shortages */}
            <button
              type="button"
              onClick={() => setActiveSection('SHORTAGES')}
              className="text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-9 h-9 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
                  <ShieldAlert className="w-4 h-4" />
                </span>
                {activeShortagesCount > 0 ? (
                  <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-rose-600 text-white font-mono text-[11px] font-bold flex items-center justify-center tabular-nums">
                    {activeShortagesCount}
                  </span>
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                )}
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {activeShortagesCount}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">Pending Shortages</div>
                <div className="text-[11px] text-slate-500 truncate">
                  Permanent until resolved
                </div>
              </div>
            </button>

            {/* Card 9: Master Tools & Spare Parts Catalog */}
            <button
              type="button"
              onClick={() => setActiveSection('CATALOG')}
              className="col-span-2 lg:col-span-1 text-left bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-200 rounded-2xl p-4 space-y-2.5 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
                  <Package className="w-4 h-4" />
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {masterTools.length + masterParts.length}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">Tools &amp; Parts</div>
                <div className="text-[11px] text-slate-500 truncate">
                  {masterTools.length} tools · {masterParts.length} parts
                </div>
              </div>
            </button>

            {/* Card 10 (PRIMARY OWNER ONLY): Security & Access */}
            {isPrimaryOwner && firebaseUser && opsEmail && (
              <button
                type="button"
                onClick={() => setActiveSection('SECURITY_ACCESS')}
                className="col-span-2 lg:col-span-3 text-left bg-slate-900 hover:bg-slate-800 active:scale-[0.99] border border-slate-900 rounded-2xl p-4 flex items-center justify-between gap-3 transition-all text-white"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      Security &amp; Access (Owner Only)
                    </div>
                    <div className="text-xs text-slate-300 truncate">
                      Authorized Google emails · Active &amp; Used one-time invite codes
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
              </button>
            )}
          </div>
        </div>
      ) : (
        /* SELECTED SECTION VIEW ONLY (with clean Back button) */
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2.5">
            <button
              type="button"
              onClick={() => setActiveSection(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Dashboard</span>
            </button>
            <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
              {sectionTitleMap[activeSection]}
            </div>
          </div>

          {teamActionToast && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 text-xs font-medium text-emerald-950">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="break-words">{teamActionToast}</span>
              </div>
              <button
                type="button"
                onClick={() => setTeamActionToast(null)}
                className="text-emerald-800 underline shrink-0"
              >
                OK
              </button>
            </div>
          )}

          {/* OWNER-ONLY SECTION: SECURITY & ACCESS */}
          {activeSection === 'SECURITY_ACCESS' && isPrimaryOwner && firebaseUser && opsEmail && (
            <SecurityAccessPanel
              ownerUid={firebaseUser.uid}
              ownerEmail={opsEmail}
              refreshSignal={securityRefreshSignal}
              onRequestRemoveEmail={handleRequestRemoveAuthorizedEmail}
              onRequestTransferOwnership={handleRequestTransferOwnership}
            />
          )}

          {/* SECTION 1: LIVE TICKETS */}
          {activeSection === 'LIVE_TICKETS' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoneFilter('ALL')}
                  className={`px-3 py-2 min-h-[36px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    zoneFilter === 'ALL'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  All Zones ({liveTickets.length})
                </button>
                {dataset.zones.map((zone) => (
                  <button
                    key={zone}
                    type="button"
                    onClick={() => setZoneFilter(zone)}
                    className={`px-3 py-2 min-h-[36px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      zoneFilter === zone
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {zone}
                  </button>
                ))}
              </div>

              <AccordionPanel
                title="Technician Queue Load"
                countLabel={`${dataset.technicians.length} techs`}
                isOpen={openPanels.techLoad}
                onToggle={() => togglePanel('techLoad')}
              >
                {dataset.technicians.length === 0 ? (
                  <div className="py-5 text-center space-y-2">
                    <p className="text-xs text-slate-500">
                      No technicians added yet — open Team and click + Add Technician.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSection('TEAM');
                        setOpenPanels((p) => ({ ...p, teamTechs: true }));
                        setShowAddTechForm(true);
                      }}
                      className="px-3.5 py-2 min-h-[38px] rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Technician</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {dataset.technicians.map((tech) => {
                      const activeCount = getTechActiveCount(tech.id);
                      return (
                        <div
                          key={tech.id}
                          className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-slate-900 truncate">{tech.name}</span>
                            <span
                              className={`font-mono font-bold tabular-nums shrink-0 ${
                                activeCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                              }`}
                            >
                              {activeCount} Active
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {tech.zone} · <span className="font-mono">{tech.mobile}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </AccordionPanel>

              <AccordionPanel
                title="Open Breakdown Tickets"
                subtitle="Tap any ticket to expand details & assign technician"
                countLabel={`${filteredLiveTickets.length}`}
                isOpen={openPanels.liveTickets}
                onToggle={() => togglePanel('liveTickets')}
              >
                {filteredLiveTickets.length === 0 ? (
                  <div className="py-10 text-center space-y-1">
                    <div className="text-sm font-semibold text-slate-900">
                      No open tickets {zoneFilter !== 'ALL' ? `in ${zoneFilter}` : 'yet'}
                    </div>
                    <p className="text-xs text-slate-500">
                      New SOS requests from <span className="font-mono">/rider</span>, Field Manager, or TL Desk sync automatically every 5 seconds.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredLiveTickets.map((ticket) => (
                      <TicketAccordionCard
                        key={ticket.id}
                        ticket={ticket}
                        isExpanded={Boolean(expandedTickets[ticket.id])}
                        onToggle={() => toggleTicket(ticket.id)}
                        statusClassName={getTicketStatusColor(ticket)}
                      >
                        <div className="space-y-3 text-xs">
                          <div className="space-y-1">
                            <div className="text-sm font-semibold text-slate-900">
                              {ticket.issueSummary}
                            </div>
                            <div className="text-slate-600">
                              Rider: <strong className="text-slate-900">{ticket.riderName}</strong> (
                              <span className="font-mono">{ticket.riderMobile}</span>)
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              Bike: {ticket.bikeId} · Battery: {ticket.batterySerialId} · Allotment:{' '}
                              {ticket.vehicleAllotmentDays}d · Fee: ₹{ticket.repairChargeAmount}
                            </div>
                            <div className="text-[11px] text-slate-500 break-words">
                              Location: {ticket.gpsLocation.address}
                            </div>
                          </div>

                          <div className="space-y-1.5 pt-1">
                            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                              <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
                              <span>Manual Technician Assignment</span>
                            </label>
                            {ist.isAfterTicketCutoff && (
                              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-900 flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                <span>{ist.ticketCutoffMessage}</span>
                              </div>
                            )}
                            {dataset.technicians.length === 0 ? (
                              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                                No technicians added yet — go to Team → + Add Technician first.
                              </div>
                            ) : (
                              <select
                                value={ticket.assignedTechId || ''}
                                onChange={(e) => {
                                  if (!e.target.value) return;
                                  const res = onManualOverrideAssign(ticket.id, e.target.value);
                                  setOverrideNotice(res.message);
                                }}
                                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-900"
                              >
                                <option value="">
                                  {ticket.assignedTechName
                                    ? `Assigned: ${ticket.assignedTechName} (Change...)`
                                    : 'Unassigned — Select Technician'}
                                </option>
                                {dataset.technicians.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name} ({t.zone}) · {getTechActiveCount(t.id)} Active
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>

                          <WhatsAppDispatchPanel ticket={ticket} compact />
                        </div>
                      </TicketAccordionCard>
                    ))}
                  </div>
                )}
              </AccordionPanel>
            </div>
          )}

          {/* SECTION 2: COMPLETED TICKETS */}
          {activeSection === 'COMPLETED' && (
            <AccordionPanel
              title="Completed & Swapped Tickets"
              countLabel={`${completedTickets.length}`}
              isOpen={openPanels.completedTickets}
              onToggle={() => togglePanel('completedTickets')}
            >
              {completedTickets.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No completed tickets yet. Closed repairs and battery swaps will appear here.
                </div>
              ) : (
                <div className="space-y-3">
                  {completedTickets.map((ticket) => (
                    <TicketAccordionCard
                      key={ticket.id}
                      ticket={ticket}
                      isExpanded={Boolean(expandedTickets[ticket.id])}
                      onToggle={() => toggleTicket(ticket.id)}
                      statusClassName="text-emerald-700"
                    >
                      <div className="space-y-2 text-xs text-slate-600">
                        <div className="font-semibold text-slate-900">{ticket.issueSummary}</div>
                        <div>
                          Rider: <strong className="text-slate-900">{ticket.riderName}</strong> (
                          <span className="font-mono">{ticket.riderMobile}</span>) · Bike:{' '}
                          <span className="font-mono">{ticket.bikeId}</span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          Fee: ₹{ticket.repairChargeAmount} · Closed by:{' '}
                          {ticket.assignedTechName || ticket.verifiedByFieldManagerName || 'Team'}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
                          <span>
                            Rider→Tech:{' '}
                            {ticket.riderToTechRating
                              ? `★ ${ticket.riderToTechRating.stars}/5`
                              : '—'}
                          </span>
                          <span>
                            Tech→Rider:{' '}
                            {ticket.techToRiderRating
                              ? `★ ${ticket.techToRiderRating.stars}/5`
                              : '—'}
                          </span>
                        </div>
                      </div>
                    </TicketAccordionCard>
                  ))}
                </div>
              )}
            </AccordionPanel>
          )}

          {/* SECTION 3: TEAM DIRECTORY */}
          {activeSection === 'TEAM' && (
            <div className="space-y-3.5">
              {/* Technicians Accordion */}
              <AccordionPanel
                title="Field Technicians (/tech)"
                subtitle="Route-matched dispatch & sequential queue"
                countLabel={`${dataset.technicians.length}`}
                isOpen={openPanels.teamTechs}
                onToggle={() => togglePanel('teamTechs')}
              >
                <div className="space-y-3.5">
                  <button
                    type="button"
                    onClick={() => setShowAddTechForm((v) => !v)}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{showAddTechForm ? 'Close Form' : '+ Add Technician'}</span>
                  </button>

                  {showAddTechForm && (
                    <form
                      onSubmit={handleCreateTechnician}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          required
                          value={techName}
                          onChange={(e) => setTechName(e.target.value)}
                          placeholder="Technician Full Name *"
                          className="min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                        />
                        <input
                          type="tel"
                          inputMode="numeric"
                          required
                          maxLength={10}
                          value={techMobile}
                          onChange={(e) =>
                            setTechMobile(e.target.value.replace(/\D/g, '').slice(0, 10))
                          }
                          placeholder="10-Digit Mobile *"
                          className="min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono text-slate-900"
                        />
                        <select
                          value={techZone}
                          onChange={(e) => setTechZone(e.target.value as RouteZone)}
                          className="min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                        >
                          {dataset.zones.map((z) => (
                            <option key={z} value={z}>
                              {z}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                          <input
                            type="radio"
                            checked={techPasswordMode === 'FIRST_TIME'}
                            onChange={() => setTechPasswordMode('FIRST_TIME')}
                          />
                          <span>First-Time Setup</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                          <input
                            type="radio"
                            checked={techPasswordMode === 'INITIAL'}
                            onChange={() => setTechPasswordMode('INITIAL')}
                          />
                          <span>Set Initial Password</span>
                        </label>
                      </div>

                      {techPasswordMode === 'INITIAL' && (
                        <input
                          type="text"
                          required
                          value={techInitialPassword}
                          onChange={(e) => setTechInitialPassword(e.target.value)}
                          placeholder="Enter initial password"
                          className="w-full min-h-[42px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono"
                        />
                      )}

                      <button
                        type="submit"
                        className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
                      >
                        Save Field Technician
                      </button>
                    </form>
                  )}

                  {dataset.technicians.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      No technicians added yet — click <strong className="text-slate-800">+ Add Technician</strong> above.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {dataset.technicians.map((tech) => (
                        <div
                          key={tech.id}
                          className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="font-bold text-slate-900 flex items-center gap-1.5 truncate">
                              <span className="truncate">{tech.name}</span>
                              <span className="font-mono text-amber-600 inline-flex items-center gap-0.5 shrink-0">
                                <Star className="w-3 h-3 fill-current" />
                                {tech.ratingAvg.toFixed(1)}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-slate-500 text-[11px]">
                              <span className="font-mono">{tech.mobile}</span>
                              <span>·</span>
                              <span>{tech.zone}</span>
                              <span>·</span>
                              <span className="font-mono font-semibold text-slate-700">
                                {getTechActiveCount(tech.id)} Active
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onResetTechnicianPassword(tech.id);
                                setTeamActionToast(
                                  `Password reset for ${tech.name}. Next login requires First-Time Setup.`
                                );
                              }}
                              className="px-3 py-2 min-h-[38px] rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-800 font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Reset</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPendingRemovalTarget({
                                  role: 'TECHNICIAN',
                                  id: tech.id,
                                  name: tech.name,
                                  mobile: tech.mobile,
                                  zone: tech.zone,
                                });
                                setEnteredRemovalPin('');
                                setRemovalPinError(null);
                              }}
                              className="px-3 py-2 min-h-[38px] rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </AccordionPanel>

              {/* On-Field Managers Accordion */}
              <AccordionPanel
                title="On-Field Managers (/field)"
                subtitle="Battery Serial ID triage & zone dispatch"
                countLabel={`${dataset.fieldManagers.length}`}
                isOpen={openPanels.teamManagers}
                onToggle={() => togglePanel('teamManagers')}
              >
                <div className="space-y-3.5">
                  <button
                    type="button"
                    onClick={() => setShowAddFmForm((v) => !v)}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{showAddFmForm ? 'Close Form' : '+ Add Manager'}</span>
                  </button>

                  {showAddFmForm && (
                    <form
                      onSubmit={handleCreateFieldManager}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          required
                          value={fmName}
                          onChange={(e) => setFmName(e.target.value)}
                          placeholder="Manager Full Name *"
                          className="min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                        />
                        <input
                          type="tel"
                          inputMode="numeric"
                          required
                          maxLength={10}
                          value={fmMobile}
                          onChange={(e) =>
                            setFmMobile(e.target.value.replace(/\D/g, '').slice(0, 10))
                          }
                          placeholder="10-Digit Mobile *"
                          className="min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono text-slate-900"
                        />
                        <select
                          value={fmZone}
                          onChange={(e) => setFmZone(e.target.value as RouteZone)}
                          className="min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                        >
                          {dataset.zones.map((z) => (
                            <option key={z} value={z}>
                              {z}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                          <input
                            type="radio"
                            checked={fmPasswordMode === 'FIRST_TIME'}
                            onChange={() => setFmPasswordMode('FIRST_TIME')}
                          />
                          <span>First-Time Setup</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                          <input
                            type="radio"
                            checked={fmPasswordMode === 'INITIAL'}
                            onChange={() => setFmPasswordMode('INITIAL')}
                          />
                          <span>Set Initial Password</span>
                        </label>
                      </div>

                      {fmPasswordMode === 'INITIAL' && (
                        <input
                          type="text"
                          required
                          value={fmInitialPassword}
                          onChange={(e) => setFmInitialPassword(e.target.value)}
                          placeholder="Enter initial password"
                          className="w-full min-h-[42px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono"
                        />
                      )}

                      <button
                        type="submit"
                        className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
                      >
                        Save On-Field Manager
                      </button>
                    </form>
                  )}

                  {dataset.fieldManagers.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      No On-Field Managers added yet — click <strong className="text-slate-800">+ Add Manager</strong> above.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {dataset.fieldManagers.map((fm) => (
                        <div
                          key={fm.id}
                          className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="font-bold text-slate-900 truncate">
                              {fm.name}{' '}
                              <span className="font-normal text-slate-500">· {fm.zone}</span>
                            </div>
                            <div className="flex items-center gap-2 text-slate-500 font-mono text-[11px]">
                              <span>{fm.mobile}</span>
                              <span>·</span>
                              <span
                                className={
                                  fm.requireFirstTimeSetup
                                    ? 'text-amber-700 font-sans font-medium'
                                    : 'text-emerald-700 font-sans font-medium'
                                }
                              >
                                {fm.requireFirstTimeSetup ? 'Setup Pending' : 'Active'}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onResetFieldManagerPassword(fm.id);
                                setTeamActionToast(
                                  `Reset password for ${fm.name}. Next login requires First-Time Setup.`
                                );
                              }}
                              className="px-3 py-2 min-h-[38px] rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-800 font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Reset</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPendingRemovalTarget({
                                  role: 'FIELD_MANAGER',
                                  id: fm.id,
                                  name: fm.name,
                                  mobile: fm.mobile,
                                  zone: fm.zone,
                                });
                                setEnteredRemovalPin('');
                                setRemovalPinError(null);
                              }}
                              className="px-3 py-2 min-h-[38px] rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </AccordionPanel>

              {/* Team Leads Accordion */}
              <AccordionPanel
                title="Team Leads (TL)"
                subtitle="Raise rider tickets & send WhatsApp approvals"
                countLabel={`${dataset.teamLeads.length}`}
                isOpen={openPanels.teamTls}
                onToggle={() => togglePanel('teamTls')}
              >
                <div className="space-y-3.5">
                  <button
                    type="button"
                    onClick={() => setShowAddTlForm((v) => !v)}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{showAddTlForm ? 'Close Form' : '+ Add TL (Team Lead)'}</span>
                  </button>

                  {showAddTlForm && (
                    <form
                      onSubmit={handleCreateTeamLead}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                        <input
                          type="text"
                          required
                          value={tlName}
                          onChange={(e) => setTlName(e.target.value)}
                          placeholder="TL Full Name *"
                          className="min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                        />
                        <input
                          type="tel"
                          inputMode="numeric"
                          required
                          maxLength={10}
                          value={tlMobile}
                          onChange={(e) =>
                            setTlMobile(e.target.value.replace(/\D/g, '').slice(0, 10))
                          }
                          placeholder="10-Digit Mobile *"
                          className="min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono text-slate-900"
                        />
                        <input
                          type="text"
                          required
                          value={tlIdInput}
                          onChange={(e) => setTlIdInput(e.target.value.toUpperCase())}
                          placeholder={`TL ID (e.g. TL-0${dataset.teamLeads.length + 1})`}
                          className="min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono uppercase text-slate-900"
                        />
                        <select
                          value={tlZone}
                          onChange={(e) => setTlZone(e.target.value as RouteZone)}
                          className="min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                        >
                          {dataset.zones.map((z) => (
                            <option key={z} value={z}>
                              {z}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          required
                          value={tlPasswordInput}
                          onChange={(e) => setTlPasswordInput(e.target.value)}
                          placeholder="TL Password *"
                          className="min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono text-slate-900"
                        />
                      </div>

                      <button
                        type="submit"
                        className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
                      >
                        Save Team Lead (TL)
                      </button>
                    </form>
                  )}

                  {dataset.teamLeads.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      No Team Leads added yet — click <strong className="text-slate-800">+ Add TL (Team Lead)</strong> above.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {dataset.teamLeads.map((tl) => (
                        <div
                          key={tl.id}
                          className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="font-bold text-slate-900 flex items-center gap-2 truncate">
                              <span className="font-mono text-indigo-700 shrink-0">{tl.id}</span>
                              <span className="truncate">{tl.name}</span>
                              <span className="font-normal text-slate-500">· {tl.zone}</span>
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {tl.mobile} · Password Active
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setPendingRemovalTarget({
                                role: 'TEAM_LEAD',
                                id: tl.id,
                                name: `${tl.name} (${tl.id})`,
                                mobile: tl.mobile,
                                zone: tl.zone,
                              });
                              setEnteredRemovalPin('');
                              setRemovalPinError(null);
                            }}
                            className="w-full sm:w-auto px-3 py-2 min-h-[38px] rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold inline-flex items-center justify-center gap-1 transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </AccordionPanel>

              {/* 5-Digit Security PIN Accordion */}
              <AccordionPanel
                title="Removal Security PIN Lock"
                subtitle="5-character PIN required before removing staff or emails"
                isOpen={openPanels.teamPin}
                onToggle={() => togglePanel('teamPin')}
              >
                <form
                  onSubmit={handleUpdateSecurityPin}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
                >
                  <div className="relative flex-1">
                    <Lock className="w-4 h-4 text-red-600 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      maxLength={5}
                      value={pinDraft}
                      onChange={(e) => setPinDraft(e.target.value.slice(0, 5))}
                      placeholder="5-character PIN"
                      className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono font-bold tracking-widest text-slate-900"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    Update 5-Digit PIN
                  </button>
                </form>
              </AccordionPanel>
            </div>
          )}

          {/* SECTION 4: ZONES */}
          {activeSection === 'ZONES' && (
            <AccordionPanel
              title="Active Route Zones"
              subtitle="Add new operating zones for riders & technicians"
              countLabel={`${dataset.zones.length}`}
              isOpen={openPanels.zonesList}
              onToggle={() => togglePanel('zonesList')}
            >
              <div className="space-y-4">
                <form
                  onSubmit={handleCreateZone}
                  className="flex flex-col sm:flex-row gap-2.5"
                >
                  <input
                    type="text"
                    required
                    value={newZoneName}
                    onChange={(e) => setNewZoneName(e.target.value)}
                    placeholder="Enter new zone / route name (e.g. Sohna Road)"
                    className="flex-1 min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Zone</span>
                  </button>
                </form>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {dataset.zones.map((zone) => {
                    const zoneOpen = liveTickets.filter((t) => t.zone === zone).length;
                    const zoneTechs = dataset.technicians.filter((t) => t.zone === zone).length;
                    return (
                      <button
                        key={zone}
                        type="button"
                        onClick={() => {
                          setZoneFilter(zone);
                          setActiveSection('LIVE_TICKETS');
                        }}
                        className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-100 text-left flex items-center justify-between gap-2 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">{zone}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                            {zoneOpen} open · {zoneTechs} tech
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </AccordionPanel>
          )}

          {/* SECTION 5: BILLING & AUDITS */}
          {activeSection === 'BILLING' && (
            <div className="space-y-3.5">
              <AccordionPanel
                title="Billing Overview"
                isOpen={openPanels.billingSummary}
                onToggle={() => togglePanel('billingSummary')}
              >
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                    <div className="text-emerald-800">Collected UPI</div>
                    <div className="text-lg font-bold font-mono text-emerald-950 mt-0.5 tabular-nums">
                      ₹{totalCollectedRupees}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                    <div className="text-rose-800">&lt;₹199 / ₹0 Audits</div>
                    <div className="text-lg font-bold font-mono text-rose-950 mt-0.5 tabular-nums">
                      {under199AuditTickets.length}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1 p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-600">UPI Handle</div>
                    <div className="text-xs font-bold font-mono text-slate-900 mt-1 truncate">
                      revfin.rsa@hdfcbank
                    </div>
                  </div>
                </div>
              </AccordionPanel>

              <AccordionPanel
                title="Ticket Billing & Audit Log"
                countLabel={`${dataset.tickets.length}`}
                isOpen={openPanels.billingTickets}
                onToggle={() => togglePanel('billingTickets')}
              >
                {dataset.tickets.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    No billing records yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {dataset.tickets.map((ticket) => (
                      <TicketAccordionCard
                        key={ticket.id}
                        ticket={ticket}
                        isExpanded={Boolean(expandedTickets[`bill-${ticket.id}`])}
                        onToggle={() => toggleTicket(`bill-${ticket.id}`)}
                        statusText={`₹${ticket.repairChargeAmount}`}
                        statusClassName={
                          ticket.repairChargeAmount < 199 ? 'text-rose-700' : 'text-emerald-700'
                        }
                      >
                        <div className="space-y-2 text-xs text-slate-600">
                          <div className="font-mono text-[11px]">
                            Allotment: {ticket.vehicleAllotmentDays} days · Charge: ₹
                            {ticket.repairChargeAmount}
                          </div>
                          {ticket.upiTransactionRef && (
                            <div className="font-mono text-[11px] text-emerald-700 break-all">
                              UPI Ref: {ticket.upiTransactionRef}
                            </div>
                          )}
                          {ticket.zeroChargeReason && (
                            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-950">
                              <strong>₹0 Reason:</strong> {ticket.zeroChargeReason}
                            </div>
                          )}
                          {ticket.below199Reason && (
                            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-950">
                              <strong>&lt;₹199 Audit Reason:</strong> {ticket.below199Reason}
                            </div>
                          )}
                        </div>
                      </TicketAccordionCard>
                    ))}
                  </div>
                )}
              </AccordionPanel>
            </div>
          )}

          {/* SECTION 6: TL DESK */}
          {activeSection === 'TL_DESK' && (
            <TLPanel
              dataset={dataset}
              loggedInTlId={loggedInTlId}
              onLoginTl={onLoginTl}
              onLogoutTl={onLogoutTl}
              onCreateTicketAsTl={onCreateTicketAsTl}
              onTlTicketDecision={onTlTicketDecision}
            />
          )}

          {/* SECTION 7: SHARED APPROVAL INBOX (OR LOGIC) */}
          {activeSection === 'APPROVALS' && (
            <ApprovalInboxPanel
              sessions={dailySessions}
              pendingShortages={pendingShortages}
              managerName={opsActorName}
              managerRole="Operations Manager"
              isCloudReady={isCloudReady}
            />
          )}

          {/* SECTION 8: SHARED PENDING SHORTAGES */}
          {activeSection === 'SHORTAGES' && (
            <PendingShortagesPanel
              shortages={pendingShortages}
              managerName={opsActorName}
              isCloudReady={isCloudReady}
            />
          )}

          {/* SECTION 9: MASTER TOOLS & PARTS CATALOG */}
          {activeSection === 'CATALOG' && (
            <InventoryCatalogPanel
              tools={masterTools}
              parts={masterParts}
              actorName={opsActorName}
              actorRole="OPS_MANAGER"
              isCloudReady={isCloudReady}
            />
          )}
        </div>
      )}

      {/* 2-STEP REMOVAL LOCK MODAL (Staff & Authorized Google Emails) */}
      {pendingRemovalTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-red-700 font-bold text-base">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <span>
                  {pendingRemovalTarget.role === 'AUTHORIZED_EMAIL'
                    ? 'Confirm Email Access Removal'
                    : 'Confirm Employee Removal'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPendingRemovalTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-950 space-y-1">
              <div className="font-bold">
                Removing{' '}
                {pendingRemovalTarget.role === 'AUTHORIZED_EMAIL'
                  ? 'Authorized Google Email'
                  : pendingRemovalTarget.role === 'FIELD_MANAGER'
                  ? 'On-Field Manager'
                  : pendingRemovalTarget.role === 'TEAM_LEAD'
                  ? 'Team Lead (TL)'
                  : 'Field Technician'}
                : {pendingRemovalTarget.name}
              </div>
              <div className="font-mono text-rose-800 break-all">
                {pendingRemovalTarget.role === 'AUTHORIZED_EMAIL'
                  ? `Email: ${pendingRemovalTarget.mobile}`
                  : `Mobile: ${pendingRemovalTarget.mobile} · Zone: ${pendingRemovalTarget.zone}`}
              </div>
              <p className="pt-1 text-rose-900">
                पुष्टि करने के लिए 5-अंकों का Security PIN डालें।
              </p>
            </div>

            <form onSubmit={(e) => void handleConfirmRemoval(e)} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Enter 5-Character Security PIN
                </label>
                <input
                  type="password"
                  required
                  maxLength={5}
                  value={enteredRemovalPin}
                  onChange={(e) => {
                    setEnteredRemovalPin(e.target.value.slice(0, 5));
                    setRemovalPinError(null);
                  }}
                  placeholder="Enter 5-character PIN"
                  className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono font-bold tracking-widest text-slate-900 focus:bg-white"
                />
              </div>

              {removalPinError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                  {removalPinError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingRemovalTarget(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={removingBusy}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                >
                  {removingBusy ? 'Removing...' : 'Verify PIN & Remove'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2-STEP TRANSFER PRIMARY OWNERSHIP MODAL (Protected by 5-Character Security PIN) */}
      {pendingTransferTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-amber-800 font-bold text-base">
                <ArrowRightLeft className="w-5 h-5 shrink-0" />
                <span>Confirm Ownership Transfer</span>
              </div>
              <button
                type="button"
                disabled={transferBusy}
                onClick={() => setPendingTransferTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1.5">
              <div>
                <span className="text-amber-800">Current Owner: </span>
                <strong className="font-mono break-all">{opsEmail}</strong>
              </div>
              <div>
                <span className="text-amber-800">New Primary Owner: </span>
                <strong className="font-mono break-all">
                  {pendingTransferTarget.newOwnerEmail}
                </strong>
              </div>
              <p className="pt-1 text-rose-900 font-medium leading-relaxed">
                This action is permanent. Once confirmed, {pendingTransferTarget.newOwnerEmail} immediately receives full Primary Owner access to manage Authorized Emails and Invite Codes, and you will lose Primary Owner privileges.
              </p>
            </div>

            <form
              onSubmit={(e) => void handleConfirmTransferOwnership(e)}
              className="space-y-3.5"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Enter 5-Character Security PIN
                </label>
                <input
                  type="password"
                  required
                  maxLength={5}
                  value={enteredTransferPin}
                  onChange={(e) => {
                    setEnteredTransferPin(e.target.value.slice(0, 5));
                    setTransferPinError(null);
                  }}
                  placeholder="Enter 5-character PIN"
                  className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono font-bold tracking-widest text-slate-900 focus:bg-white"
                />
              </div>

              {transferPinError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                  {transferPinError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={transferBusy}
                  onClick={() => setPendingTransferTarget(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transferBusy}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  {transferBusy && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
                  <span>{transferBusy ? 'Transferring...' : 'Verify PIN & Transfer'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
