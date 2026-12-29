<script lang="ts">
import { defineComponent, type PropType } from 'vue';
import type { LandingContent } from '~~/shared/content/landing/pt-br';
import type { MacroButton, MacroExecutionResult, MacroExecutionStatus } from '~~/shared/types/macro';
import { runMacroExecution, type MacroExecutionHandle } from '~/utils/macro-execution';

type SampleData = LandingContent['sample'];

export default defineComponent({
    name: 'KamiSampleSheet',
    props: {
        data: {
            type: Object as PropType<SampleData>,
            required: true
        }
    },
    data() {
        return {
            execOpen: false,
            execStatus: 'running' as MacroExecutionStatus,
            execButton: null as MacroButton | null,
            execMacroName: '',
            execResult: null as MacroExecutionResult | null,
            execHandle: null as MacroExecutionHandle | null
        };
    },
    computed: {
        executingButtonId(): string | null {
            if (!this.execOpen || this.execStatus !== 'running') {
                return null;
            }

            return this.execButton?.id ?? null;
        }
    },
    beforeUnmount() {
        this.execHandle?.cancel();
        this.execHandle = null;
    },
    methods: {
        runButton(button: MacroButton, macroName: string): void {
            this.execHandle?.cancel();
            this.execButton = button;
            this.execMacroName = macroName;
            this.execResult = null;
            this.execStatus = 'running';
            this.execOpen = true;

            const handle = runMacroExecution({
                button,
                sheet: this.data.attributes
            });

            this.execHandle = handle;

            void handle.then(outcome => {
                if (this.execHandle !== handle) {
                    return;
                }

                this.execHandle = null;
                this.execStatus = outcome.status;
                this.execResult = outcome.result ?? null;
            });
        },
        handleMacroExecute(payload: { button: MacroButton; macroName: string }): void {
            this.runButton(payload.button, payload.macroName);
        },
        handleMacroRerun(): void {
            if (this.execButton) {
                this.runButton(this.execButton, this.execMacroName);
            }
        },
        handleMacroCancel(): void {
            this.execHandle?.cancel();
        },
        closeMacroExecution(): void {
            this.execHandle?.cancel();
            this.execHandle = null;
            this.execOpen = false;
        }
    }
});
</script>

<template>
    <KamiPanel class="site-ficha">
        <div class="site-ficha__selo">
            <KamiTag class="site-ficha__tag">AMOSTRA</KamiTag>
            <span class="site-ficha__etiqueta">{{ data.tag }}</span>
        </div>

        <KamiSheetView
            :name="data.name"
            :attributes="data.attributes"
            :layout="data.layout"
            :macro-bindings="data.macroBindings"
            macro-owner
            :executing-macro-button-id="executingButtonId"
            view-mode="documento"
            :show-toggle="false"
            @macro-execute="handleMacroExecute"
            @macro-cancel-execute="handleMacroCancel"
        />

        <footer class="site-ficha__rodape">
            <span>{{ data.footer }}</span>
            <span>FICHA DE EXEMPLO</span>
        </footer>

        <KamiMacroExecutionModal
            :open="execOpen"
            :status="execStatus"
            :button="execButton"
            :macro-name="execMacroName"
            :result="execResult"
            mode="standalone"
            @update:open="execOpen = $event"
            @cancel="handleMacroCancel"
            @rerun="handleMacroRerun"
            @close="closeMacroExecution"
        />
    </KamiPanel>
</template>
