-- Somente a preferência de exibição e acerto. Os lançamentos continuam intactos.
UPDATE groups SET simplify_by_default = 1, version = version + 1
WHERE deleted_at IS NULL AND simplify_by_default = 0;
