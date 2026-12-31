import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  FlaskConical,
  LogOut,
  Radio,
  RotateCcw,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  AppDataset,
  DailySession,
  GpsLocation,
  LocalInventoryHandlers,
  ManagerSession,
  MasterPart,
  MasterTool,
  OnFieldManager,
  PendingShortage,
  ROUTE_ZONES,
  RouteZone,
  RSATicket,
  TeamLead,
  Technician,
  TicketRaisedBy,
  UsedPartEntry,
} from '../types';
import { buildGoogleMapsUrl } from '../mockData';
import { hashPasswordWithSalt } from '../utils/crypto';
import { getIstDateKey, getIstTimeDisplay } from '../utils/istTime';
import { OpsManagerPortal } from './OpsManagerPortal';
import { FieldManagerPortal } from './FieldManagerPortal';
import { TechnicianPortal } from './TechnicianPortal';
import { RiderSosPortal } from './RiderSosPortal';
import { ToastHost, ToastItem } from './ToastHost';

const SANDBOX_STORAGE_KEY = 'revfin_rsa_local_sandbox_v1';

type SandboxTab = 'ops' | 'field' | 'tech' | 'rider';

interface SandboxState {
  dataset: AppDataset;
  masterTools: MasterTool[];
  masterParts: MasterPart[];
  dailySessions: DailySession[];
  pendingShortages: PendingShortage[];
}

const SANDBOX_DEFAULT_TOOLS: readonly { id: string; name: string; category: string }[] = [
  { id: 'tool_dt830d_multimeter', name: 'DT830D Multimeter', category: 'Electrical' },
  { id: 'tool_t_wrench_8_10_12', name: '8mm/10mm/12mm T-Wrench', category: 'Wrenches' },
  { id: 'tool_screwdriver_set', name: 'Screwdriver Set', category: 'General' },
  { id: 'tool_wire_cutter', name: 'Wire Cutter', category: 'Electrical' },
  { id: 'tool_nose_pliers', name: 'Nose Pliers', category: 'Pliers' },
  { id: 'tool_combination_pliers', name: 'Combination Pliers', category: 'Pliers' },
  { id: 'tool_allen_key_set', name: 'Allen Key Set', category: 'General' },
  { id: 'tool_soldering_iron', name: 'Soldering Iron', category: 'Electrical' },
  { id: 'tool_insulation_tape', name: 'Insulation Tape', category: 'Consumables' },
  { id: 'tool_zip_ties', name: 'Zip Ties', category: 'Consumables' },
  { id: 'tool_thimble_crimper', name: 'Thimble Crimper', category: 'Electrical' },
  { id: 'tool_spanner_set', name: 'Spanner Set', category: 'Wrenches' },
  { id: 'tool_tyre_lever', name: 'Tyre Lever', category: 'Tyre' },
  { id: 'tool_puncture_kit', name: 'Puncture Kit', category: 'Tyre' },
];

const SANDBOX_DEFAULT_PARTS: readonly { id: string; name: string; category: string }[] = [
  { id: 'part_controller', name: 'Controller', category: 'Powertrain' },
  { id: 'part_dc_dc_converter', name: 'DC-DC Converter', category: 'Electrical' },
  { id: 'part_throttle', name: 'Throttle/Accelerator', category: 'Controls' },
  { id: 'part_mcb', name: 'MCB', category: 'Electrical' },
  { id: 'part_main_wiring_loom', name: 'Main Wiring Loom', category: 'Electrical' },
  { id: 'part_brake_switch_lever', name: 'Brake Switch/Lever', category: 'Brakes' },
  { id: 'part_hall_sensor', name: 'Hall Sensor', category: 'Powertrain' },
  { id: 'part_bldc_hub_motor', name: 'BLDC Hub Motor', category: 'Powertrain' },
  { id: 'part_digital_display', name: 'Digital Display/Meter', category: 'Controls' },
  { id: 'part_charger_port', name: 'Charger Port/Socket', category: 'Electrical' },
  { id: 'part_junction_box', name: 'Junction Box/Thimble Box', category: 'Electrical' },
  { id: 'part_disc_brake_pads', name: 'Disc Brake Pads', category: 'Brakes' },
  { id: 'part_brake_shoes', name: 'Brake Shoes', category: 'Brakes' },
  { id: 'part_headlight_assembly', name: 'Headlight Bulb/Assembly', category: 'Lighting' },
  { id: 'part_indicator_set', name: 'Indicator Set', category: 'Lighting' },
  { id: 'part_horn', name: 'Horn', category: 'Controls' },
  { id: 'part_combination_switch', name: 'Combination Switch', category: 'Controls' },
  { id: 'part_rear_axle_nut', name: 'Rear Axle/Nut', category: 'Chassis' },
  { id: 'part_side_stand_sensor', name: 'Side Stand Sensor', category: 'Controls' },
  { id: 'part_converter_fuse', name: 'Converter Fuse', category: 'Electrical' },
];

const SANDBOX_FM_ID = 'FM-SANDBOX-1';
const SANDBOX_TL_ID = 'TL-SANDBOX-1';
const SANDBOX_TECH_ID = 'TECH-SANDBOX-1';

