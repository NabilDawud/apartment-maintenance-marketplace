const description = 3000;

/** Longest text each field accepts. The forms and the server read the same numbers. */
export const limits = {
  requestTitle: 100,
  description,
  reason: 500,
  comment: 2000,
  // Starts as the description of the tenant, so that has to fit.
  brief: description,
  scope: 2000,
  duration: 60,
  notes: 1000,
  bio: 1000,
  buildingName: 80,
  address: 200,
  area: 60,
  unitLabel: 20,
  floor: 20,
  code: 40,
} as const;
