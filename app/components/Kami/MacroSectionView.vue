<script lang="ts">
import { defineComponent, type PropType } from 'vue';
import { canonicalButtonJson, countMacroBlocks, macroButtonMode } from '~~/shared/macros/program';
import type { MacroButton, MacroDocument } from '~~/shared/types/macro';
import { notify } from '~/utils/notify';
import KamiMacroCodeModal from './MacroCodeModal.vue';

export default defineComponent({
    name: 'KamiMacroSectionView',
    components: {
        KamiMacroCodeModal
    },
    props: {
        macroName: {
            type: String,
            required: true
        },
        document: {
            type: Object as PropType<MacroDocument>,
            required: true
        },
        missing: {
            type: Boolean,
            default: false
        },
        isProtected: {
            type: Boolean,
            default: false
        },
        canExecute: {
            type: Boolean,
            default: true
        },
        disabledReason: {
            type: String,
            default: ''
        },
        showHeader: {
            type: Boolean,
            default: true
        },
        executingButtonId: {
            type: String as PropType<string | null>,
            default: null
        }
    },
    emits: ['execute', 'cancel-execute', 'open-code', 'copy'],
    data() {
        return {
            codeButton: null as MacroButton | null,
            codeOpen: false
        };
    },
    computed: {
        buttons(): MacroButton[] {
            return this.document?.buttons ?? [];
        }
    },
    methods: {
        modeLabel(button: MacroButton): string {
            return macroButtonMode(button) === 'formula' ? 'FÓRMULA' : 'BLOCOS';
        },
        modeClass(button: MacroButton): string {
            return macroButtonMode(button) === 'formula'
                ? 'site-macro-modo site-macro-modo--formula'
                : 'site-macro-modo site-macro-modo--blocos';
        },
        preview(button: MacroButton): string {
            if (button.formula) {
                return button.formula;
            }

            const count = countMacroBlocks(button.blocks);

            return count === 1 ? '1 instrução' : `${count} instruções`;
        },
        openCode(button: MacroButton): void {
            this.codeButton = button;
            this.codeOpen = true;
            this.$emit('open-code', button);
        },
        async copyButton(button: MacroButton): Promise<void> {
            const text = canonicalButtonJson(button);

            try {
                await navigator.clipboard.writeText(text);
                notify.success('CÓDIGO COPIADO.');
                this.$emit('copy', button);
            } catch {
                const textarea = document.createElement('textarea');
                textarea.value = text;
                document.body.appendChild(textarea);
                textarea.select();

                try {
                    document.execCommand('copy');
                    notify.success('CÓDIGO COPIADO.');
                    this.$emit('copy', button);
                } catch {
                    notify.error('Não foi possível copiar o código.');
                } finally {
                    textarea.remove();
                }
            }
        },
        executeButton(button: MacroButton): void {
            if (this.executingButtonId === button.id) {
                this.$emit('cancel-execute', button);
                return;
            }

            if (!this.canExecute) {
                notify.warning(this.disabledReason || 'Você não pode executar este botão agora.');
                return;
            }

            this.$emit('execute', button);
        }
    }
});
</script>

<template>
    <section
        class="site-macro-secao"
        :aria-label="`Macro ${macroName}`"
    >
        <header
            v-if="showHeader"
            class="site-macro-secao__topo"
        >
            <div>
                <p class="site-eyebrow">MACRO</p>
                <h2 class="site-macro-secao__nome">{{ macroName }}</h2>
            </div>
            <KamiChip
                v-if="isProtected"
                status="warn"
            >
                INDISPONÍVEL
            </KamiChip>
            <KamiChip
                v-else
                status="dim"
                >{{ buttons.length }} {{ buttons.length === 1 ? 'BOTÃO' : 'BOTÕES' }}</KamiChip
            >
        </header>

        <div
            v-if="missing"
            class="site-macro-aviso site-macro-aviso--vermelho"
            role="alert"
        >
            <p class="site-macro-aviso__titulo">MACRO NÃO EXISTE MAIS</p>
            <p>Este macro foi excluído. Os botões abaixo não estão disponíveis.</p>
        </div>

        <div
            v-else-if="isProtected"
            class="site-macro-aviso site-macro-aviso--amarelo"
            role="status"
        >
            <p class="site-macro-aviso__titulo">MACRO INDISPONÍVEL</p>
            <p>Este macro é privado ou tem senha e não está disponível nesta ficha pública.</p>
        </div>

        <KamiEmptyState
            v-else-if="!buttons.length"
            title="NENHUM BOTÃO AINDA"
            description="Este macro ainda não tem botões."
        />

        <ul
            v-else
            class="site-macro-botoes"
        >
            <li
                v-for="button in buttons"
                :key="button.id"
                class="site-macro-botao"
            >
                <div class="site-macro-botao__info">
                    <div class="site-macro-botao__titulo-linha">
                        <h3 class="site-macro-botao__nome">{{ button.name }}</h3>
                        <span :class="modeClass(button)">{{ modeLabel(button) }}</span>
                    </div>
                    <p class="site-macro-botao__preview">{{ preview(button) }}</p>
                    <p
                        v-if="!canExecute && disabledReason"
                        class="site-macro-botao__motivo"
                    >
                        <KamiIcon
                            name="alert"
                            :size="14"
                        />
                        {{ disabledReason }}
                    </p>
                </div>
                <div class="site-macro-botao__acoes">
                    <KamiButton
                        v-if="executingButtonId === button.id"
                        size="sm"
                        variant="danger"
                        class="site-macro-botao__cancelar"
                        @click.stop="$emit('cancel-execute', button)"
                    >
                        <span
                            class="kami-spinner"
                            aria-hidden="true"
                        ></span>
                        CANCELAR EXECUÇÃO
                    </KamiButton>
                    <KamiButton
                        v-else
                        size="sm"
                        variant="primary"
                        :disabled="!canExecute || missing"
                        :title="!canExecute ? disabledReason : undefined"
                        @click="executeButton(button)"
                    >
                        EXECUTAR
                    </KamiButton>
                    <KamiButton
                        size="sm"
                        :disabled="missing"
                        @click="openCode(button)"
                    >
                        CÓDIGO
                    </KamiButton>
                    <KamiButton
                        size="sm"
                        :disabled="missing"
                        @click="copyButton(button)"
                    >
                        COPIAR
                    </KamiButton>
                </div>
            </li>
        </ul>

        <KamiMacroCodeModal
            v-if="!isProtected && !missing"
            v-model:open="codeOpen"
            :button="codeButton"
            :macro-name="macroName"
        />
    </section>
</template>
