<script lang="ts">
import { defineComponent, type PropType } from 'vue';
import {
    focusDialog,
    lockDialogScroll,
    rememberDialogFocus,
    restoreDialogFocus,
    trapDialogTab,
    unlockDialogScroll
} from '~/utils/dialog';
import { clearMacroHistory, readMacroHistory, type MacroHistoryEntry } from '~/utils/macro-history';

export default defineComponent({
    name: 'KamiMacroHistoryModal',
    props: {
        open: {
            type: Boolean,
            default: false
        },
        macroId: {
            type: Number as PropType<number | null>,
            default: null
        },
        macroName: {
            type: String,
            default: ''
        }
    },
    emits: ['close', 'update:open'],
    data() {
        return {
            entries: [] as MacroHistoryEntry[],
            locked: false
        };
    },
    computed: {
        counterLabel(): string {
            return this.entries.length === 1 ? '1 execução' : `${this.entries.length} execuções`;
        },
        title(): string {
            return this.macroName.trim() || 'Macro';
        }
    },
    watch: {
        open: {
            immediate: true,
            handler(isOpen: boolean): void {
                if (isOpen) {
                    this.loadEntries();
                }

                if (typeof document === 'undefined') {
                    return;
                }

                if (isOpen && !this.locked) {
                    this.locked = true;
                    rememberDialogFocus();
                    lockDialogScroll();
                    void this.$nextTick(() => {
                        focusDialog((this.$refs.dialog as HTMLElement | undefined) ?? null);
                    });
                } else if (!isOpen && this.locked) {
                    this.locked = false;
                    unlockDialogScroll();
                    restoreDialogFocus();
                }
            }
        },
        macroId(): void {
            if (this.open) {
                this.loadEntries();
            }
        }
    },
    beforeUnmount() {
        if (this.locked) {
            this.locked = false;
            unlockDialogScroll();
            restoreDialogFocus();
        }
    },
    methods: {
        loadEntries(): void {
            this.entries = this.macroId !== null ? readMacroHistory(this.macroId) : [];
        },
        clearEntries(): void {
            if (this.macroId !== null) {
                clearMacroHistory(this.macroId);
            }

            this.entries = [];
        },
        formatAt(at: number): string {
            return new Date(at).toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        },
        close(): void {
            this.$emit('update:open', false);
            this.$emit('close');
        },
        handleKeydown(event: KeyboardEvent): void {
            if (event.key === 'Escape') {
                event.preventDefault();
                this.close();
                return;
            }

            const dialog = this.$refs.dialog as HTMLElement | undefined;

            if (dialog) {
                trapDialogTab(event, dialog);
            }
        }
    }
});
</script>

<template>
    <Teleport to="body">
        <template v-if="open">
            <div
                class="site-macro-fundo"
                aria-hidden="true"
                @click="close"
            ></div>
            <section
                ref="dialog"
                class="site-macro-modal site-macro-historico"
                role="dialog"
                aria-modal="true"
                aria-labelledby="macro-historico-titulo"
                tabindex="-1"
                @keydown="handleKeydown"
            >
                <header class="site-macro-modal__topo">
                    <div>
                        <p class="site-eyebrow">HISTÓRICO</p>
                        <h2
                            id="macro-historico-titulo"
                            class="site-macro-modal__titulo"
                        >
                            {{ title }}
                        </h2>
                        <p class="site-macro-historico__contador">{{ counterLabel }}</p>
                    </div>
                    <button
                        type="button"
                        class="site-macro-modal__fechar"
                        aria-label="Fechar histórico"
                        @click="close"
                    >
                        <KamiIcon
                            name="x"
                            :size="18"
                        />
                    </button>
                </header>

                <p
                    v-if="!entries.length"
                    class="site-prosa"
                >
                    Nenhuma execução registrada neste aparelho ainda.
                </p>
                <div
                    v-else
                    class="site-macro-historico__lista"
                >
                    <article
                        v-for="(entry, index) in entries"
                        :key="`${entry.at}-${index}`"
                        class="site-macro-historico__entrada"
                    >
                        <div class="site-macro-historico__meta">
                            <span class="site-macro-historico__botao">{{ entry.buttonName }}</span>
                            <span class="site-macro-historico__data">{{ formatAt(entry.at) }}</span>
                        </div>
                        <p class="site-macro-historico__resultado">
                            {{ entry.resultText || 'Sem texto de resultado' }}
                        </p>
                        <p
                            v-if="entry.roll?.breakdown"
                            class="site-macro-historico__quebra"
                        >
                            {{ entry.roll.breakdown }}
                        </p>
                        <div
                            v-if="entry.messages.length"
                            class="site-macro-historico__falas"
                        >
                            <span
                                v-for="(message, messageIndex) in entry.messages"
                                :key="messageIndex"
                                class="site-macro-historico__fala"
                            >
                                <span class="site-macro-historico__fala-selo">FALA</span>
                                {{ message }}
                            </span>
                        </div>
                        <p
                            v-if="entry.steps > 0"
                            class="site-macro-historico__passos"
                        >
                            {{ entry.steps }} {{ entry.steps === 1 ? 'passo' : 'passos' }}
                        </p>
                    </article>
                </div>

                <div class="site-macro-modal__acoes">
                    <KamiButton
                        variant="danger"
                        :disabled="!entries.length"
                        @click="clearEntries"
                    >
                        LIMPAR
                    </KamiButton>
                    <KamiButton @click="close">FECHAR</KamiButton>
                </div>
            </section>
        </template>
    </Teleport>
</template>
