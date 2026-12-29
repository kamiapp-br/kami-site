<script lang="ts">
import { defineNuxtComponent, navigateTo, useHead, useRequestFetch, useRoute } from '#app';
import { MACRO_NAME_MAX_LENGTH } from '~~/shared/constants/macro';
import type { MacroDetail, MacroListItem, MacroQuota, MacroReference, MacroUseResponse } from '~~/shared/types/macro';
import { formatDate } from '~~/shared/utils/formatting';
import { errorStatus, serverErrorCode, serverErrorMessage } from '~~/shared/utils/http-error';
import { notify } from '~/utils/notify';
import {
    lockDialogScroll,
    rememberDialogFocus,
    restoreDialogFocus,
    trapDialogTab,
    unlockDialogScroll
} from '~/utils/dialog';
import { validateMacroName } from '~/components/Kami/MacroCloneModal.vue';

type MacroFilter = 'todas' | 'publicas' | 'privadas';

const macroFilters: Array<{ value: MacroFilter; label: string }> = [
    { value: 'todas', label: 'TODOS' },
    { value: 'publicas', label: 'PÚBLICOS' },
    { value: 'privadas', label: 'PRIVADOS' }
];

function parseMacroFilter(value: unknown): MacroFilter {
    const raw = Array.isArray(value) ? value[0] : value;

    return macroFilters.some(filter => filter.value === raw) ? (raw as MacroFilter) : 'todas';
}

function errorReferences(error: unknown): MacroReference[] {
    if (!error || typeof error !== 'object' || !('data' in error)) {
        return [];
    }

    const data = (error as { data?: unknown }).data;

    if (!data || typeof data !== 'object' || !('references' in data)) {
        return [];
    }

    const references = (data as { references?: unknown }).references;

    return Array.isArray(references) ? (references as MacroReference[]) : [];
}

function toListItem(detail: MacroDetail): MacroListItem {
    return {
        id: detail.id,
        userId: detail.userId,
        name: detail.name,
        isPublic: detail.isPublic,
        hasPassword: detail.hasPassword,
        buttonCount: detail.document.buttons.length,
        updatedAt: detail.updatedAt,
        createdAt: detail.createdAt
    };
}

