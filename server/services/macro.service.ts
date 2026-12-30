import { hash as hashBcrypt } from 'bcryptjs';
import type { PoolClient, QueryResultRow } from 'pg';
import SQL from 'sql-template-strings';
import { MACRO_BODY_MAX_BYTES, MACRO_LIMIT_FREE, MACRO_NAME_MAX_LENGTH } from '~~/shared/constants/macro';
import { macroDocumentSchema, macroDocumentSizeBytes, normalizeStoredDocument } from '~~/shared/macros/program';
import type {
    MacroDeleteInput,
    MacroDetail,
    MacroListItem,
    MacroQuota,
    MacroReference,
    MacroSharingInput,
    MacroUpdateInput
} from '~~/shared/types/macro';
import { macroDocumentInputSchema, macroNameSchema } from '../schemas/macro';
import { query, queryOne, withTransaction } from '../utils/database';
import {
    InvalidMacroError,
    MacroConflictError,
    MacroInUseError,
    MacroLimitError,
    MacroNameTakenError,
    MacroNotFoundError
} from './macro-errors';
import { emitMacroDeleted, emitMacroUpdated } from './realtime.service';

export interface MacroRow extends QueryResultRow {
    id: number;
    user_id: number;
    macro_name: string;
    document: unknown;
    is_public: boolean;
    password_hash: string | null;
    last_use: Date | string;
    created_at: Date | string;
    creator_name?: string | null;
    button_count?: string | number;
}

export interface ExistingMacroRow extends QueryResultRow {
    id: number;
}

export interface MacroReferenceRow extends QueryResultRow {
    sheet_id: number;
    sheet_name: string;
    section_name: string;
}

export interface MacroCountRow extends QueryResultRow {
    total: string | number;
}

export interface UpdateMacroRecordInput {
    name: string;
    document: unknown;
    version: string;
}

export interface UpdateMacroSharingRecordInput {
    isPublic: boolean;
    passwordHash: string | null;
    version: string;
}

export interface DeleteMacroRecordOptions {
    confirmReferences?: boolean;
}

export type MacroUserLock = <T>(userId: number, callback: (client: PoolClient | null) => Promise<T>) => Promise<T>;

export interface MacroDependencies {
    findMacro: (userId: number, macroId: number) => Promise<MacroRow | null>;
    findPublicMacroById: (macroId: number) => Promise<MacroRow | null>;
    findMacroName: (
        userId: number,
        name: string,
        excludeMacroId: number,
        client?: PoolClient | null
    ) => Promise<ExistingMacroRow | null>;
    countMacros: (userId: number, client?: PoolClient | null) => Promise<number>;
    listMacros: (userId: number, limit: number) => Promise<MacroRow[]>;
    insertMacro: (
        userId: number,
        name: string,
        document: unknown,
        isPublic: boolean,
        passwordHash: string | null,
        client?: PoolClient | null
    ) => Promise<MacroRow | null>;
    updateMacroRecord: (userId: number, macroId: number, input: UpdateMacroRecordInput) => Promise<MacroRow | null>;
    updateMacroSharingRecord: (
        userId: number,
        macroId: number,
        input: UpdateMacroSharingRecordInput
    ) => Promise<MacroRow | null>;
    deleteMacroRecord: (
        userId: number,
        macroId: number,
        version: string,
        options?: DeleteMacroRecordOptions
    ) => Promise<number | null>;
    findMacroReferences: (userId: number, macroId: number) => Promise<MacroReferenceRow[]>;
    macroExists: (userId: number, macroId: number) => Promise<boolean>;
    withUserLock: MacroUserLock;
}

const COPY_NAME_MAX_ATTEMPTS = 1000;
const MACRO_LIST_MAX = 500;

const passthroughUserLock: MacroUserLock = (_userId, callback) => callback(null);

const defaultUserLock: MacroUserLock = (userId, callback) =>
    withTransaction(async client => {
        await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
        return callback(client);
    });

function toIso(value: Date | string): string {
    const date = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw new Error('Data inválida no macro');
    }

    return date.toISOString();
}

function requireCount(value: string | number, field: string): number {
    const count = Number(value);

    if (!Number.isFinite(count) || count < 0) {
        throw new Error(`Contagem inválida em ${field}`);
    }

    return Math.trunc(count);
}

