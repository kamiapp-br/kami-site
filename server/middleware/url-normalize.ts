import type { H3Event } from 'h3';

export default defineEventHandler((event: H3Event) => {
    const rawPath = event.path.split('?')[0] ?? '/';

    if (!rawPath.startsWith('//')) {
        return;
    }

    const queryIndex = event.path.indexOf('?');
    const query = queryIndex === -1 ? '' : event.path.slice(queryIndex);
    const normalized = rawPath.replace(/\/{2,}/g, '/');

    return sendRedirect(event, `${normalized || '/'}${query}`, 301);
});
