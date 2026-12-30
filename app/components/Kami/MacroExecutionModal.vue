<script lang="ts">
import { defineComponent, type PropType } from 'vue';
import type { MacroButton, MacroExecutionResult, MacroExecutionStatus, MacroTraceEntry } from '~~/shared/types/macro';
import {
    focusDialog,
    lockDialogScroll,
    rememberDialogFocus,
    restoreDialogFocus,
    trapDialogTab,
    unlockDialogScroll
} from '~/utils/dialog';
import { trapOverlayHistory, type OverlayHistoryTrap } from '~/utils/history-trap';

export type MacroExecutionModalMode = 'draft' | 'reading' | 'standalone' | 'visitor';

export default defineComponent({
    name: 'KamiMacroExecutionModal',
    props: {
        open: {
            type: Boolean,
            default: false
        },
        status: {
            type: String as PropType<MacroExecutionStatus>,
            required: true
        },
        button: {
            type: Object as PropType<MacroButton | null>,
            default: null
        },
        macroName: {
            type: String,
            default: ''
        },
        result: {
            type: Object as PropType<MacroExecutionResult | null>,
            default: null
        },
        mode: {
            type: String as PropType<MacroExecutionModalMode>,
            default: 'standalone'
        },
        busy: {
            type: Boolean,
            default: false
        },
        isRerunning: {
            type: Boolean,
            default: false
        }
    },
    emits: ['cancel', 'discard', 'apply', 'save', 'rerun', 'close', 'update:open'],
    data() {
        return {
            locked: false,
            historyTrap: null as OverlayHistoryTrap | null
        };
    },
    computed: {
        eyebrow(): string {
            if (this.mode === 'visitor') {
                return 'EXECUÇÃO · AO VIVO';
            }

            return 'EXECUÇÃO · DRY-RUN';
        },
        heading(): string {
            const name = this.button?.name ?? 'Botão';

            return `EXECUTAR “${name.toUpperCase()}”`;
        },
        statusLabel(): string {
            switch (this.status) {
                case 'running':
                    return 'EXECUTANDO…';
                case 'ok':
                    return 'CONCLUÍDO';
                case 'error':
                    return 'ERRO NA EXECUÇÃO';
                case 'cancelled':
                    return 'EXECUÇÃO CANCELADA';
                case 'timeout':
                    return 'TEMPO LIMITE EXCEDIDO';
            }
        },
        statusHint(): string {
            switch (this.status) {
                case 'running':
                    return this.mode === 'visitor'
                        ? 'A execução continua na ficha do dono. Você pode fechar esta janela.'
                        : 'Aguarde o resultado. Você pode cancelar a execução.';
                case 'ok':
                    return this.result?.resultText ? `Resultado: ${this.result.resultText}` : 'Execução concluída.';
                case 'error':
                    return this.result?.error ?? 'A execução falhou e nenhuma alteração foi mantida.';
                case 'cancelled':
                    return 'A execução foi cancelada e nenhuma alteração foi mantida.';
                case 'timeout':
                    return 'A execução passou do tempo limite e foi encerrada. Nenhuma alteração foi mantida.';
            }
        },
        modeNotice(): string {
            if ((this.mode === 'draft' || this.mode === 'reading') && this.isSuccess && !this.hasChanges) {
                return 'Esta execução não altera a ficha.';
            }

            switch (this.mode) {
                case 'draft':
                    return 'Aplicar muda somente o rascunho da ficha. Use SALVAR na ficha para gravar.';
                case 'reading':
                    return 'Aplicar salva direto na ficha, sem passar pelo rascunho.';
                case 'visitor':
                    return 'Somente leitura: os valores só mudam quando o dono salvar a ficha.';
                case 'standalone':
                    return 'Execução local avulsa: não altera nenhuma ficha.';
            }
        },
        isVisitorRunning(): boolean {
            return this.mode === 'visitor' && this.status === 'running';
        },
        isSuccess(): boolean {
            return this.status === 'ok';
        },
        hasChanges(): boolean {
            return Boolean(this.result?.changes?.length);
        },
        isFailure(): boolean {
            return this.status === 'error' || this.status === 'timeout' || this.status === 'cancelled';
        },
        primaryLabel(): string {
            if (this.mode === 'reading') {
                return 'SALVAR FICHA';
            }

            return 'APLICAR';
        },
        messageEntries(): MacroTraceEntry[] {
            return (this.result?.trace ?? []).filter(entry => entry.kind === 'say' && entry.text.trim());
        },
        messageCountLabel(): string {
            const count = this.messageEntries.length;

            return count === 1 ? '1 mensagem' : `${count} mensagens`;
        },
        showBreakdown(): boolean {
            return Boolean(this.result?.roll?.breakdown);
        },
        breakdownText(): string {
            return this.result?.roll?.breakdown ?? '';
        },
        termLines(): string[] {
            if (!this.result?.roll) {
                return [];
            }

            return this.result.roll.terms.map(term => {
                const kept = term.kept.length ? ` mantidos ${term.kept.join(', ')}` : '';

                return `${term.source}: ${term.rolls.join(', ')}${kept} = ${term.value}`;
            });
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
                    this.historyTrap = trapOverlayHistory(() => {
                        if ((this.status === 'running' || this.isRerunning) && this.mode !== 'visitor') {
                            this.$emit('cancel');
                            return false;
                        }

                        this.close();
                    });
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
        shouldShowTraceValue(entry: MacroTraceEntry): boolean {
            if (!entry.value) {
                return false;
            }

            const detail = entry.detail?.trim() ?? '';

            return !detail.endsWith(`= ${entry.value}`);
        },
        close(): void {
            // Visitante pode fechar no meio da execução alheia; nos demais
            // modos, enquanto roda só o cancelamento encerra a execução.
            if ((this.status === 'running' || this.isRerunning) && this.mode !== 'visitor') {
                return;
            }

            this.$emit('update:open', false);
            this.$emit('close');
        },
        discard(): void {
            this.$emit('discard');
            this.close();
        },
        apply(): void {
            if (this.mode === 'reading') {
                this.$emit('save');
                return;
            }

            this.$emit('apply');
        },
        handleKeydown(event: KeyboardEvent): void {
            if (event.key === 'Escape') {
                event.preventDefault();

                if ((this.status === 'running' || this.isRerunning) && this.mode !== 'visitor') {
                    this.$emit('cancel');
                } else {
                    this.close();
                }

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
                class="site-macro-modal site-macro-modal--execucao"
                :class="{ 'site-macro-modal--execucao-visitante': mode === 'visitor' }"
                role="dialog"
                aria-modal="true"
                aria-labelledby="macro-execucao-titulo"
                tabindex="-1"
                @keydown="handleKeydown"
            >
                <header class="site-macro-modal__topo">
                    <div>
                        <p class="site-eyebrow">{{ eyebrow }}</p>
                        <h2
                            id="macro-execucao-titulo"
                            class="site-macro-modal__titulo"
                        >
                            {{ heading }}
                        </h2>
                        <p
                            v-if="macroName"
                            class="site-macro-modal__sub"
                        >
                            Macro {{ macroName }}
                        </p>
                    </div>
                    <button
                        type="button"
                        class="site-macro-modal__fechar"
                        aria-label="Fechar execução"
                        :disabled="(status === 'running' || isRerunning) && mode !== 'visitor'"
                        @click="close"
                    >
                        <KamiIcon
                            name="x"
                            :size="18"
                        />
                    </button>
                </header>

                <div
                    class="site-macro-execucao__status"
                    :class="{
                        'site-macro-execucao__status--ok': isSuccess,
                        'site-macro-execucao__status--erro': isFailure
                    }"
                    role="status"
                    aria-live="polite"
                >
                    <KamiLoading
                        v-if="status === 'running'"
                        text="EXECUTANDO…"
                    />
                    <p
                        v-else
                        :key="statusLabel"
                        class="site-macro-execucao__status-titulo"
                    >
                        {{ statusLabel }}
                    </p>
                    <p
                        :key="statusHint"
                        class="site-macro-execucao__status-texto"
                    >
                        {{ statusHint }}
                    </p>
                </div>

                <div
                    v-if="result && isSuccess"
                    class="site-macro-execucao__resultado"
                >
                    <p class="site-macro-execucao__resultado-rotulo">RESULTADO</p>
                    <p
                        :key="result.resultText"
                        class="site-macro-execucao__resultado-valor"
                    >
                        {{ result.resultText || 'Concluído' }}
                    </p>
                    <p
                        v-if="showBreakdown"
                        class="site-macro-execucao__quebra"
                    >
                        {{ breakdownText }}
                    </p>
                    <ul
                        v-if="termLines.length"
                        class="site-macro-execucao__termos"
                    >
                        <li
                            v-for="(line, index) in termLines"
                            :key="index"
                        >
                            {{ line }}
                        </li>
                    </ul>
                </div>

                <div
                    v-if="isSuccess && messageEntries.length"
                    class="site-macro-execucao__bloco site-macro-execucao__mensagens"
                >
                    <h3 class="site-macro-execucao__mensagens-titulo">
                        MENSAGENS
                        <span class="site-macro-execucao__mensagens-contador">{{ messageCountLabel }}</span>
                    </h3>
                    <article
                        v-for="(entry, messageIndex) in messageEntries"
                        :key="entry.index"
                        class="site-macro-execucao__mensagem"
                    >
                        <span class="site-macro-execucao__mensagem-indice">{{ messageIndex + 1 }}.</span>
                        <span class="site-macro-execucao__mensagem-selo">FALA</span>
                        <p class="site-macro-execucao__mensagem-texto">{{ entry.text }}</p>
                    </article>
                </div>

                <div
                    v-if="result?.changes.length"
                    class="site-macro-execucao__bloco"
                >
                    <h3>ALTERAÇÕES PENDENTES</h3>
                    <ul class="site-macro-execucao__alteracoes">
                        <li
                            v-for="change in result.changes"
                            :key="`${change.section}-${change.attribute}`"
                        >
                            <strong class="site-macro-execucao__destino">
                                <span>{{ change.section }}</span>
                                <KamiIcon
                                    name="chevron-right"
                                    :size="12"
                                />
                                <span>{{ change.attribute }}:</span>
                            </strong>
                            <span class="site-macro-execucao__mudanca">
                                <span>{{ change.before || '—' }}</span>
                                <KamiIcon
                                    name="arrow-right"
                                    :size="12"
                                />
                                <span>{{ change.after || '—' }}</span>
                            </span>
                        </li>
                    </ul>
                </div>

                <div
                    v-if="result?.trace.length"
                    class="site-macro-execucao__bloco"
                >
                    <h3>PASSOS</h3>
                    <ol class="site-macro-execucao__trace">
                        <li
                            v-for="entry in result.trace"
                            :key="entry.index"
                            :class="`site-macro-execucao__trace--${entry.kind}`"
                        >
                            <span class="site-macro-execucao__trace-numero">{{ entry.index }}.</span>
                            <span>
                                <span
                                    v-if="entry.kind === 'say'"
                                    class="site-macro-execucao__trace-selo"
                                >
                                    MENSAGEM
                                </span>
                                {{ entry.text }}<template v-if="entry.detail"> · {{ entry.detail }}</template
                                ><template v-if="shouldShowTraceValue(entry)"> = {{ entry.value }}</template>
                            </span>
                        </li>
                    </ol>
                </div>

                <p class="site-macro-aviso site-macro-aviso--azul">{{ modeNotice }}</p>

                <div class="site-macro-modal__acoes">
                    <template v-if="isVisitorRunning">
                        <KamiButton
                            variant="primary"
                            @click="close"
                        >
                            FECHAR
                        </KamiButton>
                    </template>
                    <template v-else-if="status === 'running'">
                        <KamiButton
                            variant="danger"
                            @click="$emit('cancel')"
                        >
                            CANCELAR EXECUÇÃO
                        </KamiButton>
                    </template>
                    <template v-else-if="isRerunning">
                        <KamiButton
                            variant="danger"
                            class="site-macro-botao__cancelar"
                            @click="$emit('cancel')"
                        >
                            <span
                                class="kami-spinner"
                                aria-hidden="true"
                            ></span>
                            CANCELAR EXECUÇÃO
                        </KamiButton>
                    </template>
                    <template v-else-if="isSuccess && hasChanges && (mode === 'draft' || mode === 'reading')">
                        <KamiButton @click="$emit('rerun')">EXECUTAR NOVAMENTE</KamiButton>
                        <KamiButton @click="discard">DESCARTAR</KamiButton>
                        <KamiButton
                            variant="primary"
                            :disabled="busy"
                            @click="apply"
                        >
                            {{ busy ? 'SALVANDO...' : primaryLabel }}
                        </KamiButton>
                    </template>
                    <template v-else-if="isSuccess">
                        <KamiButton
                            v-if="mode !== 'visitor'"
                            @click="$emit('rerun')"
                        >
                            EXECUTAR NOVAMENTE
                        </KamiButton>
                        <KamiButton
                            variant="primary"
                            @click="close"
                        >
                            FECHAR
                        </KamiButton>
                    </template>
                    <template v-else>
                        <KamiButton
                            v-if="mode !== 'visitor'"
                            @click="$emit('rerun')"
                        >
                            EXECUTAR NOVAMENTE
                        </KamiButton>
                        <KamiButton
                            variant="primary"
                            @click="close"
                        >
                            FECHAR
                        </KamiButton>
                    </template>
                </div>
            </section>
        </template>
    </Teleport>
</template>
