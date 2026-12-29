import type { QueryResultRow } from 'pg';
import SQL from 'sql-template-strings';
import { queryOne } from '../utils/database';
import { verifySheetPassword } from './public-sheet.service';
import type { MacroRow } from './macro.service';

export async function findPublicMacro(
    userId: number,
    macroName: string,
    preferredId: number | null = null
): Promise<MacroRow | null> {
    return queryOne<MacroRow>(SQL`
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
        WHERE m.user_id = ${userId}
          AND m.macro_name = ${macroName}
          AND m.is_public = TRUE
          AND (${preferredId}::int IS NULL OR m.id = ${preferredId})
        ORDER BY m.id DESC
        LIMIT 1
    `);
}

export async function findOwnedMacroByName(
    userId: number,
    macroName: string,
    preferredId: number | null = null
): Promise<MacroRow | null> {
    return queryOne<MacroRow>(SQL`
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
        WHERE m.user_id = ${userId}
          AND m.macro_name = ${macroName}
          AND (${preferredId}::int IS NULL OR m.id = ${preferredId})
        ORDER BY m.id DESC
        LIMIT 1
    `);
}

export async function findPublicMacroAccessById(
    macroId: number
): Promise<Pick<MacroRow, 'id' | 'password_hash' | 'is_public'> | null> {
    return queryOne<Pick<MacroRow, 'id' | 'password_hash' | 'is_public'> & QueryResultRow>(SQL`
        SELECT id, password_hash, is_public
        FROM site_macros
        WHERE id = ${macroId}
          AND is_public = TRUE
        LIMIT 1
    `);
}

export function macroRequiresPassword(row: Pick<MacroRow, 'password_hash'>): boolean {
    return Boolean(row.password_hash && row.password_hash.length > 0);
}

/** Macros novas usam bcrypt custo 12; reaproveita a verificação tolerante das fichas. */
export async function verifyMacroPassword(stored: string | null, candidate: string): Promise<boolean> {
    return verifySheetPassword(stored, candidate);
}
