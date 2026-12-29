<script lang="ts">
import { defineComponent, type PropType } from 'vue';

export interface TopbarLink {
    label: string;
    href: string;
}

type TopbarCtaVariant = 'default' | 'primary' | 'solid' | 'danger';

export default defineComponent({
    name: 'KamiTopbar',
    methods: {
        isLinkActive(href: string): boolean {
            // Links de âncora da landing (/#secao) não representam uma página e
            // não devem ficar ativos em todos os pontos da home.
            if (href.includes('#')) {
                return false;
            }

            if (/^https?:\/\//.test(href)) {
                return false;
            }

            const target = href.split('?')[0] ?? '';
            const path = this.$route.path;

            if (!target) {
                return false;
            }

            if (target === '/tutoriais') {
                return path === '/tutoriais' || path.startsWith('/tutoriais/');
            }

            return path === target;
        },
        handleLinkClick(href: string, event: MouseEvent): void {
            // Na própria home, / não navega: rola ao topo e remove a âncora.
            if (
                href !== '/' ||
                this.$route.path !== '/' ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey ||
                event.button !== 0
            ) {
                return;
            }

            event.preventDefault();

            if (window.location.hash) {
                window.history.replaceState(
                    window.history.state,
                    '',
                    `${window.location.pathname}${window.location.search}`
                );
            }

            const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

            window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
        }
    },
    props: {
        subtitle: {
            type: String,
            default: 'FICHAS DE RPG PERSONALIZÁVEIS'
        },
        cta: {
            type: String,
            default: 'ADICIONAR O KAMI'
        },
        shortCta: {
            type: String,
            default: 'ADICIONAR'
        },
        support: {
            type: String,
            default: 'SUPORTE'
        },
        ctaTo: {
            type: String,
            default: '/entrar'
        },
        ctaVariant: {
            type: String as PropType<TopbarCtaVariant>,
            default: 'primary'
        },
        botInvite: {
            type: String,
            default: ''
        },
        authenticated: {
            type: Boolean,
            default: false
        },
        discordUrl: {
            type: String,
            default: ''
        },
        links: {
            type: Array as PropType<TopbarLink[]>,
            default: () => []
        }
    }
});
</script>

<template>
    <header
        class="kami-topbar site-topbar"
        :class="{
            'site-topbar--com-nav': links.length > 0,
            'site-topbar--auth': authenticated
        }"
    >
        <div class="site-container kami-topbar__inner">
            <NuxtLink
                to="/"
                class="kami-topbar__brand site-marca"
            >
                <img
                    src="/marca/logo-120.webp"
                    alt=""
                    width="40"
                    height="40"
                    class="site-marca__imagem"
                    fetchpriority="high"
                />
                <span>
                    <span class="kami-topbar__title">KAMI</span>
                    <span class="kami-topbar__sub">{{ subtitle }}</span>
                </span>
            </NuxtLink>

            <div class="kami-topbar__actions">
                <div class="site-topbar__utilitarios">
                    <KamiButton
                        v-if="botInvite"
                        class="site-topbar__adicionar"
                        size="sm"
                        :href="botInvite"
                        external
                    >
                        <span class="site-topbar__label-longo">ADICIONAR O KAMI</span>
                        <span class="site-topbar__label-curto">ADICIONAR</span>
                    </KamiButton>
                    <KamiButton
                        v-if="discordUrl"
                        class="site-topbar__suporte"
                        size="sm"
                        :href="discordUrl"
                        external
                    >
                        {{ support }}
                    </KamiButton>
                    <KamiReportProblem v-if="authenticated" />
                </div>
                <template v-if="authenticated">
                    <KamiButton
                        size="sm"
                        variant="primary"
                        to="/painel"
                        class="site-topbar__painel"
                    >
                        PAINEL
                    </KamiButton>
                    <KamiButton
                        size="sm"
                        variant="danger"
                        to="/sair"
                        class="site-topbar__sair"
                    >
                        SAIR
                    </KamiButton>
                </template>
                <KamiButton
                    v-else
                    :variant="ctaVariant"
                    size="sm"
                    :to="ctaTo"
                    class="site-topbar__cta"
                >
                    <span class="site-topbar__cta-longo">{{ cta }}</span>
                    <span class="site-topbar__cta-curto">{{ shortCta }}</span>
                </KamiButton>
            </div>

            <nav
                v-if="links.length"
                class="site-topbar__nav"
                aria-label="Navegação principal"
            >
                <NuxtLink
                    v-for="link in links"
                    :key="link.href"
                    :to="link.href"
                    class="site-topbar__link"
                    :class="{ 'site-topbar__link--ativo': isLinkActive(link.href) }"
                    :aria-current="isLinkActive(link.href) ? 'page' : undefined"
                    @click="handleLinkClick(link.href, $event)"
                >
                    {{ link.label }}
                </NuxtLink>
            </nav>
        </div>
    </header>
</template>