export default defineNuxtComponent({
    name: 'MacrosPage',
    setup() {
        useHead({
            title: 'Macros - Kami',
            meta: [
                { name: 'description', content: 'Crie, edite e organize seus macros no Kami.' },
                { name: 'robots', content: 'noindex, nofollow' }
            ]
        });
    },
    async asyncData() {
        const route = useRoute();
        const filter = parseMacroFilter(route.query.filtro);
        const requestFetch = useRequestFetch();

        try {
            const [macros, quota] = await Promise.all([
                requestFetch<MacroListItem[]>('/api/macros'),
                requestFetch<MacroQuota>('/api/macros/limite').catch(() => null)
            ]);

            return { macros, quota, filter, needsLogin: false, isUnavailable: false };
        } catch (error) {
            const status = errorStatus(error);

            return {
                macros: [] as MacroListItem[],
                quota: null as MacroQuota | null,
                filter,
                needsLogin: status === 401,
                isUnavailable: status !== 401
            };
        }
    },
    data() {
        return {
            macros: [] as MacroListItem[],
            quota: null as MacroQuota | null,
            filter: 'todas' as MacroFilter,
            filters: macroFilters,
            search: '',
            needsLogin: false,
            isUnavailable: false,
            newMacroName: '',
            isCreating: false,
            busyId: null as number | null,
            errorMessage: '',
            deleteTarget: null as MacroListItem | null,
            deleteReferences: [] as MacroReference[],
            deleteConfirmed: false,
            deleteLoading: false,
            deleteLocked: false
        };
    },
    watch: {
        deleteTarget(target: MacroListItem | null): void {
            if (target) {
                this.openDeleteModal();
            }
        }
    },
    beforeUnmount() {
        if (this.deleteLocked) {
            this.deleteLocked = false;
            unlockDialogScroll();
            restoreDialogFocus();
        }
    },
    computed: {
        filteredMacros(): MacroListItem[] {
            const term = this.search.trim().toLocaleLowerCase('pt-BR');
            const matchesSearch = term
                ? this.macros.filter(macro => macro.name.toLocaleLowerCase('pt-BR').includes(term))
                : this.macros;

            switch (this.filter) {
                case 'publicas':
                    return matchesSearch.filter(macro => macro.isPublic);
                case 'privadas':
                    return matchesSearch.filter(macro => !macro.isPublic);
                default:
                    return matchesSearch;
            }
        },
        filterCounts(): Record<MacroFilter, number> {
            return {
                todas: this.macros.length,
                publicas: this.macros.filter(macro => macro.isPublic).length,
                privadas: this.macros.filter(macro => !macro.isPublic).length
            };
        },
        filterOptions(): Array<{ value: MacroFilter; label: string }> {
            return this.filters.map(option => ({
                value: option.value,
                label: `${option.label} (${this.filterCounts[option.value]})`
            }));
        },
        quotaLabel(): string {
            if (!this.quota) {
                return 'MACROS';
            }

            if (this.quota.isPremium) {
                return 'PREMIUM · ILIMITADO';
            }

            return `${this.quota.used} / ${this.quota.limit}`;
        },
        isAtLimit(): boolean {
            return Boolean(this.quota && !this.quota.isPremium && this.quota.used >= (this.quota.limit ?? 0));
        },
        createHint(): string {
            if (this.quota?.isPremium) {
                return `1 a ${MACRO_NAME_MAX_LENGTH} caracteres, sem /, \\, ? nem #. Sua conta premium não tem limite de macros.`;
            }

            if (this.isAtLimit) {
                return `Você atingiu o limite de ${this.quota?.limit} macros. Exclua um macro para criar outro.`;
            }

            if (this.quota) {
                const remaining = this.quota.remaining ?? 0;
                const label = remaining === 1 ? 'Resta 1 macro' : `Restam ${remaining} macros`;

                return `1 a ${MACRO_NAME_MAX_LENGTH} caracteres, sem /, \\, ? nem #. ${label}.`;
            }

            return `1 a ${MACRO_NAME_MAX_LENGTH} caracteres, sem /, \\, ? nem #.`;
        },
        deleteHeading(): string {
            return this.deleteTarget ? `EXCLUIR “${this.deleteTarget.name.toUpperCase()}”?` : 'EXCLUIR MACRO';
        }
    },
    methods: {
        formatUpdatedAt(value: string): string {
            return formatDate(value);
        },
        buttonCountLabel(macro: MacroListItem): string {
            return macro.buttonCount === 1 ? '1 BOTÃO' : `${macro.buttonCount} BOTÕES`;
        },
        macroHref(macro: MacroListItem): string {
            return `/macro/${macro.userId}/${encodeURIComponent(macro.name)}`;
        },
        setFilter(filter: MacroFilter): void {
            this.filter = filter;

            if (typeof window === 'undefined') {
                return;
            }

            const url = new URL(window.location.href);

            if (filter === 'todas') {
                url.searchParams.delete('filtro');
            } else {
                url.searchParams.set('filtro', filter);
            }

            window.history.replaceState(window.history.state, '', url);
        },
        clearFilters(): void {
            this.search = '';
            this.setFilter('todas');
        },
        clearMessages(): void {
            this.errorMessage = '';
        },
        handleError(error: unknown, fallback: string): void {
            notify.error(serverErrorMessage(error) ?? fallback);
        },
        adjustQuota(delta: number): void {
            if (!this.quota || this.quota.isPremium) {
                return;
            }

            const used = Math.max(0, this.quota.used + delta);
            const remaining = Math.max(0, (this.quota.limit ?? 0) - used);
            this.quota = { ...this.quota, used, remaining, canCreate: remaining > 0 };
        },
        async refreshQuota(): Promise<void> {
            try {
                this.quota = await $fetch<MacroQuota>('/api/macros/limite');
            } catch {
                this.quota = null;
            }
        },
        async refreshMacros(): Promise<void> {
            try {
                this.macros = await $fetch<MacroListItem[]>('/api/macros');
            } catch (error) {
                this.handleError(error, 'Não foi possível atualizar a lista de macros.');
            }
        },
        async handleCreate(): Promise<void> {
            if (this.isCreating) {
                return;
            }

            if (this.isAtLimit) {
                notify.warning(
                    `Você atingiu o limite de ${this.quota?.limit} macros. Exclua um macro para criar outro.`
                );
                return;
            }

            this.clearMessages();
            const validation = validateMacroName(this.newMacroName);

            if (validation) {
                this.errorMessage = validation;
                return;
            }

            this.isCreating = true;

            try {
                const macro = await $fetch<MacroDetail>('/api/macros', {
                    method: 'POST',
                    body: { name: this.newMacroName.trim() }
                });

                notify.success('MACRO CRIADO.');
                await navigateTo(`/macro/${macro.userId}/${encodeURIComponent(macro.name)}`);
            } catch (error) {
                const status = errorStatus(error);
                const code = serverErrorCode(error);

                if (code === 'macro_limit_reached') {
                    await this.refreshQuota();
                }

                this.handleError(
                    error,
                    status === 503
                        ? 'Não foi possível criar o macro agora. Tente novamente em instantes.'
                        : 'Não foi possível criar o macro.'
                );
            } finally {
                this.isCreating = false;
            }
        },
        async duplicateMacro(macro: MacroListItem): Promise<void> {
            if (this.busyId !== null) {
                return;
            }

            if (this.isAtLimit) {
                notify.warning(
                    `Você atingiu o limite de ${this.quota?.limit} macros. Exclua um macro para criar outro.`
                );
                return;
            }

            this.clearMessages();
            this.busyId = macro.id;

            try {
                const result = await $fetch<MacroDetail | MacroListItem>(`/api/macros/${macro.id}/duplicar`, {
                    method: 'POST'
                });

                const item = 'document' in result ? toListItem(result) : result;

                this.macros = [item, ...this.macros];

                this.adjustQuota(1);
                notify.success('CÓPIA CRIADA.');
            } catch (error) {
                if (serverErrorCode(error) === 'macro_limit_reached') {
                    await this.refreshQuota();
                }

                this.handleError(error, 'Não foi possível duplicar o macro.');
            } finally {
                this.busyId = null;
            }
        },
        requestDelete(macro: MacroListItem): void {
            if (this.busyId !== null) {
                return;
            }

            this.clearMessages();
            this.deleteTarget = macro;
            this.deleteReferences = [];
            this.deleteConfirmed = false;
            this.deleteLoading = true;
            void this.loadDeleteReferences(macro.id);
        },
        async loadDeleteReferences(macroId: number): Promise<void> {
            try {
                const result = await $fetch<MacroUseResponse>(`/api/macros/${macroId}/uso`);

                if (!this.deleteTarget || this.deleteTarget.id !== macroId) {
                    return;
                }

                this.deleteReferences = result.references ?? [];
                this.deleteConfirmed = false;
            } catch {
                // Sem referências prévias, o 409 macro_in_use ainda preenche a lista.
                return;
            } finally {
                if (this.deleteTarget && this.deleteTarget.id === macroId) {
                    this.deleteLoading = false;
                }
            }
        },
        openDeleteModal(): void {
            if (!this.deleteLocked) {
                this.deleteLocked = true;
                rememberDialogFocus();
                lockDialogScroll();
                void this.$nextTick(() => {
                    const dialog = this.$refs.deleteDialog as HTMLElement | undefined;
                    dialog?.focus();
                });
            }
        },
        closeDeleteModal(): void {
            this.deleteTarget = null;
            this.deleteReferences = [];
            this.deleteConfirmed = false;
            this.deleteLoading = false;

            if (this.deleteLocked) {
                this.deleteLocked = false;
                unlockDialogScroll();
                restoreDialogFocus();
            }
        },
        handleDeleteKeydown(event: KeyboardEvent): void {
            if (event.key === 'Escape') {
                event.preventDefault();
                this.closeDeleteModal();
                return;
            }

            const dialog = this.$refs.deleteDialog as HTMLElement | undefined;

            if (dialog) {
                trapDialogTab(event, dialog);
            }
        },
        async deleteMacro(): Promise<void> {
            const macro = this.deleteTarget;

            if (!macro || this.busyId !== null || this.deleteLoading) {
                return;
            }

            this.clearMessages();
            this.busyId = macro.id;

            try {
                await $fetch(`/api/macros/${macro.id}`, {
                    method: 'DELETE',
                    body: this.deleteReferences.length
                        ? { version: macro.updatedAt, confirmReferences: true }
                        : { version: macro.updatedAt }
                });

                this.macros = this.macros.filter(item => item.id !== macro.id);
                this.adjustQuota(-1);
                this.closeDeleteModal();
                notify.success('MACRO EXCLUÍDO.');
            } catch (error) {
                const code = serverErrorCode(error);
                const references = errorReferences(error);

                if (code === 'macro_in_use') {
                    this.deleteReferences = references;
                    this.deleteConfirmed = false;
                    this.deleteLoading = false;
                    this.openDeleteModal();
                    return;
                }

                if (code === 'macro_conflict') {
                    notify.critical(serverErrorMessage(error) ?? 'O macro foi alterado em outra janela.', {
                        action: { label: 'RECARREGAR', onClick: () => void this.refreshMacros() }
                    });
                } else {
                    this.handleError(error, 'Não foi possível excluir o macro.');
                }

                this.closeDeleteModal();
            } finally {
                this.busyId = null;
            }
        },
        reloadPage(): void {
            window.location.reload();
        }
    }
});
</script>

