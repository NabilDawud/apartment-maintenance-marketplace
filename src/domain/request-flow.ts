import type { RequestStatus } from "@prisma/client";
import { isDayPassed } from "./dates";

/** What the next step depends on. `tender` is the round that is open now, if any. */
export type FlowState = {
  status: RequestStatus;
  tender: OpenTender | null;
  completedAt: Date | null;
  tenant: TenantState;
  /** The job of the worker who was chosen, if there is one. */
  job: { chosenAt: Date; plannedFor: Date | null; /** An administrator switched the account of this worker off. */ isGone: boolean } | null;
};

/** Whether a tenant can check the repair. gone: they moved out since. none: nobody lived there, or it is about shared parts. */
export type TenantState = "here" | "gone" | "none";

export const tenantStateOf = (tenancy: { endedAt: Date | null } | null): TenantState => (!tenancy ? "none" : tenancy.endedAt ? "gone" : "here");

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
  | "lateStart"
  | "workerGone"
  | "finishWork"
  | "confirmWork"
  | "closeWithoutAnswer"
  | "tenantGone"
  | "ownerChecks"
  | "closeRequest"
  | "closed"
  | "cancelled"
  | "rejected";

export const ANSWER_DAYS = 3;

/** How long a worker may take to start when no day was planned. */
const START_DAYS = 7;

const daysSince = (then: Date, now: Date) => (now.getTime() - then.getTime()) / 86_400_000;

/** The chosen worker should have started by now: the planned day has passed, or a week when there was none. */
export function isStartLate({ status, job }: Pick<FlowState, "status" | "job">, now = new Date()) {
  if (status !== "ASSIGNED" || !job || job.isGone) return false;
  return job.plannedFor ? isDayPassed(job.plannedFor, now) : daysSince(job.chosenAt, now) >= START_DAYS;
}

/** The owner may close finished work when the tenant has not answered, or when no tenant lives there. */
export function canCloseWithoutAnswer(state: FlowState, now = new Date()) {
  if (state.status !== "AWAITING_TENANT_CONFIRMATION") return false;
  if (state.tenant !== "here") return true;
  return state.completedAt !== null && daysSince(state.completedAt, now) >= ANSWER_DAYS;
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
      if (state.job?.isGone) return { who: "manager", step: "workerGone" };
      return isStartLate(state, now) ? { who: "manager", step: "lateStart" } : { who: "worker", step: "startWork" };
    case "IN_PROGRESS":
      return state.job?.isGone ? { who: "manager", step: "workerGone" } : { who: "worker", step: "finishWork" };
    case "AWAITING_TENANT_CONFIRMATION":
      if (state.tenant !== "here") return { who: "manager", step: state.tenant === "gone" ? "tenantGone" : "ownerChecks" };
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

/** A worker was chosen and has not finished yet. */
export const RUNNING: RequestStatus[] = ["ASSIGNED", "IN_PROGRESS"];

export const FINISHED: RequestStatus[] = ["CLOSED", "CANCELLED", "REJECTED"];

export function isOpen(status: RequestStatus) {
  return !FINISHED.includes(status);
}
