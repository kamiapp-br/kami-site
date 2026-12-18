import { expect, test, type Page, type Route } from '@playwright/test';

async function waitForHydration(page: Page): Promise<void> {
    await page.waitForFunction(() => {
        const root = document.querySelector('#__nuxt') as { __vue_app__?: unknown } | null;

        if (!root?.__vue_app__) {
            return false;
        }

        const nuxt = (window as unknown as { useNuxtApp?: () => { isHydrating?: boolean } }).useNuxtApp?.();
        return nuxt ? nuxt.isHydrating === false : true;
    });
}

async function fulfillJson(route: Route, status: number, body: unknown): Promise<void> {
    await route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(body)
    });
}

/**
 * Cada chamada usa um IP de teste próprio para não disputar o limitador em
 * memória do servidor de desenvolvimento entre execuções e specs.
 */
function nextTestIp(): string {
    const lastOctet = 1 + Math.floor(Math.random() * 254);
    return `198.51.100.${lastOctet}`;
}

test('a página de entrada mostra o link de recuperação e navega para /esqueci-senha', async ({ page }) => {
    await page.goto('/entrar');

    const link = page.getByRole('link', { name: 'ESQUECI MINHA SENHA' });

    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', '/esqueci-senha');

    await waitForHydration(page);
    await link.click();
    await page.waitForURL('**/esqueci-senha');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('ESQUECI MINHA SENHA.');
});

test('a página de recuperação de senha não indexa e mostra o formulário', async ({ page }) => {
    const response = await page.goto('/esqueci-senha');
    const headers = response?.headers() ?? {};

    expect(response?.status()).toBe(200);
    expect(headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(headers['cache-control']).toContain('private');
    expect(headers['cache-control']).toContain('no-store');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('ESQUECI MINHA SENHA.');
    await expect(page.getByLabel(/E-MAIL/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'ENVIAR INSTRUÇÕES' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'JÁ TENHO CONTA? ENTRAR' })).toHaveAttribute('href', '/entrar');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
});

test('o formulário de recuperação mostra erro inline quando o e-mail está vazio', async ({ page }) => {
    await page.goto('/esqueci-senha');
    await waitForHydration(page);

    await page.getByRole('button', { name: 'ENVIAR INSTRUÇÕES' }).click();

    await expect(page.getByRole('alert')).toHaveText('Informe um e-mail válido.');
    await expect(page.getByLabel(/E-MAIL/)).toHaveAttribute('aria-invalid', 'true');
});

test('o envio válido mostra a confirmação genérica de recuperação', async ({ page }) => {
    let receivedBody: unknown = null;

    await page.route('**/api/auth/forgot-password', async route => {
        receivedBody = route.request().postDataJSON();
        await fulfillJson(route, 200, {
            message: 'Se o e-mail estiver cadastrado, enviaremos as instruções para redefinir a senha.'
        });
    });

    await page.goto('/esqueci-senha');
    await waitForHydration(page);

    await page.getByLabel(/E-MAIL/).fill('recuperacao-ui@example.com');
    await page.getByRole('button', { name: 'ENVIAR INSTRUÇÕES' }).click();

    await expect(page.getByRole('status')).toHaveText(
        'Se o e-mail estiver cadastrado, enviaremos as instruções para redefinir a senha.'
    );
    await expect(page.getByText(/pastas de spam e lixo eletrônico/)).toBeVisible();
    expect(receivedBody).toEqual({ email: 'recuperacao-ui@example.com' });
    await expect(page.getByRole('button', { name: 'ENVIAR NOVAMENTE' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'VOLTAR PARA ENTRAR' })).toHaveAttribute('href', '/entrar');
});

test('o limite de pedidos mostra o aviso e encaminha ao suporte', async ({ page }) => {
    await page.route('**/api/auth/forgot-password', route =>
        fulfillJson(route, 429, {
            message:
                'Você atingiu o limite diário de pedidos de redefinição para este e-mail. Tente novamente amanhã ou fale com o suporte no Discord.',
            code: 'password_reset_daily_limit'
        })
    );

    await page.goto('/esqueci-senha');
    await waitForHydration(page);

    await page.getByLabel(/E-MAIL/).fill('limite-recuperacao@example.com');
    await page.getByRole('button', { name: 'ENVIAR INSTRUÇÕES' }).click();

    await expect(page.getByRole('alert')).toContainText('limite diário de pedidos');
    const support = page.getByRole('link', { name: 'FALAR NO SUPORTE' });

    await expect(support).toBeVisible();
    await expect(support).toHaveAttribute('href', /^(?:https:\/\/discord\.(?:com|gg)\/|\/suporte)/);
});

