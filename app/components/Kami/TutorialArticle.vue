<script lang="ts">
import { defineNuxtComponent, useHead, useRequestURL } from '#app';
import { computed, type PropType } from 'vue';
import type { Tutorial } from '~~/shared/content/tutorials/types';
import { tutorialPreview } from '~~/shared/utils/link-preview';
import KamiTutorialExample from '~/components/Kami/TutorialExample.vue';
import KamiTutorialText from '~/components/Kami/TutorialText.vue';

interface SectionWithId {
    id: string;
    title: string;
    blocks: Tutorial['sections'][number]['blocks'];
}

export default defineNuxtComponent({
    name: 'KamiTutorialArticle',
    components: {
        KamiTutorialExample,
        KamiTutorialText
    },
    props: {
        tutorial: {
            type: Object as PropType<Tutorial>,
            required: true
        },
        index: {
            type: Number,
            required: true
        },
        total: {
            type: Number,
            required: true
        },
        prev: {
            type: Object as PropType<Tutorial | null>,
            default: null
        },
        next: {
            type: Object as PropType<Tutorial | null>,
            default: null
        }
    },
    setup(props) {
        const siteUrl = useRequestURL().origin.replace(/\/+$/, '');
        // A página reutiliza este componente ao navegar entre artigos; o preview
        // precisa acompanhar o tutorial atual em vez de ficar preso ao primeiro.
        const preview = computed(() =>
            tutorialPreview({
                siteUrl,
                slug: props.tutorial.slug,
                title: props.tutorial.title,
                summary: props.tutorial.summary
            })
        );

        useHead({
            title: computed(() => preview.value.title),
            link: computed(() => [{ rel: 'canonical', href: preview.value.canonical }]),
            meta: computed(() => [
                { name: 'description', content: props.tutorial.summary },
                { name: 'robots', content: 'index, follow' },
                ...preview.value.meta
            ])
        });
    },
    data() {
        return {
            activeSectionId: 'secao-1',
            scrollRaf: null as number | null
        };
    },
    computed: {
        sectionsWithIds(): SectionWithId[] {
            return this.tutorial.sections.map((section, sectionIndex) => ({
                id: `secao-${sectionIndex + 1}`,
                title: section.title,
                blocks: section.blocks
            }));
        },
        numberLabel(): string {
            return this.pad(this.index + 1);
        },
        breadcrumb(): string {
            return `TUTORIAIS / ${this.numberLabel} DE ${this.pad(this.total)}`;
        },
        readingLabel(): string {
            return `GUIA PRÁTICO · ${this.tutorial.readingMinutes} MINUTOS DE LEITURA`;
        },
        readingNote(): string {
            return `${this.tutorial.readingMinutes} MINUTOS DE LEITURA`;
        },
        previousNumber(): string {
            return this.pad(this.index);
        },
        nextNumber(): string {
            return this.pad(this.index + 2);
        }
    },
    mounted() {
        this.updateActiveFromScroll();
        window.addEventListener('scroll', this.handleScroll, { passive: true });
        window.addEventListener('resize', this.handleScroll);
    },
    beforeUnmount() {
        window.removeEventListener('scroll', this.handleScroll);
        window.removeEventListener('resize', this.handleScroll);

        if (this.scrollRaf !== null) {
            window.cancelAnimationFrame(this.scrollRaf);
            this.scrollRaf = null;
        }
    },
    methods: {
        pad(value: number): string {
            return String(value).padStart(2, '0');
        },
        tutorialHref(slug: string): string {
            return `/tutoriais/${encodeURIComponent(slug)}`;
        },
        selectSection(id: string): void {
            this.activeSectionId = id;
        },
        handleScroll(): void {
            if (this.scrollRaf !== null) {
                return;
            }

            this.scrollRaf = window.requestAnimationFrame(() => {
                this.scrollRaf = null;
                this.updateActiveFromScroll();
            });
        },
        updateActiveFromScroll(): void {
            const sections = this.sectionsWithIds;
            const firstSection = sections[0];

            if (!firstSection) {
                return;
            }

            const lastSection = sections[sections.length - 1] ?? firstSection;
            const documentElement = document.documentElement;
            const atBottom = window.innerHeight + window.scrollY >= documentElement.scrollHeight - 2;

            if (atBottom) {
                this.activeSectionId = lastSection.id;
                return;
            }

            // Linha de leitura proporcional: a seção ativa é a última cujo título
            // já passou da parte superior da viewport. O caso do fim da página
            // (seção curta que nunca alcança a linha) é coberto pelo atBottom.
            const readingLine = Math.max(120, Math.min(280, window.innerHeight * 0.3));
            let activeId = firstSection.id;

            for (const section of sections) {
                const element = document.getElementById(section.id);

                if (element && element.getBoundingClientRect().top <= readingLine) {
                    activeId = section.id;
                }
            }

            this.activeSectionId = activeId;
        }
    }
});
</script>

