import type { H3Event } from 'h3';
import type { MacroDetail, MacroErrorResponse } from '~~/shared/types/macro';
import { createMacroSchema } from '../../schemas/macro';
import { resolveMacroError } from '../../services/macro-errors';
import { macroService } from '../../services/macro.service';
import { getAuthUser } from '../../utils/auth-context';
import { logger } from '../../logs';
import { enforceMacroWriteLimit } from '../../utils/macro-write-limit';
import { readLimitedJsonBody, RequestBodyTooLargeError } from '../../utils/request-body';
import { assertSameOrigin } from '../../utils/request-origin';

export default defineEventHandler(async (event: H3Event): Promise<MacroDetail | MacroErrorResponse> => {
    assertSameOrigin(event);

    const user = getAuthUser(event);

    if (!user) {
        setResponseStatus(event, 401);
        return { message: 'Não autenticado.', code: 'unauthenticated' };
    }

    const log = logger.forRequest(event);
    const writeLimit = enforceMacroWriteLimit(event, user.id);

    if (writeLimit) {
        return writeLimit;
    }

    let body: unknown = null;

    try {
        body = await readLimitedJsonBody(event);
    } catch (error) {
        if (error instanceof RequestBodyTooLargeError) {
            setResponseStatus(event, 413);
            return { message: 'Requisição grande demais.', code: 'invalid_macro' };
        }

        body = null;
    }

    const parsed = createMacroSchema.safeParse(body);

    if (!parsed.success) {
        setResponseStatus(event, 400);
        return {
            message: parsed.error.issues[0]?.message ?? 'Confira o nome do macro.',
            code: 'invalid_macro'
        };
    }

    try {
        const macro = await macroService.createMacro(user.id, parsed.data.name, user.isPremium);
        setResponseStatus(event, 201);
        log.info('Documento Macro criado', {
            event: 'macro.created',
            user_id: user.id,
            macro_id: macro.id
        });
        return { ...macro, isOwner: true };
    } catch (error) {
        const failure = resolveMacroError(error);

        if (failure) {
            log.warn('Documento Macro não criado', {
                event: 'macro.create_failed',
                user_id: user.id,
                error_code: failure.response.code
            });
            setResponseStatus(event, failure.statusCode);
            return failure.response;
        }

        log.error('Falha ao criar documento Macro', { event: 'macro.create_failed', error, user_id: user.id });
        setResponseStatus(event, 503);
        return { message: 'Não foi possível criar o macro. Tente novamente em instantes.' };
    }
});
