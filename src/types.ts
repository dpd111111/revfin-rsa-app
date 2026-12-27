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
  requireFirstTimeSetup: boolean;
  createdAt: string;
}

export interface TeamLead {
  id: string; // e.g. TL-01
  name: string;
  mobile: string;
  zone: RouteZone;
  password: string;
  createdAt: string;
}

export interface Technician {
  id: string;
  name: string;
  mobile: string;
  zone: RouteZone;
  password?: string;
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
