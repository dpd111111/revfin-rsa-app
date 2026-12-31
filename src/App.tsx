/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Radio, Users, Wrench, Zap, Loader2, RefreshCw, FlaskConical } from 'lucide-react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AppDataset,
  DailySession,
  GpsLocation,
  InventoryLog,
  ManagementPortalRole,
  ManagerSession,
  MasterPart,
  MasterTool,
  OnFieldManager,
  PendingShortage,
  RouteZone,
  RSATicket,
  TeamLead,
  Technician,
  TicketRaisedBy,
  UsedPartEntry,
} from './types';
import { buildGoogleMapsUrl, INITIAL_APP_DATASET } from './mockData';
import { auth } from './firebase';
import {
  checkUserAuthorization,
  redeemOneTimeInviteCode,
  signInWithGooglePopup,
  signOutGoogle,
} from './services/authAccessService';
import {
  deleteTeamMemberFromCloud,
  ensureInventoryCatalogSeeded,
  resetTeamMemberPasswordCloud,
  saveTeamMemberToCloud,
  subscribeCloudTicketMetadata,
  subscribeDailySessions,
  subscribeInventoryLogs,
  subscribeMasterParts,
  subscribeMasterTools,
  subscribePendingShortages,
  subscribeTeamMembers,
  syncTicketToFirestore,
  updateTeamMemberPassword,
} from './services/inventoryService';
import { hashPasswordWithSalt } from './utils/crypto';
import { getIstDateKey, getIstSnapshot } from './utils/istTime';
import { GovernanceModal } from './components/GovernanceModal';
import { RiderSosPortal } from './components/RiderSosPortal';
import { OpsManagerPortal } from './components/OpsManagerPortal';
import { FieldManagerPortal } from './components/FieldManagerPortal';
import { TechnicianPortal } from './components/TechnicianPortal';
import { ToastHost, ToastItem } from './components/ToastHost';
import { LocalTestSandbox } from './components/LocalTestSandbox';
import {
  formatPhoneWith91,
  notifyTechnicianAssigned,
  notifyTicketCreated,
  sendWhatsAppTemplate,
} from './services/whatsappApi';
import {
  createTicketOnBackend,
  fetchAllTickets,
  updateTicketOnBackend,
} from './services/ticketsApi';

type AppRoute = 'rider' | ManagementPortalRole;

