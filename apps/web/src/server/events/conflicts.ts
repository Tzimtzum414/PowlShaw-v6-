import type { LibsqlClient } from "../db/index.ts";

type Executor = Pick<LibsqlClient, "execute">;

/**
 * The engaged-admin blind lock was removed by product decision: staff who
 * participated, judged, seconded or reviewed an event keep full editorial
 * access. These helpers remain as no-op compatibility shims for existing
 * callers and imports; they never open a query.
 */
export async function isAdminEngagedWithEvent(
  _tx: Executor,
  _eventId: string,
  _userId: string,
): Promise<boolean> {
  void _tx;
  void _eventId;
  void _userId;
  return false;
}

export async function isAdminEngagedWithWork(
  _tx: Executor,
  _workId: string,
  _userId: string,
): Promise<boolean> {
  void _tx;
  void _workId;
  void _userId;
  return false;
}

/** Always true: a neutral trustee is no longer required before writing/reveal. */
export async function hasNeutralTrustee(_tx: Executor, _eventId: string): Promise<boolean> {
  void _tx;
  void _eventId;
  return true;
}