function createInitialSandboxState(): SandboxState {
  const now = Date.now();
  return {
    dataset: {
      zones: [...ROUTE_ZONES],
      riders: {},
      fieldManagers: [
        {
          id: SANDBOX_FM_ID,
          name: 'Test Field Manager',
          mobile: '9000000001',
          zone: 'Cyber City',
          requireFirstTimeSetup: false,
          createdAt: 'Local Sandbox',
        },
      ],
      teamLeads: [
        {
          id: SANDBOX_TL_ID,
          name: 'Test Team Lead',
          mobile: '9000000002',
          zone: 'Cyber City',
          createdAt: 'Local Sandbox',
        },
      ],
      technicians: [
        {
          id: SANDBOX_TECH_ID,
          name: 'Test Technician',
          mobile: '9000000003',
          zone: 'Cyber City',
          requireFirstTimeSetup: false,
          ratingAvg: 5.0,
          ratingCount: 0,
          distanceKm: 1.2,
          createdAt: 'Local Sandbox',
        },
      ],
      tickets: [],
    },
    masterTools: SANDBOX_DEFAULT_TOOLS.map((t) => ({
      ...t,
      addedBy: 'Sandbox Default',
      addedByRole: 'SYSTEM',
      active: true,
      createdAtMs: now,
    })),
    masterParts: SANDBOX_DEFAULT_PARTS.map((p) => ({
      ...p,
      addedBy: 'Sandbox Default',
      addedByRole: 'SYSTEM',
      active: true,
      createdAtMs: now,
    })),
    dailySessions: [],
    pendingShortages: [],
  };
}

function loadSandboxState(): SandboxState {
  try {
    const raw = window.localStorage.getItem(SANDBOX_STORAGE_KEY);
    if (!raw) return createInitialSandboxState();
    const parsed = JSON.parse(raw) as Partial<SandboxState>;
    if (!parsed || !parsed.dataset || !Array.isArray(parsed.masterTools) || !Array.isArray(parsed.masterParts)) {
      return createInitialSandboxState();
    }
    return {
      dataset: parsed.dataset,
      masterTools: parsed.masterTools,
      masterParts: parsed.masterParts,
      dailySessions: Array.isArray(parsed.dailySessions) ? parsed.dailySessions : [],
      pendingShortages: Array.isArray(parsed.pendingShortages) ? parsed.pendingShortages : [],
    };
  } catch {
    return createInitialSandboxState();
  }
}

function slugId(prefix: string, name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return `${prefix}_${clean || 'item'}_${Math.floor(1000 + Math.random() * 8999)}`;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read selected image locally.'));
    reader.readAsDataURL(file);
  });
}

interface LocalTestSandboxProps {
  onExitToLive: () => void;
}

/**
 * 100% Isolated Local-Storage Testing Sandbox (/test).
 * ZERO imports from Firebase, backend APIs, Render API, WhatsApp API, or Google Sheets.
 * Every action persists strictly inside browser localStorage under revfin_rsa_local_sandbox_v1.
 */
