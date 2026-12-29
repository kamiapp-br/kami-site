import { createHmac, timingSafeEqual } from 'node:crypto';
import type { H3Event } from 'h3';
import { getConfig } from './config';

export const MACRO_ACCESS_TTL_SECONDS = 60 * 60;

export function macroAccessCookieName(macroId: number): string {
    return `kami_macro_${macroId}`;
}

function sign(payload: string): string {
    return createHmac('sha256', getConfig().sessionSecret).update(payload).digest('base64url');
}

function passwordFingerprint(macroId: number, passwordHash: string | null): string {
    return createHmac('sha256', getConfig().sessionSecret)
        .update(`macro.${macroId}.${passwordHash ?? ''}`)
        .digest('base64url')
        .slice(0, 16);
}

export function createMacroAccessToken(macroId: number, now = Date.now(), passwordHash: string | null = null): string {
    const expiresAt = now + MACRO_ACCESS_TTL_SECONDS * 1000;
    const fingerprint = passwordFingerprint(macroId, passwordHash);
    const payload = `${macroId}.${expiresAt}.${fingerprint}`;

    return `${payload}.${sign(payload)}`;
}

export function verifyMacroAccessToken(
    token: string,
    macroId: number,
    now = Date.now(),
    passwordHash: string | null = null
): boolean {
    const [rawId, rawExpiresAt, fingerprint, signature] = token.split('.');

    if (!rawId || !rawExpiresAt || !fingerprint || !signature) {
        return false;
    }

    if (Number(rawId) !== macroId) {
        return false;
    }

    if (fingerprint !== passwordFingerprint(macroId, passwordHash)) {
        return false;
    }

    const expiresAt = Number(rawExpiresAt);

    if (!Number.isFinite(expiresAt) || expiresAt <= now) {
        return false;
    }

    const expected = sign(`${rawId}.${rawExpiresAt}.${fingerprint}`);

    if (expected.length !== signature.length) {
        return false;
    }

    return timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}

export function hasMacroAccess(event: H3Event, macroId: number, passwordHash: string | null): boolean {
    const token = getCookie(event, macroAccessCookieName(macroId));

    return (
        typeof token === 'string' &&
        token.length > 0 &&
        verifyMacroAccessToken(token, macroId, Date.now(), passwordHash)
    );
}

export function setMacroAccessCookie(event: H3Event, macroId: number, passwordHash: string | null): void {
    setCookie(event, macroAccessCookieName(macroId), createMacroAccessToken(macroId, Date.now(), passwordHash), {
        httpOnly: true,
        secure: getConfig().production,
        sameSite: 'lax',
        path: '/',
        maxAge: MACRO_ACCESS_TTL_SECONDS
    });
}
