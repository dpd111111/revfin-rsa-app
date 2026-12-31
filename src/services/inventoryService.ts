import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  DailySession,
  InventoryLog,
  IssuedPartEntry,
  MasterPart,
  MasterTool,
  MissingToolEntry,
  OnFieldManager,
  PendingShortage,
  ReturnPartEntry,
  RSATicket,
  TeamLead,
  Technician,
  UsedPartEntry,
} from '../types';
import { getIstDateKey, getIstTimeDisplay } from '../utils/istTime';
import { hashPasswordWithSalt } from '../utils/crypto';
import { syncToGoogleSheet } from './googleSheets';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export const DEFAULT_EV_TOOLS: readonly { id: string; name: string; category: string }[] = [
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

export const DEFAULT_EV_PARTS: readonly { id: string; name: string; category: string }[] = [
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

function slugifyId(prefix: string, name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  const suffix = Math.floor(1000 + Math.random() * 8999);
  return `${prefix}_${clean || 'item'}_${suffix}`;
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function thirtyDaysFromNowTimestamp(): Timestamp {
  return Timestamp.fromDate(new Date(Date.now() + THIRTY_DAYS_MS));
}

function safeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

/**
 * One-time bootstrap of standard EV tools (14) and spare parts (20).
 * Guarded by sentinel document /systemConfig/inventoryBootstrap so it runs only once.
 */
export async function ensureInventoryCatalogSeeded(): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const sentinelRef = doc(db, 'systemConfig', 'inventoryBootstrap');
  try {
    const snap = await getDoc(sentinelRef);
    if (snap.exists()) return;

    const batch = writeBatch(db);
    for (const tool of DEFAULT_EV_TOOLS) {
      batch.set(doc(db, 'master_tools', tool.id), {
        id: tool.id,
        name: tool.name,
        category: tool.category,
        addedBy: 'System Default',
        addedByRole: 'SYSTEM',
        active: true,
        createdAt: serverTimestamp(),
      });
    }
    for (const part of DEFAULT_EV_PARTS) {
      batch.set(doc(db, 'master_parts', part.id), {
        id: part.id,
        name: part.name,
        category: part.category,
        addedBy: 'System Default',
        addedByRole: 'SYSTEM',
        active: true,
        createdAt: serverTimestamp(),
      });
    }
    batch.set(sentinelRef, {
      seeded: true,
      seededByUid: user.uid,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'systemConfig/inventoryBootstrap');
  }
}

/* ===========================
 * REAL-TIME SUBSCRIPTIONS
 * =========================== */

export function subscribeMasterTools(
  onData: (tools: MasterTool[]) => void
): Unsubscribe {
  const q = query(collection(db, 'master_tools'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const items: MasterTool[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          name: String(data.name || ''),
          category: String(data.category || 'General'),
          addedBy: String(data.addedBy || ''),
          addedByRole: (data.addedByRole || 'SYSTEM') as MasterTool['addedByRole'],
          active: data.active !== false,
          createdAtMs: toMs(data.createdAt),
        };
      });
      items.sort((a, b) => a.name.localeCompare(b.name));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'master_tools')
  );
}

export function subscribeMasterParts(
  onData: (parts: MasterPart[]) => void
): Unsubscribe {
  const q = query(collection(db, 'master_parts'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items: MasterPart[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          name: String(data.name || ''),
          category: String(data.category || 'General'),
          addedBy: String(data.addedBy || ''),
          addedByRole: (data.addedByRole || 'SYSTEM') as MasterPart['addedByRole'],
          active: data.active !== false,
          createdAtMs: toMs(data.createdAt),
        };
      });
      items.sort((a, b) => a.name.localeCompare(b.name));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'master_parts')
  );
}

