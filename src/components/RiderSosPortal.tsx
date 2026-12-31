import React, { useState } from 'react';
import {
  Phone,
  Video,
  Battery,
  AlertCircle,
  CheckCircle2,
  History,
  Bike,
  UserCheck,
  Upload,
  Loader2,
} from 'lucide-react';
import { AppDataset, GpsLocation, RiderProfile, RouteZone, RSATicket } from '../types';
import { WhatsAppDispatchPanel } from './WhatsAppDispatchPanel';
import { GpsLocationCapture } from './GpsLocationCapture';
import { AccordionPanel } from './AccordionPanel';

interface RiderSosPortalProps {
  dataset: AppDataset;
  onCreateSosTicket: (
    ticketData: {
      riderMobile: string;
      riderName: string;
      bikeId: string;
      batterySerialId: string;
      zone: RouteZone;
      gpsLocation: GpsLocation;
      videoFileName: string;
      videoPreviewUrl?: string;
      issueSummary: string;
    },
    isNewRider: boolean
  ) => RSATicket | Promise<RSATicket>;
  onNotify?: (type: 'success' | 'error', message: string) => void;
}

export const RiderSosPortal: React.FC<RiderSosPortalProps> = ({
  dataset,
  onCreateSosTicket,
  onNotify,
}) => {
  const [mobile, setMobile] = useState('');
  const [newRiderName, setNewRiderName] = useState('');
  const [newRiderBikeId, setNewRiderBikeId] = useState('');
  const [selectedZone, setSelectedZone] = useState<RouteZone>(
    dataset.zones[0] || 'Cyber City'
  );
  const [batterySerialId, setBatterySerialId] = useState('');
  const [issueSummary, setIssueSummary] = useState('');
  const [gpsLocation, setGpsLocation] = useState<GpsLocation | null>(null);
  const [videoFileName, setVideoFileName] = useState('');
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | undefined>(undefined);
  const [optionalSectionOpen, setOptionalSectionOpen] = useState(false);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lastCreatedTicketId, setLastCreatedTicketId] = useState<string | null>(null);

  const cleanMobile = mobile.replace(/\D/g, '').slice(0, 10);
  const isTenDigits = cleanMobile.length === 10;
  const matchedProfile: RiderProfile | undefined = isTenDigits
    ? dataset.riders[cleanMobile]
    : undefined;

  const hasValidGps =
    gpsLocation !== null &&
    Number.isFinite(gpsLocation.lat) &&
    Number.isFinite(gpsLocation.lng);

  const lastCreatedTicket = lastCreatedTicketId
    ? dataset.tickets.find((t) => t.id === lastCreatedTicketId)
    : undefined;

  const handleMobileChange = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 10);
    setMobile(digits);
    setSubmittedNotice(null);
    if (digits.length === 10 && dataset.riders[digits]) {
      setSelectedZone(dataset.riders[digits].zone);
    }
  };

  const handleZoneChange = (zone: RouteZone) => {
    setSelectedZone(zone);
  };

  const handleVideoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVideoFileName(file.name);
    const url = URL.createObjectURL(file);
    setVideoPreviewUrl(url);
  };

  const finalName = matchedProfile ? matchedProfile.name : newRiderName.trim();
  const finalBikeId = matchedProfile
    ? matchedProfile.bikeId
    : newRiderBikeId.trim().toUpperCase();

  const canSubmit =
    isTenDigits &&
    hasValidGps &&
    Boolean(finalName) &&
    Boolean(finalBikeId) &&
    Boolean(batterySerialId.trim());

  const handleSubmitSos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !gpsLocation || submitting) return;

    setSubmitting(true);
    setSubmitError(null);
    setSubmittedNotice(null);

    try {
      const created = await onCreateSosTicket(
        {
          riderMobile: cleanMobile,
          riderName: finalName,
          bikeId: finalBikeId,
          batterySerialId: batterySerialId.trim().toUpperCase(),
          zone: selectedZone,
          gpsLocation,
          videoFileName: videoFileName.trim(),
          videoPreviewUrl,
          issueSummary:
            issueSummary.trim() || 'EV Roadside Breakdown reported via Revfin RSA Rider Portal',
        },
        !matchedProfile
      );

      setLastCreatedTicketId(created.id);
      const notice = created.isAfter4PmQueued
        ? `SOS Ticket ${created.id} logged in Waiting List (#${
            created.waitingListPosition || 1
          }).`
        : `SOS Ticket ${created.id} submitted for ${created.zone}. Assistance dispatch initiated.`;
      setSubmittedNotice(notice);
      onNotify?.('success', notice);
      setBatterySerialId('');
      setIssueSummary('');
      setVideoFileName('');
      setVideoPreviewUrl(undefined);
      setGpsLocation(null);
      setOptionalSectionOpen(false);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not submit breakdown ticket. Please check your internet and retry.';
      setSubmitError(msg);
      onNotify?.('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5">
      <div className="space-y-1 border-b border-slate-100 pb-3.5">
        <div className="text-xs font-medium text-red-600">
          Revfin RSA · Roadside Breakdown Intake
        </div>
        <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-slate-900">
          Request EV Roadside Assistance
        </h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Enter your details and capture live GPS coordinates so a technician can navigate directly to your spot.
        </p>
      </div>

      <form onSubmit={(e) => void handleSubmitSos(e)} className="space-y-4">
        {/* 1. Rider 10-Digit Mobile Number */}
        <div>
          <label
            htmlFor="rider-mobile-input"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Rider 10-Digit Mobile Number <span className="text-red-600">*</span>
          </label>
          <div className="relative">
            <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="rider-mobile-input"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              value={cleanMobile}
              onChange={(e) => handleMobileChange(e.target.value)}
              placeholder="Enter 10-digit mobile number"
              className="w-full min-h-[48px] pl-10 pr-14 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono font-semibold tabular-nums text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              required
            />
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500 tabular-nums">
              {cleanMobile.length}/10
            </span>
          </div>
        </div>

        {/* 2. Returning Rider Profile OR New Rider Fields */}
        {isTenDigits && matchedProfile && (
          <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-900">
                <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Returning Rider</span>
              </div>
              <span className="font-mono text-emerald-800 tabular-nums">
                {matchedProfile.breakdownCount} past visits
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-emerald-200/70 text-xs">
              <div>
                <div className="text-slate-500">Rider</div>
                <div className="font-semibold text-slate-900 mt-0.5">{matchedProfile.name}</div>
              </div>
              <div>
                <div className="text-slate-500">EV Bike ID</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">
                  {matchedProfile.bikeId}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Default Zone</div>
                <div className="font-semibold text-slate-900 mt-0.5">{matchedProfile.zone}</div>
              </div>
            </div>

            {matchedProfile.pastBreakdowns.length > 0 && (
              <div className="pt-2 border-t border-emerald-200/70 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                  <History className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Recent History</span>
                </div>
                {matchedProfile.pastBreakdowns.map((item) => (
                  <div
                    key={item.ticketId}
                    className="text-xs text-slate-700 flex flex-wrap items-center justify-between gap-1"
                  >
                    <span>
                      <strong className="font-mono text-slate-900">{item.ticketId}</strong> ·{' '}
                      {item.issue}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">{item.date}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {isTenDigits && !matchedProfile && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Rider Full Name <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                value={newRiderName}
                onChange={(e) => setNewRiderName(e.target.value)}
                placeholder="Enter your full name"
                className="w-full min-h-[46px] px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                EV Bike Registration / ID <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <Bike className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={newRiderBikeId}
                  onChange={(e) => setNewRiderBikeId(e.target.value)}
                  placeholder="e.g. HR-26-EV-4092"
                  className="w-full min-h-[46px] pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono uppercase text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>
          </div>
        )}

        {/* 3. Zone & Battery Serial ID */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Route Zone <span className="text-red-600">*</span>
            </label>
            <select
              value={selectedZone}
              onChange={(e) => handleZoneChange(e.target.value as RouteZone)}
              className="w-full min-h-[46px] px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              {dataset.zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Battery Serial ID <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <Battery className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={batterySerialId}
                onChange={(e) => setBatterySerialId(e.target.value)}
                placeholder="Enter battery serial number"
                className="w-full min-h-[46px] pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono uppercase text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>
        </div>

        {/* 4. Mandatory Real Browser GPS Capture */}
        <GpsLocationCapture
          zone={selectedZone}
          gpsLocation={gpsLocation}
          onCapture={(loc) => setGpsLocation(loc)}
        />

        {/* 5. Collapsible Optional Breakdown Video & Issue Details */}
        <AccordionPanel
          title="Video & Issue Details (Optional)"
          subtitle={videoFileName || issueSummary ? 'Details added' : 'Tap to attach video or write fault note'}
          isOpen={optionalSectionOpen}
          onToggle={() => setOptionalSectionOpen((v) => !v)}
        >
          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Breakdown Video Clip (Optional)
              </label>
              <label className="flex items-center justify-between gap-2 min-h-[46px] px-3.5 py-2 bg-slate-50 hover:bg-slate-100 border border-dashed border-slate-300 rounded-xl cursor-pointer transition-colors">
                <div className="flex items-center gap-2 min-w-0">
                  <Video className="w-4 h-4 text-slate-500 shrink-0" />
                  <span
                    className={`text-xs truncate ${
                      videoFileName ? 'font-mono text-slate-900 font-medium' : 'text-slate-500'
                    }`}
                  >
                    {videoFileName || 'Tap to attach a short video'}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold shrink-0">
                  <Upload className="w-3 h-3" />
                  <span>Choose</span>
                </span>
                <input
                  type="file"
                  accept="video/*"
                  onChange={handleVideoFileChange}
                  className="hidden"
                />
              </label>
            </div>

            {videoPreviewUrl && (
              <div className="p-3 rounded-xl bg-slate-900 text-white space-y-1.5">
                <div className="text-xs font-mono text-slate-300 truncate">
                  Attached · {videoFileName}
                </div>
                <video
                  src={videoPreviewUrl}
                  controls
                  className="w-full max-h-44 rounded-lg bg-black object-contain"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Breakdown Issue Summary
              </label>
              <input
                type="text"
                value={issueSummary}
                onChange={(e) => setIssueSummary(e.target.value)}
                placeholder="Describe motor, throttle, brake, or BMS error code..."
                className="w-full min-h-[46px] px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>
        </AccordionPanel>

        {submittedNotice && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-xs font-semibold text-emerald-950">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{submittedNotice}</span>
          </div>
        )}

        {submitError && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2.5 text-xs font-semibold text-rose-900">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        {/* Submit Button with Mandatory Real GPS Lock + Double-Submit Protection */}
        <div className="space-y-2 pt-1">
          <button
            type="submit"
            disabled={!canSubmit || submitting}
            className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>
              {submitting ? 'Submitting SOS Ticket...' : 'Submit Emergency Breakdown Ticket'}
            </span>
          </button>

          {!hasValidGps && (
            <p className="text-xs font-medium text-amber-700 text-center">
              Please capture your live GPS location before submitting the ticket.
            </p>
          )}
        </div>
      </form>

      {lastCreatedTicket && (
        <div className="pt-4 border-t border-slate-100 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Ticket <strong className="font-mono text-slate-900">{lastCreatedTicket.id}</strong>{' '}
              logged for <strong className="text-slate-900">{lastCreatedTicket.zone}</strong>
            </span>
            <span className="font-mono tabular-nums text-slate-500">
              GPS: {lastCreatedTicket.gpsLocation.lat.toFixed(4)},{' '}
              {lastCreatedTicket.gpsLocation.lng.toFixed(4)}
            </span>
          </div>
          <WhatsAppDispatchPanel ticket={lastCreatedTicket} />
        </div>
      )}
    </div>
  );
};
