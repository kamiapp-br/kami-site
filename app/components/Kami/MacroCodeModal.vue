<script lang="ts">
import { defineComponent, type PropType } from 'vue';
import type { MacroButton } from '~~/shared/types/macro';
import { canonicalButtonJson } from '~~/shared/macros/program';
import {
    focusDialog,
    lockDialogScroll,
    rememberDialogFocus,
    restoreDialogFocus,
    trapDialogTab,
    unlockDialogScroll
} from '~/utils/dialog';
import { trapOverlayHistory, type OverlayHistoryTrap } from '~/utils/history-trap';
import { notify } from '~/utils/notify';

export default defineComponent({
    name: 'KamiMacroCodeModal',
    props: {
        open: {
            type: Boolean,
            default: false
        },
        button: {
            type: Object as PropType<MacroButton | null>,
            default: null
        },
        macroName: {
            type: String,
            default: ''
        },
        title: {
            type: String,
            default: ''
        }
    },
    emits: ['close', 'update:open'],
    data() {
        return {
            locked: false,
            historyTrap: null as OverlayHistoryTrap | null
        };
    },
    computed: {
        codeText(): string {
            return this.button ? canonicalButtonJson(this.button) : '';
        },
        heading(): string {
            if (this.title) {
                return this.title;
            }

            return this.button ? `CÓDIGO · ${this.button.name.toUpperCase()}` : 'CÓDIGO DO BOTÃO';
        },
        subheading(): string {
            return this.macroName ? `Macro ${this.macroName}` : 'Somente leitura. Copie para colar em outro botão.';
        }
    },
    watch: {
        open: {
            immediate: true,
            handler(isOpen: boolean): void {
                if (typeof document === 'undefined') {
                    return;
                }

                if (isOpen && !this.locked) {
                    this.locked = true;
                    rememberDialogFocus();
                    lockDialogScroll();
                    this.historyTrap = trapOverlayHistory(() => this.close());
                    void this.$nextTick(() => {
                        focusDialog((this.$refs.dialog as HTMLElement | undefined) ?? null);
                    });
                } else if (!isOpen && this.locked) {
                    this.locked = false;
                    this.historyTrap?.release();
                    this.historyTrap = null;
                    unlockDialogScroll();
                    restoreDialogFocus();
                }
            }
        }
    },
    beforeUnmount() {
        if (this.locked) {
            this.locked = false;
            this.historyTrap?.release();
            this.historyTrap = null;
            unlockDialogScroll();
            restoreDialogFocus();
        }
    },
    methods: {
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
        },
        async copyCode(): Promise<void> {
            if (!this.codeText) {
                return;
            }

            try {
                await navigator.clipboard.writeText(this.codeText);
                notify.success('CÓDIGO COPIADO.');
            } catch {
                const textarea = document.createElement('textarea');
                textarea.value = this.codeText;
                document.body.appendChild(textarea);
                textarea.select();

                try {
                    document.execCommand('copy');
                    notify.success('CÓDIGO COPIADO.');
                } catch {
                    notify.error('Não foi possível copiar o código.');
                } finally {
                    textarea.remove();
                }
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
                class="site-macro-modal site-macro-modal--codigo"
                role="dialog"
                aria-modal="true"
                aria-labelledby="macro-codigo-titulo"
                tabindex="-1"
                @keydown="handleKeydown"
            >
                <header class="site-macro-modal__topo">
                    <div>
                        <p class="site-eyebrow">CÓDIGO JSON</p>
                        <h2
                            id="macro-codigo-titulo"
                            class="site-macro-modal__titulo"
                        >
                            {{ heading }}
                        </h2>
                        <p class="site-macro-modal__sub">{{ subheading }}</p>
                    </div>
                    <button
                        type="button"
                        class="site-macro-modal__fechar"
                        aria-label="Fechar código"
                        @click="close"
                    >
                        <KamiIcon
                            name="x"
                            :size="18"
                        />
                    </button>
                </header>

                <pre class="site-macro-codigo">{{ codeText }}</pre>

                <div class="site-macro-modal__acoes">
                    <KamiButton
                        variant="primary"
                        @click="copyCode"
                    >
                        COPIAR CÓDIGO
                    </KamiButton>
                    <KamiButton @click="close">FECHAR</KamiButton>
                </div>
            </section>
        </template>
    </Teleport>
</template>
