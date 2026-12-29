<script lang="ts">
import { defineComponent } from 'vue';
import {
    focusDialog,
    lockDialogScroll,
    rememberDialogFocus,
    restoreDialogFocus,
    trapDialogTab,
    unlockDialogScroll
} from '~/utils/dialog';
import { trapOverlayHistory, type OverlayHistoryTrap } from '~/utils/history-trap';

let actionSheetSequence = 0;

export default defineComponent({
    name: 'KamiActionSheet',
    props: {
        open: {
            type: Boolean,
            default: false
        },
        label: {
            type: String,
            default: 'AÇÕES'
        },
        title: {
            type: String,
            default: ''
        }
    },
    emits: ['close'],
    data() {
        actionSheetSequence += 1;

        return {
            sheetId: `macro-folha-${actionSheetSequence}`,
            locked: false,
            historyTrap: null as OverlayHistoryTrap | null
        };
    },
    computed: {
        titleId(): string {
            return `${this.sheetId}-titulo`;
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
                class="site-macro-folha"
                role="dialog"
                aria-modal="true"
                :aria-labelledby="titleId"
                tabindex="-1"
                @keydown="handleKeydown"
            >
                <header class="site-macro-folha__topo">
                    <div class="site-macro-folha__identidade">
                        <p class="site-eyebrow">{{ label }}</p>
                        <h2
                            :id="titleId"
                            class="site-macro-folha__titulo"
                        >
                            {{ title || label }}
                        </h2>
                    </div>
                    <button
                        type="button"
                        class="site-macro-modal__fechar"
                        aria-label="Fechar ações"
                        @click="close"
                    >
                        <KamiIcon
                            name="x"
                            :size="18"
                        />
                    </button>
                </header>
                <div class="site-macro-folha__corpo">
                    <slot />
                </div>
            </section>
        </template>
    </Teleport>
</template>
