<script lang="ts">
import { defineNuxtComponent, navigateTo, useHead, useRequestURL } from '#app';
import { computed, type PropType } from 'vue';
import type { AuthResponse } from '~~/shared/types/auth';
import type {
    MacroButton,
    MacroExecutionResult,
    MacroExecutionStatus,
    MacroQuota,
    MacroSheetCloneResponse,
    MacroTraceEntry
} from '~~/shared/types/macro';
import type { SheetDetail, SheetQuota } from '~~/shared/types/sheet';
import { MACRO_TRACE_MAX } from '~~/shared/constants/macro';
import { errorStatus, serverErrorCode, serverErrorMessage } from '~~/shared/utils/http-error';
import { firstSheetImage } from '~~/shared/utils/sheet-preview';
import { sheetPath, sheetUrl } from '~~/shared/utils/sheet-url';
import { connectRealtime, onMacroExecutionEvents } from '~/utils/realtime';
import { historyEntryFromResult, recordMacroHistory } from '~/utils/macro-history';
import { notify } from '~/utils/notify';

export default defineNuxtComponent({
    name: 'KamiPublicSheetView',
    props: {
        sheet: {
            type: Object as PropType<SheetDetail | null>,
            default: null
        },
        requiresPassword: {
            type: Boolean,
            default: false
        },
        unavailable: {
            type: Boolean,
            default: false
        },
        userId: {
            type: Number,
            required: true
        },
        sheetName: {
            type: String,
            required: true
        },
        preferredId: {
            type: Number as PropType<number | null>,
            default: null
        }
    },
    setup(props) {
        const requestUrl = useRequestURL();
        const siteUrl = requestUrl.origin.replace(/\/+$/, '');
        const fallbackImage = `${siteUrl}/marca/logo-256.webp`;

        const sheetName = computed(() => props.sheet?.name ?? props.sheetName);
        const creatorName = computed(() => props.sheet?.creatorName?.trim() || null);
        const title = computed(() => (props.sheet ? `${sheetName.value} - Kami` : 'Ficha - Kami'));
        const ogTitle = computed(() =>
            props.sheet ? `Ficha "${sheetName.value}" - Kami` : 'Kami - Ficha de personagem'
        );
        const description = computed(() => {
            if (!props.sheet) {
                return 'Ficha de personagem compartilhada no Kami.';
            }

            return creatorName.value
                ? `Criada por: ${creatorName.value}. Ficha de personagem compartilhada no Kami.`
                : 'Ficha de personagem compartilhada no Kami.';
        });
        const image = computed(() => (props.sheet ? firstSheetImage(props.sheet.attributes) : null) ?? fallbackImage);
        const imageAlt = computed(() =>
            props.sheet ? `Imagem da ficha "${sheetName.value}"` : 'Kami - fichas de RPG personalizáveis'
        );
        const canonicalUrl = computed(() => {
            const path = sheetUrl(props.sheet?.userId ?? props.userId, sheetName.value, props.preferredId ?? undefined);

            return `${siteUrl}${path}`;
        });
        const meta = computed(() => {
            const entries = [
                { name: 'description', content: description.value },
                { name: 'robots', content: 'noindex, nofollow' },
                { property: 'og:type', content: 'website' },
                { property: 'og:site_name', content: 'Kami' },
                { property: 'og:title', content: ogTitle.value },
                { property: 'og:description', content: description.value },
                { property: 'og:url', content: canonicalUrl.value },
                { property: 'og:image', content: image.value },
                { property: 'og:image:alt', content: imageAlt.value },
                { property: 'og:locale', content: 'pt_BR' }
            ];

            if (image.value === fallbackImage) {
                entries.push(
                    { property: 'og:image:type', content: 'image/webp' },
                    { property: 'og:image:width', content: '256' },
                    { property: 'og:image:height', content: '256' }
                );
            }

            entries.push(
                { name: 'twitter:card', content: 'summary' },
                { name: 'twitter:title', content: ogTitle.value },
                { name: 'twitter:description', content: description.value },
                { name: 'twitter:image', content: image.value }
            );

            return entries;
        });

        useHead({
            title,
            link: computed(() => [{ rel: 'canonical', href: canonicalUrl.value }]),
            meta
        });
    },
    data() {
        return {
            password: '',
            passwordError: '',
            submitting: false,
            visitorExecutionOpen: false,
            visitorExecutionStatus: 'running' as MacroExecutionStatus,
            visitorExecutionButton: null as MacroButton | null,
            visitorExecutionMacroName: '',
            visitorExecutionResult: null as MacroExecutionResult | null,
            visitorExecutionId: '',
            visitorTrace: [] as MacroTraceEntry[],
            visitorExecutionFrozen: false,
            visitorPendingTrace: [] as MacroTraceEntry[],
            visitorExecutionTimer: null as ReturnType<typeof setTimeout> | null,
            macroCleanup: null as (() => void) | null,
            cloneOpen: false,
            cloneBusy: false,
            cloneQuotaLine: '',
            cloneError: ''
        };
    },
    computed: {
        macroCount(): number {
            return (this.sheet?.attributes.sections ?? []).filter(section => section.type === 6).length;
        },
        macroCloneCounts(): { cloneable: number; protected: number; missing: number } {
            let cloneable = 0;
            let protectedCount = 0;
            let missing = 0;
            const bindings = this.sheet?.macros ?? [];

            for (const section of this.sheet?.attributes.sections ?? []) {
                if (section.type !== 6) {
                    continue;
                }

                const attribute = section.attributes.find(item => item.type === 7);
                const raw = attribute?.value as { macroId?: unknown } | undefined;
                const macroId =
                    typeof raw?.macroId === 'number' && Number.isInteger(raw.macroId) && raw.macroId > 0
                        ? raw.macroId
                        : 0;
                const binding = macroId > 0 ? bindings.find(item => item.macroId === macroId) : undefined;
                const copied = Boolean(binding && !binding.protected && !binding.missing && binding.macro?.document);

                if (copied) {
                    cloneable += 1;
                } else if (binding?.protected) {
                    protectedCount += 1;
                } else {
                    missing += 1;
                }
            }

            return { cloneable, protected: protectedCount, missing };
        },
        cloneWarning(): { title: string; text: string } | null {
            if (this.macroCount <= 0) {
                return null;
            }

            const { cloneable, protected: protectedCount, missing } = this.macroCloneCounts;
            const parts: string[] = [];

            if (cloneable === 1) {
                parts.push(
                    'Esta ficha usa 1 documento Macro. Ele será copiado como macro privado na sua conta (nome Ficha - Seção) e contará na cota de documentos Macro.'
                );
            } else if (cloneable > 1) {
                parts.push(
                    `Esta ficha usa ${cloneable} documentos Macro. Eles serão copiados como macros privados na sua conta (nome Ficha - Seção) e contarão na cota de documentos Macro.`
                );
            } else {
                parts.push('Nenhum macro desta ficha poderá ser copiado.');
            }

            if (protectedCount === 1) {
                parts.push('1 macro protegido (privado ou com senha) não será copiado e ficará indisponível na cópia.');
            } else if (protectedCount > 1) {
                parts.push(
                    `${protectedCount} macros protegidos (privados ou com senha) não serão copiados e ficarão indisponíveis na cópia.`
                );
            }

            if (missing === 1) {
                parts.push('1 macro não existe mais e também ficará indisponível na cópia.');
            } else if (missing > 1) {
                parts.push(`${missing} macros não existem mais e também ficarão indisponíveis na cópia.`);
            }

            return {
                title:
                    cloneable > 0
                        ? cloneable === 1
                            ? '1 MACRO SERÁ CLONADO'
                            : `${cloneable} MACROS SERÃO CLONADOS`
                        : 'NENHUM MACRO SERÁ CLONADO',
                text: parts.join(' ')
            };
        },
        cloneDefaultName(): string {
            const base = this.sheet?.name ?? '';

            return `${base} (cópia)`.slice(0, 32).trim();
        }
    },
    mounted() {
        connectRealtime();
        this.macroCleanup = onMacroExecutionEvents({
            started: event => {
                if (!this.sheet || event.sheetId !== this.sheet.id) {
                    return;
                }

                const wasOpen = this.visitorExecutionOpen;

                this.visitorExecutionId = event.executionId;

                if (wasOpen) {
                    this.visitorExecutionFrozen = true;
                    this.visitorPendingTrace = [];
                    return;
                }

                this.visitorExecutionFrozen = false;
                this.visitorPendingTrace = [];
                this.visitorExecutionOpen = false;
                this.scheduleVisitorOpen();
                this.visitorExecutionStatus = 'running';
                this.visitorExecutionMacroName = event.macroName;
                this.visitorExecutionButton = {
                    id: event.buttonId,
                    name: event.buttonName,
                    blocks: []
                };
                this.visitorTrace = [];
                this.visitorExecutionResult = null;
            },
            step: event => {
                if (!this.sheet || event.sheetId !== this.sheet.id || event.executionId !== this.visitorExecutionId) {
                    return;
                }

                if (this.visitorExecutionFrozen) {
                    const pending = new Map(this.visitorPendingTrace.map(entry => [entry.index, entry]));

                    for (const entry of event.steps ?? []) {
                        pending.set(entry.index, entry);
                    }

                    this.visitorPendingTrace = [...pending.values()]
                        .sort((a, b) => a.index - b.index)
                        .slice(-MACRO_TRACE_MAX);
                    return;
                }

                const byIndex = new Map(this.visitorTrace.map(entry => [entry.index, entry]));

                for (const entry of event.steps ?? []) {
                    byIndex.set(entry.index, entry);
                }

                this.visitorTrace = [...byIndex.values()].sort((a, b) => a.index - b.index).slice(-MACRO_TRACE_MAX);
                this.visitorExecutionResult = {
                    status: 'error',
                    steps: this.visitorTrace.length,
                    resultText: '',
                    trace: this.visitorTrace,
                    changes: []
                };
            },
            finished: event => {
                if (!this.sheet || event.sheetId !== this.sheet.id || event.executionId !== this.visitorExecutionId) {
                    return;
                }

                this.clearVisitorOpenTimer();

                const wasFrozen = this.visitorExecutionFrozen;

                this.visitorExecutionStatus = event.status;
                this.visitorExecutionMacroName = event.macroName || this.visitorExecutionMacroName;
                this.visitorExecutionButton = {
                    id: event.buttonId,
                    name: event.buttonName,
                    blocks: []
                };
                this.visitorTrace = (
                    event.trace?.length ? event.trace : wasFrozen ? this.visitorPendingTrace : this.visitorTrace
                ).slice(-MACRO_TRACE_MAX);
                this.visitorExecutionFrozen = false;
                this.visitorPendingTrace = [];
                this.visitorExecutionResult = {
                    status: event.status === 'ok' ? 'ok' : 'error',
                    steps: event.steps ?? this.visitorTrace.length,
                    resultText: event.resultText ?? '',
                    resultValue: event.resultValue,
                    roll: event.roll,
                    trace: this.visitorTrace,
                    changes: event.changes ?? [],
                    error: event.error
                };
                this.visitorExecutionOpen = true;

                if (event.status === 'ok') {
                    const occurredAt = Date.parse(event.occurredAt);

                    recordMacroHistory(
                        event.macroId,
                        historyEntryFromResult(
                            { id: event.buttonId, name: event.buttonName },
                            this.visitorExecutionResult,
                            Number.isFinite(occurredAt) ? occurredAt : Date.now(),
                            event.executionId
                        )
                    );
                }
            }
        });
    },
    beforeUnmount() {
        this.clearVisitorOpenTimer();
        this.macroCleanup?.();
        this.macroCleanup = null;
    },
    methods: {
        accessUrl(): string {
            const path = `/api/ficha/${this.userId}/${encodeURIComponent(this.sheetName)}/acesso`;

            return this.preferredId ? `${path}?id=${this.preferredId}` : path;
        },
        scheduleVisitorOpen(): void {
            this.clearVisitorOpenTimer();

            const executionId = this.visitorExecutionId;

            this.visitorExecutionTimer = setTimeout(() => {
                this.visitorExecutionTimer = null;

                if (this.visitorExecutionId === executionId && this.visitorExecutionStatus === 'running') {
                    this.visitorExecutionOpen = true;
                }
            }, 1200);
        },
        clearVisitorOpenTimer(): void {
            if (this.visitorExecutionTimer !== null) {
                clearTimeout(this.visitorExecutionTimer);
                this.visitorExecutionTimer = null;
            }
        },
        closeVisitorExecution(): void {
            this.clearVisitorOpenTimer();
            this.visitorExecutionOpen = false;
            this.visitorExecutionStatus = 'running';
            this.visitorExecutionButton = null;
            this.visitorExecutionMacroName = '';
            this.visitorExecutionResult = null;
            this.visitorExecutionId = '';
            this.visitorTrace = [];
            this.visitorExecutionFrozen = false;
            this.visitorPendingTrace = [];
        },
        quotaPart(used: number, limit: number | null, isPremium: boolean, label: string, delta: number): string {
            return isPremium
                ? `${label} ILIMITADO`
                : `${label} ${used}/${limit ?? used} → ${used + delta}/${limit ?? used + delta}`;
        },
        async loadCloneQuotaLine(): Promise<void> {
            try {
                const [sheets, macros] = await Promise.all([
                    $fetch<SheetQuota>('/api/fichas/limite'),
                    $fetch<MacroQuota>('/api/macros/limite')
                ]);

                this.cloneQuotaLine = `${this.quotaPart(sheets.used, sheets.limit, sheets.isPremium, 'FICHAS', 1)} · ${this.quotaPart(macros.used, macros.limit, macros.isPremium, 'MACROS', this.macroCloneCounts.cloneable)}`;
            } catch {
                this.cloneQuotaLine = '';
            }
        },
        async openClone(): Promise<void> {
            if (!this.sheet || this.cloneBusy) {
                return;
            }

            this.cloneError = '';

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

            await this.loadCloneQuotaLine();
            this.cloneOpen = true;
        },
        closeClone(): void {
            if (!this.cloneBusy) {
                this.cloneOpen = false;
                this.cloneError = '';
            }
        },
        async confirmClone(name: string): Promise<void> {
            if (!this.sheet || this.cloneBusy) {
                return;
            }

            const trimmed = name.trim();

            if (!trimmed || trimmed.length > 32 || /['$%]/.test(trimmed)) {
                this.cloneError = 'O nome da ficha deve ter de 1 a 32 caracteres, sem aspas simples, cifrão ou %.';
                notify.error(this.cloneError);
                return;
            }

            this.cloneBusy = true;
            this.cloneError = '';

            try {
                const path = `/api/ficha/${this.userId}/${encodeURIComponent(this.sheetName)}/clonar${this.preferredId ? `?id=${this.preferredId}` : ''}`;
                const result = await $fetch<MacroSheetCloneResponse>(path, {
                    method: 'POST',
                    body: {
                        name: trimmed,
                        ...(this.macroCount > 0 ? { confirmMacroClones: true } : {})
                    }
                });

                this.cloneOpen = false;
                notify.success('FICHA CLONADA.');
                await navigateTo(sheetPath(result.sheet.userId, result.sheet.name));
            } catch (error) {
                const status = errorStatus(error);
                const code = serverErrorCode(error);

                if (status === 401) {
                    this.cloneOpen = false;
                    await navigateTo(`/entrar?redirecionar=${encodeURIComponent(this.$route.fullPath)}`);
                    return;
                }

                if (code === 'macro_clone_confirmation_required') {
                    this.cloneError = 'Confirme que os macros serão clonados para continuar.';
                } else if (code === 'macro_limit_reached' || code === 'sheet_limit_reached') {
                    this.cloneError =
                        serverErrorMessage(error) ??
                        (code === 'macro_limit_reached'
                            ? 'Você atingiu o limite de macros. Exclua um macro para clonar a ficha.'
                            : 'Você atingiu o limite de fichas.');
                    void this.loadCloneQuotaLine();
                } else if (code === 'sheet_name_taken') {
                    this.cloneError = serverErrorMessage(error) ?? 'Você já tem uma ficha com esse nome.';
                } else if (status === 404 || code === 'sheet_not_found') {
                    this.cloneError = 'Esta ficha não está disponível para clonagem.';
                } else {
                    this.cloneError = serverErrorMessage(error) ?? 'Não foi possível clonar a ficha.';
                }

                notify.error(this.cloneError);
            } finally {
                this.cloneBusy = false;
            }
        },
        async submitPassword(): Promise<void> {
            if (this.submitting || !this.password) {
                return;
            }

            this.submitting = true;
            this.passwordError = '';

            try {
                await $fetch(this.accessUrl(), {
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
                    this.passwordError = 'Ficha não encontrada.';
                } else {
                    this.passwordError = 'Não foi possível liberar a ficha. Tente novamente.';
                }
            } finally {
                this.submitting = false;
            }
        }
    }
});
</script>

<template>
    <div class="site-container site-ficha-publica">
        <KamiEmptyState
            v-if="unavailable"
            title="FICHA INDISPONÍVEL"
            description="Não foi possível carregar esta ficha agora. Tente novamente em instantes."
            error
        >
            <template #action>
                <KamiButton
                    to="/"
                    size="lg"
                >
                    VOLTAR AO KAMI
                </KamiButton>
            </template>
        </KamiEmptyState>

        <section
            v-else-if="requiresPassword"
            class="site-ficha-publica__acesso"
            aria-labelledby="ficha-protegida-titulo"
        >
            <p class="site-eyebrow">FICHA PROTEGIDA</p>
            <h1
                id="ficha-protegida-titulo"
                class="site-ficha-publica__titulo"
            >
                Esta ficha precisa de senha.
            </h1>
            <p class="site-prosa site-ficha-publica__texto">
                Peça a senha a quem compartilhou o link. O acesso fica liberado por uma hora neste navegador.
            </p>

            <form
                class="site-ficha-publica__form"
                @submit.prevent="submitPassword"
            >
                <label
                    class="kami-field__label"
                    for="ficha-senha"
                >
                    SENHA
                </label>
                <input
                    id="ficha-senha"
                    v-model="password"
                    class="kami-input"
                    type="password"
                    autocomplete="current-password"
                    maxlength="128"
                    required
                />
                <p
                    v-if="passwordError"
                    class="site-ficha-publica__erro"
                    role="alert"
                >
                    {{ passwordError }}
                </p>
                <KamiButton
                    type="submit"
                    variant="primary"
                    size="lg"
                    :disabled="submitting || !password"
                >
                    {{ submitting ? 'VERIFICANDO...' : 'ABRIR FICHA' }}
                </KamiButton>
            </form>
        </section>

        <template v-else-if="sheet">
            <header class="site-ficha-publica__topo">
                <div>
                    <p class="site-eyebrow">FICHA PÚBLICA</p>
                    <h1 class="site-ficha-publica__titulo">{{ sheet.name }}</h1>
                    <p class="site-ficha-publica__tutorial">
                        <KamiTutorialLink
                            to="/tutoriais/ler-e-compartilhar-ficha"
                            label="COMO FUNCIONA A FICHA PÚBLICA"
                        />
                    </p>
                </div>
                <div class="site-ficha-publica__selos">
                    <KamiRealtimeChip />
                    <KamiChip
                        v-if="sheet.isLive"
                        status="live"
                    >
                        AO VIVO
                    </KamiChip>
                    <KamiButton
                        size="sm"
                        @click="openClone"
                    >
                        CLONAR FICHA
                    </KamiButton>
                </div>
            </header>

            <KamiSheetView
                :name="sheet.name"
                :attributes="sheet.attributes"
                :layout="sheet.layout"
                :macro-bindings="sheet.macros ?? []"
                :macro-owner="false"
                view-mode="documento"
                :show-toggle="false"
            />

            <KamiMacroExecutionModal
                v-model:open="visitorExecutionOpen"
                :status="visitorExecutionStatus"
                :button="visitorExecutionButton"
                :macro-name="visitorExecutionMacroName"
                :result="visitorExecutionResult"
                mode="visitor"
                @close="closeVisitorExecution"
                @update:open="
                    value => {
                        if (!value) {
                            closeVisitorExecution();
                        }
                    }
                "
            />

            <KamiMacroCloneModal
                v-model:open="cloneOpen"
                title="CLONAR FICHA PÚBLICA"
                description="A cópia será privada, sem senha, e poderá ser editada livremente."
                :default-name="cloneDefaultName"
                confirm-label="CLONAR FICHA"
                :warning="cloneWarning"
                :quota-line="cloneQuotaLine"
                :require-confirm="macroCount > 0"
                :busy="cloneBusy"
                @confirm="confirmClone"
                @close="closeClone"
            />
            <p
                v-if="cloneError"
                class="site-ficha-publica__erro"
                role="alert"
            >
                {{ cloneError }}
            </p>

            <footer class="site-ficha-publica__rodape">
                <span>FICHA COMPARTILHADA NO KAMI</span>
                <KamiButton
                    to="/"
                    size="sm"
                >
                    CONHECER O KAMI
                </KamiButton>
            </footer>
        </template>
    </div>
</template>
