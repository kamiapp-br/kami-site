<script lang="ts">
import { defineNuxtComponent, navigateTo, useHead, useRequestFetch, useRoute } from '#app';
import { MACRO_BUTTONS_MAX, MACRO_PASSWORD_MAX_LENGTH, MACRO_PASSWORD_MIN_LENGTH } from '~~/shared/constants/macro';
import { canonicalButtonJson, cloneButtonWithNewId, countMacroBlocks, macroButtonMode } from '~~/shared/macros/program';
import type {
    MacroButton,
    MacroDetail,
    MacroDocument,
    MacroExecutionResult,
    MacroQuota,
    MacroReference,
    MacroUseResponse
} from '~~/shared/types/macro';
import type { AuthResponse } from '~~/shared/types/auth';
import type { MacroRealtimeEvent } from '~~/shared/types/realtime';
import { formatDate } from '~~/shared/utils/formatting';
import { errorStatus, serverErrorCode, serverErrorMessage } from '~~/shared/utils/http-error';
import { notify } from '~/utils/notify';
import { runMacroExecution, type MacroExecutionHandle } from '~/utils/macro-execution';
import { connectRealtime, subscribeMacro, unsubscribeMacro, type RealtimeSocket } from '~/utils/realtime';
import { validateMacroName } from '~/components/Kami/MacroCloneModal.vue';
import KamiActionSheet from '~/components/Kami/ActionSheet.vue';
import KamiMacroButtonEditorModal from '~/components/Kami/MacroButtonEditorModal.vue';
import KamiMacroCloneModal from '~/components/Kami/MacroCloneModal.vue';
import KamiMacroCodeModal from '~/components/Kami/MacroCodeModal.vue';
import KamiMacroExecutionModal from '~/components/Kami/MacroExecutionModal.vue';
import KamiMacroPreviewMeta from '~/components/Kami/MacroPreviewMeta.vue';
import KamiMacroSectionView from '~/components/Kami/MacroSectionView.vue';
import {
    lockDialogScroll,
    rememberDialogFocus,
    restoreDialogFocus,
    trapDialogTab,
    unlockDialogScroll
} from '~/utils/dialog';
import { trapOverlayHistory, type OverlayHistoryTrap } from '~/utils/history-trap';

type ExecutionStatus = 'running' | 'ok' | 'error' | 'cancelled' | 'timeout';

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

function cloneDocument(document: MacroDocument): MacroDocument {
    return JSON.parse(JSON.stringify(document)) as MacroDocument;
}

