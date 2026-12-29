import type { QueryResultRow } from 'pg';
import { hash as hashBcrypt } from 'bcryptjs';
import SQL from 'sql-template-strings';
import { SHEET_LIMIT_FREE } from '~~/shared/constants/sheet';
import { normalizeStoredDocument } from '~~/shared/macros/program';
import type {
    SheetAttributes,
    SheetDetail,
    SheetMacroBinding,
    SheetQuota,
    SheetRenameInput,
    SheetSharingInput,
    SheetUpdateInput
} from '~~/shared/types/sheet';
import type { SheetDeletedIrtMessage } from '~~/shared/types/realtime';
import {
    createEmptySheetAttributes,
    normalizeSheetAttributes,
    normalizeSheetLayout,
    sheetNameSchema
} from '../schemas/sheet';
import { query, queryOne, withTransaction, type Query } from '../utils/database';
import {
    emitSheetAccessChanged,
    emitSheetCreated,
    emitSheetDeleted,
    emitSheetUnpublished,
    emitSheetUpdated
} from './realtime.service';
import {
    InvalidSheetError,
    SheetConflictError,
    SheetLimitError,
    SheetNameTakenError,
    SheetNotFoundError
} from './sheet-errors';

export interface SheetRow extends QueryResultRow {
    id: number;
    user_id: number;
    sheet_name: string;
    sheet_password: string | null;
    is_public: boolean;
    legacy: boolean;
    attributes: unknown;
    sheet_layout: unknown;
    last_use: Date | string;
    created_at: Date | string;
    is_live: boolean;
    creator_name?: string | null;
}

export interface ExistingSheetRow extends QueryResultRow {
    id: number;
}

export interface SheetMacroLookupRow extends QueryResultRow {
    id: number;
    macro_name: string;
    document: unknown;
    is_public: boolean;
    password_hash: string | null;
    last_use: Date | string;
}

export interface SheetMacroProjectionOptions {
    /**
     * `true` para a visão pública da ficha: só inclui `document` de macros
     * públicos e acessíveis (sem senha ou com cookie válido do macro).
     */
    publicView?: boolean;
    /** Verifica o cookie `kami_macro_<id>` para macros públicos com senha. */
    canAccessProtected?: (macroId: number, passwordHash: string | null) => boolean;
}

export interface SheetMacroExecutionInput {
    sheetId: number;
    sectionName: string;
    macroId: number;
    macroName: string;
    buttonId: string;
}

export interface SheetMacroExecutionRow extends QueryResultRow {
    id: number;
    is_public: boolean;
    macro_public: boolean | null;
    matched: boolean;
}

export interface SheetMacroExecutionTarget {
    id: number;
    isPublic: boolean;
    matched: boolean;
}

export type SheetMacroExecutionFinder = (statement: Query) => Promise<SheetMacroExecutionRow | null>;

export interface IrtSheetRow extends QueryResultRow {
    channel_id: string;
    msg_id: string;
}

export interface SheetCountRow extends QueryResultRow {
    total: string | number;
}

export interface UpdateSheetRecordInput {
    name: string;
    attributes: SheetAttributes;
    layout: unknown;
    version: string;
}

export interface RenameSheetRecordInput {
    name: string;
    version: string;
}

export interface UpdateSheetSharingRecordInput {
    isPublic: boolean;
    password: string | null;
    version: string;
}

export interface SheetDependencies {
    findSheet: (userId: number, sheetId: number) => Promise<SheetRow | null>;
    findSheetByName: (userId: number, name: string) => Promise<SheetRow | null>;
    findSheetName: (userId: number, name: string, excludeSheetId: number) => Promise<ExistingSheetRow | null>;
    countSheets: (userId: number) => Promise<number>;
    insertSheet: (
        userId: number,
        name: string,
        attributes: unknown,
        legacy: boolean,
        isPublic: boolean,
        layout?: unknown
    ) => Promise<SheetRow | null>;
    updateSheetRecord: (userId: number, sheetId: number, input: UpdateSheetRecordInput) => Promise<SheetRow | null>;
    renameSheetRecord: (userId: number, sheetId: number, input: RenameSheetRecordInput) => Promise<SheetRow | null>;
    updateSheetSharingRecord: (
        userId: number,
        sheetId: number,
        input: UpdateSheetSharingRecordInput
    ) => Promise<SheetRow | null>;
    deleteSheetRecord: (userId: number, sheetId: number, version: string) => Promise<number | null>;
    listIrtSheets: (userId: number, sheetId: number) => Promise<IrtSheetRow[]>;
}

