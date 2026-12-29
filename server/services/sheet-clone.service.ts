import type { QueryResultRow } from 'pg';
import SQL from 'sql-template-strings';
import { MACRO_LIMIT_FREE, MACRO_NAME_MAX_LENGTH } from '~~/shared/constants/macro';
import { SHEET_LIMIT_FREE } from '~~/shared/constants/sheet';
import type { MacroListItem } from '~~/shared/types/macro';
import type { SheetAttribute, SheetDetail, SheetSection } from '~~/shared/types/sheet';
import { normalizeSheetAttributes, normalizeSheetLayout } from '../schemas/sheet';
import { withTransaction } from '../utils/database';
import { MacroCloneConfirmationError, MacroLimitError } from './macro-errors';
import { buildMacroCopyName, requireMacroName, toMacroListItem, type MacroRow } from './macro.service';
import { emitSheetCreated } from './realtime.service';
import { SheetLimitError, SheetNameTakenError } from './sheet-errors';
import { toDetail, type SheetRow } from './sheet.service';

const COPY_NAME_MAX_ATTEMPTS = 1000;

export interface SheetCloneInput {
    requesterId: number;
    isPremium: boolean;
    source: SheetRow;
    name: string;
    confirmMacroClones?: boolean;
    /** Verifica o cookie `kami_macro_<id>` do solicitante para macros com senha. */
    canAccessProtected?: (macroId: number, passwordHash: string | null) => boolean;
}

export interface SheetCloneResult {
    sheet: SheetDetail;
    clonedMacros: MacroListItem[];
    /** Referências Macro da origem que não foram clonadas (protegidas, privadas ou ausentes). */
    omittedMacros: number;
}

export interface CloneTransactionClient {
    query<T extends QueryResultRow = QueryResultRow>(text: string, values?: unknown[]): Promise<{ rows: T[] }>;
}

export type CloneTransactionRunner = <T>(callback: (client: CloneTransactionClient) => Promise<T>) => Promise<T>;

export interface SheetCloneDependencies {
    withTransaction: CloneTransactionRunner;
}

interface IdRow extends QueryResultRow {
    id: number;
}

interface CountRow extends QueryResultRow {
    total: string | number;
}

interface SourceMacroRow extends QueryResultRow {
    id: number;
    macro_name: string;
    document: unknown;
    is_public: boolean;
    password_hash: string | null;
}

interface MacroReference {
    section: SheetSection;
    attribute: SheetAttribute;
    macroId: number;
}

const defaultTransactionRunner: CloneTransactionRunner = callback =>
    withTransaction(client =>
        callback({
            query: async <T extends QueryResultRow>(text: string, values?: unknown[]) => client.query<T>(text, values)
        })
    );

function requireCount(value: string | number, field: string): number {
    const count = Number(value);

    if (!Number.isFinite(count) || count < 0) {
        throw new Error(`Contagem inválida em ${field}`);
    }

    return Math.trunc(count);
}

function isUniqueViolation(error: unknown): boolean {
    return Boolean(
        error && typeof error === 'object' && 'code' in error && (error as { code?: unknown }).code === '23505'
    );
}

function collectMacroReferences(sections: SheetSection[]): MacroReference[] {
    const references: MacroReference[] = [];

    for (const section of sections) {
        if (section.type !== 6) {
            continue;
        }

        const attribute = section.attributes.find(item => item.type === 7);

        if (!attribute) {
            continue;
        }

        const raw = attribute.value as unknown as { macroId?: unknown };
        const macroId = Number(raw.macroId);

        references.push({
            section,
            attribute,
            macroId: Number.isInteger(macroId) && macroId > 0 ? macroId : 0
        });
    }

    return references;
}

