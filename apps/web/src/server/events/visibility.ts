import type { EventCapabilitiesConfigDto } from "@powlshaw/contracts";

/** Compare instants, including older UTC strings that omitted milliseconds. */
export function eventDeadlineReached(deadline: string | null, now: Date): boolean {
  return deadline !== null && Date.parse(deadline) <= now.getTime();
}

/** Read only V6 fields; an old unsupported key must not unmask a stage-anonymous event. */
export function readEventVisibility(
  json: string,
): Pick<EventCapabilitiesConfigDto, "visibilityMode" | "allowOfflineKeywordsDisplay"> {
  try {
    const value = JSON.parse(json) as {
      visibilityMode?: unknown;
      allowOfflineKeywordsDisplay?: unknown;
    } | null;
    return {
      visibilityMode:
        value?.visibilityMode === "stage_anonymous" ? "stage_anonymous" : "public_signed",
      allowOfflineKeywordsDisplay: value?.allowOfflineKeywordsDisplay === true,
    };
  } catch {
    return { visibilityMode: "public_signed", allowOfflineKeywordsDisplay: false };
  }
}
