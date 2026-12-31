import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  KeyRound,
  Trash2,
  RotateCcw,
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Sparkles,
  Loader2,
  ArrowRightLeft,
  Lock,
} from 'lucide-react';
import {
  AuthorizedEmailRecord,
  createOneTimeInviteCode,
  deleteInviteCode,
  fetchAuthorizedEmails,
  fetchInviteCodes,
  fetchOwnershipConfig,
  generateRandomInviteCode,
  InviteCodeRecord,
  OwnershipConfigRecord,
  resetInviteCodeToActive,
} from '../services/authAccessService';
import { AccordionPanel } from './AccordionPanel';

interface SecurityAccessPanelProps {
  ownerUid: string;
  ownerEmail: string;
  refreshSignal: number;
  onRequestRemoveEmail: (record: AuthorizedEmailRecord) => void;
  onRequestTransferOwnership: (
    newOwnerEmail: string,
    authorizedEmails: AuthorizedEmailRecord[]
  ) => void;
}

export const SecurityAccessPanel: React.FC<SecurityAccessPanelProps> = ({
  ownerUid,
  ownerEmail,
  refreshSignal,
  onRequestRemoveEmail,
  onRequestTransferOwnership,
}) => {
  const [authorizedEmails, setAuthorizedEmails] = useState<AuthorizedEmailRecord[]>([]);
  const [inviteCodes, setInviteCodes] = useState<InviteCodeRecord[]>([]);
  const [ownershipConfig, setOwnershipConfig] = useState<OwnershipConfigRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [newCodeInput, setNewCodeInput] = useState('');
  const [newOwnerEmailInput, setNewOwnerEmailInput] = useState('');
  const [transferInputError, setTransferInputError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<{ ok: boolean; message: string } | null>(
    null
  );

  const [emailsOpen, setEmailsOpen] = useState(true);
  const [codesOpen, setCodesOpen] = useState(true);
  const [transferOpen, setTransferOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [emails, codes, ownership] = await Promise.all([
        fetchAuthorizedEmails(),
        fetchInviteCodes(),
        fetchOwnershipConfig(),
      ]);
      setAuthorizedEmails(emails);
      setInviteCodes(codes);
      setOwnershipConfig(ownership);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshSignal]);

  const handleCreateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newCodeInput.trim();
    if (!cleaned) return;
    setBusyAction('CREATE_CODE');
    setStatusToast(null);
    const res = await createOneTimeInviteCode(ownerUid, cleaned);
    setStatusToast(res);
    if (res.ok) {
      setNewCodeInput('');
      await loadData();
    }
    setBusyAction(null);
  };

  const handleResetCode = async (code: string) => {
    setBusyAction(`RESET-${code}`);
    setStatusToast(null);
    const res = await resetInviteCodeToActive(code);
    setStatusToast(res);
    if (res.ok) {
      await loadData();
    }
    setBusyAction(null);
  };

  const handleDeleteCode = async (code: string) => {
    setBusyAction(`DELETE-${code}`);
    setStatusToast(null);
    const res = await deleteInviteCode(code);
    setStatusToast(res);
    if (res.ok) {
      await loadData();
    }
    setBusyAction(null);
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      setCopiedCode(null);
    }
  };

  const currentOwnerEmail = (ownershipConfig?.primaryOwnerEmail || ownerEmail).toLowerCase();

  const handleSubmitTransferRequest = (e: React.FormEvent) => {
    e.preventDefault();
    const nextEmail = newOwnerEmailInput.trim().toLowerCase();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!nextEmail || !emailPattern.test(nextEmail)) {
      setTransferInputError('Enter a valid Google Email ID (example: name@gmail.com).');
      return;
    }

    if (nextEmail === currentOwnerEmail) {
      setTransferInputError('New email must be different from the current Primary Owner email.');
      return;
    }

    setTransferInputError(null);
    onRequestTransferOwnership(nextEmail, authorizedEmails);
  };

  const activeCodes = inviteCodes.filter((c) => c.status === 'ACTIVE');
  const usedCodes = inviteCodes.filter((c) => c.status === 'USED');

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-indigo-700 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Primary Owner Access Controls</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Manage authorized Google emails and single-use invite codes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="px-3 py-2 min-h-[38px] rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {statusToast && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between gap-2 text-xs font-medium ${
            statusToast.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {statusToast.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span className="break-words">{statusToast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusToast(null)}
            className="underline shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {/* 1. AUTHORIZED EMAILS DIRECTORY */}
      <AccordionPanel
        title="Authorized Google Emails"
        subtitle="Removal requires 5-character Security PIN"
        countLabel={`${authorizedEmails.length}`}
        isOpen={emailsOpen}
        onToggle={() => setEmailsOpen((v) => !v)}
      >
        {loading && authorizedEmails.length === 0 ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading authorized emails...</span>
          </div>
        ) : authorizedEmails.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            No authorized emails found.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {authorizedEmails.map((record) => {
              const isRecordOwner =
                record.role === 'OWNER' ||
                record.email.toLowerCase() === currentOwnerEmail;
              return (
                <div
                  key={record.uid}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                      <span className="font-mono break-all">{record.email}</span>
                      {isRecordOwner && (
                        <span className="text-[11px] font-semibold text-indigo-700">
                          · Primary Owner
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {record.displayName || 'Google User'} · Code:{' '}
                      <span className="font-mono text-slate-700">{record.inviteCodeUsed}</span> ·{' '}
                      {record.createdAtLabel}
                    </div>
                  </div>

                  {isRecordOwner ? (
                    <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                      Always Authorized
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRequestRemoveEmail(record)}
                      className="w-full sm:w-auto px-3 py-2 min-h-[38px] rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold inline-flex items-center justify-center gap-1 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove Email</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </AccordionPanel>

      {/* 2. ONE-TIME INVITE CODES MANAGER */}
      <AccordionPanel
        title="One-Time Invite Codes"
        subtitle={`${activeCodes.length} Active · ${usedCodes.length} Used`}
        countLabel={`${inviteCodes.length}`}
        isOpen={codesOpen}
        onToggle={() => setCodesOpen((v) => !v)}
      >
        <div className="space-y-4">
          {/* Create / Generate New One-Time Code */}
          <form
            onSubmit={handleCreateCode}
            className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
          >
            <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
              <span>Create New One-Time Code</span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                required
                minLength={4}
                maxLength={32}
                value={newCodeInput}
                onChange={(e) => setNewCodeInput(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))}
                placeholder="Enter code (e.g. Revf9042)"
                className="flex-1 min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono text-slate-900"
              />
              <button
                type="button"
                onClick={() => setNewCodeInput(generateRandomInviteCode())}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                <span>Generate</span>
              </button>
              <button
                type="submit"
                disabled={busyAction === 'CREATE_CODE'}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                {busyAction === 'CREATE_CODE' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>Add Code</span>
              </button>
            </div>
          </form>

          {/* Active Codes */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-emerald-800">
              Active One-Time Codes ({activeCodes.length})
            </div>
            {activeCodes.length === 0 ? (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                No active codes remaining. Create a new code or reset a used code below.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl px-3.5">
                {activeCodes.map((item) => (
                  <div
                    key={item.code}
                    className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-slate-900 text-sm">
                        {item.code}
                      </div>
                      <div className="text-[11px] text-emerald-700 font-medium">
                        ACTIVE · Single-use ready
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyCode(item.code)}
                        className="px-3 py-2 min-h-[38px] rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-800 font-semibold inline-flex items-center justify-center gap-1"
                      >
                        {copiedCode === item.code ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedCode === item.code ? 'Copied' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === `DELETE-${item.code}`}
                        onClick={() => void handleDeleteCode(item.code)}
                        className="px-3 py-2 min-h-[38px] rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-semibold inline-flex items-center justify-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Used / Expired Codes */}
          <div className="space-y-2 pt-1">
            <div className="text-xs font-bold text-slate-700">
              Used / Expired Codes ({usedCodes.length})
            </div>
            {usedCodes.length === 0 ? (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                No invite codes have been redeemed yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl px-3.5 bg-slate-50/60">
                {usedCodes.map((item) => (
                  <div
                    key={item.code}
                    className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-mono font-bold text-slate-500 line-through text-sm">
                        {item.code}
                      </div>
                      <div className="text-[11px] text-slate-600 break-all">
                        USED by <strong className="font-mono">{item.usedByEmail || 'User'}</strong>{' '}
                        {item.usedAtLabel ? `· ${item.usedAtLabel}` : ''}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyAction === `RESET-${item.code}`}
                        onClick={() => void handleResetCode(item.code)}
                        className="px-3 py-2 min-h-[38px] rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-800 font-semibold inline-flex items-center justify-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === `DELETE-${item.code}`}
                        onClick={() => void handleDeleteCode(item.code)}
                        className="px-3 py-2 min-h-[38px] rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-semibold inline-flex items-center justify-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </AccordionPanel>

      {/* 3. TRANSFER PRIMARY OWNERSHIP (Protected by 5-Character Security PIN) */}
      <AccordionPanel
        title="Transfer Primary Ownership"
        subtitle="Permanently hand over Owner privileges (PIN required)"
        isOpen={transferOpen}
        onToggle={() => setTransferOpen((v) => !v)}
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
            <div className="font-semibold text-amber-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Current Primary Owner (Stored in Firestore)</span>
            </div>
            <div className="font-mono font-bold text-slate-900 break-all">
              {currentOwnerEmail}
            </div>
            {ownershipConfig?.previousOwnerEmail && (
              <div className="text-[11px] text-amber-800 break-all">
                Previous Owner: <span className="font-mono">{ownershipConfig.previousOwnerEmail}</span>{' '}
                · Updated: {ownershipConfig.updatedAtLabel}
              </div>
            )}
            <p className="text-[11px] text-rose-900 pt-1 leading-relaxed">
              Transferring ownership is permanent. Once confirmed with the 5-character Security PIN, the new Google email gains full Primary Owner access and you lose Primary Owner privileges immediately.
            </p>
          </div>

          <form onSubmit={handleSubmitTransferRequest} className="space-y-3">
            <div>
              <label
                htmlFor="transfer-new-owner-email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                New Primary Owner Google Email ID <span className="text-red-600">*</span>
              </label>
              <input
                id="transfer-new-owner-email"
                type="email"
                required
                autoComplete="off"
                maxLength={254}
                value={newOwnerEmailInput}
                onChange={(e) => {
                  setNewOwnerEmailInput(e.target.value);
                  setTransferInputError(null);
                }}
                placeholder="Enter new Google email (e.g. name@gmail.com)"
                className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            {transferInputError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2 text-xs font-medium text-red-900">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{transferInputError}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Transfer Primary Ownership</span>
            </button>
          </form>
        </div>
      </AccordionPanel>
    </div>
  );
};
