import type { H3Event } from 'h3';
import type { AccountDataExport } from '~~/shared/types/privacy';
import { exportAccountDataSchema } from '../../schemas/account';
import { accountService } from '../../services/account.service';
import { privacyService } from '../../services/privacy.service';
import { AccountNotFoundError, InvalidCurrentPasswordError } from '../../services/user-errors';
import { getAuthUser } from '../../utils/auth-context';
import { logger } from '../../logs';
import { consumeAccountExport } from '../../utils/rate-limit';
import { assertSameOrigin } from '../../utils/request-origin';

function safeUsernameSegment(username: string | null): string {
    const normalized = (username ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 32)
        .replace(/_+$/g, '');

    return normalized.length > 0 ? normalized : 'conta';
}

export default defineEventHandler(async (event: H3Event): Promise<AccountDataExport | { message: string }> => {
    setHeader(event, 'cache-control', 'private, no-store');

    assertSameOrigin(event);

    const user = getAuthUser(event);

    if (!user) {
        setResponseStatus(event, 401);
        return { message: 'Não autenticado.' };
    }

    const log = logger.forRequest(event);
    const rate = consumeAccountExport(user.id);

    if (!rate.allowed) {
        setHeader(event, 'retry-after', rate.retryAfterSeconds);
        setResponseStatus(event, 429);
        return { message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' };
    }

    let body: unknown = null;

    try {
        body = await readBody(event);
    } catch {
        body = null;
    }

    const parsed = exportAccountDataSchema.safeParse(body);

    if (!parsed.success) {
        setResponseStatus(event, 400);
        return { message: 'Informe sua senha atual.' };
    }

    try {
        await accountService.verifyCurrentPassword(user.id, parsed.data.currentPassword);
        const report = await privacyService.exportAccountData(user.id);

        const filename = `kami-dados-${safeUsernameSegment(user.username)}-${report.exportedAt.slice(0, 10)}.json`;
        setHeader(event, 'content-disposition', `attachment; filename="${filename}"`);

        log.info('Dados da conta exportados', { event: 'privacy.data_exported', user_id: user.id });

        return report;
    } catch (error) {
        if (error instanceof InvalidCurrentPasswordError) {
            log.warn('Senha atual incorreta na exportação de dados', {
                event: 'privacy.export_denied',
                error_code: 'invalid_current_password',
                user_id: user.id
            });
            setResponseStatus(event, 400);
            return { message: 'Senha atual incorreta.' };
        }

        if (error instanceof AccountNotFoundError) {
            setResponseStatus(event, 404);
            return { message: 'Conta não encontrada.' };
        }

        log.error('Falha ao gerar relatório de dados da conta', {
            event: 'privacy.export_failed',
            error,
            user_id: user.id
        });
        setResponseStatus(event, 503);
        return { message: 'Não foi possível gerar o relatório. Tente novamente em instantes.' };
    }
});