export const LocalTestSandbox: React.FC<LocalTestSandboxProps> = ({ onExitToLive }) => {
  const [state, setState] = useState<SandboxState>(() => loadSandboxState());
  const [tab, setTab] = useState<SandboxTab>('ops');
  const [confirmReset, setConfirmReset] = useState(false);

  // Pre-authenticated local sandbox sessions (user can also Sign Out / Sign In to test auth UX)
  const [opsSession, setOpsSession] = useState<ManagerSession | null>({
    username: 'Test Ops Manager',
    role: 'OPS_MANAGER_CREDENTIAL',
    expiresAt: '',
  });
  const [loggedInFmId, setLoggedInFmId] = useState<string | null>(SANDBOX_FM_ID);
  const [loggedInTlId, setLoggedInTlId] = useState<string | null>(SANDBOX_TL_ID);
  const [loggedInTechId, setLoggedInTechId] = useState<string | null>(SANDBOX_TECH_ID);

  // Toast feedback
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(1);
  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);
  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist every change strictly to browser localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast('error', 'Browser local storage is full. Reset test data or use smaller photos.');
    }
  }, [state, showToast]);

  const handleResetSandbox = () => {
    const fresh = createInitialSandboxState();
    setState(fresh);
    setOpsSession({
      username: 'Test Ops Manager',
      role: 'OPS_MANAGER_CREDENTIAL',
      expiresAt: '',
    });
    setLoggedInFmId(SANDBOX_FM_ID);
    setLoggedInTlId(SANDBOX_TL_ID);
    setLoggedInTechId(SANDBOX_TECH_ID);
    setConfirmReset(false);
    try {
      window.localStorage.removeItem(SANDBOX_STORAGE_KEY);
    } catch {
      // ignore
    }
    showToast('success', 'Local test data reset cleanly.');
  };

  const getTechActiveCount = useCallback(
    (techId: string, ds: AppDataset = state.dataset) =>
      ds.tickets.filter(
        (t) =>
          t.assignedTechId === techId &&
          t.status !== 'COMPLETED' &&
          t.status !== 'BATTERY_SWAP_DISPATCHED'
      ).length,
    [state.dataset]
  );

  // Local-only inventory & approval handlers (ZERO cloud calls)
  const localHandlers = useMemo<LocalInventoryHandlers>(
    () => ({
      addTool: async ({ name, category, addedBy, addedByRole }) => {
        const clean = name.trim().slice(0, 120);
        if (!clean) return { ok: false, message: 'Enter a valid tool name.' };
        const tool: MasterTool = {
          id: slugId('tool', clean),
          name: clean,
          category: (category || 'Custom').trim().slice(0, 60) || 'Custom',
          addedBy: addedBy || 'Tester',
          addedByRole,
          active: true,
          createdAtMs: Date.now(),
        };
        setState((prev) => ({
          ...prev,
          masterTools: [...prev.masterTools, tool].sort((a, b) => a.name.localeCompare(b.name)),
        }));
        return { ok: true, message: `Tool "${clean}" saved to local storage.` };
      },

      addPart: async ({ name, category, addedBy, addedByRole }) => {
        const clean = name.trim().slice(0, 120);
        if (!clean) return { ok: false, message: 'Enter a valid spare part name.' };
        const part: MasterPart = {
          id: slugId('part', clean),
          name: clean,
          category: (category || 'Custom').trim().slice(0, 60) || 'Custom',
          addedBy: addedBy || 'Tester',
          addedByRole,
          active: true,
          createdAtMs: Date.now(),
        };
        setState((prev) => ({
          ...prev,
          masterParts: [...prev.masterParts, part].sort((a, b) => a.name.localeCompare(b.name)),
        }));
        return { ok: true, message: `Part "${clean}" saved to local storage.` };
      },

      uploadPhoto: async (file) => {
        const url = await fileToDataUrl(file);
        return {
          url,
          expiresAtIso: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
        };
      },

      submitGoOnline: async ({ tech, shiftDate, selectedTools, issuedParts, photoUrl, photoExpiresAtIso }) => {
        const sessionId = `${tech.id}_${shiftDate}`;
        const now = Date.now();
        setState((prev) => {
          const existingIdx = prev.dailySessions.findIndex((s) => s.id === sessionId);
          const nextSession: DailySession =
            existingIdx >= 0
              ? {
                  ...prev.dailySessions[existingIdx],
                  status: 'PENDING_ONLINE_APPROVAL',
                  pendingType: 'ONLINE',
                  rejectContext: '',
                  rejectReason: '',
                  issuedTools: selectedTools,
                  issuedParts,
                  onlinePhotoUrl: photoUrl,
                  onlinePhotoExpiresAt: photoExpiresAtIso,
                  updatedAtMs: now,
                }
              : {
                  id: sessionId,
                  techId: tech.id,
                  techName: tech.name,
                  techMobile: tech.mobile,
                  zone: tech.zone,
                  shiftDate,
                  status: 'PENDING_ONLINE_APPROVAL',
                  pendingType: 'ONLINE',
                  rejectContext: '',
                  rejectReason: '',
                  issuedTools: selectedTools,
                  returnedTools: [],
                  missingTools: [],
                  issuedParts,
                  returnedParts: [],
                  onlinePhotoUrl: photoUrl,
                  onlinePhotoExpiresAt: photoExpiresAtIso,
                  createdAtMs: now,
                  updatedAtMs: now,
                };
          const list =
            existingIdx >= 0
              ? prev.dailySessions.map((s, i) => (i === existingIdx ? nextSession : s))
              : [nextSession, ...prev.dailySessions];
          return { ...prev, dailySessions: list };
        });
      },

      submitGoOffline: async ({
        session,
        returnedTools,
        missingTools,
        returnedParts,
        defectivePhotoUrl,
        defectivePhotoExpiresAtIso,
      }) => {
        const now = Date.now();
        setState((prev) => ({
          ...prev,
          dailySessions: prev.dailySessions.map((s) =>
            s.id === session.id
              ? {
                  ...s,
                  status: 'PENDING_OFFLINE_APPROVAL',
                  pendingType: 'OFFLINE',
                  rejectContext: '',
                  rejectReason: '',
                  returnedTools,
                  missingTools,
                  returnedParts,
                  offlineDefectivePhotoUrl: defectivePhotoUrl ?? s.offlineDefectivePhotoUrl,
                  offlinePhotoExpiresAt: defectivePhotoExpiresAtIso ?? s.offlinePhotoExpiresAt,
                  updatedAtMs: now,
                }
              : s
          ),
        }));
      },

      approveSession: async ({ session, managerName, managerRole }) => {
        const isOnline = session.pendingType === 'ONLINE';
        const stamp = `${getIstDateKey()} ${getIstTimeDisplay()}`;
        const now = Date.now();

        setState((prev) => {
          const nextSessions = prev.dailySessions.map((s) =>
            s.id === session.id
              ? {
                  ...s,
                  status: (isOnline ? 'ONLINE' : 'OFFLINE') as DailySession['status'],
                  pendingType: '' as DailySession['pendingType'],
                  rejectContext: '' as DailySession['rejectContext'],
                  rejectReason: '',
                  approvedBy: managerName,
                  approvedByRole: managerRole,
                  approvedAt: stamp,
                  onlineApprovedBy: isOnline ? managerName : s.onlineApprovedBy,
                  onlineApprovedAt: isOnline ? stamp : s.onlineApprovedAt,
                  offlineApprovedBy: !isOnline ? managerName : s.offlineApprovedBy,
                  offlineApprovedAt: !isOnline ? stamp : s.offlineApprovedAt,
                  updatedAtMs: now,
                }
              : s
          );

          const newShortages: PendingShortage[] = [];
          if (!isOnline) {
            for (const mt of session.missingTools) {
              newShortages.push({
                id: slugId('sh_tool', mt.toolName),
                sessionId: session.id,
                techId: session.techId,
                techName: session.techName,
                techMobile: session.techMobile,
                shiftDate: session.shiftDate,
                itemId: slugId('tool', mt.toolName),
                itemName: mt.toolName,
                itemType: 'TOOL',
                shortageQty: 1,
                reason: mt.reason || 'Tool not returned',
                status: 'pending',
                createdAtMs: now,
                updatedAtMs: now,
              });
            }
            for (const rp of session.returnedParts) {
              if (rp.shortageNewQty > 0) {
                newShortages.push({
                  id: slugId('sh_new', rp.partId),
                  sessionId: session.id,
                  techId: session.techId,
                  techName: session.techName,
                  techMobile: session.techMobile,
                  shiftDate: session.shiftDate,
                  itemId: rp.partId,
                  itemName: rp.partName,
                  itemType: 'NEW_PART',
                  shortageQty: rp.shortageNewQty,
                  reason: rp.shortageReason || 'Unused new part short',
                  status: 'pending',
                  createdAtMs: now,
                  updatedAtMs: now,
                });
              }
              if (rp.shortageDefectiveQty > 0) {
                newShortages.push({
                  id: slugId('sh_def', rp.partId),
                  sessionId: session.id,
                  techId: session.techId,
                  techName: session.techName,
                  techMobile: session.techMobile,
                  shiftDate: session.shiftDate,
                  itemId: rp.partId,
                  itemName: rp.partName,
                  itemType: 'DEFECTIVE_PART',
                  shortageQty: rp.shortageDefectiveQty,
                  reason: rp.shortageReason || 'Old defective part not returned',
                  status: 'pending',
                  createdAtMs: now,
                  updatedAtMs: now,
                });
              }
            }
          }

          return {
            ...prev,
            dailySessions: nextSessions,
            pendingShortages: [...newShortages, ...prev.pendingShortages],
          };
        });
      },

      rejectSession: async ({ session, managerName, reason }) => {
        const rejectContext = session.pendingType || 'ONLINE';
        const stamp = `${getIstDateKey()} ${getIstTimeDisplay()}`;
        const now = Date.now();
        setState((prev) => ({
          ...prev,
          dailySessions: prev.dailySessions.map((s) =>
            s.id === session.id
              ? {
                  ...s,
                  status: 'REJECTED',
                  pendingType: '',
                  rejectContext,
                  rejectReason: reason,
                  rejectedBy: managerName,
                  rejectedAt: stamp,
                  updatedAtMs: now,
                }
              : s
          ),
        }));
      },

      resolveShortage: async (shortage, managerName) => {
        const stamp = `${getIstDateKey()} ${getIstTimeDisplay()}`;
        setState((prev) => ({
          ...prev,
          pendingShortages: prev.pendingShortages.map((sh) =>
            sh.id === shortage.id
              ? {
                  ...sh,
                  status: 'resolved',
                  resolvedBy: managerName,
                  resolvedAt: stamp,
                  updatedAtMs: Date.now(),
                }
              : sh
          ),
        }));
      },

      sendDirectAlert: async ({ to, templateName }) => ({
        ok: true,
        message: `[Testing Mode] Simulated WhatsApp "${templateName}" to ${to} (no external message sent).`,
      }),
    }),
    []
  );

  // Local ticket CRUD
  const createLocalTicket = (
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
    raisedBy: TicketRaisedBy,
    raisedByLabel: string
  ): RSATicket => {
    const id = `TEST-${Math.floor(1000 + Math.random() * 8999)}`;
    const existingProfile = state.dataset.riders[ticketData.riderMobile];
    const allotmentDays = existingProfile?.vehicleAllotmentDays ?? 2;
    const newTicket: RSATicket = {
      id,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      updatedAt: 'Just now',
      shiftDate: getIstDateKey(),
      riderMobile: ticketData.riderMobile,
      riderName: ticketData.riderName,
      bikeId: ticketData.bikeId,
      batterySerialId: ticketData.batterySerialId,
      zone: ticketData.zone,
      vehicleAllotmentDays: allotmentDays,
      gpsLocation: ticketData.gpsLocation,
      googleMapsUrl: buildGoogleMapsUrl(ticketData.gpsLocation.lat, ticketData.gpsLocation.lng),
      videoFileName: ticketData.videoFileName,
      videoPreviewUrl: ticketData.videoPreviewUrl,
      issueSummary: ticketData.issueSummary,
      status: 'NEW_PENDING_BATTERY_CHECK',
      repairChargeAmount: allotmentDays < 3 ? 0 : 220,
      raisedBy,
      raisedByLabel,
      whatsappApiStatus: 'CANCELLED',
      whatsappApiNotice: 'Testing Mode: saved locally only (no cloud/WhatsApp call).',
    };

    setState((prev) => {
      const existingRider = prev.dataset.riders[ticketData.riderMobile];
      const updatedRider = existingRider
        ? { ...existingRider, breakdownCount: existingRider.breakdownCount + 1 }
        : {
            mobile: ticketData.riderMobile,
            name: ticketData.riderName,
            bikeId: ticketData.bikeId,
            zone: ticketData.zone,
            vehicleAllotmentDays: 2,
            breakdownCount: 1,
            pastBreakdowns: [],
          };
      return {
        ...prev,
        dataset: {
          ...prev.dataset,
          riders: { ...prev.dataset.riders, [ticketData.riderMobile]: updatedRider },
          tickets: [newTicket, ...prev.dataset.tickets],
        },
      };
    });

    return newTicket;
  };

  const patchTicket = (ticketId: string, patch: Partial<RSATicket>) => {
    setState((prev) => ({
      ...prev,
      dataset: {
        ...prev.dataset,
        tickets: prev.dataset.tickets.map((t) =>
          t.id === ticketId ? { ...t, ...patch, updatedAt: 'Just now' } : t
        ),
      },
    }));
  };

  // Team & Zone CRUD (localStorage only)
  const handleAddZone = (rawZoneName: string) => {
    const cleanZone = rawZoneName.trim();
    if (!cleanZone) return { ok: false, message: 'Enter a valid zone name.' };
    if (state.dataset.zones.some((z) => z.toLowerCase() === cleanZone.toLowerCase())) {
      return { ok: false, message: `Zone "${cleanZone}" already exists.` };
    }
    setState((prev) => ({
      ...prev,
      dataset: { ...prev.dataset, zones: [...prev.dataset.zones, cleanZone] },
    }));
    showToast('success', `Zone "${cleanZone}" saved locally.`);
    return { ok: true, message: `Zone "${cleanZone}" added locally.` };
  };

  const handleAddFieldManager = (manager: Omit<OnFieldManager, 'id' | 'createdAt'>) => {
    const newId = `FM-T-${Date.now().toString().slice(-5)}`;
    const baseFm: OnFieldManager = { ...manager, id: newId, createdAt: 'Local Sandbox' };
    setState((prev) => ({
      ...prev,
      dataset: { ...prev.dataset, fieldManagers: [...prev.dataset.fieldManagers, baseFm] },
    }));
    if (manager.password) {
      void hashPasswordWithSalt(manager.password).then(({ hash, salt }) => {
        setState((prev) => ({
          ...prev,
          dataset: {
            ...prev.dataset,
            fieldManagers: prev.dataset.fieldManagers.map((fm) =>
              fm.id === newId
                ? { ...fm, password: undefined, passwordHash: hash, passwordSalt: salt, requireFirstTimeSetup: false }
                : fm
            ),
          },
        }));
      });
    }
    showToast('success', `Field Manager ${manager.name} saved locally.`);
  };

  const handleResetFieldManagerPassword = (managerId: string) => {
    setState((prev) => ({
      ...prev,
      dataset: {
        ...prev.dataset,
        fieldManagers: prev.dataset.fieldManagers.map((fm) =>
          fm.id === managerId
            ? { ...fm, password: undefined, passwordHash: undefined, passwordSalt: undefined, requireFirstTimeSetup: true }
            : fm
        ),
      },
    }));
    if (loggedInFmId === managerId) setLoggedInFmId(null);
    showToast('success', 'Password reset locally.');
  };

  const handleRemoveFieldManager = (managerId: string) => {
    setState((prev) => ({
      ...prev,
      dataset: {
        ...prev.dataset,
        fieldManagers: prev.dataset.fieldManagers.filter((fm) => fm.id !== managerId),
      },
    }));
    if (loggedInFmId === managerId) setLoggedInFmId(null);
    showToast('success', 'Field Manager removed locally.');
  };

  const handleAddTeamLead = (tl: Omit<TeamLead, 'createdAt'>) => {
    const cleanId = tl.id.trim().toUpperCase();
    if (state.dataset.teamLeads.some((item) => item.id.toLowerCase() === cleanId.toLowerCase())) {
      return { ok: false, message: `TL ID "${cleanId}" already exists.` };
    }
    const newTl: TeamLead = { ...tl, id: cleanId, createdAt: 'Local Sandbox' };
    setState((prev) => ({
      ...prev,
      dataset: { ...prev.dataset, teamLeads: [...prev.dataset.teamLeads, newTl] },
    }));
    if (tl.password) {
      void hashPasswordWithSalt(tl.password).then(({ hash, salt }) => {
        setState((prev) => ({
          ...prev,
          dataset: {
            ...prev.dataset,
            teamLeads: prev.dataset.teamLeads.map((item) =>
              item.id === cleanId
                ? { ...item, password: undefined, passwordHash: hash, passwordSalt: salt }
                : item
            ),
          },
        }));
      });
    }
    showToast('success', `Team Lead ${tl.name} saved locally.`);
    return { ok: true, message: `Added Team Lead ${tl.name} (${cleanId}) locally.` };
  };

  const handleRemoveTeamLead = (tlId: string) => {
    setState((prev) => ({
      ...prev,
      dataset: {
        ...prev.dataset,
        teamLeads: prev.dataset.teamLeads.filter((tl) => tl.id !== tlId),
      },
    }));
    if (loggedInTlId === tlId) setLoggedInTlId(null);
    showToast('success', 'Team Lead removed locally.');
  };

  const handleAddTechnician = (
    tech: Omit<Technician, 'id' | 'createdAt' | 'ratingAvg' | 'ratingCount' | 'distanceKm'>
  ) => {
    const newId = `TECH-T-${Date.now().toString().slice(-5)}`;
    const newTech: Technician = {
      ...tech,
      id: newId,
      ratingAvg: 5.0,
      ratingCount: 0,
      distanceKm: Number((0.7 + Math.random() * 1.8).toFixed(1)),
      createdAt: 'Local Sandbox',
    };
    setState((prev) => ({
      ...prev,
      dataset: { ...prev.dataset, technicians: [...prev.dataset.technicians, newTech] },
    }));
    if (tech.password) {
      void hashPasswordWithSalt(tech.password).then(({ hash, salt }) => {
        setState((prev) => ({
          ...prev,
          dataset: {
            ...prev.dataset,
            technicians: prev.dataset.technicians.map((t) =>
              t.id === newId
                ? { ...t, password: undefined, passwordHash: hash, passwordSalt: salt, requireFirstTimeSetup: false }
                : t
            ),
          },
        }));
      });
    }
    showToast('success', `Technician ${tech.name} saved locally.`);
  };

  const handleResetTechnicianPassword = (techId: string) => {
    setState((prev) => ({
      ...prev,
      dataset: {
        ...prev.dataset,
        technicians: prev.dataset.technicians.map((t) =>
          t.id === techId
            ? { ...t, password: undefined, passwordHash: undefined, passwordSalt: undefined, requireFirstTimeSetup: true }
            : t
        ),
      },
    }));
    if (loggedInTechId === techId) setLoggedInTechId(null);
    showToast('success', 'Password reset locally.');
  };

  const handleRemoveTechnician = (techId: string) => {
    setState((prev) => ({
      ...prev,
      dataset: {
        ...prev.dataset,
        technicians: prev.dataset.technicians.filter((t) => t.id !== techId),
      },
    }));
    if (loggedInTechId === techId) setLoggedInTechId(null);
    showToast('success', 'Technician removed locally.');
  };

  const handleManualOverrideAssign = (ticketId: string, techId: string) => {
    const targetTech = state.dataset.technicians.find((t) => t.id === techId);
    const targetTicket = state.dataset.tickets.find((t) => t.id === ticketId);
    if (!targetTech || !targetTicket) return { ok: false, message: 'Ticket or technician not found.' };
    const queueOrder = getTechActiveCount(techId) + 1;
    patchTicket(ticketId, {
      status: targetTicket.status === 'NEW_PENDING_BATTERY_CHECK' ? 'ASSIGNED_TO_TECH' : targetTicket.status,
      batteryVerificationResult: 'BATTERY_OK_TECH_ASSIGNED',
      assignedTechId: targetTech.id,
      assignedTechName: targetTech.name,
      assignedTechMobile: targetTech.mobile,
      queueOrder,
    });
    const msg = `[Local] Assigned ${ticketId} to ${targetTech.name} (Queue #${queueOrder}).`;
    showToast('success', msg);
    return { ok: true, message: msg };
  };

  const handleVerifyBatteryOkAutoAssign = (ticketId: string, manager: OnFieldManager) => {
    const ticket = state.dataset.tickets.find((t) => t.id === ticketId);
    if (!ticket) return { ok: false, message: 'Ticket not found.' };
    const ranked = state.dataset.technicians
      .map((tech) => ({
        tech,
        activeLoad: getTechActiveCount(tech.id),
        sameZone: tech.zone === ticket.zone,
      }))
      .sort((a, b) => {
        if (a.sameZone !== b.sameZone) return a.sameZone ? -1 : 1;
        if (a.activeLoad !== b.activeLoad) return a.activeLoad - b.activeLoad;
        return a.tech.distanceKm - b.tech.distanceKm;
      });
    if (ranked.length === 0) return { ok: false, message: 'No test technicians available.' };
    const winner = ranked[0];
    patchTicket(ticketId, {
      status: 'ASSIGNED_TO_TECH',
      batteryVerificationResult: 'BATTERY_OK_TECH_ASSIGNED',
      verifiedByFieldManagerId: manager.id,
      verifiedByFieldManagerName: manager.name,
      assignedTechId: winner.tech.id,
      assignedTechName: winner.tech.name,
      assignedTechMobile: winner.tech.mobile,
      queueOrder: winner.activeLoad + 1,
    });
    const msg = `[Local] Assigned to ${winner.tech.name} (Queue #${winner.activeLoad + 1}).`;
    showToast('success', msg);
    return { ok: true, ticketId, message: msg };
  };

  const handleRateRiderAndCloseTicket = (ticketId: string, stars: number, feedback: string) => {
    patchTicket(ticketId, {
      status: 'COMPLETED',
      isAfter4PmQueued: false,
      waitingListPosition: undefined,
      techToRiderRating: { stars, feedback, ratedAt: 'Just now' },
    });
    showToast('success', `Ticket ${ticketId} closed locally.`);
  };

  const handleTlTicketDecision = async (ticketId: string, decision: 'APPROVED' | 'REJECTED', tl: TeamLead) => {
    const msg = `[Local Sandbox] TL (${tl.id}) marked ${ticketId} as ${decision} (no WhatsApp sent).`;
    patchTicket(ticketId, {
      tlDecision: decision,
      tlDecisionBy: tl.id,
      tlDecisionAt: 'Just now',
      whatsappApiStatus: 'CANCELLED',
      whatsappApiNotice: msg,
    });
    showToast('success', msg);
    return { ok: true, message: msg };
  };

  const pendingBatteryChecksCount = state.dataset.tickets.filter(
    (t) => t.status === 'NEW_PENDING_BATTERY_CHECK'
  ).length;
  const activeTechTicketsCount = state.dataset.tickets.filter(
    (t) =>
      Boolean(t.assignedTechId) &&
      t.status !== 'NEW_PENDING_BATTERY_CHECK' &&
      t.status !== 'COMPLETED' &&
      t.status !== 'BATTERY_SWAP_DISPATCHED'
  ).length;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 overflow-x-hidden pb-20">
      {/* Sticky Testing Sandbox Banner */}
      <div className="sticky top-0 z-40 bg-amber-500 text-slate-950 px-3 sm:px-6 py-2 border-b border-amber-600/30">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-1.5 font-bold">
            <FlaskConical className="w-4 h-4 shrink-0" />
            <span>TESTING MODE · Local Storage Only (No Cloud Access)</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {confirmReset ? (
              <>
                <button
                  type="button"
                  onClick={handleResetSandbox}
                  className="px-2.5 py-1 rounded-md bg-rose-700 text-white font-semibold"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1 rounded-md bg-white/80 text-slate-900 font-semibold"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/85 hover:bg-white text-slate-900 font-semibold"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExitToLive}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Exit to Live</span>
            </button>
          </div>
        </div>
      </div>

      {/* Compact Brand Header */}
      <header className="h-12 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center">
        <div className="max-w-6xl w-full mx-auto flex items-center justify-between">
          <div className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
            <span className="w-6 h-6 rounded-md bg-slate-900 text-amber-400 flex items-center justify-center">
              <Zap className="w-3.5 h-3.5 fill-current" />
            </span>
            <span>Revfin RSA · Sandbox</span>
          </div>
          <span className="text-[11px] font-medium text-slate-500">
            Zero cloud writes · Refresh-safe localStorage
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 pt-4 pb-6">
        {tab === 'ops' && (
          <OpsManagerPortal
            dataset={state.dataset}
            onOpenGovernanceModal={() => showToast('success', 'Governance modal disabled in local sandbox.')}
            authReady={true}
            authChecking={false}
            firebaseUser={null}
            opsEmail={null}
            isPrimaryOwner={false}
            onGoogleSignIn={async () => ({
              ok: false,
              message: 'Cloud login is disabled in Testing Mode. Exit to Live App to sign in.',
            })}
            onOpsLogout={async () => {
              setOpsSession(null);
            }}
            onRedeemInviteCode={async () => ({
              ok: false,
              message: 'Cloud invite codes are disabled in Testing Mode.',
            })}
            onOwnershipTransferred={async () => {}}
            onAddFieldManager={handleAddFieldManager}
            onResetFieldManagerPassword={handleResetFieldManagerPassword}
            onRemoveFieldManager={handleRemoveFieldManager}
            onAddTeamLead={handleAddTeamLead}
            onRemoveTeamLead={handleRemoveTeamLead}
            onAddTechnician={handleAddTechnician}
            onResetTechnicianPassword={handleResetTechnicianPassword}
            onRemoveTechnician={handleRemoveTechnician}
            onAddZone={handleAddZone}
            onManualOverrideAssign={handleManualOverrideAssign}
            getTechActiveCount={(id) => getTechActiveCount(id)}
            loggedInTlId={loggedInTlId}
            onLoginTl={setLoggedInTlId}
            onLogoutTl={() => setLoggedInTlId(null)}
            onCreateTicketAsTl={(data, tl) => createLocalTicket(data, 'TL', `TL (${tl.id})`)}
            onTlTicketDecision={handleTlTicketDecision}
            managerSession={opsSession}
            onManagerCredentialLogin={async (username) => {
              setOpsSession({
                username: username.trim() || 'Test Ops Manager',
                role: 'OPS_MANAGER_CREDENTIAL',
                expiresAt: '',
              });
              showToast('success', 'Opened Ops Manager in local sandbox.');
              return { ok: true, message: 'Opened Ops Manager in local sandbox.' };
            }}
            onManagerCredentialLogout={async () => {
              setOpsSession(null);
              showToast('success', 'Signed out of sandbox Ops view.');
            }}
            masterTools={state.masterTools}
            masterParts={state.masterParts}
            dailySessions={state.dailySessions}
            pendingShortages={state.pendingShortages}
            onNotify={showToast}
            localHandlers={localHandlers}
          />
        )}

        {tab === 'field' && (
          <FieldManagerPortal
            dataset={state.dataset}
            loggedInFieldManagerId={loggedInFmId}
            onLoginFieldManager={setLoggedInFmId}
            onLogoutFieldManager={() => setLoggedInFmId(null)}
            onCompleteFirstTimePassword={(id, pwd) => {
              void hashPasswordWithSalt(pwd).then(({ hash, salt }) => {
                setState((prev) => ({
                  ...prev,
                  dataset: {
                    ...prev.dataset,
                    fieldManagers: prev.dataset.fieldManagers.map((fm) =>
                      fm.id === id
                        ? { ...fm, password: undefined, passwordHash: hash, passwordSalt: salt, requireFirstTimeSetup: false }
                        : fm
                    ),
                  },
                }));
              });
            }}
            onVerifyBatteryFaultySwap={(ticketId, mgr) => {
              patchTicket(ticketId, {
                status: 'BATTERY_SWAP_DISPATCHED',
                batteryVerificationResult: 'BATTERY_FAULTY_SWAP',
                verifiedByFieldManagerId: mgr.id,
                verifiedByFieldManagerName: mgr.name,
              });
              showToast('success', `[Local] Battery swap dispatched for ${ticketId}.`);
            }}
            onVerifyBatteryOkAutoAssign={handleVerifyBatteryOkAutoAssign}
            getTechActiveCount={(id) => getTechActiveCount(id)}
            loggedInTlId={loggedInTlId}
            onLoginTl={setLoggedInTlId}
            onLogoutTl={() => setLoggedInTlId(null)}
            onCreateTicketAsTl={(data, tl) => createLocalTicket(data, 'TL', `TL (${tl.id})`)}
            onCreateTicketAsManager={(data, mgr) =>
              createLocalTicket(data, 'MANAGER', `Manager (${mgr.name})`)
            }
            onTlTicketDecision={handleTlTicketDecision}
            masterTools={state.masterTools}
            masterParts={state.masterParts}
            dailySessions={state.dailySessions}
            pendingShortages={state.pendingShortages}
            onNotify={showToast}
            localHandlers={localHandlers}
          />
        )}

        {tab === 'tech' && (
          <TechnicianPortal
            dataset={state.dataset}
            loggedInTechId={loggedInTechId}
            onLoginTech={setLoggedInTechId}
            onLogoutTech={() => setLoggedInTechId(null)}
            onCompleteFirstTimePassword={(id, pwd) => {
              void hashPasswordWithSalt(pwd).then(({ hash, salt }) => {
                setState((prev) => ({
                  ...prev,
                  dataset: {
                    ...prev.dataset,
                    technicians: prev.dataset.technicians.map((t) =>
                      t.id === id
                        ? { ...t, password: undefined, passwordHash: hash, passwordSalt: salt, requireFirstTimeSetup: false }
                        : t
                    ),
                  },
                }));
              });
            }}
            onStartTicketSelectEta={(id, eta) =>
              patchTicket(id, { status: 'TECH_EN_ROUTE', etaMinutes: eta, etaSelectedAt: 'Just now' })
            }
            onStartWork={(id) =>
              patchTicket(id, { status: 'WORK_IN_PROGRESS', workStartedAt: 'Just now' })
            }
            onUpdateTicketAllotmentDays={(id, days) =>
              patchTicket(id, { vehicleAllotmentDays: days, repairChargeAmount: days < 3 ? 0 : 240 })
            }
            onCompleteWorkGenerateQr={(id, billing) =>
              patchTicket(id, {
                status: 'AWAITING_PAYMENT',
                workCompletedAt: 'Just now',
                repairChargeAmount: billing.finalAmount,
                zeroChargeReason: billing.zeroChargeReason,
                below199Reason: billing.below199Reason,
                below199ProofPhotoUrl: billing.below199ProofPhotoUrl,
                partsUsed: billing.partsUsed as UsedPartEntry[] | undefined,
              })
            }
            onConfirmPaymentCollected={(id) =>
              patchTicket(id, {
                status: 'AWAITING_PHOTO',
                upiTransactionRef: `TEST/UPI/${Math.floor(100000 + Math.random() * 899999)}`,
                paymentCollectedAt: 'Just now',
              })
            }
            onSubmitLiveRepairPhoto={(id, url) =>
              patchTicket(id, { status: 'AWAITING_TECH_RATING', repairPhotoDataUrl: url })
            }
            onRateRiderAndCloseTicket={handleRateRiderAndCloseTicket}
            masterTools={state.masterTools}
            masterParts={state.masterParts}
            dailySessions={state.dailySessions}
            pendingShortages={state.pendingShortages}
            onNotify={showToast}
            localHandlers={localHandlers}
            bypassShiftTimeLocks={true}
          />
        )}

        {tab === 'rider' && (
          <div className="max-w-2xl mx-auto">
            <RiderSosPortal
              dataset={state.dataset}
              onCreateSosTicket={(data) => createLocalTicket(data, 'RIDER', 'Rider (Local Test)')}
              onNotify={showToast}
            />
          </div>
        )}
      </main>

      {/* Bottom Tab Navigation inside Sandbox (Ops, Field, Tech, Rider) */}
      <nav
        aria-label="Testing Sandbox Role Switcher"
        className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-sm"
      >
        <div className="max-w-lg mx-auto grid grid-cols-4 h-16 px-2">
          <button
            type="button"
            onClick={() => setTab('ops')}
            className={`flex flex-col items-center justify-center gap-0.5 relative ${
              tab === 'ops' ? 'text-indigo-600 font-bold' : 'text-slate-500 font-medium'
            }`}
          >
            {tab === 'ops' && <span className="absolute top-0 inset-x-4 h-0.5 bg-indigo-600 rounded-b-full" />}
            <Users className="w-5 h-5" />
            <span className="text-[11px]">Ops</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('field')}
            className={`flex flex-col items-center justify-center gap-0.5 relative ${
              tab === 'field' ? 'text-amber-600 font-bold' : 'text-slate-500 font-medium'
            }`}
          >
            {tab === 'field' && <span className="absolute top-0 inset-x-4 h-0.5 bg-amber-600 rounded-b-full" />}
            <div className="relative">
              <Radio className="w-5 h-5" />
              {pendingBatteryChecksCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white font-mono text-[10px] font-bold flex items-center justify-center">
                  {pendingBatteryChecksCount}
                </span>
              )}
            </div>
            <span className="text-[11px]">Field</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('tech')}
            className={`flex flex-col items-center justify-center gap-0.5 relative ${
              tab === 'tech' ? 'text-emerald-600 font-bold' : 'text-slate-500 font-medium'
            }`}
          >
            {tab === 'tech' && <span className="absolute top-0 inset-x-4 h-0.5 bg-emerald-600 rounded-b-full" />}
            <div className="relative">
              <Wrench className="w-5 h-5" />
              {activeTechTicketsCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white font-mono text-[10px] font-bold flex items-center justify-center">
                  {activeTechTicketsCount}
                </span>
              )}
            </div>
            <span className="text-[11px]">Tech</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('rider')}
            className={`flex flex-col items-center justify-center gap-0.5 relative ${
              tab === 'rider' ? 'text-rose-600 font-bold' : 'text-slate-500 font-medium'
            }`}
          >
            {tab === 'rider' && <span className="absolute top-0 inset-x-4 h-0.5 bg-rose-600 rounded-b-full" />}
            <AlertCircle className="w-5 h-5" />
            <span className="text-[11px]">Rider</span>
          </button>
        </div>
      </nav>

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};
