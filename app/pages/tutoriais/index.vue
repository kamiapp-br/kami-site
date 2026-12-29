<script lang="ts">
import { defineNuxtComponent, useHead, useRequestURL } from '#app';
import { tutorialsPtBr } from '~~/shared/content/tutorials/pt-br';
import { TUTORIALS_INDEX_DESCRIPTION, tutorialsIndexPreview } from '~~/shared/utils/link-preview';
import {
    searchTutorials,
    type TutorialMatchField,
    type TutorialSearchResult
} from '~~/shared/content/tutorials/search';
import type { Tutorial } from '~~/shared/content/tutorials/types';
import KamiTutorialHighlight from '~/components/Kami/TutorialHighlight.vue';

interface TutorialDisplayItem {
    tutorial: Tutorial;
    matchField: TutorialMatchField | null;
    snippet: string;
}

export default defineNuxtComponent({
    name: 'TutorialsPage',
    components: {
        KamiTutorialHighlight
    },
    setup() {
        const siteUrl = useRequestURL().origin.replace(/\/+$/, '');
        const preview = tutorialsIndexPreview(siteUrl);

        useHead({
            title: preview.title,
            link: [{ rel: 'canonical', href: preview.canonical }],
            meta: [
                { name: 'description', content: TUTORIALS_INDEX_DESCRIPTION },
                { name: 'robots', content: 'index, follow' },
                ...preview.meta
            ]
        });
    },
    data() {
        return {
            tutorials: tutorialsPtBr,
            query: ''
        };
    },
    computed: {
        isSearching(): boolean {
            return this.query.trim().length > 0;
        },
        searchResult(): TutorialSearchResult {
            return searchTutorials(this.tutorials, this.query);
        },
        visibleItems(): TutorialDisplayItem[] {
            if (!this.isSearching) {
                return this.tutorials.map(tutorial => ({
                    tutorial,
                    matchField: null,
                    snippet: tutorial.summary
                }));
            }

            return this.searchResult.items.map(item => ({
                tutorial: item.tutorial,
                matchField: item.matchField,
                snippet: item.matchField === 'content' ? item.snippet : item.tutorial.summary
            }));
        },
        headerLabel(): string {
            return this.isSearching ? 'RESULTADOS' : 'TUTORIAIS DISPONÍVEIS';
        },
        headerCode(): string {
            if (!this.isSearching) {
                return `${this.pad(this.tutorials.length)} ARTIGOS`;
            }

            return this.pad(this.searchResult.counts.total);
        },
        metaLine(): string {
            const counts = this.searchResult.counts;
            const parts = [`${this.pad(counts.total)} ${counts.total === 1 ? 'RESULTADO' : 'RESULTADOS'}`];

            if (counts.title) {
                parts.push(`${this.pad(counts.title)} ${counts.title === 1 ? 'TÍTULO' : 'TÍTULOS'}`);
            }

            if (counts.tag) {
                parts.push(`${this.pad(counts.tag)} ${counts.tag === 1 ? 'TAG' : 'TAGS'}`);
            }

            if (counts.content) {
                parts.push(`${this.pad(counts.content)} ${counts.content === 1 ? 'CONTEÚDO' : 'CONTEÚDOS'}`);
            }

            return parts.join(' · ');
        }
    },
    methods: {
        pad(value: number): string {
            return String(value).padStart(2, '0');
        },
        tutorialHref(tutorial: Tutorial): string {
            return `/tutoriais/${encodeURIComponent(tutorial.slug)}`;
        },
        tutorialNumber(tutorial: Tutorial): string {
            const index = this.tutorials.findIndex(item => item.slug === tutorial.slug);

            return this.pad(index + 1);
        },
        matchLabel(field: TutorialMatchField): string {
            if (field === 'title') {
                return 'TÍTULO';
            }

            if (field === 'tag') {
                return 'TAG';
            }

            return 'CONTEÚDO';
        },
        clearSearch(): void {
            this.query = '';
            this.$nextTick(() => {
                const input = this.$refs.searchInput as HTMLInputElement | undefined;
                input?.focus();
            });
        }
    }
});
</script>

