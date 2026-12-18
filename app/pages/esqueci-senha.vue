<script lang="ts">
import { defineNuxtComponent, useHead, useRuntimeConfig } from '#app';
import { errorStatus, serverErrorCode, serverErrorMessage } from '~~/shared/utils/http-error';

const supportLimitFallback = 'O limite de pedidos para este e-mail foi atingido. Fale com o suporte no Discord.';

export default defineNuxtComponent({
    name: 'ForgotPasswordPage',
    setup() {
        const config = useRuntimeConfig();

        useHead({
            title: 'Esqueci minha senha - Kami',
            meta: [
                {
                    name: 'description',
                    content: 'Receba as instruções para redefinir a senha da sua conta do Kami.'
                },
                { name: 'robots', content: 'noindex, nofollow' }
            ]
        });

        return {
            supportUrl: String(config.public.discordInvite || '/suporte')
        };
    },
    data() {
        return {
            email: '',
            isSubmitting: false,
            isSuccess: false,
            needsSupport: false,
            errorMessage: ''
        };
    },
    computed: {
        isSupportExternal(): boolean {
            return this.supportUrl.startsWith('https://') || this.supportUrl.startsWith('http://');
        }
    },
    methods: {
        async handleSubmit(): Promise<void> {
            if (this.isSubmitting) {
                return;
            }

            this.errorMessage = '';
            this.needsSupport = false;

            if (!this.email.trim()) {
                this.errorMessage = 'Informe um e-mail válido.';
                return;
            }

            this.isSubmitting = true;

            try {
                await $fetch('/api/auth/forgot-password', {
                    method: 'POST',
                    body: { email: this.email.trim() }
                });

                this.isSuccess = true;
            } catch (error) {
                const status = errorStatus(error);

                if (status === 429) {
                    const code = serverErrorCode(error);

                    if (code === 'password_reset_daily_limit' || code === 'email_limit_reached') {
                        this.errorMessage = serverErrorMessage(error) ?? supportLimitFallback;
                        this.needsSupport = true;
                    } else {
                        this.errorMessage = 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
                    }
                } else if (status === 503) {
                    this.errorMessage = 'Serviço indisponível. Tente novamente em instantes.';
                } else if (status === 400) {
                    this.errorMessage = serverErrorMessage(error) ?? 'Informe um e-mail válido.';
                } else {
                    this.errorMessage =
                        serverErrorMessage(error) ?? 'Não foi possível enviar as instruções. Tente novamente.';
                }
            } finally {
                this.isSubmitting = false;
            }
        },
        handleRetry(): void {
            this.isSuccess = false;
            this.needsSupport = false;
            this.errorMessage = '';
        }
    }
});
</script>

<template>
    <div class="site-container site-auth">
        <div class="site-auth__interno">
            <div class="site-auth__texto">
                <p class="site-eyebrow">ÁREA DO JOGADOR</p>
                <h1 class="site-auth__titulo">ESQUECI MINHA SENHA.</h1>
                <p class="site-prosa site-auth__descricao">
                    Informe o e-mail da sua conta e enviaremos as instruções para criar uma nova senha.
                </p>
                <p class="site-auth__nota">
                    Por segurança, a confirmação é a mesma exista ou não uma conta com esse e-mail.
                </p>
            </div>

            <KamiPanel
                label="RECUPERAÇÃO"
                code="AUTH"
            >
                <div
                    v-if="isSuccess"
                    class="site-auth__estado"
                >
                    <p
                        class="site-auth__sucesso"
                        role="status"
                    >
                        Se o e-mail estiver cadastrado, enviaremos as instruções para redefinir a senha.
                    </p>
                    <p class="site-auth__dica">
                        Não encontrou a mensagem? Verifique também as pastas de spam e lixo eletrônico e marque o e-mail
                        como confiável.
                    </p>
                    <div class="site-auth__acoes">
                        <KamiButton
                            variant="default"
                            size="lg"
                            type="button"
                            block
                            @click="handleRetry"
                        >
                            ENVIAR NOVAMENTE
                        </KamiButton>
                        <NuxtLink
                            class="site-auth__link"
                            to="/entrar"
                        >
                            VOLTAR PARA ENTRAR
                        </NuxtLink>
                    </div>
                </div>

                <div
                    v-else
                    class="site-auth__form"
                    role="form"
                    aria-label="Recuperar senha"
                >
                    <div :class="['kami-field', { 'kami-field--invalid': errorMessage }]">
                        <label
                            class="kami-field__label kami-field__label--required"
                            for="esqueci-email"
                        >
                            E-MAIL
                        </label>
                        <input
                            id="esqueci-email"
                            v-model="email"
                            class="kami-input"
                            type="email"
                            name="email"
                            autocomplete="email"
                            required
                            :aria-invalid="Boolean(errorMessage)"
                            :aria-describedby="errorMessage ? 'esqueci-erro' : undefined"
                            @keydown.enter.prevent="handleSubmit"
                        />
                    </div>

                    <p
                        v-if="errorMessage"
                        id="esqueci-erro"
                        class="kami-field__error site-auth__erro"
                        role="alert"
                    >
                        {{ errorMessage }}
                    </p>

                    <div
                        v-if="needsSupport"
                        class="site-auth__suporte"
                    >
                        <p class="site-auth__suporte-texto">Precisa de ajuda? Fale com o suporte no Discord.</p>
                        <KamiButton
                            v-if="isSupportExternal"
                            variant="primary"
                            size="lg"
                            :href="supportUrl"
                            external
                            block
                        >
                            FALAR NO SUPORTE
                        </KamiButton>
                        <KamiButton
                            v-else
                            variant="primary"
                            size="lg"
                            to="/suporte"
                            block
                        >
                            FALAR NO SUPORTE
                        </KamiButton>
                    </div>

                    <KamiButton
                        variant="primary"
                        size="lg"
                        type="button"
                        block
                        :disabled="isSubmitting"
                        @click="handleSubmit"
                    >
                        {{ isSubmitting ? 'ENVIANDO...' : 'ENVIAR INSTRUÇÕES' }}
                    </KamiButton>

                    <NuxtLink
                        class="site-auth__link"
                        to="/entrar"
                    >
                        JÁ TENHO CONTA? ENTRAR
                    </NuxtLink>
                </div>
            </KamiPanel>
        </div>
    </div>
</template>
