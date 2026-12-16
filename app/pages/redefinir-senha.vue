<script lang="ts">
import { defineNuxtComponent, useHead } from '#app';
import { errorStatus, serverErrorMessage } from '~~/shared/utils/http-error';

const tokenPrefix = '#token=';
const maxPasswordBytes = 72;

function extractToken(hash: string): string {
    if (!hash.startsWith(tokenPrefix)) {
        return '';
    }

    try {
        return decodeURIComponent(hash.slice(tokenPrefix.length));
    } catch {
        return '';
    }
}

function passwordByteLength(value: string): number {
    return new TextEncoder().encode(value).length;
}

export default defineNuxtComponent({
    name: 'ResetPasswordPage',
    setup() {
        useHead({
            title: 'Redefinir senha - Kami',
            meta: [
                {
                    name: 'description',
                    content: 'Crie uma nova senha para a sua conta do Kami.'
                },
                { name: 'robots', content: 'noindex, nofollow' }
            ]
        });
    },
    data() {
        return {
            token: '',
            isValidating: true,
            isInvalid: false,
            isSubmitting: false,
            isSuccess: false,
            password: '',
            passwordConfirmation: '',
            validationErrorMessage: '',
            loadErrorMessage: '',
            errorMessage: ''
        };
    },
    computed: {
        formError(): string {
            return this.validationErrorMessage || this.errorMessage;
        }
    },
    methods: {
        async validateToken(): Promise<void> {
            const extracted = extractToken(window.location.hash);

            window.history.replaceState(null, '', window.location.pathname + window.location.search);

            if (!extracted) {
                this.isInvalid = true;
                this.isValidating = false;
                return;
            }

            this.token = extracted;
            await this.confirmToken();
        },
        async confirmToken(): Promise<void> {
            this.loadErrorMessage = '';
            this.isValidating = true;

            try {
                const response = await $fetch<{ valid: boolean }>('/api/auth/reset-password/validate', {
                    method: 'POST',
                    body: { token: this.token }
                });

                if (!response || response.valid !== true) {
                    this.token = '';
                    this.isInvalid = true;
                }
            } catch (error) {
                const status = errorStatus(error);

                if (status === 503) {
                    this.loadErrorMessage = 'Serviço indisponível. Tente novamente em instantes.';
                } else if (status === 429) {
                    this.loadErrorMessage = 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
                } else if (status === 400) {
                    this.token = '';
                    this.isInvalid = true;
                } else {
                    this.loadErrorMessage = 'Não foi possível validar o link. Tente novamente.';
                }
            } finally {
                this.isValidating = false;
            }
        },
        async handleRetryValidation(): Promise<void> {
            if (this.isValidating) {
                return;
            }

            if (!this.token) {
                this.isInvalid = true;
                return;
            }

            await this.confirmToken();
        },
        validatePasswords(): boolean {
            this.validationErrorMessage = '';

            if (this.password.length < 8) {
                this.validationErrorMessage = 'A nova senha precisa ter pelo menos 8 caracteres.';
                return false;
            }

            if (passwordByteLength(this.password) > maxPasswordBytes) {
                this.validationErrorMessage = 'A nova senha precisa ter no máximo 72 bytes.';
                return false;
            }

            if (this.password !== this.passwordConfirmation) {
                this.validationErrorMessage = 'As senhas não coincidem.';
                return false;
            }

            return true;
        },
        async handleSubmit(): Promise<void> {
            if (this.isSubmitting) {
                return;
            }

            this.errorMessage = '';

            if (!this.validatePasswords()) {
                return;
            }

            this.isSubmitting = true;

            try {
                await $fetch('/api/auth/reset-password', {
                    method: 'POST',
                    body: {
                        token: this.token,
                        password: this.password,
                        confirmation: this.passwordConfirmation
                    }
                });

                this.isSuccess = true;
                this.token = '';
            } catch (error) {
                const status = errorStatus(error);
                const message = serverErrorMessage(error);

                if (status === 429) {
                    this.errorMessage = 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
                } else if (status === 503) {
                    this.errorMessage = 'Serviço indisponível. Tente novamente em instantes.';
                } else if (status === 400 && message && message.includes('Link inválido')) {
                    this.token = '';
                    this.isInvalid = true;
                } else {
                    this.errorMessage = message ?? 'Não foi possível redefinir a senha. Tente novamente.';
                }
            } finally {
                this.isSubmitting = false;
            }
        }
    },
    mounted(): void {
        void this.validateToken();
    }
});
</script>