export function buildMacroCopyName(baseName: string, attempt: number): string {
    if (attempt <= 0) {
        return baseName.slice(0, MACRO_NAME_MAX_LENGTH).trim() || 'Macro';
    }

    const suffix = attempt === 1 ? ' (cópia)' : ` (cópia ${attempt})`;
    const available = Math.max(1, MACRO_NAME_MAX_LENGTH - suffix.length);
    const base = baseName.slice(0, available).trim() || 'Macro';

    return `${base}${suffix}`;
}

export function buildMacroQuota(used: number, isPremium: boolean): MacroQuota {
    if (isPremium) {
        return {
            used,
            limit: null,
            remaining: null,
            isPremium: true,
            canCreate: true
        };
    }

    const remaining = Math.max(0, MACRO_LIMIT_FREE - used);

    return {
        used,
        limit: MACRO_LIMIT_FREE,
        remaining,
        isPremium: false,
        canCreate: remaining > 0
    };
}

export function requireMacroName(value: string): string {
    const parsed = macroNameSchema.safeParse(value);

    if (!parsed.success) {
        throw new InvalidMacroError(
            parsed.error.issues[0]?.message ?? 'Confira o nome do macro: 1 a 64 caracteres, sem /, ?, # nem controle.'
        );
    }

    return parsed.data;
}

function requireValidDocument(value: unknown): unknown {
    const parsed = macroDocumentInputSchema.safeParse(value);

    if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const path = issue?.path.length ? `${issue.path.join('.')}: ` : '';

        throw new InvalidMacroError(`${path}${issue?.message ?? 'Documento Macro inválido.'}`);
    }

    if (macroDocumentSizeBytes(parsed.data) > MACRO_BODY_MAX_BYTES) {
        throw new InvalidMacroError('O documento Macro passa do limite de 512 KB.');
    }

    return JSON.parse(JSON.stringify(parsed.data));
}

function isUniqueViolation(error: unknown): boolean {
    return Boolean(
        error && typeof error === 'object' && 'code' in error && (error as { code?: unknown }).code === '23505'
    );
}

export function toMacroDetail(
    row: MacroRow,
    options: { isOwner?: boolean; includeCreator?: boolean } = {}
): MacroDetail {
    const creatorName = row.creator_name?.trim();

    return {
        id: row.id,
        userId: row.user_id,
        name: row.macro_name,
        isPublic: Boolean(row.is_public),
        hasPassword: Boolean(row.password_hash && row.password_hash.length > 0),
        document: normalizeStoredDocument(row.document),
        version: toIso(row.last_use),
        createdAt: toIso(row.created_at),
        updatedAt: toIso(row.last_use),
        ...(options.includeCreator ? { creatorName: creatorName || null } : {}),
        ...(options.isOwner !== undefined ? { isOwner: options.isOwner } : {})
    };
}

export function toMacroListItem(row: MacroRow): MacroListItem {
    return {
        id: row.id,
        userId: row.user_id,
        name: row.macro_name,
        isPublic: Boolean(row.is_public),
        hasPassword: Boolean(row.password_hash && row.password_hash.length > 0),
        buttonCount: requireCount(row.button_count ?? 0, 'site_macros.button_count'),
        updatedAt: toIso(row.last_use),
        createdAt: toIso(row.created_at)
    };
}

function buildReferences(rows: MacroReferenceRow[]): MacroReference[] {
    return rows.map(row => ({
        sheetId: row.sheet_id,
        sheetName: row.sheet_name,
        sectionName: row.section_name
    }));
}

function buildMacroReferencesStatement(userId: number, macroId: number) {
    return SQL`
        SELECT
            s.id AS sheet_id,
            s.sheet_name,
            sec->>'name' AS section_name
        FROM sheets s
        CROSS JOIN LATERAL jsonb_array_elements(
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
        WHERE s.user_id = ${userId}
          AND att->>'type' = '7'
          AND att->'value'->>'macroId' = ${String(macroId)}
        ORDER BY s.id, COALESCE((sec->>'position')::int, 0)
    `;
}

