/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Radio, Users, Wrench, Zap, Loader2, RefreshCw } from 'lucide-react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AppDataset,
  GpsLocation,
  ManagementPortalRole,
  OnFieldManager,
  RouteZone,
  RSATicket,
  TeamLead,
  Technician,
  TicketRaisedBy,
} from './types';
import { buildGoogleMapsUrl, INITIAL_APP_DATASET } from './mockData';
import { auth } from './firebase';
import {
  checkUserAuthorization,
  redeemOneTimeInviteCode,
  signInWithGooglePopup,
  signOutGoogle,
} from './services/authAccessService';
import { GovernanceModal } from './components/GovernanceModal';
import { RiderSosPortal } from './components/RiderSosPortal';
import { OpsManagerPortal } from './components/OpsManagerPortal';
import { FieldManagerPortal } from './components/FieldManagerPortal';
import { TechnicianPortal } from './components/TechnicianPortal';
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

export default function App() {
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

  // Authentication Sessions for Field / TL / Tech portals
  const [loggedInFieldManagerId, setLoggedInFieldManagerId] = useState<string | null>(null);
  const [loggedInTlId, setLoggedInTlId] = useState<string | null>(null);
  const [loggedInTechId, setLoggedInTechId] = useState<string | null>(null);

  const opsEmail = opsAuthorized && firebaseUser?.email ? firebaseUser.email.toLowerCase() : null;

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
        const remoteMap = new Map(result.tickets.map((t) => [t.id, t]));
        // Keep any optimistic tickets that are still being posted to backend
        const pendingLocal = prev.tickets.filter(
          (t) => optimisticIdsRef.current.has(t.id) && !remoteMap.has(t.id)
        );
        // Clear confirmed IDs from optimistic tracker
        for (const t of result.tickets) {
          if (optimisticIdsRef.current.has(t.id)) {
            optimisticIdsRef.current.delete(t.id);
          }
        }
        return {
          ...prev,
          tickets: [...pendingLocal, ...result.tickets],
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

  // Shared Ticket Creation: saves to POST /api/tickets AND triggers POST /api/ticket/create
  const createTicketWithQueueRules = (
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

    // 1) Persist ticket to shared backend: POST https://devi-rsa-api.onrender.com/api/tickets
    // 2) Trigger automatic WhatsApp dispatch: POST https://devi-rsa-api.onrender.com/api/ticket/create
    void (async () => {
      await createTicketOnBackend(newTicket);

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

  // Helper to apply ticket update optimistically AND persist via PUT /api/tickets/:id
  const persistTicketPatch = (ticketId: string, patch: Partial<RSATicket>) => {
    setDataset((prev) => ({
      ...prev,
      tickets: prev.tickets.map((t) =>
        t.id === ticketId ? { ...t, ...patch, updatedAt: 'Just now' } : t
      ),
    }));
    void updateTicketOnBackend(ticketId, patch);
  };

  // 1. RIDER SOS: Create Ticket
  const handleCreateSosTicket = (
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
  ): RSATicket => {
    return createTicketWithQueueRules(ticketData, 'RIDER', 'Rider');
  };

  // 1C. TL (Team Lead): Create Ticket on behalf of a rider
  const handleCreateTicketAsTl = (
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
  ): RSATicket => {
    return createTicketWithQueueRules(ticketData, 'TL', `TL (${tl.id})`);
  };

  // 1D. ON-FIELD MANAGER: Create Ticket on behalf of a rider
  const handleCreateTicketAsManager = (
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
  ): RSATicket => {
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
    setDataset((prev) => ({
      ...prev,
      teamLeads: [
        ...prev.teamLeads,
        {
          ...tl,
          id: cleanId,
          createdAt: 'Just now',
        },
      ],
    }));
    return { ok: true, message: `Added Team Lead ${tl.name} (${cleanId}).` };
  };

  const handleRemoveTeamLead = (tlId: string) => {
    setDataset((prev) => ({
      ...prev,
      teamLeads: prev.teamLeads.filter((tl) => tl.id !== tlId),
    }));
    if (loggedInTlId === tlId) {
      setLoggedInTlId(null);
    }
  };

  const handleAddFieldManager = (manager: Omit<OnFieldManager, 'id' | 'createdAt'>) => {
    setDataset((prev) => {
      const newFm: OnFieldManager = {
        ...manager,
        id: `FM-${105 + prev.fieldManagers.length}`,
        createdAt: 'Just now',
      };
      return {
        ...prev,
        fieldManagers: [...prev.fieldManagers, newFm],
      };
    });
  };

  const handleResetFieldManagerPassword = (managerId: string) => {
    setDataset((prev) => ({
      ...prev,
      fieldManagers: prev.fieldManagers.map((fm) =>
        fm.id === managerId
          ? { ...fm, password: undefined, requireFirstTimeSetup: true }
          : fm
      ),
    }));
    if (loggedInFieldManagerId === managerId) {
      setLoggedInFieldManagerId(null);
    }
  };

  const handleRemoveFieldManager = (managerId: string) => {
    setDataset((prev) => ({
      ...prev,
      fieldManagers: prev.fieldManagers.filter((fm) => fm.id !== managerId),
    }));
    if (loggedInFieldManagerId === managerId) {
      setLoggedInFieldManagerId(null);
    }
  };

  const handleAddTechnician = (
    tech: Omit<Technician, 'id' | 'createdAt' | 'ratingAvg' | 'ratingCount' | 'distanceKm'>
  ) => {
    setDataset((prev) => {
      const newTech: Technician = {
        ...tech,
        id: `TECH-${206 + prev.technicians.length}`,
        ratingAvg: 5.0,
        ratingCount: 1,
        distanceKm: Number((0.7 + Math.random() * 1.8).toFixed(1)),
        createdAt: 'Just now',
      };
      return {
        ...prev,
        technicians: [...prev.technicians, newTech],
      };
    });
  };

  const handleResetTechnicianPassword = (techId: string) => {
    setDataset((prev) => ({
      ...prev,
      technicians: prev.technicians.map((t) =>
        t.id === techId ? { ...t, password: undefined, requireFirstTimeSetup: true } : t
      ),
    }));
    if (loggedInTechId === techId) {
      setLoggedInTechId(null);
    }
  };

  const handleRemoveTechnician = (techId: string) => {
    setDataset((prev) => ({
      ...prev,
      technicians: prev.technicians.filter((t) => t.id !== techId),
    }));
    if (loggedInTechId === techId) {
      setLoggedInTechId(null);
    }
  };

  // Manual Override Assign (Ops) -> PUT /api/tickets/:id + automatic devi_rsa_tech_assigned with Google Maps link
  const handleManualOverrideAssign = (
    ticketId: string,
    techId: string
  ): { ok: boolean; message: string } => {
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
    setDataset((prev) => ({
      ...prev,
      fieldManagers: prev.fieldManagers.map((fm) =>
        fm.id === managerId
          ? { ...fm, password: newPassword, requireFirstTimeSetup: false }
          : fm
      ),
    }));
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
    setDataset((prev) => ({
      ...prev,
      technicians: prev.technicians.map((t) =>
        t.id === techId ? { ...t, password: newPassword, requireFirstTimeSetup: false } : t
      ),
    }));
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
    }
  ) => {
    persistTicketPatch(ticketId, {
      status: 'AWAITING_PAYMENT',
      workCompletedAt: 'Just now',
      repairChargeAmount: billingDetails.finalAmount,
      zeroChargeReason: billingDetails.zeroChargeReason,
      below199Reason: billingDetails.below199Reason,
      below199ProofPhotoUrl: billingDetails.below199ProofPhotoUrl,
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
          />
        </main>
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
            onLoginTl={(id) => setLoggedInTlId(id)}
            onLogoutTl={() => setLoggedInTlId(null)}
            onCreateTicketAsTl={handleCreateTicketAsTl}
            onTlTicketDecision={handleTlTicketDecision}
          />
        )}

        {activeManagementTab === 'field' && (
          <FieldManagerPortal
            dataset={dataset}
            loggedInFieldManagerId={loggedInFieldManagerId}
            onLoginFieldManager={(id) => setLoggedInFieldManagerId(id)}
            onLogoutFieldManager={() => setLoggedInFieldManagerId(null)}
            onCompleteFirstTimePassword={handleFieldManagerFirstTimePassword}
            onVerifyBatteryFaultySwap={handleVerifyBatteryFaultySwap}
            onVerifyBatteryOkAutoAssign={handleVerifyBatteryOkAutoAssign}
            getTechActiveCount={(id) => getTechActiveCount(id)}
            loggedInTlId={loggedInTlId}
            onLoginTl={(id) => setLoggedInTlId(id)}
            onLogoutTl={() => setLoggedInTlId(null)}
            onCreateTicketAsTl={handleCreateTicketAsTl}
            onCreateTicketAsManager={handleCreateTicketAsManager}
            onTlTicketDecision={handleTlTicketDecision}
          />
        )}

        {activeManagementTab === 'tech' && (
          <TechnicianPortal
            dataset={dataset}
            loggedInTechId={loggedInTechId}
            onLoginTech={(id) => setLoggedInTechId(id)}
            onLogoutTech={() => setLoggedInTechId(null)}
            onCompleteFirstTimePassword={handleTechFirstTimePassword}
            onStartTicketSelectEta={handleStartTicketSelectEta}
            onStartWork={handleStartWork}
            onUpdateTicketAllotmentDays={handleUpdateTicketAllotmentDays}
            onCompleteWorkGenerateQr={handleCompleteWorkGenerateQr}
            onConfirmPaymentCollected={handleConfirmPaymentCollected}
            onSubmitLiveRepairPhoto={handleSubmitLiveRepairPhoto}
            onRateRiderAndCloseTicket={handleRateRiderAndCloseTicket}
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
        isOpsAuthenticated={Boolean(opsEmail)}
      />
    </div>
  );
}
