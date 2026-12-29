import { expect, test } from '@playwright/test';

const loginEmail = process.env.E2E_AUTH_EMAIL;
const loginPassword = process.env.E2E_AUTH_PASSWORD;

test('tutoriais: busca vazia, ativa, tag, conteúdo e sem resultados', async ({ page }) => {
    const response = await page.goto('/tutoriais');

    expect(response?.status()).toBe(200);
    expect(response?.headers()['x-robots-tag']).toBe('index, follow');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow');
    await expect(page.getByRole('heading', { level: 1, name: 'TUTORIAIS.' })).toBeVisible();
    const navLink = page.locator('.site-topbar__nav').getByRole('link', { name: 'TUTORIAIS', exact: true });
    await expect(navLink).toHaveAttribute('href', '/tutoriais');
    await expect(navLink).toHaveClass(/site-topbar__link--ativo/);
    await expect(navLink).toHaveAttribute('aria-current', 'page');

    const panelHeader = page.locator('.kami-panel__head').first();
    await expect(panelHeader).toContainText('TUTORIAIS DISPONÍVEIS');
    await expect(panelHeader).toContainText('15 ARTIGOS');

    const topbarNav = page.locator('.site-topbar__nav');
    await expect(topbarNav.locator('.site-topbar__link')).toHaveCount(7);
    for (const label of ['INÍCIO', 'RECURSOS', 'MACROS', 'FICHA', 'COMO FUNCIONA', 'PERGUNTAS', 'TUTORIAIS']) {
        await expect(topbarNav.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
    await expect(topbarNav.locator('.site-topbar__link--ativo')).toHaveCount(1);
    await expect(topbarNav.locator('.site-topbar__link--ativo')).toHaveText('TUTORIAIS');
    await expect(page.locator('.site-topbar')).toHaveClass(/site-topbar--com-nav/);

    const rows = page.locator('.site-tutoriais__linha');
    await expect(rows).toHaveCount(15);
    await expect(rows.nth(0)).toContainText('Sua conta no Kami');
    await expect(rows.nth(0)).toContainText('CONTA');
    await expect(rows.nth(14)).toContainText('Reportar problema e suporte');
    await expect(rows.nth(14)).toContainText('SUPORTE');

    const search = page.getByLabel('Buscar tutoriais');

    await search.fill('logica');
    await expect(panelHeader).toContainText('RESULTADOS');
    await expect(panelHeader).toContainText('01');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Condição e resultado');
    await expect(rows.first().locator('.site-tutoriais__selo')).toHaveText('TAG');
    await expect(page.locator('.site-tutoriais__meta')).toHaveText('01 RESULTADO · 01 TAG');

    await search.fill('websocket');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Publicar e importar');
    await expect(rows.first().locator('.site-tutoriais__selo')).toHaveText('CONTEÚDO');
    await expect(rows.first().locator('.site-tutoriais__destaque')).toHaveText('websocket');
    await expect(page.locator('.site-tutoriais__meta')).toHaveText('01 RESULTADO · 01 CONTEÚDO');

    await search.fill('ficha');
    await expect(panelHeader).toContainText('RESULTADOS');
    await expect(rows.first()).toContainText('Crie e organize suas fichas');
    await expect(rows.first().locator('.site-tutoriais__selo')).toHaveText('TÍTULO');
    const highlighted = await rows.first().locator('.site-tutoriais__destaque').count();
    expect(highlighted).toBeGreaterThan(0);

    await search.fill('conjuração');
    await expect(panelHeader).toContainText('00');
    await expect(rows).toHaveCount(0);
    await expect(page.getByText('NENHUM TUTORIAL ENCONTRADO')).toBeVisible();

    await page.getByRole('button', { name: 'LIMPAR BUSCA', exact: true }).click();
    await expect(search).toHaveValue('');
    await expect(rows).toHaveCount(15);
    await expect(panelHeader).toContainText('TUTORIAIS DISPONÍVEIS');
});

test('na home os links de âncora não ficam ativos e INÍCIO volta ao topo', async ({ page }) => {
    await page.goto('/#ficha');

    const topbarNav = page.locator('.site-topbar__nav');
    await expect(topbarNav.locator('.site-topbar__link')).toHaveCount(7);
    await expect(topbarNav.locator('.site-topbar__link--ativo')).toHaveCount(1);
    await expect(topbarNav.locator('.site-topbar__link--ativo')).toHaveText('INÍCIO');
    await expect(topbarNav.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(topbarNav.getByRole('link', { name: 'INÍCIO', exact: true })).toHaveAttribute('aria-current', 'page');

    await page.evaluate(() => window.scrollTo(0, 600));
    await expect.poll(async () => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(100);

    await page.getByRole('link', { name: 'INÍCIO', exact: true }).click();
    await expect.poll(async () => page.evaluate(() => Math.round(window.scrollY)), { timeout: 5000 }).toBeLessThan(5);
    await expect(page).not.toHaveURL(/#/);

    await page.goto('/tutoriais');
    await expect(topbarNav.locator('.site-topbar__link--ativo')).toHaveCount(1);
    await expect(topbarNav.getByRole('link', { name: 'TUTORIAIS', exact: true })).toHaveClass(
        /site-topbar__link--ativo/
    );
});

test('tutoriais: artigo com índice lateral, âncoras e navegação entre artigos', async ({ page }) => {
    const response = await page.goto('/tutoriais/condicao-e-resultado');

    expect(response?.status()).toBe(200);
    expect(response?.headers()['x-robots-tag']).toBe('index, follow');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow');
    await expect(page.getByRole('heading', { level: 1, name: 'Condição e resultado' })).toBeVisible();
    await expect(page.locator('.site-topbar__nav').getByRole('link', { name: 'TUTORIAIS', exact: true })).toHaveClass(
        /site-topbar__link--ativo/
    );
    await expect(page.locator('.site-tutorial-cabecalho__tags')).toContainText('MACRO');
    await expect(page.locator('.site-tutorial-cabecalho__tags')).toContainText('LÓGICA');
    await expect(page.locator('.site-tutorial-cabecalho__tags')).toContainText('ABA VISUAL');
    await expect
        .poll(async () =>
            page
                .locator('.site-tutorial-cabecalho__voltar')
                .evaluate(element => Math.round(element.getBoundingClientRect().height))
        )
        .toBe(36);

    const toc = page.locator('.site-tutorial-indice');
    await expect(toc).toBeVisible();
    await expect(toc).toContainText('NESTE TUTORIAL');
    const tocLinks = toc.locator('.site-tutorial-indice__link');
    await expect(tocLinks).toHaveCount(6);
    await expect(tocLinks.nth(0)).toContainText('O QUE VOCÊ VAI MONTAR');
    await expect(tocLinks.nth(0)).toHaveClass(/site-tutorial-indice__link--ativo/);

    await tocLinks.nth(2).click();
    await expect(page).toHaveURL(/#secao-3$/);
    await expect(tocLinks.nth(2)).toHaveClass(/site-tutorial-indice__link--ativo/);
    await expect
        .poll(async () =>
            page.evaluate(() => Math.round(document.getElementById('secao-3')?.getBoundingClientRect().top ?? 9999))
        )
        .toBeLessThan(200);

    await page.evaluate(() => document.getElementById('secao-2')?.scrollIntoView());
    await expect(tocLinks.nth(1)).toHaveClass(/site-tutorial-indice__link--ativo/);
    await expect(tocLinks.nth(2)).not.toHaveClass(/site-tutorial-indice__link--ativo/);

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(tocLinks.nth(5)).toHaveClass(/site-tutorial-indice__link--ativo/);
    await expect(tocLinks.nth(5)).toHaveAttribute('aria-current', 'location');
    await expect(tocLinks.nth(4)).not.toHaveClass(/site-tutorial-indice__link--ativo/);

    const examplePanel = page.locator('.site-tutorial-exemplo');
    await expect(examplePanel).toBeVisible();
    await expect(examplePanel).toContainText('O BOTÃO VAI FAZER');
    await expect
        .poll(async () =>
            examplePanel
                .getByRole('button', { name: 'TESTAR', exact: true })
                .evaluate(element => Math.round(element.getBoundingClientRect().height))
        )
        .toBe(40);
    await examplePanel.getByRole('button', { name: 'TESTAR', exact: true }).click();
    const testResult = examplePanel.locator('.site-macro-receita__teste');
    await expect(testResult).toBeVisible({ timeout: 10_000 });
    await expect(testResult).toHaveText(/Resultado: \d+/);
    await expect(examplePanel.locator('.site-macro-receita__teste-mensagem')).toHaveText(/Dano (crítico|leve)[.!]/);
    await expect(examplePanel.getByRole('button', { name: 'TESTAR', exact: true })).toBeVisible();

    await page.locator('.site-tutorial-navegacao__link--proximo').click();
    await expect(page).toHaveURL(/\/tutoriais\/macro-na-ficha$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Macro na ficha' })).toBeVisible();
    await expect(page.locator('.site-tutorial-indice')).toContainText('EXECUTE NO EDITOR OU EM LEITURA');
    await expect(page).toHaveTitle('Macro na ficha - Tutoriais - Kami');
    const origin = new URL(page.url()).origin;
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
        'content',
        'Macro na ficha - Tutoriais - Kami'
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
        'content',
        `${origin}/og/tutoriais/macro-na-ficha.png`
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${origin}/tutoriais/macro-na-ficha`);
});

test('tutoriais: link anterior, voltar aos tutoriais e slug inexistente', async ({ page }) => {
    const response = await page.goto('/tutoriais/macro-na-ficha');

    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: 'Macro na ficha' })).toBeVisible();
    await expect(page.locator('.site-tutorial-navegacao__link--proximo')).toContainText(
        '09 · Ações de atributo no macro'
    );
    await page.locator('.site-tutorial-navegacao__link--proximo').click();
    await expect(page).toHaveURL(/\/tutoriais\/acoes-de-atributo-no-macro$/);
    await page.locator('.site-tutorial-cabecalho__voltar').click();
    await expect(page).toHaveURL(/\/tutoriais$/);
    await expect(page.getByRole('heading', { level: 1, name: 'TUTORIAIS.' })).toBeVisible();

    const missing = await page.goto('/tutoriais/nao-existe');
    expect(missing?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1, name: 'ROTA NÃO ENCONTRADA' })).toBeVisible();
});

test('tutoriais: guia de código JSON mostra exemplos em blocos de código focáveis', async ({ page }) => {
    const response = await page.goto('/tutoriais/codigo-json-do-botao');

    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: 'Código JSON do botão' })).toBeVisible();
    const tags = page.locator('.site-tutorial-cabecalho__tags');
    await expect(tags).toContainText('MACRO');
    await expect(tags).toContainText('CÓDIGO JSON');
    const blocks = page.locator('.site-tutorial-codigo-bloco');
    expect(await blocks.count()).toBeGreaterThanOrEqual(4);
    await expect(blocks.first().locator('pre')).toHaveAttribute('tabindex', '0');
    await expect(blocks.first()).toContainText('"formula": "2d6+4"');

    await page.setViewportSize({ width: 360, height: 800 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow).toBe(false);
});

test('tutoriais: preview de link expõe Open Graph, imagem própria e Twitter card', async ({
    page,
    request,
    baseURL
}) => {
    const origin = new URL(baseURL!).origin;

    const indexResponse = await page.goto('/tutoriais');

    expect(indexResponse?.status()).toBe(200);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Tutoriais - Kami');
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', `${origin}/tutoriais`);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `${origin}/og/tutoriais.png`);
    await expect(page.locator('meta[property="og:image:type"]')).toHaveAttribute('content', 'image/png');
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', `${origin}/og/tutoriais.png`);
    expect((await request.get(`${origin}/og/tutoriais.png`)).status()).toBe(200);

    const articleResponse = await page.goto('/tutoriais/seu-primeiro-macro');
    const articleImage = `${origin}/og/tutoriais/seu-primeiro-macro.png`;

    expect(articleResponse?.status()).toBe(200);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
        'content',
        'Seu primeiro macro - Tutoriais - Kami'
    );
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', /Crie um macro avulso/);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
        'content',
        `${origin}/tutoriais/seu-primeiro-macro`
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', articleImage);
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute(
        'content',
        'Tutorial "Seu primeiro macro" - Kami'
    );
    await expect(page.locator('meta[property="og:image:type"]')).toHaveAttribute('content', 'image/png');
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute(
        'content',
        'Seu primeiro macro - Tutoriais - Kami'
    );
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', articleImage);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        `${origin}/tutoriais/seu-primeiro-macro`
    );
    expect((await request.get(articleImage)).status()).toBe(200);
});

test('tutoriais: cadastro aponta para o tutorial da conta', async ({ page }) => {
    await page.goto('/cadastrar');

    const link = page.locator('a.site-tutorial-link[href="/tutoriais/sua-conta"]');

    await expect(link).toBeVisible();
    await expect(link).toContainText('VEJA COMO FUNCIONA SUA CONTA');
});

test.describe('links contextuais de tutoriais nas páginas do painel', () => {
    test.use({ storageState: 'tests/e2e/.auth/sheets.json' });

    test('cada página aponta para o tutorial relevante', async ({ page }) => {
        test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

        const cases: Array<[string, string]> = [
            ['/painel', '/tutoriais/sua-conta'],
            ['/fichas', '/tutoriais/monte-uma-ficha'],
            ['/ao-vivo', '/tutoriais/fichas-ao-vivo'],
            ['/configuracoes', '/tutoriais/configuracoes-e-privacidade'],
            ['/configuracoes', '/tutoriais/vincular-discord'],
            ['/macros', '/tutoriais/seu-primeiro-macro']
        ];

        for (const [route, href] of cases) {
            await page.goto(route);
            await expect(page.locator(`a[href="${href}"]`).first(), `${route} -> ${href}`).toBeVisible();
        }
    });
});

test.describe('header público em duas faixas', () => {
    test.use({ storageState: 'tests/e2e/.auth/sheets.json' });

    test('autenticado mantém nav e ações visíveis sem quebra', async ({ page }) => {
        test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

        for (const width of [1280, 900, 600, 561]) {
            await page.setViewportSize({ width, height: 800 });
            await page.goto('/tutoriais');

            await expect(page.locator('.site-topbar--com-nav')).toBeVisible();
            await expect(page.locator('.site-topbar__nav .site-topbar__link')).toHaveCount(7);
            const actionButtons = page.locator('.site-topbar .kami-topbar__actions .kami-btn');
            await expect(actionButtons).toHaveCount(5);
            const actionLabels =
                width <= 720
                    ? ['ADICIONAR', 'SUPORTE', 'REPORTAR', 'PAINEL', 'SAIR']
                    : ['ADICIONAR O KAMI', 'SUPORTE', 'REPORTAR PROBLEMA', 'PAINEL', 'SAIR'];

            for (const [index, label] of actionLabels.entries()) {
                await expect(actionButtons.nth(index)).toBeVisible();
                await expect(actionButtons.nth(index)).toContainText(label);
            }

            await expect(actionButtons.filter({ hasText: 'PAINEL' })).toHaveAttribute('href', '/painel');
            await expect(actionButtons.filter({ hasText: 'SAIR' })).toHaveClass(/kami-btn--danger/);
            await expect(actionButtons.filter({ hasText: 'SAIR' })).toHaveAttribute('href', '/sair');

            const layout = await page.evaluate(() => {
                const box = (selector: string) => {
                    const element = document.querySelector(selector);
                    return element ? element.getBoundingClientRect().toJSON() : null;
                };
                const brand = box('.site-topbar .kami-topbar__brand');
                const actions = box('.site-topbar .kami-topbar__actions');
                const nav = box('.site-topbar__nav');
                const header = box('.site-topbar');

                return {
                    brand,
                    actions,
                    nav,
                    header,
                    overflow: document.documentElement.scrollWidth > window.innerWidth
                };
            });

            expect(layout.brand).not.toBeNull();
            expect(layout.actions).not.toBeNull();
            expect(layout.nav).not.toBeNull();
            expect(layout.header).not.toBeNull();

            if (!layout.brand || !layout.actions || !layout.nav || !layout.header) {
                continue;
            }

            expect(layout.actions.top).toBeLessThan(layout.brand.bottom);
            expect(layout.actions.top + layout.actions.height).toBeGreaterThan(layout.brand.top);
            expect(layout.actions.height).toBeLessThan(60);
            expect(layout.nav.top).toBeGreaterThanOrEqual(layout.brand.bottom - 1);
            expect(layout.nav.bottom).toBeLessThanOrEqual(layout.header.bottom + 1);
            expect(layout.header.height).toBeGreaterThanOrEqual(90);
            expect(layout.overflow).toBe(false);
        }

        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/');

        const topbar = page.locator('.site-topbar--com-nav');
        const mobileNav = topbar.locator('.site-topbar__nav');

        await expect(mobileNav).toBeVisible();
        await expect(mobileNav.locator('.site-topbar__link')).toHaveCount(7);
        await expect(mobileNav.getByRole('link', { name: 'TUTORIAIS', exact: true })).toBeVisible();
        await mobileNav.getByRole('link', { name: 'TUTORIAIS', exact: true }).click();
        await expect(page).toHaveURL(/\/tutoriais$/);
        await expect(page.getByRole('heading', { level: 1, name: 'TUTORIAIS.' })).toBeVisible();
        await expect(mobileNav.getByRole('link', { name: 'TUTORIAIS', exact: true })).toHaveAttribute(
            'aria-current',
            'page'
        );

        await expect(topbar.locator('.site-topbar__adicionar')).toBeVisible();
        await expect(topbar.locator('.site-topbar__adicionar')).toContainText('ADICIONAR');
        await expect(topbar.locator('.site-topbar__painel')).toBeVisible();
        await expect(topbar.locator('.site-topbar__painel')).toContainText('PAINEL');
        await expect(topbar.locator('.site-topbar__painel')).toHaveAttribute('href', '/painel');
        await expect(topbar.locator('.site-topbar__sair')).toBeVisible();
        await expect(topbar.locator('.site-topbar__sair')).toContainText('SAIR');
        await expect(topbar.locator('.site-topbar__sair')).toHaveAttribute('href', '/sair');
        await expect(topbar.locator('.site-topbar__sair')).toHaveClass(/kami-btn--danger/);
        await expect(topbar.locator('.site-topbar__cta')).toHaveCount(0);
        await expect(topbar.locator('.site-topbar__suporte')).toBeHidden();
        await expect(topbar.locator('.site-topbar__reportar')).toBeHidden();
        await expect(page.locator('.site-rodape__links').getByRole('link', { name: 'TUTORIAIS' })).toBeVisible();

        const mobileReport = page.locator('.site-rodape__reportar');

        await expect(mobileReport).toBeVisible();
        await expect(mobileReport.getByRole('button', { name: 'REPORTAR PROBLEMA' })).toBeVisible();

        const mobileLayout = await page.evaluate(() => {
            const box = (selector: string) => {
                const element = document.querySelector(selector);
                return element ? element.getBoundingClientRect().toJSON() : null;
            };
            const nav = document.querySelector<HTMLElement>('.site-topbar__nav');
            const tutorial = document.querySelector<HTMLElement>('.site-topbar__link[href="/tutoriais"]');
            const links = [...document.querySelectorAll<HTMLElement>('.site-topbar__link')];

            return {
                brand: box('.site-topbar .kami-topbar__brand'),
                painel: box('.site-topbar__painel'),
                sair: box('.site-topbar__sair'),
                adicionar: box('.site-topbar__adicionar'),
                nav: box('.site-topbar__nav'),
                header: box('.site-topbar'),
                tutorial: box('.site-topbar__link[href="/tutoriais"]'),
                footerReport: box('.site-rodape__reportar .kami-btn'),
                linkHeights: links.map(link => Math.round(link.getBoundingClientRect().height)),
                navScrollable: nav ? nav.scrollWidth > nav.clientWidth + 1 : false,
                navOverflowX: nav ? getComputedStyle(nav).overflowX : '',
                tutorialPosition: tutorial ? getComputedStyle(tutorial).position : '',
                overflow: document.documentElement.scrollWidth > window.innerWidth
            };
        });

        expect(mobileLayout.brand).toBeTruthy();
        expect(mobileLayout.painel).toBeTruthy();
        expect(mobileLayout.sair).toBeTruthy();
        expect(mobileLayout.adicionar).toBeTruthy();
        expect(mobileLayout.nav).toBeTruthy();
        expect(mobileLayout.header).toBeTruthy();
        expect(mobileLayout.tutorial).toBeTruthy();
        expect(mobileLayout.footerReport).toBeTruthy();
        expect(mobileLayout.overflow).toBe(false);
        expect(mobileLayout.navScrollable).toBe(true);
        expect(mobileLayout.navOverflowX).toBe('auto');
        expect(mobileLayout.tutorialPosition).toBe('sticky');
        expect(Math.min(...mobileLayout.linkHeights)).toBeGreaterThanOrEqual(44);

        if (
            mobileLayout.brand &&
            mobileLayout.painel &&
            mobileLayout.sair &&
            mobileLayout.adicionar &&
            mobileLayout.nav &&
            mobileLayout.header &&
            mobileLayout.tutorial &&
            mobileLayout.footerReport
        ) {
            expect(Math.abs(mobileLayout.brand.top - mobileLayout.painel.top)).toBeLessThan(40);
            expect(Math.abs(mobileLayout.brand.top - mobileLayout.sair.top)).toBeLessThan(40);
            expect(Math.abs(mobileLayout.brand.top - mobileLayout.adicionar.top)).toBeLessThan(40);
            expect(mobileLayout.painel.height).toBeGreaterThanOrEqual(44);
            expect(mobileLayout.sair.height).toBeGreaterThanOrEqual(44);
            expect(mobileLayout.adicionar.height).toBeGreaterThanOrEqual(44);
            expect(mobileLayout.sair.right).toBeLessThanOrEqual(390);
            expect(mobileLayout.nav.top).toBeGreaterThanOrEqual(mobileLayout.brand.bottom - 1);
            expect(mobileLayout.nav.bottom).toBeLessThanOrEqual(mobileLayout.header.bottom + 1);
            expect(mobileLayout.header.height).toBeGreaterThanOrEqual(90);
            expect(mobileLayout.header.height).toBeLessThanOrEqual(120);
            expect(mobileLayout.tutorial.left).toBeGreaterThanOrEqual(mobileLayout.nav.left);
            expect(Math.abs(mobileLayout.tutorial.right - mobileLayout.nav.right)).toBeLessThanOrEqual(1);
            expect(mobileLayout.footerReport.height).toBeGreaterThanOrEqual(44);
        }

        for (const width of [360, 320]) {
            await page.setViewportSize({ width, height: 800 });
            await page.goto('/');

            const actions = await page.evaluate(() => {
                const box = (selector: string) => {
                    const element = document.querySelector(selector);
                    return element ? element.getBoundingClientRect().toJSON() : null;
                };

                return {
                    adicionar: box('.site-topbar__adicionar'),
                    painel: box('.site-topbar__painel'),
                    sair: box('.site-topbar__sair'),
                    header: box('.site-topbar'),
                    overflow: document.documentElement.scrollWidth > window.innerWidth
                };
            });

            expect(actions.overflow, `overflow autenticado em ${width}px`).toBe(false);
            expect(actions.adicionar?.height).toBeGreaterThanOrEqual(44);
            expect(actions.painel?.height).toBeGreaterThanOrEqual(44);
            expect(actions.sair?.height).toBeGreaterThanOrEqual(44);
            expect(actions.sair?.right).toBeLessThanOrEqual(width);
            expect(actions.header?.height).toBeLessThanOrEqual(120);
        }
    });
});

test.describe('mobile', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('navbar mobile mostra os 7 links sem menu, rola na horizontal e não estoura a tela', async ({ page }) => {
        for (const width of [390, 360, 320]) {
            await page.setViewportSize({ width, height: 800 });
            await page.goto('/');

            const topbar = page.locator('.site-topbar--com-nav');
            const nav = topbar.locator('.site-topbar__nav');

            await expect(nav).toBeVisible();
            await expect(nav.locator('.site-topbar__link')).toHaveCount(7);
            await expect(nav.getByRole('link', { name: 'TUTORIAIS', exact: true })).toBeVisible();
            await expect(topbar.locator('.site-topbar__cta')).toContainText('ENTRAR');

            const metrics = await page.evaluate(() => {
                const nav = document.querySelector<HTMLElement>('.site-topbar__nav');
                const tutorial = document.querySelector<HTMLElement>('.site-topbar__link[href="/tutoriais"]');
                const links = [...document.querySelectorAll<HTMLElement>('.site-topbar__link')];

                return {
                    nav: nav?.getBoundingClientRect().toJSON() ?? null,
                    tutorial: tutorial?.getBoundingClientRect().toJSON() ?? null,
                    linkHeights: links.map(link => Math.round(link.getBoundingClientRect().height)),
                    scrollable: nav ? nav.scrollWidth > nav.clientWidth + 1 : false,
                    overflow: document.documentElement.scrollWidth > window.innerWidth + 1
                };
            });

            expect(metrics.overflow, `overflow horizontal em ${width}px`).toBe(false);
            expect(metrics.nav).toBeTruthy();
            expect(metrics.tutorial).toBeTruthy();
            expect(metrics.scrollable).toBe(true);
            expect(Math.min(...metrics.linkHeights)).toBeGreaterThanOrEqual(44);

            if (metrics.nav && metrics.tutorial) {
                expect(metrics.tutorial.left, `TUTORIAIS visível em ${width}px`).toBeGreaterThanOrEqual(0);
                expect(metrics.tutorial.right).toBeLessThanOrEqual(width);
                expect(Math.abs(metrics.tutorial.right - metrics.nav.right)).toBeLessThanOrEqual(1);
            }
        }

        await page.locator('.site-topbar__nav').getByRole('link', { name: 'TUTORIAIS', exact: true }).click();
        await expect(page).toHaveURL(/\/tutoriais$/);
        await expect(page.getByRole('heading', { level: 1, name: 'TUTORIAIS.' })).toBeVisible();
    });

    test('tutoriais: índice empilhado e índice lateral recolhível no artigo', async ({ page }) => {
        await page.goto('/tutoriais');
        await expect(page.getByRole('heading', { level: 1, name: 'TUTORIAIS.' })).toBeVisible();
        await expect(page.locator('.site-tutoriais__linha')).toHaveCount(15);
        await expect(page.locator('.site-tutoriais__abrir').first()).toBeVisible();

        await page.goto('/tutoriais/condicao-e-resultado');
        await expect(page.locator('.site-tutorial-indice')).toBeHidden();

        const backBox = await page.locator('.site-tutorial-cabecalho__voltar').boundingBox();

        expect(backBox?.height).toBeGreaterThanOrEqual(44);

        const mobileIndex = page.locator('.site-tutorial-indice-mobile');
        await expect(mobileIndex).toBeVisible();
        await mobileIndex.locator('summary').click();
        await expect(mobileIndex.locator('.site-tutorial-indice__link')).toHaveCount(6);

        const example = page.locator('.site-tutorial-exemplo');
        await example.getByRole('button', { name: 'TESTAR', exact: true }).click();
        await expect(example.locator('.site-macro-receita__teste')).toBeVisible({ timeout: 10_000 });
    });
});