export function subscribeTeamMembers(onData: (members: {
  technicians: Technician[];
  fieldManagers: OnFieldManager[];
  teamLeads: TeamLead[];
}) => void): Unsubscribe {
  const q = query(collection(db, 'team_members'), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const technicians: Technician[] = [];
      const fieldManagers: OnFieldManager[] = [];
      const teamLeads: TeamLead[] = [];

      for (const d of snap.docs) {
        const data = d.data();
        const role = String(data.role || '');
        const createdAtStr =
          data.createdAt instanceof Timestamp
            ? data.createdAt.toDate().toLocaleDateString('en-IN')
            : 'Saved';

        if (role === 'TECHNICIAN') {
          technicians.push({
            id: String(data.id || d.id),
            name: String(data.name || ''),
            mobile: String(data.mobile || ''),
            zone: String(data.zone || 'Cyber City'),
            passwordHash: data.passwordHash ? String(data.passwordHash) : undefined,
            passwordSalt: data.passwordSalt ? String(data.passwordSalt) : undefined,
            requireFirstTimeSetup: Boolean(data.requireFirstTimeSetup),
            ratingAvg: typeof data.ratingAvg === 'number' ? data.ratingAvg : 5.0,
            ratingCount: typeof data.ratingCount === 'number' ? data.ratingCount : 0,
            distanceKm: typeof data.distanceKm === 'number' ? data.distanceKm : 1.0,
            createdAt: createdAtStr,
          });
        } else if (role === 'FIELD_MANAGER') {
          fieldManagers.push({
            id: String(data.id || d.id),
            name: String(data.name || ''),
            mobile: String(data.mobile || ''),
            zone: String(data.zone || 'Cyber City'),
            passwordHash: data.passwordHash ? String(data.passwordHash) : undefined,
            passwordSalt: data.passwordSalt ? String(data.passwordSalt) : undefined,
            requireFirstTimeSetup: Boolean(data.requireFirstTimeSetup),
            createdAt: createdAtStr,
          });
        } else if (role === 'TEAM_LEAD') {
          teamLeads.push({
            id: String(data.id || d.id),
            name: String(data.name || ''),
            mobile: String(data.mobile || ''),
            zone: String(data.zone || 'Cyber City'),
            passwordHash: data.passwordHash ? String(data.passwordHash) : undefined,
            passwordSalt: data.passwordSalt ? String(data.passwordSalt) : undefined,
            createdAt: createdAtStr,
          });
        }
      }

      onData({ technicians, fieldManagers, teamLeads });
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'team_members')
  );
}

export function subscribeDailySessions(
  onData: (sessions: DailySession[]) => void
): Unsubscribe {
  const q = query(collection(db, 'daily_sessions'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items: DailySession[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          techId: String(data.techId || ''),
          techName: String(data.techName || ''),
          techMobile: String(data.techMobile || ''),
          zone: String(data.zone || ''),
          shiftDate: String(data.shiftDate || ''),
          status: (data.status || 'OFFLINE') as DailySession['status'],
          pendingType: (data.pendingType || '') as DailySession['pendingType'],
          rejectContext: (data.rejectContext || '') as DailySession['rejectContext'],
          rejectReason: String(data.rejectReason || ''),
          rejectedBy: data.rejectedBy ? String(data.rejectedBy) : undefined,
          rejectedAt: data.rejectedAt ? String(data.rejectedAt) : undefined,
          approvedBy: data.approvedBy ? String(data.approvedBy) : undefined,
          approvedByRole: data.approvedByRole ? String(data.approvedByRole) : undefined,
          approvedAt: data.approvedAt ? String(data.approvedAt) : undefined,
          onlineApprovedBy: data.onlineApprovedBy ? String(data.onlineApprovedBy) : undefined,
          onlineApprovedAt: data.onlineApprovedAt ? String(data.onlineApprovedAt) : undefined,
          offlineApprovedBy: data.offlineApprovedBy ? String(data.offlineApprovedBy) : undefined,
          offlineApprovedAt: data.offlineApprovedAt ? String(data.offlineApprovedAt) : undefined,
          issuedTools: Array.isArray(data.issuedTools) ? data.issuedTools.map(String) : [],
          returnedTools: Array.isArray(data.returnedTools) ? data.returnedTools.map(String) : [],
          missingTools: Array.isArray(data.missingTools)
            ? (data.missingTools as MissingToolEntry[])
            : [],
          issuedParts: Array.isArray(data.issuedParts)
            ? (data.issuedParts as IssuedPartEntry[])
            : [],
          returnedParts: Array.isArray(data.returnedParts)
            ? (data.returnedParts as ReturnPartEntry[])
            : [],
          onlinePhotoUrl: data.onlinePhotoUrl ? String(data.onlinePhotoUrl) : undefined,
          onlinePhotoExpiresAt: data.onlinePhotoExpiresAt
            ? String(data.onlinePhotoExpiresAt)
            : undefined,
          offlineDefectivePhotoUrl: data.offlineDefectivePhotoUrl
            ? String(data.offlineDefectivePhotoUrl)
            : undefined,
          offlinePhotoExpiresAt: data.offlinePhotoExpiresAt
            ? String(data.offlinePhotoExpiresAt)
            : undefined,
          createdAtMs: toMs(data.createdAt),
          updatedAtMs: toMs(data.updatedAt),
        };
      });
      items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'daily_sessions')
  );
}

