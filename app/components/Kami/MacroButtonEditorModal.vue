<script lang="ts">
import { defineComponent, type PropType } from 'vue';
import {
    MACRO_EXECUTION_MAX_STEPS,
    MACRO_EXECUTION_TIMEOUT_MS,
    MACRO_LOOP_MAX_ITERATIONS
} from '~~/shared/constants/macro';
import { validateDiceFormula } from '~~/shared/macros/dice';
import {
    canonicalButtonJson,
    createBlockButton,
    createFormulaButton,
    deriveFormulaFromBlocks,
    formulaBlocks,
    macroButtonSchema,
    parseMacroButtonJson,
    switchButtonToBlocks
} from '~~/shared/macros/program';
import type { MacroBlock, MacroButton } from '~~/shared/types/macro';
import type { SheetAttributes } from '~~/shared/types/sheet';
import {
    focusDialog,
    lockDialogScroll,
    rememberDialogFocus,
    restoreDialogFocus,
    trapDialogTab,
    unlockDialogScroll
} from '~/utils/dialog';
import { trapOverlayHistory, type OverlayHistoryTrap } from '~/utils/history-trap';
import KamiMacroBlocksEditor from './MacroBlocksEditor.vue';

type EditorTab = 'formula' | 'blocks' | 'code';

function cloneButton(button: MacroButton): MacroButton {
    return JSON.parse(JSON.stringify(button)) as MacroButton;
}

