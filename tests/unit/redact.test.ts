import { describe, expect, it } from 'vitest';
import { maskEmails, redactContext } from '../../server/logs/redact';

describe('redação de logs', () => {
    it('mascara token e code em URLs sem quebrar o mascaramento de e-mail', () => {
        const redacted = redactContext({
            url: 'https://kamiapp.com.br/redefinir-senha?token=abc123&code=xyz&email=lyra@example.com'
        });

        expect(redacted).toEqual({
            url: 'https://kamiapp.com.br/redefinir-senha?token=***&code=***&email=l***@example.com'
        });
    });

    it('mascara token em fragmento e mantém maskEmails', () => {
        expect(maskEmails('contato lyra@example.com')).toBe('contato l***@example.com');
        expect(redactContext('https://kamiapp.com.br/#token=segredo&x=1')).toBe(
            'https://kamiapp.com.br/#token=***&x=1'
        );
    });

    it('continua mascarando chaves sensíveis no contexto', () => {
        expect(redactContext({ token: 'segredo', code: 'abc' })).toEqual({ token: '***', code: 'abc' });
    });

    it('mascara confirmation, confirmação e variações de senha no contexto', () => {
        expect(
            redactContext({
                confirmation: 'em-claro',
                confirmacao: 'em-claro',
                passwd: 'x',
                pwd: 'y',
                currentPassword: 'atual',
                new_password: 'nova',
                username: 'lyra'
            })
        ).toEqual({
            confirmation: '***',
            confirmacao: '***',
            passwd: '***',
            pwd: '***',
            currentPassword: '***',
            new_password: '***',
            username: 'lyra'
        });
    });
});
