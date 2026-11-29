-- v3: Flows, Knowledge sources and Products are on for everyone. The rows stay as admin kill switches.
UPDATE "FeatureFlag" SET "enabled" = true, "plans" = ARRAY[]::TEXT[] WHERE "key" IN ('flows', 'knowledge_docs', 'product_sheets');