<template>
    <div class="site-container site-auth">
        <div class="site-auth__interno">
            <div class="site-auth__texto">
                <p class="site-eyebrow">ÁREA DO JOGADOR</p>
                <h1 class="site-auth__titulo">REDEFINA SUA SENHA.</h1>
                <p class="site-prosa site-auth__descricao">
                    Escolha uma nova senha para a sua conta. O link de redefinição é pessoal e expira após o uso.
                </p>
                <p class="site-auth__nota">Se você recarregar esta página, o link se perde. Peça um novo envio.</p>
            </div>

            <KamiPanel
                label="NOVA SENHA"
                code="AUTH"
            >
                <div
                    v-if="isValidating"
                    class="site-auth__estado"
                >
                    <KamiLoading text="VALIDANDO LINK..." />
                </div>

                <div
                    v-else-if="isInvalid"
                    class="site-auth__estado"
                >
                    <p class="site-auth__sucesso">LINK INVÁLIDO OU EXPIRADO.</p>
                    <p class="site-prosa site-auth__descricao">
                        Este link não vale mais. Solicite uma nova redefinição para continuar.
                    </p>
                    <div class="site-auth__acoes">
                        <KamiButton
                            variant="primary"
                            size="lg"
                            to="/esqueci-senha"
                            block
                        >
                            SOLICITAR NOVO LINK
                        </KamiButton>
                    </div>
                </div>

                <div
                    v-else-if="loadErrorMessage"
                    class="site-auth__estado"
                >
                    <p
                        class="site-auth__erro"
                        role="alert"
                    >
                        {{ loadErrorMessage }}
                    </p>
                    <div class="site-auth__acoes">
                        <KamiButton
                            variant="primary"
                            size="lg"
                            type="button"
                            block
                            :disabled="isValidating"
                            @click="handleRetryValidation"
                        >
                            TENTAR NOVAMENTE
                        </KamiButton>
                        <NuxtLink
                            class="site-auth__link"
                            to="/esqueci-senha"
                        >
                            SOLICITAR NOVO LINK
                        </NuxtLink>
                    </div>
                </div>

                <div
                    v-else-if="isSuccess"
                    class="site-auth__estado"
                >
                    <p
                        class="site-auth__sucesso"
                        role="status"
                    >
                        SENHA REDEFINIDA.
                    </p>
                    <p class="site-prosa site-auth__descricao">Sua senha foi trocada. Entre com a nova senha.</p>
                    <div class="site-auth__acoes">
                        <KamiButton
                            variant="primary"
                            size="lg"
                            to="/entrar"
                            block
                        >
                            ENTRAR
                        </KamiButton>
                    </div>
                </div>

                <div
                    v-else
                    class="site-auth__form"
                    role="form"
                    aria-label="Redefinir senha"
                >
                    <div :class="['kami-field', { 'kami-field--invalid': formError }]">
                        <label
                            class="kami-field__label kami-field__label--required"
                            for="redefinir-senha"
                        >
                            NOVA SENHA
                        </label>
                        <input
                            id="redefinir-senha"
                            v-model="password"
                            class="kami-input"
                            type="password"
                            name="password"
                            autocomplete="new-password"
                            minlength="8"
                            required
                            :aria-describedby="
                                formError ? 'redefinir-senha-dica redefinir-erro' : 'redefinir-senha-dica'
                            "
                            :aria-invalid="Boolean(formError)"
                            @keydown.enter.prevent="handleSubmit"
                        />
                        <p
                            id="redefinir-senha-dica"
                            class="kami-field__hint"
                        >
                            Mínimo de 8 caracteres e máximo de 72 bytes.
                        </p>
                    </div>

                    <div :class="['kami-field', { 'kami-field--invalid': formError }]">
                        <label
                            class="kami-field__label kami-field__label--required"
                            for="redefinir-senha-confirmacao"
                        >
                            CONFIRMAR NOVA SENHA
                        </label>
                        <input
                            id="redefinir-senha-confirmacao"
                            v-model="passwordConfirmation"
                            class="kami-input"
                            type="password"
                            name="passwordConfirmation"
                            autocomplete="new-password"
                            minlength="8"
                            required
                            :aria-invalid="Boolean(formError)"
                            :aria-describedby="formError ? 'redefinir-erro' : undefined"
                            @keydown.enter.prevent="handleSubmit"
                        />
                    </div>

                    <p
                        v-if="formError"
                        id="redefinir-erro"
                        class="kami-field__error site-auth__erro"
                        role="alert"
                    >
                        {{ formError }}
                    </p>

                    <KamiButton
                        variant="primary"
                        size="lg"
                        type="button"
                        block
                        :disabled="isSubmitting"
                        @click="handleSubmit"
                    >
                        {{ isSubmitting ? 'REDEFININDO...' : 'REDEFINIR SENHA' }}
                    </KamiButton>

                    <NuxtLink
                        class="site-auth__link"
                        to="/esqueci-senha"
                    >
                        SOLICITAR NOVO LINK
                    </NuxtLink>
                </div>
            </KamiPanel>
        </div>
    </div>
</template>
