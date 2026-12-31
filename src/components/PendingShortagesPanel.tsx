import React, { useState } from 'react';
import { ShieldAlert, CheckCircle2, Loader2 } from 'lucide-react';
import { LocalInventoryHandlers, PendingShortage } from '../types';
import { resolvePendingShortage } from '../services/inventoryService';
import { getDaysPending } from '../utils/istTime';
import { AccordionPanel } from './AccordionPanel';

interface PendingShortagesPanelProps {
  shortages: PendingShortage[];
  managerName: string;
  isCloudReady?: boolean;
  onNotify?: (type: 'success' | 'error', message: string) => void;
  localHandlers?: LocalInventoryHandlers;
}

export const PendingShortagesPanel: React.FC<PendingShortagesPanelProps> = ({
  shortages,
  managerName,
  onNotify,
  localHandlers,
}) => {
  const [openPending, setOpenPending] = useState(true);
  const [openResolved, setOpenResolved] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; message: string } | null>(null);

  const pendingItems = shortages.filter((s) => s.status === 'pending');
  const resolvedItems = shortages.filter((s) => s.status === 'resolved');

  const handleResolve = async (item: PendingShortage) => {
    if (busyId) return;
    setBusyId(item.id);
    setToast(null);
    try {
      await (localHandlers?.resolveShortage ?? resolvePendingShortage)(item, managerName);
      const msg = `Marked "${item.itemName}" (${item.techName}) as resolved.`;
      setToast({ ok: true, message: msg });
      onNotify?.('success', msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to resolve shortage.';
      setToast({ ok: false, message: msg });
      onNotify?.('error', msg);
    } finally {
      setBusyId(null);
    }
  };

  const typeLabel = (t: PendingShortage['itemType']) => {
    if (t === 'TOOL') return 'Tool';
    if (t === 'NEW_PART') return 'New Part';
    return 'Defective Part';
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
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast(null)} className="underline shrink-0">
            OK
          </button>
        </div>
      )}

      <AccordionPanel
        title="Active Pending Shortages"
        subtitle="Permanent until resolved — NOT auto-deleted after 30 days"
        countLabel={`${pendingItems.length}`}
        isOpen={openPending}
        onToggle={() => setOpenPending((v) => !v)}
      >
        {pendingItems.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            No pending tool or spare part shortages. All clear!
          </div>
        ) : (
          <div className="space-y-3">
            {pendingItems.map((item) => {
              const days = getDaysPending(item.createdAtMs);
              return (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-300 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0" />
                        <span>{item.itemName}</span>
                        <span className="text-[11px] font-semibold text-rose-800">
                          · {typeLabel(item.itemType)} · Qty {item.shortageQty}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-700">
                        Technician: <strong>{item.techName}</strong> ({item.techMobile}) · Shift:{' '}
                        {item.shiftDate}
                      </div>
                    </div>

                    <span className="px-2.5 py-1 rounded-full bg-red-600 text-white text-[11px] font-bold whitespace-nowrap shrink-0">
                      Pending since {days} {days === 1 ? 'day' : 'days'} — not refunded
                    </span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-rose-200 text-rose-950">
                    <strong>Reason / Remark:</strong> {item.reason}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleResolve(item)}
                      className="min-h-[38px] px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5"
                    >
                      {busyId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>Mark Resolved</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </AccordionPanel>

      <AccordionPanel
        title="Resolved Shortages History"
        countLabel={`${resolvedItems.length}`}
        isOpen={openResolved}
        onToggle={() => setOpenResolved((v) => !v)}
      >
        {resolvedItems.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            No resolved shortages yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {resolvedItems.map((item) => (
              <div key={item.id} className="py-2.5 first:pt-0 last:pb-0 text-xs space-y-0.5">
                <div className="font-semibold text-slate-900">
                  {item.itemName} ({typeLabel(item.itemType)}, Qty {item.shortageQty}) —{' '}
                  {item.techName}
                </div>
                <div className="text-[11px] text-emerald-700">
                  Resolved by <strong>{item.resolvedBy}</strong> at {item.resolvedAt} · Remark:{' '}
                  {item.reason}
                </div>
              </div>
            ))}
          </div>
        )}
      </AccordionPanel>
    </div>
  );
};
