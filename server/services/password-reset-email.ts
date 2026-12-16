export const PASSWORD_RESET_EMAIL_EXPIRES_HOURS = 24;

export interface PasswordResetEmailInput {
    username: string | null;
    resetUrl: string;
    expiresInHours?: number;
}

export interface PasswordResetEmailContent {
    subject: string;
    html: string;
    text: string;
}

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function buildPasswordResetEmail(input: PasswordResetEmailInput): PasswordResetEmailContent {
    const expiresInHours = input.expiresInHours ?? PASSWORD_RESET_EMAIL_EXPIRES_HOURS;
    const username = input.username?.trim() ?? '';
    const greeting = username.length > 0 ? `Olá, ${username}!` : 'Olá!';
    const escapedGreeting = escapeHtml(greeting);
    const escapedUrl = escapeHtml(input.resetUrl);
    const subject = 'Redefina sua senha no Kami';
    const validityText = `Este link é válido por ${expiresInHours} horas e pode ser usado uma única vez.`;

    const html = [
        '<!doctype html>',
        '<html lang="pt-BR">',
        '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>',
        '<body style="margin:0;padding:24px;background-color:#0b0b0d;font-family:Arial,Helvetica,sans-serif;color:#f4f4f5;">',
        '<div style="max-width:560px;margin:0 auto;background-color:#17171b;border:1px solid #2c2c33;border-radius:12px;padding:32px;">',
        '<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#ffffff;">Redefina sua senha no Kami</h1>',
        `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">${escapedGreeting}</p>`,
        '<p style="margin:0 0 24px;font-size:15px;line-height:1.6;">Recebemos um pedido para redefinir a senha da sua conta no Kami. Se foi você, clique no botão abaixo:</p>',
        '<p style="margin:0 0 24px;">',
        `<a href="${escapedUrl}" style="display:inline-block;padding:12px 20px;background-color:#e11d48;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;font-size:15px;">Redefinir minha senha</a>`,
        '</p>',
        '<p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#a1a1aa;">Se o botão não funcionar, copie e cole este endereço no navegador:</p>',
        `<p style="margin:0 0 24px;font-size:13px;line-height:1.6;word-break:break-all;"><a href="${escapedUrl}" style="color:#fb7185;">${escapedUrl}</a></p>`,
        `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#d4d4d8;">${escapeHtml(validityText)}</p>`,
        '<p style="margin:0;font-size:13px;line-height:1.6;color:#a1a1aa;">Se você não pediu a redefinição, ignore este e-mail. Sua senha atual continuará funcionando.</p>',
        '</div>',
        '</body>',
        '</html>'
    ].join('');

    const text = [
        greeting,
        '',
        'Recebemos um pedido para redefinir a senha da sua conta no Kami.',
        'Para criar uma nova senha, acesse o link abaixo:',
        input.resetUrl,
        '',
        validityText,
        'Se você não pediu a redefinição, ignore este e-mail. Sua senha atual continuará funcionando.'
    ].join('\n');

    return { subject, html, text };
}