<template>
    <div class="site-painel-pagina">
        <header class="site-painel-hero">
            <div class="site-painel-hero__selo">
                <p class="site-eyebrow">SEUS MACROS</p>
            </div>
            <h1 class="site-painel__titulo">MACROS.</h1>
            <p class="site-prosa site-painel__descricao">
                Crie, edite e compartilhe seus documentos de macro. Cada macro pode ser usado sozinho ou dentro de uma
                ficha.
            </p>
            <p class="site-painel__nota">
                <KamiTutorialLink
                    to="/tutoriais/seu-primeiro-macro"
                    label="PRIMEIRA VEZ? VEJA O TUTORIAL"
                />
            </p>
        </header>

        <KamiEmptyState
            v-if="needsLogin"
            title="SESSÃO EXPIRADA"
            description="Entre novamente para acessar seus macros."
        >
            <template #action>
                <KamiButton
                    variant="primary"
                    to="/entrar"
                >
                    ENTRAR
                </KamiButton>
            </template>
        </KamiEmptyState>

        <KamiEmptyState
            v-else-if="isUnavailable"
            title="MACROS INDISPONÍVEIS"
            description="Não foi possível carregar seus macros agora. Tente novamente em instantes."
            error
        >
            <template #action>
                <KamiButton @click="reloadPage">TENTAR NOVAMENTE</KamiButton>
            </template>
        </KamiEmptyState>

        <template v-else>
            <KamiPanel
                label="NOVO MACRO"
                :code="quotaLabel"
            >
                <form
                    class="site-fichas__criar"
                    novalidate
                    @submit.prevent="handleCreate"
                >
                    <label
                        class="kami-field__label kami-field__label--required site-fichas__criar-label"
                        for="nova-macro"
                    >
                        NOME DO MACRO
                    </label>
                    <input
                        id="nova-macro"
                        v-model="newMacroName"
                        class="kami-input site-fichas__criar-input"
                        type="text"
                        maxlength="64"
                        autocomplete="off"
                        required
                        aria-describedby="nova-macro-dica"
                    />
                    <KamiButton
                        class="site-fichas__criar-btn"
                        type="submit"
                        variant="primary"
                        :disabled="isCreating || isAtLimit"
                    >
                        {{ isCreating ? 'CRIANDO...' : 'CRIAR MACRO' }}
                    </KamiButton>
                    <p
                        id="nova-macro-dica"
                        class="kami-field__hint site-fichas__criar-dica"
                        :class="{ 'site-fichas__criar-dica--limite': isAtLimit }"
                    >
                        {{ createHint }}
                    </p>
                </form>
            </KamiPanel>

            <p
                v-if="errorMessage"
                class="kami-field__error"
                role="alert"
            >
                {{ errorMessage }}
            </p>

            <KamiPanel
                label="MEUS MACROS"
                code="LISTA"
            >
                <div class="site-fichas__filtros">
                    <div class="site-fichas__busca">
                        <label
                            class="kami-sr-only"
                            for="macros-busca"
                        >
                            Buscar macro
                        </label>
                        <input
                            id="macros-busca"
                            v-model="search"
                            class="kami-input"
                            type="search"
                            placeholder="BUSCAR MACRO"
                            autocomplete="off"
                        />
                    </div>
                    <div
                        class="site-fichas__filtros-botoes"
                        role="group"
                        aria-label="Filtrar macros"
                    >
                        <KamiButton
                            v-for="option in filterOptions"
                            :key="`${option.value}-${option.label}`"
                            size="sm"
                            :variant="filter === option.value ? 'primary' : 'default'"
                            :aria-pressed="filter === option.value"
                            @click="setFilter(option.value)"
                        >
                            {{ option.label }}
                        </KamiButton>
                    </div>
                </div>

                <div
                    v-if="filteredMacros.length"
                    class="site-fichas__grade"
                >
                    <article
                        v-for="macro in filteredMacros"
                        :key="macro.id"
                        class="site-fichas__card"
                    >
                        <header class="site-fichas__card-topo">
                            <div class="site-fichas__card-identidade">
                                <span class="site-fichas__card-codigo">MACRO #{{ macro.id }}</span>
                                <h3 class="site-fichas__card-nome">{{ macro.name }}</h3>
                            </div>
                            <div class="site-fichas__card-selos">
                                <KamiChip :status="macro.isPublic ? 'dim' : 'warn'">
                                    {{ macro.isPublic ? 'PÚBLICO' : 'PRIVADO' }}
                                </KamiChip>
                            </div>
                        </header>
                        <div class="site-fichas__card-corpo">
                            <p class="site-fichas__card-meta">
                                {{ buttonCountLabel(macro) }} · ATUALIZADA EM {{ formatUpdatedAt(macro.updatedAt) }}
                            </p>
                        </div>
                        <footer class="site-fichas__card-acoes">
                            <KamiButton
                                size="sm"
                                variant="primary"
                                :to="macroHref(macro)"
                            >
                                ABRIR
                            </KamiButton>
                            <KamiButton
                                size="sm"
                                :disabled="busyId === macro.id || isAtLimit"
                                @click="duplicateMacro(macro)"
                            >
                                DUPLICAR
                            </KamiButton>
                            <KamiButton
                                size="sm"
                                variant="danger"
                                :disabled="busyId !== null"
                                @click="requestDelete(macro)"
                            >
                                EXCLUIR
                            </KamiButton>
                        </footer>
                    </article>
                </div>

                <KamiEmptyState
                    v-else-if="macros.length"
                    title="NENHUM MACRO NESTE FILTRO"
                    description="Ajuste a busca ou o filtro para encontrar seus macros."
                >
                    <template #action>
                        <KamiButton @click="clearFilters">LIMPAR FILTROS</KamiButton>
                    </template>
                </KamiEmptyState>

                <KamiEmptyState
                    v-else
                    title="NENHUM MACRO AINDA"
                    description="Crie seu primeiro macro acima."
                />
            </KamiPanel>
        </template>

        <Teleport to="body">
            <template v-if="deleteTarget">
                <div
                    class="site-macro-fundo"
                    aria-hidden="true"
                    @click="closeDeleteModal"
                ></div>
                <section
                    ref="deleteDialog"
                    class="site-macro-modal site-macro-modal--clone"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="macro-excluir-titulo"
                    tabindex="-1"
                    @keydown="handleDeleteKeydown"
                >
                    <header class="site-macro-modal__topo">
                        <div>
                            <p class="site-eyebrow">EXCLUSÃO</p>
                            <h2
                                id="macro-excluir-titulo"
                                class="site-macro-modal__titulo"
                            >
                                {{ deleteHeading }}
                            </h2>
                        </div>
                        <button
                            type="button"
                            class="site-macro-modal__fechar"
                            aria-label="Cancelar exclusão"
                            @click="closeDeleteModal"
                        >
                            <KamiIcon
                                name="x"
                                :size="18"
                            />
                        </button>
                    </header>

                    <p
                        v-if="deleteLoading"
                        class="site-prosa"
                    >
                        Consultando uso do macro...
                    </p>
                    <template v-else-if="deleteReferences.length">
                        <div class="site-macro-aviso site-macro-aviso--vermelho">
                            <p class="site-macro-aviso__titulo">ESTE MACRO É USADO POR FICHAS</p>
                            <p>Excluir agora remove a referência destas seções:</p>
                            <ul class="site-macro-excluir__referencias">
                                <li
                                    v-for="reference in deleteReferences"
                                    :key="`${reference.sheetId}-${reference.sectionName}`"
                                >
                                    Ficha {{ reference.sheetName }} · seção {{ reference.sectionName }}
                                </li>
                            </ul>
                        </div>
                        <label class="site-macro-clone__confirmar site-check-linha">
                            <input
                                v-model="deleteConfirmed"
                                type="checkbox"
                            />
                            Entendo que as seções acima ficarão sem este macro.
                        </label>
                    </template>
                    <p
                        v-else
                        class="site-prosa"
                    >
                        Essa ação não pode ser desfeita.
                    </p>

                    <div class="site-macro-modal__acoes">
                        <KamiButton
                            variant="danger"
                            :disabled="
                                deleteLoading ||
                                busyId === deleteTarget.id ||
                                (Boolean(deleteReferences.length) && !deleteConfirmed)
                            "
                            @click="deleteMacro"
                        >
                            {{
                                deleteLoading
                                    ? 'CONSULTANDO...'
                                    : busyId === deleteTarget.id
                                      ? 'EXCLUINDO...'
                                      : 'CONFIRMAR EXCLUSÃO'
                            }}
                        </KamiButton>
                        <KamiButton @click="closeDeleteModal">CANCELAR</KamiButton>
                    </div>
                </section>
            </template>
        </Teleport>
    </div>
</template>