const COPY_NAME_MAX_ATTEMPTS = 1000;

function toIso(value: Date | string): string {
    const date = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw new Error('Data inválida na ficha');
    }

    return date.toISOString();
}

export function toDetail(row: SheetRow): SheetDetail {
    const isLegacy = Boolean(row.legacy);
    const attributes = normalizeSheetAttributes(row.attributes, isLegacy);
    const creatorName = row.creator_name?.trim();

    return {
        id: row.id,
        userId: row.user_id,
        name: row.sheet_name,
        isPublic: Boolean(row.is_public),
        hasPassword: Boolean(row.sheet_password && row.sheet_password.length > 0),
        isLegacy,
        isLive: Boolean(row.is_live),
        version: toIso(row.last_use),
        createdAt: toIso(row.created_at),
        updatedAt: toIso(row.last_use),
        attributes,
        layout: normalizeSheetLayout(row.sheet_layout, attributes.sections),
        ...(creatorName ? { creatorName } : {})
    };
}

function collectMacroIds(attributes: SheetAttributes): number[] {
    const ids: number[] = [];

    for (const section of attributes.sections) {
        if (section.type !== 6) {
            continue;
        }

        const attribute = section.attributes.find(item => item.type === 7);

        if (!attribute) {
            continue;
        }

        const raw = attribute.value as unknown as { macroId?: unknown };
        const macroId = Number(raw.macroId);

        if (!Number.isInteger(macroId) || macroId < 0) {
            continue;
        }

        if (!ids.includes(macroId)) {
            ids.push(macroId);
        }
    }

    return ids;
}

/**
 * Resolve os documentos Macro referenciados nas seções `type: 6` da ficha.
 * Consulta apenas macros do dono da ficha; ids inexistentes viram `missing`.
 * Na projeção pública (`publicView`), macros privados ou com senha sem cookie
 * válido viram `protected` sem documento nem metadados do documento.
 */
export async function resolveSheetMacros(
    ownerUserId: number,
    attributes: SheetAttributes,
    options: SheetMacroProjectionOptions = {}
): Promise<SheetMacroBinding[]> {
    const macroIds = collectMacroIds(attributes);

    if (macroIds.length === 0) {
        return [];
    }

    const positiveIds = macroIds.filter(macroId => macroId > 0);
    const rows =
        positiveIds.length > 0
            ? await query<SheetMacroLookupRow>(SQL`
                  SELECT
                      id,
                      macro_name,
                      document,
                      is_public,
                      password_hash,
                      date_trunc('milliseconds', last_use) AS last_use
                  FROM site_macros
                  WHERE user_id = ${ownerUserId}
                    AND id = ANY(${positiveIds}::int[])
              `)
            : [];
    const byId = new Map(rows.map(row => [row.id, row]));

    return macroIds.map(macroId => {
        const row = byId.get(macroId);

        if (!row) {
            return { macroId, missing: true };
        }

        const isPublic = Boolean(row.is_public);
        const hasPassword = Boolean(row.password_hash && row.password_hash.length > 0);
        // O hash só existe aqui para a checagem do cookie; nunca é serializado.
        const passwordHash = row.password_hash ?? null;

        if (options.publicView) {
            const accessible =
                isPublic && (!hasPassword || Boolean(options.canAccessProtected?.(row.id, passwordHash)));

            if (!accessible) {
                return { macroId, missing: false, protected: true };
            }
        }

        return {
            macroId,
            missing: false,
            macro: {
                id: row.id,
                name: row.macro_name,
                isPublic,
                hasPassword,
                document: normalizeStoredDocument(row.document),
                updatedAt: toIso(row.last_use)
            }
        };
    });
}

