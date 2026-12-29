<script lang="ts">
import { defineComponent } from 'vue';
import { splitTutorialHighlight } from '~~/shared/content/tutorials/search';

export default defineComponent({
    name: 'KamiTutorialHighlight',
    props: {
        text: {
            type: String,
            required: true
        },
        query: {
            type: String,
            default: ''
        }
    },
    computed: {
        parts(): Array<{ text: string; match: boolean }> {
            return splitTutorialHighlight(this.text, this.query);
        }
    }
});
</script>

<template>
    <span>
        <template
            v-for="(part, index) in parts"
            :key="index"
        >
            <mark
                v-if="part.match"
                class="site-tutoriais__destaque"
                >{{ part.text }}</mark
            >
            <template v-else>{{ part.text }}</template>
        </template>
    </span>
</template>
