import { describe, expect, it } from 'vitest';
import { buildPasswordResetEmail } from '../../server/services/password-reset-email';

describe('e-mail de recuperação de senha', () => {
    it('monta o template com link, aviso de validade e uso único', () => {
        const resetUrl = 'https://kamiapp.com.br/redefinir-senha#token=abc_123';
        const email = buildPasswordResetEmail({ username: 'lyra', resetUrl });

        expect(email.subject).toBe('Redefina sua senha no Kami');
        expect(email.html).toContain(`href="${resetUrl}"`);
        expect(email.html).toContain(`>${resetUrl}</a>`);
        expect(email.html).toContain('24 horas');
        expect(email.html).toContain('uma única vez');
        expect(email.html).toContain('ignore este e-mail');
        expect(email.html).toContain('Olá, lyra!');
        expect(email.text).toContain(resetUrl);
        expect(email.text).toContain('Olá, lyra!');
        expect(email.text).toContain('24 horas');
    });

    it('escapa o username no HTML', () => {
        const email = buildPasswordResetEmail({
            username: '<script>alert("x")</script>',
            resetUrl: 'https://kamiapp.com.br/redefinir-senha#token=abc'
        });

        expect(email.html).not.toContain('<script>');
        expect(email.html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
        expect(email.text).toContain('<script>alert("x")</script>');
    });

    it('aceita validade diferente da padrão', () => {
        const email = buildPasswordResetEmail({
            username: null,
            resetUrl: 'https://kamiapp.com.br/redefinir-senha#token=abc',
            expiresInHours: 12
        });

        expect(email.html).toContain('12 horas');
        expect(email.html).toContain('Olá!');
    });

    it('aplica o visual do Kami com tabelas, acento azul e preheader oculto', () => {
        const email = buildPasswordResetEmail({
            username: 'lyra',
            resetUrl: 'https://kamiapp.com.br/redefinir-senha#token=abc_123'
        });

        expect(email.html).toContain('role="presentation"');
        expect(email.html).toContain('cellpadding="0"');
        expect(email.html).toContain('cellspacing="0"');
        expect(email.html).toContain('bgcolor="#05080f"');
        expect(email.html).toContain('background-color:#0082ff');
        expect(email.html).not.toContain('#e11d48');
        expect(email.html).toContain('display:none');
        expect(email.html).toContain('Redefina sua senha no Kami — link válido por 24 horas.');
        expect(email.html).toContain('Não compartilhe este link com ninguém.');
        expect(email.html).toContain('src="https://kamiapp.com.br/marca/favicon.png"');
        expect(email.html).toContain('alt="Logo do Kami"');
        expect(email.html).not.toContain('&#9632;');
        expect(email.text).toContain('Não compartilhe este link com ninguém.');
    });
});
