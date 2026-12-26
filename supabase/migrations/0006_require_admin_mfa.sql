-- 0006: from now on, the database shows admin data only to a session that passed MFA (aal2).
-- RUN THIS LAST, and only after the owner has signed in to /admin and set up her authenticator app.
-- Running it earlier is not dangerous, but nobody can use the shop manager until they finish MFA setup there.
-- To undo: update public.security_settings set require_admin_mfa = false where id = 1;

update public.security_settings set require_admin_mfa = true where id = 1;
