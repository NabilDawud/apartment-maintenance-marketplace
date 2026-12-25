import { describe, expect, test } from "vitest";
import { RequestStatus } from "@prisma/client";
import { canCloseWithoutAnswer, isOpen, nextStep, stageOf, stages, type FlowState } from "@/domain/request-flow";

const now = new Date("2026-12-24T12:00:00Z");
const state = (over: Partial<FlowState>): FlowState => ({ status: "SUBMITTED", tender: null, completedAt: null, tenant: "here", job: null, ...over });
const tender = (over: Partial<NonNullable<FlowState["tender"]>> = {}) => ({ offers: 0, lapsedOffers: 0, canAnswer: true, isPublic: false, deadline: null, ...over });

describe("whose turn it is", () => {
  test.each<[string, FlowState, string, string]>([
    ["a new request", state({}), "manager", "findWorker"],
    ["offers are open, none yet", state({ status: "PROCUREMENT", tender: tender() }), "workers", "sendOffers"],
    ["an offer has arrived", state({ status: "PROCUREMENT", tender: tender({ offers: 1 }) }), "manager", "chooseOffer"],
    ["one offer can be chosen, another one can't", state({ status: "PROCUREMENT", tender: tender({ offers: 1, lapsedOffers: 1 }) }), "manager", "chooseOffer"],
    ["the only offer can't be chosen any more", state({ status: "PROCUREMENT", tender: tender({ lapsedOffers: 1 }) }), "manager", "lapsedOffers"],
    ["everyone who was asked has declined", state({ status: "PROCUREMENT", tender: tender({ canAnswer: false }) }), "manager", "inviteOthers"],
    ["nobody in the trade can send an offer", state({ status: "PROCUREMENT", tender: tender({ canAnswer: false, isPublic: true }) }), "manager", "noWorkers"],
    ["the deadline passed, and the only offer can't be chosen", state({ status: "PROCUREMENT", tender: tender({ lapsedOffers: 1, deadline: new Date("2026-12-23") }) }), "manager", "noOffers"],
    ["the deadline passed without offers", state({ status: "PROCUREMENT", tender: tender({ deadline: new Date("2026-12-23") }) }), "manager", "noOffers"],
    ["the owner stopped taking offers", state({ status: "PROCUREMENT" }), "manager", "findWorker"],
    ["a worker was chosen", state({ status: "ASSIGNED" }), "worker", "startWork"],
    ["the planned day is today", state({ status: "ASSIGNED", job: { chosenAt: new Date("2026-09-15"), plannedFor: new Date("2026-12-24"), isGone: false } }), "worker", "startWork"],
    ["the planned day has passed", state({ status: "ASSIGNED", job: { chosenAt: now, plannedFor: new Date("2026-12-23"), isGone: false } }), "manager", "lateStart"],
    ["no day was planned, for less than a week", state({ status: "ASSIGNED", job: { chosenAt: new Date("2026-12-18T12:00:00Z"), plannedFor: null, isGone: false } }), "worker", "startWork"],
    ["no day was planned, for a week", state({ status: "ASSIGNED", job: { chosenAt: new Date("2026-12-17T12:00:00Z"), plannedFor: null, isGone: false } }), "manager", "lateStart"],
    ["work is under way", state({ status: "IN_PROGRESS" }), "worker", "finishWork"],
    ["the account of the chosen worker is switched off", state({ status: "ASSIGNED", job: { chosenAt: now, plannedFor: new Date("2026-12-23"), isGone: true } }), "manager", "workerGone"],
    ["the account is switched off during the work", state({ status: "IN_PROGRESS", job: { chosenAt: now, plannedFor: null, isGone: true } }), "manager", "workerGone"],
    ["it is switched off after the work", state({ status: "AWAITING_TENANT_CONFIRMATION", completedAt: now, job: { chosenAt: now, plannedFor: null, isGone: true } }), "tenant", "confirmWork"],
    ["the worker says it is finished", state({ status: "AWAITING_TENANT_CONFIRMATION", completedAt: now }), "tenant", "confirmWork"],
    ["the tenant has not answered for 3 days", state({ status: "AWAITING_TENANT_CONFIRMATION", completedAt: new Date("2026-12-21T11:00:00Z") }), "manager", "closeWithoutAnswer"],
    ["the tenant has moved out", state({ status: "AWAITING_TENANT_CONFIRMATION", completedAt: now, tenant: "gone" }), "manager", "tenantGone"],
    ["nobody lives there", state({ status: "AWAITING_TENANT_CONFIRMATION", completedAt: now, tenant: "none" }), "manager", "ownerChecks"],
    ["the tenant confirmed", state({ status: "TENANT_CONFIRMED" }), "manager", "closeRequest"],
    ["it is closed", state({ status: "CLOSED" }), "nobody", "closed"],
    ["it was cancelled", state({ status: "CANCELLED" }), "nobody", "cancelled"],
    ["it was rejected", state({ status: "REJECTED" }), "nobody", "rejected"],
  ])("%s", (_name, flow, who, step) => expect(nextStep(flow, now)).toEqual({ who, step }));

  test("every status has a next step and a stage", () => {
    for (const status of Object.values(RequestStatus)) {
      expect(nextStep(state({ status }), now).step).toBeTruthy();
      expect(stages).toContain(stageOf(status));
      expect(isOpen(status)).toBe(!["CLOSED", "CANCELLED", "REJECTED"].includes(status));
    }
  });

  test("closing without an answer needs finished work and three full days", () => {
    const waiting = state({ status: "AWAITING_TENANT_CONFIRMATION", completedAt: new Date("2026-12-21T12:00:01Z") });
    expect(canCloseWithoutAnswer(waiting, now)).toBe(false);
    expect(canCloseWithoutAnswer({ ...waiting, completedAt: new Date("2026-12-21T12:00:00Z") }, now)).toBe(true);
    for (const tenant of ["gone", "none"] as const) {
      expect(canCloseWithoutAnswer(state({ status: "IN_PROGRESS", tenant }), now)).toBe(false);
      expect(canCloseWithoutAnswer(state({ status: "AWAITING_TENANT_CONFIRMATION", completedAt: now, tenant }), now)).toBe(true);
    }
  });
});
