import type { H3Event } from 'h3';
import type { MacroErrorResponse, MacroSheetCloneResponse } from '~~/shared/types/macro';
import type { SheetErrorResponse } from '~~/shared/types/sheet';
import { logger } from '../../../../logs';
import { clonePublicSheetSchema } from '../../../../schemas/macro';
import { resolveMacroError } from '../../../../services/macro-errors';
import { findPublicSheet, sheetRequiresPassword } from '../../../../services/public-sheet.service';
import { clonePublicSheet } from '../../../../services/sheet-clone.service';
import { resolveSheetError } from '../../../../services/sheet-errors';
import { attachSheetMacros } from '../../../../services/sheet.service';
import { getAuthUser } from '../../../../utils/auth-context';
import { hasMacroAccess } from '../../../../utils/macro-access';
import { readLimitedJsonBody, RequestBodyTooLargeError } from '../../../../utils/request-body';
import { assertSameOrigin } from '../../../../utils/request-origin';
import { hasSheetAccess } from '../../../../utils/sheet-access';
import { enforceSheetWriteLimit } from '../../../../utils/sheet-write-limit';

interface SheetPasswordRequiredResponse {
    message: string;
    code: 'sheet_password_required';
}

type CloneSheetResponse =
    MacroSheetCloneResponse | MacroErrorResponse | SheetErrorResponse | SheetPasswordRequiredResponse;

function readSheetName(event: H3Event): string {
    const raw = getRouterParam(event, 'sheetName') ?? '';

    try {
        return decodeURIComponent(raw);
    } catch {
        return raw;
    }
}

function readPreferredId(event: H3Event): number | null {
    const raw = getQuery(event).id;

    if (typeof raw !== 'string' || raw.length === 0) {
        return null;
    }

    const id = Number(raw);

    return Number.isInteger(id) && id > 0 ? id : null;
}

export default defineEventHandler(async (event: H3Event): Promise<CloneSheetResponse> => {
    assertSameOrigin(event);
    setHeader(event, 'X-Robots-Tag', 'noindex, nofollow');

    const user = getAuthUser(event);

    if (!user) {
        setResponseStatus(event, 401);
        return { message: 'Não autenticado.', code: 'unauthenticated' };
    }

    const log = logger.forRequest(event);
    const writeLimit = enforceSheetWriteLimit(event, user.id);

    if (writeLimit) {
        return writeLimit;
    }

    const sourceOwnerId = Number(getRouterParam(event, 'userId'));
    const sheetName = readSheetName(event);
    const preferredId = readPreferredId(event);

    if (!Number.isInteger(sourceOwnerId) || sourceOwnerId <= 0 || !sheetName) {
        setResponseStatus(event, 404);
        return { message: 'Ficha não encontrada.', code: 'sheet_not_found' };
    }

    let body: unknown = null;

    try {
        body = await readLimitedJsonBody(event);
    } catch (error) {
        if (error instanceof RequestBodyTooLargeError) {
            setResponseStatus(event, 413);
            return { message: 'Requisição grande demais.', code: 'invalid_sheet' };
        }

        body = null;
    }

    const parsed = clonePublicSheetSchema.safeParse(body);

    if (!parsed.success) {
        setResponseStatus(event, 400);
        return {
            message: parsed.error.issues[0]?.message ?? 'Confira o nome da ficha clonada.',
            code: 'invalid_sheet'
        };
    }

    let sourceSheetId: number | null = null;

    try {
        const row = await findPublicSheet(sourceOwnerId, sheetName, preferredId);

        if (!row) {
            setResponseStatus(event, 404);
            return { message: 'Ficha não encontrada.', code: 'sheet_not_found' };
        }

        sourceSheetId = row.id;

        if (sheetRequiresPassword(row) && !hasSheetAccess(event, row.id, row.sheet_password)) {
            setResponseStatus(event, 401);
            return {
                message: 'Esta ficha precisa de senha.',
                code: 'sheet_password_required'
            };
        }

        const result = await clonePublicSheet({
            requesterId: user.id,
            isPremium: user.isPremium,
            source: row,
            name: parsed.data.name,
            confirmMacroClones: parsed.data.confirmMacroClones,
            canAccessProtected: (macroId, passwordHash) => hasMacroAccess(event, macroId, passwordHash)
        });
        const sheet = await attachSheetMacros(result.sheet);

        setResponseStatus(event, 201);
        log.info('Ficha pública clonada', {
            event: 'sheet.cloned',
            user_id: user.id,
            source_sheet_id: row.id,
            source_owner_id: row.user_id,
            sheet_id: sheet.id,
            cloned_macro_count: result.clonedMacros.length,
            omitted_macro_count: result.omittedMacros
        });
        return { sheet, clonedMacros: result.clonedMacros, omittedMacros: result.omittedMacros };
    } catch (error) {
        const sheetFailure = resolveSheetError(error);

        if (sheetFailure) {
            log.warn('Ficha pública não clonada', {
                event: 'sheet.clone_failed',
                user_id: user.id,
                source_sheet_id: sourceSheetId,
                error_code: sheetFailure.response.code
            });
            setResponseStatus(event, sheetFailure.statusCode);
            return sheetFailure.response;
        }

        const macroFailure = resolveMacroError(error);

        if (macroFailure) {
            log.warn('Ficha pública não clonada', {
                event: 'sheet.clone_failed',
                user_id: user.id,
                source_sheet_id: sourceSheetId,
                error_code: macroFailure.response.code
            });
            setResponseStatus(event, macroFailure.statusCode);
            return macroFailure.response;
        }

        log.error('Falha ao clonar ficha pública', {
            event: 'sheet.clone_failed',
            error,
            user_id: user.id,
            source_sheet_id: sourceSheetId
        });
        setResponseStatus(event, 503);
        return {
            message: 'Não foi possível clonar a ficha. Tente novamente em instantes.'
        };
    }
});
