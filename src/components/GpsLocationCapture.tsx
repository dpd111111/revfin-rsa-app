import React, { useState } from 'react';
import {
  MapPin,
  Navigation,
  Loader2,
  CheckCircle2,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import { GpsLocation, RouteZone } from '../types';
import { buildGoogleMapsUrl } from '../mockData';

interface GpsLocationCaptureProps {
  zone?: RouteZone;
  gpsLocation: GpsLocation | null;
  onCapture: (location: GpsLocation | null) => void;
  compact?: boolean;
}

async function reverseGeocodeAddress(lat: number, lng: number): Promise<string> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`;

    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return `GPS Coordinates (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
    }

    const data = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string>;
    };

    if (data.address) {
      const a = data.address;
      const parts = [
        a.road || a.pedestrian || a.neighbourhood || a.suburb,
        a.suburb && a.suburb !== a.neighbourhood ? a.suburb : a.quarter || a.locality,
        a.city || a.town || a.village || a.county,
        a.state,
        a.postcode,
      ].filter((v): v is string => Boolean(v && v.trim()));

      if (parts.length >= 2) {
        return Array.from(new Set(parts)).join(', ');
      }
    }

    if (typeof data.display_name === 'string' && data.display_name.trim()) {
      return data.display_name.trim();
    }

    return `GPS Coordinates (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
  } catch {
    return `GPS Coordinates (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
  } finally {
    window.clearTimeout(timer);
  }
}

export const GpsLocationCapture: React.FC<GpsLocationCaptureProps> = ({
  gpsLocation,
  onCapture,
  compact = false,
}) => {
  const [fetching, setFetching] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const handleCaptureGps = () => {
    setGpsError(null);

    if (!('geolocation' in navigator)) {
      onCapture(null);
      setGpsError(
        'Real GPS blocked or unavailable. Please allow Location Permission in your browser or open the Rider link directly in Chrome/Safari.'
      );
      return;
    }

    setFetching(true);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));

        if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
          onCapture(null);
          setGpsError(
            'Real GPS returned invalid coordinates. Please ensure device Location/GPS is turned on and try again.'
          );
          setFetching(false);
          return;
        }

        void reverseGeocodeAddress(lat, lng).then((resolvedAddress) => {
          onCapture({
            lat,
            lng,
            address: resolvedAddress,
          });
          setGpsError(null);
          setFetching(false);
        });
      },
      (err) => {
        // NEVER fall back to fake or default zone coordinates — keep Submit button LOCKED
        onCapture(null);
        setFetching(false);

        if (err.code === err.PERMISSION_DENIED) {
          setGpsError(
            'Real GPS blocked or unavailable. Please allow Location Permission in your browser or open the Rider link directly in Chrome/Safari.'
          );
        } else if (err.code === err.TIMEOUT) {
          setGpsError(
            'Real GPS request timed out. Please turn on high-accuracy Location/GPS, move outdoors if needed, and tap Refresh / Capture GPS again.'
          );
        } else {
          setGpsError(
            'Real GPS blocked or unavailable. Please allow Location Permission in your browser or open the Rider link directly in Chrome/Safari.'
          );
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const hasValidGps =
    gpsLocation !== null &&
    Number.isFinite(gpsLocation.lat) &&
    Number.isFinite(gpsLocation.lng) &&
    (gpsLocation.lat !== 0 || gpsLocation.lng !== 0);

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-xs font-semibold text-slate-700">
          Live GPS Location <span className="text-red-600">*</span>
        </label>
        <button
          type="button"
          onClick={handleCaptureGps}
          disabled={fetching}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          {fetching ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Navigation className="w-3.5 h-3.5" />
          )}
          <span>{fetching ? 'Locating real GPS...' : 'Refresh / Capture GPS'}</span>
        </button>
      </div>

      {gpsError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2 text-xs font-medium text-red-800">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{gpsError}</span>
        </div>
      )}

      {hasValidGps && gpsLocation ? (
        <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <div className="space-y-0.5 min-w-0">
            <div className="inline-flex flex-wrap items-center gap-1.5 font-semibold text-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>GPS Captured ✅</span>
              <span className="font-mono text-[11px] text-emerald-900 tabular-nums">
                ({gpsLocation.lat.toFixed(5)}, {gpsLocation.lng.toFixed(5)})
              </span>
            </div>
            <div className="text-slate-700 leading-snug">{gpsLocation.address}</div>
          </div>

          <a
            href={buildGoogleMapsUrl(gpsLocation.lat, gpsLocation.lng)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-emerald-800 hover:text-emerald-950 font-semibold underline shrink-0 whitespace-nowrap"
          >
            <span>Verify on Map</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      ) : (
        !gpsError && (
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center gap-2 text-xs text-amber-900">
            <MapPin className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              GPS not captured yet. Tap &ldquo;Refresh / Capture GPS&rdquo; to lock your real location.
            </span>
          </div>
        )
      )}
    </div>
  );
};
