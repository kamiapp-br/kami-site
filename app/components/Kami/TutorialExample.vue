<script lang="ts">
import { defineComponent, type PropType } from 'vue';
import type { TutorialExample } from '~~/shared/content/tutorials/types';
import { runMacroExecution, type MacroExecutionHandle } from '~/utils/macro-execution';

export default defineComponent({
    name: 'KamiTutorialExample',
    props: {
        example: {
            type: Object as PropType<TutorialExample>,
            required: true
        }
    },
    data() {
        return {
            testing: false,
            testMessage: '',
            testIsError: false,
            testMessages: [] as string[],
            testHandle: null as MacroExecutionHandle | null,
            isDisposed: false
        };
    },
    beforeUnmount() {
        this.isDisposed = true;
        this.testHandle?.cancel();
        this.testHandle = null;
    },
    methods: {
        async testar(): Promise<void> {
            if (this.testing) {
                this.testHandle?.cancel();
                return;
            }

            this.testing = true;
            this.testIsError = false;
            this.testMessages = [];
            this.testMessage = 'Testando...';

            const handle = runMacroExecution({ button: this.example.button, sheet: null });

            this.testHandle = handle;
            const outcome = await handle.promise;

            if (this.isDisposed) {
                return;
            }

            this.testHandle = null;
            this.testing = false;
            this.testMessages = (outcome.result?.trace ?? [])
                .filter(entry => entry.kind === 'say' && entry.text.trim())
                .map(entry => entry.text.trim());

            if (outcome.status === 'ok') {
                const result = outcome.result;
                const text =
                    result?.resultText || (result?.resultValue !== undefined ? String(result.resultValue) : '');

                this.testMessage = text ? `Resultado: ${text}` : 'Resultado: concluído.';
                this.testIsError = false;
                return;
            }

            if (outcome.status === 'cancelled') {
                this.testMessage = 'Teste cancelado.';
            } else if (outcome.status === 'timeout') {
                this.testMessage = 'Tempo limite de execução excedido.';
            } else {
                this.testMessage = outcome.error ?? 'Não foi possível executar o macro.';
            }

            this.testIsError = true;
        }
    }
});
</script>

<template>
    <div class="site-tutorial-exemplo">
        <ol
            class="site-tutorial-receita"
            aria-label="Receita do botão"
        >
            <li class="site-tutorial-receita__instrucao">
                <span
                    class="site-tutorial-receita__numero"
                    aria-hidden="true"
                    >1</span
                >
                <span class="site-tutorial-receita__titulo">Guardar a rolagem como</span>
                <span class="site-tutorial-receita__chip site-tutorial-receita__chip--variavel">{{
                    example.recipe.variableName
                }}</span>
                <span
                    class="site-tutorial-receita__operador"
                    aria-hidden="true"
                    >=</span
                >
                <span class="site-tutorial-receita__chip site-tutorial-receita__chip--dados">{{
                    example.recipe.formula
                }}</span>
            </li>
            <li class="site-tutorial-receita__instrucao site-tutorial-receita__instrucao--condicao">
                <div class="site-tutorial-receita__cabecalho">
                    <span
                        class="site-tutorial-receita__numero site-tutorial-receita__numero--logica"
                        aria-hidden="true"
                        >2</span
                    >
                    <span class="site-tutorial-receita__titulo">{{ example.recipe.conditionTitle }}</span>
                    <span class="site-tutorial-receita__chip site-tutorial-receita__chip--variavel">{{
                        example.recipe.variableName
                    }}</span>
                    <span class="site-tutorial-receita__titulo">{{ example.recipe.compareLabel }}</span>
                    <span class="site-tutorial-receita__chip site-tutorial-receita__chip--dados">{{
                        example.recipe.threshold
                    }}</span>
                </div>
                <div class="site-tutorial-receita__faixas">
                    <div class="site-tutorial-receita__faixa site-tutorial-receita__faixa--se">
                        <p class="site-tutorial-receita__faixa-rotulo">SE</p>
                        <div class="site-tutorial-receita__sub-bloco">
                            <span class="site-tutorial-receita__sub-rotulo">MOSTRAR</span>
                            <p class="site-tutorial-receita__sub-texto">{{ example.recipe.thenMessage }}</p>
                        </div>
                    </div>
                    <div class="site-tutorial-receita__faixa site-tutorial-receita__faixa--senao">
                        <p class="site-tutorial-receita__faixa-rotulo">SENÃO</p>
                        <div class="site-tutorial-receita__sub-bloco">
                            <span class="site-tutorial-receita__sub-rotulo">MOSTRAR</span>
                            <p class="site-tutorial-receita__sub-texto">{{ example.recipe.elseMessage }}</p>
                        </div>
                    </div>
                </div>
            </li>
            <li class="site-tutorial-receita__instrucao">
                <span
                    class="site-tutorial-receita__numero site-tutorial-receita__numero--resultado"
                    aria-hidden="true"
                    >3</span
                >
                <span class="site-tutorial-receita__titulo">{{ example.recipe.resultPrefix }}</span>
                <span class="site-tutorial-receita__chip site-tutorial-receita__chip--variavel">{{
                    example.recipe.resultVariable
                }}</span>
            </li>
        </ol>

        <aside
            class="site-macro-receita__resumo site-tutorial-exemplo__resumo"
            aria-label="Resumo do botão"
        >
            <h3 class="site-macro-receita__resumo-titulo">{{ example.summaryTitle }}</h3>
            <p class="site-macro-receita__resumo-texto">{{ example.summary }}</p>
            <KamiButton
                variant="primary"
                class="site-macro-receita__testar"
                @click="testar"
            >
                {{ testing ? 'PARAR TESTE' : 'TESTAR' }}
            </KamiButton>
            <p
                v-if="testMessage"
                role="status"
                class="site-macro-receita__teste"
                :class="{ 'site-macro-receita__teste--erro': testIsError }"
            >
                {{ testMessage }}
            </p>
            <div
                v-if="testMessages.length"
                class="site-macro-receita__teste-mensagens"
            >
                <p
                    v-for="(message, messageIndex) in testMessages"
                    :key="messageIndex"
                    class="site-macro-receita__teste-mensagem"
                >
                    {{ messageIndex + 1 }}. {{ message }}
                </p>
            </div>
        </aside>
    </div>
</template>
