import type { ErrorCode } from "./errors";

/** Short confirmations shown after an action. Each one has a message in src/messages (checked by a test). */
export const successCodes = [
  "saved",
  "unchanged",
  "requestSent",
  "requestCancelled",
  "requestRejected",
  "requestClosed",
  "tenderOpened",
  "tenderClosed",
  "workerChosen",
  "jobTakenBack",
  "jobGivenBack",
  "offerSent",
  "offerWithdrawn",
  "tenderDeclined",
  "workStarted",
  "workFinished",
  "workFinishedOwner",
  "workConfirmed",
  "workSentBack",
  "ratingSaved",
  "buildingAdded",
  "buildingArchived",
  "unitsAdded",
  "unitArchived",
  "codeRenewed",
  "unitGivenBack",
  "unitTakenBack",
  "joinSent",
  "joinWithdrawn",
  "joinApproved",
  "joinRejected",
  "tenancyEnded",
  "unitLeft",
  "profileSent",
  "profileUnchanged",
  "areasSaved",
  "profileApproved",
  "profileReturned",
  "profileRejected",
  "workerSuspended",
  "workerReinstated",
  "accountSwitchedOff",
  "accountSwitchedOn",
  "commentHidden",
  "commentShown",
  "ratingHidden",
  "ratingShown",
  "photosAdded",
  "photoRemoved",
  "allRead",
  "passwordChanged",
  "linkSent",
  "deviceOn",
  "deviceOff",
] as const;

export type SuccessCode = (typeof successCodes)[number];

/** What a form gets back. `field` names the input an error belongs to; `to` is the page to open next. */
export type ActionState =
  | { status: "idle" }
  | { status: "success"; code?: SuccessCode; to?: string }
  | { status: "error"; code: ErrorCode; field?: string; detail?: string };

export type FormAction = (previous: ActionState, data: FormData) => Promise<ActionState>;

export const idle: ActionState = { status: "idle" };