/** Anexa os documentos Macro resolvidos quando a ficha tem seção Macro. */
export async function attachSheetMacros(
    detail: SheetDetail,
    options: SheetMacroProjectionOptions = {}
): Promise<SheetDetail> {
    if (!detail.attributes.sections.some(section => section.type === 6)) {
        return detail;
    }

    const macros = await resolveSheetMacros(detail.userId, detail.attributes, options);

    return { ...detail, macros };
}

/**
 * Valida em uma consulta leve se o evento de execução pertence ao dono e se
 * seção, atributo Macro, documento e botão conferem. Retorna null quando a
 * ficha não existe para o usuário; `matched: false` quando os metadados divergem.
 */
export async function validateSheetMacroExecution(
    ownerUserId: number,
    input: SheetMacroExecutionInput,
    findRow: SheetMacroExecutionFinder = statement => queryOne<SheetMacroExecutionRow>(statement)
): Promise<SheetMacroExecutionTarget | null> {
    const statement = SQL`
        SELECT
            s.id,
            s.is_public,
            (
                SELECT m.is_public AND COALESCE(m.password_hash, '') = ''
                FROM site_macros m
                WHERE m.id = ${input.macroId}
                  AND m.user_id = ${ownerUserId}
                  AND m.macro_name = ${input.macroName}
            ) AS macro_public,
            (
                EXISTS (
                    SELECT 1
                    FROM jsonb_array_elements(
                        CASE
                            WHEN jsonb_typeof(s.attributes->'sections') = 'array' THEN s.attributes->'sections'
                            ELSE '[]'::jsonb
                        END
                    ) AS sec
                    CROSS JOIN LATERAL jsonb_array_elements(
                        CASE
                            WHEN jsonb_typeof(sec->'attributes') = 'array' THEN sec->'attributes'
                            ELSE '[]'::jsonb
                        END
                    ) AS att
                    WHERE sec->>'type' = '6'
                      AND sec->>'name' = ${input.sectionName}
                      AND att->>'type' = '7'
                      AND att->'value'->>'macroId' = ${String(input.macroId)}
                )
                AND EXISTS (
                    SELECT 1
                    FROM site_macros m
                    WHERE m.id = ${input.macroId}
                      AND m.user_id = ${ownerUserId}
                      AND m.macro_name = ${input.macroName}
                      AND EXISTS (
                          SELECT 1
                          FROM jsonb_array_elements(
                              CASE
                                  WHEN jsonb_typeof(m.document->'buttons') = 'array' THEN m.document->'buttons'
                                  ELSE '[]'::jsonb
                              END
                          ) AS btn
                          WHERE btn->>'id' = ${input.buttonId}
                      )
                )
            ) AS matched
        FROM sheets s
        WHERE s.id = ${input.sheetId}
          AND s.user_id = ${ownerUserId}
        LIMIT 1
    `;
    const row = await findRow(statement);

    if (!row) {
        return null;
    }

    return {
        id: row.id,
        // Política A também vale no realtime: só emitir para a sala pública
        // quando a ficha é pública E o macro é público sem senha.
        isPublic: Boolean(row.is_public) && Boolean(row.macro_public),
        matched: Boolean(row.matched)
    };
}

function requireCount(value: string | number, field: string): number {
    const count = Number(value);

    if (!Number.isFinite(count) || count < 0) {
        throw new Error(`Contagem inválida em ${field}`);
    }

    return Math.trunc(count);
}

export function buildSheetQuota(used: number, isPremium: boolean): SheetQuota {
    if (isPremium) {
        return {
            used,
            limit: null,
            remaining: null,
            isPremium: true,
            canCreate: true
        };
    }

    const remaining = Math.max(0, SHEET_LIMIT_FREE - used);

    return {
        used,
        limit: SHEET_LIMIT_FREE,
        remaining,
        isPremium: false,
        canCreate: remaining > 0
    };
}