test('a página de redefinição responde, não indexa e mostra link inválido sem token', async ({ page }) => {
    const response = await page.goto('/redefinir-senha');
    const headers = response?.headers() ?? {};

    expect(response?.status()).toBe(200);
    expect(headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(headers['cache-control']).toContain('private');
    expect(headers['cache-control']).toContain('no-store');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('REDEFINA SUA SENHA.');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    await expect(page.getByText('LINK INVÁLIDO OU EXPIRADO.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'SOLICITAR NOVO LINK' })).toHaveAttribute('href', '/esqueci-senha');
});

test('o token no fragmento é removido da URL após a tentativa de validação', async ({ page }) => {
    let requestUrl = '';
    let receivedBody: unknown = null;

    await page.route('**/api/auth/reset-password/validate', async route => {
        requestUrl = route.request().url();
        receivedBody = route.request().postDataJSON();
        await fulfillJson(route, 200, { valid: false });
    });

    await page.goto('/redefinir-senha#token=token-invalido');

    await page.waitForFunction(() => !window.location.hash.includes('token='));
    await expect(page.getByText('LINK INVÁLIDO OU EXPIRADO.')).toBeVisible();
    expect(requestUrl).not.toContain('token=');
    expect(receivedBody).toEqual({ token: 'token-invalido' });
    expect(page.url()).not.toContain('#token=');
    expect(page.url()).not.toContain('token=');
});

test('um token confirmado como inválido bloqueia o formulário e oferece novo link', async ({ page }) => {
    await page.route('**/api/auth/reset-password/validate', route => fulfillJson(route, 200, { valid: false }));

    await page.goto('/redefinir-senha#token=expirado');

    await expect(page.getByText('LINK INVÁLIDO OU EXPIRADO.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'SOLICITAR NOVO LINK' })).toHaveAttribute('href', '/esqueci-senha');
    await expect(page.getByRole('form', { name: 'Redefinir senha' })).toHaveCount(0);
    expect(page.url()).not.toContain('#token=');
});

test('o formulário de redefinição valida as senhas e confirma o sucesso', async ({ page }) => {
    let validateBody: unknown = null;
    let receivedBody: unknown = null;

    await page.route('**/api/auth/reset-password/validate', async route => {
        validateBody = route.request().postDataJSON();
        await fulfillJson(route, 200, { valid: true });
    });
    await page.route('**/api/auth/reset-password', async route => {
        receivedBody = route.request().postDataJSON();
        await fulfillJson(route, 200, { message: 'Senha redefinida.' });
    });

    await page.goto('/redefinir-senha#token=token-de-teste');

    const password = page.getByLabel('NOVA SENHA', { exact: true });
    const confirmation = page.getByLabel('CONFIRMAR NOVA SENHA', { exact: true });
    const submit = page.getByRole('button', { name: 'REDEFINIR SENHA' });

    await expect(password).toBeVisible();
    await expect(confirmation).toBeVisible();
    expect(validateBody).toEqual({ token: 'token-de-teste' });
    expect(page.url()).not.toContain('#token=');

    await password.fill('curta');
    await confirmation.fill('curta');
    await submit.click();
    await expect(page.getByRole('alert')).toHaveText('A nova senha precisa ter pelo menos 8 caracteres.');

    await password.fill('nova-senha-forte');
    await confirmation.fill('senha-diferente');
    await submit.click();
    await expect(page.getByRole('alert')).toHaveText('As senhas não coincidem.');

    await confirmation.fill('nova-senha-forte');
    await submit.click();
    await expect(page.getByRole('status')).toHaveText('SENHA REDEFINIDA.');
    await expect(page.getByRole('main').getByRole('link', { name: 'ENTRAR', exact: true })).toHaveAttribute(
        'href',
        '/entrar'
    );
    expect(receivedBody).toEqual({
        token: 'token-de-teste',
        password: 'nova-senha-forte',
        confirmation: 'nova-senha-forte'
    });
});

test('o formulário de redefinição recusa senha com mais de 72 bytes UTF-8', async ({ page }) => {
    const resetBodies: unknown[] = [];

    await page.route('**/api/auth/reset-password/validate', route => fulfillJson(route, 200, { valid: true }));
    await page.route('**/api/auth/reset-password', async route => {
        resetBodies.push(route.request().postDataJSON());
        await fulfillJson(route, 200, { message: 'Senha redefinida.' });
    });

    await page.goto('/redefinir-senha#token=token-de-teste');

    const password = page.getByLabel('NOVA SENHA', { exact: true });
    const confirmation = page.getByLabel('CONFIRMAR NOVA SENHA', { exact: true });
    const longPassword = '😀'.repeat(30);

    await expect(password).toBeVisible();
    await password.fill(longPassword);
    await confirmation.fill(longPassword);
    await page.getByRole('button', { name: 'REDEFINIR SENHA' }).click();

    await expect(page.getByRole('alert')).toHaveText('A nova senha precisa ter no máximo 72 bytes.');
    expect(resetBodies).toEqual([]);
});

test('a API recusando o token durante o envio mostra o link inválido', async ({ page }) => {
    await page.route('**/api/auth/reset-password/validate', route => fulfillJson(route, 200, { valid: true }));
    await page.route('**/api/auth/reset-password', route =>
        fulfillJson(route, 400, { message: 'Link inválido ou expirado. Solicite uma nova redefinição.' })
    );

    await page.goto('/redefinir-senha#token=token-expirado');

    const password = page.getByLabel('NOVA SENHA', { exact: true });
    const confirmation = page.getByLabel('CONFIRMAR NOVA SENHA', { exact: true });

    await expect(password).toBeVisible();
    await password.fill('nova-senha-forte');
    await confirmation.fill('nova-senha-forte');
    await page.getByRole('button', { name: 'REDEFINIR SENHA' }).click();

    await expect(page.getByText('LINK INVÁLIDO OU EXPIRADO.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'SOLICITAR NOVO LINK' })).toBeVisible();
    await expect(page.getByRole('form', { name: 'Redefinir senha' })).toHaveCount(0);
});

test('as páginas de recuperação não rolam horizontalmente em 360 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });

    for (const route of ['/esqueci-senha', '/redefinir-senha']) {
        await page.goto(route);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

        if (route === '/redefinir-senha') {
            await expect(page.getByText('LINK INVÁLIDO OU EXPIRADO.')).toBeVisible();
        }

        const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

        expect(scrolls).toBe(false);
    }
});

test('a API de recuperação recusa pedido sem origem', async ({ request }) => {
    const response = await request.post('/api/auth/forgot-password', {
        data: { email: 'lyra@example.com' }
    });

    expect(response.status()).toBe(403);
});

test('a API de recuperação valida o e-mail antes de consultar o serviço', async ({ request, baseURL }) => {
    const response = await request.post('/api/auth/forgot-password', {
        headers: {
            origin: new URL(baseURL!).origin,
            'cf-connecting-ip': nextTestIp()
        },
        data: { email: 'nao-e-um-email' }
    });

    expect(response.status()).toBe(400);
    await expect(response.json()).resolves.toEqual({ message: 'Informe um e-mail válido.' });
});

test('a API de recuperação responde de forma genérica com origem', async ({ request, baseURL }) => {
    const response = await request.post('/api/auth/forgot-password', {
        headers: {
            origin: new URL(baseURL!).origin,
            'cf-connecting-ip': nextTestIp()
        },
        data: { email: `recuperacao-e2e-${Date.now()}@example.com` }
    });
    const body = (await response.json()) as { message?: unknown; code?: unknown };

    expect([200, 429, 503]).toContain(response.status());

    if (response.status() === 200) {
        expect(body).toEqual({
            message: 'Se o e-mail estiver cadastrado, enviaremos as instruções para redefinir a senha.'
        });
    } else if (response.status() === 503) {
        expect(body).toEqual({ message: 'Serviço indisponível. Tente novamente em instantes.' });
    } else {
        expect(typeof body.message).toBe('string');
        if (body.code !== undefined) {
            expect(['password_reset_daily_limit', 'email_limit_reached']).toContain(body.code);
        }
    }
});

test('a API de validação de token recusa solicitação sem origem', async ({ request }) => {
    const response = await request.post('/api/auth/reset-password/validate', {
        data: { token: 'token-qualquer' }
    });

    expect(response.status()).toBe(403);
});

test('a API de validação devolve valid false para payload inválido sem consultar o banco', async ({
    request,
    baseURL
}) => {
    const response = await request.post('/api/auth/reset-password/validate', {
        headers: {
            origin: new URL(baseURL!).origin,
            'cf-connecting-ip': nextTestIp()
        },
        data: { token: '' }
    });

    expect(response.status()).toBe(200);
    await expect(response.json()).resolves.toEqual({ valid: false });
});

test('a API de redefinição recusa requisição sem origem', async ({ request }) => {
    const response = await request.post('/api/auth/reset-password', {
        data: {
            token: 'token-qualquer',
            password: 'nova-senha-forte',
            confirmation: 'nova-senha-forte'
        }
    });

    expect(response.status()).toBe(403);
});

test('a API de redefinição valida senha e confirmação antes de consultar o banco', async ({ request, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    const mismatch = await request.post('/api/auth/reset-password', {
        headers: {
            origin,
            'cf-connecting-ip': nextTestIp()
        },
        data: {
            token: 'token-qualquer',
            password: 'nova-senha-forte',
            confirmation: 'outra-senha-forte'
        }
    });

    expect(mismatch.status()).toBe(400);
    await expect(mismatch.json()).resolves.toEqual({
        message: 'Confira a nova senha (mínimo de 8 caracteres) e a confirmação.'
    });

    const short = await request.post('/api/auth/reset-password', {
        headers: {
            origin,
            'cf-connecting-ip': nextTestIp()
        },
        data: {
            token: 'token-qualquer',
            password: 'curta',
            confirmation: 'curta'
        }
    });

    expect(short.status()).toBe(400);
    await expect(short.json()).resolves.toEqual({
        message: 'Confira a nova senha (mínimo de 8 caracteres) e a confirmação.'
    });
});

test('robots.txt bloqueia as páginas de recuperação de senha', async ({ request }) => {
    const response = await request.get('/robots.txt');

    expect(response.status()).toBe(200);

    const text = await response.text();

    expect(text).toContain('Disallow: /esqueci-senha');
    expect(text).toContain('Disallow: /redefinir-senha');
});