export default defineNuxtComponent({
    name: 'MacroPage',
    components: {
        KamiActionSheet,
        KamiMacroButtonEditorModal,
        KamiMacroCloneModal,
        KamiMacroCodeModal,
        KamiMacroExecutionModal,
        KamiMacroPreviewMeta,
        KamiMacroSectionView
    },
    setup() {
        const route = useRoute();
        const rawName = Array.isArray(route.params.macroName) ? route.params.macroName[0] : route.params.macroName;

        let macroName = '';

        try {
            macroName = decodeURIComponent(String(rawName ?? ''));
        } catch {
            macroName = String(rawName ?? '');
        }

        useHead({
            title: macroName ? `${macroName} - Kami` : 'Macro - Kami',
            meta: [
                { name: 'description', content: 'Macro compartilhado no Kami.' },
                { name: 'robots', content: 'noindex, nofollow' }
            ]
        });
    },
    async asyncData() {
        const route = useRoute();
        const rawUserId = Array.isArray(route.params.userId) ? route.params.userId[0] : route.params.userId;
        const userId = Number(rawUserId);
        const rawName = Array.isArray(route.params.macroName) ? route.params.macroName[0] : route.params.macroName;
        const id = Array.isArray(route.query.id) ? route.query.id[0] : route.query.id;
        let macroName = String(rawName ?? '');

        try {
            macroName = decodeURIComponent(macroName);
        } catch {
            macroName = macroName;
        }

        const suffix = typeof id === 'string' && id ? `?id=${encodeURIComponent(id)}` : '';

        if (!Number.isInteger(userId) || userId <= 0 || !macroName) {
            return {
                detail: null as MacroDetail | null,
                needsPassword: false,
                passwordError: '',
                notFound: true,
                unavailable: false,
                routeUserId: '',
                routeMacroName: macroName,
                preferredId: typeof id === 'string' && id ? id : null
            };
        }

        const requestFetch = useRequestFetch();

        try {
            const detail = await requestFetch<MacroDetail>(
                `/api/macro/${userId}/${encodeURIComponent(macroName)}${suffix}`
            );

            return {
                detail,
                needsPassword: false,
                passwordError: '',
                notFound: false,
                unavailable: false,
                routeUserId: String(userId),
                routeMacroName: macroName,
                preferredId: typeof id === 'string' && id ? id : null
            };
        } catch (error) {
            const status = errorStatus(error);
            const code = serverErrorCode(error);
            const needsPassword = code === 'macro_password_required';

            return {
                detail: null as MacroDetail | null,
                needsPassword,
                passwordError: '',
                notFound: status === 404 || code === 'macro_not_found',
                unavailable: !needsPassword && status !== 404,
                routeUserId: String(userId),
                routeMacroName: macroName,
                preferredId: typeof id === 'string' && id ? id : null
            };
        }
    },
    data() {
        return {
            detail: null as MacroDetail | null,
            needsPassword: false,
            passwordError: '',
            notFound: false,
            unavailable: false,
            routeUserId: '',
            routeMacroName: '',
            preferredId: null as string | null,
            password: '',
            submittingPassword: false,
            editingName: false,
            nameDraft: '',
            savingName: false,
            isPublicDraft: false,
            passwordDraft: '',
            removeSharingPassword: false,
            savingSharing: false,
            sharingOpen: false,
            sharingLocked: false,
            sharingHistoryTrap: null as OverlayHistoryTrap | null,
            macroActionsOpen: false,
            buttonActionsIndex: null as number | null,
            busyButtonId: null as string | null,
            savingDocument: false,
            confirmDeleteButtonId: null as string | null,
            editorOpen: false,
            editingButton: null as MacroButton | null,
            editingIndex: null as number | null,
            codeOpen: false,
            codeButton: null as MacroButton | null,
            deleteTarget: null as MacroDetail | null,
            deleteReferences: [] as MacroReference[],
            deleteConfirmed: false,
            deleteLoading: false,
            deleting: false,
            deleteLocked: false,
            execOpen: false,
            execStatus: 'running' as ExecutionStatus,
            execResult: null as MacroExecutionResult | null,
            execButton: null as MacroButton | null,
            execHandle: null as MacroExecutionHandle | null,
            executingButtonId: null as string | null,
            execRerunning: false,
            cloneOpen: false,
            cloning: false,
            quota: null as MacroQuota | null,
            quotaLine: '',
            realtimeSocket: null as RealtimeSocket | null,
            macroRealtimeSubscribed: false,
            realtimeRefreshing: false,
            pendingRealtimeRefresh: false,
            buttonsMax: MACRO_BUTTONS_MAX,
            passwordMinLength: MACRO_PASSWORD_MIN_LENGTH,
            passwordMaxLength: MACRO_PASSWORD_MAX_LENGTH
        };
    },
    watch: {
        deleteTarget(target: MacroDetail | null): void {
            if (target) {
                this.openDeleteModal();
            }
        },
        sharingOpen(isOpen: boolean): void {
            if (typeof document === 'undefined') {
                return;
            }

            if (isOpen && !this.sharingLocked) {
                this.sharingLocked = true;
                rememberDialogFocus();
                lockDialogScroll();
                this.sharingHistoryTrap = trapOverlayHistory(() => this.closeSharingSheet());
                void this.$nextTick(() => {
                    const closeButton = document.querySelector<HTMLElement>(
                        '.site-macro-editor-dono__compartilhamento--aberta .site-macro-editor-dono__sheet-fechar'
                    );

                    closeButton?.focus();
                });
            } else if (!isOpen && this.sharingLocked) {
                this.sharingLocked = false;
                this.sharingHistoryTrap?.release();
                this.sharingHistoryTrap = null;
                unlockDialogScroll();
                restoreDialogFocus();
            }
        },
        realtimeRefreshBlocked(blocked: boolean): void {
            if (!blocked && this.pendingRealtimeRefresh) {
                this.pendingRealtimeRefresh = false;
                void this.refreshDetailFromRealtime();
            }
        }
    },
    beforeUnmount() {
        this.stopMacroRealtime();
        this.execHandle?.cancel();

        if (this.deleteLocked) {
            this.deleteLocked = false;
            unlockDialogScroll();
            restoreDialogFocus();
        }

        if (this.sharingLocked) {
            this.sharingLocked = false;
            this.sharingHistoryTrap?.release();
            this.sharingHistoryTrap = null;
            unlockDialogScroll();
            restoreDialogFocus();
        }
    },
    computed: {
        realtimeRefreshBlocked(): boolean {
            return (
                this.editorOpen ||
                this.sharingOpen ||
                this.editingName ||
                this.hasSharingChanges ||
                this.savingDocument ||
                this.savingName ||
                this.savingSharing ||
                this.deleting
            );
        },
        isOwner(): boolean {
            return Boolean(this.detail?.isOwner);
        },
        buttons(): MacroButton[] {
            return this.detail?.document.buttons ?? [];
        },
        buttonCountLabel(): string {
            const count = this.buttons.length;

            return count === 1 ? '1 BOTÃO' : `${count} BOTÕES`;
        },
        atButtonsLimit(): boolean {
            return this.buttons.length >= MACRO_BUTTONS_MAX;
        },
        quotaLabel(): string {
            if (!this.quota) {
                return `${this.buttons.length} / ${MACRO_BUTTONS_MAX} BOTÕES`;
            }

            if (this.quota.isPremium) {
                return 'PREMIUM';
            }

            return `${this.quota.used} / ${this.quota.limit}`;
        },
        passwordPlaceholder(): string {
            return this.detail?.hasPassword
                ? 'manter senha atual'
                : `Senha opcional (${MACRO_PASSWORD_MIN_LENGTH} a ${MACRO_PASSWORD_MAX_LENGTH} caracteres)`;
        },
        hasSharingChanges(): boolean {
            if (!this.detail) {
                return false;
            }

            return (
                this.isPublicDraft !== Boolean(this.detail.isPublic) ||
                Boolean(this.passwordDraft) ||
                (this.removeSharingPassword && Boolean(this.detail.hasPassword))
            );
        },
        sharingSavedLabel(): string {
            if (!this.detail) {
                return '';
            }

            return `${this.detail.isPublic ? 'PÚBLICO' : 'PRIVADO'} · ${this.detail.hasPassword ? 'com senha' : 'sem senha'}`;
        },
        buttonActionsButton(): MacroButton | null {
            if (this.buttonActionsIndex === null) {
                return null;
            }

            return this.buttons[this.buttonActionsIndex] ?? null;
        },
        cloneWarning(): { title: string; text: string } | null {
            if (!this.detail) {
                return null;
            }

            return {
                title: 'CÓPIA PRIVADA',
                text: 'A cópia fica na sua conta, privada, e não recebe alterações do macro original.'
            };
        },
        deleteHeading(): string {
            return this.deleteTarget ? `EXCLUIR “${this.deleteTarget.name.toUpperCase()}”?` : 'EXCLUIR MACRO';
        }
    },
    mounted() {
        this.isPublicDraft = this.detail?.isPublic ?? false;
        this.nameDraft = this.detail?.name ?? '';
        this.startMacroRealtime();
    },
    methods: {
        formatUpdatedAt(value: string): string {
            return formatDate(value);
        },
        isMobileViewport(): boolean {
            return typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches;
        },
        openSharingSheet(): void {
            if (!this.detail) {
                return;
            }

            this.isPublicDraft = this.detail.isPublic;
            this.passwordDraft = '';
            this.removeSharingPassword = false;
            this.sharingOpen = true;
        },
        closeSharingSheet(): void {
            this.sharingOpen = false;
            this.passwordDraft = '';
            this.removeSharingPassword = false;
            this.isPublicDraft = this.detail?.isPublic ?? false;
        },
        handleSharingKeydown(event: KeyboardEvent): void {
            if (!this.sharingOpen) {
                return;
            }

            if (event.key === 'Escape') {
                event.preventDefault();
                this.closeSharingSheet();
                return;
            }

            const form = event.currentTarget as HTMLElement | null;

            if (form) {
                trapDialogTab(event, form);
            }
        },
        openButtonActions(index: number): void {
            this.buttonActionsIndex = index;
        },
        closeButtonActions(): void {
            this.buttonActionsIndex = null;
        },
        runButtonAction(action: 'code' | 'copy' | 'up' | 'down' | 'duplicate' | 'delete'): void {
            const index = this.buttonActionsIndex;
            const button = index === null ? null : (this.buttons[index] ?? null);

            this.buttonActionsIndex = null;

            if (index === null || !button) {
                return;
            }

            switch (action) {
                case 'code':
                    this.openCode(button);
                    break;
                case 'copy':
                    void this.copyButtonCode(button);
                    break;
                case 'up':
                    void this.moveButton(index, -1);
                    break;
                case 'down':
                    void this.moveButton(index, 1);
                    break;
                case 'duplicate':
                    void this.duplicateButton(button);
                    break;
                case 'delete':
                    this.requestDeleteButton(button);
                    break;
            }
        },
        requestDeleteMacroFromMenu(): void {
            this.macroActionsOpen = false;
            this.requestDeleteMacro();
        },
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
        accessPath(): string {
            const base = `/api/macro/${this.routeUserId}/${encodeURIComponent(this.routeMacroName)}/acesso`;

            return this.preferredId ? `${base}?id=${encodeURIComponent(this.preferredId)}` : base;
        },
        async submitPassword(): Promise<void> {
            if (this.submittingPassword || !this.password) {
                return;
            }

            this.submittingPassword = true;
            this.passwordError = '';

            try {
                await $fetch(this.accessPath(), {
                    method: 'POST',
                    body: { password: this.password }
                });
                window.location.reload();
            } catch (error) {
                const status = errorStatus(error);

                if (status === 429) {
                    this.passwordError = 'Muitas tentativas. Aguarde alguns minutos.';
                } else if (status === 403) {
                    this.passwordError = 'Senha incorreta.';
                } else if (status === 404) {
                    this.passwordError = 'Macro não encontrado.';
                } else {
                    this.passwordError = 'Não foi possível liberar o macro. Tente novamente.';
                }
            } finally {
                this.submittingPassword = false;
            }
        },
        async reloadDetail(): Promise<void> {
            if (!this.detail) {
                return;
            }

            try {
                const refreshed = await $fetch<MacroDetail>(`/api/macros/${this.detail.id}`);
                this.detail = refreshed;
                this.isPublicDraft = refreshed.isPublic;
                this.nameDraft = refreshed.name;
                this.passwordDraft = '';
                this.removeSharingPassword = false;
            } catch (error) {
                notify.error(serverErrorMessage(error) ?? 'Não foi possível recarregar o macro.');
            }
        },
        handleConflict(error: unknown): boolean {
            if (serverErrorCode(error) === 'macro_conflict') {
                notify.critical('O macro foi alterado em outra janela.', {
                    action: { label: 'RECARREGAR', onClick: () => void this.reloadDetail() }
                });
                return true;
            }

            return false;
        },
        startMacroRealtime(): void {
            if (!this.detail || !this.isOwner) {
                return;
            }

            const socket = connectRealtime();

            if (!socket) {
                return;
            }

            this.realtimeSocket = socket;
            socket.on('connect', this.handleMacroRealtimeConnect);
            socket.on('disconnect', this.handleMacroRealtimeDisconnect);
            socket.on('macro.updated', this.handleMacroRealtimeUpdated);
            socket.on('macro.deleted', this.handleMacroRealtimeDeleted);

            if (socket.connected) {
                void this.subscribeMacroRealtime();
            }
        },
        stopMacroRealtime(macroId?: number): void {
            const socket = this.realtimeSocket;
            const roomMacroId = macroId ?? this.detail?.id;

            if (socket) {
                socket.off('connect', this.handleMacroRealtimeConnect);
                socket.off('disconnect', this.handleMacroRealtimeDisconnect);
                socket.off('macro.updated', this.handleMacroRealtimeUpdated);
                socket.off('macro.deleted', this.handleMacroRealtimeDeleted);
            }

            if (roomMacroId) {
                unsubscribeMacro(roomMacroId);
            }

            this.realtimeSocket = null;
            this.macroRealtimeSubscribed = false;
            this.pendingRealtimeRefresh = false;
        },
        handleMacroRealtimeConnect(): void {
            if (this.detail && this.isOwner) {
                void this.subscribeMacroRealtime();
            }
        },
        handleMacroRealtimeDisconnect(): void {
            this.macroRealtimeSubscribed = false;
        },
        async subscribeMacroRealtime(): Promise<void> {
            if (!this.detail || !this.isOwner || this.macroRealtimeSubscribed) {
                return;
            }

            const macroId = this.detail.id;
            const response = await subscribeMacro(macroId);

            if (!this.detail || this.detail.id !== macroId || !this.realtimeSocket?.connected) {
                return;
            }

            this.macroRealtimeSubscribed = Boolean(response?.ok);
        },
        applyRealtimeDetail(refreshed: MacroDetail): void {
            const previousName = this.detail?.name ?? '';
            const nameChanged = refreshed.name !== previousName;

            this.detail = refreshed;

            if (!this.editingName) {
                this.nameDraft = refreshed.name;
            }

            if (!this.sharingOpen) {
                this.isPublicDraft = refreshed.isPublic;
                this.passwordDraft = '';
                this.removeSharingPassword = false;
            }

            if (nameChanged) {
                void navigateTo(`/macro/${refreshed.userId}/${encodeURIComponent(refreshed.name)}`, { replace: true });
            }
        },
        handleMacroRemoved(): void {
            if (this.notFound && !this.detail) {
                return;
            }

            const macroId = this.detail?.id;

            if (macroId) {
                this.stopMacroRealtime(macroId);
            }

            this.pendingRealtimeRefresh = false;

            if (this.sharingOpen) {
                this.closeSharingSheet();
            }

            if (this.deleteTarget) {
                this.closeDeleteModal();
            }

            if (this.editorOpen) {
                this.editorOpen = false;
                this.editingButton = null;
                this.editingIndex = null;
            }

            if (this.codeOpen) {
                this.codeOpen = false;
                this.codeButton = null;
            }

            if (this.cloneOpen) {
                this.cloneOpen = false;
            }

            if (this.execOpen) {
                this.execHandle?.cancel();
                this.closeExecution();
            }

            this.macroActionsOpen = false;
            this.buttonActionsIndex = null;
            this.detail = null;
            this.notFound = true;
            notify.critical('Este macro foi excluído em outra janela.', {
                action: { label: 'IR PARA MACROS', onClick: () => void navigateTo('/macros') }
            });
        },
        async refreshDetailFromRealtime(): Promise<void> {
            if (!this.detail || !this.isOwner) {
                return;
            }

            if (this.realtimeRefreshing || this.realtimeRefreshBlocked) {
                this.pendingRealtimeRefresh = true;
                return;
            }

            const macroId = this.detail.id;

            this.realtimeRefreshing = true;

            try {
                const refreshed = await $fetch<MacroDetail>(`/api/macros/${macroId}`);

                if (!this.detail || this.detail.id !== macroId) {
                    return;
                }

                if (refreshed.version === this.detail.version) {
                    return;
                }

                this.applyRealtimeDetail(refreshed);
            } catch (error) {
                if (serverErrorCode(error) === 'macro_not_found') {
                    this.handleMacroRemoved();
                } else {
                    notify.error(serverErrorMessage(error) ?? 'Não foi possível atualizar o macro em tempo real.');
                }
            } finally {
                this.realtimeRefreshing = false;

                if (this.pendingRealtimeRefresh && !this.realtimeRefreshBlocked) {
                    this.pendingRealtimeRefresh = false;
                    void this.refreshDetailFromRealtime();
                }
            }
        },
        handleMacroRealtimeUpdated(event: MacroRealtimeEvent): void {
            if (!this.detail || !this.isOwner || event.resourceId !== this.detail.id) {
                return;
            }

            if (event.version && event.version === this.detail.version) {
                return;
            }

            void this.refreshDetailFromRealtime();
        },
        handleMacroRealtimeDeleted(event: MacroRealtimeEvent): void {
            if (!this.detail || !this.isOwner || event.resourceId !== this.detail.id || this.deleting) {
                return;
            }

            this.handleMacroRemoved();
        },
        startRename(): void {
            if (!this.detail) {
                return;
            }

            this.nameDraft = this.detail.name;
            this.editingName = true;
        },
        cancelRename(): void {
            this.editingName = false;
            this.nameDraft = this.detail?.name ?? '';
        },
        async submitRename(): Promise<void> {
            if (!this.detail || this.savingName) {
                return;
            }

            const validation = validateMacroName(this.nameDraft);

            if (validation) {
                notify.warning(validation);
                return;
            }

            this.savingName = true;

            try {
                const updated = await $fetch<MacroDetail>(`/api/macros/${this.detail.id}`, {
                    method: 'PATCH',
                    body: { name: this.nameDraft.trim(), version: this.detail.version }
                });

                this.detail = updated;
                this.editingName = false;
                notify.success('NOME DO MACRO ATUALIZADO.');
                await navigateTo(`/macro/${updated.userId}/${encodeURIComponent(updated.name)}`, { replace: true });
            } catch (error) {
                if (!this.handleConflict(error)) {
                    notify.error(
                        serverErrorMessage(error) ??
                            (serverErrorCode(error) === 'macro_name_taken'
                                ? 'Você já tem um macro com esse nome.'
                                : 'Não foi possível renomear o macro.')
                    );
                }
            } finally {
                this.savingName = false;
            }
        },
        async submitSharing(): Promise<void> {
            if (!this.detail || this.savingSharing) {
                return;
            }

            if (
                !this.removeSharingPassword &&
                this.passwordDraft &&
                (this.passwordDraft.length < MACRO_PASSWORD_MIN_LENGTH ||
                    this.passwordDraft.length > MACRO_PASSWORD_MAX_LENGTH)
            ) {
                notify.warning(
                    `A senha deve ter de ${MACRO_PASSWORD_MIN_LENGTH} a ${MACRO_PASSWORD_MAX_LENGTH} caracteres.`
                );
                return;
            }

            this.savingSharing = true;

            try {
                const updated = await $fetch<MacroDetail>(`/api/macros/${this.detail.id}/publicacao`, {
                    method: 'PATCH',
                    body: {
                        version: this.detail.version,
                        isPublic: this.isPublicDraft,
                        ...(this.removeSharingPassword
                            ? { password: null }
                            : this.passwordDraft
                              ? { password: this.passwordDraft }
                              : {})
                    }
                });

                this.detail = updated;
                this.isPublicDraft = updated.isPublic;
                this.passwordDraft = '';
                this.removeSharingPassword = false;
                notify.success('COMPARTILHAMENTO ATUALIZADO.');
            } catch (error) {
                if (!this.handleConflict(error)) {
                    notify.error(serverErrorMessage(error) ?? 'Não foi possível atualizar o compartilhamento.');
                }
            } finally {
                this.savingSharing = false;
            }
        },
        async copyLink(): Promise<void> {
            try {
                await navigator.clipboard.writeText(window.location.href);
                notify.success('LINK COPIADO.');
            } catch {
                notify.error('Não foi possível copiar o link.');
            }
        },
        async persistDocument(document: MacroDocument): Promise<boolean> {
            if (!this.detail || this.savingDocument) {
                return false;
            }

            this.savingDocument = true;

            try {
                const updated = await $fetch<MacroDetail>(`/api/macros/${this.detail.id}`, {
                    method: 'PATCH',
                    body: { document, version: this.detail.version }
                });

                this.detail = updated;
                this.isPublicDraft = updated.isPublic;
                return true;
            } catch (error) {
                if (!this.handleConflict(error)) {
                    notify.error(serverErrorMessage(error) ?? 'Não foi possível salvar o macro.');
                }

                return false;
            } finally {
                this.savingDocument = false;
            }
        },
        async moveButton(index: number, direction: -1 | 1): Promise<void> {
            if (!this.detail || this.savingDocument) {
                return;
            }

            const target = index + direction;

            if (target < 0 || target >= this.buttons.length) {
                return;
            }

            const document = cloneDocument(this.detail.document);
            const [button] = document.buttons.splice(index, 1) as [MacroButton];
            document.buttons.splice(target, 0, button);
            this.confirmDeleteButtonId = null;
            await this.persistDocument(document);
        },
        async duplicateButton(button: MacroButton): Promise<void> {
            if (!this.detail || this.savingDocument || this.atButtonsLimit) {
                notify.warning(`O documento pode ter no máximo ${MACRO_BUTTONS_MAX} botões.`);
                return;
            }

            const document = cloneDocument(this.detail.document);
            const index = document.buttons.findIndex(item => item.id === button.id);
            document.buttons.splice(index + 1, 0, cloneButtonWithNewId(button));
            await this.persistDocument(document);
        },
        requestDeleteButton(button: MacroButton): void {
            this.confirmDeleteButtonId = button.id;
        },
        cancelDeleteButton(): void {
            this.confirmDeleteButtonId = null;
        },
        async deleteButton(button: MacroButton): Promise<void> {
            if (!this.detail || this.savingDocument) {
                return;
            }

            const document = cloneDocument(this.detail.document);
            document.buttons = document.buttons.filter(item => item.id !== button.id);
            this.confirmDeleteButtonId = null;
            await this.persistDocument(document);
        },
        async copyButtonCode(button: MacroButton): Promise<void> {
            try {
                await navigator.clipboard.writeText(canonicalButtonJson(button));
                notify.success('CÓDIGO COPIADO.');
            } catch {
                notify.error('Não foi possível copiar o código.');
            }
        },
        openCode(button: MacroButton): void {
            this.codeButton = button;
            this.codeOpen = true;
        },
        async executeButton(button: MacroButton, opts?: { keepOpen?: boolean }): Promise<void> {
            const keepOpen = opts?.keepOpen ?? false;

            this.execButton = button;
            this.executingButtonId = button.id;

            if (keepOpen) {
                this.execRerunning = true;
            } else {
                this.execResult = null;
                this.execStatus = 'running';
                this.execOpen = false;
                this.execRerunning = false;
            }

            const handle = runMacroExecution({ button, sheet: null, macroId: this.detail?.id });

            this.execHandle = handle;
            const outcome = await handle.promise;
            this.execHandle = null;
            this.executingButtonId = null;
            this.execRerunning = false;

            if (outcome.status === 'cancelled') {
                this.execStatus = 'cancelled';
                this.execResult = null;
            } else if (outcome.status === 'timeout') {
                this.execStatus = 'timeout';
                this.execResult = null;
            } else {
                if (outcome.result) {
                    this.execResult = outcome.result;
                }

                this.execStatus = outcome.status === 'ok' ? 'ok' : 'error';
            }

            this.execOpen = true;
        },
        executeSectionButton(button: MacroButton): void {
            void this.executeButton(button);
        },
        rerunExecution(): void {
            if (this.execButton && !this.execHandle) {
                void this.executeButton(this.execButton, { keepOpen: true });
            }
        },
        cancelExecution(): void {
            this.execHandle?.cancel();
        },
        closeExecution(): void {
            this.execOpen = false;
            this.execHandle = null;
        },
        discardExecution(): void {
            this.closeExecution();
        },
        applyExecution(): void {
            this.closeExecution();
        },
        openNewButton(): void {
            if (this.atButtonsLimit) {
                notify.warning(`O documento já tem ${MACRO_BUTTONS_MAX} botões.`);
                return;
            }

            this.editingButton = null;
            this.editingIndex = null;
            this.editorOpen = true;
        },
        openEditButton(button: MacroButton, index: number): void {
            this.editingButton = JSON.parse(JSON.stringify(button)) as MacroButton;
            this.editingIndex = index;
            this.editorOpen = true;
        },
        async saveButton(button: MacroButton): Promise<void> {
            if (!this.detail || this.savingDocument) {
                return;
            }

            const document = cloneDocument(this.detail.document);

            if (this.editingIndex === null) {
                if (document.buttons.length >= MACRO_BUTTONS_MAX) {
                    notify.warning(`O documento pode ter no máximo ${MACRO_BUTTONS_MAX} botões.`);
                    return;
                }

                document.buttons.push(button);
            } else {
                const index = this.editingIndex;
                document.buttons[index] = button;
            }

            const saved = await this.persistDocument(document);

            if (saved) {
                this.editorOpen = false;
                notify.success('BOTÃO SALVO.');
            }
        },
        requestDeleteMacro(): void {
            this.closeSharingSheet();

            if (this.detail) {
                this.deleteTarget = this.detail;
                this.deleteReferences = [];
                this.deleteConfirmed = false;
                this.deleteLoading = true;
                void this.loadDeleteReferences(this.detail.id);
            }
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
        async confirmDeleteMacro(): Promise<void> {
            const macro = this.deleteTarget;

            if (!macro || this.deleting || this.deleteLoading) {
                return;
            }

            this.deleting = true;

            try {
                await $fetch(`/api/macros/${macro.id}`, {
                    method: 'DELETE',
                    body: this.deleteReferences.length
                        ? { version: macro.version, confirmReferences: true }
                        : { version: macro.version }
                });

                this.closeDeleteModal();
                notify.success('MACRO EXCLUÍDO.');
                await navigateTo('/macros');
            } catch (error) {
                const code = serverErrorCode(error);

                if (code === 'macro_in_use') {
                    this.deleteReferences = errorReferences(error);
                    this.deleteConfirmed = false;
                    this.deleteLoading = false;
                    return;
                }

                if (!this.handleConflict(error)) {
                    notify.error(serverErrorMessage(error) ?? 'Não foi possível excluir o macro.');
                }

                this.closeDeleteModal();
            } finally {
                this.deleting = false;
            }
        },
        async openClone(): Promise<void> {
            if (!this.detail) {
                return;
            }

            try {
                const session = await $fetch<AuthResponse>('/api/auth/session');

                if (!session.user) {
                    await navigateTo(`/entrar?redirecionar=${encodeURIComponent(this.$route.fullPath)}`);
                    return;
                }
            } catch {
                await navigateTo(`/entrar?redirecionar=${encodeURIComponent(this.$route.fullPath)}`);
                return;
            }

            try {
                this.quota = await $fetch<MacroQuota>('/api/macros/limite');
                this.quotaLine = this.quota.isPremium
                    ? 'Sua conta premium não tem limite de macros.'
                    : `${this.quota.used} de ${this.quota.limit} macros em uso.`;
            } catch {
                this.quota = null;
                this.quotaLine = '';
            }

            this.cloneOpen = true;
        },
        async confirmClone(name: string): Promise<void> {
            if (!this.detail || this.cloning) {
                return;
            }

            this.cloning = true;

            try {
                const cloned = await $fetch<MacroDetail>(`/api/macros/${this.detail.id}/clonar`, {
                    method: 'POST',
                    body: { name }
                });

                notify.success('MACRO CLONADO.');
                await navigateTo(`/macro/${cloned.userId}/${encodeURIComponent(cloned.name)}`);
            } catch (error) {
                const status = errorStatus(error);
                const code = serverErrorCode(error);

                if (status === 401 && code === 'unauthenticated') {
                    await navigateTo(`/entrar?redirecionar=${encodeURIComponent(this.$route.fullPath)}`);
                    return;
                }

                if (code === 'macro_password_required') {
                    this.cloneOpen = false;
                    this.needsPassword = true;
                    this.passwordError = 'Este macro precisa de senha. Informe a senha para liberar o acesso.';
                    return;
                }

                if (code === 'macro_limit_reached') {
                    notify.warning(serverErrorMessage(error) ?? 'Você atingiu o limite de macros.');
                    void this.refreshQuotaLine();
                    return;
                }

                if (code === 'macro_name_taken') {
                    notify.error(serverErrorMessage(error) ?? 'Você já tem um macro com esse nome.');
                    return;
                }

                notify.error(serverErrorMessage(error) ?? 'Não foi possível clonar o macro.');
            } finally {
                this.cloning = false;
            }
        },
        async refreshQuotaLine(): Promise<void> {
            try {
                this.quota = await $fetch<MacroQuota>('/api/macros/limite');
                this.quotaLine = this.quota.isPremium
                    ? 'Sua conta premium não tem limite de macros.'
                    : `${this.quota.used} de ${this.quota.limit} macros em uso.`;
            } catch {
                this.quota = null;
            }
        }
    }
});
</script>

<template>
    <NuxtLayout :name="isOwner ? 'painel' : 'default'">
        <div
            class="site-macro-pagina"
            :class="{ 'site-macro-pagina--painel': isOwner }"
            :data-macro-realtime="macroRealtimeSubscribed ? 'subscribed' : 'pending'"
        >
            <KamiEmptyState
                v-if="notFound"
                title="MACRO NÃO ENCONTRADO"
                description="Este macro não existe, é privado ou foi excluído."
            >
                <template #action>
                    <KamiButton
                        variant="primary"
                        to="/macros"
                    >
                        IR PARA MACROS
                    </KamiButton>
                </template>
            </KamiEmptyState>

            <KamiEmptyState
                v-else-if="unavailable && !detail"
                title="MACRO INDISPONÍVEL"
                description="Não foi possível carregar este macro agora. Tente novamente em instantes."
                error
            />

            <section
                v-else-if="needsPassword && !detail"
                class="site-macro-acesso"
                aria-labelledby="macro-protegida-titulo"
            >
                <p class="site-eyebrow">MACRO PROTEGIDO</p>
                <h1
                    id="macro-protegida-titulo"
                    class="site-macro-pagina__titulo"
                >
                    Este macro precisa de senha.
                </h1>
                <form
                    class="site-macro-acesso__form"
                    @submit.prevent="submitPassword"
                >
                    <div class="kami-field">
                        <label
                            class="kami-field__label kami-field__label--required"
                            for="macro-senha"
                        >
                            SENHA DO MACRO
                        </label>
                        <input
                            id="macro-senha"
                            v-model="password"
                            class="kami-input"
                            type="password"
                            autocomplete="current-password"
                            :aria-invalid="Boolean(passwordError)"
                            aria-describedby="macro-senha-erro"
                        />
                        <p
                            v-if="passwordError"
                            id="macro-senha-erro"
                            class="kami-field__error"
                            role="alert"
                        >
                            {{ passwordError }}
                        </p>
                    </div>
                    <KamiButton
                        type="submit"
                        variant="primary"
                        :disabled="submittingPassword || !password"
                    >
                        {{ submittingPassword ? 'LIBERANDO...' : 'LIBERAR MACRO' }}
                    </KamiButton>
                </form>
            </section>

            <template v-else-if="detail">
                <!-- Dono -->
                <template v-if="isOwner">
                    <header class="site-macro-editor-dono__topo">
                        <div class="site-macro-editor-dono__identidade">
                            <p class="site-eyebrow">SEU MACRO</p>
                            <form
                                v-if="editingName"
                                class="site-macro-editor-dono__renomear"
                                @submit.prevent="submitRename"
                            >
                                <label
                                    class="kami-sr-only"
                                    for="macro-nome-editavel"
                                >
                                    Novo nome do macro
                                </label>
                                <input
                                    id="macro-nome-editavel"
                                    v-model="nameDraft"
                                    class="kami-input"
                                    type="text"
                                    maxlength="64"
                                    @keydown.esc="cancelRename"
                                />
                                <KamiButton
                                    type="submit"
                                    size="sm"
                                    variant="primary"
                                    :disabled="savingName"
                                >
                                    SALVAR
                                </KamiButton>
                                <KamiButton
                                    size="sm"
                                    @click="cancelRename"
                                >
                                    CANCELAR
                                </KamiButton>
                            </form>
                            <h1
                                v-else
                                class="site-macro-pagina__titulo"
                            >
                                {{ detail.name }}
                                <button
                                    type="button"
                                    class="site-macro-icone"
                                    aria-label="Renomear macro"
                                    @click="startRename"
                                >
                                    <KamiIcon
                                        name="settings"
                                        :size="20"
                                    />
                                </button>
                            </h1>
                            <p class="site-macro-meta">
                                {{ buttonCountLabel }} · ATUALIZADA EM {{ formatUpdatedAt(detail.updatedAt) }}
                            </p>
                            <p class="site-macro-editor-dono__tutorial">
                                <KamiTutorialLink
                                    to="/tutoriais/publicar-e-importar"
                                    label="COMO PUBLICAR E IMPORTAR MACROS"
                                />
                            </p>
                        </div>
                        <div class="site-macro-editor-dono__selos">
                            <KamiChip
                                class="site-macro-editor-dono__status-chip"
                                :status="detail.isPublic ? 'dim' : 'warn'"
                            >
                                {{ detail.isPublic ? 'PÚBLICO' : 'PRIVADO' }}
                            </KamiChip>
                            <button
                                type="button"
                                class="site-macro-editor-dono__status-btn"
                                :class="{ 'site-macro-editor-dono__status-btn--publico': detail.isPublic }"
                                aria-haspopup="dialog"
                                :aria-expanded="sharingOpen"
                                @click="openSharingSheet"
                            >
                                <span
                                    class="site-macro-editor-dono__status-dot"
                                    aria-hidden="true"
                                ></span>
                                <span>{{ detail.isPublic ? 'PÚBLICO' : 'PRIVADO' }}</span>
                                <KamiIcon
                                    name="chevron-down"
                                    :size="16"
                                />
                            </button>
                            <KamiButton
                                size="sm"
                                class="site-macro-editor-dono__copiar-link"
                                :disabled="!detail.isPublic"
                                :title="!detail.isPublic ? 'Publique o macro antes de compartilhar o link' : undefined"
                                @click="copyLink"
                            >
                                COPIAR LINK
                            </KamiButton>
                            <KamiButton
                                size="sm"
                                variant="danger"
                                class="site-macro-editor-dono__excluir"
                                @click="requestDeleteMacro"
                            >
                                EXCLUIR
                            </KamiButton>
                            <button
                                type="button"
                                class="site-macro-icone site-macro-editor-dono__mais"
                                aria-label="Mais ações do macro"
                                aria-haspopup="dialog"
                                @click="macroActionsOpen = true"
                            >
                                <KamiIcon
                                    name="more"
                                    :size="20"
                                />
                            </button>
                        </div>
                    </header>

                    <Teleport to="body">
                        <div
                            v-if="sharingOpen"
                            class="site-macro-fundo site-macro-editor-dono__fundo"
                            aria-hidden="true"
                            @click="closeSharingSheet"
                        ></div>
                    </Teleport>
                    <KamiPanel
                        class="site-macro-editor-dono__compartilhamento"
                        :class="{ 'site-macro-editor-dono__compartilhamento--aberta': sharingOpen }"
                        label="COMPARTILHAMENTO"
                        :code="detail.isPublic ? 'PÚBLICO' : 'PRIVADO'"
                    >
                        <form
                            class="site-macro-compartilhamento"
                            @submit.prevent="submitSharing"
                            @keydown="handleSharingKeydown"
                        >
                            <button
                                type="button"
                                class="site-macro-icone site-macro-editor-dono__sheet-fechar"
                                aria-label="Fechar compartilhamento"
                                @click="closeSharingSheet"
                            >
                                <KamiIcon
                                    name="x"
                                    :size="18"
                                />
                            </button>
                            <div class="site-macro-editor-dono__compartilhamento-estado">
                                <span
                                    class="site-macro-editor-dono__estado-selo"
                                    :class="{ 'site-macro-editor-dono__estado-selo--publico': detail.isPublic }"
                                    >{{ sharingSavedLabel.split(' · ')[0] }}</span
                                >
                                <span class="site-macro-editor-dono__estado-texto">
                                    {{
                                        hasSharingChanges
                                            ? 'Alterações não salvas'
                                            : `Estado salvo${detail.hasPassword ? ' · com senha' : ' · sem senha'}`
                                    }}
                                </span>
                            </div>
                            <label class="site-macro-compartilhamento__toggle site-check-linha">
                                <input
                                    v-model="isPublicDraft"
                                    type="checkbox"
                                />
                                <span>PÚBLICO (acesso por link)</span>
                            </label>
                            <div class="kami-field">
                                <label
                                    class="kami-field__label"
                                    for="macro-senha-publicacao"
                                >
                                    SENHA (OPCIONAL)
                                </label>
                                <input
                                    id="macro-senha-publicacao"
                                    v-model="passwordDraft"
                                    class="kami-input"
                                    type="password"
                                    autocomplete="new-password"
                                    :disabled="removeSharingPassword"
                                    :placeholder="passwordPlaceholder"
                                    :maxlength="passwordMaxLength"
                                    aria-describedby="macro-senha-publicacao-dica"
                                />
                                <label
                                    v-if="detail.hasPassword"
                                    class="site-check-linha"
                                >
                                    <input
                                        v-model="removeSharingPassword"
                                        type="checkbox"
                                    />
                                    <span>REMOVER SENHA ATUAL</span>
                                </label>
                                <p
                                    id="macro-senha-publicacao-dica"
                                    class="kami-field__hint"
                                >
                                    Deixe vazio para manter a senha atual{{
                                        detail.hasPassword ? '' : ' (ou nenhuma senha)'
                                    }}. Senha de {{ passwordMinLength }} a {{ passwordMaxLength }} caracteres.
                                </p>
                            </div>
                            <div class="site-macro-editor-dono__compartilhamento-acoes">
                                <KamiButton
                                    type="button"
                                    class="site-macro-editor-dono__sheet-cancelar"
                                    @click="closeSharingSheet"
                                >
                                    CANCELAR
                                </KamiButton>
                                <KamiButton
                                    type="submit"
                                    variant="primary"
                                    :disabled="savingSharing"
                                >
                                    {{ savingSharing ? 'SALVANDO...' : 'SALVAR' }}
                                </KamiButton>
                            </div>
                        </form>
                    </KamiPanel>

                    <KamiPanel
                        class="site-macro-editor-dono__botoes"
                        label="BOTÕES"
                        :code="quotaLabel"
                    >
                        <template #header>
                            <button
                                type="button"
                                class="site-macro-editor-dono__adicionar-topo"
                                aria-label="ADICIONAR BOTÃO"
                                :disabled="atButtonsLimit || savingDocument"
                                @click="openNewButton"
                            >
                                <KamiIcon
                                    name="plus"
                                    :size="16"
                                />
                                ADICIONAR
                            </button>
                        </template>
                        <ul
                            v-if="buttons.length"
                            class="site-macro-editor-dono__lista"
                        >
                            <li
                                v-for="(button, index) in buttons"
                                :key="button.id"
                                class="site-macro-editor-dono__linha"
                            >
                                <div class="site-macro-editor-dono__info">
                                    <div class="site-macro-botao__titulo-linha">
                                        <h3 class="site-macro-botao__nome">{{ button.name }}</h3>
                                        <span :class="modeClass(button)">{{ modeLabel(button) }}</span>
                                    </div>
                                    <p class="site-macro-botao__preview">{{ preview(button) }}</p>
                                    <div
                                        v-if="confirmDeleteButtonId === button.id"
                                        class="site-macro-editor-dono__confirmar"
                                    >
                                        <p role="alert">EXCLUIR “{{ button.name.toUpperCase() }}”?</p>
                                        <KamiButton
                                            size="sm"
                                            variant="danger"
                                            :disabled="savingDocument"
                                            @click="deleteButton(button)"
                                        >
                                            CONFIRMAR
                                        </KamiButton>
                                        <KamiButton
                                            size="sm"
                                            @click="cancelDeleteButton"
                                        >
                                            CANCELAR
                                        </KamiButton>
                                    </div>
                                </div>
                                <div class="site-macro-editor-dono__acoes">
                                    <KamiButton
                                        v-if="executingButtonId === button.id"
                                        size="sm"
                                        variant="danger"
                                        class="site-macro-botao__cancelar"
                                        @click="cancelExecution"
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
                                        :disabled="savingDocument"
                                        @click="executeButton(button)"
                                    >
                                        EXECUTAR
                                    </KamiButton>
                                    <KamiButton
                                        size="sm"
                                        :disabled="savingDocument"
                                        @click="openEditButton(button, index)"
                                    >
                                        EDITAR
                                    </KamiButton>
                                    <KamiButton
                                        size="sm"
                                        class="site-macro-editor-dono__acao-secundaria"
                                        @click="openCode(button)"
                                    >
                                        CÓDIGO
                                    </KamiButton>
                                    <KamiButton
                                        size="sm"
                                        class="site-macro-editor-dono__acao-secundaria"
                                        @click="copyButtonCode(button)"
                                    >
                                        COPIAR
                                    </KamiButton>
                                    <button
                                        type="button"
                                        class="site-macro-icone site-macro-editor-dono__acao-secundaria"
                                        aria-label="Mover botão para cima"
                                        :disabled="index === 0 || savingDocument"
                                        @click="moveButton(index, -1)"
                                    >
                                        <KamiIcon
                                            name="arrow-up"
                                            :size="16"
                                        />
                                    </button>
                                    <button
                                        type="button"
                                        class="site-macro-icone site-macro-editor-dono__acao-secundaria"
                                        aria-label="Mover botão para baixo"
                                        :disabled="index === buttons.length - 1 || savingDocument"
                                        @click="moveButton(index, 1)"
                                    >
                                        <KamiIcon
                                            name="arrow-down"
                                            :size="16"
                                        />
                                    </button>
                                    <button
                                        type="button"
                                        class="site-macro-icone site-macro-editor-dono__acao-secundaria"
                                        aria-label="Duplicar botão"
                                        :disabled="atButtonsLimit || savingDocument"
                                        @click="duplicateButton(button)"
                                    >
                                        <KamiIcon
                                            name="copy"
                                            :size="16"
                                        />
                                    </button>
                                    <button
                                        type="button"
                                        class="site-macro-icone site-macro-icone--perigo site-macro-editor-dono__acao-secundaria"
                                        :aria-label="`Excluir botão ${button.name}`"
                                        :disabled="savingDocument"
                                        @click="requestDeleteButton(button)"
                                    >
                                        <KamiIcon
                                            name="trash"
                                            :size="16"
                                        />
                                    </button>
                                    <button
                                        type="button"
                                        class="site-macro-icone site-macro-editor-dono__acoes-mais"
                                        :aria-label="`Ações do botão ${button.name}`"
                                        aria-haspopup="dialog"
                                        :disabled="savingDocument"
                                        @click="openButtonActions(index)"
                                    >
                                        <KamiIcon
                                            name="more"
                                            :size="20"
                                        />
                                    </button>
                                </div>
                            </li>
                        </ul>
                        <KamiEmptyState
                            v-else
                            title="NENHUM BOTÃO AINDA"
                            description="Adicione o primeiro botão do seu macro."
                        />
                        <div class="site-macro-editor-dono__adicionar">
                            <KamiButton
                                variant="primary"
                                :disabled="atButtonsLimit || savingDocument"
                                :title="atButtonsLimit ? `O documento já tem ${buttonsMax} botões` : undefined"
                                @click="openNewButton"
                            >
                                ADICIONAR BOTÃO
                            </KamiButton>
                            <p
                                v-if="atButtonsLimit"
                                class="kami-field__hint"
                            >
                                Limite de {{ buttonsMax }} botões por documento atingido.
                            </p>
                            <p class="kami-field__hint">
                                {{ buttons.length }} / {{ buttonsMax }} botões<span v-if="savingDocument">
                                    · SALVANDO...</span
                                >
                            </p>
                        </div>
                    </KamiPanel>
                </template>

                <!-- Visitante -->
                <template v-else>
                    <KamiMacroPreviewMeta
                        :macro="detail"
                        :preferred-id="preferredId"
                    />
                    <header class="site-macro-publica__topo">
                        <p class="site-eyebrow">
                            MACRO PÚBLICO · POR {{ (detail.creatorName || 'ALGUÉM').toUpperCase() }}
                        </p>
                        <h1 class="site-macro-pagina__titulo">{{ detail.name }}</h1>
                        <p class="site-macro-meta">
                            {{ detail.document.buttons.length }}
                            {{ detail.document.buttons.length === 1 ? 'BOTÃO' : 'BOTÕES' }} · ATUALIZADA EM
                            {{ formatUpdatedAt(detail.updatedAt) }}
                        </p>
                    </header>

                    <KamiMacroSectionView
                        :macro-name="detail.name"
                        :document="detail.document"
                        :show-header="false"
                        :executing-button-id="executingButtonId"
                        @execute="executeSectionButton"
                        @cancel-execute="cancelExecution"
                    />

                    <section
                        class="site-macro-clonar-box"
                        aria-labelledby="macro-clonar-titulo"
                    >
                        <h2
                            id="macro-clonar-titulo"
                            class="site-macro-clonar-box__titulo"
                        >
                            CLONE ESTE MACRO PARA A SUA CONTA
                        </h2>
                        <p class="site-prosa">
                            A cópia fica na sua conta, privada, e não recebe alterações do macro original.
                        </p>
                        <p class="site-macro-clonar-box__tutorial">
                            <KamiTutorialLink
                                to="/tutoriais/publicar-e-importar"
                                label="COMO CLONAR E IMPORTAR MACROS"
                            />
                        </p>
                        <KamiButton
                            variant="primary"
                            @click="openClone"
                        >
                            CLONAR MACRO
                        </KamiButton>
                    </section>
                </template>
            </template>

            <KamiMacroButtonEditorModal
                v-model:open="editorOpen"
                :button="editingButton"
                :macro-name="detail?.name ?? ''"
                :has-sheet="false"
                :macro-id="detail?.id"
                @save="saveButton"
            />

            <KamiMacroCodeModal
                v-model:open="codeOpen"
                :button="codeButton"
                :macro-name="detail?.name ?? ''"
            />

            <KamiMacroExecutionModal
                v-model:open="execOpen"
                :status="execStatus"
                :button="execButton"
                :macro-name="detail?.name ?? ''"
                :result="execResult"
                mode="standalone"
                :is-rerunning="execRerunning"
                @cancel="cancelExecution"
                @rerun="rerunExecution"
                @discard="discardExecution"
                @apply="applyExecution"
                @close="closeExecution"
            />

            <KamiMacroCloneModal
                v-model:open="cloneOpen"
                title="CLONAR MACRO"
                description="Escolha o nome da sua cópia. Ela será privada e independente da original."
                :default-name="detail?.name ?? ''"
                confirm-label="CLONAR"
                :warning="cloneWarning"
                :quota-line="quotaLine"
                :busy="cloning"
                @confirm="confirmClone"
            />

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
                                    deleteLoading || deleting || (Boolean(deleteReferences.length) && !deleteConfirmed)
                                "
                                @click="confirmDeleteMacro"
                            >
                                {{
                                    deleteLoading ? 'CONSULTANDO...' : deleting ? 'EXCLUINDO...' : 'CONFIRMAR EXCLUSÃO'
                                }}
                            </KamiButton>
                            <KamiButton @click="closeDeleteModal">CANCELAR</KamiButton>
                        </div>
                    </section>
                </template>
            </Teleport>

            <KamiActionSheet
                :open="buttonActionsIndex !== null"
                label="AÇÕES DO BOTÃO"
                :title="buttonActionsButton?.name.toUpperCase() ?? ''"
                @close="closeButtonActions"
            >
                <button
                    type="button"
                    class="site-macro-folha__acao"
                    @click="runButtonAction('code')"
                >
                    <KamiIcon
                        name="terminal"
                        :size="18"
                    />
                    CÓDIGO JSON
                </button>
                <button
                    type="button"
                    class="site-macro-folha__acao"
                    @click="runButtonAction('copy')"
                >
                    <KamiIcon
                        name="copy"
                        :size="18"
                    />
                    COPIAR CÓDIGO
                </button>
                <button
                    type="button"
                    class="site-macro-folha__acao"
                    :disabled="buttonActionsIndex === 0 || savingDocument"
                    @click="runButtonAction('up')"
                >
                    <KamiIcon
                        name="arrow-up"
                        :size="18"
                    />
                    MOVER PARA CIMA
                </button>
                <button
                    type="button"
                    class="site-macro-folha__acao"
                    :disabled="buttonActionsIndex === buttons.length - 1 || savingDocument"
                    @click="runButtonAction('down')"
                >
                    <KamiIcon
                        name="arrow-down"
                        :size="18"
                    />
                    MOVER PARA BAIXO
                </button>
                <button
                    type="button"
                    class="site-macro-folha__acao"
                    :disabled="atButtonsLimit || savingDocument"
                    @click="runButtonAction('duplicate')"
                >
                    <KamiIcon
                        name="copy"
                        :size="18"
                    />
                    DUPLICAR
                </button>
                <button
                    type="button"
                    class="site-macro-folha__acao site-macro-folha__acao--perigo"
                    :disabled="savingDocument"
                    @click="runButtonAction('delete')"
                >
                    <KamiIcon
                        name="trash"
                        :size="18"
                    />
                    EXCLUIR
                </button>
            </KamiActionSheet>

            <KamiActionSheet
                :open="macroActionsOpen"
                label="AÇÕES DO MACRO"
                :title="detail?.name.toUpperCase() ?? ''"
                @close="macroActionsOpen = false"
            >
                <button
                    type="button"
                    class="site-macro-folha__acao site-macro-folha__acao--perigo"
                    @click="requestDeleteMacroFromMenu"
                >
                    <KamiIcon
                        name="trash"
                        :size="18"
                    />
                    EXCLUIR MACRO
                </button>
            </KamiActionSheet>
        </div>
    </NuxtLayout>
</template>