function requireSheetName(value: string): string {
    const parsed = sheetNameSchema.safeParse(value);

    if (!parsed.success) {
        throw new InvalidSheetError(
            'Confira o nome da ficha: 1 a 32 caracteres, sem aspas simples, cifrão ou porcentagem.'
        );
    }

    return parsed.data;
}

function parseStoredAttributes(value: unknown): unknown {
    if (typeof value !== 'string') {
        return value;
    }

    try {
        return JSON.parse(value);
    } catch {
        return {};
    }
}

export function buildCopyName(baseName: string, attempt: number): string {
    const suffix = attempt <= 1 ? ' (cópia)' : ` (cópia ${attempt})`;
    const available = Math.max(1, 32 - suffix.length);
    const base = baseName.slice(0, available).trim() || 'Ficha';

    return `${base}${suffix}`;
}

export function createSheetService(dependencies: Partial<SheetDependencies> = {}) {
    const findSheet =
        dependencies.findSheet ??
        ((userId: number, sheetId: number) =>
            queryOne<SheetRow>(SQL`
                SELECT
                    s.id,
                    s.user_id,
                    s.sheet_name,
                    s.sheet_password,
                    s.is_public,
                    s.legacy,
                    s.attributes,
                    s.sheet_layout,
                    date_trunc('milliseconds', s.last_use) AS last_use,
                    s.created_at,
                    EXISTS (SELECT 1 FROM irt_sheets i WHERE i.sheet_id = s.id) AS is_live
                FROM sheets s
                WHERE s.id = ${sheetId}
                  AND s.user_id = ${userId}
                LIMIT 1
            `));
    const findSheetByName =
        dependencies.findSheetByName ??
        ((userId: number, name: string) =>
            queryOne<SheetRow>(SQL`
                SELECT
                    s.id,
                    s.user_id,
                    s.sheet_name,
                    s.sheet_password,
                    s.is_public,
                    s.legacy,
                    s.attributes,
                    s.sheet_layout,
                    date_trunc('milliseconds', s.last_use) AS last_use,
                    s.created_at,
                    EXISTS (SELECT 1 FROM irt_sheets i WHERE i.sheet_id = s.id) AS is_live
                FROM sheets s
                WHERE s.user_id = ${userId}
                  AND s.sheet_name = ${name}
                ORDER BY s.id DESC
                LIMIT 1
            `));
    const findSheetName =
        dependencies.findSheetName ??
        ((userId: number, name: string, excludeSheetId: number) =>
            queryOne<ExistingSheetRow>(SQL`
                SELECT id
                FROM sheets
                WHERE user_id = ${userId}
                  AND sheet_name = ${name}
                  AND id <> ${excludeSheetId}
                LIMIT 1
            `));
    const countSheets =
        dependencies.countSheets ??
        (async (userId: number) => {
            const row = await queryOne<SheetCountRow>(SQL`
                SELECT COUNT(*) AS total
                FROM sheets
                WHERE user_id = ${userId}
            `);

            if (!row) {
                throw new Error('Contagem de fichas não retornou resultado');
            }

            return requireCount(row.total, 'sheets.total');
        });
    const insertSheet =
        dependencies.insertSheet ??
        ((userId: number, name: string, attributes: unknown, legacy: boolean, isPublic: boolean, layout?: unknown) =>
            queryOne<SheetRow>(SQL`
                INSERT INTO sheets (user_id, sheet_name, sheet_password, attributes, sheet_layout, legacy, is_public)
                VALUES (
                    ${userId},
                    ${name},
                    NULL,
                    ${JSON.stringify(attributes)}::jsonb,
                    ${layout === null || layout === undefined ? null : JSON.stringify(layout)}::jsonb,
                    ${legacy},
                    ${isPublic}
                )
                RETURNING
                    id,
                    user_id,
                    sheet_name,
                    sheet_password,
                    is_public,
                    legacy,
                    attributes,
                    sheet_layout,
                    date_trunc('milliseconds', last_use) AS last_use,
                    created_at,
                    FALSE AS is_live
            `));
    const updateSheetRecord =
        dependencies.updateSheetRecord ??
        ((userId: number, sheetId: number, input: UpdateSheetRecordInput) =>
            withTransaction(async client => {
                const macroIds = collectMacroIds(input.attributes)
                    .filter(macroId => macroId > 0)
                    .sort((left, right) => left - right);

                if (macroIds.length > 0) {
                    // Serializa o PATCH com a exclusão de macro: o DELETE faz
                    // FOR UPDATE na linha do macro e revalida referências depois.
                    const lockStatement = SQL`
                        SELECT id
                        FROM site_macros
                        WHERE user_id = ${userId}
                          AND id = ANY(${macroIds}::int[])
                        ORDER BY id
                        FOR KEY SHARE
                    `;
                    await client.query(lockStatement.text, lockStatement.values);
                }

                const statement = SQL`
                    UPDATE sheets s
                    SET sheet_name = ${input.name},
                        attributes = ${JSON.stringify(input.attributes)}::jsonb,
                        sheet_layout = ${input.layout === null || input.layout === undefined ? null : JSON.stringify(input.layout)}::jsonb,
                        legacy = FALSE,
                        last_use = GREATEST(
                            date_trunc('milliseconds', now()),
                            date_trunc('milliseconds', s.last_use) + interval '1 millisecond'
                        )
                    WHERE s.id = ${sheetId}
                      AND s.user_id = ${userId}
                      AND date_trunc('milliseconds', s.last_use) = ${input.version}::timestamptz
                    RETURNING
                        s.id,
                        s.user_id,
                        s.sheet_name,
                        s.sheet_password,
                        s.is_public,
                        s.legacy,
                        s.attributes,
                        s.sheet_layout,
                        date_trunc('milliseconds', s.last_use) AS last_use,
                        s.created_at,
                        EXISTS (SELECT 1 FROM irt_sheets i WHERE i.sheet_id = s.id) AS is_live
                `;
                const result = await client.query<SheetRow>(statement.text, statement.values);
                return result.rows[0] ?? null;
            }));
    const renameSheetRecord =
        dependencies.renameSheetRecord ??
        ((userId: number, sheetId: number, input: RenameSheetRecordInput) =>
            queryOne<SheetRow>(SQL`
                UPDATE sheets s
                SET sheet_name = ${input.name},
                    last_use = GREATEST(
                        date_trunc('milliseconds', now()),
                        date_trunc('milliseconds', s.last_use) + interval '1 millisecond'
                    )
                WHERE s.id = ${sheetId}
                  AND s.user_id = ${userId}
                  AND date_trunc('milliseconds', s.last_use) = ${input.version}::timestamptz
                RETURNING
                    s.id,
                    s.user_id,
                    s.sheet_name,
                    s.sheet_password,
                    s.is_public,
                    s.legacy,
                    s.attributes,
                    s.sheet_layout,
                    date_trunc('milliseconds', s.last_use) AS last_use,
                    s.created_at,
                    EXISTS (SELECT 1 FROM irt_sheets i WHERE i.sheet_id = s.id) AS is_live
            `));
    const updateSheetSharingRecord =
        dependencies.updateSheetSharingRecord ??
        ((userId: number, sheetId: number, input: UpdateSheetSharingRecordInput) =>
            queryOne<SheetRow>(SQL`
                UPDATE sheets s
                SET is_public = ${input.isPublic},
                    sheet_password = ${input.password},
                    last_use = GREATEST(
                        date_trunc('milliseconds', now()),
                        date_trunc('milliseconds', s.last_use) + interval '1 millisecond'
                    )
                WHERE s.id = ${sheetId}
                  AND s.user_id = ${userId}
                  AND date_trunc('milliseconds', s.last_use) = ${input.version}::timestamptz
                RETURNING
                    s.id,
                    s.user_id,
                    s.sheet_name,
                    s.sheet_password,
                    s.is_public,
                    s.legacy,
                    s.attributes,
                    s.sheet_layout,
                    date_trunc('milliseconds', s.last_use) AS last_use,
                    s.created_at,
                    EXISTS (SELECT 1 FROM irt_sheets i WHERE i.sheet_id = s.id) AS is_live
            `));
    const listIrtSheets =
        dependencies.listIrtSheets ??
        ((userId: number, sheetId: number) =>
            query<IrtSheetRow>(SQL`
                SELECT channel_id, msg_id
                FROM irt_sheets
                WHERE sheet_id = ${sheetId}
                  AND user_id = ${userId}
            `));

    const deleteSheetRecord =
        dependencies.deleteSheetRecord ??
        ((userId: number, sheetId: number, version: string) =>
            withTransaction(async client => {
                const lockStatement = SQL`
                    SELECT id
                    FROM sheets
                    WHERE id = ${sheetId}
                      AND user_id = ${userId}
                      AND date_trunc('milliseconds', last_use) = ${version}::timestamptz
                    FOR UPDATE
                `;
                const deleteIrtStatement = SQL`DELETE FROM irt_sheets WHERE sheet_id = ${sheetId}`;
                const deleteSheetStatement = SQL`DELETE FROM sheets WHERE id = ${sheetId}`;
                const locked = await client.query<ExistingSheetRow>(lockStatement.text, lockStatement.values);

                if (!locked.rows[0]) {
                    return null;
                }

                await client.query(deleteIrtStatement.text, deleteIrtStatement.values);
                await client.query(deleteSheetStatement.text, deleteSheetStatement.values);

                return sheetId;
            }));

    async function requireEditable(userId: number, sheetId: number): Promise<SheetRow> {
        const row = await findSheet(userId, sheetId);

        if (!row) {
            throw new SheetNotFoundError();
        }

        return row;
    }

    async function requireAvailableName(userId: number, name: string, excludeSheetId = 0): Promise<void> {
        const existing = await findSheetName(userId, name, excludeSheetId);

        if (existing) {
            throw new SheetNameTakenError();
        }
    }

    async function requireSheetQuota(userId: number, isPremium: boolean): Promise<void> {
        if (isPremium) {
            return;
        }

        const used = await countSheets(userId);

        if (used >= SHEET_LIMIT_FREE) {
            throw new SheetLimitError();
        }
    }

    async function diagnoseWriteFailure(userId: number, sheetId: number): Promise<never> {
        const row = await findSheet(userId, sheetId);

        if (!row) {
            throw new SheetNotFoundError();
        }

        throw new SheetConflictError();
    }

    async function findAvailableCopyName(userId: number, baseName: string): Promise<string> {
        for (let attempt = 1; attempt <= COPY_NAME_MAX_ATTEMPTS; attempt += 1) {
            const candidate = buildCopyName(baseName, attempt);
            const existing = await findSheetName(userId, candidate, 0);

            if (!existing) {
                return candidate;
            }
        }

        throw new Error('Não foi possível gerar um nome para a cópia');
    }

    async function getSheet(userId: number, sheetId: number): Promise<SheetDetail> {
        const row = await findSheet(userId, sheetId);

        if (!row) {
            throw new SheetNotFoundError();
        }

        return toDetail(row);
    }

    async function getSheetByName(userId: number, name: string): Promise<SheetDetail> {
        const row = await findSheetByName(userId, name);

        if (!row) {
            throw new SheetNotFoundError();
        }

        return toDetail(row);
    }

    async function createSheet(userId: number, name: string, isPremium = false): Promise<SheetDetail> {
        const sheetName = requireSheetName(name);
        await requireAvailableName(userId, sheetName);
        await requireSheetQuota(userId, isPremium);

        const attributes: SheetAttributes = createEmptySheetAttributes();
        const row = await insertSheet(userId, sheetName, attributes, false, false, null);

        if (!row) {
            throw new Error('Ficha não criada');
        }

        const detail = toDetail(row);
        emitSheetCreated(detail);
        return detail;
    }

    async function updateSheet(userId: number, sheetId: number, input: SheetUpdateInput): Promise<SheetDetail> {
        const sheetName = requireSheetName(input.name);
        await requireEditable(userId, sheetId);
        await requireAvailableName(userId, sheetName, sheetId);

        const attributes = normalizeSheetAttributes(input.attributes, false);
        const row = await updateSheetRecord(userId, sheetId, {
            name: sheetName,
            attributes,
            layout: normalizeSheetLayout(input.layout ?? null, attributes.sections),
            version: input.version
        });

        if (!row) {
            return diagnoseWriteFailure(userId, sheetId);
        }

        const detail = toDetail(row);
        emitSheetUpdated(detail);
        return detail;
    }

    async function renameSheet(userId: number, sheetId: number, input: SheetRenameInput): Promise<SheetDetail> {
        const sheetName = requireSheetName(input.name);
        await requireEditable(userId, sheetId);
        await requireAvailableName(userId, sheetName, sheetId);

        const row = await renameSheetRecord(userId, sheetId, {
            name: sheetName,
            version: input.version
        });

        if (!row) {
            return diagnoseWriteFailure(userId, sheetId);
        }

        const detail = toDetail(row);
        emitSheetUpdated(detail);
        return detail;
    }

    async function updateSheetSharing(userId: number, sheetId: number, input: SheetSharingInput): Promise<SheetDetail> {
        const current = await requireEditable(userId, sheetId);
        let password: string | null;

        if (input.password === undefined) {
            password = current.sheet_password;
        } else if (input.password === null || input.password.length === 0) {
            password = null;
        } else {
            password = await hashBcrypt(input.password, 12);
        }

        const row = await updateSheetSharingRecord(userId, sheetId, {
            isPublic: input.isPublic,
            password,
            version: input.version
        });

        if (!row) {
            return diagnoseWriteFailure(userId, sheetId);
        }

        const detail = toDetail(row);
        emitSheetUpdated(detail);

        if (current.is_public && !detail.isPublic) {
            emitSheetUnpublished(detail.id, detail.userId, detail.version, detail.name);
        } else if (detail.isPublic && input.password !== undefined) {
            emitSheetAccessChanged(detail.id, detail.userId, detail.version, detail.name);
        }

        return detail;
    }

    async function deleteSheet(userId: number, sheetId: number, version: string): Promise<void> {
        const current = await requireEditable(userId, sheetId);

        // A transação de delete apaga irt_sheets antes de sheets (FK RESTRICT).
        // Precisamos guardar os ids antes para o bot remover o botão das
        // mensagens IRT no Discord após o evento.
        const irtRows = await listIrtSheets(userId, sheetId);
        const irtSheets: SheetDeletedIrtMessage[] = irtRows.map(row => ({
            channelId: row.channel_id,
            messageId: row.msg_id
        }));

        const deletedId = await deleteSheetRecord(userId, sheetId, version);

        if (deletedId === null) {
            return diagnoseWriteFailure(userId, sheetId);
        }

        emitSheetDeleted(sheetId, userId, version, current.is_public, current.sheet_name, irtSheets);
    }

    async function duplicateSheet(userId: number, sheetId: number, isPremium = false): Promise<SheetDetail> {
        const source = await findSheet(userId, sheetId);

        if (!source) {
            throw new SheetNotFoundError();
        }

        await requireSheetQuota(userId, isPremium);

        const name = await findAvailableCopyName(userId, source.sheet_name);
        const attributes = parseStoredAttributes(source.attributes);
        const normalized = normalizeSheetAttributes(source.attributes, Boolean(source.legacy));
        const layout = normalizeSheetLayout(source.sheet_layout, normalized.sections);
        const row = await insertSheet(userId, name, attributes, Boolean(source.legacy), false, layout);

        if (!row) {
            throw new Error('Ficha não duplicada');
        }

        const detail = toDetail(row);
        emitSheetCreated(detail);
        return detail;
    }

    async function getQuota(userId: number, isPremium: boolean): Promise<SheetQuota> {
        const used = await countSheets(userId);

        return buildSheetQuota(used, isPremium);
    }

    return {
        getSheet,
        getSheetByName,
        createSheet,
        updateSheet,
        renameSheet,
        updateSheetSharing,
        deleteSheet,
        duplicateSheet,
        getQuota
    };
}

export const sheetService = createSheetService();
