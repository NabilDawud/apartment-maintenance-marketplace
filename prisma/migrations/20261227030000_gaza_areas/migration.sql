-- The app is for Gaza. Four areas replace North, Center and South, which meant other places.
-- The codes also put them in order, from north to south.
INSERT INTO "ServiceArea" ("id", "code", "nameAr", "nameEn") VALUES
  (gen_random_uuid()::text, 'GAZA_1_NORTH', 'شمال غزة', 'North Gaza'),
  (gen_random_uuid()::text, 'GAZA_2_CITY', 'غزة', 'Gaza City'),
  (gen_random_uuid()::text, 'GAZA_3_CENTRAL', 'الوسطى', 'Central Gaza'),
  (gen_random_uuid()::text, 'GAZA_4_SOUTH', 'الجنوب', 'South Gaza')
ON CONFLICT ("code") DO NOTHING;

-- Nobody knows which of the new areas a worker would choose. With all four they are still asked for every job, and
-- stay approved. They can leave some out in their profile. What they had chosen stays in "WorkerSubmission".
INSERT INTO "WorkerServiceArea" ("id", "workerId", "areaId")
SELECT gen_random_uuid()::text, had."workerId", area."id"
FROM (
  SELECT DISTINCT link."workerId"
  FROM "WorkerServiceArea" link
  JOIN "ServiceArea" old ON old."id" = link."areaId"
  WHERE old."code" IN ('NORTH', 'CENTER', 'SOUTH')
) had
CROSS JOIN "ServiceArea" area
WHERE area."code" IN ('GAZA_1_NORTH', 'GAZA_2_CITY', 'GAZA_3_CENTRAL', 'GAZA_4_SOUTH')
ON CONFLICT ("workerId", "areaId") DO NOTHING;

DELETE FROM "WorkerServiceArea" USING "ServiceArea" old
WHERE old."id" = "WorkerServiceArea"."areaId" AND old."code" IN ('NORTH', 'CENTER', 'SOUTH');

UPDATE "Building" SET "regionId" = NULL
FROM "ServiceArea" old
WHERE old."id" = "Building"."regionId" AND old."code" IN ('NORTH', 'CENTER', 'SOUTH');

UPDATE "ServiceArea" SET "isActive" = false WHERE "code" IN ('NORTH', 'CENTER', 'SOUTH');

-- Buildings get their area when the place is a known one. All others stay empty, and ask everyone in the trade, until
-- the owner chooses: a wrong guess would keep the right workers away.
WITH places(code, name) AS (
  VALUES
    ('GAZA_1_NORTH', 'شمال غز'), ('GAZA_1_NORTH', 'north gaza'),
    ('GAZA_1_NORTH', 'بيت لاهي'), ('GAZA_1_NORTH', 'beit lahi'),
    ('GAZA_1_NORTH', 'بيت حانون'), ('GAZA_1_NORTH', 'beit hanoun'),
    ('GAZA_1_NORTH', 'جباليا'), ('GAZA_1_NORTH', 'jabali'),
    ('GAZA_3_CENTRAL', 'الوسطى'), ('GAZA_3_CENTRAL', 'central gaza'),
    ('GAZA_3_CENTRAL', 'دير البلح'), ('GAZA_3_CENTRAL', 'balah'),
    ('GAZA_3_CENTRAL', 'النصيرات'), ('GAZA_3_CENTRAL', 'nuseirat'),
    ('GAZA_3_CENTRAL', 'البريج'), ('GAZA_3_CENTRAL', 'bureij'),
    ('GAZA_3_CENTRAL', 'المغازي'), ('GAZA_3_CENTRAL', 'maghazi'),
    ('GAZA_3_CENTRAL', 'الزوايدة'), ('GAZA_3_CENTRAL', 'zaway'),
    ('GAZA_4_SOUTH', 'جنوب غز'), ('GAZA_4_SOUTH', 'south gaza'),
    ('GAZA_4_SOUTH', 'خان يونس'), ('GAZA_4_SOUTH', 'خانيونس'), ('GAZA_4_SOUTH', 'khan y'), ('GAZA_4_SOUTH', 'khany'),
    ('GAZA_4_SOUTH', 'رفح'), ('GAZA_4_SOUTH', 'rafah')
), named AS (
  SELECT building."id", min(places.code) AS code, count(DISTINCT places.code) AS different
  FROM "Building" building
  JOIN places ON position(places.name IN lower(building."area")) > 0
  WHERE building."regionId" IS NULL
  GROUP BY building."id"
), found AS (
  SELECT "id", code FROM named WHERE different = 1
  UNION ALL
  -- Only "Gaza" is the city, but "the south of Gaza" and "Gaza Strip" say something else.
  SELECT building."id", 'GAZA_2_CITY'
  FROM "Building" building
  WHERE building."regionId" IS NULL
    AND building."id" NOT IN (SELECT "id" FROM named)
    AND lower(building."area") ~ '(غزة|غزه|gaza)'
    AND lower(building."area") !~ '(قطاع|شمال|جنوب|وسط|strip|north|south|central|middle)'
)
UPDATE "Building" SET "regionId" = area."id"
FROM found
JOIN "ServiceArea" area ON area."code" = found.code
WHERE "Building"."id" = found."id";
