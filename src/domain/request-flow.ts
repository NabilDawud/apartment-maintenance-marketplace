import type { RequestStatus } from "@prisma/client";

/** What the next step depends on. `tender` is the round that is open now, if any. */
export type FlowState = {
  status: RequestStatus;
  tender: OpenTender | null;
  completedAt: Date | null;
  tenancyEnded: boolean;
};

type OpenTender = {
  /** Offers that can be chosen now. */
  offers: number;
  /** Offers that can't: they expired, or their workers can't take jobs at the moment. */
  lapsedOffers: number;
  /** Whether there is a worker who can still send an offer. */
  canAnswer: boolean;
  isPublic: boolean;
  deadline: Date | null;
};

export type Turn = "tenant" | "manager" | "worker" | "workers" | "nobody";

export type Step =
  | "findWorker"
  | "sendOffers"
  | "chooseOffer"
  | "lapsedOffers"
  | "noOffers"
  | "inviteOthers"
  | "noWorkers"
  | "startWork"
  | "finishWork"
  | "confirmWork"
  | "closeWithoutAnswer"
  | "closeRequest"
  | "closed"
  | "cancelled"
  | "rejected";

export const ANSWER_DAYS = 3;

/** The owner may close finished work when the tenant has not answered, or no longer lives there. */
export function canCloseWithoutAnswer(state: FlowState, now = new Date()) {
  if (state.status !== "AWAITING_TENANT_CONFIRMATION") return false;
  if (state.tenancyEnded) return true;
  return state.completedAt !== null && now.getTime() - state.completedAt.getTime() >= ANSWER_DAYS * 86_400_000;
}

/** Who has to act now, and on what. The whole interface follows this one answer. */
export function nextStep(state: FlowState, now = new Date()): { who: Turn; step: Step } {
  switch (state.status) {
    case "SUBMITTED":
      return { who: "manager", step: "findWorker" };
    case "PROCUREMENT": {
      const { tender } = state;
      if (!tender) return { who: "manager", step: "findWorker" };
      if (tender.offers > 0) return { who: "manager", step: "chooseOffer" };
      if (tender.deadline && tender.deadline <= now) return { who: "manager", step: "noOffers" };
      if (tender.lapsedOffers > 0) return { who: "manager", step: "lapsedOffers" };
      if (!tender.canAnswer) return { who: "manager", step: tender.isPublic ? "noWorkers" : "inviteOthers" };
      return { who: "workers", step: "sendOffers" };
    }
    case "ASSIGNED":
      return { who: "worker", step: "startWork" };
    case "IN_PROGRESS":
      return { who: "worker", step: "finishWork" };
    case "AWAITING_TENANT_CONFIRMATION":
      return canCloseWithoutAnswer(state, now)
        ? { who: "manager", step: "closeWithoutAnswer" }
        : { who: "tenant", step: "confirmWork" };
    case "TENANT_CONFIRMED":
      return { who: "manager", step: "closeRequest" };
    case "CLOSED":
      return { who: "nobody", step: "closed" };
    case "CANCELLED":
      return { who: "nobody", step: "cancelled" };
    case "REJECTED":
      return { who: "nobody", step: "rejected" };
  }
}

export const stages = ["reported", "offers", "chosen", "working", "confirming", "done"] as const;
export type Stage = (typeof stages)[number];

const stageByStatus: Record<RequestStatus, Stage> = {
  SUBMITTED: "reported",
  PROCUREMENT: "offers",
  ASSIGNED: "chosen",
  IN_PROGRESS: "working",
  AWAITING_TENANT_CONFIRMATION: "confirming",
  TENANT_CONFIRMED: "confirming",
  CLOSED: "done",
  CANCELLED: "done",
  REJECTED: "done",
};

export function stageOf(status: RequestStatus) {
  return stageByStatus[status];
}

export const FINISHED: RequestStatus[] = ["CLOSED", "CANCELLED", "REJECTED"];

export function isOpen(status: RequestStatus) {
  return !FINISHED.includes(status);
}
