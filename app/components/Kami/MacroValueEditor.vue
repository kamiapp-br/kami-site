<script lang="ts">
import { defineComponent, type PropType } from 'vue';
import type { MacroAttrProp, MacroValue } from '~~/shared/types/macro';

type NumericValue = Extract<MacroValue, { t: 'num' }>;

const valueTypes: Array<{ value: MacroValue['t']; label: string }> = [
    { value: 'num', label: 'Número' },
    { value: 'text', label: 'Texto' },
    { value: 'bool', label: 'Verdadeiro/falso' },
    { value: 'var', label: 'Variável' },
    { value: 'roll', label: 'Rolar dados' },
    { value: 'attr', label: 'Ler atributo' },
    { value: 'math', label: 'Conta' },
    { value: 'compare', label: 'Comparação' },
    { value: 'logic', label: 'E / ou' },
    { value: 'unary', label: 'Operação unária' },
    { value: 'minmax', label: 'Mínimo / máximo' },
    { value: 'concat', label: 'Juntar textos' },
    { value: 'convert', label: 'Converter' }
];

const arithOps = ['+', '-', '*', '/', '%'];
const compareOps = ['==', '!=', '>', '>=', '<', '<='];
const logicOps = ['and', 'or'];
const unaryOps = [
    { value: 'not', label: 'não' },
    { value: 'neg', label: 'sinal trocado' },
    { value: 'abs', label: 'valor absoluto' },
    { value: 'round', label: 'arredondar' },
    { value: 'floor', label: 'arredondar para baixo' },
    { value: 'ceil', label: 'arredondar para cima' }
];
const attrProps: Array<{ value: MacroAttrProp; label: string }> = [
    { value: 'value', label: 'valor' },
    { value: 'actual', label: 'atual (barra)' },
    { value: 'min', label: 'mínimo (barra)' },
    { value: 'max', label: 'máximo (barra)' },
    { value: 'count', label: 'quantidade (lista/status/tabela)' }
];

export function createDefaultValue(kind: MacroValue['t']): MacroValue {
    switch (kind) {
        case 'num':
            return { t: 'num', v: 0 };
        case 'text':
            return { t: 'text', v: '' };
        case 'bool':
            return { t: 'bool', v: true };
        case 'var':
            return { t: 'var', name: 'resultado' };
        case 'roll':
            return { t: 'roll', formula: '1d20' };
        case 'attr':
            return { t: 'attr', target: { section: '', attribute: '' } };
        case 'math':
            return { t: 'math', op: '+', l: { t: 'num', v: 0 }, r: { t: 'num', v: 0 } };
        case 'compare':
            return { t: 'compare', op: '==', l: { t: 'num', v: 0 }, r: { t: 'num', v: 0 } };
        case 'logic':
            return {
                t: 'logic',
                op: 'and',
                l: { t: 'bool', v: true },
                r: { t: 'bool', v: true }
            };
        case 'unary':
            return { t: 'unary', op: 'not', v: { t: 'num', v: 0 } };
        case 'minmax':
            return { t: 'minmax', op: 'max', l: { t: 'num', v: 0 }, r: { t: 'num', v: 0 } };
        case 'concat':
            return { t: 'concat', sep: ' ', parts: [{ t: 'text', v: '' }] };
        case 'convert':
            return { t: 'convert', to: 'number', v: { t: 'text', v: '0' } };
    }
}

let editorSequence = 0;

