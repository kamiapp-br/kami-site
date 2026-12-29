import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearConfigCache } from '../../server/utils/config';
import {
    createMacroAccessToken,
    MACRO_ACCESS_TTL_SECONDS,
    macroAccessCookieName,
    verifyMacroAccessToken
} from '../../server/utils/macro-access';

const now = Date.parse('2026-11-04T12:00:00Z');

beforeEach(() => {
    process.env.DATABASE_URL = 'postgresql://kami_app:segredo@127.0.0.1:5432/kami_test';
    process.env.SESSION_SECRET = 's'.repeat(48);
    clearConfigCache();
});

afterEach(() => {
    clearConfigCache();
});

describe('token de acesso à macro pública', () => {
    it('usa um cookie por macro', () => {
        expect(macroAccessCookieName(7)).toBe('kami_macro_7');
        expect(macroAccessCookieName(8)).not.toBe(macroAccessCookieName(7));
    });

    it('valida o token recém-criado para a mesma macro', () => {
        const token = createMacroAccessToken(7, now);

        expect(verifyMacroAccessToken(token, 7, now + 1000)).toBe(true);
        expect(verifyMacroAccessToken(token, 7, now + 1000, null)).toBe(true);
    });

    it('expira depois de uma hora', () => {
        const token = createMacroAccessToken(7, now);

        expect(verifyMacroAccessToken(token, 7, now + MACRO_ACCESS_TTL_SECONDS * 1000 - 1)).toBe(true);
        expect(verifyMacroAccessToken(token, 7, now + MACRO_ACCESS_TTL_SECONDS * 1000)).toBe(false);
        expect(verifyMacroAccessToken(token, 7, now + MACRO_ACCESS_TTL_SECONDS * 1000 + 1)).toBe(false);
    });

    it('vincula o token à senha atual e invalida quando ela muda', () => {
        const currentHash = '$2b$12$hash-atual';
        const token = createMacroAccessToken(7, now, currentHash);

        expect(verifyMacroAccessToken(token, 7, now + 1000, currentHash)).toBe(true);
        expect(verifyMacroAccessToken(token, 7, now + 1000, '$2b$12$hash-novo')).toBe(false);
        expect(verifyMacroAccessToken(token, 7, now + 1000, null)).toBe(false);
        expect(verifyMacroAccessToken(token, 7, now + 1000)).toBe(false);
    });

    it('recusa o token de outra macro', () => {
        const token = createMacroAccessToken(7, now);

        expect(verifyMacroAccessToken(token, 8, now + 1000)).toBe(false);
    });

    it('recusa token adulterado, expirado, com id errado ou malformado', () => {
        const token = createMacroAccessToken(7, now);
        const [id, expiresAt, fingerprint, signature] = token.split('.');
        const expired = createMacroAccessToken(7, now - MACRO_ACCESS_TTL_SECONDS * 1000);

        expect(verifyMacroAccessToken(`${id}.${expiresAt}.${fingerprint}.assinatura-falsa`, 7, now + 1000)).toBe(false);
        expect(verifyMacroAccessToken(`${id}x.${expiresAt}.${fingerprint}.${signature}`, 7, now + 1000)).toBe(false);
        expect(verifyMacroAccessToken(`8.${expiresAt}.${fingerprint}.${signature}`, 7, now + 1000)).toBe(false);
        expect(verifyMacroAccessToken(`7.abc.${fingerprint}.${signature}`, 7, now)).toBe(false);
        expect(verifyMacroAccessToken(expired, 7, now)).toBe(false);
        expect(verifyMacroAccessToken('sem-formato', 7, now + 1000)).toBe(false);
        expect(verifyMacroAccessToken('', 7, now + 1000)).toBe(false);
        expect(verifyMacroAccessToken(`.${expiresAt}.${fingerprint}.${signature}`, 7, now + 1000)).toBe(false);
    });

    it('assina com o segredo de sessão atual', () => {
        const token = createMacroAccessToken(7, now);

        process.env.SESSION_SECRET = 't'.repeat(48);
        clearConfigCache();

        expect(verifyMacroAccessToken(token, 7, now + 1000)).toBe(false);
    });
});
