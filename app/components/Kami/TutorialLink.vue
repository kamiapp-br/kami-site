<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
    name: 'KamiTutorialLink',
    props: {
        to: {
            type: String,
            required: true
        },
        label: {
            type: String,
            default: 'VEJA O TUTORIAL'
        },
        /** Abre o tutorial em nova aba; usado dentro de overlays com rascunho. */
        newTab: {
            type: Boolean,
            default: false
        }
    }
});
</script>

<template>
    <NuxtLink
        class="site-tutorial-link"
        :to="to"
        :target="newTab ? '_blank' : undefined"
        :rel="newTab ? 'noopener noreferrer' : undefined"
    >
        {{ label }}
        <span
            v-if="newTab"
            class="kami-sr-only"
        >
            (abre em nova aba)
        </span>
    </NuxtLink>
</template>
