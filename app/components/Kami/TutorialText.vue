<script lang="ts">
import { defineComponent } from 'vue';
import { parseTutorialInline, type TutorialInlineToken } from '~~/shared/content/tutorials/inline';

export default defineComponent({
    name: 'KamiTutorialText',
    props: {
        text: {
            type: String,
            required: true
        }
    },
    computed: {
        tokens(): TutorialInlineToken[] {
            return parseTutorialInline(this.text);
        }
    }
});
</script>

<template>
    <span>
        <template
            v-for="(token, index) in tokens"
            :key="index"
        >
            <strong v-if="token.type === 'strong'">{{ token.text }}</strong>
            <code
                v-else-if="token.type === 'code'"
                class="site-tutorial-codigo"
                >{{ token.text }}</code
            >
            <template v-else>{{ token.text }}</template>
        </template>
    </span>
</template>
