-- Buildings from before get their part of the country when their city is a well-known one. All others stay empty until
-- the owner chooses: a wrong guess would keep the right workers away.
WITH cities(code, name) AS (
  VALUES
    ('NORTH', 'nablus'), ('NORTH', 'نابلس'),
    ('NORTH', 'jenin'), ('NORTH', 'جنين'),
    ('NORTH', 'tulkar'), ('NORTH', 'طولكرم'),
    ('NORTH', 'qalqil'), ('NORTH', 'قلقيلي'),
    ('NORTH', 'tubas'), ('NORTH', 'طوباس'),
    ('NORTH', 'salfit'), ('NORTH', 'سلفيت'),
    ('CENTER', 'ramallah'), ('CENTER', 'رام الله'), ('CENTER', 'رامالله'),
    ('CENTER', 'bireh'), ('CENTER', 'البيرة'),
    ('CENTER', 'jerusalem'), ('CENTER', 'القدس'),
    ('CENTER', 'jericho'), ('CENTER', 'أريحا'), ('CENTER', 'اريحا'),
    ('SOUTH', 'hebron'), ('SOUTH', 'الخليل'),
    ('SOUTH', 'bethlehem'), ('SOUTH', 'بيت لحم')
), found AS (
  SELECT building."id", min(cities.code) AS code
  FROM "Building" building
  JOIN cities ON position(cities.name IN lower(building."area")) > 0
  GROUP BY building."id"
  HAVING count(DISTINCT cities.code) = 1
)
UPDATE "Building"
SET "regionId" = region."id"
FROM found
JOIN "ServiceArea" region ON region."code" = found.code
WHERE "Building"."id" = found."id" AND "Building"."regionId" IS NULL;
