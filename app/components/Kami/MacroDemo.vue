<script lang="ts">
import { defineComponent, type PropType } from 'vue';
import type { LandingContent } from '~~/shared/content/landing/pt-br';

type MacroDemoData = LandingContent['macros']['demo'];

export default defineComponent({
    name: 'KamiMacroDemo',
    props: {
        data: {
            type: Object as PropType<MacroDemoData>,
            required: true
        }
    }
});
</script>

<template>
    <aside
        class="site-macro-demo"
        aria-label="Exemplo ilustrativo de macro"
    >
        <div class="site-macro-demo__topo">
            <span class="site-macro-demo__selo">{{ data.label }}</span>
            <span class="site-macro-demo__estado">{{ data.status }}</span>
        </div>

        <div class="site-macro-demo__cabecalho">
            <p class="site-macro-demo__rotulo">MACRO</p>
            <h3 class="site-macro-demo__titulo">{{ data.name }}</h3>
            <p class="site-macro-demo__resumo">{{ data.summary }}</p>
        </div>

        <ul class="site-macro-demo__botoes">
            <li
                v-for="button in data.buttons"
                :key="button.name"
                class="site-macro-demo__botao"
            >
                <span class="site-macro-demo__botao-info">
                    <span class="site-macro-demo__botao-tag">{{ button.tag }}</span>
                    <span class="site-macro-demo__botao-nome">{{ button.name }}</span>
                </span>
                <span class="site-macro-demo__botao-detalhe">{{ button.detail }}</span>
            </li>
        </ul>

        <div class="site-macro-demo__resultado">
            <span class="site-macro-demo__resultado-rotulo">{{ data.result.label }}</span>
            <span class="site-macro-demo__resultado-valor">{{ data.result.value }}</span>
            <span class="site-macro-demo__resultado-detalhe">{{ data.result.detail }}</span>
        </div>

        <p class="site-macro-demo__rodape">{{ data.footer }}</p>
    </aside>
</template>