export default defineComponent({
    name: 'KamiMacroButtonEditorModal',
    components: {
        KamiMacroBlocksEditor
    },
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
        hasSheet: {
            type: Boolean,
            default: false
        },
        sectionNames: {
            type: Array as PropType<string[]>,
            default: () => []
        },
        attributeOptions: {
            type: Object as PropType<Record<string, string[]>>,
            default: () => ({})
        },
        macroId: {
            type: Number,
            default: undefined
        },
        sheet: {
            type: Object as PropType<SheetAttributes | null>,
            default: null
        }
    },
    emits: ['save', 'close', 'update:open'],
    data() {
        return {
            locked: false,
            historyTrap: null as OverlayHistoryTrap | null,
            activeTab: 'formula' as EditorTab,
            draftId: '',
            draftName: '',
            formulaText: '1d20',
            blocks: [] as MacroBlock[],
            isFormulaButton: true,
            convertedToFormula: false,
            codeText: '',
            codeError: '',
            errorMessage: '',
            codeDirtyWarning: false
        };
    },
    computed: {
        heading(): string {
            return this.button ? 'EDITAR BOTÃO' : 'NOVO BOTÃO';
        },
        eyebrow(): string {
            const name = this.macroName.trim();

            return name ? `MACRO · ${name.toUpperCase()}` : 'MACRO · EDITOR DE BOTÃO';
        },
        executionLimitsLabel(): string {
            const seconds = Math.round(MACRO_EXECUTION_TIMEOUT_MS / 1000);

            return `LIMITES DE EXECUÇÃO: ${seconds} s · ${MACRO_EXECUTION_MAX_STEPS.toLocaleString('pt-BR')} PASSOS · ${MACRO_LOOP_MAX_ITERATIONS.toLocaleString('pt-BR')} ITERAÇÕES/REPETIÇÃO`;
        },
        executionLimitsShortLabel(): string {
            const seconds = Math.round(MACRO_EXECUTION_TIMEOUT_MS / 1000);

            return `${seconds} s · ${MACRO_EXECUTION_MAX_STEPS.toLocaleString('pt-BR')} passos · ${MACRO_LOOP_MAX_ITERATIONS.toLocaleString('pt-BR')} iterações/repetição`;
        },
        formulaError(): string {
            if (this.activeTab !== 'formula') {
                return '';
            }

            const formula = this.formulaText.trim();

            if (!formula) {
                return 'Informe uma fórmula.';
            }

            return validateDiceFormula(formula) ? '' : 'Fórmula de dados inválida.';
        },
        tabs(): Array<{ value: EditorTab; label: string }> {
            return [
                { value: 'formula', label: 'FÓRMULA' },
                { value: 'blocks', label: 'VISUAL' },
                { value: 'code', label: 'CÓDIGO JSON' }
            ];
        }
    },
    watch: {
        draftName(value: string): void {
            if (value.trim() && this.errorMessage === 'Informe o nome do botão') {
                this.errorMessage = '';
            }
        },
        open: {
            immediate: true,
            handler(isOpen: boolean): void {
                if (isOpen) {
                    this.initializeDraft();
                }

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

                        // Só o botão novo abre com o campo de nome focado; editar um
                        // botão existente não deve abrir o teclado virtual no celular.
                        if (!this.button) {
                            document.getElementById('macro-botao-nome')?.focus();
                        }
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
        initializeDraft(): void {
            this.errorMessage = '';
            this.codeError = '';
            this.codeDirtyWarning = false;
            this.convertedToFormula = false;

            if (this.button) {
                const draft = cloneButton(this.button);
                this.draftId = draft.id;
                this.draftName = draft.name;
                this.blocks = draft.blocks;
                this.isFormulaButton = draft.formula !== undefined;
                this.formulaText = draft.formula ?? deriveFormulaFromBlocks(draft.blocks) ?? '1d20';
                this.activeTab = this.isFormulaButton ? 'formula' : 'blocks';
            } else {
                const draft = createFormulaButton('');
                this.draftId = draft.id;
                this.draftName = '';
                this.blocks = draft.blocks;
                this.isFormulaButton = true;
                this.formulaText = draft.formula ?? '1d20';
                this.activeTab = 'formula';
            }

            this.codeText = canonicalButtonJson(this.assembleDraft());
        },
        assembleDraft(): MacroButton {
            if (this.activeTab === 'formula') {
                const formula = this.formulaText.trim() || '1d20';

                return {
                    id: this.draftId,
                    name: this.draftName,
                    formula,
                    blocks: formulaBlocks(formula)
                };
            }

            if (this.activeTab === 'blocks') {
                return switchButtonToBlocks({
                    id: this.draftId,
                    name: this.draftName,
                    blocks: this.blocks
                });
            }

            // Na aba de código, o rascunho montado reflete fórmula/blocos atuais;
            // o texto digitado só entra ao INTERPRETAR ou ao salvar.
            if (this.isFormulaButton && !this.convertedToFormula) {
                const formula = this.formulaText.trim() || '1d20';

                return { id: this.draftId, name: this.draftName, formula, blocks: formulaBlocks(formula) };
            }

            return switchButtonToBlocks({ id: this.draftId, name: this.draftName, blocks: this.blocks });
        },
        isCodeDirty(): boolean {
            return this.activeTab === 'code' && this.codeText !== canonicalButtonJson(this.assembleDraft());
        },
        setTab(tab: EditorTab): void {
            this.codeDirtyWarning = false;

            if (this.activeTab === 'code' && tab !== 'code') {
                // Saiu sem interpretar: avisa (não aplica o texto).
                try {
                    if (JSON.parse(this.codeText) && this.codeText !== canonicalButtonJson(this.assembleDraft())) {
                        this.codeDirtyWarning = true;
                    }
                } catch {
                    this.codeDirtyWarning = true;
                }
            }

            if (tab === 'formula') {
                const derived = deriveFormulaFromBlocks(this.blocks);

                if (derived) {
                    this.formulaText = derived;
                    this.isFormulaButton = true;
                    this.convertedToFormula = false;
                } else if (!this.isFormulaButton || this.convertedToFormula) {
                    // Converter para fórmula descarta os blocos atuais ao salvar.
                    this.formulaText = this.isFormulaButton && this.formulaText.trim() ? this.formulaText : '1d20';
                    this.isFormulaButton = true;
                    this.convertedToFormula = true;
                }
            }

            if (tab === 'blocks' && this.isFormulaButton) {
                // Ao salvar como blocos, a fórmula sai (switchButtonToBlocks).
                this.blocks = formulaBlocks(this.formulaText.trim() || '1d20');
                this.isFormulaButton = false;
                this.convertedToFormula = false;
            }

            this.activeTab = tab;
            this.errorMessage = '';
            this.codeError = '';

            if (tab === 'code') {
                this.codeText = canonicalButtonJson(this.assembleDraft());
            }
        },
        codeWithDraftId(text: string): string {
            let raw: unknown;

            try {
                raw = JSON.parse(text) as unknown;
            } catch {
                return text;
            }

            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
                return text;
            }

            const fallbackId = this.draftId.trim() ? this.draftId : createFormulaButton('').id;

            if (!this.draftId.trim()) {
                this.draftId = fallbackId;
            }

            // O rascunho em edição mantém a própria identidade: um id colado de
            // outro botão é substituído pelo draftId atual antes do parse.
            return JSON.stringify({ ...(raw as Record<string, unknown>), id: fallbackId });
        },
        applyCode(): void {
            const parsed = parseMacroButtonJson(this.codeWithDraftId(this.codeText));

            if (!parsed.ok) {
                this.codeError = parsed.message;
                return;
            }

            const button = parsed.button;
            this.draftId = button.id;
            this.draftName = button.name;
            this.blocks = button.blocks;
            this.codeText = canonicalButtonJson(button);
            this.isFormulaButton = button.formula !== undefined;
            this.formulaText = button.formula ?? deriveFormulaFromBlocks(button.blocks) ?? '1d20';
            this.convertedToFormula = false;
            this.codeError = '';
            this.codeDirtyWarning = false;
        },
        buildButtonToSave(): MacroButton | null {
            if (this.activeTab === 'code') {
                if (this.isCodeDirty()) {
                    this.applyCode();

                    if (this.codeError) {
                        return null;
                    }
                }

                // Monta a partir do código aplicado (inclusive depois de INTERPRETAR,
                // quando codeText já é o JSON canônico com `formula`).
                const parsed = parseMacroButtonJson(this.codeWithDraftId(this.codeText));

                if (!parsed.ok) {
                    this.codeError = parsed.message;
                    return null;
                }

                return parsed.button;
            }

            if (this.activeTab === 'formula') {
                const formula = this.formulaText.trim();

                if (!formula || !validateDiceFormula(formula)) {
                    this.errorMessage = this.formulaError || 'Fórmula de dados inválida.';
                    return null;
                }

                return { id: this.draftId, name: this.draftName, formula, blocks: formulaBlocks(formula) };
            }

            return switchButtonToBlocks({ id: this.draftId, name: this.draftName, blocks: this.blocks });
        },
        save(): void {
            const button = this.buildButtonToSave();

            if (!button) {
                return;
            }

            const parsed = macroButtonSchema.safeParse(button);

            if (!parsed.success) {
                const issue = parsed.error.issues[0];
                this.errorMessage = issue?.message ?? 'Confira os dados do botão.';
                return;
            }

            this.errorMessage = '';
            this.$emit('save', parsed.data);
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
        },
        newBlockButton(): void {
            const draft = createBlockButton(this.draftName || 'Botão');
            this.blocks = draft.blocks;
            this.isFormulaButton = false;
            this.convertedToFormula = false;
            this.activeTab = 'blocks';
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
                class="site-macro-modal site-macro-modal--editor"
                role="dialog"
                aria-modal="true"
                aria-labelledby="macro-editor-titulo"
                tabindex="-1"
                @keydown="handleKeydown"
            >
                <header class="site-macro-modal__topo">
                    <div>
                        <p class="site-eyebrow">{{ eyebrow }}</p>
                        <h2
                            id="macro-editor-titulo"
                            class="site-macro-modal__titulo"
                        >
                            {{ heading }}
                        </h2>
                    </div>
                    <button
                        type="button"
                        class="site-macro-modal__fechar"
                        aria-label="Fechar editor de botão"
                        @click="close"
                    >
                        <KamiIcon
                            name="x"
                            :size="18"
                        />
                    </button>
                </header>

                <div class="site-macro-editor__corpo">
                    <p
                        v-if="hasSheet"
                        class="site-macro-editor__aviso"
                    >
                        SALVAR BOTÃO grava direto no macro e vale para todas as fichas que o usam. Os alvos e o TESTAR
                        usam o rascunho atual da ficha, que ainda precisa de SALVAR na ficha.
                    </p>
                    <div class="kami-field site-macro-editor__nome">
                        <div class="site-macro-editor__nome-topo">
                            <label
                                class="kami-field__label kami-field__label--required"
                                for="macro-botao-nome"
                            >
                                NOME DO BOTÃO
                            </label>
                            <span class="site-macro-editor__nome-contador">{{ draftName.trim().length }} / 48</span>
                        </div>
                        <input
                            id="macro-botao-nome"
                            v-model="draftName"
                            class="kami-input"
                            type="text"
                            maxlength="48"
                            autocomplete="off"
                            aria-describedby="macro-botao-nome-dica"
                        />
                        <p
                            id="macro-botao-nome-dica"
                            class="kami-field__hint"
                        >
                            {{ draftName.trim().length }} / 48
                        </p>
                    </div>

                    <div
                        class="site-macro-abas"
                        role="tablist"
                        aria-label="Modo do botão"
                    >
                        <button
                            v-for="tab in tabs"
                            :key="tab.value"
                            type="button"
                            role="tab"
                            :aria-selected="activeTab === tab.value"
                            class="site-macro-abas__aba"
                            :class="{ 'site-macro-abas__aba--ativa': activeTab === tab.value }"
                            @click="setTab(tab.value)"
                        >
                            {{ tab.label }}
                        </button>
                    </div>

                    <p
                        v-if="codeDirtyWarning"
                        class="site-macro-aviso site-macro-aviso--amarelo"
                    >
                        O código editado não foi aplicado. Use INTERPRETAR na aba CÓDIGO JSON para aproveitá-lo.
                    </p>
                    <p
                        v-if="convertedToFormula && activeTab === 'formula'"
                        class="site-macro-aviso site-macro-aviso--amarelo"
                    >
                        Converter para fórmula descarta os blocos atuais ao salvar.
                    </p>

                    <div
                        v-if="activeTab === 'formula'"
                        class="site-macro-editor__painel"
                        role="tabpanel"
                    >
                        <div class="kami-field">
                            <label
                                class="kami-field__label kami-field__label--required"
                                for="macro-botao-formula"
                            >
                                FÓRMULA
                            </label>
                            <input
                                id="macro-botao-formula"
                                v-model="formulaText"
                                class="kami-input site-macro-mono"
                                type="text"
                                maxlength="200"
                                autocomplete="off"
                                placeholder="2d6+3"
                                :aria-invalid="Boolean(formulaError)"
                                aria-describedby="macro-formula-erro"
                            />
                            <p
                                id="macro-formula-erro"
                                v-if="formulaError"
                                class="kami-field__error"
                                role="alert"
                            >
                                {{ formulaError }}
                            </p>
                            <p
                                v-else
                                class="kami-field__hint"
                            >
                                Exemplo: 2d6+3, 1d20, 3d6&gt;2.
                            </p>
                        </div>
                        <KamiButton
                            v-if="!button"
                            size="sm"
                            @click="newBlockButton"
                        >
                            COMEÇAR DOS BLOCOS
                        </KamiButton>
                    </div>

                    <div
                        v-else-if="activeTab === 'blocks'"
                        class="site-macro-editor__painel"
                        role="tabpanel"
                    >
                        <p class="site-macro-editor__tutorial">
                            <KamiTutorialLink
                                to="/tutoriais/condicao-e-resultado"
                                label="VEJA COMO MONTAR CONDIÇÕES E RESULTADO"
                                new-tab
                            />
                        </p>
                        <KamiMacroBlocksEditor
                            v-model="blocks"
                            :has-sheet="hasSheet"
                            :sheet="sheet"
                            :section-names="sectionNames"
                            :attribute-options="attributeOptions"
                            :button-id="draftId"
                            :button-name="draftName"
                            :macro-id="macroId"
                        />
                    </div>

                    <div
                        v-else
                        class="site-macro-editor__painel"
                        role="tabpanel"
                    >
                        <div class="kami-field">
                            <label
                                class="kami-field__label"
                                for="macro-botao-codigo"
                            >
                                CÓDIGO JSON DO BOTÃO
                            </label>
                            <textarea
                                id="macro-botao-codigo"
                                v-model="codeText"
                                class="kami-input site-macro-codigo-editavel"
                                rows="14"
                                spellcheck="false"
                                :aria-invalid="Boolean(codeError)"
                                aria-describedby="macro-codigo-erro"
                            ></textarea>
                            <p
                                v-if="codeError"
                                id="macro-codigo-erro"
                                class="kami-field__error"
                                role="alert"
                            >
                                {{ codeError }}
                            </p>
                            <p
                                v-else
                                class="kami-field__hint"
                            >
                                Edite e use INTERPRETAR para atualizar nome, fórmula e blocos.
                            </p>
                            <p class="site-macro-editor__tutorial">
                                <KamiTutorialLink
                                    to="/tutoriais/codigo-json-do-botao"
                                    label="VEJA O GUIA COMPLETO DO CÓDIGO JSON"
                                    new-tab
                                />
                            </p>
                        </div>
                        <KamiButton
                            size="sm"
                            @click="applyCode"
                        >
                            INTERPRETAR / APLICAR CÓDIGO
                        </KamiButton>
                    </div>

                    <p
                        v-if="errorMessage"
                        class="kami-field__error"
                        role="alert"
                    >
                        {{ errorMessage }}
                    </p>
                </div>

                <footer class="site-macro-modal__rodape site-macro-modal__acoes--editor">
                    <p class="site-macro-modal__limites">
                        <span class="site-macro-modal__limites-completo">{{ executionLimitsLabel }}</span>
                        <span class="site-macro-modal__limites-curto">{{ executionLimitsShortLabel }}</span>
                    </p>
                    <div class="site-macro-modal__acoes">
                        <KamiButton @click="close">CANCELAR</KamiButton>
                        <KamiButton
                            variant="primary"
                            :disabled="activeTab === 'formula' && Boolean(formulaError)"
                            @click="save"
                        >
                            SALVAR BOTÃO
                        </KamiButton>
                    </div>
                </footer>
            </section>
        </template>
    </Teleport>
</template>
