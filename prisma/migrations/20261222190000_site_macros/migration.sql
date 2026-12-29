-- Documentos Macro do site (feature exclusiva do kami-site).
-- A tabela legada `macros` do bot é removida; o bot recebe uma nota para
-- retirar o model espelho quando for atualizado.

-- DropForeignKey
ALTER TABLE "macros" DROP CONSTRAINT "macros_user_id_fkey";

-- DropTable
DROP TABLE "macros";

-- CreateTable
CREATE TABLE "site_macros" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "macro_name" TEXT NOT NULL,
    "document" JSONB NOT NULL,
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "password_hash" TEXT,
    "last_use" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_macros_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "site_macros_user_id_idx" ON "site_macros"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "site_macros_user_id_macro_name_key" ON "site_macros"("user_id", "macro_name");

-- AddForeignKey
ALTER TABLE "site_macros" ADD CONSTRAINT "site_macros_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Runtime DML (kami_app em dev/local, kami_prod em produção).
DO $$
DECLARE
    runtime_role text;
BEGIN
    FOREACH runtime_role IN ARRAY ARRAY['kami_app', 'kami_prod'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = runtime_role) THEN
            EXECUTE format(
                'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE site_macros TO %I',
                runtime_role
            );
            EXECUTE format(
                'GRANT USAGE, SELECT ON SEQUENCE site_macros_id_seq TO %I',
                runtime_role
            );
        END IF;
    END LOOP;
END $$;
