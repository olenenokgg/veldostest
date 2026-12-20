export const LYUBLINO_LOCATION_ID = "49a7a7ec-3194-4982-8b0e-3af713a6c0eb";

// The database also checks the manager's membership in this location.
export function canViewShiftHistory(isOwner: boolean, isManager: boolean, locationId: string | null): boolean {
  return isOwner || (isManager && locationId === LYUBLINO_LOCATION_ID);
}