function sanitizeMacroBaseName(value: string): string {
    const sanitized = value
        .replace(/[/\\?#]/g, ' ')
        .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MACRO_NAME_MAX_LENGTH)
        .trim();

    return sanitized || 'Macro';
}

function buildMacroBaseName(sheetName: string, sectionName: string): string {
    return requireMacroName(sanitizeMacroBaseName(`${sheetName} - ${sectionName}`));
}

function isCloneableSource(row: SourceMacroRow, canAccessProtected: SheetCloneInput['canAccessProtected']): boolean {
    if (!row.is_public) {
        return false;
    }

    const hasPassword = Boolean(row.password_hash && row.password_hash.length > 0);

    return !hasPassword || Boolean(canAccessProtected?.(row.id, row.password_hash ?? null));
}

/**
 * Clona uma ficha pública para a conta de quem pediu. Seções Macro que
 * apontam para documentos públicos e acessíveis do dono da ficha ganham
 * cópias privadas na conta do solicitante; macros privados, protegidos por
 * senha sem cookie válido ou ausentes viram referências `missing` e não
 * consomem cota.
 */
export async function clonePublicSheet(
    input: SheetCloneInput,
    dependencies: Partial<SheetCloneDependencies> = {}
): Promise<SheetCloneResult> {
    const runTransaction = dependencies.withTransaction ?? defaultTransactionRunner;
    const normalized = normalizeSheetAttributes(input.source.attributes, Boolean(input.source.legacy));
    const macroReferences = collectMacroReferences(normalized.sections);

    if (macroReferences.length > 0 && input.confirmMacroClones !== true) {
        throw new MacroCloneConfirmationError(macroReferences.length);
    }

    const cloneCandidates = macroReferences.filter(reference => reference.macroId > 0);
    const layout = normalizeSheetLayout(input.source.sheet_layout, normalized.sections);
    const result = await runTransaction(async client => {
        const userLock = SQL`SELECT id FROM users WHERE id = ${input.requesterId} FOR UPDATE`;
        const lockedUser = await client.query<IdRow>(userLock.text, userLock.values);

        if (!lockedUser.rows[0]) {
            throw new Error('Solicitante não encontrado');
        }

        const nameCheck = SQL`
            SELECT id
            FROM sheets
            WHERE user_id = ${input.requesterId}
              AND sheet_name = ${input.name}
            LIMIT 1
        `;
        const existingSheet = await client.query<IdRow>(nameCheck.text, nameCheck.values);

        if (existingSheet.rows[0]) {
            throw new SheetNameTakenError();
        }

        const sheetCount = SQL`
            SELECT COUNT(*) AS total
            FROM sheets
            WHERE user_id = ${input.requesterId}
        `;
        const sheetCountResult = await client.query<CountRow>(sheetCount.text, sheetCount.values);
        const sheetUsed = requireCount(sheetCountResult.rows[0]?.total ?? 0, 'sheets.total');

        if (!input.isPremium && sheetUsed >= SHEET_LIMIT_FREE) {
            throw new SheetLimitError();
        }

        const clonePlan: { reference: MacroReference; sourceMacro: SourceMacroRow }[] = [];

        for (const reference of cloneCandidates) {
            const sourceMacroStatement = SQL`
                SELECT id, macro_name, document, is_public, password_hash
                FROM site_macros
                WHERE id = ${reference.macroId}
                  AND user_id = ${input.source.user_id}
                LIMIT 1
            `;
            const sourceMacroResult = await client.query<SourceMacroRow>(
                sourceMacroStatement.text,
                sourceMacroStatement.values
            );
            const sourceMacro = sourceMacroResult.rows[0];

            if (!sourceMacro || !isCloneableSource(sourceMacro, input.canAccessProtected)) {
                continue;
            }

            clonePlan.push({ reference, sourceMacro });
        }

        const omittedMacros = macroReferences.length - clonePlan.length;

        if (clonePlan.length > 0) {
            const macroCount = SQL`
                SELECT COUNT(*) AS total
                FROM site_macros
                WHERE user_id = ${input.requesterId}
            `;
            const macroCountResult = await client.query<CountRow>(macroCount.text, macroCount.values);
            const macroUsed = requireCount(macroCountResult.rows[0]?.total ?? 0, 'site_macros.total');

            if (!input.isPremium && macroUsed + clonePlan.length > MACRO_LIMIT_FREE) {
                throw new MacroLimitError();
            }
        }

        const clonedMacros: MacroListItem[] = [];

        for (const { reference, sourceMacro } of clonePlan) {
            const baseName = buildMacroBaseName(input.name, reference.section.name);
            let clonedRow: MacroRow | null = null;

            for (let attempt = 0; attempt <= COPY_NAME_MAX_ATTEMPTS; attempt += 1) {
                const candidate = requireMacroName(buildMacroCopyName(baseName, attempt));
                const nameTakenStatement = SQL`
                    SELECT id
                    FROM site_macros
                    WHERE user_id = ${input.requesterId}
                      AND macro_name = ${candidate}
                    LIMIT 1
                `;
                const nameTakenResult = await client.query<IdRow>(nameTakenStatement.text, nameTakenStatement.values);

                if (nameTakenResult.rows[0]) {
                    continue;
                }

                const insertStatement = SQL`
                    INSERT INTO site_macros (user_id, macro_name, document, is_public, password_hash)
                    VALUES (
                        ${input.requesterId},
                        ${candidate},
                        ${JSON.stringify(sourceMacro.document)}::jsonb,
                        FALSE,
                        NULL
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

                try {
                    const inserted = await client.query<MacroRow>(insertStatement.text, insertStatement.values);
                    clonedRow = inserted.rows[0] ?? null;

                    if (!clonedRow) {
                        throw new Error('Macro clonado não criado');
                    }

                    break;
                } catch (error) {
                    if (isUniqueViolation(error)) {
                        continue;
                    }

                    throw error;
                }
            }

            if (!clonedRow) {
                throw new Error('Não foi possível gerar um nome para o macro clonado');
            }

            reference.attribute.value = { macroId: clonedRow.id };
            clonedMacros.push(toMacroListItem(clonedRow));
        }

        const insertSheet = SQL`
            INSERT INTO sheets (user_id, sheet_name, sheet_password, attributes, sheet_layout, legacy, is_public)
            VALUES (
                ${input.requesterId},
                ${input.name},
                NULL,
                ${JSON.stringify(normalized)}::jsonb,
                ${layout === null ? null : JSON.stringify(layout)}::jsonb,
                FALSE,
                FALSE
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
        `;
        const insertedSheet = await client.query<SheetRow>(insertSheet.text, insertSheet.values);
        const sheetRow = insertedSheet.rows[0];

        if (!sheetRow) {
            throw new Error('Ficha clonada não criada');
        }

        return { sheetRow, clonedMacros, omittedMacros };
    });

    const sheet = toDetail(result.sheetRow);
    emitSheetCreated(sheet);

    return { sheet, clonedMacros: result.clonedMacros, omittedMacros: result.omittedMacros };
}
