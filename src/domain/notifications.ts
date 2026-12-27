/** Every notification, by the key of its text in src/messages (checked by a test). */
export const notificationKeys = [
  "maintenanceRequestCreated",
  "ownerReportedProblem",
  "otherOwnerDecided",
  "requestCancelled",
  "requestRejected",
  "requestClosed",
  "membershipRequested",
  "membershipDecided",
  "tenancyEnded",
  "tenantLeft",
  "unitOwnershipRequested",
  "unitOwnershipDecided",
  "unitMoved",
  "unitGivenBack",
  "unitTakenBack",
  "unitOwnerChanged",
  "tenderInvitationReceived",
  "tenderDeadlineChanged",
  "tenderClosed",
  "workerOfferSubmitted",
  "workerOfferUpdated",
  "workerOfferWithdrawn",
  "offerMessageReceived",
  "offerNotSelected",
  "offerOpenAgain",
  "workOrderAwarded",
  "workerAssigned",
  "jobTakenBack",
  "jobGivenBack",
  "workerReplaced",
  "workStarted",
  "workCompletionReady",
  "workSentBack",
  "workSentBackByOwner",
  "workConfirmed",
  "tenantFeedbackReceived",
  "ownerFeedbackReceived",
  "commentAdded",
  "workerProfileSubmitted",
  "workerProfileReviewed",
  "workerSuspended",
  "workerReinstated",
  "jobWorkerSuspended",
  "jobWorkerGone",
  "commentHidden",
  "ratingHidden",
  "photoRemoved",
] as const;

export type NotificationKey = (typeof notificationKeys)[number];

export type NotificationParams = {
  requestId?: string;
  tenderId?: string;
  requestTitle?: string;
  actorName?: string;
  /** Somebody the text is about, when that is not the person who did it. */
  personName?: string;
  unitLabel?: string;
  buildingName?: string;
  decision?: string;
  rating?: number;
  /** A day the text names, as an ISO date. */
  day?: string;
  /** The tenant said that the problem is urgent. */
  isUrgent?: boolean;
  /** What an administrator wrote. */
  reason?: string;
};

const toTender: string[] = ["tenderInvitationReceived", "tenderDeadlineChanged", "tenderClosed", "offerNotSelected", "offerOpenAgain", "jobTakenBack"];
const toRequestById: string[] = ["maintenanceRequestCreated", "workCompletionReady"];
const toProfile: string[] = ["workerProfileReviewed", "workerSuspended", "workerReinstated"];
const toProperties: string[] = ["membershipRequested", "membershipDecided", "tenancyEnded", "tenantLeft", "unitOwnershipRequested", "unitOwnershipDecided", "unitMoved", "unitGivenBack", "unitTakenBack", "unitOwnerChanged"];

/** The page a notification opens. Older notifications carry less detail, so they fall back to a list. */
export function notificationPath(key: string, resourceId: string, params: NotificationParams) {
  if (params.tenderId) return `/tenders/${params.tenderId}`;
  if (toTender.includes(key)) return `/tenders/${resourceId}`;
  if (params.requestId) return `/requests/${params.requestId}`;
  if (toRequestById.includes(key)) return `/requests/${resourceId}`;
  if (toProperties.includes(key)) return "/properties";
  if (key === "workerProfileSubmitted") return "/reviews";
  if (toProfile.includes(key)) return "/profile";
  return "/requests";
}
