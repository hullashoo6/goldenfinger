-- GoldenFinger schema v10: regression comparisons. An Arena participant can be registered as a modified version
-- of another participant on the same benchmark, with what changed (prompt, tools, memory, code, model, other).
ALTER TABLE arena_participants ADD COLUMN variant_of TEXT;
ALTER TABLE arena_participants ADD COLUMN changes_json TEXT;
