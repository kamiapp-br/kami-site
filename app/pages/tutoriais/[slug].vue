<script lang="ts">
import { createError, defineNuxtComponent, useRoute } from '#app';
import { tutorialsPtBr } from '~~/shared/content/tutorials/pt-br';
import type { Tutorial } from '~~/shared/content/tutorials/types';

export default defineNuxtComponent({
    name: 'TutorialPage',
    data() {
        return {
            tutorial: null as Tutorial | null,
            tutorialIndex: 0,
            tutorialTotal: tutorialsPtBr.length,
            previousTutorial: null as Tutorial | null,
            nextTutorial: null as Tutorial | null
        };
    },
    async asyncData() {
        const route = useRoute();
        const rawSlug = Array.isArray(route.params.slug) ? route.params.slug[0] : route.params.slug;
        let slug = String(rawSlug ?? '');

        try {
            slug = decodeURIComponent(slug);
        } catch {
            slug = String(rawSlug ?? '');
        }

        const tutorialIndex = tutorialsPtBr.findIndex(tutorial => tutorial.slug === slug);

        if (tutorialIndex === -1) {
            throw createError({ statusCode: 404, statusMessage: 'Tutorial não encontrado' });
        }

        return {
            tutorial: tutorialsPtBr[tutorialIndex],
            tutorialIndex,
            tutorialTotal: tutorialsPtBr.length,
            previousTutorial: tutorialIndex > 0 ? tutorialsPtBr[tutorialIndex - 1] : null,
            nextTutorial: tutorialIndex < tutorialsPtBr.length - 1 ? tutorialsPtBr[tutorialIndex + 1] : null
        };
    }
});
</script>

<template>
    <div class="site-container">
        <KamiTutorialArticle
            v-if="tutorial"
            :tutorial="tutorial"
            :index="tutorialIndex"
            :total="tutorialTotal"
            :prev="previousTutorial"
            :next="nextTutorial"
        />
    </div>
</template>
