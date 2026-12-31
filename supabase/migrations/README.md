# Database changes

Each file is safe on a database that already has data, and safe to run twice.
Each one ends with notes on how to undo it.

**Order for a database where `setup.sql` (and `seed.sql`) already ran:**
`0001` → `0002` → `0003` → `0004` → `0005` → `0007`, then `0006` only after the owner has set up MFA.

**Order for a new database:**
`setup.sql` → `0001` → `0002` → `0003` → `0004` → `0005` → `0007` → `seed.sql`, then `0006` after the owner has set up MFA.

Do not edit `setup.sql` and expect it to change a live database. Put new changes in a new numbered file here.

Tests: `supabase/tests/permissions.sql` (83 checks). Run it **only on a separate test database**, after every file
above including `0006`. It runs inside a transaction and rolls everything back.
