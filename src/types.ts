export type RouteZone = string;

export const ROUTE_ZONES: RouteZone[] = [
  'HUDA City Centre',
  'Cyber City',
  'Sector 52',
  'Manesar',
];

export type ManagementPortalRole = 'ops' | 'field' | 'tech';

export type TicketRaisedBy = 'RIDER' | 'TL' | 'MANAGER';

export type AutoWhatsAppStatus = 'SENDING' | 'SENT' | 'WAITING' | 'CANCELLED' | 'ERROR';

export type ShiftStatus =
  | 'OFFLINE'
  | 'PENDING_ONLINE_APPROVAL'
  | 'ONLINE'
  | 'PENDING_OFFLINE_APPROVAL'
  | 'REJECTED';

export type TicketStatus =
  | 'NEW_PENDING_BATTERY_CHECK'
  | 'BATTERY_SWAP_DISPATCHED'
  | 'ASSIGNED_TO_TECH'
  | 'TECH_EN_ROUTE'
  | 'WORK_IN_PROGRESS'
  | 'AWAITING_PAYMENT'
  | 'AWAITING_PHOTO'
  | 'AWAITING_TECH_RATING'
  | 'COMPLETED';

export interface UsedPartEntry {
  partId: string;
  partName: string;
  qty: number;
}

export interface IssuedPartEntry {
  partId: string;
  partName: string;
  issuedQty: number;
}

export interface MissingToolEntry {
  toolName: string;
  reason: string;
}

export interface ReturnPartEntry {
  partId: string;
  partName: string;
  issuedQty: number;
  usedQty: number;
  expectedUnusedQty: number;
  expectedDefectiveQty: number;
  returnedUnusedQty: number;
  returnedDefectiveQty: number;
  shortageNewQty: number;
  shortageDefectiveQty: number;
  shortageReason: string;
}

export interface MasterTool {
  id: string;
  name: string;
  category: string;
  addedBy: string;
  addedByRole: 'TECHNICIAN' | 'FIELD_MANAGER' | 'OPS_MANAGER' | 'SYSTEM';
  active: boolean;
  createdAtMs: number;
}

export interface MasterPart {
  id: string;
  name: string;
  category: string;
  addedBy: string;
  addedByRole: 'FIELD_MANAGER' | 'OPS_MANAGER' | 'SYSTEM';
  active: boolean;
  createdAtMs: number;
}