export function createMacroService(dependencies: Partial<MacroDependencies> = {}) {
    // Testes injetam insertMacro/countMacros sem banco real; nesse caso não há
    // transação/lock de usuário. Em produção o lock real serializa nome, cota e insert.
    const usesInjectedWrites = dependencies.insertMacro !== undefined || dependencies.countMacros !== undefined;
    const withUserLock: MacroUserLock =
        dependencies.withUserLock ?? (usesInjectedWrites ? passthroughUserLock : defaultUserLock);
    const findMacro =
        dependencies.findMacro ??
        ((userId: number, macroId: number) =>
            queryOne<MacroRow>(SQL`
                SELECT
                    id,
                    user_id,
                    macro_name,
                    document,
                    is_public,
                    password_hash,
                    date_trunc('milliseconds', last_use) AS last_use,
                    created_at
                FROM site_macros
                WHERE id = ${macroId}
                  AND user_id = ${userId}
                LIMIT 1
            `));
    const findPublicMacroById =
        dependencies.findPublicMacroById ??
        ((macroId: number) =>
            queryOne<MacroRow>(SQL`
                SELECT
                    m.id,
                    m.user_id,
                    m.macro_name,
                    m.document,
                    m.is_public,
                    m.password_hash,
                    date_trunc('milliseconds', m.last_use) AS last_use,
                    m.created_at,
                    u.username AS creator_name
                FROM site_macros m
                LEFT JOIN users u ON u.id = m.user_id
                WHERE m.id = ${macroId}
                  AND m.is_public = TRUE
                LIMIT 1
            `));
    const findMacroName =
        dependencies.findMacroName ??
        (async (userId: number, name: string, excludeMacroId: number, client: PoolClient | null = null) => {
            const statement = SQL`
                SELECT id
                FROM site_macros
                WHERE user_id = ${userId}
                  AND macro_name = ${name}
                  AND id <> ${excludeMacroId}
                LIMIT 1
            `;

            if (client) {
                const result = await client.query<ExistingMacroRow>(statement.text, statement.values);
                return result.rows[0] ?? null;
            }

            return queryOne<ExistingMacroRow>(statement);
        });
    const countMacros =
        dependencies.countMacros ??
        (async (userId: number, client: PoolClient | null = null) => {
            const statement = SQL`
                SELECT COUNT(*) AS total
                FROM site_macros
                WHERE user_id = ${userId}
            `;
            const row = client
                ? (await client.query<MacroCountRow>(statement.text, statement.values)).rows[0]
                : await queryOne<MacroCountRow>(statement);

            if (!row) {
                throw new Error('Contagem de macros não retornou resultado');
            }

            return requireCount(row.total, 'site_macros.total');
        });
    const listMacros =
        dependencies.listMacros ??
        ((userId: number, limit: number) =>
            query<MacroRow>(SQL`
                SELECT
                    id,
                    user_id,
                    macro_name,
                    is_public,
                    password_hash,
                    COALESCE(
                        jsonb_array_length(
                            CASE
                                WHEN jsonb_typeof(document->'buttons') = 'array' THEN document->'buttons'
                                ELSE '[]'::jsonb
                            END
                        ),
                        0
                    ) AS button_count,
                    date_trunc('milliseconds', last_use) AS last_use,
                    created_at
                FROM site_macros
                WHERE user_id = ${userId}
                ORDER BY last_use DESC, id DESC
                LIMIT ${Math.min(Math.max(Math.trunc(limit), 1), MACRO_LIST_MAX)}
            `));
    const insertMacro =
        dependencies.insertMacro ??
        (async (
            userId: number,
            name: string,
            document: unknown,
            isPublic: boolean,
            passwordHash: string | null,
            client: PoolClient | null = null
        ) => {
            const statement = SQL`
                INSERT INTO site_macros (user_id, macro_name, document, is_public, password_hash)
                VALUES (
                    ${userId},
                    ${name},
                    ${JSON.stringify(document)}::jsonb,
                    ${isPublic},
                    ${passwordHash}
                )
                RETURNING
                    id,
                    user_id,
                    macro_name,
                    document,
                    is_public,
                    password_hash,
                    COALESCE(
                        jsonb_array_length(
                            CASE
                                WHEN jsonb_typeof(document->'buttons') = 'array' THEN document->'buttons'
                                ELSE '[]'::jsonb
                            END
                        ),
                        0
                    ) AS button_count,
                    date_trunc('milliseconds', last_use) AS last_use,
                    created_at
            `;

            if (client) {
                const result = await client.query<MacroRow>(statement.text, statement.values);
                return result.rows[0] ?? null;
            }

            return queryOne<MacroRow>(statement);
        });
    const updateMacroRecord =
        dependencies.updateMacroRecord ??
        ((userId: number, macroId: number, input: UpdateMacroRecordInput) =>
            queryOne<MacroRow>(SQL`
                UPDATE site_macros
                SET macro_name = ${input.name},
                    document = ${JSON.stringify(input.document)}::jsonb,
                    last_use = GREATEST(
                        date_trunc('milliseconds', now()),
                        date_trunc('milliseconds', last_use) + interval '1 millisecond'
                    )
                WHERE id = ${macroId}
                  AND user_id = ${userId}
                  AND date_trunc('milliseconds', last_use) = ${input.version}::timestamptz
                RETURNING
                    id,
                    user_id,
                    macro_name,
                    document,
                    is_public,
                    password_hash,
                    date_trunc('milliseconds', last_use) AS last_use,
                    created_at
            `));
    const updateMacroSharingRecord =
        dependencies.updateMacroSharingRecord ??
        ((userId: number, macroId: number, input: UpdateMacroSharingRecordInput) =>
            queryOne<MacroRow>(SQL`
                UPDATE site_macros
                SET is_public = ${input.isPublic},
                    password_hash = ${input.passwordHash},
                    last_use = GREATEST(
                        date_trunc('milliseconds', now()),
                        date_trunc('milliseconds', last_use) + interval '1 millisecond'
                    )
                WHERE id = ${macroId}
                  AND user_id = ${userId}
                  AND date_trunc('milliseconds', last_use) = ${input.version}::timestamptz
                RETURNING
                    id,
                    user_id,
                    macro_name,
                    document,
                    is_public,
                    password_hash,
                    date_trunc('milliseconds', last_use) AS last_use,
                    created_at
            `));
    const deleteMacroRecord =
        dependencies.deleteMacroRecord ??
        ((userId: number, macroId: number, version: string, options: DeleteMacroRecordOptions = {}) =>
            withTransaction(async client => {
                const lockStatement = SQL`
                    SELECT id
                    FROM site_macros
                    WHERE id = ${macroId}
                      AND user_id = ${userId}
                      AND date_trunc('milliseconds', last_use) = ${version}::timestamptz
                    FOR UPDATE
                `;
                const deleteStatement = SQL`DELETE FROM site_macros WHERE id = ${macroId} AND user_id = ${userId}`;
                const locked = await client.query<ExistingMacroRow>(lockStatement.text, lockStatement.values);

                if (!locked.rows[0]) {
                    return null;
                }

                // Revalida referências depois do lock da linha para fechar a
                // corrida com um PATCH de ficha que crie uma referência nova.
                const referencesStatement = buildMacroReferencesStatement(userId, macroId);
                const referenceRows = await client.query<MacroReferenceRow>(
                    referencesStatement.text,
                    referencesStatement.values
                );
                const references = buildReferences(referenceRows.rows);

                if (references.length > 0 && options.confirmReferences !== true) {
                    throw new MacroInUseError(references);
                }

                await client.query(deleteStatement.text, deleteStatement.values);
                return macroId;
            }));
    const findMacroReferences =
        dependencies.findMacroReferences ??
        ((userId: number, macroId: number) => query<MacroReferenceRow>(buildMacroReferencesStatement(userId, macroId)));
    const macroExists =
        dependencies.macroExists ??
        (async (userId: number, macroId: number) =>
            Boolean(
                await queryOne<ExistingMacroRow>(SQL`
                    SELECT id
                    FROM site_macros
                    WHERE id = ${macroId}
                      AND user_id = ${userId}
                    LIMIT 1
                `)
            ));

    async function requireOwned(userId: number, macroId: number): Promise<MacroRow> {
        const row = await findMacro(userId, macroId);

        if (!row) {
            throw new MacroNotFoundError();
        }

        return row;
    }

    async function requireAvailableName(
        userId: number,
        name: string,
        excludeMacroId = 0,
        client: PoolClient | null = null
    ): Promise<void> {
        const existing = client
            ? await findMacroName(userId, name, excludeMacroId, client)
            : await findMacroName(userId, name, excludeMacroId);

        if (existing) {
            throw new MacroNameTakenError();
        }
    }

    async function requireQuota(userId: number, isPremium: boolean, client: PoolClient | null = null): Promise<void> {
        if (isPremium) {
            return;
        }

        const used = client ? await countMacros(userId, client) : await countMacros(userId);

        if (used >= MACRO_LIMIT_FREE) {
            throw new MacroLimitError();
        }
    }

    async function diagnoseWriteFailure(userId: number, macroId: number): Promise<never> {
        const row = await findMacro(userId, macroId);

        if (!row) {
            throw new MacroNotFoundError();
        }

        throw new MacroConflictError();
    }

    async function findAvailableCopyName(userId: number, baseName: string): Promise<string> {
        for (let attempt = 1; attempt <= COPY_NAME_MAX_ATTEMPTS; attempt += 1) {
            const candidate = buildMacroCopyName(baseName, attempt);
            const existing = await findMacroName(userId, candidate, 0);

            if (!existing) {
                return candidate;
            }
        }

        throw new Error('Não foi possível gerar um nome para a cópia do macro');
    }

    async function list(userId: number, limit = MACRO_LIST_MAX): Promise<MacroListItem[]> {
        const rows = await listMacros(userId, limit);
        return rows.map(toMacroListItem);
    }

    async function getQuota(userId: number, isPremium: boolean): Promise<MacroQuota> {
        const used = await countMacros(userId);
        return buildMacroQuota(used, isPremium);
    }

    async function getMacro(userId: number, macroId: number): Promise<MacroDetail> {
        const row = await requireOwned(userId, macroId);
        return toMacroDetail(row);
    }

    async function hasMacro(userId: number, macroId: number): Promise<boolean> {
        return macroExists(userId, macroId);
    }

    async function createMacro(userId: number, name: string, isPremium = false): Promise<MacroDetail> {
        const macroName = requireMacroName(name);

        try {
            return await withUserLock(userId, async client => {
                await requireAvailableName(userId, macroName, 0, client);
                await requireQuota(userId, isPremium, client);
                const row = client
                    ? await insertMacro(userId, macroName, { version: 1, buttons: [] }, false, null, client)
                    : await insertMacro(userId, macroName, { version: 1, buttons: [] }, false, null);

                if (!row) {
                    throw new Error('Macro não criada');
                }

                return toMacroDetail(row);
            });
        } catch (error) {
            if (isUniqueViolation(error)) {
                throw new MacroNameTakenError();
            }

            throw error;
        }
    }

    async function updateMacro(userId: number, macroId: number, input: MacroUpdateInput): Promise<MacroDetail> {
        const current = await requireOwned(userId, macroId);
        const name = input.name !== undefined ? requireMacroName(input.name) : current.macro_name;

        if (input.name !== undefined) {
            await requireAvailableName(userId, name, macroId);
        }

        const document = input.document !== undefined ? requireValidDocument(input.document) : current.document;
        let row: MacroRow | null;

        try {
            row = await updateMacroRecord(userId, macroId, {
                name,
                document,
                version: input.version
            });
        } catch (error) {
            if (isUniqueViolation(error)) {
                throw new MacroNameTakenError();
            }

            throw error;
        }

        if (!row) {
            return diagnoseWriteFailure(userId, macroId);
        }

        const detail = toMacroDetail(row);

        emitMacroUpdated(detail);
        return detail;
    }

    async function updateMacroSharing(userId: number, macroId: number, input: MacroSharingInput): Promise<MacroDetail> {
        const current = await requireOwned(userId, macroId);
        let passwordHash: string | null;

        if (input.password === undefined) {
            passwordHash = current.password_hash;
        } else if (input.password === null || input.password.length === 0) {
            passwordHash = null;
        } else {
            passwordHash = await hashBcrypt(input.password, 12);
        }

        const row = await updateMacroSharingRecord(userId, macroId, {
            isPublic: input.isPublic,
            passwordHash,
            version: input.version
        });

        if (!row) {
            return diagnoseWriteFailure(userId, macroId);
        }

        const detail = toMacroDetail(row);

        emitMacroUpdated(detail);
        return detail;
    }

    async function getReferences(userId: number, macroId: number): Promise<MacroReference[]> {
        await requireOwned(userId, macroId);
        const rows = await findMacroReferences(userId, macroId);
        return buildReferences(rows);
    }

    async function deleteMacro(userId: number, macroId: number, input: MacroDeleteInput): Promise<void> {
        const current = await requireOwned(userId, macroId);

        if (toIso(current.last_use) !== input.version) {
            throw new MacroConflictError();
        }

        const references = buildReferences(await findMacroReferences(userId, macroId));

        if (references.length > 0 && input.confirmReferences !== true) {
            throw new MacroInUseError(references);
        }

        let deletedId: number | null;

        try {
            deletedId = await deleteMacroRecord(userId, macroId, input.version, {
                confirmReferences: input.confirmReferences === true
            });
        } catch (error) {
            if (isUniqueViolation(error)) {
                throw new MacroConflictError();
            }

            throw error;
        }

        if (deletedId === null) {
            return diagnoseWriteFailure(userId, macroId);
        }

        emitMacroDeleted(macroId, userId, input.version, current.macro_name);
    }

    async function getCloneSource(requesterId: number, macroId: number): Promise<{ row: MacroRow; isOwner: boolean }> {
        const owned = await findMacro(requesterId, macroId);

        if (owned) {
            return { row: owned, isOwner: true };
        }

        const publicRow = await findPublicMacroById(macroId);

        if (!publicRow) {
            throw new MacroNotFoundError();
        }

        return { row: publicRow, isOwner: false };
    }

    async function cloneFromSource(
        userId: number,
        isPremium: boolean,
        source: MacroRow,
        options: { name?: string } = {}
    ): Promise<MacroDetail> {
        const document = requireValidDocument(normalizeStoredDocument(source.document));

        if (options.name !== undefined) {
            const name = requireMacroName(options.name);

            try {
                return await withUserLock(userId, async client => {
                    await requireQuota(userId, isPremium, client);
                    await requireAvailableName(userId, name, 0, client);
                    const row = client
                        ? await insertMacro(userId, name, document, false, null, client)
                        : await insertMacro(userId, name, document, false, null);

                    if (!row) {
                        throw new Error('Macro clonado não criado');
                    }

                    return toMacroDetail(row);
                });
            } catch (error) {
                if (isUniqueViolation(error)) {
                    throw new MacroNameTakenError();
                }

                throw error;
            }
        }

        for (let attempt = 0; attempt <= COPY_NAME_MAX_ATTEMPTS; attempt += 1) {
            const candidate = buildMacroCopyName(source.macro_name, attempt);

            try {
                const result = await withUserLock(userId, async client => {
                    await requireQuota(userId, isPremium, client);
                    const existing = client
                        ? await findMacroName(userId, candidate, 0, client)
                        : await findMacroName(userId, candidate, 0);

                    if (existing) {
                        return null;
                    }

                    const row = client
                        ? await insertMacro(userId, candidate, document, false, null, client)
                        : await insertMacro(userId, candidate, document, false, null);

                    if (!row) {
                        throw new Error('Macro clonado não criado');
                    }

                    return toMacroDetail(row);
                });

                if (result) {
                    return result;
                }
            } catch (error) {
                if (!isUniqueViolation(error)) {
                    throw error;
                }
            }
        }

        throw new Error('Não foi possível gerar um nome para o macro clonado');
    }

    async function cloneMacro(
        userId: number,
        isPremium: boolean,
        source: { row: MacroRow; isOwner: boolean },
        options: { name?: string } = {}
    ): Promise<MacroDetail> {
        return cloneFromSource(userId, isPremium, source.row, options);
    }

    async function duplicateMacro(userId: number, macroId: number, isPremium = false): Promise<MacroDetail> {
        const source = await requireOwned(userId, macroId);
        return cloneFromSource(userId, isPremium, source);
    }

    return {
        list,
        getQuota,
        getMacro,
        hasMacro,
        createMacro,
        updateMacro,
        updateMacroSharing,
        getReferences,
        deleteMacro,
        getCloneSource,
        cloneMacro,
        duplicateMacro
    };
}

export const macroService = createMacroService();