export function subscribeInventoryLogs(
  onData: (logs: InventoryLog[]) => void
): Unsubscribe {
  const q = query(collection(db, 'inventory_logs'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items: InventoryLog[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          sessionId: String(data.sessionId || ''),
          techId: String(data.techId || ''),
          techName: String(data.techName || ''),
          shiftDate: String(data.shiftDate || ''),
          logType: (data.logType || 'ONLINE_ISSUE') as InventoryLog['logType'],
          status: (data.status || 'PENDING') as InventoryLog['status'],
          tools: Array.isArray(data.tools) ? data.tools.map(String) : [],
          parts: Array.isArray(data.parts)
            ? (data.parts as (IssuedPartEntry | ReturnPartEntry)[])
            : [],
          photoUrl: data.photoUrl ? String(data.photoUrl) : undefined,
          photoExpiresAt: data.photoExpiresAt ? String(data.photoExpiresAt) : undefined,
          approvedBy: data.approvedBy ? String(data.approvedBy) : undefined,
          rejectReason: data.rejectReason ? String(data.rejectReason) : undefined,
          createdAtMs: toMs(data.createdAt),
          updatedAtMs: toMs(data.updatedAt),
        };
      });
      items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'inventory_logs')
  );
}

export function subscribePendingShortages(
  onData: (shortages: PendingShortage[]) => void
): Unsubscribe {
  const q = query(collection(db, 'pending_shortages'), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const items: PendingShortage[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          sessionId: String(data.sessionId || ''),
          techId: String(data.techId || ''),
          techName: String(data.techName || ''),
          techMobile: String(data.techMobile || ''),
          shiftDate: String(data.shiftDate || ''),
          itemId: String(data.itemId || ''),
          itemName: String(data.itemName || ''),
          itemType: (data.itemType || 'TOOL') as PendingShortage['itemType'],
          shortageQty: Number(data.shortageQty || 1),
          reason: String(data.reason || ''),
          status: (data.status === 'resolved' ? 'resolved' : 'pending') as
            | 'pending'
            | 'resolved',
          resolvedBy: data.resolvedBy ? String(data.resolvedBy) : undefined,
          resolvedAt: data.resolvedAt ? String(data.resolvedAt) : undefined,
          createdAtMs: toMs(data.createdAt),
          updatedAtMs: toMs(data.updatedAt),
        };
      });
      items.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
        return a.createdAtMs - b.createdAtMs;
      });
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'pending_shortages')
  );
}

export function subscribeCloudTicketMetadata(
  onData: (
    metaById: Record<
      string,
      {
        shiftDate: string;
        assignedTechId?: string;
        assignedTechName?: string;
        status?: string;
        partsUsed: UsedPartEntry[];
      }
    >
  ) => void
): Unsubscribe {
  const q = query(collection(db, 'tickets'), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<
        string,
        {
          shiftDate: string;
          assignedTechId?: string;
          assignedTechName?: string;
          status?: string;
          partsUsed: UsedPartEntry[];
        }
      > = {};
      for (const d of snap.docs) {
        const data = d.data();
        map[String(data.id || d.id)] = {
          shiftDate: String(data.shiftDate || ''),
          assignedTechId: data.assignedTechId ? String(data.assignedTechId) : undefined,
          assignedTechName: data.assignedTechName ? String(data.assignedTechName) : undefined,
          status: data.status ? String(data.status) : undefined,
          partsUsed: Array.isArray(data.partsUsed) ? (data.partsUsed as UsedPartEntry[]) : [],
        };
      }
      onData(map);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'tickets')
  );
}

/* ===========================
 * MASTER TOOLS & PARTS
 * =========================== */