export default defineComponent({
    name: 'KamiMacroValueEditor',
    props: {
        modelValue: {
            type: Object as PropType<MacroValue>,
            required: true
        },
        label: {
            type: String,
            default: 'Valor'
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
        compact: {
            type: Boolean,
            default: false
        },
        simple: {
            type: Boolean,
            default: false
        },
        simpleCore: {
            type: Boolean,
            default: false
        }
    },
    emits: ['update:modelValue'],
    data() {
        editorSequence += 1;

        return {
            uid: `macro-valor-${editorSequence}`,
            advancedOpen: false,
            valueTypes,
            arithOps,
            compareOps,
            logicOps,
            unaryOps,
            attrProps
        };
    },
    computed: {
        kind(): MacroValue['t'] {
            return this.modelValue.t;
        },
        showFullEditor(): boolean {
            return !this.simple || this.advancedOpen;
        },
        isSimpleKind(): boolean {
            return this.isSimpleValue(this.modelValue);
        },

        complexSummary(): string {
            switch (this.kind) {
                case 'math':
                    return 'uma conta';
                case 'compare':
                    return 'uma comparação';
                case 'logic':
                    return 'uma comparação';
                case 'unary':
                    return 'uma operação';
                case 'minmax':
                    return 'o menor ou o maior';
                case 'concat':
                    return 'textos juntos';
                case 'convert':
                    return 'uma conversão';
                default:
                    return 'um valor';
            }
        },
        advancedButtonLabel(): string {
            if (this.advancedOpen) {
                return 'FECHAR';
            }

            return this.isSimpleKind ? 'AVANÇADO' : 'EDITAR';
        },
        sectionsList(): string[] {
            const known = this.sectionNames ?? [];

            return known.length ? known : Object.keys(this.attributeOptions ?? {});
        },
        attributeList(): string[] {
            if (this.modelValue.t !== 'attr') {
                return [];
            }

            return this.attributeOptions[this.modelValue.target.section] ?? [];
        },
        typeAriaLabel(): string {
            return `${this.label}: tipo do valor`;
        },
        leftAriaLabel(): string {
            return `${this.label}: valor esquerdo`;
        },
        rightAriaLabel(): string {
            return `${this.label}: valor direito`;
        },
        operatorAriaLabel(): string {
            if (this.kind === 'math') {
                return `${this.label}: operador matemático`;
            }

            if (this.kind === 'compare') {
                return `${this.label}: operador de comparação`;
            }

            if (this.kind === 'logic') {
                return `${this.label}: operador lógico`;
            }

            if (this.kind === 'minmax') {
                return `${this.label}: menor ou maior`;
            }

            return `${this.label}: operador`;
        }
    },
    methods: {
        isSimpleValue(value: MacroValue): boolean {
            return (
                value.t === 'num' ||
                value.t === 'text' ||
                value.t === 'roll' ||
                value.t === 'var' ||
                value.t === 'attr' ||
                value.t === 'bool'
            );
        },
        setPresetKind(kind: MacroValue['t']): void {
            if (kind === 'compare') {
                const left: MacroValue =
                    this.isSimpleValue(this.modelValue) && this.modelValue.t !== 'bool'
                        ? this.modelValue
                        : { t: 'var', name: '' };

                this.emitValue({ t: 'compare', op: '>=', l: left, r: { t: 'num', v: 0 } });
                return;
            }

            this.emitValue(createDefaultValue(kind));
        },
        toggleAdvanced(): void {
            this.advancedOpen = !this.advancedOpen;
        },
        emitValue(value: MacroValue): void {
            this.$emit('update:modelValue', value);
        },
        setKind(kind: MacroValue['t']): void {
            if (kind === this.kind) {
                return;
            }

            this.emitValue(createDefaultValue(kind));
        },
        setNumber(event: Event): void {
            const numericEvent = event.target as HTMLInputElement;
            const parsed = Number(numericEvent.value);
            const value: NumericValue = { t: 'num', v: Number.isFinite(parsed) ? parsed : 0 };

            this.emitValue(value);
        },
        patchText(text: string): void {
            if (this.modelValue.t === 'text') {
                this.emitValue({ t: 'text', v: text });
            }
        },
        patchBool(value: string): void {
            this.emitValue({ t: 'bool', v: value === 'true' });
        },
        patchVar(name: string): void {
            this.emitValue({ t: 'var', name });
        },
        patchRoll(formula: string): void {
            this.emitValue({ t: 'roll', formula });
        },
        patchAttrSection(section: string): void {
            if (this.modelValue.t !== 'attr') {
                return;
            }

            this.emitValue({
                t: 'attr',
                target: { section, attribute: this.modelValue.target.attribute },
                ...(this.modelValue.prop ? { prop: this.modelValue.prop } : {})
            });
        },
        patchAttrAttribute(attribute: string): void {
            if (this.modelValue.t !== 'attr') {
                return;
            }

            this.emitValue({
                t: 'attr',
                target: { section: this.modelValue.target.section, attribute },
                ...(this.modelValue.prop ? { prop: this.modelValue.prop } : {})
            });
        },
        patchAttrProp(prop: string): void {
            if (this.modelValue.t !== 'attr') {
                return;
            }

            this.emitValue({
                t: 'attr',
                target: { ...this.modelValue.target },
                ...(prop ? { prop: prop as MacroAttrProp } : {})
            });
        },
        patchBinary(patch: Partial<Extract<MacroValue, { t: 'math' | 'compare' | 'logic' | 'minmax' }>>): void {
            const current = this.modelValue;

            if (current.t !== 'math' && current.t !== 'compare' && current.t !== 'logic' && current.t !== 'minmax') {
                return;
            }

            this.emitValue({ ...current, ...patch } as MacroValue);
        },
        patchLeft(value: MacroValue): void {
            this.patchBinary({ l: value } as Partial<Extract<MacroValue, { t: 'math' }>>);
        },
        patchRight(value: MacroValue): void {
            this.patchBinary({ r: value } as Partial<Extract<MacroValue, { t: 'math' }>>);
        },
        patchUnaryOp(op: string): void {
            if (this.modelValue.t === 'unary') {
                this.emitValue({
                    t: 'unary',
                    op: op as Extract<MacroValue, { t: 'unary' }>['op'],
                    v: this.modelValue.v
                });
            }
        },
        patchUnaryValue(value: MacroValue): void {
            if (this.modelValue.t === 'unary') {
                this.emitValue({ t: 'unary', op: this.modelValue.op, v: value });
            }
        },
        patchConvertTo(to: string): void {
            if (this.modelValue.t === 'convert') {
                this.emitValue({
                    t: 'convert',
                    to: to as Extract<MacroValue, { t: 'convert' }>['to'],
                    v: this.modelValue.v
                });
            }
        },
        patchConvertValue(value: MacroValue): void {
            if (this.modelValue.t === 'convert') {
                this.emitValue({ t: 'convert', to: this.modelValue.to, v: value });
            }
        },
        patchConcat(patch: Partial<Extract<MacroValue, { t: 'concat' }>>): void {
            if (this.modelValue.t === 'concat') {
                this.emitValue({ ...this.modelValue, ...patch });
            }
        },
        addPart(): void {
            if (this.modelValue.t === 'concat') {
                this.patchConcat({ parts: [...this.modelValue.parts, { t: 'text', v: '' }] });
            }
        },
        removePart(index: number): void {
            if (this.modelValue.t !== 'concat') {
                return;
            }

            const parts = this.modelValue.parts.filter((_, partIndex) => partIndex !== index);

            this.patchConcat({ parts: parts.length ? parts : [{ t: 'text', v: '' }] });
        },
        patchPart(index: number, value: MacroValue): void {
            if (this.modelValue.t !== 'concat') {
                return;
            }

            this.patchConcat({
                parts: this.modelValue.parts.map((part, partIndex) => (partIndex === index ? value : part))
            });
        }
    }
});
</script>

<template>
    <div
        class="site-macro-valor"
        :class="{ 'site-macro-valor--compacto': compact }"
    >
        <label
            v-if="!compact"
            class="kami-field__label"
            :for="`${uid}-tipo`"
        >
            {{ label }}
        </label>
        <template v-if="simple && !advancedOpen">
            <template v-if="kind === 'compare'">
                <span aria-hidden="true">(</span>
                <KamiMacroValueEditor
                    v-if="modelValue.t === 'compare'"
                    :model-value="modelValue.l"
                    :label="leftAriaLabel"
                    :has-sheet="hasSheet"
                    :section-names="sectionNames"
                    :attribute-options="attributeOptions"
                    compact
                    simple
                    :simple-core="isSimpleValue(modelValue.l)"
                    @update:model-value="patchLeft"
                />
                <select
                    class="kami-input site-macro-chip site-macro-valor__op"
                    :aria-label="operatorAriaLabel"
                    :value="modelValue.t === 'compare' ? modelValue.op : '=='"
                    @change="
                        patchBinary({ op: ($event.target as HTMLSelectElement).value } as Partial<
                            Extract<MacroValue, { t: 'compare' }>
                        >)
                    "
                >
                    <option
                        v-for="op in compareOps"
                        :key="op"
                        :value="op"
                    >
                        {{ op }}
                    </option>
                </select>
                <KamiMacroValueEditor
                    v-if="modelValue.t === 'compare'"
                    :model-value="modelValue.r"
                    :label="rightAriaLabel"
                    :has-sheet="hasSheet"
                    :section-names="sectionNames"
                    :attribute-options="attributeOptions"
                    compact
                    simple
                    :simple-core="isSimpleValue(modelValue.r)"
                    @update:model-value="patchRight"
                />
                <span aria-hidden="true">)</span>
            </template>
            <template v-else-if="isSimpleKind">
                <select
                    v-if="!simpleCore"
                    class="kami-input site-macro-chip site-macro-valor__preset"
                    :aria-label="`${label}: tipo simples`"
                    :value="kind"
                    @change="setPresetKind(($event.target as HTMLSelectElement).value as MacroValue['t'])"
                >
                    <option value="num">Número</option>
                    <option value="text">Texto</option>
                    <option value="roll">Rolagem</option>
                    <option value="var">Variável</option>
                    <option value="attr">Atributo da ficha</option>
                    <option value="bool">Verdadeiro/falso</option>
                    <option value="compare">Comparação</option>
                </select>
                <input
                    v-if="kind === 'num'"
                    class="kami-input site-macro-chip site-macro-valor__num"
                    type="number"
                    step="any"
                    :aria-label="`${label}: número`"
                    :value="modelValue.t === 'num' ? modelValue.v : 0"
                    @input="setNumber($event)"
                />
                <input
                    v-else-if="kind === 'text'"
                    class="kami-input site-macro-chip site-macro-valor__texto"
                    type="text"
                    :aria-label="`${label}: texto`"
                    :value="modelValue.t === 'text' ? modelValue.v : ''"
                    @input="patchText(($event.target as HTMLInputElement).value)"
                />
                <span
                    v-else-if="kind === 'roll'"
                    class="site-macro-valor__rolar"
                >
                    <input
                        class="kami-input site-macro-chip site-macro-mono site-macro-valor__formula"
                        type="text"
                        :aria-label="`${label}: fórmula de dados para rolar`"
                        placeholder="2d6+3"
                        :value="modelValue.t === 'roll' ? modelValue.formula : ''"
                        @input="patchRoll(($event.target as HTMLInputElement).value)"
                    />
                </span>
                <input
                    v-else-if="kind === 'var'"
                    class="kami-input site-macro-chip site-macro-valor__var"
                    type="text"
                    :aria-label="`${label}: nome da variável`"
                    placeholder="resultado"
                    :value="modelValue.t === 'var' ? modelValue.name : ''"
                    @input="patchVar(($event.target as HTMLInputElement).value)"
                />
                <select
                    v-else-if="kind === 'bool'"
                    class="kami-input site-macro-chip site-macro-valor__bool"
                    :aria-label="`${label}: verdadeiro ou falso`"
                    :value="modelValue.t === 'bool' ? String(modelValue.v) : 'true'"
                    @change="patchBool(($event.target as HTMLSelectElement).value)"
                >
                    <option value="true">Verdadeiro</option>
                    <option value="false">Falso</option>
                </select>
                <span
                    v-else-if="kind === 'attr'"
                    class="site-macro-valor__attr"
                >
                    <input
                        class="kami-input site-macro-chip site-macro-valor__attr-secao"
                        type="text"
                        :aria-label="`${label}: seção do atributo`"
                        placeholder="Seção"
                        :list="`${uid}-secoes`"
                        :value="modelValue.t === 'attr' ? modelValue.target.section : ''"
                        :disabled="!hasSheet"
                        @input="patchAttrSection(($event.target as HTMLInputElement).value)"
                    />
                    <span
                        class="site-macro-valor__seta"
                        aria-hidden="true"
                    >
                        <KamiIcon
                            name="chevron-right"
                            :size="14"
                        />
                    </span>
                    <input
                        class="kami-input site-macro-chip site-macro-valor__attr-nome"
                        type="text"
                        :aria-label="`${label}: nome do atributo`"
                        placeholder="Atributo"
                        :list="`${uid}-atributos`"
                        :value="modelValue.t === 'attr' ? modelValue.target.attribute : ''"
                        :disabled="!hasSheet"
                        @input="patchAttrAttribute(($event.target as HTMLInputElement).value)"
                    />
                    <select
                        v-if="modelValue.t === 'attr' && modelValue.prop !== undefined"
                        class="kami-input site-macro-chip site-macro-valor__attr-prop"
                        :aria-label="`${label}: propriedade do atributo`"
                        :value="modelValue.prop ?? 'value'"
                        :disabled="!hasSheet"
                        @change="patchAttrProp(($event.target as HTMLSelectElement).value)"
                    >
                        <option
                            v-for="option in attrProps"
                            :key="option.value"
                            :value="option.value"
                        >
                            {{ option.label }}
                        </option>
                    </select>
                    <datalist :id="`${uid}-secoes`">
                        <option
                            v-for="name in sectionsList"
                            :key="name"
                            :value="name"
                        />
                    </datalist>
                    <datalist :id="`${uid}-atributos`">
                        <option
                            v-for="name in attributeList"
                            :key="name"
                            :value="name"
                        />
                    </datalist>
                    <span
                        v-if="!hasSheet"
                        class="site-macro-valor__nota-ficha"
                    >
                        Disponível apenas em macro dentro de uma ficha.
                    </span>
                </span>
            </template>
            <span
                v-else
                class="site-macro-chip site-macro-valor__resumo"
            >
                {{ complexSummary }}
            </span>
        </template>
        <template v-if="showFullEditor">
            <select
                :id="`${uid}-tipo`"
                class="kami-input site-macro-chip site-macro-valor__tipo"
                :aria-label="typeAriaLabel"
                :value="kind"
                @change="setKind(($event.target as HTMLSelectElement).value as MacroValue['t'])"
            >
                <option
                    v-for="option in valueTypes"
                    :key="option.value"
                    :value="option.value"
                >
                    {{ option.label }}
                </option>
            </select>

            <input
                v-if="kind === 'num'"
                class="kami-input site-macro-chip site-macro-valor__num"
                type="number"
                step="any"
                :aria-label="`${label}: número`"
                :value="modelValue.t === 'num' ? modelValue.v : 0"
                @input="setNumber($event)"
            />
            <input
                v-else-if="kind === 'text'"
                class="kami-input site-macro-chip site-macro-valor__texto"
                type="text"
                :aria-label="`${label}: texto`"
                :value="modelValue.t === 'text' ? modelValue.v : ''"
                @input="patchText(($event.target as HTMLInputElement).value)"
            />
            <select
                v-else-if="kind === 'bool'"
                class="kami-input site-macro-chip site-macro-valor__bool"
                :aria-label="`${label}: verdadeiro ou falso`"
                :value="modelValue.t === 'bool' ? String(modelValue.v) : 'true'"
                @change="patchBool(($event.target as HTMLSelectElement).value)"
            >
                <option value="true">Verdadeiro</option>
                <option value="false">Falso</option>
            </select>
            <input
                v-else-if="kind === 'var'"
                class="kami-input site-macro-chip site-macro-valor__var"
                type="text"
                :aria-label="`${label}: nome da variável`"
                placeholder="resultado"
                :value="modelValue.t === 'var' ? modelValue.name : ''"
                @input="patchVar(($event.target as HTMLInputElement).value)"
            />
            <span
                v-else-if="kind === 'roll'"
                class="site-macro-valor__rolar"
            >
                <input
                    class="kami-input site-macro-chip site-macro-mono site-macro-valor__formula"
                    type="text"
                    :aria-label="`${label}: fórmula de dados para rolar`"
                    placeholder="2d6+3"
                    :value="modelValue.t === 'roll' ? modelValue.formula : ''"
                    @input="patchRoll(($event.target as HTMLInputElement).value)"
                />
            </span>

            <div
                v-else-if="kind === 'attr'"
                class="site-macro-valor__attr"
            >
                <input
                    class="kami-input site-macro-chip site-macro-valor__attr-secao"
                    type="text"
                    :aria-label="`${label}: seção do atributo`"
                    placeholder="Seção"
                    :list="`${uid}-secoes`"
                    :value="modelValue.t === 'attr' ? modelValue.target.section : ''"
                    :disabled="!hasSheet"
                    @input="patchAttrSection(($event.target as HTMLInputElement).value)"
                />
                <span
                    class="site-macro-valor__seta"
                    aria-hidden="true"
                >
                    <KamiIcon
                        name="chevron-right"
                        :size="14"
                    />
                </span>
                <input
                    class="kami-input site-macro-chip site-macro-valor__attr-nome"
                    type="text"
                    :aria-label="`${label}: nome do atributo`"
                    placeholder="Atributo"
                    :list="`${uid}-atributos`"
                    :value="modelValue.t === 'attr' ? modelValue.target.attribute : ''"
                    :disabled="!hasSheet"
                    @input="patchAttrAttribute(($event.target as HTMLInputElement).value)"
                />
                <select
                    class="kami-input site-macro-chip site-macro-valor__attr-prop"
                    :aria-label="`${label}: propriedade do atributo`"
                    :value="modelValue.t === 'attr' ? (modelValue.prop ?? 'value') : 'value'"
                    :disabled="!hasSheet"
                    @change="patchAttrProp(($event.target as HTMLSelectElement).value)"
                >
                    <option
                        v-for="option in attrProps"
                        :key="option.value"
                        :value="option.value"
                    >
                        {{ option.label }}
                    </option>
                </select>
                <datalist :id="`${uid}-secoes`">
                    <option
                        v-for="name in sectionsList"
                        :key="name"
                        :value="name"
                    />
                </datalist>
                <datalist :id="`${uid}-atributos`">
                    <option
                        v-for="name in attributeList"
                        :key="name"
                        :value="name"
                    />
                </datalist>
                <span
                    v-if="!hasSheet"
                    class="site-macro-valor__nota-ficha"
                >
                    Disponível apenas em macro dentro de uma ficha.
                </span>
            </div>

            <div
                v-else-if="kind === 'math' || kind === 'compare' || kind === 'logic' || kind === 'minmax'"
                class="site-macro-valor__grupo site-macro-valor__grupo--binario"
            >
                <span aria-hidden="true">(</span>
                <KamiMacroValueEditor
                    v-if="
                        modelValue.t === 'math' ||
                        modelValue.t === 'compare' ||
                        modelValue.t === 'logic' ||
                        modelValue.t === 'minmax'
                    "
                    :model-value="modelValue.l"
                    :label="leftAriaLabel"
                    :has-sheet="hasSheet"
                    :section-names="sectionNames"
                    :attribute-options="attributeOptions"
                    :compact="compact"
                    @update:model-value="patchLeft"
                />
                <select
                    v-if="kind === 'math'"
                    class="kami-input site-macro-chip site-macro-valor__op"
                    :aria-label="operatorAriaLabel"
                    :value="modelValue.t === 'math' ? modelValue.op : '+'"
                    @change="
                        patchBinary({ op: ($event.target as HTMLSelectElement).value } as Partial<
                            Extract<MacroValue, { t: 'math' }>
                        >)
                    "
                >
                    <option
                        v-for="op in arithOps"
                        :key="op"
                        :value="op"
                    >
                        {{ op }}
                    </option>
                </select>
                <select
                    v-else-if="kind === 'compare'"
                    class="kami-input site-macro-chip site-macro-valor__op"
                    :aria-label="operatorAriaLabel"
                    :value="modelValue.t === 'compare' ? modelValue.op : '=='"
                    @change="
                        patchBinary({ op: ($event.target as HTMLSelectElement).value } as Partial<
                            Extract<MacroValue, { t: 'compare' }>
                        >)
                    "
                >
                    <option
                        v-for="op in compareOps"
                        :key="op"
                        :value="op"
                    >
                        {{ op }}
                    </option>
                </select>
                <select
                    v-else-if="kind === 'logic'"
                    class="kami-input site-macro-chip site-macro-valor__op"
                    :aria-label="operatorAriaLabel"
                    :value="modelValue.t === 'logic' ? modelValue.op : 'and'"
                    @change="
                        patchBinary({ op: ($event.target as HTMLSelectElement).value } as Partial<
                            Extract<MacroValue, { t: 'logic' }>
                        >)
                    "
                >
                    <option
                        v-for="op in logicOps"
                        :key="op"
                        :value="op"
                    >
                        {{ op === 'and' ? 'e' : 'ou' }}
                    </option>
                </select>
                <select
                    v-else
                    class="kami-input site-macro-chip site-macro-valor__op"
                    :aria-label="operatorAriaLabel"
                    :value="modelValue.t === 'minmax' ? modelValue.op : 'max'"
                    @change="
                        patchBinary({ op: ($event.target as HTMLSelectElement).value } as Partial<
                            Extract<MacroValue, { t: 'minmax' }>
                        >)
                    "
                >
                    <option value="min">menor</option>
                    <option value="max">maior</option>
                </select>
                <KamiMacroValueEditor
                    v-if="
                        modelValue.t === 'math' ||
                        modelValue.t === 'compare' ||
                        modelValue.t === 'logic' ||
                        modelValue.t === 'minmax'
                    "
                    :model-value="modelValue.r"
                    :label="rightAriaLabel"
                    :has-sheet="hasSheet"
                    :section-names="sectionNames"
                    :attribute-options="attributeOptions"
                    :compact="compact"
                    @update:model-value="patchRight"
                />
                <span aria-hidden="true">)</span>
            </div>

            <div
                v-else-if="kind === 'unary'"
                class="site-macro-valor__grupo"
            >
                <select
                    class="kami-input site-macro-chip site-macro-valor__op"
                    :aria-label="`${label}: operação unária`"
                    :value="modelValue.t === 'unary' ? modelValue.op : 'not'"
                    @change="patchUnaryOp(($event.target as HTMLSelectElement).value)"
                >
                    <option
                        v-for="option in unaryOps"
                        :key="option.value"
                        :value="option.value"
                    >
                        {{ option.label }}
                    </option>
                </select>
                <KamiMacroValueEditor
                    v-if="modelValue.t === 'unary'"
                    :model-value="modelValue.v"
                    :label="`${label}: valor`"
                    :has-sheet="hasSheet"
                    :section-names="sectionNames"
                    :attribute-options="attributeOptions"
                    :compact="compact"
                    @update:model-value="patchUnaryValue"
                />
            </div>

            <div
                v-else-if="kind === 'convert'"
                class="site-macro-valor__grupo"
            >
                <span
                    v-if="compact"
                    aria-hidden="true"
                >
                    Converter para
                </span>
                <select
                    class="kami-input site-macro-chip site-macro-valor__op"
                    :aria-label="`${label}: converter para`"
                    :value="modelValue.t === 'convert' ? modelValue.to : 'number'"
                    @change="patchConvertTo(($event.target as HTMLSelectElement).value)"
                >
                    <option value="number">número</option>
                    <option value="text">texto</option>
                    <option value="bool">verdadeiro/falso</option>
                </select>
                <KamiMacroValueEditor
                    v-if="modelValue.t === 'convert'"
                    :model-value="modelValue.v"
                    :label="`${label}: valor`"
                    :has-sheet="hasSheet"
                    :section-names="sectionNames"
                    :attribute-options="attributeOptions"
                    :compact="compact"
                    @update:model-value="patchConvertValue"
                />
            </div>

            <div
                v-else-if="kind === 'concat'"
                class="site-macro-valor__grupo"
            >
                <span
                    aria-hidden="true"
                    class="site-macro-valor__separador-rotulo"
                >
                    separador
                </span>
                <input
                    class="kami-input site-macro-chip site-macro-valor__sep"
                    type="text"
                    :aria-label="`${label}: separador entre as partes`"
                    maxlength="16"
                    :value="modelValue.t === 'concat' ? modelValue.sep : ' '"
                    @input="patchConcat({ sep: ($event.target as HTMLInputElement).value })"
                />
                <div
                    v-for="(part, index) in modelValue.t === 'concat' ? modelValue.parts : []"
                    :key="index"
                    class="site-macro-valor__parte"
                >
                    <KamiMacroValueEditor
                        :model-value="part"
                        :label="`${label}: parte ${index + 1}`"
                        :has-sheet="hasSheet"
                        :section-names="sectionNames"
                        :attribute-options="attributeOptions"
                        :compact="compact"
                        @update:model-value="patchPart(index, $event)"
                    />
                    <KamiButton
                        size="sm"
                        :aria-label="`${label}: remover parte ${index + 1}`"
                        @click="removePart(index)"
                    >
                        <KamiIcon
                            name="x"
                            :size="14"
                        />
                    </KamiButton>
                </div>
                <KamiButton
                    size="sm"
                    @click="addPart"
                >
                    <KamiIcon
                        name="plus"
                        :size="16"
                    />
                    PARTE
                </KamiButton>
            </div>
        </template>
        <button
            v-if="simple && !simpleCore"
            type="button"
            class="site-macro-valor__avancado"
            :aria-expanded="advancedOpen"
            :aria-label="`${label}: valor avançado`"
            @click="toggleAdvanced"
        >
            {{ advancedButtonLabel }}
        </button>
    </div>
</template>
