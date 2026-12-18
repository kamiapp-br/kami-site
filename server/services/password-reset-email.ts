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

const DISPLAY_FONT = "'Oswald','Arial Narrow',Arial,Helvetica,sans-serif";
const MONO_FONT = "'Fira Code',Consolas,'Courier New',monospace";
const BODY_FONT = 'Arial,Helvetica,sans-serif';

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function resolveLogoUrl(resetUrl: string): string {
    try {
        return `${new URL(resetUrl).origin}/marca/favicon.png`;
    } catch {
        return '';
    }
}

export function buildPasswordResetEmail(input: PasswordResetEmailInput): PasswordResetEmailContent {
    const expiresInHours = input.expiresInHours ?? PASSWORD_RESET_EMAIL_EXPIRES_HOURS;
    const username = input.username?.trim() ?? '';
    const greeting = username.length > 0 ? `Olá, ${username}!` : 'Olá!';
    const escapedGreeting = escapeHtml(greeting);
    const escapedUrl = escapeHtml(input.resetUrl);
    const logoUrl = resolveLogoUrl(input.resetUrl);
    const escapedLogoUrl = logoUrl.length > 0 ? escapeHtml(logoUrl) : '';
    const brandMark =
        escapedLogoUrl.length > 0
            ? `<img src="${escapedLogoUrl}" width="32" height="32" alt="Logo do Kami" style="display:block;width:32px;height:32px;border:0;outline:none;text-decoration:none;">`
            : '<span style="color:#0082ff;">&#9632;</span>';
    const subject = 'Redefina sua senha no Kami';
    const validityText = `Este link é válido por ${expiresInHours} horas e pode ser usado uma única vez.`;
    const preheader = `Redefina sua senha no Kami — link válido por ${expiresInHours} horas.`;

    const html = [
        '<!doctype html>',
        '<html lang="pt-BR">',
        '<head>',
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        '<meta name="x-apple-disable-message-reformatting">',
        `<title>${escapeHtml(subject)}</title>`,
        '<style>@media only screen and (max-width:600px){.kami-card{width:100%!important}.kami-pad{padding-left:20px!important;padding-right:20px!important}.kami-title{font-size:26px!important}}</style>',
        '</head>',
        `<body bgcolor="#05080f" style="margin:0;padding:0;background-color:#05080f;font-family:${BODY_FONT};color:#e6e8ee;">`,
        `<div aria-hidden="true" style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;color:#05080f;">${escapeHtml(preheader)}</div>`,
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#05080f" style="width:100%;background-color:#05080f;">',
        '<tr>',
        '<td align="center" style="padding:32px 12px;">',
        '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#0a1220" class="kami-card" style="width:100%;max-width:600px;background-color:#0a1220;border:1px solid #12326d;">',
        '<tr>',
        '<td height="4" bgcolor="#0082ff" style="height:4px;line-height:4px;font-size:0;background-color:#0082ff;">&nbsp;</td>',
        '</tr>',
        '<tr>',
        '<td class="kami-pad" bgcolor="#0a1220" style="padding:22px 36px;border-bottom:1px solid #12326d;background-color:#0a1220;">',
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">',
        '<tr>',
        `<td align="left"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle" style="padding:0 10px 0 0;">${brandMark}</td><td valign="middle" style="font-family:${DISPLAY_FONT};font-size:20px;font-weight:bold;letter-spacing:3px;color:#f5f7fb;">KAMI</td></tr></table></td>`,
        `<td align="right" style="font-family:${MONO_FONT};font-size:11px;line-height:1.4;letter-spacing:1.5px;color:#7ac2ff;">AUTH / RECUPERAÇÃO</td>`,
        '</tr>',
        '</table>',
        '</td>',
        '</tr>',
        '<tr>',
        '<td class="kami-pad" bgcolor="#0a1220" style="padding:32px 36px 8px;background-color:#0a1220;">',
        `<p style="margin:0 0 14px;font-family:${MONO_FONT};font-size:11px;line-height:1.4;letter-spacing:2px;text-transform:uppercase;color:#7ac2ff;">RECUPERAÇÃO DE SENHA</p>`,
        `<h1 class="kami-title" style="margin:0 0 18px;font-family:${DISPLAY_FONT};font-size:32px;line-height:1.15;font-weight:bold;color:#f5f7fb;">Redefina sua senha.</h1>`,
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#e6e8ee;">${escapedGreeting}</p>`,
        '<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#b8c0d0;">Recebemos um pedido para redefinir a senha da sua conta no Kami. Se foi você, use o botão abaixo para criar uma nova senha.</p>',
        '<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 26px;">',
        '<tr>',
        `<td bgcolor="#0082ff" style="background-color:#0082ff;padding:14px 28px;font-family:${DISPLAY_FONT};font-size:15px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;"><a href="${escapedUrl}" style="display:inline-block;color:#04122f;text-decoration:none;font-family:${DISPLAY_FONT};font-size:15px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;">Redefinir minha senha</a></td>`,
        '</tr>',
        '</table>',
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#081120" style="width:100%;margin:0 0 26px;background-color:#081120;border:1px solid #12326d;border-left:3px solid #0082ff;">',
        '<tr>',
        '<td style="padding:14px 16px;">',
        `<p style="margin:0 0 8px;font-family:${MONO_FONT};font-size:11px;line-height:1.5;letter-spacing:1px;text-transform:uppercase;color:#9aa3b5;">LINK ALTERNATIVO</p>`,
        '<p style="margin:0;font-size:13px;line-height:1.6;color:#b8c0d0;">Se o botão não funcionar, copie e cole este endereço no navegador:</p>',
        `<p style="margin:8px 0 0;font-family:${MONO_FONT};font-size:12px;line-height:1.6;word-break:break-all;"><a href="${escapedUrl}" style="color:#7ac2ff;text-decoration:underline;word-break:break-all;">${escapedUrl}</a></p>`,
        '</td>',
        '</tr>',
        '</table>',
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 28px;border-top:1px solid #12326d;">',
        '<tr>',
        '<td style="padding:16px 0 0;">',
        `<p style="margin:0 0 12px;font-family:${MONO_FONT};font-size:11px;line-height:1.5;letter-spacing:1.5px;text-transform:uppercase;color:#7ac2ff;">INFORMAÇÕES IMPORTANTES</p>`,
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">',
        '<tr>',
        `<td width="112" valign="top" style="padding:0 12px 10px 0;font-family:${MONO_FONT};font-size:10px;line-height:1.8;letter-spacing:1px;text-transform:uppercase;color:#7ac2ff;">VALIDADE</td>`,
        `<td valign="top" style="padding:0 0 10px;font-size:13px;line-height:1.6;color:#c3cad8;">${escapeHtml(validityText)}</td>`,
        '</tr>',
        '<tr>',
        `<td width="112" valign="top" style="padding:0 12px 10px 0;font-family:${MONO_FONT};font-size:10px;line-height:1.8;letter-spacing:1px;text-transform:uppercase;color:#7ac2ff;">SEGURANÇA</td>`,
        '<td valign="top" style="padding:0 0 10px;font-size:13px;line-height:1.6;color:#c3cad8;">Não compartilhe este link com ninguém.</td>',
        '</tr>',
        '<tr>',
        `<td width="112" valign="top" style="padding:0 12px 0 0;font-family:${MONO_FONT};font-size:10px;line-height:1.8;letter-spacing:1px;text-transform:uppercase;color:#7ac2ff;">NÃO FOI VOCÊ?</td>`,
        '<td valign="top" style="padding:0;font-size:13px;line-height:1.6;color:#c3cad8;">Se você não pediu a redefinição, ignore este e-mail. Sua senha atual continuará funcionando.</td>',
        '</tr>',
        '</table>',
        '</td>',
        '</tr>',
        '</table>',
        '</td>',
        '</tr>',
        '</table>',
        '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">',
        '<tr>',
        '<td align="center" style="padding:20px 16px 0;">',
        `<p style="margin:0 0 6px;font-family:${DISPLAY_FONT};font-size:12px;line-height:1.5;letter-spacing:1.5px;text-transform:uppercase;color:#9aa3b5;">Kami · fichas e dados para RPG</p>`,
        '<p style="margin:0;font-size:11px;line-height:1.6;color:#7c869a;">Este é um e-mail automático enviado porque você solicitou a redefinição de senha. Não responda a esta mensagem.</p>',
        '</td>',
        '</tr>',
        '</table>',
        '</td>',
        '</tr>',
        '</table>',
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
        'Não compartilhe este link com ninguém.',
        'Se você não pediu a redefinição, ignore este e-mail. Sua senha atual continuará funcionando.',
        '',
        'Kami · fichas e dados para RPG',
        'Este é um e-mail automático — não responda a esta mensagem.'
    ].join('\n');

    return { subject, html, text };
}
