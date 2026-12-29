import { createSessionService } from '../services/session.service';
import { logger } from '../logs';
import { clearSessionCookie, readSessionToken } from '../utils/session-cookie';

const ignoredPrefixes = [
    '/_nuxt/',
    '/__nuxt',
    '/fonts/',
    '/marca/',
    '/favicon.ico',
    '/robots.txt',
    '/sitemap.xml',
    '/sitemaps.xml',
    '/sitemap_index.xml',
    '/.well-known/traffic-advice'
];
const privatePrefixes = ['/painel', '/fichas', '/ao-vivo', '/macros', '/configuracoes'];
const noindexPrefixes = [
    '/entrar',
    '/cadastrar',
    '/esqueci-senha',
    '/redefinir-senha',
    '/painel',
    '/fichas',
    '/ao-vivo',
    '/macros',
    '/configuracoes',
    '/sair',
    '/ficha',
    '/macro'
];
const noindexPattern = /^\/\d+\/ficha(?:\/|$)/;

const sessionService = createSessionService();

function matchesPrefix(path: string, prefixes: string[]): boolean {
    return prefixes.some(prefix => path === prefix || path.startsWith(`${prefix}/`));
}

/**
 * Valida a sessão opaca uma vez por requisição, anexa o usuário ao contexto e
 * protege as páginas privadas. Sem cookie, nenhuma consulta é feita.
 */
export default defineEventHandler(async event => {
    const path = event.path.split('?')[0] ?? '/';

    if (matchesPrefix(path, ignoredPrefixes)) {
        return;
    }

    if (matchesPrefix(path, noindexPrefixes) || noindexPattern.test(path)) {
        setHeader(event, 'x-robots-tag', 'noindex, nofollow');
        setHeader(event, 'cache-control', 'private, no-store');
    }

    const token = readSessionToken(event);
    let session = null;
    let validationFailed = false;

    if (token) {
        try {
            session = await sessionService.find(token);
        } catch (error) {
            validationFailed = true;
            logger.warn('Falha ao validar sessão', { event: 'auth.session.validation_failed', error });
        }

        if (session) {
            event.context.auth = session;

            if (event.context.log) {
                event.context.log.user_id = session.user.id;
            }
        } else if (!validationFailed) {
            clearSessionCookie(event);
        }
    }

    if ((path === '/entrar' || path === '/cadastrar') && session) {
        return sendRedirect(event, '/painel', 302);
    }

    if (matchesPrefix(path, privatePrefixes) && !session) {
        const target = `/entrar?redirecionar=${encodeURIComponent(event.path)}`;
        return sendRedirect(event, target, 302);
    }
});
