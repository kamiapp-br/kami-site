import type { H3Event } from 'h3';
import type { MacroDetail, MacroErrorResponse } from '~~/shared/types/macro';
import { findOwnedMacroByName, findPublicMacro, macroRequiresPassword } from '../../../services/public-macro.service';
import { toMacroDetail } from '../../../services/macro.service';
import { getAuthUser } from '../../../utils/auth-context';
import { logger } from '../../../logs';
import { hasMacroAccess } from '../../../utils/macro-access';

function readMacroName(event: H3Event): string {
    const raw = getRouterParam(event, 'macroName') ?? '';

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

export default defineEventHandler(async (event: H3Event): Promise<MacroDetail | MacroErrorResponse> => {
    setHeader(event, 'X-Robots-Tag', 'noindex, nofollow');
    setHeader(event, 'Cache-Control', 'private, no-store');

    const log = logger.forRequest(event);
    const userId = Number(getRouterParam(event, 'userId'));
    const macroName = readMacroName(event);
    const preferredId = readPreferredId(event);

    if (!Number.isInteger(userId) || userId <= 0 || !macroName) {
        setResponseStatus(event, 404);
        return { message: 'Macro não encontrado.', code: 'macro_not_found' };
    }

    const viewer = getAuthUser(event);
    const isOwner = Boolean(viewer && viewer.id === userId);

    try {
        const row = isOwner
            ? await findOwnedMacroByName(userId, macroName, preferredId)
            : await findPublicMacro(userId, macroName, preferredId);

        if (!row) {
            setResponseStatus(event, 404);
            return { message: 'Macro não encontrado.', code: 'macro_not_found' };
        }

        if (!isOwner && macroRequiresPassword(row) && !hasMacroAccess(event, row.id, row.password_hash)) {
            log.info('Macro público protegido por senha', {
                event: 'macro.public.read.password_required',
                auth_method: 'anonymous',
                has_password: true,
                macro_owner_id: userId,
                macro_id: row.id
            });
            setResponseStatus(event, 401);
            return { message: 'Este macro precisa de senha.', code: 'macro_password_required' };
        }

        return toMacroDetail(row, { isOwner, includeCreator: true });
    } catch (error) {
        log.error('Falha ao carregar macro público', {
            event: 'macro.public.read.failed',
            error,
            macro_owner_id: userId
        });
        setResponseStatus(event, 503);
        return { message: 'Macro indisponível. Tente novamente em instantes.' };
    }
});
