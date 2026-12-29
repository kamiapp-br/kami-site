import type { H3Event } from 'h3';

export default defineEventHandler((event: H3Event) => {
    setHeader(event, 'content-type', 'application/json; charset=utf-8');
    setHeader(event, 'cache-control', 'public, max-age=86400');
    return '[]';
});