export interface DailySession {
  id: string;
  techId: string;
  techName: string;
  techMobile: string;
  zone: RouteZone;
  shiftDate: string; // YYYY-MM-DD (IST)
  status: ShiftStatus;
  pendingType: '' | 'ONLINE' | 'OFFLINE';
  rejectContext: '' | 'ONLINE' | 'OFFLINE';
  rejectReason: string;
  rejectedBy?: string;
  rejectedAt?: string;
  approvedBy?: string;
  approvedByRole?: string;
  approvedAt?: string;
  onlineApprovedBy?: string;
  onlineApprovedAt?: string;
  offlineApprovedBy?: string;
  offlineApprovedAt?: string;
  issuedTools: string[];
  returnedTools: string[];
  missingTools: MissingToolEntry[];
  issuedParts: IssuedPartEntry[];
  returnedParts: ReturnPartEntry[];
  onlinePhotoUrl?: string;
  onlinePhotoExpiresAt?: string;
  offlineDefectivePhotoUrl?: string;
  offlinePhotoExpiresAt?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface InventoryLog {
  id: string;
  sessionId: string;
  techId: string;
  techName: string;
  shiftDate: string;
  logType: 'ONLINE_ISSUE' | 'OFFLINE_RETURN';
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  tools: string[];
  parts: (IssuedPartEntry | ReturnPartEntry)[];
  photoUrl?: string;
  photoExpiresAt?: string;
  approvedBy?: string;
  rejectReason?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PendingShortage {
  id: string;
  sessionId: string;
  techId: string;
  techName: string;
  techMobile: string;
  shiftDate: string;
  itemId: string;
  itemName: string;
  itemType: 'TOOL' | 'NEW_PART' | 'DEFECTIVE_PART';
  shortageQty: number;
  reason: string;
  status: 'pending' | 'resolved';
  resolvedBy?: string;
  resolvedAt?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ManagerSession {
  token?: string;
  username: string;
  role: 'OPS_MANAGER_CREDENTIAL';
  expiresAt: string;
}

export interface RiderProfile {
  mobile: string;
  name: string;
  bikeId: string;
  zone: RouteZone;
  vehicleAllotmentDays?: number;
  breakdownCount: number;
  pastBreakdowns: {
    ticketId: string;
    date: string;
    issue: string;
    zone: RouteZone;
    resolution: string;
  }[];
}

export interface OnFieldManager {
  id: string;
  name: string;
  mobile: string;
  zone: RouteZone;
  password?: string;
  passwordHash?: string;
  passwordSalt?: string;
  requireFirstTimeSetup: boolean;
  createdAt: string;
}

export interface TeamLead {
  id: string; // e.g. TL-01
  name: string;
  mobile: string;
  zone: RouteZone;
  password?: string;
  passwordHash?: string;
  passwordSalt?: string;
  createdAt: string;
}

export interface Technician {
  id: string;
  name: string;
  mobile: string;
  zone: RouteZone;
  password?: string;
  passwordHash?: string;
  passwordSalt?: string;
  requireFirstTimeSetup: boolean;
  ratingAvg: number;
  ratingCount: number;
  distanceKm: number;
  createdAt: string;
}

export interface GpsLocation {
  lat: number;
  lng: number;
  address: string;
}

export interface RSATicket {
  id: string;
  createdAt: string;
  updatedAt: string;
  shiftDate?: string; // YYYY-MM-DD (IST)
  raisedBy: TicketRaisedBy;
  raisedByLabel: string;
  riderMobile: string;
  riderName: string;
  bikeId: string;
  batterySerialId: string;
  zone: RouteZone;
  vehicleAllotmentDays: number;
  gpsLocation: GpsLocation;
  googleMapsUrl: string;
  videoFileName: string;
  videoPreviewUrl?: string;
  issueSummary: string;
  status: TicketStatus;
  // Sequential Queue fields
  isAfter4PmQueued?: boolean;
  waitingListPosition?: number;
  // Team Leader (TL) Approval / Rejection & Automatic WhatsApp Status
  tlDecision?: 'APPROVED' | 'REJECTED';
  tlDecisionBy?: string;
  tlDecisionAt?: string;
  whatsappApiStatus?: AutoWhatsAppStatus;
  whatsappApiNotice?: string;
  batteryVerificationResult?: 'BATTERY_FAULTY_SWAP' | 'BATTERY_OK_TECH_ASSIGNED';
  verifiedByFieldManagerId?: string;
  verifiedByFieldManagerName?: string;
  assignedTechId?: string;
  assignedTechName?: string;
  assignedTechMobile?: string;
  queueOrder?: number;
  etaMinutes?: 15 | 30 | 45;
  etaSelectedAt?: string;
  workStartedAt?: string;
  workCompletedAt?: string;
  repairChargeAmount: number;
  partsUsed?: UsedPartEntry[];
  zeroChargeReason?: string;
  below199Reason?: string;
  below199ProofPhotoUrl?: string;
  upiTransactionRef?: string;
  paymentCollectedAt?: string;
  repairPhotoDataUrl?: string;
  // Two-Way Ratings
  riderToTechRating?: {
    stars: number;
    feedback: string;
    ratedAt: string;
  };
  techToRiderRating?: {
    stars: number;
    feedback: string;
    ratedAt: string;
  };
}

export interface AppDataset {
  zones: RouteZone[];
  riders: Record<string, RiderProfile>;
  fieldManagers: OnFieldManager[];
  teamLeads: TeamLead[];
  technicians: Technician[];
  tickets: RSATicket[];
}

export interface LocalInventoryHandlers {
  addTool?: (params: {
    name: string;
    category?: string;
    addedBy: string;
    addedByRole: 'TECHNICIAN' | 'FIELD_MANAGER' | 'OPS_MANAGER';
  }) => Promise<{ ok: boolean; message: string }>;
  addPart?: (params: {
    name: string;
    category?: string;
    addedBy: string;
    addedByRole: 'FIELD_MANAGER' | 'OPS_MANAGER';
  }) => Promise<{ ok: boolean; message: string }>;
  submitGoOnline?: (params: {
    tech: Technician;
    shiftDate: string;
    selectedTools: string[];
    issuedParts: IssuedPartEntry[];
    photoUrl: string;
    photoExpiresAtIso: string;
    isResubmit?: boolean;
  }) => Promise<void>;
  submitGoOffline?: (params: {
    session: DailySession;
    returnedTools: string[];
    missingTools: MissingToolEntry[];
    returnedParts: ReturnPartEntry[];
    defectivePhotoUrl?: string;
    defectivePhotoExpiresAtIso?: string;
  }) => Promise<void>;
  approveSession?: (params: {
    session: DailySession;
    managerName: string;
    managerRole: string;
  }) => Promise<void>;
  rejectSession?: (params: {
    session: DailySession;
    managerName: string;
    reason: string;
  }) => Promise<void>;
  resolveShortage?: (shortage: PendingShortage, managerName: string) => Promise<void>;
  uploadPhoto?: (
    file: File,
    sessionId: string,
    kind: 'online' | 'offline_defective'
  ) => Promise<{ url: string; expiresAtIso: string }>;
  sendDirectAlert?: (params: {
    to: string;
    templateName: string;
    params: string[];
  }) => Promise<{ ok: boolean; message: string }>;
}
