export const RENTAL_BLOCKING_REPAIR_STATUS = "in_progress" as const;

export function repairBlocksRental(status: string): boolean {
  return status === RENTAL_BLOCKING_REPAIR_STATUS;
}