function resolveRouteFromLocation(): AppRoute {
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const hash = window.location.hash.toLowerCase().replace(/^#/, '').replace(/\/+$/, '');
  const target = hash || path;

  if (target.endsWith('/rider') || target.endsWith('/rider/')) return 'rider';
  if (target === '/field' || target.startsWith('/field/')) return 'field';
  if (target === '/tech' || target.startsWith('/tech/')) return 'tech';
  return 'ops';
}

function isTestModeLocation(): boolean {
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const hash = window.location.hash.toLowerCase().replace(/^#/, '').replace(/\/+$/, '');
  const target = hash || path;
  return target === '/test' || target.startsWith('/test/');
}

function LiveApp() {
  const [route, setRoute] = useState<AppRoute>(() => resolveRouteFromLocation());
  const [isGovernanceModalOpen, setIsGovernanceModalOpen] = useState(false);

  // Shared dataset: team/zones in memory + tickets synced live from Render API every 5 seconds
  const [dataset, setDataset] = useState<AppDataset>(INITIAL_APP_DATASET);

  // Live backend sync indicator (handles Render free-tier cold start gracefully)
  const [syncState, setSyncState] = useState<'IDLE' | 'SYNCING' | 'WAKING' | 'READY'>('SYNCING');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Track optimistically created ticket IDs briefly until confirmed on backend
  const optimisticIdsRef = useRef<Set<string>>(new Set());

  // Real Firebase Google Auth + Firestore Authorization State for Operations Manager (/ops)
  const [authReady, setAuthReady] = useState(false);
  const [authChecking, setAuthChecking] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [opsAuthorized, setOpsAuthorized] = useState(false);
  const [isPrimaryOwner, setIsPrimaryOwner] = useState(false);
  const [managerSession, setManagerSession] = useState<ManagerSession | null>(null);

  // Real-time Firestore inventory, shift sessions, logs, shortages & ticket metadata (ZERO localStorage)
  const [masterTools, setMasterTools] = useState<MasterTool[]>([]);
  const [masterParts, setMasterParts] = useState<MasterPart[]>([]);
  const [dailySessions, setDailySessions] = useState<DailySession[]>([]);
  const [, setInventoryLogs] = useState<InventoryLog[]>([]);
  const [pendingShortages, setPendingShortages] = useState<PendingShortage[]>([]);
  const [cloudTicketMeta, setCloudTicketMeta] = useState<
    Record<string, { partsUsed: UsedPartEntry[]; shiftDate?: string }>
  >({});
  const cloudTicketMetaRef = useRef<
    Record<string, { partsUsed: UsedPartEntry[]; shiftDate?: string }>
  >({});

  // Global Toast Notifications (success / error)
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(1);
  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);
  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Authentication Sessions for Field / TL / Tech portals (restored from 30-day HTTP-only cookie)
  const [loggedInFieldManagerId, setLoggedInFieldManagerId] = useState<string | null>(null);
  const [loggedInTlId, setLoggedInTlId] = useState<string | null>(null);
  const [loggedInTechId, setLoggedInTechId] = useState<string | null>(null);

  const opsEmail = opsAuthorized && firebaseUser?.email ? firebaseUser.email.toLowerCase() : null;

  // Helpers to persist / clear 30-day HTTP-only signed staff session cookies
  const persistStaffSession = useCallback(
    async (role: 'TECH' | 'FIELD_MANAGER' | 'TL', memberId: string) => {
      try {
        await fetch('/api/auth/staff-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'RevfinRSA',
          },
          credentials: 'include',
          body: JSON.stringify({ role, memberId }),
        });
      } catch {
        // Non-blocking; state remains active for current tab
      }
    },
    []
  );

  const clearStaffSession = useCallback(async (role: 'TECH' | 'FIELD_MANAGER' | 'TL') => {
    try {
      await fetch('/api/auth/staff-logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'RevfinRSA',
        },
        credentials: 'include',
        body: JSON.stringify({ role }),
      });
    } catch {
      // Cleared in UI state
    }
  }, []);

  const handleLoginTech = useCallback(
    (techId: string) => {
      setLoggedInTechId(techId);
      void persistStaffSession('TECH', techId);
    },
    [persistStaffSession]
  );

  const handleLogoutTech = useCallback(() => {
    setLoggedInTechId(null);
    void clearStaffSession('TECH');
    showToast('success', 'Signed out from Technician Portal.');
  }, [clearStaffSession, showToast]);

  const handleLoginFieldManager = useCallback(
    (managerId: string) => {
      setLoggedInFieldManagerId(managerId);
      void persistStaffSession('FIELD_MANAGER', managerId);
    },
    [persistStaffSession]
  );

  const handleLogoutFieldManager = useCallback(() => {
    setLoggedInFieldManagerId(null);
    void clearStaffSession('FIELD_MANAGER');
    showToast('success', 'Signed out from Field Manager Portal.');
  }, [clearStaffSession, showToast]);

  const handleLoginTl = useCallback(
    (tlId: string) => {
      setLoggedInTlId(tlId);
      void persistStaffSession('TL', tlId);
    },
    [persistStaffSession]
  );

  const handleLogoutTl = useCallback(() => {
    setLoggedInTlId(null);
    void clearStaffSession('TL');
    showToast('success', 'Signed out from Team Lead Desk.');
  }, [clearStaffSession, showToast]);

  // Restore persistent 30-day HTTP-only cookie sessions on mount
  useEffect(() => {
    let mounted = true;
    const restoreSessions = async () => {
      try {
        const res = await fetch('/api/auth/sessions', {
          credentials: 'include',
        });
        if (!res.ok || !mounted) return;
        const data = (await res.json()) as {
          ok?: boolean;
          ops?: { username: string; role: 'OPS_MANAGER_CREDENTIAL'; expiresAt: string } | null;
          staff?: { techId?: string | null; fieldManagerId?: string | null; tlId?: string | null };
        };
        if (!mounted || !data.ok) return;
        if (data.ops && data.ops.username) {
          setManagerSession({
            username: data.ops.username,
            role: data.ops.role || 'OPS_MANAGER_CREDENTIAL',
            expiresAt: data.ops.expiresAt || '',
          });
        }
        if (data.staff?.techId) setLoggedInTechId(data.staff.techId);
        if (data.staff?.fieldManagerId) setLoggedInFieldManagerId(data.staff.fieldManagerId);
        if (data.staff?.tlId) setLoggedInTlId(data.staff.tlId);
      } catch {
        // Ignore transient offline error on session restore
      }
    };
    void restoreSessions();
    return () => {
      mounted = false;
    };
  }, []);

  // Listen to Firebase Auth state & verify Firestore authorization
  useEffect(() => {
    let mounted = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!mounted) return;
      setFirebaseUser(user);
      if (!user) {
        setOpsAuthorized(false);
        setIsPrimaryOwner(false);
        setAuthChecking(false);
        setAuthReady(true);
        return;
      }

      setAuthChecking(true);
      try {
        const result = await checkUserAuthorization(user);
        if (!mounted) return;
        setOpsAuthorized(result.authorized);
        setIsPrimaryOwner(result.isOwner);
      } catch (err) {
        console.error('Authorization check failed:', err);
        if (!mounted) return;
        setOpsAuthorized(false);
        setIsPrimaryOwner(false);
      } finally {
        if (mounted) {
          setAuthChecking(false);
          setAuthReady(true);
        }
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const handleGoogleSignIn = async (): Promise<{ ok: boolean; message?: string }> => {
    try {
      await signInWithGooglePopup();
      return { ok: true };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { ok: false, message: 'Google Sign-In window was closed. Please try again.' };
      }
      if (code === 'auth/popup-blocked') {
        return {
          ok: false,
          message: 'Pop-up was blocked by your browser. Allow pop-ups for this site and try again.',
        };
      }
      return {
        ok: false,
        message: 'Could not complete Google Sign-In. Please try again.',
      };
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogle();
    setOpsAuthorized(false);
    setIsPrimaryOwner(false);
  };

  const handleRedeemInviteCode = async (
    code: string
  ): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return { ok: false, message: 'Please sign in with Google first.' };
    }
    const res = await redeemOneTimeInviteCode(firebaseUser, code);
    if (res.ok) {
      const check = await checkUserAuthorization(firebaseUser);
      setOpsAuthorized(check.authorized);
      setIsPrimaryOwner(check.isOwner);
    }
    return res;
  };

  const handleOwnershipTransferred = async () => {
    if (!firebaseUser) return;
    const check = await checkUserAuthorization(firebaseUser);
    setOpsAuthorized(check.authorized);
    setIsPrimaryOwner(check.isOwner);
  };

  // Automatic real-time Firestore cloud sync (7 collections) on app load — NO manual Google Sync login required
  useEffect(() => {
    let active = true;
    void ensureInventoryCatalogSeeded();

    const unsubs = [
      subscribeMasterTools((tools) => {
        if (active) setMasterTools(tools);
      }),
      subscribeMasterParts((parts) => {
        if (active) setMasterParts(parts);
      }),
      subscribeTeamMembers(({ technicians, fieldManagers, teamLeads }) => {
        if (!active) return;
        setDataset((prev) => ({
          ...prev,
          technicians,
          fieldManagers,
          teamLeads,
        }));
      }),
      subscribeDailySessions((sessions) => {
        if (active) setDailySessions(sessions);
      }),
      subscribeInventoryLogs((logs) => {
        if (active) setInventoryLogs(logs);
      }),
      subscribePendingShortages((shortages) => {
        if (active) setPendingShortages(shortages);
      }),
      subscribeCloudTicketMetadata((meta) => {
        if (!active) return;
        cloudTicketMetaRef.current = meta;
        setCloudTicketMeta(meta);
        setDataset((prev) => ({
          ...prev,
          tickets: prev.tickets.map((t) => {
            const m = meta[t.id];
            if (!m) return t;
            return {
              ...t,
              partsUsed: m.partsUsed.length > 0 ? m.partsUsed : t.partsUsed,
              shiftDate: m.shiftDate || t.shiftDate,
            };
          }),
        }));
      }),
    ];

    return () => {
      active = false;
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, []);

  // Keep ref in sync for merging during Render API polls
  useEffect(() => {
    cloudTicketMetaRef.current = cloudTicketMeta;
  }, [cloudTicketMeta]);

  // Backend-verified Manager Credential Login -> sets 30-day HTTP-only signed session cookie
  const handleManagerCredentialLogin = async (
    username: string,
    password: string
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      const res = await fetch('/api/auth/manager-login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'RevfinRSA',
        },
        credentials: 'include',
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        username?: string;
        role?: 'OPS_MANAGER_CREDENTIAL';
        expiresAt?: string;
        message?: string;
      };
      if (!res.ok || !data.ok || !data.username) {
        const msg = data.message || 'Invalid credentials or server secrets not configured.';
        showToast('error', msg);
        return { ok: false, message: msg };
      }
      setManagerSession({
        username: data.username,
        role: data.role || 'OPS_MANAGER_CREDENTIAL',
        expiresAt: data.expiresAt || '',
      });
      showToast('success', 'Signed in as Operations Manager.');
      return { ok: true, message: 'Signed in as Operations Manager.' };
    } catch {
      const msg = 'Network error contacting authentication server.';
      showToast('error', msg);
      return { ok: false, message: msg };
    }
  };

  const handleManagerCredentialLogout = async () => {
    const token = managerSession?.token;
    setManagerSession(null);
    try {
      await fetch('/api/auth/manager-logout', {
        method: 'POST',
        headers: {
          'X-Requested-With': 'RevfinRSA',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
      });
    } catch {
      // Session already cleared locally
    }
    showToast('success', 'Signed out from Operations Manager.');
  };

  // Real system clock check for After-4:00 PM sequential queue (no manual simulate toggle)
  const isAfter4Pm = new Date().getHours() >= 16;

  // Browser URL routing sync (/rider vs /, /ops, /field, /tech)
  useEffect(() => {
    const onPopState = () => {
      setRoute(resolveRouteFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, []);

  const navigateManagement = (portal: ManagementPortalRole) => {
    setRoute(portal);
    const nextPath = `/${portal}`;
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
  };

  // Shared Backend Polling: GET https://devi-rsa-api.onrender.com/api/tickets every 5 seconds
  const syncTicketsFromBackend = useCallback(async (isInitial = false) => {
    if (isInitial) {
      setSyncState('SYNCING');
    }
    const result = await fetchAllTickets();
    if (result.ok) {
      setDataset((prev) => {
        const meta = cloudTicketMetaRef.current;
        const mergedRemote = result.tickets.map((t) => {
          const m = meta[t.id];
          if (!m) return t;
          return {
            ...t,
            partsUsed: m.partsUsed.length > 0 ? m.partsUsed : t.partsUsed,
            shiftDate: m.shiftDate || t.shiftDate,
          };
        });
        const remoteMap = new Map(mergedRemote.map((t) => [t.id, t]));
        // Keep any optimistic tickets that are still being posted to backend
        const pendingLocal = prev.tickets.filter(
          (t) => optimisticIdsRef.current.has(t.id) && !remoteMap.has(t.id)
        );
        // Clear confirmed IDs from optimistic tracker
        for (const t of mergedRemote) {
          if (optimisticIdsRef.current.has(t.id)) {
            optimisticIdsRef.current.delete(t.id);
          }
        }
        return {
          ...prev,
          tickets: [...pendingLocal, ...mergedRemote],
        };
      });
      setSyncState('READY');
      setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      return true;
    }

    if (result.wakingUp) {
      setSyncState('WAKING');
    }
    return false;
  }, []);

  useEffect(() => {
    let active = true;
    let wakeRetryTimer: number | undefined;

    const initialFetch = async () => {
      const ok = await syncTicketsFromBackend(true);
      if (!ok && active) {
        // Quick automatic retry if Render free-tier backend is waking up
        wakeRetryTimer = window.setTimeout(() => {
          if (active) void syncTicketsFromBackend(true);
        }, 2500);
      }
    };

    void initialFetch();

    const intervalId = window.setInterval(() => {
      if (active) {
        void syncTicketsFromBackend(false);
      }
    }, 5000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      if (wakeRetryTimer) window.clearTimeout(wakeRetryTimer);
    };
  }, [syncTicketsFromBackend]);

  // Helper: Count active tickets assigned to a technician
  const getTechActiveCount = (techId: string, current: AppDataset = dataset) => {
    return current.tickets.filter(
      (t) =>
        t.assignedTechId === techId &&
        t.status !== 'COMPLETED' &&
        t.status !== 'BATTERY_SWAP_DISPATCHED'
    ).length;
  };

  // Helper: Count total currently open tickets across the system
  const getActiveOpenTicketsCount = (current: AppDataset = dataset) => {
    return current.tickets.filter(
      (t) => t.status !== 'COMPLETED' && t.status !== 'BATTERY_SWAP_DISPATCHED'
    ).length;
  };

  // Helper: Next sequential waiting-list position
  const getNextWaitingListPosition = (current: AppDataset = dataset) => {
    return (
      current.tickets.filter(
        (t) =>
          t.status !== 'COMPLETED' &&
          t.status !== 'BATTERY_SWAP_DISPATCHED' &&
          Boolean(t.isAfter4PmQueued)
      ).length + 1
    );
  };

  // Shared Ticket Creation: persists to Firestore + Render API AND triggers WhatsApp dispatch
  const createTicketWithQueueRules = async (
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
  ): Promise<RSATicket> => {
    const randomNum = Math.floor(1000 + Math.random() * 8999);
    const existingRiderProfile = dataset.riders[ticketData.riderMobile];
    const allotmentDays = existingRiderProfile?.vehicleAllotmentDays ?? 2;
    const defaultCharge = allotmentDays < 3 ? 0 : 220;

    const currentActiveCount = getActiveOpenTicketsCount(dataset);
    const shouldQueueAfter4Pm = isAfter4Pm && currentActiveCount >= 1;
    const waitingPos = shouldQueueAfter4Pm ? getNextWaitingListPosition(dataset) : undefined;
    const googleMapsUrl = buildGoogleMapsUrl(
      ticketData.gpsLocation.lat,
      ticketData.gpsLocation.lng
    );

    const newTicket: RSATicket = {
      id: `RSA-${randomNum}`,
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
      googleMapsUrl,
      videoFileName: ticketData.videoFileName,
      videoPreviewUrl: ticketData.videoPreviewUrl,
      issueSummary: ticketData.issueSummary,
      status: 'NEW_PENDING_BATTERY_CHECK',
      repairChargeAmount: defaultCharge,
      raisedBy,
      raisedByLabel,
      isAfter4PmQueued: shouldQueueAfter4Pm,
      waitingListPosition: waitingPos,
      whatsappApiStatus: 'SENDING',
      whatsappApiNotice: `Dispatching to ${formatPhoneWith91(ticketData.riderMobile)}...`,
    };

    optimisticIdsRef.current.add(newTicket.id);

    setDataset((prev) => {
      const existingRider = prev.riders[ticketData.riderMobile];
      const updatedRider = existingRider
        ? {
            ...existingRider,
            breakdownCount: existingRider.breakdownCount + 1,
          }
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
        riders: {
          ...prev.riders,
          [ticketData.riderMobile]: updatedRider,
        },
        tickets: [newTicket, ...prev.tickets],
      };
    });

    // 1) Immediately persist to Firestore cloud + shared Render API so all managers see it live
    await Promise.allSettled([
      syncTicketToFirestore(newTicket),
      createTicketOnBackend(newTicket),
    ]);

    // 2) Trigger automatic WhatsApp dispatch in the background (non-blocking)
    void (async () => {
      const waResult = await notifyTicketCreated({
        riderPhone: ticketData.riderMobile,
        ticketId: newTicket.id,
        activeTicketsCount: currentActiveCount,
      });

      const waUpdates: Partial<RSATicket> = {
        whatsappApiStatus: waResult.status,
        whatsappApiNotice: waResult.message,
      };

      setDataset((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) =>
          t.id === newTicket.id ? { ...t, ...waUpdates } : t
        ),
      }));

      await updateTicketOnBackend(newTicket.id, waUpdates);
    })();

    return newTicket;
  };

  // Helper to apply ticket update optimistically AND persist via PUT /api/tickets/:id + Firestore cloud sync
  const persistTicketPatch = (ticketId: string, patch: Partial<RSATicket>) => {
    setDataset((prev) => {
      const updated = prev.tickets.map((t) =>
        t.id === ticketId ? { ...t, ...patch, updatedAt: 'Just now' } : t
      );
      const target = updated.find((t) => t.id === ticketId);
      if (target) {
        void syncTicketToFirestore(target, patch.partsUsed);
      }
      return {
        ...prev,
        tickets: updated,
      };
    });
    void updateTicketOnBackend(ticketId, patch);
  };

  // 1. RIDER SOS: Create Ticket
  const handleCreateSosTicket = async (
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
    _isNewRider: boolean
  ): Promise<RSATicket> => {
    return createTicketWithQueueRules(ticketData, 'RIDER', 'Rider');
  };

  // 1C. TL (Team Lead): Create Ticket on behalf of a rider
  const handleCreateTicketAsTl = async (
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
  ): Promise<RSATicket> => {
    return createTicketWithQueueRules(ticketData, 'TL', `TL (${tl.id})`);
  };

  // 1D. ON-FIELD MANAGER: Create Ticket on behalf of a rider
  const handleCreateTicketAsManager = async (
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
    manager: OnFieldManager
  ): Promise<RSATicket> => {
    return createTicketWithQueueRules(ticketData, 'MANAGER', `Manager (${manager.name})`);
  };

  // 1E. TL (Team Lead): Approve or Reject ticket & trigger POST /api/whatsapp/send + PUT /api/tickets/:id
  const handleTlTicketDecision = async (
    ticketId: string,
    decision: 'APPROVED' | 'REJECTED',
    tl: TeamLead
  ): Promise<{ ok: boolean; message: string }> => {
    const ticket = dataset.tickets.find((t) => t.id === ticketId);
    if (!ticket) {
      return { ok: false, message: 'Ticket not found.' };
    }

    const templateName = decision === 'APPROVED' ? 'ticket_approved' : 'ticket_rejected';
    const apiResult = await sendWhatsAppTemplate({
      to: ticket.riderMobile,
      templateName,
      params: [ticket.id, ticket.riderName],
    });

    const notice = `TL (${tl.id}) ${decision} — ${apiResult.message}`;

    persistTicketPatch(ticketId, {
      tlDecision: decision,
      tlDecisionBy: tl.id,
      tlDecisionAt: 'Just now',
      whatsappApiStatus: apiResult.status,
      whatsappApiNotice: notice,
    });

    return { ok: apiResult.ok, message: notice };
  };

  // 2. OPERATIONS MANAGER: Dynamic Zones, Team Management & Manual Override
  const handleAddZone = (rawZoneName: string): { ok: boolean; message: string } => {
    const cleanZone = rawZoneName.trim();
    if (!cleanZone) {
      return { ok: false, message: 'Enter a valid zone name.' };
    }
    const exists = dataset.zones.some((z) => z.toLowerCase() === cleanZone.toLowerCase());
    if (exists) {
      return { ok: false, message: `Zone "${cleanZone}" already exists.` };
    }
    setDataset((prev) => ({
      ...prev,
      zones: [...prev.zones, cleanZone],
    }));
    return { ok: true, message: `Zone "${cleanZone}" added.` };
  };

  const handleAddTeamLead = (
    tl: Omit<TeamLead, 'createdAt'>
  ): { ok: boolean; message: string } => {
    const cleanId = tl.id.trim().toUpperCase();
    const exists = dataset.teamLeads.some(
      (existing) => existing.id.toLowerCase() === cleanId.toLowerCase()
    );
    if (exists) {
      return { ok: false, message: `TL ID "${cleanId}" already exists.` };
    }
    const newTl: TeamLead = {
      ...tl,
      id: cleanId,
      createdAt: 'Just now',
    };
    setDataset((prev) => ({
      ...prev,
      teamLeads: [...prev.teamLeads, newTl],
    }));
    void saveTeamMemberToCloud({
      id: cleanId,
      role: 'TEAM_LEAD',
      name: tl.name,
      mobile: tl.mobile,
      zone: tl.zone,
      plainPassword: tl.password,
      requireFirstTimeSetup: false,
    })
      .then(() => showToast('success', `Team Lead ${tl.name} saved to cloud.`))
      .catch(() => showToast('error', `Could not sync Team Lead ${tl.name} to cloud.`));
    return { ok: true, message: `Added Team Lead ${tl.name} (${cleanId}).` };
  };

  const handleRemoveTeamLead = (tlId: string) => {
    setDataset((prev) => ({
      ...prev,
      teamLeads: prev.teamLeads.filter((tl) => tl.id !== tlId),
    }));
    void deleteTeamMemberFromCloud(tlId)
      .then(() => showToast('success', 'Team Lead removed from cloud.'))
      .catch(() => showToast('error', 'Failed to remove Team Lead from cloud.'));
    if (loggedInTlId === tlId) {
      handleLogoutTl();
    }
  };

  const handleAddFieldManager = (manager: Omit<OnFieldManager, 'id' | 'createdAt'>) => {
    const newId = `FM-${Date.now().toString().slice(-6)}`;
    const newFm: OnFieldManager = {
      ...manager,
      id: newId,
      createdAt: 'Just now',
    };
    setDataset((prev) => ({
      ...prev,
      fieldManagers: [...prev.fieldManagers, newFm],
    }));
    void saveTeamMemberToCloud({
      id: newId,
      role: 'FIELD_MANAGER',
      name: manager.name,
      mobile: manager.mobile,
      zone: manager.zone,
      plainPassword: manager.password,
      requireFirstTimeSetup: manager.requireFirstTimeSetup,
    })
      .then(() => showToast('success', `Field Manager ${manager.name} saved to cloud.`))
      .catch(() => showToast('error', `Could not sync Field Manager ${manager.name} to cloud.`));
  };

  const handleResetFieldManagerPassword = (managerId: string) => {
    setDataset((prev) => ({
      ...prev,
      fieldManagers: prev.fieldManagers.map((fm) =>
        fm.id === managerId
          ? {
              ...fm,
              password: undefined,
              passwordHash: undefined,
              passwordSalt: undefined,
              requireFirstTimeSetup: true,
            }
          : fm
      ),
    }));
    void resetTeamMemberPasswordCloud(managerId)
      .then(() => showToast('success', 'Password reset — first-time setup required on next login.'))
      .catch(() => showToast('error', 'Failed to reset password in cloud.'));
    if (loggedInFieldManagerId === managerId) {
      handleLogoutFieldManager();
    }
  };

  const handleRemoveFieldManager = (managerId: string) => {
    setDataset((prev) => ({
      ...prev,
      fieldManagers: prev.fieldManagers.filter((fm) => fm.id !== managerId),
    }));
    void deleteTeamMemberFromCloud(managerId)
      .then(() => showToast('success', 'Field Manager removed from cloud.'))
      .catch(() => showToast('error', 'Failed to remove Field Manager from cloud.'));
    if (loggedInFieldManagerId === managerId) {
      handleLogoutFieldManager();
    }
  };

  const handleAddTechnician = (
    tech: Omit<Technician, 'id' | 'createdAt' | 'ratingAvg' | 'ratingCount' | 'distanceKm'>
  ) => {
    const newId = `TECH-${Date.now().toString().slice(-6)}`;
    const distanceKm = Number((0.7 + Math.random() * 1.8).toFixed(1));
    const newTech: Technician = {
      ...tech,
      id: newId,
      ratingAvg: 5.0,
      ratingCount: 0,
      distanceKm,
      createdAt: 'Just now',
    };
    setDataset((prev) => ({
      ...prev,
      technicians: [...prev.technicians, newTech],
    }));
    void saveTeamMemberToCloud({
      id: newId,
      role: 'TECHNICIAN',
      name: tech.name,
      mobile: tech.mobile,
      zone: tech.zone,
      plainPassword: tech.password,
      requireFirstTimeSetup: tech.requireFirstTimeSetup,
      ratingAvg: 5.0,
      ratingCount: 0,
      distanceKm,
    })
      .then(() => showToast('success', `Technician ${tech.name} saved to cloud.`))
      .catch(() => showToast('error', `Could not sync Technician ${tech.name} to cloud.`));
  };

  const handleResetTechnicianPassword = (techId: string) => {
    setDataset((prev) => ({
      ...prev,
      technicians: prev.technicians.map((t) =>
        t.id === techId
          ? {
              ...t,
              password: undefined,
              passwordHash: undefined,
              passwordSalt: undefined,
              requireFirstTimeSetup: true,
            }
          : t
      ),
    }));
    void resetTeamMemberPasswordCloud(techId)
      .then(() => showToast('success', 'Password reset — first-time setup required on next login.'))
      .catch(() => showToast('error', 'Failed to reset password in cloud.'));
    if (loggedInTechId === techId) {
      handleLogoutTech();
    }
  };

  const handleRemoveTechnician = (techId: string) => {
    setDataset((prev) => ({
      ...prev,
      technicians: prev.technicians.filter((t) => t.id !== techId),
    }));
    void deleteTeamMemberFromCloud(techId)
      .then(() => showToast('success', 'Technician removed from cloud.'))
      .catch(() => showToast('error', 'Failed to remove Technician from cloud.'));
    if (loggedInTechId === techId) {
      handleLogoutTech();
    }
  };

  // Manual Override Assign (Ops) -> enforces 6:00 PM IST cutoff + PUT /api/tickets/:id + WhatsApp link
  const handleManualOverrideAssign = (
    ticketId: string,
    techId: string
  ): { ok: boolean; message: string } => {
    const istNow = getIstSnapshot();
    if (istNow.isAfterTicketCutoff) {
      return {
        ok: false,
        message: istNow.ticketCutoffMessage || 'New RSA ticket assignment closed after 6:00 PM IST',
      };
    }

    const targetTech = dataset.technicians.find((t) => t.id === techId);
    if (!targetTech) {
      return { ok: false, message: 'Technician not found.' };
    }
    const targetTicket = dataset.tickets.find((t) => t.id === ticketId);
    if (!targetTicket) {
      return { ok: false, message: 'Ticket not found.' };
    }

    const currentLoad = getTechActiveCount(techId);
    const isAlreadyAssignedToSameTech = targetTicket.assignedTechId === techId;
    const effectiveExistingLoad = isAlreadyAssignedToSameTech
      ? Math.max(0, currentLoad - 1)
      : currentLoad;
    const assignedQueueOrder = effectiveExistingLoad + 1;

    const shouldQueueAfter4Pm = isAfter4Pm && effectiveExistingLoad >= 1;
    const waitingPos = shouldQueueAfter4Pm
      ? targetTicket.waitingListPosition || getNextWaitingListPosition(dataset)
      : undefined;

    const patch: Partial<RSATicket> = {
      status:
        targetTicket.status === 'NEW_PENDING_BATTERY_CHECK'
          ? 'ASSIGNED_TO_TECH'
          : targetTicket.status,
      batteryVerificationResult: 'BATTERY_OK_TECH_ASSIGNED',
      assignedTechId: targetTech.id,
      assignedTechName: targetTech.name,
      assignedTechMobile: targetTech.mobile,
      queueOrder: assignedQueueOrder,
      isAfter4PmQueued: shouldQueueAfter4Pm,
      waitingListPosition: waitingPos,
    };

    persistTicketPatch(ticketId, patch);

    // Trigger automatic WhatsApp alert (devi_rsa_tech_assigned) with GPS Google Maps link
    void notifyTechnicianAssigned({
      techMobile: targetTech.mobile,
      ticketId: targetTicket.id,
      riderName: targetTicket.riderName,
      riderMobile: targetTicket.riderMobile,
      zone: targetTicket.zone,
      lat: targetTicket.gpsLocation.lat,
      lng: targetTicket.gpsLocation.lng,
      googleMapsUrl: targetTicket.googleMapsUrl,
    });

    return {
      ok: true,
      message: shouldQueueAfter4Pm
        ? `Ticket ${ticketId} queued for ${targetTech.name} (Waiting #${waitingPos}). Tech notified with GPS link.`
        : `Ticket ${ticketId} assigned to ${targetTech.name} (${targetTech.zone}) · Queue #${assignedQueueOrder}. Tech notified with GPS link.`,
    };
  };

  // 3. ON-FIELD MANAGER: First-Time Password Setup & Battery Serial ID Verification
  const handleFieldManagerFirstTimePassword = (managerId: string, newPassword: string) => {
    void hashPasswordWithSalt(newPassword).then(({ hash, salt }) => {
      setDataset((prev) => ({
        ...prev,
        fieldManagers: prev.fieldManagers.map((fm) =>
          fm.id === managerId
            ? {
                ...fm,
                password: undefined,
                passwordHash: hash,
                passwordSalt: salt,
                requireFirstTimeSetup: false,
              }
            : fm
        ),
      }));
    });
    void updateTeamMemberPassword(managerId, newPassword)
      .then(() => showToast('success', 'Password saved securely to cloud.'))
      .catch(() => showToast('error', 'Failed to save password to cloud.'));
  };

  const handleVerifyBatteryFaultySwap = (ticketId: string, manager: OnFieldManager) => {
    persistTicketPatch(ticketId, {
      status: 'BATTERY_SWAP_DISPATCHED',
      batteryVerificationResult: 'BATTERY_FAULTY_SWAP',
      verifiedByFieldManagerId: manager.id,
      verifiedByFieldManagerName: manager.name,
    });
  };

  const handleVerifyBatteryOkAutoAssign = (
    ticketId: string,
    manager: OnFieldManager
  ): { ok: boolean; message: string; ticketId?: string } => {
    const istNow = getIstSnapshot();
    if (istNow.isAfterTicketCutoff) {
      return {
        ok: false,
        message: istNow.ticketCutoffMessage || 'New RSA ticket assignment closed after 6:00 PM IST',
      };
    }

    const ticket = dataset.tickets.find((t) => t.id === ticketId);
    if (!ticket) return { ok: false, message: 'Ticket not found.' };

    const rankedTechs = dataset.technicians.map((tech) => ({
      tech,
      activeLoad: getTechActiveCount(tech.id),
      sameZone: tech.zone === ticket.zone,
    }));

    if (rankedTechs.length === 0) {
      return {
        ok: false,
        message: 'No technicians registered yet. Add a Field Technician in Ops Manager (/ops).',
      };
    }

    rankedTechs.sort((a, b) => {
      if (a.sameZone !== b.sameZone) return a.sameZone ? -1 : 1;
      if (a.activeLoad !== b.activeLoad) return a.activeLoad - b.activeLoad;
      return a.tech.distanceKm - b.tech.distanceKm;
    });

    const winner = rankedTechs[0];
    const assignedQueueSlot = winner.activeLoad + 1;
    const shouldQueueAfter4Pm = isAfter4Pm && winner.activeLoad >= 1;
    const waitingPos = shouldQueueAfter4Pm
      ? ticket.waitingListPosition || getNextWaitingListPosition(dataset)
      : undefined;

    persistTicketPatch(ticketId, {
      status: 'ASSIGNED_TO_TECH',
      batteryVerificationResult: 'BATTERY_OK_TECH_ASSIGNED',
      verifiedByFieldManagerId: manager.id,
      verifiedByFieldManagerName: manager.name,
      assignedTechId: winner.tech.id,
      assignedTechName: winner.tech.name,
      assignedTechMobile: winner.tech.mobile,
      queueOrder: assignedQueueSlot,
      isAfter4PmQueued: shouldQueueAfter4Pm,
      waitingListPosition: waitingPos,
    });

    // Automatic WhatsApp alert to technician (devi_rsa_tech_assigned) with GPS Google Maps link
    void notifyTechnicianAssigned({
      techMobile: winner.tech.mobile,
      ticketId: ticket.id,
      riderName: ticket.riderName,
      riderMobile: ticket.riderMobile,
      zone: ticket.zone,
      lat: ticket.gpsLocation.lat,
      lng: ticket.gpsLocation.lng,
      googleMapsUrl: ticket.googleMapsUrl,
    });

    return {
      ok: true,
      ticketId,
      message: shouldQueueAfter4Pm
        ? `Battery ${ticket.batterySerialId} verified OK. Queued in Waiting List (#${waitingPos}) for ${winner.tech.name} with GPS navigation link.`
        : `Battery ${ticket.batterySerialId} verified OK. Assigned to ${winner.tech.name} (${winner.tech.zone}) · Queue #${assignedQueueSlot}. WhatsApp sent with Google Maps link.`,
    };
  };

  // 4. TECHNICIAN PORTAL: First-Time Password Setup & 6-Step Sequential Execution
  const handleTechFirstTimePassword = (techId: string, newPassword: string) => {
    void hashPasswordWithSalt(newPassword).then(({ hash, salt }) => {
      setDataset((prev) => ({
        ...prev,
        technicians: prev.technicians.map((t) =>
          t.id === techId
            ? {
                ...t,
                password: undefined,
                passwordHash: hash,
                passwordSalt: salt,
                requireFirstTimeSetup: false,
              }
            : t
        ),
      }));
    });
    void updateTeamMemberPassword(techId, newPassword)
      .then(() => showToast('success', 'Password saved securely to cloud.'))
      .catch(() => showToast('error', 'Failed to save password to cloud.'));
  };

  const handleStartTicketSelectEta = (ticketId: string, etaMinutes: 15 | 30 | 45) => {
    persistTicketPatch(ticketId, {
      status: 'TECH_EN_ROUTE',
      etaMinutes,
      etaSelectedAt: 'Just now',
    });
  };

  const handleStartWork = (ticketId: string) => {
    persistTicketPatch(ticketId, {
      status: 'WORK_IN_PROGRESS',
      workStartedAt: 'Just now',
    });
  };

  const handleUpdateTicketAllotmentDays = (ticketId: string, days: number) => {
    persistTicketPatch(ticketId, {
      vehicleAllotmentDays: days,
      repairChargeAmount: days < 3 ? 0 : 240,
    });
  };

  const handleCompleteWorkGenerateQr = (
    ticketId: string,
    billingDetails: {
      finalAmount: number;
      zeroChargeReason?: string;
      below199Reason?: string;
      below199ProofPhotoUrl?: string;
      partsUsed?: UsedPartEntry[];
    }
  ) => {
    persistTicketPatch(ticketId, {
      status: 'AWAITING_PAYMENT',
      workCompletedAt: 'Just now',
      repairChargeAmount: billingDetails.finalAmount,
      zeroChargeReason: billingDetails.zeroChargeReason,
      below199Reason: billingDetails.below199Reason,
      below199ProofPhotoUrl: billingDetails.below199ProofPhotoUrl,
      partsUsed: billingDetails.partsUsed,
    });
  };

  const handleConfirmPaymentCollected = (ticketId: string) => {
    const upiRef = `UPI/${Math.floor(400000000000 + Math.random() * 500000000000)}/REVFINRSA`;
    persistTicketPatch(ticketId, {
      status: 'AWAITING_PHOTO',
      upiTransactionRef: upiRef,
      paymentCollectedAt: 'Just now',
    });
  };

  const handleSubmitLiveRepairPhoto = (ticketId: string, photoDataUrl: string) => {
    persistTicketPatch(ticketId, {
      status: 'AWAITING_TECH_RATING',
      repairPhotoDataUrl: photoDataUrl,
    });
  };

  const handleRateRiderAndCloseTicket = (
    ticketId: string,
    stars: number,
    feedback: string
  ) => {
    const closingTicket = dataset.tickets.find((t) => t.id === ticketId);
    const techId = closingTicket?.assignedTechId;

    const closePatch: Partial<RSATicket> = {
      status: 'COMPLETED',
      isAfter4PmQueued: false,
      waitingListPosition: undefined,
      techToRiderRating: {
        stars,
        feedback,
        ratedAt: 'Just now',
      },
    };

    const promotedUpdates: { id: string; patch: Partial<RSATicket> }[] = [];

    setDataset((prev) => {
      let nextQueueCounter = 1;
      const firstPass = prev.tickets.map((t) => {
        if (t.id === ticketId) {
          return {
            ...t,
            updatedAt: 'Just now',
            ...closePatch,
          };
        }
        if (
          techId &&
          t.assignedTechId === techId &&
          t.status !== 'COMPLETED' &&
          t.status !== 'BATTERY_SWAP_DISPATCHED'
        ) {
          const updatedOrder = nextQueueCounter++;
          const promotedToActive = updatedOrder === 1;
          const patch: Partial<RSATicket> = {
            queueOrder: updatedOrder,
            isAfter4PmQueued: promotedToActive ? false : t.isAfter4PmQueued,
            waitingListPosition: promotedToActive ? undefined : t.waitingListPosition,
          };
          promotedUpdates.push({ id: t.id, patch });
          return { ...t, ...patch };
        }
        return t;
      });

      let waitingPosCounter = 1;
      const updatedTickets = firstPass.map((t) => {
        if (
          t.status !== 'COMPLETED' &&
          t.status !== 'BATTERY_SWAP_DISPATCHED' &&
          t.isAfter4PmQueued
        ) {
          return {
            ...t,
            waitingListPosition: waitingPosCounter++,
          };
        }
        return t;
      });

      return {
        ...prev,
        tickets: updatedTickets,
      };
    });

    void updateTicketOnBackend(ticketId, closePatch);
    for (const item of promotedUpdates) {
      void updateTicketOnBackend(item.id, item.patch);
    }
  };

  // Real counts from shared Render API tickets
  const pendingBatteryChecksCount = dataset.tickets.filter(
    (t) => t.status === 'NEW_PENDING_BATTERY_CHECK'
  ).length;

  const assignedActiveTechCount = dataset.tickets.filter((t) => {
    const isActiveAssigned =
      Boolean(t.assignedTechId) &&
      t.status !== 'NEW_PENDING_BATTERY_CHECK' &&
      t.status !== 'COMPLETED' &&
      t.status !== 'BATTERY_SWAP_DISPATCHED';
    if (!isActiveAssigned) return false;
    return loggedInTechId ? t.assignedTechId === loggedInTechId : true;
  }).length;

  // STANDALONE PUBLIC RIDER ROUTE (/rider):
  // Clean Revfin RSA header + Rider SOS Breakdown Form ONLY. NO bottom nav, NO Ops/Field/Tech links.
  if (route === 'rider') {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 overflow-x-hidden">
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between">
          <div className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            <span className="w-7 h-7 rounded-lg bg-slate-900 text-emerald-400 flex items-center justify-center">
              <Zap className="w-4 h-4 fill-current" />
            </span>
            <span>Revfin RSA</span>
          </div>

          {(syncState === 'SYNCING' || syncState === 'WAKING') && (
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap shrink-0">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />
              <span>
                {syncState === 'WAKING' ? 'Waking server...' : 'Syncing...'}
              </span>
            </div>
          )}
        </header>

        <main className="flex-1 w-full max-w-2xl mx-auto px-3 sm:px-6 py-4 sm:py-8">
          <RiderSosPortal
            dataset={dataset}
            onCreateSosTicket={handleCreateSosTicket}
            onNotify={showToast}
          />
        </main>
        <ToastHost toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  // MANAGEMENT APP (/, /ops, /field, /tech): ONLY Ops, Field, Tech (NO Rider tab or sections)
  const activeManagementTab: ManagementPortalRole = route;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 overflow-x-hidden pb-20">
      {/* Clean Top Bar: Brand Wordmark + Live Sync Status */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-6">
        <div className="max-w-6xl mx-auto h-full flex items-center justify-between gap-4">
          <a
            href="/ops"
            onClick={(e) => {
              e.preventDefault();
              navigateManagement('ops');
            }}
            className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-lg bg-slate-900 text-emerald-400 flex items-center justify-center">
              <Zap className="w-4 h-4 fill-current" />
            </span>
            <span>Revfin RSA</span>
          </a>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/test"
              onClick={(e) => {
                e.preventDefault();
                window.history.pushState({}, '', '/test');
                window.dispatchEvent(new PopStateEvent('popstate'));
              }}
              title="Open isolated localStorage-only testing sandbox (no cloud access)"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition-colors whitespace-nowrap shrink-0"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Test Mode</span>
            </a>

            {syncState === 'SYNCING' || syncState === 'WAKING' ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap shrink-0">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />
                <span>
                  {syncState === 'WAKING' ? 'Waking server...' : 'Syncing...'}
                </span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => void syncTicketsFromBackend(true)}
                title={lastSyncedAt ? `Last synced at ${lastSyncedAt}` : 'Sync tickets now'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sync</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 pt-4 pb-6">
        {activeManagementTab === 'ops' && (
          <OpsManagerPortal
            dataset={dataset}
            onOpenGovernanceModal={() => setIsGovernanceModalOpen(true)}
            authReady={authReady}
            authChecking={authChecking}
            firebaseUser={firebaseUser}
            opsEmail={opsEmail}
            isPrimaryOwner={isPrimaryOwner}
            onGoogleSignIn={handleGoogleSignIn}
            onOpsLogout={handleGoogleSignOut}
            onRedeemInviteCode={handleRedeemInviteCode}
            onOwnershipTransferred={handleOwnershipTransferred}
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
            onLoginTl={handleLoginTl}
            onLogoutTl={handleLogoutTl}
            onCreateTicketAsTl={handleCreateTicketAsTl}
            onTlTicketDecision={handleTlTicketDecision}
            managerSession={managerSession}
            onManagerCredentialLogin={handleManagerCredentialLogin}
            onManagerCredentialLogout={handleManagerCredentialLogout}
            masterTools={masterTools}
            masterParts={masterParts}
            dailySessions={dailySessions}
            pendingShortages={pendingShortages}
            onNotify={showToast}
          />
        )}

        {activeManagementTab === 'field' && (
          <FieldManagerPortal
            dataset={dataset}
            loggedInFieldManagerId={loggedInFieldManagerId}
            onLoginFieldManager={handleLoginFieldManager}
            onLogoutFieldManager={handleLogoutFieldManager}
            onCompleteFirstTimePassword={handleFieldManagerFirstTimePassword}
            onVerifyBatteryFaultySwap={handleVerifyBatteryFaultySwap}
            onVerifyBatteryOkAutoAssign={handleVerifyBatteryOkAutoAssign}
            getTechActiveCount={(id) => getTechActiveCount(id)}
            loggedInTlId={loggedInTlId}
            onLoginTl={handleLoginTl}
            onLogoutTl={handleLogoutTl}
            onCreateTicketAsTl={handleCreateTicketAsTl}
            onCreateTicketAsManager={handleCreateTicketAsManager}
            onTlTicketDecision={handleTlTicketDecision}
            masterTools={masterTools}
            masterParts={masterParts}
            dailySessions={dailySessions}
            pendingShortages={pendingShortages}
            onNotify={showToast}
          />
        )}

        {activeManagementTab === 'tech' && (
          <TechnicianPortal
            dataset={dataset}
            loggedInTechId={loggedInTechId}
            onLoginTech={handleLoginTech}
            onLogoutTech={handleLogoutTech}
            onCompleteFirstTimePassword={handleTechFirstTimePassword}
            onStartTicketSelectEta={handleStartTicketSelectEta}
            onStartWork={handleStartWork}
            onUpdateTicketAllotmentDays={handleUpdateTicketAllotmentDays}
            onCompleteWorkGenerateQr={handleCompleteWorkGenerateQr}
            onConfirmPaymentCollected={handleConfirmPaymentCollected}
            onSubmitLiveRepairPhoto={handleSubmitLiveRepairPhoto}
            onRateRiderAndCloseTicket={handleRateRiderAndCloseTicket}
            masterTools={masterTools}
            masterParts={masterParts}
            dailySessions={dailySessions}
            pendingShortages={pendingShortages}
            onNotify={showToast}
          />
        )}
      </main>

      {/* Fixed Bottom Navigation Bar — ONLY 3 Management Roles: Ops, Field, Tech */}
      <nav
        aria-label="Management Role Switcher"
        className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-sm"
      >
        <div className="max-w-md mx-auto grid grid-cols-3 h-16 px-2">
          <button
            type="button"
            onClick={() => navigateManagement('ops')}
            className={`flex flex-col items-center justify-center gap-0.5 transition-colors relative ${
              activeManagementTab === 'ops'
                ? 'text-indigo-600 font-bold'
                : 'text-slate-500 hover:text-slate-900 font-medium'
            }`}
          >
            {activeManagementTab === 'ops' && (
              <span className="absolute top-0 inset-x-6 h-0.5 bg-indigo-600 rounded-b-full" />
            )}
            <Users className="w-5 h-5 shrink-0" />
            <span className="text-[11px] tracking-tight whitespace-nowrap">Ops</span>
          </button>

          <button
            type="button"
            onClick={() => navigateManagement('field')}
            className={`flex flex-col items-center justify-center gap-0.5 transition-colors relative ${
              activeManagementTab === 'field'
                ? 'text-amber-600 font-bold'
                : 'text-slate-500 hover:text-slate-900 font-medium'
            }`}
          >
            {activeManagementTab === 'field' && (
              <span className="absolute top-0 inset-x-6 h-0.5 bg-amber-600 rounded-b-full" />
            )}
            <div className="relative">
              <Radio className="w-5 h-5 shrink-0" />
              {pendingBatteryChecksCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white font-mono text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {pendingBatteryChecksCount}
                </span>
              )}
            </div>
            <span className="text-[11px] tracking-tight whitespace-nowrap">Field</span>
          </button>

          <button
            type="button"
            onClick={() => navigateManagement('tech')}
            className={`flex flex-col items-center justify-center gap-0.5 transition-colors relative ${
              activeManagementTab === 'tech'
                ? 'text-emerald-600 font-bold'
                : 'text-slate-500 hover:text-slate-900 font-medium'
            }`}
          >
            {activeManagementTab === 'tech' && (
              <span className="absolute top-0 inset-x-6 h-0.5 bg-emerald-600 rounded-b-full" />
            )}
            <div className="relative">
              <Wrench className="w-5 h-5 shrink-0" />
              {assignedActiveTechCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white font-mono text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {assignedActiveTechCount}
                </span>
              )}
            </div>
            <span className="text-[11px] tracking-tight whitespace-nowrap">Tech</span>
          </button>
        </div>
      </nav>

      {/* Ownership, Legal & Access Governance Modal */}
      <GovernanceModal
        isOpen={isGovernanceModalOpen}
        onClose={() => setIsGovernanceModalOpen(false)}
        mode="LIVE_COMPANY"
        liveTermsAccepted={true}
        onAcceptLiveTerms={() => setIsGovernanceModalOpen(false)}
        isOpsAuthenticated={Boolean(opsEmail || managerSession)}
      />
      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  const [isTestRoute, setIsTestRoute] = useState<boolean>(() => isTestModeLocation());

  useEffect(() => {
    const syncRoute = () => setIsTestRoute(isTestModeLocation());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  if (isTestRoute) {
    return (
      <LocalTestSandbox
        onExitToLive={() => {
          window.history.pushState({}, '', '/ops');
          setIsTestRoute(false);
        }}
      />
    );
  }

  return <LiveApp />;
}