export async function addMasterTool(params: {
  name: string;
  category?: string;
  addedBy: string;
  addedByRole: 'TECHNICIAN' | 'FIELD_MANAGER' | 'OPS_MANAGER';
}): Promise<{ ok: boolean; message: string }> {
  const cleanName = params.name.trim().slice(0, 120);
  if (!cleanName) return { ok: false, message: 'Enter a valid tool name.' };
  const id = slugifyId('tool', cleanName);
  try {
    await setDoc(doc(db, 'master_tools', id), {
      id,
      name: cleanName,
      category: (params.category || 'Custom').trim().slice(0, 60) || 'Custom',
      addedBy: params.addedBy.trim().slice(0, 120) || 'Staff',
      addedByRole: params.addedByRole,
      active: true,
      createdAt: serverTimestamp(),
    });
    return { ok: true, message: `Tool "${cleanName}" saved to cloud catalog.` };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `master_tools/${id}`);
  }
}

export async function addMasterPart(params: {
  name: string;
  category?: string;
  addedBy: string;
  addedByRole: 'FIELD_MANAGER' | 'OPS_MANAGER';
}): Promise<{ ok: boolean; message: string }> {
  const cleanName = params.name.trim().slice(0, 120);
  if (!cleanName) return { ok: false, message: 'Enter a valid spare part name.' };
  const id = slugifyId('part', cleanName);
  try {
    await setDoc(doc(db, 'master_parts', id), {
      id,
      name: cleanName,
      category: (params.category || 'Custom').trim().slice(0, 60) || 'Custom',
      addedBy: params.addedBy.trim().slice(0, 120) || 'Manager',
      addedByRole: params.addedByRole,
      active: true,
      createdAt: serverTimestamp(),
    });
    return { ok: true, message: `Part "${cleanName}" saved to cloud catalog.` };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `master_parts/${id}`);
  }
}

/* ===========================
 * TEAM MEMBERS (Firestore Permanent)
 * =========================== */

