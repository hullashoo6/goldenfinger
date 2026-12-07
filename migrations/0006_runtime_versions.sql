-- GoldenFinger schema v6: runs record the code versions that served them (store presentation, scenario
-- rules, evaluation, scoring) next to the versions that generated their environment. NULL for runs created
-- before this migration: their serving versions were not recorded and are reported as unknown.
ALTER TABLE runs ADD COLUMN runtime_versions_json TEXT;
