/** Every reason an action can fail. Each one has a message in src/messages (checked by a test). */
export const errorCodes = [
  "FAILED",
  "SIGNED_OUT",
  "NOT_ALLOWED",
  "NOT_FOUND",
  // form fields
  "REQUIRED",
  "TOO_LONG",
  "INVALID_CHOICE",
  "INVALID_PRICE",
  "PRICE_TOO_HIGH",
  "PHOTO_UNREADABLE",
  "TOO_MANY_PHOTOS",
  "PHOTOS_TODAY",
  "PHOTOS_UNAVAILABLE",
  "INVALID_DATE",
  "DATE_IN_PAST",
  "DATE_TOO_FAR",
  "INVALID_NUMBER",
  "CHOOSE_ONE",
  // properties and joining
  "LABEL_TAKEN",
  "TOO_MANY_UNITS",
  "UNIT_IN_USE",
  "BUILDING_IN_USE",
  "CODE_NOT_FOUND",
  "CODE_CHANGED",
  "BUILDING_CODE",
  "ALREADY_MEMBER",
  "ALREADY_OWNER",
  "ALREADY_ASKED",
  "ALREADY_DECIDED",
  "PERSON_SWITCHED_OFF",
  // requests, offers and work
  "REQUEST_CHANGED",
  "REQUEST_CANCELLED",
  "ALREADY_CHOSEN",
  "TENDER_OPEN",
  "TENDER_CLOSED",
  "DEADLINE_PASSED",
  "WORKER_NOT_AVAILABLE",
  "PROFILE_NOT_APPROVED",
  "OFFER_CHANGED",
  "OFFER_EXPIRED",
  "OFFER_WITHDRAWN",
  "OFFER_SENT",
  "TOO_EARLY",
  "ALREADY_RATED",
  // notifications on a device
  "UNKNOWN_PUSH_SERVICE",
  // worker profiles
  "PROFILE_CHANGED",
  "REASON_REQUIRED",
] as const;

export type ErrorCode = (typeof errorCodes)[number];

/** A failure the person can understand. `field` names the form field it belongs to. */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly field?: string,
    readonly detail?: string,
  ) {
    super(code);
    this.name = "DomainError";
  }
}
