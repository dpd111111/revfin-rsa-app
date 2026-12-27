import { AppDataset, ROUTE_ZONES } from './types';

// Zero hardcoded/fake technicians, managers, TLs, riders, or sample tickets.
// Team members are added dynamically by Operations Manager (/ops),
// and tickets are synced live from the shared Render backend API (/api/tickets).
export const INITIAL_APP_DATASET: AppDataset = {
  zones: [...ROUTE_ZONES],
  riders: {},
  fieldManagers: [],
  teamLeads: [],
  technicians: [],
  tickets: [],
};

export function buildGoogleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}