export async function saveTeamMemberToCloud(params: {
  id: string;
  role: 'TECHNICIAN' | 'FIELD_MANAGER' | 'TEAM_LEAD';
  name: string;
  mobile: string;
  zone: string;
  plainPassword?: string;
  requireFirstTimeSetup: boolean;
  ratingAvg?: number;
  ratingCount?: number;
  distanceKm?: number;
}): Promise<void> {
  const memberId = safeId(params.id);
  const payload: Record<string, unknown> = {
    id: memberId,
    role: params.role,
    name: params.name.trim().slice(0, 120),
    mobile: params.mobile.replace(/\D/g, '').slice(0, 10),
    zone: params.zone.trim().slice(0, 80) || 'Cyber City',
    requireFirstTimeSetup: params.requireFirstTimeSetup,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.plainPassword && params.plainPassword.trim().length > 0) {
    const { hash, salt } = await hashPasswordWithSalt(params.plainPassword.trim());
    payload.passwordHash = hash;
    payload.passwordSalt = salt;
    payload.requireFirstTimeSetup = false;
  }

  if (params.role === 'TECHNICIAN') {
    payload.ratingAvg = params.ratingAvg ?? 5.0;
    payload.ratingCount = params.ratingCount ?? 0;
    payload.distanceKm = params.distanceKm ?? Number((0.7 + Math.random() * 1.8).toFixed(1));
  }

  try {
    await setDoc(doc(db, 'team_members', memberId), payload);
    void syncToGoogleSheet('team_members', {
      action: 'ADD',
      id: memberId,
      role: params.role,
      name: payload.name,
      mobile: payload.mobile,
      zone: payload.zone,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `team_members/${memberId}`);
  }
}

export async function updateTeamMemberPassword(
  memberId: string,
  newPlainPassword: string
): Promise<void> {
  const id = safeId(memberId);
  const { hash, salt } = await hashPasswordWithSalt(newPlainPassword.trim());
  try {
    await updateDoc(doc(db, 'team_members', id), {
      passwordHash: hash,
      passwordSalt: salt,
      requireFirstTimeSetup: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `team_members/${id}`);
  }
}

export async function resetTeamMemberPasswordCloud(memberId: string): Promise<void> {
  const id = safeId(memberId);
  try {
    await updateDoc(doc(db, 'team_members', id), {
      passwordHash: '',
      passwordSalt: '',
      requireFirstTimeSetup: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `team_members/${id}`);
  }
}

export async function deleteTeamMemberFromCloud(memberId: string): Promise<void> {
  const id = safeId(memberId);
  try {
    await deleteDoc(doc(db, 'team_members', id));
    void syncToGoogleSheet('team_members', {
      action: 'DELETE',
      id,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `team_members/${id}`);
  }
}

/* ===========================
 * TICKET CLOUD SYNC (with partsUsed)
 * =========================== */

export async function syncTicketToFirestore(
  ticket: RSATicket,
  partsUsedOverride?: UsedPartEntry[]
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const ticketId = safeId(ticket.id);
  const shiftDate = ticket.shiftDate || getIstDateKey();
  const safePartsUsed = (partsUsedOverride ?? ticket.partsUsed ?? [])
    .filter((p) => p.qty > 0)
    .slice(0, 40);

  const payload: Record<string, unknown> = {
    id: ticketId,
    shiftDate,
    status: String(ticket.status).slice(0, 60),
    riderMobile: String(ticket.riderMobile || '').slice(0, 20),
    riderName: String(ticket.riderName || 'Rider').slice(0, 120),
    bikeId: String(ticket.bikeId || '').slice(0, 60),
    batterySerialId: String(ticket.batterySerialId || '').slice(0, 60),
    zone: String(ticket.zone || '').slice(0, 80),
    issueSummary: String(ticket.issueSummary || '').slice(0, 500),
    googleMapsUrl: String(ticket.googleMapsUrl || '').slice(0, 300),
    assignedTechId: String(ticket.assignedTechId || '').slice(0, 128),
    assignedTechName: String(ticket.assignedTechName || '').slice(0, 120),
    repairChargeAmount: Number.isFinite(ticket.repairChargeAmount)
      ? Math.max(0, ticket.repairChargeAmount)
      : 0,
    partsUsed: safePartsUsed,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'tickets', ticketId), payload, { merge: true });
    void syncToGoogleSheet('tickets', {
      ...payload,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.warn('[Firestore] Ticket cloud sync skipped:', error);
  }
}

/* ===========================
 * DAILY SESSIONS & APPROVAL FLOW (OR LOGIC)
 * =========================== */

export function buildDailySessionId(techId: string, shiftDate: string = getIstDateKey()): string {
  return safeId(`${techId}_${shiftDate}`);
}

export async function submitGoOnlineRequest(params: {
  tech: Technician;
  shiftDate: string;
  selectedTools: string[];
  issuedParts: IssuedPartEntry[];
  photoUrl: string;
  photoExpiresAtIso: string;
  isResubmit?: boolean;
}): Promise<void> {
  const sessionId = buildDailySessionId(params.tech.id, params.shiftDate);
  const logId = safeId(`log_on_${sessionId}`);
  const cleanTools = params.selectedTools.slice(0, 60);
  const cleanParts = params.issuedParts.filter((p) => p.issuedQty > 0).slice(0, 60);

  const sessionRef = doc(db, 'daily_sessions', sessionId);
  const logRef = doc(db, 'inventory_logs', logId);
  const expiresAt = thirtyDaysFromNowTimestamp();

  try {
    const existingSnap = await getDoc(sessionRef);
    const batch = writeBatch(db);

    if (existingSnap.exists()) {
      batch.update(sessionRef, {
        status: 'PENDING_ONLINE_APPROVAL',
        pendingType: 'ONLINE',
        rejectContext: '',
        rejectReason: '',
        issuedTools: cleanTools,
        issuedParts: cleanParts,
        onlinePhotoUrl: params.photoUrl,
        onlinePhotoExpiresAt: params.photoExpiresAtIso,
        updatedAt: serverTimestamp(),
        expiresAt,
      });
    } else {
      batch.set(sessionRef, {
        id: sessionId,
        techId: params.tech.id,
        techName: params.tech.name.slice(0, 120),
        techMobile: params.tech.mobile.replace(/\D/g, '').slice(0, 10),
        zone: params.tech.zone.slice(0, 80),
        shiftDate: params.shiftDate,
        status: 'PENDING_ONLINE_APPROVAL',
        pendingType: 'ONLINE',
        rejectContext: '',
        rejectReason: '',
        issuedTools: cleanTools,
        returnedTools: [],
        missingTools: [],
        issuedParts: cleanParts,
        returnedParts: [],
        onlinePhotoUrl: params.photoUrl,
        onlinePhotoExpiresAt: params.photoExpiresAtIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        expiresAt,
      });
    }

    const logSnap = await getDoc(logRef);
    if (logSnap.exists()) {
      batch.update(logRef, {
        status: 'PENDING',
        tools: cleanTools,
        parts: cleanParts,
        photoUrl: params.photoUrl,
        photoExpiresAt: params.photoExpiresAtIso,
        rejectReason: '',
        updatedAt: serverTimestamp(),
        expiresAt,
      });
    } else {
      batch.set(logRef, {
        id: logId,
        sessionId,
        techId: params.tech.id,
        techName: params.tech.name.slice(0, 120),
        shiftDate: params.shiftDate,
        logType: 'ONLINE_ISSUE',
        status: 'PENDING',
        tools: cleanTools,
        parts: cleanParts,
        photoUrl: params.photoUrl,
        photoExpiresAt: params.photoExpiresAtIso,
        approvedBy: '',
        rejectReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        expiresAt,
      });
    }

    await batch.commit();

    void syncToGoogleSheet('daily_sessions', {
      sessionId,
      techId: params.tech.id,
      techName: params.tech.name,
      shiftDate: params.shiftDate,
      event: params.isResubmit ? 'ONLINE_RESUBMITTED' : 'ONLINE_REQUESTED',
      toolsCount: cleanTools.length,
      parts: cleanParts,
    });
    void syncToGoogleSheet('inventory_logs', {
      logId,
      sessionId,
      logType: 'ONLINE_ISSUE',
      status: 'PENDING',
      techName: params.tech.name,
      tools: cleanTools,
      parts: cleanParts,
      photoExpiresAt: params.photoExpiresAtIso,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `daily_sessions/${sessionId}`);
  }
}

export async function submitGoOfflineRequest(params: {
  session: DailySession;
  returnedTools: string[];
  missingTools: MissingToolEntry[];
  returnedParts: ReturnPartEntry[];
  defectivePhotoUrl?: string;
  defectivePhotoExpiresAtIso?: string;
}): Promise<void> {
  const sessionId = params.session.id;
  const logId = safeId(`log_off_${sessionId}`);
  const sessionRef = doc(db, 'daily_sessions', sessionId);
  const logRef = doc(db, 'inventory_logs', logId);
  const expiresAt = thirtyDaysFromNowTimestamp();

  const cleanReturnedTools = params.returnedTools.slice(0, 60);
  const cleanMissingTools = params.missingTools.slice(0, 60);
  const cleanReturnedParts = params.returnedParts.slice(0, 60);

  try {
    const logSnap = await getDoc(logRef);
    const batch = writeBatch(db);

    const sessionUpdate: Record<string, unknown> = {
      status: 'PENDING_OFFLINE_APPROVAL',
      pendingType: 'OFFLINE',
      rejectContext: '',
      rejectReason: '',
      returnedTools: cleanReturnedTools,
      missingTools: cleanMissingTools,
      returnedParts: cleanReturnedParts,
      updatedAt: serverTimestamp(),
      expiresAt,
    };

    if (params.defectivePhotoUrl) {
      sessionUpdate.offlineDefectivePhotoUrl = params.defectivePhotoUrl;
      sessionUpdate.offlinePhotoExpiresAt = params.defectivePhotoExpiresAtIso || '';
    }

    batch.update(sessionRef, sessionUpdate);

    if (logSnap.exists()) {
      batch.update(logRef, {
        status: 'PENDING',
        tools: cleanReturnedTools,
        parts: cleanReturnedParts,
        photoUrl: params.defectivePhotoUrl || '',
        photoExpiresAt: params.defectivePhotoExpiresAtIso || '',
        rejectReason: '',
        updatedAt: serverTimestamp(),
        expiresAt,
      });
    } else {
      batch.set(logRef, {
        id: logId,
        sessionId,
        techId: params.session.techId,
        techName: params.session.techName,
        shiftDate: params.session.shiftDate,
        logType: 'OFFLINE_RETURN',
        status: 'PENDING',
        tools: cleanReturnedTools,
        parts: cleanReturnedParts,
        photoUrl: params.defectivePhotoUrl || '',
        photoExpiresAt: params.defectivePhotoExpiresAtIso || '',
        approvedBy: '',
        rejectReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        expiresAt,
      });
    }

    await batch.commit();

    void syncToGoogleSheet('daily_sessions', {
      sessionId,
      techId: params.session.techId,
      techName: params.session.techName,
      shiftDate: params.session.shiftDate,
      event: 'OFFLINE_REQUESTED',
      returnedToolsCount: cleanReturnedTools.length,
      missingTools: cleanMissingTools,
      returnedParts: cleanReturnedParts,
    });
    void syncToGoogleSheet('inventory_logs', {
      logId,
      sessionId,
      logType: 'OFFLINE_RETURN',
      status: 'PENDING',
      techName: params.session.techName,
      tools: cleanReturnedTools,
      parts: cleanReturnedParts,
      photoExpiresAt: params.defectivePhotoExpiresAtIso || '',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `daily_sessions/${sessionId}`);
  }
}

/**
 * OR-Logic Manager Approval:
 * Whichever manager (On-Field Manager OR Operations Manager) approves first
 * transitions the request immediately and logs `pending_shortages` permanently if any item is short.
 */
export async function approveSessionRequest(params: {
  session: DailySession;
  managerName: string;
  managerRole: string;
}): Promise<void> {
  const isOnlineApproval = params.session.pendingType === 'ONLINE';
  const nextStatus = isOnlineApproval ? 'ONLINE' : 'OFFLINE';
  const timeStampLabel = `${getIstDateKey()} ${getIstTimeDisplay()}`;
  const expiresAt = thirtyDaysFromNowTimestamp();
  const logId = safeId(`${isOnlineApproval ? 'log_on' : 'log_off'}_${params.session.id}`);

  try {
    const batch = writeBatch(db);
    const sessionUpdate: Record<string, unknown> = {
      status: nextStatus,
      pendingType: '',
      rejectContext: '',
      rejectReason: '',
      approvedBy: params.managerName.slice(0, 120),
      approvedByRole: params.managerRole.slice(0, 40),
      approvedAt: timeStampLabel,
      updatedAt: serverTimestamp(),
      expiresAt,
    };

    if (isOnlineApproval) {
      sessionUpdate.onlineApprovedBy = params.managerName.slice(0, 120);
      sessionUpdate.onlineApprovedAt = timeStampLabel;
    } else {
      sessionUpdate.offlineApprovedBy = params.managerName.slice(0, 120);
      sessionUpdate.offlineApprovedAt = timeStampLabel;
    }

    batch.update(doc(db, 'daily_sessions', params.session.id), sessionUpdate);

    const logSnap = await getDoc(doc(db, 'inventory_logs', logId));
    if (logSnap.exists()) {
      batch.update(doc(db, 'inventory_logs', logId), {
        status: 'APPROVED',
        approvedBy: params.managerName.slice(0, 120),
        rejectReason: '',
        updatedAt: serverTimestamp(),
        expiresAt,
      });
    }

    // Create permanent pending_shortages records on Offline return approval (NO expiresAt!)
    const createdShortages: Record<string, unknown>[] = [];
    if (!isOnlineApproval) {
      for (const mt of params.session.missingTools) {
        const shortageId = safeId(`sh_tool_${params.session.id}_${slugifyId('t', mt.toolName)}`);
        const sObj = {
          id: shortageId,
          sessionId: params.session.id,
          techId: params.session.techId,
          techName: params.session.techName,
          techMobile: params.session.techMobile,
          shiftDate: params.session.shiftDate,
          itemId: slugifyId('tool', mt.toolName),
          itemName: mt.toolName.slice(0, 120),
          itemType: 'TOOL',
          shortageQty: 1,
          reason: (mt.reason || 'Tool not returned').slice(0, 500),
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        batch.set(doc(db, 'pending_shortages', shortageId), sObj);
        createdShortages.push({ ...sObj, createdAt: new Date().toISOString() });
      }

      for (const rp of params.session.returnedParts) {
        if (rp.shortageNewQty > 0) {
          const shortageId = safeId(`sh_new_${params.session.id}_${rp.partId}`);
          const sObj = {
            id: shortageId,
            sessionId: params.session.id,
            techId: params.session.techId,
            techName: params.session.techName,
            techMobile: params.session.techMobile,
            shiftDate: params.session.shiftDate,
            itemId: rp.partId.slice(0, 128),
            itemName: rp.partName.slice(0, 120),
            itemType: 'NEW_PART',
            shortageQty: Math.min(1000, Math.max(1, rp.shortageNewQty)),
            reason: (rp.shortageReason || 'Unused new part short on return').slice(0, 500),
            status: 'pending',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          batch.set(doc(db, 'pending_shortages', shortageId), sObj);
          createdShortages.push({ ...sObj, createdAt: new Date().toISOString() });
        }
        if (rp.shortageDefectiveQty > 0) {
          const shortageId = safeId(`sh_def_${params.session.id}_${rp.partId}`);
          const sObj = {
            id: shortageId,
            sessionId: params.session.id,
            techId: params.session.techId,
            techName: params.session.techName,
            techMobile: params.session.techMobile,
            shiftDate: params.session.shiftDate,
            itemId: rp.partId.slice(0, 128),
            itemName: rp.partName.slice(0, 120),
            itemType: 'DEFECTIVE_PART',
            shortageQty: Math.min(1000, Math.max(1, rp.shortageDefectiveQty)),
            reason: (rp.shortageReason || 'Old defective part not returned').slice(0, 500),
            status: 'pending',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          batch.set(doc(db, 'pending_shortages', shortageId), sObj);
          createdShortages.push({ ...sObj, createdAt: new Date().toISOString() });
        }
      }
    }

    await batch.commit();

    void syncToGoogleSheet('daily_sessions', {
      sessionId: params.session.id,
      techName: params.session.techName,
      shiftDate: params.session.shiftDate,
      event: isOnlineApproval ? 'ONLINE_APPROVED' : 'OFFLINE_APPROVED',
      approvedBy: params.managerName,
      approvedAt: timeStampLabel,
    });
    for (const s of createdShortages) {
      void syncToGoogleSheet('pending_shortages', s);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `daily_sessions/${params.session.id}`);
  }
}

export async function rejectSessionRequest(params: {
  session: DailySession;
  managerName: string;
  reason: string;
}): Promise<void> {
  const rejectContext = params.session.pendingType || 'ONLINE';
  const timeStampLabel = `${getIstDateKey()} ${getIstTimeDisplay()}`;
  const cleanReason = params.reason.trim().slice(0, 500);
  const logId = safeId(`${rejectContext === 'ONLINE' ? 'log_on' : 'log_off'}_${params.session.id}`);
  const expiresAt = thirtyDaysFromNowTimestamp();

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'daily_sessions', params.session.id), {
      status: 'REJECTED',
      pendingType: '',
      rejectContext,
      rejectReason: cleanReason,
      rejectedBy: params.managerName.slice(0, 120),
      rejectedAt: timeStampLabel,
      updatedAt: serverTimestamp(),
      expiresAt,
    });

    const logSnap = await getDoc(doc(db, 'inventory_logs', logId));
    if (logSnap.exists()) {
      batch.update(doc(db, 'inventory_logs', logId), {
        status: 'REJECTED',
        rejectReason: cleanReason,
        updatedAt: serverTimestamp(),
        expiresAt,
      });
    }

    await batch.commit();

    void syncToGoogleSheet('daily_sessions', {
      sessionId: params.session.id,
      techName: params.session.techName,
      shiftDate: params.session.shiftDate,
      event: `${rejectContext}_REJECTED`,
      rejectedBy: params.managerName,
      rejectReason: cleanReason,
      rejectedAt: timeStampLabel,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `daily_sessions/${params.session.id}`);
  }
}

export async function resolvePendingShortage(
  shortage: PendingShortage,
  managerName: string
): Promise<void> {
  const resolvedAt = `${getIstDateKey()} ${getIstTimeDisplay()}`;
  try {
    await updateDoc(doc(db, 'pending_shortages', shortage.id), {
      status: 'resolved',
      resolvedBy: managerName.slice(0, 120),
      resolvedAt,
      updatedAt: serverTimestamp(),
    });
    void syncToGoogleSheet('pending_shortages', {
      id: shortage.id,
      techName: shortage.techName,
      itemName: shortage.itemName,
      itemType: shortage.itemType,
      shortageQty: shortage.shortageQty,
      status: 'resolved',
      resolvedBy: managerName,
      resolvedAt,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `pending_shortages/${shortage.id}`);
  }
}
