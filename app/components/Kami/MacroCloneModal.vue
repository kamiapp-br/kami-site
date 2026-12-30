<script lang="ts">
import { defineComponent, type PropType } from 'vue';
import { MACRO_NAME_MAX_LENGTH } from '~~/shared/constants/macro';
import {
    focusDialog,
    lockDialogScroll,
    rememberDialogFocus,
    restoreDialogFocus,
    trapDialogTab,
    unlockDialogScroll
} from '~/utils/dialog';
import { trapOverlayHistory, type OverlayHistoryTrap } from '~/utils/history-trap';

export interface MacroCloneWarning {
    title: string;
    text: string;
}

const forbiddenName = /[/\\?#]/;
const controlCharacters = /[\u0000-\u001F\u007F-\u009F]/;

export function validateMacroName(value: string): string | null {
    const name = value.trim();

    if (!name) {
        return 'Informe o nome do macro.';
    }

    if (name.length > MACRO_NAME_MAX_LENGTH) {
        return `O nome deve ter no máximo ${MACRO_NAME_MAX_LENGTH} caracteres.`;
    }

    if (controlCharacters.test(name)) {
        return 'O nome não pode conter caracteres de controle.';
    }

    if (forbiddenName.test(name)) {
        return 'O nome não pode conter /, \\, ? nem #.';
    }

    return null;
}

export default defineComponent({
    name: 'KamiMacroCloneModal',
    props: {
        open: {
            type: Boolean,
            default: false
        },
        title: {
            type: String,
            default: 'CLONAR MACRO'
        },
        description: {
            type: String,
            default: 'A cópia será sua e poderá ser editada livremente.'
        },
        defaultName: {
            type: String,
            default: ''
        },
        confirmLabel: {
            type: String,
            default: 'CLONAR'
        },
        warning: {
            type: Object as PropType<MacroCloneWarning | null>,
            default: null
        },
        quotaLine: {
            type: String,
            default: ''
        },
        requireConfirm: {
            type: Boolean,
            default: false
        },
        busy: {
            type: Boolean,
            default: false
        }
    },
    emits: ['confirm', 'close', 'update:open'],
    data() {
        return {
            name: '',
            confirmed: false,
            error: '',
            locked: false,
            historyTrap: null as OverlayHistoryTrap | null
        };
    },
    computed: {
        canConfirm(): boolean {
            return !this.busy && !validateMacroName(this.name) && (!this.requireConfirm || this.confirmed);
        },
        nameError(): string {
            return this.error;
        }
    },
    watch: {
        open: {
            immediate: true,
            handler(isOpen: boolean): void {
                if (isOpen) {
                    this.name = this.defaultName;
                    this.confirmed = false;
                    this.error = '';
                }

                if (typeof document === 'undefined') {
                    return;
                }

                if (isOpen && !this.locked) {
                    this.locked = true;
                    rememberDialogFocus();
                    lockDialogScroll();
                    this.historyTrap = trapOverlayHistory(() => {
                        if (this.busy) {
                            return false;
                        }

                        this.close();
                    });
                    void this.$nextTick(() => {
                        focusDialog((this.$refs.dialog as HTMLElement | undefined) ?? null);
                        document.getElementById('macro-clone-nome')?.focus();
                    });
                } else if (!isOpen && this.locked) {
                    this.locked = false;
                    this.historyTrap?.release();
                    this.historyTrap = null;
                    unlockDialogScroll();
                    restoreDialogFocus();
                }
            }
        },
        defaultName(newName: string): void {
            if (this.open) {
                this.name = newName;
                this.error = '';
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
            if (this.busy) {
                return;
            }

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
        submit(): void {
            const validation = validateMacroName(this.name);

            if (validation) {
                this.error = validation;
                return;
            }

            if (this.requireConfirm && !this.confirmed) {
                this.error = 'Confirme para continuar.';
                return;
            }

            this.error = '';
            this.$emit('confirm', this.name.trim());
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
                class="site-macro-modal site-macro-modal--clone"
                role="dialog"
                aria-modal="true"
                aria-labelledby="macro-clone-titulo"
                tabindex="-1"
                @keydown="handleKeydown"
            >
                <header class="site-macro-modal__topo">
                    <div>
                        <p class="site-eyebrow">NOVA CÓPIA</p>
                        <h2
                            id="macro-clone-titulo"
                            class="site-macro-modal__titulo"
                        >
                            {{ title }}
                        </h2>
                    </div>
                    <button
                        type="button"
                        class="site-macro-modal__fechar"
                        aria-label="Fechar clonagem"
                        :disabled="busy"
                        @click="close"
                    >
                        <KamiIcon
                            name="x"
                            :size="18"
                        />
                    </button>
                </header>

                <p class="site-prosa">{{ description }}</p>

                <div
                    v-if="warning"
                    class="site-macro-aviso site-macro-aviso--amarelo"
                >
                    <p class="site-macro-aviso__titulo">{{ warning.title }}</p>
                    <p>{{ warning.text }}</p>
                </div>

                <form
                    class="site-macro-clone__form"
                    @submit.prevent="submit"
                >
                    <div class="kami-field">
                        <label
                            class="kami-field__label kami-field__label--required"
                            for="macro-clone-nome"
                        >
                            NOME DA CÓPIA
                        </label>
                        <input
                            id="macro-clone-nome"
                            v-model="name"
                            class="kami-input"
                            type="text"
                            maxlength="64"
                            autocomplete="off"
                            :aria-invalid="Boolean(nameError)"
                            aria-describedby="macro-clone-dica macro-clone-erro"
                            :disabled="busy"
                            @input="error = ''"
                        />
                        <p
                            id="macro-clone-dica"
                            class="kami-field__hint"
                        >
                            1 a 64 caracteres, sem / \ ? #.{{ quotaLine ? ` ${quotaLine}` : '' }}
                        </p>
                        <p
                            v-if="nameError"
                            id="macro-clone-erro"
                            class="kami-field__error"
                            role="alert"
                        >
                            {{ nameError }}
                        </p>
                    </div>

                    <label
                        v-if="requireConfirm"
                        class="site-macro-clone__confirmar site-check-linha"
                    >
                        <input
                            v-model="confirmed"
                            type="checkbox"
                            :disabled="busy"
                        />
                        Entendo que a cópia será independente do macro original.
                    </label>

                    <div class="site-macro-modal__acoes">
                        <KamiButton
                            type="submit"
                            variant="primary"
                            :disabled="!canConfirm"
                        >
                            {{ busy ? 'CLONANDO...' : confirmLabel }}
                        </KamiButton>
                        <KamiButton
                            :disabled="busy"
                            @click="close"
                        >
                            CANCELAR
                        </KamiButton>
                    </div>
                </form>
            </section>
        </template>
    </Teleport>
</template>
