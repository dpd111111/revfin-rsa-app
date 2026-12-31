import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  ZoomIn,
  ShieldAlert,
  Loader2,
  X,
  Wrench,
  Package,
} from 'lucide-react';
import { DailySession, LocalInventoryHandlers, PendingShortage } from '../types';
import { approveSessionRequest, rejectSessionRequest } from '../services/inventoryService';
import { getDaysPending } from '../utils/istTime';
import { PhotoZoomModal } from './PhotoZoomModal';
import { AccordionPanel } from './AccordionPanel';

interface ApprovalInboxPanelProps {
  sessions: DailySession[];
  pendingShortages: PendingShortage[];
  managerName: string;
  managerRole: string;
  isCloudReady?: boolean;
  onNotify?: (type: 'success' | 'error', message: string) => void;
  localHandlers?: LocalInventoryHandlers;
}

export const ApprovalInboxPanel: React.FC<ApprovalInboxPanelProps> = ({
  sessions,
  pendingShortages,
  managerName,
  managerRole,
  onNotify,
  localHandlers,
}) => {
  const [pendingOpen, setPendingOpen] = useState(true);
  const [resolvedOpen, setResolvedOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [zoomImg, setZoomImg] = useState<{ url: string; caption: string } | null>(null);
  const [rejectTarget, setRejectTarget] = useState<DailySession | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [toast, setToast] = useState<{ ok: boolean; message: string } | null>(null);

  const pendingSessions = sessions.filter(
    (s) => s.status === 'PENDING_ONLINE_APPROVAL' || s.status === 'PENDING_OFFLINE_APPROVAL'
  );

  const resolvedSessions = sessions.filter(
    (s) =>
      s.status === 'ONLINE' ||
      (s.status === 'OFFLINE' && Boolean(s.offlineApprovedBy)) ||
      s.status === 'REJECTED'
  );

  const handleApprove = async (session: DailySession) => {
    if (busyId) return;
    setBusyId(session.id);
    setToast(null);
    try {
      await (localHandlers?.approveSession ?? approveSessionRequest)({
        session,
        managerName,
        managerRole,
      });
      const msg = `${session.pendingType === 'ONLINE' ? 'Go Online' : 'Go Offline'} approved for ${session.techName}. Cleared from both managers' pending inbox.`;
      setToast({ ok: true, message: msg });
      onNotify?.('success', msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Approval failed. Please retry.';
      setToast({ ok: false, message: msg });
      onNotify?.('error', msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget || !rejectReason.trim() || busyId) return;
    setBusyId(rejectTarget.id);
    setToast(null);
    try {
      await (localHandlers?.rejectSession ?? rejectSessionRequest)({
        session: rejectTarget,
        managerName,
        reason: rejectReason.trim(),
      });
      const msg = `Rejected ${rejectTarget.techName}'s request. Technician can now Edit & Resubmit.`;
      setToast({ ok: true, message: msg });
      onNotify?.('success', msg);
      setRejectTarget(null);
      setRejectReason('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Rejection failed. Please retry.';
      setToast({ ok: false, message: msg });
      onNotify?.('error', msg);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">

      {toast && (
        <div
          className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs font-medium ${
            toast.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="break-words">{toast.message}</span>
          <button type="button" onClick={() => setToast(null)} className="underline shrink-0">
            OK
          </button>
        </div>
      )}

      {/* PENDING REQUESTS (OR LOGIC) */}
      <AccordionPanel
        title="Pending Approval Requests"
        subtitle="OR Logic: 1 approval from Field or Ops Manager completes request"
        countLabel={`${pendingSessions.length}`}
        isOpen={pendingOpen}
        onToggle={() => setPendingOpen((v) => !v)}
      >
        {pendingSessions.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            No pending Go Online or Go Offline verification requests.
          </div>
        ) : (
          <div className="space-y-4">
            {pendingSessions.map((session) => {
              const isOnlineReq = session.pendingType === 'ONLINE';
              const techShortages = pendingShortages.filter(
                (sh) => sh.techId === session.techId && sh.status === 'pending'
              );
              const photoUrl = isOnlineReq
                ? session.onlinePhotoUrl
                : session.offlineDefectivePhotoUrl;

              return (
                <div
                  key={session.id}
                  className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-2.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {session.techName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                            isOnlineReq
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-indigo-100 text-indigo-800'
                          }`}
                        >
                          {isOnlineReq ? 'GO ONLINE REQUEST' : 'GO OFFLINE RETURN'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {session.techMobile} · {session.zone} · Shift: {session.shiftDate}
                      </div>
                    </div>
                  </div>

                  {/* Pending Shortage Warning Alert (Next-Day Online allowed, managers alerted) */}
                  {techShortages.length > 0 && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 space-y-1">
                      <div className="font-bold text-rose-800 flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0" />
                        <span>Previous Pending Shortage Alert ({techShortages.length})</span>
                      </div>
                      {techShortages.map((sh) => (
                        <div key={sh.id} className="text-[11px] text-rose-900">
                          • <strong>{sh.itemName}</strong> ({sh.itemType}, Qty {sh.shortageQty}) —{' '}
                          Pending since {getDaysPending(sh.createdAtMs)} days — not refunded ({sh.reason})
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Tools Summary */}
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-800 flex items-center gap-1">
                      <Wrench className="w-3.5 h-3.5 text-slate-600" />
                      <span>
                        {isOnlineReq
                          ? `Ticked Tools (${session.issuedTools.length})`
                          : `Tools Returned (${session.returnedTools.length}/${session.issuedTools.length})`}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(isOnlineReq ? session.issuedTools : session.returnedTools).map((tool) => (
                        <span
                          key={tool}
                          className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] text-slate-700"
                        >
                          {tool}
                        </span>
                      ))}
                    </div>
                    {!isOnlineReq && session.missingTools.length > 0 && (
                      <div className="mt-1.5 space-y-1">
                        {session.missingTools.map((mt) => (
                          <div
                            key={mt.toolName}
                            className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-900"
                          >
                            Missing Tool: <strong>{mt.toolName}</strong> — Reason: {mt.reason}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Parts Table */}
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-800 flex items-center gap-1">
                      <Package className="w-3.5 h-3.5 text-indigo-600" />
                      <span>
                        {isOnlineReq ? 'Issued Spare Parts' : 'Parts Auto-Hisab (Issued / Used / Return)'}
                      </span>
                    </div>
                    {isOnlineReq ? (
                      session.issuedParts.length === 0 ? (
                        <div className="text-[11px] text-slate-500">No spare parts requested.</div>
                      ) : (
                        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                          <table className="w-full text-left text-[11px]">
                            <thead className="bg-slate-100 text-slate-700">
                              <tr>
                                <th className="px-2.5 py-1.5">Part Name</th>
                                <th className="px-2.5 py-1.5 text-right">Issued Qty</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {session.issuedParts.map((p) => (
                                <tr key={p.partId}>
                                  <td className="px-2.5 py-1.5 font-medium text-slate-900">
                                    {p.partName}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right font-mono font-bold">
                                    {p.issuedQty}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )
                    ) : (
                      session.returnedParts.length === 0 ? (
                        <div className="text-[11px] text-slate-500">No parts issued this shift.</div>
                      ) : (
                        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                          <table className="w-full text-left text-[11px]">
                            <thead className="bg-slate-100 text-slate-700">
                              <tr>
                                <th className="px-2 py-1.5">Part</th>
                                <th className="px-2 py-1.5 text-right">Issued</th>
                                <th className="px-2 py-1.5 text-right">Used</th>
                                <th className="px-2 py-1.5 text-right">New Ret</th>
                                <th className="px-2 py-1.5 text-right">Old Ret</th>
                                <th className="px-2 py-1.5 text-right">Short</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {session.returnedParts.map((rp) => {
                                const shortSum = rp.shortageNewQty + rp.shortageDefectiveQty;
                                return (
                                  <React.Fragment key={rp.partId}>
                                    <tr>
                                      <td className="px-2 py-1.5 font-medium text-slate-900">
                                        {rp.partName}
                                      </td>
                                      <td className="px-2 py-1.5 text-right font-mono">
                                        {rp.issuedQty}
                                      </td>
                                      <td className="px-2 py-1.5 text-right font-mono">
                                        {rp.usedQty}
                                      </td>
                                      <td className="px-2 py-1.5 text-right font-mono text-emerald-700 font-bold">
                                        {rp.returnedUnusedQty}
                                      </td>
                                      <td className="px-2 py-1.5 text-right font-mono text-amber-700 font-bold">
                                        {rp.returnedDefectiveQty}
                                      </td>
                                      <td
                                        className={`px-2 py-1.5 text-right font-mono font-bold ${
                                          shortSum > 0 ? 'text-rose-700' : 'text-slate-400'
                                        }`}
                                      >
                                        {shortSum}
                                      </td>
                                    </tr>
                                    {shortSum > 0 && rp.shortageReason && (
                                      <tr className="bg-rose-50">
                                        <td colSpan={6} className="px-2 py-1 text-rose-900">
                                          Shortage Remark: <strong>{rp.shortageReason}</strong>
                                        </td>
                                      </tr>
                                    )}
                                  </React.Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )
                    )}
                  </div>

                  {/* Uploaded Photo Proof (Click to Zoom) */}
                  {photoUrl && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-slate-700">
                        {isOnlineReq
                          ? 'Issued Parts Photo Proof (tap to zoom)'
                          : 'Defective Old Parts Photo Proof (tap to zoom)'}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setZoomImg({
                            url: photoUrl,
                            caption: `${session.techName} — ${isOnlineReq ? 'Go Online Proof' : 'Defective Parts Return Proof'}`,
                          })
                        }
                        className="relative rounded-xl overflow-hidden border border-slate-300 inline-block"
                      >
                        <img
                          src={photoUrl}
                          alt="Verification proof"
                          referrerPolicy="no-referrer"
                          className="w-32 h-24 object-cover"
                        />
                        <span className="absolute bottom-1 right-1 bg-slate-900/75 text-white p-1 rounded-md">
                          <ZoomIn className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    <button
                      type="button"
                      disabled={busyId === session.id}
                      onClick={() => {
                        setRejectTarget(session);
                        setRejectReason('');
                      }}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === session.id}
                      onClick={() => void handleApprove(session)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      {busyId === session.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span>Approve</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </AccordionPanel>

      {/* APPROVED / REJECTED HISTORY */}
      <AccordionPanel
        title="Processed Shift Decisions"
        subtitle="Shows which manager approved or rejected each request"
        countLabel={`${resolvedSessions.length}`}
        isOpen={resolvedOpen}
        onToggle={() => setResolvedOpen((v) => !v)}
      >
        {resolvedSessions.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            No processed approvals yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {resolvedSessions.map((s) => (
              <div key={s.id} className="py-3 first:pt-0 last:pb-0 text-xs space-y-0.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    {s.techName}{' '}
                    <span className="font-normal text-slate-500">({s.shiftDate})</span>
                  </span>
                  <span
                    className={`font-semibold text-[11px] ${
                      s.status === 'REJECTED'
                        ? 'text-rose-700'
                        : s.status === 'ONLINE'
                        ? 'text-emerald-700'
                        : 'text-slate-700'
                    }`}
                  >
                    {s.status}
                  </span>
                </div>
                {s.status === 'REJECTED' ? (
                  <div className="text-[11px] text-rose-800">
                    Rejected by {s.rejectedBy} ({s.rejectedAt}): {s.rejectReason}
                  </div>
                ) : (
                  <div className="text-[11px] text-emerald-800">
                    Approved by <strong>{s.approvedBy || s.onlineApprovedBy}</strong> at{' '}
                    {s.approvedAt || s.onlineApprovedAt}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </AccordionPanel>

      {/* Mandatory Reject Reason Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div className="font-bold text-red-700 text-base">
                Reject {rejectTarget.techName}&apos;s Request
              </div>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleConfirmReject(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Reject Reason (Mandatory) *
                </label>
                <textarea
                  required
                  rows={3}
                  maxLength={500}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Write exact reason (e.g. Photo proof blurry, DC Converter qty mismatch)..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="min-h-[42px] rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!rejectReason.trim() || busyId === rejectTarget.id}
                  className="min-h-[42px] rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  Confirm Reject
                </button>
              </div>
            </form>
          </div>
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