<template>
    <article class="site-tutorial-artigo">
        <div class="site-tutorial-artigo__layout">
            <aside
                class="site-tutorial-indice"
                aria-label="Neste tutorial"
            >
                <p class="site-tutorial-indice__titulo">NESTE TUTORIAL</p>
                <nav aria-label="Seções do tutorial">
                    <ul class="site-tutorial-indice__lista">
                        <li
                            v-for="section in sectionsWithIds"
                            :key="section.id"
                        >
                            <a
                                :href="`#${section.id}`"
                                class="site-tutorial-indice__link"
                                :class="{ 'site-tutorial-indice__link--ativo': activeSectionId === section.id }"
                                :aria-current="activeSectionId === section.id ? 'location' : undefined"
                                @click="selectSection(section.id)"
                            >
                                {{ section.title.toUpperCase() }}
                            </a>
                        </li>
                    </ul>
                </nav>
                <p class="site-tutorial-indice__nota">{{ readingNote }}</p>
            </aside>

            <div class="site-tutorial-artigo__coluna">
                <header class="site-tutorial-cabecalho">
                    <div class="site-tutorial-cabecalho__topo">
                        <p class="site-eyebrow">{{ breadcrumb }}</p>
                        <KamiButton
                            size="sm"
                            to="/tutoriais"
                            class="site-tutorial-cabecalho__voltar"
                        >
                            <KamiIcon
                                name="arrow-left"
                                :size="14"
                            />
                            <span class="site-tutorial-cabecalho__voltar-longo">VOLTAR AOS TUTORIAIS</span>
                            <span class="site-tutorial-cabecalho__voltar-curto">VOLTAR</span>
                        </KamiButton>
                    </div>
                    <ul class="site-tutorial-cabecalho__tags">
                        <li
                            v-for="tag in tutorial.tags"
                            :key="tag"
                        >
                            <span class="kami-tag">{{ tag }}</span>
                        </li>
                    </ul>
                    <h1 class="site-tutorial-cabecalho__titulo">{{ tutorial.title }}</h1>
                    <p class="site-prosa site-tutorial-cabecalho__resumo">{{ tutorial.summary }}</p>
                    <p class="site-tutorial-cabecalho__meta">{{ readingLabel }}</p>
                </header>

                <details class="site-tutorial-indice-mobile">
                    <summary>NESTE TUTORIAL</summary>
                    <nav aria-label="Seções do tutorial">
                        <ul class="site-tutorial-indice__lista">
                            <li
                                v-for="section in sectionsWithIds"
                                :key="`mobile-${section.id}`"
                            >
                                <a
                                    :href="`#${section.id}`"
                                    class="site-tutorial-indice__link"
                                    :class="{
                                        'site-tutorial-indice__link--ativo': activeSectionId === section.id
                                    }"
                                    :aria-current="activeSectionId === section.id ? 'location' : undefined"
                                    @click="selectSection(section.id)"
                                >
                                    {{ section.title.toUpperCase() }}
                                </a>
                            </li>
                        </ul>
                    </nav>
                </details>

                <div class="site-tutorial-secoes">
                    <section
                        v-for="(section, sectionIndex) in sectionsWithIds"
                        :id="section.id"
                        :key="section.id"
                        class="site-tutorial-secao"
                        :aria-labelledby="`${section.id}-titulo`"
                    >
                        <h2 :id="`${section.id}-titulo`">{{ section.title }}</h2>
                        <template
                            v-for="(block, blockIndex) in section.blocks"
                            :key="`${section.id}-${blockIndex}`"
                        >
                            <p
                                v-if="block.type === 'paragraph'"
                                class="site-tutorial-prosa"
                            >
                                <KamiTutorialText :text="block.text" />
                            </p>
                            <ol
                                v-else-if="block.type === 'steps'"
                                class="site-tutorial-passos"
                            >
                                <li
                                    v-for="(item, itemIndex) in block.items"
                                    :key="itemIndex"
                                    class="site-tutorial-passos__item"
                                >
                                    <span
                                        class="site-tutorial-passos__numero"
                                        aria-hidden="true"
                                        >{{ itemIndex + 1 }}</span
                                    >
                                    <p class="site-tutorial-passos__texto">
                                        <KamiTutorialText :text="item" />
                                    </p>
                                </li>
                            </ol>
                            <ul
                                v-else-if="block.type === 'list'"
                                class="site-tutorial-lista"
                            >
                                <li
                                    v-for="(item, itemIndex) in block.items"
                                    :key="itemIndex"
                                    class="site-tutorial-lista__item"
                                >
                                    <KamiTutorialText :text="item" />
                                </li>
                            </ul>
                            <KamiPanel
                                v-else-if="block.type === 'callout'"
                                :label="block.label"
                                :code="block.code || ''"
                                class="site-tutorial-destaque"
                            >
                                <p class="site-tutorial-destaque__texto">
                                    <KamiTutorialText :text="block.text" />
                                </p>
                            </KamiPanel>
                            <figure
                                v-else-if="block.type === 'code'"
                                class="site-tutorial-codigo-bloco"
                            >
                                <figcaption
                                    v-if="block.label"
                                    class="site-tutorial-codigo-bloco__rotulo"
                                >
                                    {{ block.label }}
                                </figcaption>
                                <pre
                                    class="site-tutorial-codigo-bloco__pre"
                                    tabindex="0"
                                    :aria-label="block.label || 'Código'"
                                ><code :class="block.language ? `language-${block.language}` : undefined">{{ block.code }}</code></pre>
                            </figure>
                            <KamiPanel
                                v-else-if="block.type === 'example'"
                                :label="block.example.label"
                                :code="block.example.code"
                            >
                                <KamiTutorialExample :example="block.example" />
                            </KamiPanel>
                        </template>
                    </section>

                    <nav
                        v-if="prev || next"
                        class="site-tutorial-navegacao"
                        aria-label="Navegação entre tutoriais"
                    >
                        <NuxtLink
                            v-if="prev"
                            :to="tutorialHref(prev.slug)"
                            class="site-tutorial-navegacao__link"
                        >
                            <span class="site-tutorial-navegacao__rotulo">
                                <KamiIcon
                                    name="arrow-left"
                                    :size="14"
                                />
                                ANTERIOR
                            </span>
                            <span class="site-tutorial-navegacao__titulo">
                                {{ previousNumber }} · {{ prev.title }}
                            </span>
                        </NuxtLink>
                        <span
                            v-else
                            aria-hidden="true"
                        ></span>
                        <NuxtLink
                            v-if="next"
                            :to="tutorialHref(next.slug)"
                            class="site-tutorial-navegacao__link site-tutorial-navegacao__link--proximo"
                        >
                            <span class="site-tutorial-navegacao__rotulo">
                                PRÓXIMO
                                <KamiIcon
                                    name="arrow-right"
                                    :size="14"
                                />
                            </span>
                            <span class="site-tutorial-navegacao__titulo"> {{ nextNumber }} · {{ next.title }} </span>
                        </NuxtLink>
                    </nav>
                </div>
            </div>
        </div>
    </article>
</template>