<template>
    <div class="site-container">
        <div class="site-tutoriais">
            <header class="site-tutoriais__hero">
                <p class="site-eyebrow">GUIAS DO KAMI</p>
                <h1 class="site-tutoriais__titulo">TUTORIAIS.</h1>
                <p class="site-prosa site-tutoriais__descricao">
                    Aprenda a usar o Kami: conta, fichas, macros, Discord e suporte.
                </p>
            </header>

            <KamiPanel
                :label="headerLabel"
                :code="headerCode"
                flush
            >
                <form
                    class="site-tutoriais__busca"
                    role="search"
                    @submit.prevent
                >
                    <label
                        class="kami-sr-only"
                        for="tutoriais-busca"
                    >
                        Buscar tutoriais
                    </label>
                    <div class="site-tutoriais__campo-wrap">
                        <input
                            id="tutoriais-busca"
                            ref="searchInput"
                            v-model="query"
                            class="kami-input site-tutoriais__campo"
                            type="search"
                            placeholder="BUSCAR POR TÍTULO, TAG OU CONTEÚDO"
                            autocomplete="off"
                            aria-describedby="tutoriais-busca-dica"
                            @keydown.esc="clearSearch"
                        />
                        <button
                            v-if="query"
                            type="button"
                            class="site-tutoriais__limpar"
                            aria-label="Limpar busca"
                            @click="clearSearch"
                        >
                            <KamiIcon
                                name="x"
                                :size="14"
                            />
                        </button>
                    </div>
                    <p
                        id="tutoriais-busca-dica"
                        class="site-tutoriais__dica"
                    >
                        BUSCA EM TÍTULOS, TAGS E CONTEÚDO COMPLETO.
                    </p>
                    <p
                        v-if="isSearching && searchResult.counts.total > 0"
                        class="site-tutoriais__meta"
                        role="status"
                    >
                        {{ metaLine }}
                    </p>
                </form>

                <ul
                    v-if="visibleItems.length"
                    class="site-tutoriais__lista"
                >
                    <li
                        v-for="item in visibleItems"
                        :key="item.tutorial.slug"
                        class="site-tutoriais__linha"
                    >
                        <NuxtLink
                            class="site-tutoriais__link"
                            :to="tutorialHref(item.tutorial)"
                        >
                            <span class="site-tutoriais__indice">{{ tutorialNumber(item.tutorial) }}</span>
                            <span class="site-tutoriais__principal">
                                <h2 class="site-tutoriais__nome">
                                    <KamiTutorialHighlight
                                        :text="item.tutorial.title"
                                        :query="query"
                                    />
                                </h2>
                                <span class="site-tutoriais__resumo">
                                    <KamiTutorialHighlight
                                        :text="item.snippet"
                                        :query="item.matchField === 'content' ? query : ''"
                                    />
                                </span>
                                <span class="site-tutoriais__tags">
                                    <span
                                        v-for="tag in item.tutorial.tags"
                                        :key="tag"
                                        class="kami-tag"
                                    >
                                        {{ tag }}
                                    </span>
                                </span>
                            </span>
                            <span class="site-tutoriais__lado">
                                <span
                                    v-if="item.matchField"
                                    class="kami-tag kami-tag--accent site-tutoriais__selo"
                                >
                                    {{ matchLabel(item.matchField) }}
                                </span>
                                <span class="site-tutoriais__abrir">ABRIR</span>
                            </span>
                        </NuxtLink>
                    </li>
                </ul>

                <div
                    v-else
                    class="site-tutoriais__vazio"
                >
                    <KamiEmptyState
                        title="NENHUM TUTORIAL ENCONTRADO"
                        description="Tente outro termo ou busque por ficha, macro, JSON ou Discord."
                    >
                        <template #action>
                            <KamiButton @click="clearSearch">LIMPAR BUSCA</KamiButton>
                        </template>
                    </KamiEmptyState>
                </div>
            </KamiPanel>
        </div>
    </div>
</template>
