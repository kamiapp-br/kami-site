<script lang="ts">
import { defineComponent, type PropType } from 'vue';
import { MACRO_NAME_MAX_LENGTH } from '~~/shared/constants/macro';
import type { MacroDetail, MacroListItem, MacroQuota } from '~~/shared/types/macro';
import { errorStatus, serverErrorCode, serverErrorMessage } from '~~/shared/utils/http-error';
import {
    focusDialog,
    lockDialogScroll,
    rememberDialogFocus,
    restoreDialogFocus,
    trapDialogTab,
    unlockDialogScroll
} from '~/utils/dialog';
import { trapOverlayHistory, type OverlayHistoryTrap } from '~/utils/history-trap';
import { validateMacroName } from './MacroCloneModal.vue';

type ImportMode = 'create' | 'mine' | 'link';
type ImportHow = 'reference' | 'clone';

const controlCharacters = /[\u0000-\u001F\u007F-\u009F]/g;
const forbiddenCharacters = /[/\\?#]/g;

function sanitizeMacroName(value: string): string {
    const cleaned = value.replace(controlCharacters, ' ').replace(forbiddenCharacters, ' ').replace(/\s+/g, ' ').trim();

    return cleaned.slice(0, MACRO_NAME_MAX_LENGTH).trim();
}

function defaultNameFor(sheetName: string, sectionName: string): string {
    return sanitizeMacroName(`${sheetName} - ${sectionName}`) || 'Macro';
}

interface ParsedMacroLink {
    userId: string;
    macroName: string;
    id: string | null;
}

function parseMacroLink(text: string): ParsedMacroLink | null {
    const trimmed = text.trim();

    if (!trimmed) {
        return null;
    }

    let url: URL;

    try {
        if (/^https?:\/\//i.test(trimmed)) {
            url = new URL(trimmed);
        } else {
            const path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
            url = new URL(path, 'https://kami.local');
        }
    } catch {
        return null;
    }

    const match = /^\/macro\/(\d+)\/([^/]+)\/?$/.exec(url.pathname);

    if (!match) {
        return null;
    }

    let macroName = match[2] ?? '';

    try {
        macroName = decodeURIComponent(macroName);
    } catch {
        return null;
    }

    if (!macroName) {
        return null;
    }

    return { userId: match[1] ?? '', macroName, id: url.searchParams.get('id') };
}

export default defineComponent({
    name: 'KamiMacroImportModal',
    props: {
        open: {
            type: Boolean,
            default: false
        },
        sheetName: {
            type: String,
            required: true
        },
        sectionName: {
            type: String,
            required: true
        },
        quota: {
            type: Object as PropType<MacroQuota | null>,
            default: null
        }
    },
    emits: ['imported', 'close', 'update:open'],
    data() {
        return {
            locked: false,
            historyTrap: null as OverlayHistoryTrap | null,
            busy: false,
            mode: 'create' as ImportMode,
            modes: [
                {
                    value: 'create' as ImportMode,
                    title: 'CRIAR NOVO MACRO',
                    description: 'Documento vazio na sua conta, pronto para a seção.'
                },
                {
                    value: 'mine' as ImportMode,
                    title: 'USAR UM DOS MEUS',
                    description: 'Referencie ou clone um documento que você já tem.'
                },
                {
                    value: 'link' as ImportMode,
                    title: 'IMPORTAR POR LINK',
                    description: 'Use o link público de um macro, sua ou de outra pessoa.'
                }
            ],
            createName: '',
            createNameError: '',
            macros: [] as MacroListItem[],
            loadingMine: false,
            mineError: '',
            mineSearch: '',
            selectedMineId: null as number | null,
            mineHow: 'reference' as ImportHow,
            mineCloneName: '',
            linkText: '',
            linkError: '',
            needsPassword: false,
            password: '',
            passwordError: '',
            resolvedLink: null as ParsedMacroLink | null,
            resolved: null as MacroDetail | null,
            linkHow: 'clone' as ImportHow,
            linkCloneName: '',
            linkConfirmed: false,
            localQuota: null as MacroQuota | null,
            nameMaxLength: MACRO_NAME_MAX_LENGTH
        };
    },
    computed: {
        effectiveQuota(): MacroQuota | null {
            return this.quota ?? this.localQuota;
        },
        quotaLine(): string {
            const quota = this.effectiveQuota;

            if (!quota) {
                return 'Consultando sua cota de macros…';
            }

            if (quota.isPremium) {
                return 'PREMIUM · ILIMITADO';
            }

            return `${quota.used} / ${quota.limit} macros`;
        },
        isAtLimit(): boolean {
            const quota = this.effectiveQuota;

            return Boolean(quota && !quota.canCreate);
        },
        limitMessage(): string {
            const quota = this.effectiveQuota;

            return quota && quota.limit !== null
                ? `Você atingiu o limite de ${quota.limit} macros. Exclua um macro para criar outro.`
                : 'Você atingiu o limite de macros. Exclua um macro para criar outro.';
        },
        filteredMacros(): MacroListItem[] {
            const term = this.mineSearch.trim().toLocaleLowerCase('pt-BR');

            if (!term) {
                return this.macros;
            }

            return this.macros.filter(macro => macro.name.toLocaleLowerCase('pt-BR').includes(term));
        },
        selectedMine(): MacroListItem | null {
            return this.macros.find(macro => macro.id === this.selectedMineId) ?? null;
        },
        resolvedIsOwner(): boolean {
            return Boolean(this.resolved?.isOwner);
        },
        resolvedButtonLabel(): string {
            if (!this.resolved) {
                return '';
            }

            const count = this.resolved.document.buttons.length;

            return count === 1 ? '1 BOTÃO' : `${count} BOTÕES`;
        },
        canConfirm(): boolean {
            if (this.busy) {
                return false;
            }

            if (this.mode === 'create') {
                return !this.isAtLimit && !validateMacroName(this.createName);
            }

            if (this.mode === 'mine') {
                if (this.loadingMine || !this.selectedMine) {
                    return false;
                }

                if (this.mineHow === 'reference') {
                    return true;
                }

                return !this.isAtLimit && !validateMacroName(this.mineCloneName);
            }

            if (!this.resolved || this.needsPassword) {
                return false;
            }

            if (this.resolvedIsOwner && this.linkHow === 'reference') {
                return true;
            }

            if (this.isAtLimit || validateMacroName(this.linkCloneName)) {
                return false;
            }

            // Terceiro precisa confirmar a cópia; o dono clonando não precisa.
            return this.resolvedIsOwner || this.linkConfirmed;
        },
        primaryLabel(): string {
            if (this.mode === 'create') {
                return 'CRIAR E IMPORTAR';
            }

            if (this.mode === 'mine') {
                return this.mineHow === 'clone' ? 'CLONAR E IMPORTAR' : 'IMPORTAR';
            }

            if (this.resolved && this.resolvedIsOwner && this.linkHow === 'reference') {
                return 'IMPORTAR';
            }

            return 'CLONAR E IMPORTAR';
        },
        createHint(): string {
            return this.isAtLimit ? this.limitMessage : `1 a ${MACRO_NAME_MAX_LENGTH} caracteres, sem /, \\, ? nem #.`;
        }
    },
    watch: {
        open: {
            immediate: true,
            handler(isOpen: boolean): void {
                if (isOpen) {
                    this.resetForm();
                    void this.loadQuotaIfNeeded();
                    void this.loadMine();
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
        defaultName(): string {
            return defaultNameFor(this.sheetName, this.sectionName);
        },
        resetForm(): void {
            this.mode = 'create';
            this.busy = false;
            this.createName = this.defaultName();
            this.createNameError = '';
            this.mineSearch = '';
            this.selectedMineId = null;
            this.mineHow = 'reference';
            this.mineCloneName = this.defaultName();
            this.mineError = '';
            this.linkText = '';
            this.linkError = '';
            this.needsPassword = false;
            this.password = '';
            this.passwordError = '';
            this.resolvedLink = null;
            this.resolved = null;
            this.linkHow = 'clone';
            this.linkCloneName = this.defaultName();
            this.linkConfirmed = false;
        },
        async loadQuotaIfNeeded(): Promise<void> {
            if (this.quota) {
                return;
            }

            try {
                this.localQuota = await $fetch<MacroQuota>('/api/macros/limite');
            } catch {
                this.localQuota = null;
            }
        },
        async loadMine(): Promise<void> {
            this.loadingMine = true;
            this.mineError = '';

            try {
                this.macros = await $fetch<MacroListItem[]>('/api/macros');
            } catch (error) {
                this.macros = [];
                this.mineError =
                    serverErrorMessage(error) ?? 'Não foi possível carregar seus macros. Tente de novo em instantes.';
            } finally {
                this.loadingMine = false;
            }
        },
        retryMine(): void {
            void this.loadMine();
        },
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
        inlineLimitError(): string {
            const quota = this.effectiveQuota;

            return quota?.limit !== null && quota?.limit !== undefined
                ? this.limitMessage
                : 'Você atingiu o limite de macros.';
        },
        async confirmCreate(): Promise<void> {
            this.createNameError = '';

            if (this.isAtLimit) {
                this.createNameError = this.limitMessage;
                return;
            }

            const validation = validateMacroName(this.createName);

            if (validation) {
                this.createNameError = validation;
                return;
            }

            this.busy = true;

            try {
                const macro = await $fetch<MacroDetail>('/api/macros', {
                    method: 'POST',
                    body: { name: this.createName.trim() }
                });

                this.$emit('imported', macro);
            } catch (error) {
                const code = serverErrorCode(error);

                if (code === 'macro_name_taken') {
                    this.createNameError = 'Você já tem um macro com esse nome. Escolha outro.';
                } else if (code === 'macro_limit_reached') {
                    this.createNameError = this.inlineLimitError();
                    void this.loadQuotaIfNeeded();
                } else {
                    this.createNameError =
                        serverErrorMessage(error) ?? 'Não foi possível criar o macro. Tente novamente em instantes.';
                }
            } finally {
                this.busy = false;
            }
        },
        async confirmMine(): Promise<void> {
            this.mineError = '';
            const selected = this.selectedMine;

            if (!selected) {
                this.mineError = 'Escolha um macro da lista.';
                return;
            }

            if (this.mineHow === 'clone') {
                if (this.isAtLimit) {
                    this.mineError = this.limitMessage;
                    return;
                }

                const validation = validateMacroName(this.mineCloneName);

                if (validation) {
                    this.mineError = validation;
                    return;
                }

                this.busy = true;

                try {
                    const cloned = await $fetch<MacroDetail>(`/api/macros/${selected.id}/clonar`, {
                        method: 'POST',
                        body: { name: this.mineCloneName.trim() }
                    });

                    this.$emit('imported', cloned);
                } catch (error) {
                    this.mineError = this.cloneErrorMessage(error);
                } finally {
                    this.busy = false;
                }

                return;
            }

            this.busy = true;

            try {
                const detail = await $fetch<MacroDetail>(`/api/macros/${selected.id}`);

                this.$emit('imported', detail);
            } catch (error) {
                const status = errorStatus(error);
                this.mineError =
                    status === 404
                        ? 'Macro não encontrado.'
                        : (serverErrorMessage(error) ?? 'Não foi possível importar o macro selecionado.');
            } finally {
                this.busy = false;
            }
        },
        cloneErrorMessage(error: unknown): string {
            const code = serverErrorCode(error);
            const status = errorStatus(error);

            if (code === 'macro_name_taken') {
                return 'Você já tem um macro com esse nome. Escolha outro.';
            }

            if (code === 'macro_limit_reached') {
                return this.inlineLimitError();
            }

            if (status === 404) {
                return 'Macro não encontrado.';
            }

            if (code === 'macro_password_required') {
                return 'Este macro precisa de senha. Resolva o link e a senha primeiro.';
            }

            return serverErrorMessage(error) ?? 'Não foi possível clonar o macro.';
        },
        linkPath(): string {
            if (!this.resolvedLink) {
                return '';
            }

            const base = `/api/macro/${this.resolvedLink.userId}/${encodeURIComponent(this.resolvedLink.macroName)}`;

            return this.resolvedLink.id ? `${base}?id=${encodeURIComponent(this.resolvedLink.id)}` : base;
        },
        linkAccessPath(): string {
            if (!this.resolvedLink) {
                return '';
            }

            const base = `/api/macro/${this.resolvedLink.userId}/${encodeURIComponent(this.resolvedLink.macroName)}/acesso`;

            return this.resolvedLink.id ? `${base}?id=${encodeURIComponent(this.resolvedLink.id)}` : base;
        },
        async resolveLink(): Promise<void> {
            this.linkError = '';
            this.passwordError = '';
            this.resolved = null;
            this.needsPassword = false;
            this.linkConfirmed = false;
            const parsed = parseMacroLink(this.linkText);

            if (!parsed) {
                this.resolvedLink = null;
                this.linkError =
                    'Cole um link válido de macro, como https://kamiapp.com.br/macro/123/Minha%20Macro ou /macro/123/Minha%20Macro.';
                return;
            }

            this.resolvedLink = parsed;
            this.busy = true;

            try {
                const detail = await $fetch<MacroDetail>(this.linkPath());
                this.applyResolved(detail);
            } catch (error) {
                this.handleResolveError(error);
            } finally {
                this.busy = false;
            }
        },
        applyResolved(detail: MacroDetail): void {
            this.resolved = detail;
            this.needsPassword = false;
            this.password = '';
            this.passwordError = '';
            this.linkError = '';
            this.linkHow = detail.isOwner ? 'reference' : 'clone';
            this.linkCloneName = this.defaultName();
            this.linkConfirmed = false;
        },
        handleResolveError(error: unknown): void {
            const status = errorStatus(error);
            const code = serverErrorCode(error);

            if (code === 'macro_password_required' || status === 401) {
                this.resolved = null;
                this.needsPassword = true;
                this.passwordError = '';
                return;
            }

            this.resolved = null;
            this.needsPassword = false;
            this.linkError =
                status === 404
                    ? 'Macro não encontrado.'
                    : (serverErrorMessage(error) ??
                      'Não foi possível resolver o link. Confira o endereço e tente de novo.');
        },
        async submitLinkPassword(): Promise<void> {
            if (this.busy || !this.password) {
                return;
            }

            this.passwordError = '';
            this.busy = true;

            try {
                await $fetch(this.linkAccessPath(), {
                    method: 'POST',
                    body: { password: this.password }
                });
            } catch (error) {
                const status = errorStatus(error);

                if (status === 429) {
                    this.passwordError = 'Muitas tentativas. Aguarde alguns minutos.';
                } else if (status === 403) {
                    this.passwordError = 'Senha incorreta.';
                } else if (status === 404) {
                    this.passwordError = 'Macro não encontrado.';
                } else if (status === 400) {
                    this.passwordError = 'Senha inválida.';
                } else {
                    this.passwordError = 'Não foi possível liberar o macro. Tente novamente.';
                }

                this.busy = false;
                return;
            }

            // Senha aceita (cookie emitido): refaz o GET para obter o detalhe.
            try {
                const detail = await $fetch<MacroDetail>(this.linkPath());
                this.applyResolved(detail);
            } catch (error) {
                this.handleResolveError(error);
            } finally {
                this.busy = false;
            }
        },
        async confirmLink(): Promise<void> {
            this.linkError = '';

            if (!this.resolved) {
                this.linkError = 'Resolva um link válido primeiro.';
                return;
            }

            if (this.resolvedIsOwner && this.linkHow === 'reference') {
                this.$emit('imported', this.resolved);
                return;
            }

            if (!this.resolvedIsOwner && !this.linkConfirmed) {
                this.linkError = 'Marque a confirmação para clonar o macro de outra pessoa.';
                return;
            }

            if (this.isAtLimit) {
                this.linkError = this.limitMessage;
                return;
            }

            const validation = validateMacroName(this.linkCloneName);

            if (validation) {
                this.linkError = validation;
                return;
            }

            this.busy = true;

            try {
                const cloned = await $fetch<MacroDetail>(`/api/macros/${this.resolved.id}/clonar`, {
                    method: 'POST',
                    body: { name: this.linkCloneName.trim() }
                });

                this.$emit('imported', cloned);
            } catch (error) {
                if (serverErrorCode(error) === 'macro_password_required') {
                    this.linkError = 'A senha deste macro não está liberada. Informe a senha do link de novo.';
                    this.needsPassword = true;
                    this.resolved = null;
                    return;
                }

                this.linkError = this.cloneErrorMessage(error);

                if (serverErrorCode(error) === 'macro_limit_reached') {
                    void this.loadQuotaIfNeeded();
                }
            } finally {
                this.busy = false;
            }
        },
        confirm(): void {
            if (this.busy) {
                return;
            }

            if (this.mode === 'create') {
                void this.confirmCreate();
            } else if (this.mode === 'mine') {
                void this.confirmMine();
            } else {
                void this.confirmLink();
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
                class="site-macro-modal site-macro-import"
                role="dialog"
                aria-modal="true"
                aria-labelledby="macro-import-titulo"
                tabindex="-1"
                @keydown="handleKeydown"
            >
                <header class="site-macro-modal__topo">
                    <div>
                        <p class="site-eyebrow">FICHA · NOVA SEÇÃO MACRO</p>
                        <h2
                            id="macro-import-titulo"
                            class="site-macro-modal__titulo"
                        >
                            IMPORTAR MACRO
                        </h2>
                        <p class="site-macro-modal__sub">Seção {{ sectionName }} de {{ sheetName }}</p>
                        <p class="site-macro-editor__tutorial">
                            <KamiTutorialLink
                                to="/tutoriais/macro-na-ficha"
                                label="COMO O MACRO FUNCIONA NA FICHA"
                            />
                        </p>
                    </div>
                    <button
                        type="button"
                        class="site-macro-modal__fechar"
                        aria-label="Fechar importação de macro"
                        :disabled="busy"
                        @click="close"
                    >
                        <KamiIcon
                            name="x"
                            :size="18"
                        />
                    </button>
                </header>

                <p
                    class="site-macro-import__cota"
                    :class="{ 'site-macro-import__cota--limite': isAtLimit }"
                    aria-live="polite"
                >
                    {{ quotaLine }}
                </p>
                <p
                    v-if="isAtLimit"
                    class="site-macro-import__limite"
                    role="alert"
                >
                    {{ limitMessage }}
                </p>

                <fieldset class="site-macro-import__modos">
                    <legend class="kami-sr-only">Como importar o macro</legend>
                    <label
                        v-for="option in modes"
                        :key="option.value"
                        class="site-macro-import__modo"
                        :class="{ 'site-macro-import__modo--ativo': mode === option.value }"
                    >
                        <input
                            v-model="mode"
                            type="radio"
                            name="macro-import-modo"
                            :value="option.value"
                            :disabled="busy"
                        />
                        <span>
                            <strong>{{ option.title }}</strong>
                            <small>{{ option.description }}</small>
                        </span>
                    </label>
                </fieldset>

                <div
                    v-if="mode === 'create'"
                    class="site-macro-import__painel"
                >
                    <div class="kami-field">
                        <label
                            class="kami-field__label kami-field__label--required"
                            for="macro-import-nova-nome"
                        >
                            NOME DO MACRO
                        </label>
                        <input
                            id="macro-import-nova-nome"
                            v-model="createName"
                            class="kami-input"
                            type="text"
                            :maxlength="nameMaxLength"
                            autocomplete="off"
                            :disabled="busy || isAtLimit"
                            :aria-invalid="Boolean(createNameError)"
                            aria-describedby="macro-import-nova-dica macro-import-nova-erro"
                            @input="createNameError = ''"
                        />
                        <p
                            id="macro-import-nova-dica"
                            class="kami-field__hint"
                        >
                            {{ createHint }}
                        </p>
                        <p
                            v-if="createNameError"
                            id="macro-import-nova-erro"
                            class="kami-field__error"
                            role="alert"
                        >
                            {{ createNameError }}
                        </p>
                    </div>
                </div>

                <div
                    v-else-if="mode === 'mine'"
                    class="site-macro-import__painel"
                >
                    <div class="kami-field">
                        <label
                            class="kami-field__label"
                            for="macro-import-busca"
                        >
                            BUSCAR NOS MEUS MACROS
                        </label>
                        <input
                            id="macro-import-busca"
                            v-model="mineSearch"
                            class="kami-input"
                            type="search"
                            placeholder="BUSCAR MACRO"
                            autocomplete="off"
                            :disabled="busy || loadingMine"
                        />
                    </div>

                    <KamiLoading
                        v-if="loadingMine"
                        text="CARREGANDO SEUS MACROS…"
                    />
                    <div
                        v-else-if="mineError && !macros.length"
                        class="site-macro-aviso site-macro-aviso--vermelho"
                        role="alert"
                    >
                        <p>{{ mineError }}</p>
                        <KamiButton
                            size="sm"
                            :disabled="busy"
                            @click="retryMine"
                        >
                            TENTAR NOVAMENTE
                        </KamiButton>
                    </div>
                    <KamiEmptyState
                        v-else-if="!macros.length"
                        title="NENHUM MACRO AINDA"
                        description="Crie um macro novo na primeira opção ou em /macros."
                    />
                    <KamiEmptyState
                        v-else-if="!filteredMacros.length"
                        title="NENHUM MACRO NESTA BUSCA"
                        description="Ajuste a busca para encontrar seus macros."
                    />

                    <fieldset
                        v-else
                        class="site-macro-import__lista"
                    >
                        <legend class="kami-sr-only">Escolha um macro</legend>
                        <label
                            v-for="macro in filteredMacros"
                            :key="macro.id"
                            class="site-macro-import__item"
                            :class="{ 'site-macro-import__item--ativo': selectedMineId === macro.id }"
                        >
                            <input
                                v-model="selectedMineId"
                                type="radio"
                                name="macro-import-minhas"
                                :value="macro.id"
                                :disabled="busy"
                            />
                            <span class="site-macro-import__item-info">
                                <strong>{{ macro.name }}</strong>
                                <small>
                                    {{ macro.buttonCount === 1 ? '1 BOTÃO' : `${macro.buttonCount} BOTÕES` }}
                                </small>
                            </span>
                            <KamiChip :status="macro.isPublic ? 'dim' : 'warn'">
                                {{ macro.isPublic ? 'PÚBLICO' : 'PRIVADO' }}
                            </KamiChip>
                        </label>
                    </fieldset>

                    <fieldset
                        v-if="selectedMine"
                        class="site-macro-import__como"
                    >
                        <legend class="kami-field__label">COMO IMPORTAR</legend>
                        <label
                            class="site-macro-import__como-opcao"
                            :class="{ 'site-macro-import__como-opcao--ativo': mineHow === 'reference' }"
                        >
                            <input
                                v-model="mineHow"
                                type="radio"
                                name="macro-import-como-minhas"
                                value="reference"
                                :disabled="busy"
                            />
                            <span>
                                <strong>REFERENCIAR (PADRÃO)</strong>
                                <small>Edita o documento original; propaga para todos os usos.</small>
                            </span>
                        </label>
                        <label
                            class="site-macro-import__como-opcao"
                            :class="{ 'site-macro-import__como-opcao--ativo': mineHow === 'clone' }"
                        >
                            <input
                                v-model="mineHow"
                                type="radio"
                                name="macro-import-como-minhas"
                                value="clone"
                                :disabled="busy || isAtLimit"
                            />
                            <span>
                                <strong>CLONAR</strong>
                                <small>Cria um documento novo em /macros; conta na cota.</small>
                            </span>
                        </label>
                        <div
                            v-if="mineHow === 'clone'"
                            class="kami-field"
                        >
                            <label
                                class="kami-field__label kami-field__label--required"
                                for="macro-import-clone-nome"
                            >
                                NOME DA CÓPIA
                            </label>
                            <input
                                id="macro-import-clone-nome"
                                v-model="mineCloneName"
                                class="kami-input"
                                type="text"
                                :maxlength="nameMaxLength"
                                autocomplete="off"
                                :disabled="busy || isAtLimit"
                                aria-describedby="macro-import-clone-dica"
                            />
                            <p
                                id="macro-import-clone-dica"
                                class="kami-field__hint"
                            >
                                1 a {{ nameMaxLength }} caracteres, sem /, \, ?, nem #.
                            </p>
                        </div>
                    </fieldset>

                    <p
                        v-if="mineError && macros.length"
                        class="kami-field__error"
                        role="alert"
                    >
                        {{ mineError }}
                    </p>
                </div>

                <div
                    v-else
                    class="site-macro-import__painel"
                >
                    <div class="kami-field">
                        <label
                            class="kami-field__label kami-field__label--required"
                            for="macro-import-link"
                        >
                            LINK DO MACRO
                        </label>
                        <div class="site-macro-import__link-linha">
                            <input
                                id="macro-import-link"
                                v-model="linkText"
                                class="kami-input"
                                type="text"
                                placeholder="/macro/123/Minha%20Macro"
                                autocomplete="off"
                                :disabled="busy"
                                aria-describedby="macro-import-link-dica macro-import-link-erro"
                                @input="linkError = ''"
                            />
                            <KamiButton
                                size="sm"
                                :disabled="busy || !linkText.trim()"
                                @click="resolveLink"
                            >
                                {{ busy ? 'RESOLVENDO...' : 'RESOLVER' }}
                            </KamiButton>
                        </div>
                        <p
                            id="macro-import-link-dica"
                            class="kami-field__hint"
                        >
                            Cole a URL completa ou o caminho do macro público.
                        </p>
                        <p
                            v-if="linkError"
                            id="macro-import-link-erro"
                            class="kami-field__error"
                            role="alert"
                        >
                            {{ linkError }}
                        </p>
                    </div>

                    <div
                        v-if="needsPassword"
                        class="site-macro-import__senha"
                    >
                        <div class="kami-field">
                            <label
                                class="kami-field__label kami-field__label--required"
                                for="macro-import-senha"
                            >
                                SENHA DO MACRO
                            </label>
                            <input
                                id="macro-import-senha"
                                v-model="password"
                                class="kami-input"
                                type="password"
                                autocomplete="current-password"
                                :disabled="busy"
                                :aria-invalid="Boolean(passwordError)"
                                aria-describedby="macro-import-senha-erro"
                                @input="passwordError = ''"
                            />
                            <p
                                v-if="passwordError"
                                id="macro-import-senha-erro"
                                class="kami-field__error"
                                role="alert"
                            >
                                {{ passwordError }}
                            </p>
                        </div>
                        <KamiButton
                            size="sm"
                            variant="primary"
                            :disabled="busy || !password"
                            @click="submitLinkPassword"
                        >
                            {{ busy ? 'LIBERANDO...' : 'ACESSAR' }}
                        </KamiButton>
                    </div>

                    <article
                        v-if="resolved"
                        class="site-macro-import__resolvida"
                        aria-live="polite"
                    >
                        <header class="site-macro-import__resolvida-topo">
                            <div>
                                <p class="site-eyebrow">
                                    {{ resolvedIsOwner ? 'SEU MACRO' : 'MACRO DE OUTRA PESSOA' }}
                                </p>
                                <h3 class="site-macro-import__resolvida-nome">{{ resolved.name }}</h3>
                                <p class="site-macro-meta">
                                    {{ resolvedButtonLabel
                                    }}<template v-if="!resolvedIsOwner">
                                        · POR {{ (resolved.creatorName || 'ALGUÉM').toUpperCase() }}</template
                                    >
                                </p>
                            </div>
                            <KamiChip :status="resolved.isPublic ? 'dim' : 'warn'">
                                {{ resolved.isPublic ? 'PÚBLICO' : 'PRIVADO' }}
                            </KamiChip>
                        </header>

                        <template v-if="resolvedIsOwner">
                            <fieldset class="site-macro-import__como">
                                <legend class="kami-field__label">COMO IMPORTAR</legend>
                                <label
                                    class="site-macro-import__como-opcao"
                                    :class="{ 'site-macro-import__como-opcao--ativo': linkHow === 'reference' }"
                                >
                                    <input
                                        v-model="linkHow"
                                        type="radio"
                                        name="macro-import-como-link"
                                        value="reference"
                                        :disabled="busy"
                                    />
                                    <span>
                                        <strong>REFERENCIAR</strong>
                                        <small>Usa o documento original, sem criar cópia.</small>
                                    </span>
                                </label>
                                <label
                                    class="site-macro-import__como-opcao"
                                    :class="{ 'site-macro-import__como-opcao--ativo': linkHow === 'clone' }"
                                >
                                    <input
                                        v-model="linkHow"
                                        type="radio"
                                        name="macro-import-como-link"
                                        value="clone"
                                        :disabled="busy || isAtLimit"
                                    />
                                    <span>
                                        <strong>CLONAR</strong>
                                        <small>Cria um documento novo em /macros; conta na cota.</small>
                                    </span>
                                </label>
                            </fieldset>
                            <div
                                v-if="linkHow === 'clone'"
                                class="kami-field"
                            >
                                <label
                                    class="kami-field__label kami-field__label--required"
                                    for="macro-import-link-clone-nome"
                                >
                                    NOME DA CÓPIA
                                </label>
                                <input
                                    id="macro-import-link-clone-nome"
                                    v-model="linkCloneName"
                                    class="kami-input"
                                    type="text"
                                    :maxlength="nameMaxLength"
                                    autocomplete="off"
                                    :disabled="busy || isAtLimit"
                                />
                            </div>
                        </template>

                        <template v-else>
                            <div class="site-macro-aviso site-macro-aviso--amarelo">
                                <p class="site-macro-aviso__titulo">VOCÊ SÓ PODE IMPORTAR COMO CÓPIA</p>
                                <p>
                                    Ao importar, será criado um documento privado na sua conta. Verifique o que o macro
                                    faz; o Kami não se responsabiliza por perda de informações.
                                </p>
                            </div>
                            <label class="site-macro-import__confirmar site-check-linha">
                                <input
                                    v-model="linkConfirmed"
                                    type="checkbox"
                                    :disabled="busy"
                                />
                                Entendi que o macro será copiado e não referencia o original.
                            </label>
                            <div class="kami-field">
                                <label
                                    class="kami-field__label kami-field__label--required"
                                    for="macro-import-link-clone-nome"
                                >
                                    NOME DA CÓPIA
                                </label>
                                <input
                                    id="macro-import-link-clone-nome"
                                    v-model="linkCloneName"
                                    class="kami-input"
                                    type="text"
                                    :maxlength="nameMaxLength"
                                    autocomplete="off"
                                    :disabled="busy || isAtLimit"
                                />
                            </div>
                        </template>
                    </article>
                </div>

                <div class="site-macro-modal__acoes">
                    <KamiButton
                        :disabled="busy"
                        @click="close"
                    >
                        CANCELAR
                    </KamiButton>
                    <KamiButton
                        variant="primary"
                        :disabled="!canConfirm"
                        @click="confirm"
                    >
                        {{ busy ? 'IMPORTANDO...' : primaryLabel }}
                    </KamiButton>
                </div>
            </section>
        </template>
    </Teleport>
</template>
