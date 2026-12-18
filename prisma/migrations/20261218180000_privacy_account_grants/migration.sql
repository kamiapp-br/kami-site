-- Garante DML de runtime para o fluxo de exportação/exclusão de conta (LGPD).
-- A role de migration é dona das tabelas; a aplicação continua só com DML.
-- Em produção a role de runtime é kami_prod; em desenvolvimento/local, kami_app.
DO $$
DECLARE
    runtime_role text;
BEGIN
    FOREACH runtime_role IN ARRAY ARRAY['kami_app', 'kami_prod'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = runtime_role) THEN
            EXECUTE format(
                'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE users, sheets, irt_sheets, macros, users_config, blocked_users, announcements_seen, logs, site_sessions, site_sync_codes, site_account_merges, rate_limits, action_tokens TO %I',
                runtime_role
            );
            EXECUTE format(
                'GRANT USAGE, SELECT ON SEQUENCE site_sessions_id_seq, action_tokens_id_seq, site_sync_codes_id_seq, site_account_merges_id_seq TO %I',
                runtime_role
            );
        END IF;
    END LOOP;
END $$;
