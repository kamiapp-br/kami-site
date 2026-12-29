<script lang="ts">
import { computed, type PropType } from 'vue';
import { defineNuxtComponent, useHead, useRequestURL } from '#app';
import type { MacroDetail } from '~~/shared/types/macro';
import { macroPreview } from '~~/shared/utils/link-preview';

/**
 * Renderiza apenas as tags de preview do macro público (Open Graph + Twitter
 * card + canonical), no mesmo formato da home e da ficha pública. Fica dentro
 * do ramo do visitante para que macro com senha, privado ou inexistente não
 * exponha nome do criador nem documento nos metadados.
 */
export default defineNuxtComponent({
    name: 'KamiMacroPreviewMeta',
    props: {
        macro: {
            type: Object as PropType<MacroDetail>,
            required: true
        },
        preferredId: {
            type: String as PropType<string | null>,
            default: null
        }
    },
    setup(props) {
        const siteUrl = useRequestURL().origin.replace(/\/+$/, '');
        const rawPreferredId = props.preferredId ? Number(props.preferredId) : null;
        const preferredId =
            rawPreferredId !== null && Number.isInteger(rawPreferredId) && rawPreferredId > 0 ? rawPreferredId : null;
        const preview = computed(() =>
            macroPreview({
                siteUrl,
                userId: props.macro.userId,
                name: props.macro.name,
                creatorName: props.macro.creatorName,
                preferredId
            })
        );

        useHead({
            title: computed(() => preview.value.title),
            link: computed(() => [{ rel: 'canonical', href: preview.value.canonical }]),
            meta: computed(() => preview.value.meta)
        });
    },
    render() {
        return null;
    }
});
</script>
