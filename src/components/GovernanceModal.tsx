import React from 'react';
import { Shield, Lock, Scale, FileCheck, X, CheckCircle2, AlertTriangle } from 'lucide-react';

interface GovernanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'VIRTUAL_DEMO' | 'LIVE_COMPANY';
  liveTermsAccepted: boolean;
  onAcceptLiveTerms: () => void;
  isOpsAuthenticated: boolean;
}

export const GovernanceModal: React.FC<GovernanceModalProps> = ({
  isOpen,
  onClose,
  mode,
  liveTermsAccepted,
  onAcceptLiveTerms,
  isOpsAuthenticated,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="governance-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <Scale className="w-5 h-5 text-slate-900 shrink-0" />
            <h2 id="governance-modal-title" className="text-lg font-bold text-slate-900">
              Revfin RSA — Ownership, Legal &amp; Access Governance
            </h2>
          </div>
          <button
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 text-sm text-slate-700 leading-relaxed">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <span className="font-semibold text-slate-900">
                1. Platform Identity &amp; Live Sync State
              </span>
              <span className="text-xs font-mono text-slate-600">
                {mode === 'LIVE_COMPANY' ? 'Live Shared Backend' : 'Revfin RSA Operations'}
              </span>
            </div>
            <p className="text-slate-600">
              <strong>Revfin RSA</strong> coordinates EV roadside breakdowns across dedicated Rider
              intake (<span className="font-mono">/rider</span>) and role-protected Operations,
              Field Manager, Team Lead, and Technician portals with live GPS navigation and shared
              backend ticket sync.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-slate-900 font-semibold">
              <Shield className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>2. Access &amp; Hierarchy Control</span>
            </div>
            <p className="text-slate-600">
              Operations Managers control dynamic route zones, Field Managers, Team Leads, and Field
              Technicians. Employee removals require 2-step 5-character Security PIN authorization.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-slate-900 font-semibold">
              <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>3. Data Integrity &amp; Billing Audit</span>
            </div>
            <p className="text-slate-600">
              All tickets include verified GPS coordinates, allotment-age billing locks (&lt; 3 days
              = ₹0 with mandatory reason, below ₹199 audit reason + proof photo), locked UPI QR
              settlement, and live camera repair verification.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-slate-900 font-semibold">
              <FileCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>4. Operational Terms</span>
            </div>
            <p className="text-slate-600">
              Authenticated Operations Managers can export or manage active operational records
              across all fleet zones in real time.
            </p>
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            {liveTermsAccepted ? (
              <div className="flex items-center gap-2 text-emerald-700 font-medium text-xs">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Revfin RSA Operational Terms Active</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-amber-700 text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {isOpsAuthenticated
                    ? 'Signed in as Operations Manager.'
                    : 'Sign in to Operations Manager (/ops) to manage live fleet settings.'}
                </span>
              </div>
            )}

            <div className="flex items-center gap-3 shrink-0">
              {!liveTermsAccepted && (
                <button
                  onClick={() => {
                    onAcceptLiveTerms();
                    onClose();
                  }}
                  className="px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Acknowledge Terms
                </button>
              )}
              <button
                onClick={onClose}
                className="px-4 py-2.5 min-h-[44px] text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
