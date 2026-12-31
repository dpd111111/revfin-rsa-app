import React, { useMemo, useState } from 'react';
import {
  Wrench,
  Package,
  Camera,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Power,
  Plus,
  Minus,
  Loader2,
  ZoomIn,
  Edit3,
  ArrowLeft,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';
import {
  DailySession,
  IssuedPartEntry,
  LocalInventoryHandlers,
  MasterPart,
  MasterTool,
  MissingToolEntry,
  PendingShortage,
  ReturnPartEntry,
  RSATicket,
  Technician,
} from '../types';
import {
  addMasterTool,
  submitGoOfflineRequest,
  submitGoOnlineRequest,
} from '../services/inventoryService';
import { uploadVerificationPhoto } from '../services/storageService';
import { getDaysPending, useIstClock } from '../utils/istTime';
import { PhotoZoomModal } from './PhotoZoomModal';

interface TechnicianShiftFlowProps {
  tech: Technician;
  todaySession: DailySession | null;
  masterTools: MasterTool[];
  masterParts: MasterPart[];
  todayTechTickets: RSATicket[];
  activeTicketCount: number;
  techPendingShortages: PendingShortage[];
  isCloudReady?: boolean;
  onRequestGoogleLink?: () => void;
  onNotify?: (type: 'success' | 'error', message: string) => void;
  localHandlers?: LocalInventoryHandlers;
  bypassShiftTimeLocks?: boolean;
}

type FlowMode = 'IDLE' | 'ONLINE_STEP_1' | 'ONLINE_STEP_2' | 'OFFLINE_RETURN';

export const TechnicianShiftFlow: React.FC<TechnicianShiftFlowProps> = ({
  tech,
  todaySession,
  masterTools,
  masterParts,
  todayTechTickets,
  activeTicketCount,
  techPendingShortages,
  onNotify,
  localHandlers,
  bypassShiftTimeLocks = false,
}) => {
  const ist = useIstClock(30_000);
  const [flowMode, setFlowMode] = useState<FlowMode>('IDLE');
  const [zoomImg, setZoomImg] = useState<{ url: string; caption: string } | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Go Online state
  const [selectedTools, setSelectedTools] = useState<Set<string>>(new Set());
  const [partQuantities, setPartQuantities] = useState<Record<string, number>>({});
  const [onlinePhotoFile, setOnlinePhotoFile] = useState<File | null>(null);
  const [onlinePhotoPreview, setOnlinePhotoPreview] = useState<string>('');
  const [newToolInput, setNewToolInput] = useState('');
  const [addingTool, setAddingTool] = useState(false);

  // Go Offline state
  const [returnedToolSet, setReturnedToolSet] = useState<Set<string>>(new Set());
  const [missingToolRemarks, setMissingToolRemarks] = useState<Record<string, string>>({});
  const [actualReturnedNew, setActualReturnedNew] = useState<Record<string, number>>({});
  const [actualReturnedDefective, setActualReturnedDefective] = useState<Record<string, number>>({});
  const [partShortageRemarks, setPartShortageRemarks] = useState<Record<string, string>>({});
  const [offlinePhotoFile, setOfflinePhotoFile] = useState<File | null>(null);
  const [offlinePhotoPreview, setOfflinePhotoPreview] = useState<string>('');

  // Auto-calculate parts used across today's RSA tickets for this technician
  const usedQtyByPartId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const ticket of todayTechTickets) {
      if (ticket.assignedTechId !== tech.id) continue;
      for (const p of ticket.partsUsed || []) {
        map[p.partId] = (map[p.partId] || 0) + (p.qty || 0);
      }
    }
    return map;
  }, [todayTechTickets, tech.id]);

  const currentStatus = todaySession?.status || 'OFFLINE';

  const hasActiveTicket = activeTicketCount > 0;
  const canClickGoOnline =
    (bypassShiftTimeLocks || ist.canGoOnline) &&
    (currentStatus === 'OFFLINE' ||
      (currentStatus === 'REJECTED' && todaySession?.rejectContext === 'ONLINE'));

  const canClickGoOffline =
    (bypassShiftTimeLocks || ist.canGoOfflineByTime) &&
    !hasActiveTicket &&
    (currentStatus === 'ONLINE' ||
      (currentStatus === 'REJECTED' && todaySession?.rejectContext === 'OFFLINE'));

  const openGoOnlineFlow = (prefillFromRejected = false) => {
    setFeedback(null);
    if (prefillFromRejected && todaySession) {
      setSelectedTools(new Set(todaySession.issuedTools));
      const qtyMap: Record<string, number> = {};
      for (const p of todaySession.issuedParts) {
        qtyMap[p.partId] = p.issuedQty;
      }
      setPartQuantities(qtyMap);
      setOnlinePhotoPreview(todaySession.onlinePhotoUrl || '');
      setOnlinePhotoFile(null);
    } else {
      setSelectedTools(new Set());
      setPartQuantities({});
      setOnlinePhotoPreview('');
      setOnlinePhotoFile(null);
    }
    setFlowMode('ONLINE_STEP_1');
  };

  const openGoOfflineFlow = (prefillFromRejected = false) => {
    setFeedback(null);
    if (!todaySession) return;

    const issuedToolsList = todaySession.issuedTools || [];
    if (prefillFromRejected) {
      setReturnedToolSet(new Set(todaySession.returnedTools));
      const mRemarks: Record<string, string> = {};
      for (const mt of todaySession.missingTools) {
        mRemarks[mt.toolName] = mt.reason;
      }
      setMissingToolRemarks(mRemarks);
      setOfflinePhotoPreview(todaySession.offlineDefectivePhotoUrl || '');
    } else {
      setReturnedToolSet(new Set(issuedToolsList));
      setMissingToolRemarks({});
      setOfflinePhotoPreview('');
    }
    setOfflinePhotoFile(null);

    const newMap: Record<string, number> = {};
    const defMap: Record<string, number> = {};
    const remMap: Record<string, string> = {};

    for (const ip of todaySession.issuedParts) {
      const usedQty = usedQtyByPartId[ip.partId] || 0;
      const expectedUnused = Math.max(0, ip.issuedQty - usedQty);
      const expectedDefective = usedQty;
      const existingRet = prefillFromRejected
        ? todaySession.returnedParts.find((r) => r.partId === ip.partId)
        : undefined;
      newMap[ip.partId] = existingRet ? existingRet.returnedUnusedQty : expectedUnused;
      defMap[ip.partId] = existingRet ? existingRet.returnedDefectiveQty : expectedDefective;
      remMap[ip.partId] = existingRet ? existingRet.shortageReason : '';
    }

    setActualReturnedNew(newMap);
    setActualReturnedDefective(defMap);
    setPartShortageRemarks(remMap);
    setFlowMode('OFFLINE_RETURN');
  };

  const handleAddCustomTool = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newToolInput.trim();
    if (!clean) return;
    setAddingTool(true);
    try {
      const res = await (localHandlers?.addTool ?? addMasterTool)({
        name: clean,
        category: 'Custom',
        addedBy: tech.name,
        addedByRole: 'TECHNICIAN',
      });
      if (res.ok) {
        setSelectedTools((prev) => new Set(prev).add(clean));
        setNewToolInput('');
      }
      setFeedback(res);
      onNotify?.(res.ok ? 'success' : 'error', res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save tool.';
      setFeedback({ ok: false, message: msg });
      onNotify?.('error', msg);
    } finally {
      setAddingTool(false);
    }
  };

  const handleOnlinePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOnlinePhotoFile(file);
    setOnlinePhotoPreview(URL.createObjectURL(file));
  };

  const handleOfflinePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOfflinePhotoFile(file);
    setOfflinePhotoPreview(URL.createObjectURL(file));
  };

  const handleSubmitOnline = async () => {
    if (!onlinePhotoFile && !onlinePhotoPreview) {
      setFeedback({ ok: false, message: 'Photo proof upload is mandatory before submitting.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      let photoUrl = onlinePhotoPreview;
      let photoExpiresAtIso =
        todaySession?.onlinePhotoExpiresAt ||
        new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();

      if (onlinePhotoFile) {
        const uploaded = await (localHandlers?.uploadPhoto ?? uploadVerificationPhoto)(
          onlinePhotoFile,
          `${tech.id}_${ist.dateKey}`,
          'online'
        );
        photoUrl = uploaded.url;
        photoExpiresAtIso = uploaded.expiresAtIso;
      }

      const issuedParts: IssuedPartEntry[] = masterParts
        .map((p) => ({
          partId: p.id,
          partName: p.name,
          issuedQty: Math.max(0, Math.floor(partQuantities[p.id] || 0)),
        }))
        .filter((p) => p.issuedQty > 0);

      await (localHandlers?.submitGoOnline ?? submitGoOnlineRequest)({
        tech,
        shiftDate: ist.dateKey,
        selectedTools: Array.from(selectedTools),
        issuedParts,
        photoUrl,
        photoExpiresAtIso,
        isResubmit: currentStatus === 'REJECTED',
      });

      setFlowMode('IDLE');
      const msg = 'Go Online request sent to both On-Field Manager & Operation Manager.';
      setFeedback({ ok: true, message: msg });
      onNotify?.('success', msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit Go Online request.';
      setFeedback({ ok: false, message: msg });
      onNotify?.('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const computedReturnRows: ReturnPartEntry[] = useMemo(() => {
    if (!todaySession) return [];
    return todaySession.issuedParts.map((ip) => {
      const usedQty = usedQtyByPartId[ip.partId] || 0;
      const expectedUnusedQty = Math.max(0, ip.issuedQty - usedQty);
      const expectedDefectiveQty = usedQty;
      const retNew =
        actualReturnedNew[ip.partId] !== undefined
          ? Math.max(0, Math.min(expectedUnusedQty, actualReturnedNew[ip.partId]))
          : expectedUnusedQty;
      const retDef =
        actualReturnedDefective[ip.partId] !== undefined
          ? Math.max(0, Math.min(expectedDefectiveQty, actualReturnedDefective[ip.partId]))
          : expectedDefectiveQty;
      const shortageNewQty = Math.max(0, expectedUnusedQty - retNew);
      const shortageDefectiveQty = Math.max(0, expectedDefectiveQty - retDef);
      return {
        partId: ip.partId,
        partName: ip.partName,
        issuedQty: ip.issuedQty,
        usedQty,
        expectedUnusedQty,
        expectedDefectiveQty,
        returnedUnusedQty: retNew,
        returnedDefectiveQty: retDef,
        shortageNewQty,
        shortageDefectiveQty,
        shortageReason: (partShortageRemarks[ip.partId] || '').trim(),
      };
    });
  }, [todaySession, usedQtyByPartId, actualReturnedNew, actualReturnedDefective, partShortageRemarks]);

  const missingToolsPreview: MissingToolEntry[] = useMemo(() => {
    if (!todaySession) return [];
    return todaySession.issuedTools
      .filter((tName) => !returnedToolSet.has(tName))
      .map((toolName) => ({
        toolName,
        reason: (missingToolRemarks[toolName] || '').trim(),
      }));
  }, [todaySession, returnedToolSet, missingToolRemarks]);

  const handleSubmitOffline = async () => {
    if (!todaySession) return;

    for (const mt of missingToolsPreview) {
      if (!mt.reason) {
        setFeedback({
          ok: false,
          message: `Remark / reason is mandatory for missing tool: "${mt.toolName}".`,
        });
        return;
      }
    }

    for (const rp of computedReturnRows) {
      if ((rp.shortageNewQty > 0 || rp.shortageDefectiveQty > 0) && !rp.shortageReason) {
        setFeedback({
          ok: false,
          message: `Remark / reason is mandatory for shortage on part: "${rp.partName}".`,
        });
        return;
      }
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      let defectivePhotoUrl = offlinePhotoPreview || undefined;
      let defectivePhotoExpiresAtIso = todaySession.offlinePhotoExpiresAt;

      if (offlinePhotoFile) {
        const uploaded = await (localHandlers?.uploadPhoto ?? uploadVerificationPhoto)(
          offlinePhotoFile,
          todaySession.id,
          'offline_defective'
        );
        defectivePhotoUrl = uploaded.url;
        defectivePhotoExpiresAtIso = uploaded.expiresAtIso;
      }

      await (localHandlers?.submitGoOffline ?? submitGoOfflineRequest)({
        session: todaySession,
        returnedTools: Array.from(returnedToolSet),
        missingTools: missingToolsPreview,
        returnedParts: computedReturnRows,
        defectivePhotoUrl,
        defectivePhotoExpiresAtIso,
      });

      setFlowMode('IDLE');
      const msg = 'Go Offline return & auto-hisab sent for manager approval.';
      setFeedback({ ok: true, message: msg });
      onNotify?.('success', msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit Go Offline return.';
      setFeedback({ ok: false, message: msg });
      onNotify?.('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const statusMeta: Record<
    string,
    { label: string; bg: string; text: string; border: string }
  > = {
    OFFLINE: {
      label: 'OFFLINE',
      bg: 'bg-slate-100',
      text: 'text-slate-800',
      border: 'border-slate-300',
    },
    PENDING_ONLINE_APPROVAL: {
      label: 'PENDING ONLINE APPROVAL',
      bg: 'bg-amber-50',
      text: 'text-amber-900',
      border: 'border-amber-300',
    },
    ONLINE: {
      label: 'ONLINE',
      bg: 'bg-emerald-50',
      text: 'text-emerald-900',
      border: 'border-emerald-300',
    },
    PENDING_OFFLINE_APPROVAL: {
      label: 'PENDING OFFLINE APPROVAL',
      bg: 'bg-indigo-50',
      text: 'text-indigo-900',
      border: 'border-indigo-300',
    },
    REJECTED: {
      label: 'REJECTED',
      bg: 'bg-rose-50',
      text: 'text-rose-900',
      border: 'border-rose-300',
    },
  };

  const meta = statusMeta[currentStatus] || statusMeta.OFFLINE;
  const totalSelectedParts = Object.values(partQuantities).reduce((s, q) => s + (q || 0), 0);
  const anyExpectedDefective = computedReturnRows.some((r) => r.expectedDefectiveQty > 0);

  return (
    <div className="space-y-3.5">

      {/* SHIFT STATUS BANNER */}
      <div className={`rounded-2xl border p-4 space-y-3 ${meta.bg} ${meta.border}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Shift Status · {ist.dateKey}
            </div>
            <div className={`text-sm sm:text-base font-bold ${meta.text}`}>
              {meta.label}
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/80 border border-slate-200 text-[11px] font-mono font-semibold text-slate-800">
            <Clock className="w-3.5 h-3.5 text-slate-600" />
            <span>{ist.timeLabel}</span>
          </div>
        </div>

        {/* Approval Metadata */}
        {currentStatus === 'ONLINE' && todaySession?.onlineApprovedBy && (
          <div className="text-xs text-emerald-800 font-medium">
            Approved by <strong>{todaySession.onlineApprovedBy}</strong> at{' '}
            {todaySession.onlineApprovedAt} · {todaySession.issuedTools.length} tools ·{' '}
            {todaySession.issuedParts.reduce((s, p) => s + p.issuedQty, 0)} parts issued
          </div>
        )}

        {currentStatus === 'OFFLINE' && todaySession?.offlineApprovedBy && (
          <div className="text-xs text-slate-700 font-medium">
            Shift closed — Approved by <strong>{todaySession.offlineApprovedBy}</strong> at{' '}
            {todaySession.offlineApprovedAt}
          </div>
        )}

        {/* Rejected Banner + Edit & Resubmit */}
        {currentStatus === 'REJECTED' && todaySession && (
          <div className="p-3 rounded-xl bg-white border border-rose-300 space-y-2">
            <div className="text-xs font-bold text-rose-800">
              Rejected by {todaySession.rejectedBy || 'Manager'} ({todaySession.rejectContext || 'Request'}):
            </div>
            <div className="text-xs text-rose-950 font-medium">
              {todaySession.rejectReason}
            </div>
            <button
              type="button"
              onClick={() => {
                if (todaySession.rejectContext === 'OFFLINE') {
                  openGoOfflineFlow(true);
                } else {
                  openGoOnlineFlow(true);
                }
              }}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit &amp; Resubmit</span>
            </button>
          </div>
        )}

        {/* Pending Shortage Warning (NEVER blocks next-day Online) */}
        {techPendingShortages.length > 0 && (
          <div className="p-2.5 rounded-xl bg-rose-50/90 border border-rose-200 flex items-center gap-2 text-[11px] font-semibold text-rose-900">
            <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0" />
            <span>
              {techPendingShortages.length} pending shortage item(s) on record (oldest:{' '}
              {getDaysPending(Math.min(...techPendingShortages.map((s) => s.createdAtMs)))} days).
              You can still go Online today.
            </span>
          </div>
        )}

        {/* Main Go Online / Go Offline Action Buttons */}
        {flowMode === 'IDLE' && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={!canClickGoOnline}
                onClick={() => openGoOnlineFlow(currentStatus === 'REJECTED')}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Power className="w-4 h-4 shrink-0" />
                <span>Go Online</span>
              </button>

              <button
                type="button"
                disabled={!canClickGoOffline}
                onClick={() => openGoOfflineFlow(currentStatus === 'REJECTED')}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Power className="w-4 h-4 shrink-0" />
                <span>Go Offline</span>
              </button>
            </div>

            {/* Clear cutoff/block helper messages */}
            <div className="space-y-1 text-[11px] font-medium">
              {!bypassShiftTimeLocks && ist.onlineBlockedMessage && currentStatus === 'OFFLINE' && (
                <div className="text-rose-700">{ist.onlineBlockedMessage}</div>
              )}
              {!bypassShiftTimeLocks && ist.offlineBlockedTimeMessage && currentStatus === 'ONLINE' && (
                <div className="text-amber-800">{ist.offlineBlockedTimeMessage}</div>
              )}
              {hasActiveTicket && currentStatus === 'ONLINE' && (
                <div className="text-rose-700">
                  Complete {activeTicketCount} active RSA ticket(s) before going Offline.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs font-medium ${
            feedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span className="break-words">{feedback.message}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="underline shrink-0">
            OK
          </button>
        </div>
      )}

      {/* ==========================================
       * GO ONLINE — STEP 1: VERIFICATION TOOL
       * ========================================== */}
      {flowMode === 'ONLINE_STEP_1' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <div className="text-[11px] font-bold text-emerald-700 uppercase">
                Go Online · Step 1 of 2
              </div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
                <Wrench className="w-4 h-4 text-emerald-700" />
                <span>Verification Tool</span>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setFlowMode('IDLE')}
              className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
          </div>

          <p className="text-xs text-slate-500">
            Tick all tools you are carrying today ({selectedTools.size} selected).
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[340px] overflow-y-auto pr-1">
            {masterTools.map((tool) => {
              const checked = selectedTools.has(tool.name);
              return (
                <label
                  key={tool.id}
                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                    checked
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold'
                      : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => {
                      setSelectedTools((prev) => {
                        const next = new Set(prev);
                        if (next.has(tool.name)) next.delete(tool.name);
                        else next.add(tool.name);
                        return next;
                      });
                    }}
                    className="w-4 h-4 accent-emerald-600 shrink-0"
                  />
                  <span className="min-w-0 truncate">{tool.name}</span>
                </label>
              );
            })}
          </div>

          {/* + Add New Tool (Saves directly to master_tools Firestore collection) */}
          <form
            onSubmit={(e) => void handleAddCustomTool(e)}
            className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100"
          >
            <input
              type="text"
              value={newToolInput}
              onChange={(e) => setNewToolInput(e.target.value)}
              placeholder="Missing a tool? Type name to add..."
              className="flex-1 min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs"
            />
            <button
              type="submit"
              disabled={addingTool || !newToolInput.trim()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {addingTool ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>+ Add New Tool</span>
            </button>
          </form>

          <button
            type="button"
            disabled={selectedTools.size === 0}
            onClick={() => setFlowMode('ONLINE_STEP_2')}
            className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2"
          >
            <span>Next: Step 2 (Verification Part)</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ==========================================
       * GO ONLINE — STEP 2: VERIFICATION PART + PHOTO
       * ========================================== */}
      {flowMode === 'ONLINE_STEP_2' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <div className="text-[11px] font-bold text-indigo-700 uppercase">
                Go Online · Step 2 of 2
              </div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
                <Package className="w-4 h-4 text-indigo-700" />
                <span>Verification Part &amp; Photo Proof</span>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setFlowMode('ONLINE_STEP_1')}
              className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Tools</span>
            </button>
          </div>

          <p className="text-xs text-slate-500">
            Set quantity for spare parts carried today ({totalSelectedParts} total units). Default is 0.
          </p>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-[320px] overflow-y-auto px-3">
            {masterParts.map((part) => {
              const qty = partQuantities[part.id] || 0;
              return (
                <div
                  key={part.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{part.name}</div>
                    <div className="text-[11px] text-slate-500">{part.category}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setPartQuantities((prev) => ({
                          ...prev,
                          [part.id]: Math.max(0, (prev[part.id] || 0) - 1),
                        }))
                      }
                      className="w-8 h-8 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 flex items-center justify-center"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={qty}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(99, Number(e.target.value) || 0));
                        setPartQuantities((prev) => ({ ...prev, [part.id]: val }));
                      }}
                      className="w-12 h-8 text-center border border-slate-300 rounded-lg font-mono font-bold text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPartQuantities((prev) => ({
                          ...prev,
                          [part.id]: Math.min(99, (prev[part.id] || 0) + 1),
                        }))
                      }
                      className="w-8 h-8 rounded-lg border border-slate-300 bg-slate-900 text-white hover:bg-slate-800 flex items-center justify-center"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Mandatory Photo Proof Upload */}
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5">
            <div className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-amber-700" />
              <span>Photo Proof Upload (Mandatory) *</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                <span>Camera</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleOnlinePhotoChange}
                  className="hidden"
                />
              </label>
              <label className="min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Gallery</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleOnlinePhotoChange}
                  className="hidden"
                />
              </label>
            </div>

            {onlinePhotoPreview && (
              <button
                type="button"
                onClick={() =>
                  setZoomImg({ url: onlinePhotoPreview, caption: 'Go Online Parts Photo Proof' })
                }
                className="relative group inline-block rounded-xl overflow-hidden border border-slate-300"
              >
                <img
                  src={onlinePhotoPreview}
                  alt="Online verification proof"
                  referrerPolicy="no-referrer"
                  className="w-28 h-24 object-cover"
                />
                <span className="absolute bottom-1 right-1 bg-slate-900/75 text-white p-1 rounded-md">
                  <ZoomIn className="w-3.5 h-3.5" />
                </span>
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={submitting || (!onlinePhotoFile && !onlinePhotoPreview)}
            onClick={() => void handleSubmitOnline()}
            className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {submitting ? 'Submitting Request...' : 'Send for Approval'}
            </span>
          </button>
        </div>
      )}

      {/* ==========================================
       * GO OFFLINE — RETURN & AUTO-HISAB
       * ========================================== */}
      {flowMode === 'OFFLINE_RETURN' && todaySession && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <div className="text-[11px] font-bold text-indigo-700 uppercase">
                Go Offline Verification
              </div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Return Tools &amp; Parts Auto-Hisab
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setFlowMode('IDLE')}
              className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
          </div>

          {/* 1. Tools Return Check */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-900">
              1. Tools Return Check ({returnedToolSet.size}/{todaySession.issuedTools.length})
            </div>
            <div className="space-y-2">
              {todaySession.issuedTools.map((toolName) => {
                const isReturned = returnedToolSet.has(toolName);
                return (
                  <div
                    key={toolName}
                    className={`p-3 rounded-xl border text-xs space-y-2 ${
                      isReturned
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : 'bg-rose-50/70 border-rose-300'
                    }`}
                  >
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="flex items-center gap-2 font-semibold text-slate-900">
                        <input
                          type="checkbox"
                          checked={isReturned}
                          onChange={() => {
                            setReturnedToolSet((prev) => {
                              const next = new Set(prev);
                              if (next.has(toolName)) next.delete(toolName);
                              else next.add(toolName);
                              return next;
                            });
                          }}
                          className="w-4 h-4 accent-emerald-600"
                        />
                        <span>{toolName}</span>
                      </span>
                      <span
                        className={`text-[11px] font-bold ${
                          isReturned ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {isReturned ? 'Returning' : 'Missing / Short'}
                      </span>
                    </label>
                    {!isReturned && (
                      <input
                        type="text"
                        required
                        value={missingToolRemarks[toolName] || ''}
                        onChange={(e) =>
                          setMissingToolRemarks((prev) => ({
                            ...prev,
                            [toolName]: e.target.value,
                          }))
                        }
                        placeholder="Mandatory remark / reason (e.g. Site par gir gaya) *"
                        className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-rose-300 rounded-lg text-xs"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Parts Auto-Calculation (Automatic Hisab) */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="text-xs font-bold text-slate-900">
              2. Parts Auto-Hisab (Issued − Used in RSA Tickets)
            </div>
            {computedReturnRows.length === 0 ? (
              <div className="p-3 rounded-xl bg-slate-50 text-xs text-slate-500">
                No spare parts were issued this morning.
              </div>
            ) : (
              <div className="space-y-2.5">
                {computedReturnRows.map((row) => {
                  const hasShortage = row.shortageNewQty > 0 || row.shortageDefectiveQty > 0;
                  return (
                    <div
                      key={row.partId}
                      className={`p-3 rounded-xl border text-xs space-y-2 ${
                        hasShortage
                          ? 'bg-rose-50/70 border-rose-300'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{row.partName}</span>
                        <span className="font-mono text-[11px] text-slate-600">
                          Issued: {row.issuedQty} · Used in RSA: {row.usedQty}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="p-2 rounded-lg bg-white border border-slate-200 space-y-1">
                          <div className="font-semibold text-emerald-800">
                            Return Unused (Naye): {row.expectedUnusedQty}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-500">Returning:</span>
                            <input
                              type="number"
                              min={0}
                              max={row.expectedUnusedQty}
                              value={row.returnedUnusedQty}
                              onChange={(e) => {
                                const val = Math.max(
                                  0,
                                  Math.min(row.expectedUnusedQty, Number(e.target.value) || 0)
                                );
                                setActualReturnedNew((prev) => ({
                                  ...prev,
                                  [row.partId]: val,
                                }));
                              }}
                              className="w-14 h-7 text-center border border-slate-300 rounded font-mono font-bold"
                            />
                          </div>
                        </div>

                        <div className="p-2 rounded-lg bg-white border border-slate-200 space-y-1">
                          <div className="font-semibold text-amber-800">
                            Return Defective (Purane): {row.expectedDefectiveQty}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-500">Returning:</span>
                            <input
                              type="number"
                              min={0}
                              max={row.expectedDefectiveQty}
                              value={row.returnedDefectiveQty}
                              onChange={(e) => {
                                const val = Math.max(
                                  0,
                                  Math.min(row.expectedDefectiveQty, Number(e.target.value) || 0)
                                );
                                setActualReturnedDefective((prev) => ({
                                  ...prev,
                                  [row.partId]: val,
                                }));
                              }}
                              className="w-14 h-7 text-center border border-slate-300 rounded font-mono font-bold"
                            />
                          </div>
                        </div>
                      </div>

                      {hasShortage && (
                        <div className="space-y-1">
                          <div className="text-[11px] font-bold text-rose-800">
                            Shortage Detected — New short: {row.shortageNewQty} · Defective short:{' '}
                            {row.shortageDefectiveQty}
                          </div>
                          <input
                            type="text"
                            required
                            value={partShortageRemarks[row.partId] || ''}
                            onChange={(e) =>
                              setPartShortageRemarks((prev) => ({
                                ...prev,
                                [row.partId]: e.target.value,
                              }))
                            }
                            placeholder="Mandatory remark / reason (e.g. Customer ne purana part nahi diya) *"
                            className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-rose-300 rounded-lg text-xs"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Defective (Old) Part Photo Proof */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-indigo-700" />
              <span>
                Purane (Defective) Parts Photo{' '}
                {anyExpectedDefective ? '(Recommended / Attached for Approval)' : '(Optional)'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Photo upload is not mandatory for unused (new) parts. Attach defective old part photo for managers.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                <span>Camera</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleOfflinePhotoChange}
                  className="hidden"
                />
              </label>
              <label className="min-h-[40px] px-3 py-2 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Gallery</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleOfflinePhotoChange}
                  className="hidden"
                />
              </label>
            </div>
            {offlinePhotoPreview && (
              <button
                type="button"
                onClick={() =>
                  setZoomImg({
                    url: offlinePhotoPreview,
                    caption: 'Go Offline Defective Parts Photo',
                  })
                }
                className="relative inline-block rounded-xl overflow-hidden border border-slate-300"
              >
                <img
                  src={offlinePhotoPreview}
                  alt="Defective parts proof"
                  referrerPolicy="no-referrer"
                  className="w-28 h-24 object-cover"
                />
                <span className="absolute bottom-1 right-1 bg-slate-900/75 text-white p-1 rounded-md">
                  <ZoomIn className="w-3.5 h-3.5" />
                </span>
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmitOffline()}
            className="w-full min-h-[48px] rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-2"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{submitting ? 'Submitting Return...' : 'Submit Return & Send for Approval'}</span>
          </button>
        </div>
      )}

      <PhotoZoomModal
        imageUrl={zoomImg?.url || null}
        caption={zoomImg?.caption}
        onClose={() => setZoomImg(null)}
      />
    </div>
  );
};
