<script lang="ts">
import { defineComponent, type PropType } from 'vue';
import { MACRO_BLOCKS_MAX, MACRO_NESTING_MAX } from '~~/shared/constants/macro';
import { countMacroBlocks, macroBlocksDepth, macroButtonSchema } from '~~/shared/macros/program';
import type { MacroAttrRef, MacroBlock, MacroButton, MacroValue } from '~~/shared/types/macro';
import type { SheetAttributes } from '~~/shared/types/sheet';
import { runMacroExecution, type MacroExecutionHandle } from '~/utils/macro-execution';
import { createDefaultValue } from './MacroValueEditor.vue';

type BlockKind = MacroBlock['t'] | 'get' | 'roll-result';
type BlockCategory = 'dados' | 'atributos' | 'variaveis' | 'logica';

interface PaletteEntry {
    kind: BlockKind;
    label: string;
    category: BlockCategory;
    needsSheet?: boolean;
}

const paletteCategories: Array<{ id: BlockCategory; label: string }> = [
    { id: 'dados', label: 'DADOS' },
    { id: 'atributos', label: 'ATRIBUTOS' },
    { id: 'variaveis', label: 'VARIÁVEIS' },
    { id: 'logica', label: 'LÓGICA E CONTROLE' }
];

const paletteEntries: PaletteEntry[] = [
    { kind: 'result', label: 'Resultado', category: 'dados' },
    { kind: 'roll-result', label: 'Rolar dados', category: 'dados' },
    { kind: 'say', label: 'Mostrar mensagem', category: 'dados' },
    { kind: 'get', label: 'Resultado: ler atributo', category: 'atributos', needsSheet: true },
    { kind: 'set_text', label: 'Definir texto', category: 'atributos', needsSheet: true },
    { kind: 'set_number', label: 'Definir número', category: 'atributos', needsSheet: true },
    { kind: 'add_number', label: 'Somar número', category: 'atributos', needsSheet: true },
    { kind: 'subtract_number', label: 'Subtrair número', category: 'atributos', needsSheet: true },
    { kind: 'set_image', label: 'Definir imagem', category: 'atributos', needsSheet: true },
    { kind: 'add_bar', label: 'Somar na barra', category: 'atributos', needsSheet: true },
    { kind: 'subtract_bar', label: 'Subtrair da barra', category: 'atributos', needsSheet: true },
    { kind: 'set_bar', label: 'Definir barra', category: 'atributos', needsSheet: true },
    { kind: 'add_item', label: 'Adicionar item à lista', category: 'atributos', needsSheet: true },
    { kind: 'remove_item', label: 'Remover item da lista', category: 'atributos', needsSheet: true },
    { kind: 'set_item_quantity', label: 'Definir quantidade do item', category: 'atributos', needsSheet: true },
    { kind: 'set_list', label: 'Definir lista', category: 'atributos', needsSheet: true },
    { kind: 'toggle_status', label: 'Alternar status', category: 'atributos', needsSheet: true },
    { kind: 'set_status', label: 'Definir status', category: 'atributos', needsSheet: true },
    { kind: 'set_table_cell', label: 'Definir célula da tabela', category: 'atributos', needsSheet: true },
    { kind: 'set_table', label: 'Definir tabela', category: 'atributos', needsSheet: true },
    { kind: 'set_var', label: 'Definir variável', category: 'variaveis' },
    { kind: 'if', label: 'Se / senão', category: 'logica' },
    { kind: 'repeat', label: 'Repetir vezes', category: 'logica' },
    { kind: 'repeat_while', label: 'Repetir enquanto', category: 'logica' }
];

const blockLabels: Record<BlockKind, string> = {
    result: 'Resultado',
    'roll-result': 'Rolar dados',
    say: 'Mostrar mensagem',
    set_var: 'Definir variável',
    get: 'Ler atributo',
    set_text: 'Definir texto',
    set_number: 'Definir número',
    add_number: 'Somar número',
    subtract_number: 'Subtrair número',
    set_image: 'Definir imagem',
    set_bar: 'Definir barra',
    add_bar: 'Somar na barra',
    subtract_bar: 'Subtrair da barra',
    add_item: 'Adicionar item',
    remove_item: 'Remover item',
    set_item_quantity: 'Definir quantidade do item',
    set_list: 'Definir lista',
    toggle_status: 'Alternar status',
    set_status: 'Definir status',
    set_table_cell: 'Definir célula',
    set_table: 'Definir tabela',
    if: 'Se / senão',
    repeat: 'Repetir vezes',
    repeat_while: 'Repetir enquanto'
};

const blockCategories: Record<BlockKind, BlockCategory> = {
    result: 'dados',
    'roll-result': 'dados',
    say: 'dados',
    set_var: 'variaveis',
    get: 'atributos',
    set_text: 'atributos',
    set_number: 'atributos',
    add_number: 'atributos',
    subtract_number: 'atributos',
    set_image: 'atributos',
    set_bar: 'atributos',
    add_bar: 'atributos',
    subtract_bar: 'atributos',
    add_item: 'atributos',
    remove_item: 'atributos',
    set_item_quantity: 'atributos',
    set_list: 'atributos',
    toggle_status: 'atributos',
    set_status: 'atributos',
    set_table_cell: 'atributos',
    set_table: 'atributos',
    if: 'logica',
    repeat: 'logica',
    repeat_while: 'logica'
};

const intentionGroups: Array<{ id: string; label: string; kinds: BlockKind[] }> = [
    { id: 'preparar', label: 'Preparar', kinds: ['set_var', 'roll-result'] },
    {
        id: 'acontece',
        label: 'Acontece',
        kinds: [
            'result',
            'say',
            'get',
            'set_text',
            'set_number',
            'add_number',
            'subtract_number',
            'set_image',
            'add_bar',
            'subtract_bar',
            'set_bar',
            'add_item',
            'remove_item',
            'set_item_quantity',
            'set_list',
            'toggle_status',
            'set_status',
            'set_table_cell',
            'set_table'
        ]
    },
    { id: 'decisao', label: 'Decisão', kinds: ['if'] },
    { id: 'repeticao', label: 'Repetição', kinds: ['repeat', 'repeat_while'] }
];

let receitaSequence = 0;

function cloneBlock(block: MacroBlock): MacroBlock {
    return JSON.parse(JSON.stringify(block)) as MacroBlock;
}

function collectVariableNames(blocks: MacroBlock[]): string[] {
    const names: string[] = [];

    for (const block of blocks) {
        if (block.t === 'set_var' && block.name.trim() && !names.includes(block.name.trim())) {
            names.push(block.name.trim());
        }

        if (block.t === 'if') {
            names.push(...collectVariableNames(block.then));

            if (block.else) {
                names.push(...collectVariableNames(block.else));
            }
        } else if (block.t === 'repeat' || block.t === 'repeat_while') {
            names.push(...collectVariableNames(block.body));
        }
    }

    return [...new Set(names)];
}

export default defineComponent({
    name: 'KamiMacroBlocksEditor',
    props: {
        modelValue: {
            type: Array as PropType<MacroBlock[]>,
            required: true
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
        depth: {
            type: Number,
            default: 1
        },
        nested: {
            type: Boolean,
            default: false
        },
        buttonId: {
            type: String,
            default: ''
        },
        buttonName: {
            type: String,
            default: ''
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
    emits: ['update:modelValue'],
    data() {
        receitaSequence += 1;

        return {
            receitaId: `macro-receita-${receitaSequence}`,
            blockCategories,
            paletteCategories,
            blocksMax: MACRO_BLOCKS_MAX,
            nestingMax: MACRO_NESTING_MAX,
            selectedKind: 'result' as BlockKind,
            draggingIndex: null as number | null,
            dragOverIndex: null as number | null,
            dragOverAfter: false,
            announcement: '',
            addPanelOpen: false,
            activeBlockIndex: null as number | null,
            branchOpen: {} as Record<number, 'then' | 'else' | null>,
            actionMenuIndex: null as number | null,
            repeatOpen: {} as Record<number, boolean>,
            expansaoAberta: {} as Record<number, boolean>,
            testing: false,
            testMessage: '',
            testIsError: false,
            testMessages: [] as string[],
            testHandle: null as MacroExecutionHandle | null
        };
    },
    computed: {
        blockCount(): number {
            return countMacroBlocks(this.modelValue);
        },
        variableNames(): string[] {
            return collectVariableNames(this.modelValue);
        },
        pileHeader(): string {
            const variables = this.variableNames.length ? ` · VARIÁVEIS: ${this.variableNames.join(', ')}` : '';

            const instructionLabel = this.blockCount === 1 ? 'INSTRUÇÃO' : 'INSTRUÇÕES';

            return `${this.blockCount} ${instructionLabel}${variables}`;
        },
        currentDepth(): number {
            return macroBlocksDepth(this.modelValue, this.depth);
        },
        limitError(): string {
            if (this.blockCount > MACRO_BLOCKS_MAX) {
                return `Este botão passou do limite de ${MACRO_BLOCKS_MAX} blocos. Exclua alguns blocos para continuar.`;
            }

            if (this.currentDepth > MACRO_NESTING_MAX) {
                return `Os blocos passaram do limite de ${MACRO_NESTING_MAX} níveis de aninhamento.`;
            }

            return '';
        },
        canAdd(): boolean {
            if (this.limitError) {
                return false;
            }

            return this.blockCount < MACRO_BLOCKS_MAX && this.depth <= MACRO_NESTING_MAX;
        },
        allPaletteEntries(): PaletteEntry[] {
            return paletteEntries;
        },
        intentionEntries(): Array<{ id: string; label: string; entries: PaletteEntry[] }> {
            return intentionGroups.map(group => ({
                id: group.id,
                label: group.label,
                entries: group.kinds
                    .map(kind => paletteEntries.find(entry => entry.kind === kind))
                    .filter((entry): entry is PaletteEntry => Boolean(entry))
            }));
        },
        recipeSummary(): string {
            if (!this.modelValue.length) {
                return 'Nenhuma instrução ainda.';
            }

            const fragments = this.modelValue.map(block => {
                const text = this.summaryBlock(block);

                return text.charAt(0).toUpperCase() + text.slice(1);
            });
            const text = fragments.join('. ');

            return text.length > 320 ? `${text.slice(0, 317).trimEnd()}…` : `${text}.`;
        },
        actionMenuBlock(): MacroBlock | null {
            if (this.actionMenuIndex === null) {
                return null;
            }

            return this.modelValue[this.actionMenuIndex] ?? null;
        },
        actionMenuLabel(): string {
            if (this.nested || this.actionMenuIndex === null) {
                return 'AÇÕES DO BLOCO';
            }

            return `AÇÕES DO BLOCO ${this.actionMenuIndex + 1}`;
        },
        actionMenuTitle(): string {
            return this.actionMenuBlock ? this.instructionTitle(this.actionMenuBlock).toUpperCase() : '';
        }
    },
    watch: {
        addPanelOpen(isOpen: boolean): void {
            if (!isOpen || !this.isMobileViewport()) {
                return;
            }

            void this.$nextTick(() => {
                document.getElementById(`${this.receitaId}-painel-acoes`)?.scrollIntoView({ block: 'start' });
            });
        }
    },
    beforeUnmount(): void {
        this.testHandle?.cancel();
        this.testHandle = null;
    },
    methods: {
        emitBlocks(blocks: MacroBlock[]): void {
            this.$emit('update:modelValue', blocks);
        },
        isMobileViewport(): boolean {
            return typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches;
        },
        resetMobileFocus(): void {
            this.activeBlockIndex = null;
            this.branchOpen = {};
            this.actionMenuIndex = null;
        },
        isBlockExpanded(index: number): boolean {
            return this.activeBlockIndex === index;
        },
        scrollBlockIntoView(index: number, onlyIfBelow = false): void {
            void this.$nextTick(() => {
                const article = this.$el.querySelectorAll(':scope .site-macro-pilha > .site-macro-bloco')[index];
                const header = article?.querySelector(':scope > .site-macro-bloco__topo');

                if (header instanceof HTMLElement) {
                    this.scrollIntoViewIfNeeded(header, onlyIfBelow);
                }
            });
        },
        scrollIntoViewIfNeeded(element: HTMLElement, onlyIfBelow: boolean): void {
            if (!onlyIfBelow) {
                element.scrollIntoView({ block: 'start' });
                return;
            }

            const container = element.closest<HTMLElement>('.site-macro-editor__corpo');

            if (!container) {
                return;
            }

            const elementRect = element.getBoundingClientRect();
            const containerRect = container.getBoundingClientRect();

            if (elementRect.bottom > containerRect.bottom - 8) {
                element.scrollIntoView({ block: 'start' });
            }
        },
        toggleBlock(index: number): void {
            if (!this.isMobileViewport()) {
                return;
            }

            this.activeBlockIndex = this.activeBlockIndex === index ? null : index;

            if (this.activeBlockIndex === index) {
                this.scrollBlockIntoView(index, true);
            }
        },
        isBranchOpen(index: number, branch: 'then' | 'else'): boolean {
            return this.branchOpen[index] === branch;
        },
        toggleBranch(index: number, branch: 'then' | 'else'): void {
            if (!this.isMobileViewport()) {
                return;
            }

            this.branchOpen = {
                ...this.branchOpen,
                [index]: this.branchOpen[index] === branch ? null : branch
            };

            if (this.branchOpen[index] === branch) {
                void this.$nextTick(() => {
                    const root = this.$el as HTMLElement;
                    const section = root
                        .querySelectorAll(':scope .site-macro-pilha > .site-macro-bloco')
                        [index]?.querySelector(`:scope .site-macro-receita__faixa--${branch}`);

                    if (section instanceof HTMLElement) {
                        this.scrollIntoViewIfNeeded(section, true);
                    }
                });
            }
        },
        openBlockActions(index: number): void {
            this.actionMenuIndex = index;
        },
        closeBlockActions(): void {
            this.actionMenuIndex = null;
        },
        moveBlockFromMenu(direction: -1 | 1): void {
            const index = this.actionMenuIndex;

            this.actionMenuIndex = null;

            if (index !== null) {
                this.moveBlock(index, direction);
            }
        },
        duplicateBlockFromMenu(): void {
            const index = this.actionMenuIndex;

            this.actionMenuIndex = null;

            if (index !== null) {
                this.duplicateBlock(index);
            }
        },
        removeBlockFromMenu(): void {
            const index = this.actionMenuIndex;

            this.actionMenuIndex = null;

            if (index !== null) {
                this.removeBlock(index);
            }
        },
        branchActionCountLabel(blocks: MacroBlock[]): string {
            const count = blocks.length;

            return count === 0 ? 'nenhuma ação' : count === 1 ? '1 ação' : `${count} ações`;
        },
        valueDetail(value: MacroValue): string {
            switch (value.t) {
                case 'num':
                    return `${value.v}`;
                case 'text':
                    return value.v.trim() ? `“${this.truncateText(value.v, 36)}”` : 'texto vazio';
                case 'bool':
                    return value.v ? 'verdadeiro' : 'falso';
                case 'var':
                    return value.name.trim() || 'variável';
                case 'roll':
                    return value.formula.trim() || 'dados';
                case 'attr': {
                    const section = value.target.section.trim();
                    const attribute = value.target.attribute.trim();

                    return section && attribute ? `${section} · ${attribute}` : 'atributo';
                }
                default:
                    return this.valueSummary(value);
            }
        },
        mobileSummary(block: MacroBlock): string {
            switch (block.t) {
                case 'result':
                    return this.valueDetail(block.value);
                case 'say':
                    return '';
                case 'set_var':
                    return `${block.name.trim() || 'variável'} = ${this.valueDetail(block.value)}`;
                case 'if': {
                    const parts = [`SE ${this.branchActionCountLabel(block.then)}`];

                    if (block.else !== undefined) {
                        parts.push(`SENÃO ${this.branchActionCountLabel(block.else)}`);
                    }

                    return parts.join(' · ');
                }
                case 'repeat':
                    return `${this.valueSummary(block.times)} vezes · ${this.branchActionCountLabel(block.body)}`;
                case 'repeat_while':
                    return `${this.comparePhrase(block.cond) ?? this.valueSummary(block.cond)} · ${this.branchActionCountLabel(block.body)}`;
                case 'set_list':
                    return `${block.items.length} ${block.items.length === 1 ? 'item' : 'itens'}`;
                case 'set_table':
                    return `${block.rows.length} × ${block.rows[0]?.length ?? 0}`;
                default:
                    if ('value' in block) {
                        return this.valueDetail(block.value);
                    }

                    return '';
            }
        },
        entriesFor(category: BlockCategory): PaletteEntry[] {
            return paletteEntries.filter(entry => entry.category === category);
        },
        isDisabledEntry(entry: PaletteEntry): boolean {
            return Boolean(entry.needsSheet && !this.hasSheet) || !this.canAdd;
        },
        entryTitle(entry: PaletteEntry): string {
            if (entry.needsSheet && !this.hasSheet) {
                return 'Disponível apenas em macro dentro de uma ficha.';
            }

            if (!this.canAdd) {
                return 'Limite de blocos atingido.';
            }

            return '';
        },
        defaultTarget(): { section: string; attribute: string } {
            return { section: this.sectionNames[0] ?? '', attribute: '' };
        },
        createBlock(kind: BlockKind): MacroBlock {
            const target = this.defaultTarget();

            switch (kind) {
                case 'result':
                    return { t: 'result', value: { t: 'num', v: 0 } };
                case 'roll-result':
                    return { t: 'result', value: { t: 'roll', formula: '1d20' } };
                case 'say':
                    return { t: 'say', value: { t: 'text', v: '' } };
                case 'get':
                    return { t: 'result', value: { t: 'attr', target } };
                case 'set_var':
                    return { t: 'set_var', name: 'resultado', value: { t: 'num', v: 0 } };
                case 'set_text':
                    return { t: 'set_text', target, value: { t: 'text', v: '' } };
                case 'set_number':
                    return { t: 'set_number', target, value: { t: 'num', v: 0 } };
                case 'add_number':
                    return { t: 'add_number', target, value: { t: 'num', v: 0 } };
                case 'subtract_number':
                    return { t: 'subtract_number', target, value: { t: 'num', v: 0 } };
                case 'set_image':
                    return { t: 'set_image', target, value: { t: 'text', v: '' } };
                case 'set_bar':
                    return { t: 'set_bar', target, value: { t: 'num', v: 0 } };
                case 'add_bar':
                    return { t: 'add_bar', target, value: { t: 'num', v: 0 } };
                case 'subtract_bar':
                    return { t: 'subtract_bar', target, value: { t: 'num', v: 0 } };
                case 'add_item':
                    return { t: 'add_item', target, name: { t: 'text', v: '' }, quantity: { t: 'num', v: 1 } };
                case 'remove_item':
                    return { t: 'remove_item', target, name: { t: 'text', v: '' } };
                case 'set_item_quantity':
                    return {
                        t: 'set_item_quantity',
                        target,
                        name: { t: 'text', v: '' },
                        quantity: { t: 'num', v: 1 }
                    };
                case 'set_list':
                    return { t: 'set_list', target, items: [{ t: 'text', v: '' }] };
                case 'toggle_status':
                    return { t: 'toggle_status', target, item: { t: 'text', v: '' } };
                case 'set_status':
                    return {
                        t: 'set_status',
                        target,
                        item: { t: 'text', v: '' },
                        active: { t: 'bool', v: true }
                    };
                case 'set_table_cell':
                    return {
                        t: 'set_table_cell',
                        target,
                        row: { t: 'num', v: 1 },
                        column: { t: 'num', v: 1 },
                        value: { t: 'text', v: '' }
                    };
                case 'set_table':
                    return {
                        t: 'set_table',
                        target,
                        rows: [
                            [
                                { t: 'text', v: '' },
                                { t: 'text', v: '' }
                            ]
                        ]
                    };
                case 'if':
                    return {
                        t: 'if',
                        cond: {
                            t: 'compare',
                            op: '>=',
                            l: { t: 'var', name: 'resultado' },
                            r: { t: 'num', v: 0 }
                        },
                        then: [],
                        else: []
                    };
                case 'repeat':
                    return { t: 'repeat', times: { t: 'num', v: 1 }, body: [] };
                case 'repeat_while':
                    return { t: 'repeat_while', cond: { t: 'bool', v: false }, body: [] };
            }
        },
        appendBlock(kind: BlockKind): void {
            if (!this.canAdd) {
                return;
            }

            const entry = paletteEntries.find(item => item.kind === kind);

            if (entry?.needsSheet && !this.hasSheet) {
                return;
            }

            const created = this.createBlock(kind);
            const blocks = [...this.modelValue];
            let position = blocks.length + 1;

            if (!this.nested) {
                let insertAt = blocks.length;

                while (insertAt > 0 && blocks[insertAt - 1]?.t === 'result') {
                    insertAt -= 1;
                }

                blocks.splice(insertAt, 0, created);
                position = insertAt + 1;
            } else {
                blocks.push(created);
            }

            this.emitBlocks(blocks);
            if (this.isMobileViewport()) {
                this.activeBlockIndex = position - 1;
                this.branchOpen = {};
                this.addPanelOpen = false;
                this.scrollBlockIntoView(position - 1);
            }
            this.announce(`Instrução adicionada na posição ${position}.`);
        },
        appendSelected(): void {
            this.appendBlock(this.selectedKind);
        },
        patchBlock(index: number, block: MacroBlock): void {
            this.emitBlocks(this.modelValue.map((current, position) => (position === index ? block : current)));
        },
        announce(message: string): void {
            this.announcement = '';
            void this.$nextTick(() => {
                this.announcement = message;
            });
        },
        removeBlock(index: number): void {
            this.resetMobileFocus();
            this.emitBlocks(this.modelValue.filter((_, position) => position !== index));
            this.announce(`Instrução excluída da posição ${index + 1}.`);
        },
        duplicateBlock(index: number): void {
            const block = this.modelValue[index];

            if (!block) {
                return;
            }

            this.resetMobileFocus();
            const blocks = [...this.modelValue];
            blocks.splice(index + 1, 0, cloneBlock(block));
            this.emitBlocks(blocks);
            this.announce(`Instrução duplicada na posição ${index + 2}.`);
        },
        moveBlock(index: number, direction: -1 | 1): void {
            this.moveBlockTo(index, index + direction);
        },
        moveBlockTo(from: number, to: number): void {
            if (from < 0 || from >= this.modelValue.length || to < 0 || to >= this.modelValue.length || from === to) {
                return;
            }

            this.resetMobileFocus();
            const blocks = [...this.modelValue];
            const [block] = blocks.splice(from, 1) as [MacroBlock];
            blocks.splice(to, 0, block);
            this.emitBlocks(blocks);
            this.announce(`Instrução movida para a posição ${to + 1}.`);
        },
        startDrag(index: number, event: DragEvent): void {
            event.stopPropagation();
            this.draggingIndex = index;
            this.dragOverIndex = null;

            if (event.dataTransfer) {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', String(index));
            }
        },
        dragOverBlock(index: number, event: DragEvent): void {
            if (this.draggingIndex === null || this.draggingIndex === index) {
                this.dragOverIndex = null;
                return;
            }

            event.preventDefault();
            event.stopPropagation();
            const element = event.currentTarget as HTMLElement;
            const rect = element.getBoundingClientRect();
            this.dragOverAfter = event.clientY > rect.top + rect.height / 2;
            this.dragOverIndex = index;
        },
        dropBlock(index: number, event: DragEvent): void {
            event.preventDefault();
            event.stopPropagation();
            const from = this.draggingIndex;

            if (from === null) {
                this.clearDrag();
                return;
            }

            let to = index + (this.dragOverAfter ? 1 : 0);

            if (from < to) {
                to -= 1;
            }

            this.moveBlockTo(from, to);
            this.clearDrag();
        },
        clearDrag(): void {
            this.draggingIndex = null;
            this.dragOverIndex = null;
            this.dragOverAfter = false;
        },
        truncateText(text: string, max = 28): string {
            const trimmed = text.trim();

            return trimmed.length > max ? `${trimmed.slice(0, max - 1).trimEnd()}…` : trimmed;
        },
        valueSummary(value: MacroValue): string {
            switch (value.t) {
                case 'num':
                    return `${value.v}`;
                case 'text':
                    return value.v.trim() ? `“${this.truncateText(value.v)}”` : 'texto vazio';
                case 'bool':
                    return value.v ? 'verdadeiro' : 'falso';
                case 'var':
                    return value.name.trim() || 'variável';
                case 'roll':
                    return `rolar ${value.formula.trim() || 'dados'}`;
                case 'attr': {
                    const section = value.target.section.trim();
                    const attribute = value.target.attribute.trim();

                    return section && attribute ? `ler ${section} · ${attribute}` : 'ler atributo';
                }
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
            }
        },
        isSimpleValueKind(value: MacroValue): boolean {
            return (
                value.t === 'num' ||
                value.t === 'text' ||
                value.t === 'bool' ||
                value.t === 'var' ||
                value.t === 'roll' ||
                value.t === 'attr'
            );
        },
        comparePhrase(value: MacroValue): string | null {
            if (value.t !== 'compare' || !this.isSimpleValueKind(value.l) || !this.isSimpleValueKind(value.r)) {
                return null;
            }

            const operators: Record<string, string> = {
                '==': 'é igual a',
                '!=': 'é diferente de',
                '>': 'é maior que',
                '>=': 'é pelo menos',
                '<': 'é menor que',
                '<=': 'é no máximo'
            };
            const operator = operators[value.op] ?? value.op;

            return `${this.valueSummary(value.l)} ${operator} ${this.valueSummary(value.r)}`;
        },
        instructionTitle(block: MacroBlock): string {
            switch (block.t) {
                case 'set_var': {
                    const name = block.name.trim() || 'variável';

                    return block.value.t === 'roll'
                        ? `Guardar rolagem em ${name}`
                        : `Guardar ${this.valueSummary(block.value)} em ${name}`;
                }
                case 'result':
                    return 'Resultado do botão';
                case 'say':
                    return `Mostrar ${this.valueSummary(block.value)}`;
                case 'if': {
                    const phrase = this.comparePhrase(block.cond);

                    return phrase ? `Se ${phrase}` : 'Se condição';
                }
                case 'repeat': {
                    const times = block.times.t === 'num' ? `${block.times.v}` : this.valueSummary(block.times);
                    const base = `Repetir ${times} vezes`;
                    const first = block.body[0];

                    if (first?.t === 'say' && first.value.t === 'text' && first.value.v.trim()) {
                        return `${base} · Mostrar “${this.truncateText(first.value.v)}”`;
                    }

                    if (block.body.length) {
                        return `${base} · ${block.body.length} ${block.body.length === 1 ? 'ação' : 'ações'}`;
                    }

                    return base;
                }
                case 'repeat_while': {
                    const phrase = this.comparePhrase(block.cond);

                    return phrase ? `Repetir enquanto ${phrase}` : 'Repetir enquanto';
                }
                default: {
                    const label = this.blockLabel(block);

                    if (this.hasTarget(block)) {
                        const section = block.target.section.trim();
                        const attribute = block.target.attribute.trim();

                        if (section && attribute) {
                            return `${label} · ${section} · ${attribute}`;
                        }
                    }

                    return label;
                }
            }
        },
        summaryBlock(block: MacroBlock): string {
            switch (block.t) {
                case 'result':
                    return `definir resultado como ${this.valueSummary(block.value)}`;
                case 'say':
                    return `mostrar ${this.valueSummary(block.value)}`;
                case 'set_var': {
                    const name = block.name.trim() || 'variável';

                    return block.value.t === 'roll'
                        ? `guardar rolagem ${block.value.formula.trim() || 'dados'} em ${name}`
                        : `guardar ${this.valueSummary(block.value)} em ${name}`;
                }
                case 'if': {
                    const cond = this.comparePhrase(block.cond) ?? this.valueSummary(block.cond);
                    const thenText = block.then.map(item => this.summaryBlock(item)).join(', ') || 'nada';
                    let text = `se ${cond}: ${thenText}`;

                    if (block.else?.length) {
                        text += `. Senão: ${block.else.map(item => this.summaryBlock(item)).join(', ')}`;
                    }

                    return text;
                }
                case 'repeat': {
                    const times = block.times.t === 'num' ? `${block.times.v}` : this.valueSummary(block.times);
                    const base = `repetir ${times} vezes`;

                    return block.body.length
                        ? `${base}: ${block.body.map(item => this.summaryBlock(item)).join(', ')}`
                        : base;
                }
                case 'repeat_while': {
                    const cond = this.comparePhrase(block.cond) ?? this.valueSummary(block.cond);
                    const base = `repetir enquanto ${cond}`;

                    return block.body.length
                        ? `${base}: ${block.body.map(item => this.summaryBlock(item)).join(', ')}`
                        : base;
                }
                default: {
                    const title = this.instructionTitle(block);

                    return title.charAt(0).toLowerCase() + title.slice(1);
                }
            }
        },
        blockHasError(block: MacroBlock): boolean {
            const parsed = macroButtonSchema.safeParse({ id: 'validacao', name: 'Botão', blocks: [block] });

            return !parsed.success;
        },
        focusInstructionError(index: number, event: Event): void {
            const block = this.modelValue[index];

            if (!block) {
                return;
            }

            if (block.t === 'repeat' || block.t === 'repeat_while') {
                this.repeatOpen = { ...this.repeatOpen, [index]: true };
            }

            if (block.t === 'set_list' || block.t === 'set_table') {
                this.expansaoAberta = { ...this.expansaoAberta, [index]: true };
            }

            const article = (event.currentTarget as HTMLElement).closest('.site-macro-bloco');

            void this.$nextTick(() => {
                if (!article) {
                    return;
                }

                const controls = [...article.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')];
                const target =
                    controls.find(
                        control => !control.disabled && control.offsetParent !== null && !control.value.trim()
                    ) ?? controls.find(control => !control.disabled && control.offsetParent !== null);

                target?.focus();
            });
        },
        isRepeatOpen(index: number, block: Extract<MacroBlock, { t: 'repeat' | 'repeat_while' }>): boolean {
            return this.repeatOpen[index] ?? block.body.length === 0;
        },
        toggleRepeat(index: number, block: Extract<MacroBlock, { t: 'repeat' | 'repeat_while' }>): void {
            this.repeatOpen = { ...this.repeatOpen, [index]: !this.isRepeatOpen(index, block) };
        },
        isExpansaoOpen(index: number): boolean {
            return this.expansaoAberta[index] ?? false;
        },
        toggleExpansao(index: number): void {
            this.expansaoAberta = { ...this.expansaoAberta, [index]: !this.isExpansaoOpen(index) };
        },
        async testar(): Promise<void> {
            if (this.testing) {
                this.testHandle?.cancel();
                return;
            }

            const button: MacroButton = {
                id: this.buttonId.trim() || 'teste',
                name: this.buttonName.trim() || 'Botão',
                blocks: this.modelValue
            };

            this.testing = true;
            this.testIsError = false;
            this.testMessages = [];
            this.testMessage = 'Testando...';

            const handle = runMacroExecution({
                button,
                sheet: this.hasSheet ? this.sheet : null,
                macroId: this.macroId
            });

            this.testHandle = handle;
            const outcome = await handle.promise;

            this.testHandle = null;
            this.testing = false;
            this.testMessages = (outcome.result?.trace ?? [])
                .filter(entry => entry.kind === 'say' && entry.text.trim())
                .map(entry => entry.text.trim());

            if (outcome.status === 'ok') {
                const result = outcome.result;
                const text =
                    result?.resultText || (result?.resultValue !== undefined ? String(result.resultValue) : '');

                this.testMessage = text ? `Resultado: ${text}` : 'Resultado: concluído.';
                this.testIsError = false;
                return;
            }

            if (outcome.status === 'cancelled') {
                this.testMessage = 'Teste cancelado.';
            } else if (outcome.status === 'timeout') {
                this.testMessage = 'Tempo limite de execução excedido.';
            } else {
                this.testMessage = outcome.error ?? 'Não foi possível executar o macro.';
            }

            this.testIsError = true;
        },
        isRollResult(block: MacroBlock): boolean {
            return block.t === 'result' && block.value.t === 'roll';
        },
        resultValueLabel(block: MacroBlock): string {
            return this.isRollResult(block) ? 'Fórmula do resultado' : 'Valor do resultado';
        },
        targetPosition(block: MacroBlock): 'before' | 'after-value' | 'after-name' | '' {
            if (
                block.t === 'set_text' ||
                block.t === 'set_number' ||
                block.t === 'set_image' ||
                block.t === 'set_bar' ||
                block.t === 'set_list' ||
                block.t === 'set_table' ||
                block.t === 'set_table_cell'
            ) {
                return 'before';
            }

            if (
                block.t === 'add_number' ||
                block.t === 'subtract_number' ||
                block.t === 'add_bar' ||
                block.t === 'subtract_bar'
            ) {
                return 'after-value';
            }

            if (
                block.t === 'add_item' ||
                block.t === 'remove_item' ||
                block.t === 'set_item_quantity' ||
                block.t === 'toggle_status' ||
                block.t === 'set_status'
            ) {
                return 'after-name';
            }

            return '';
        },
        valueLabel(block: MacroBlock): string {
            switch (block.t) {
                case 'result':
                    return this.resultValueLabel(block);
                case 'set_var':
                    return 'Valor da variável';
                case 'say':
                    return 'Mensagem';
                case 'set_text':
                    return 'Texto para escrever no atributo';
                case 'set_number':
                    return 'Valor para definir número no atributo';
                case 'add_number':
                    return 'Valor a somar ao atributo';
                case 'subtract_number':
                    return 'Valor a subtrair do atributo';
                case 'set_image':
                    return 'Imagem para definir no atributo';
                case 'set_bar':
                    return 'Valor para definir a barra';
                case 'add_bar':
                    return 'Valor a somar à barra';
                case 'subtract_bar':
                    return 'Valor a subtrair da barra';
                default:
                    return 'Valor';
            }
        },
        blockLabel(block: MacroBlock): string {
            return blockLabels[block.t];
        },
        blockClass(block: MacroBlock): string {
            return `site-macro-bloco--${blockCategories[block.t]}`;
        },
        hasTarget(block: MacroBlock): block is Extract<MacroBlock, { target: MacroAttrRef }> {
            return 'target' in block;
        },
        patchTargetSection(index: number, section: string): void {
            const block = this.modelValue[index];

            if (!block || !this.hasTarget(block)) {
                return;
            }

            this.patchBlock(index, { ...block, target: { ...block.target, section } } as MacroBlock);
        },
        patchTargetAttribute(index: number, attribute: string): void {
            const block = this.modelValue[index];

            if (!block || !this.hasTarget(block)) {
                return;
            }

            this.patchBlock(index, { ...block, target: { ...block.target, attribute } } as MacroBlock);
        },
        patchValue(index: number, value: MacroValue): void {
            const block = this.modelValue[index];

            if (!block || !('value' in block)) {
                return;
            }

            this.patchBlock(index, { ...block, value } as MacroBlock);
        },
        patchNamedValue(
            index: number,
            field: 'name' | 'item' | 'quantity' | 'active' | 'row' | 'column' | 'cond' | 'times',
            value: MacroValue
        ): void {
            const block = this.modelValue[index];

            if (!block) {
                return;
            }

            this.patchBlock(index, { ...block, [field]: value } as MacroBlock);
        },
        patchVarName(index: number, name: string): void {
            const block = this.modelValue[index];

            if (block?.t === 'set_var') {
                this.patchBlock(index, { ...block, name });
            }
        },
        patchQuantityIncluded(index: number, include: boolean, event: Event): void {
            void event;
            const block = this.modelValue[index];

            if (block?.t !== 'add_item') {
                return;
            }

            if (include) {
                this.patchBlock(index, { ...block, quantity: { t: 'num', v: 1 } });
            } else {
                const { quantity: _quantity, ...rest } = block;
                this.patchBlock(index, rest as MacroBlock);
            }
        },
        hasQuantity(block: MacroBlock): boolean {
            return block.t === 'add_item' && block.quantity !== undefined;
        },
        patchThen(index: number, blocks: MacroBlock[]): void {
            const block = this.modelValue[index];

            if (block?.t === 'if') {
                this.patchBlock(index, { ...block, then: blocks });
            }
        },
        patchElse(index: number, blocks: MacroBlock[]): void {
            const block = this.modelValue[index];

            if (block?.t === 'if') {
                this.patchBlock(index, { ...block, else: blocks });
            }
        },
        addElse(index: number): void {
            const block = this.modelValue[index];

            if (block?.t === 'if') {
                this.patchBlock(index, { ...block, else: [] });
            }
        },
        patchBody(index: number, blocks: MacroBlock[]): void {
            const block = this.modelValue[index];

            if (block?.t === 'repeat' || block?.t === 'repeat_while') {
                this.patchBlock(index, { ...block, body: blocks });
            }
        },
        patchListItem(index: number, itemIndex: number, value: MacroValue): void {
            const block = this.modelValue[index];

            if (block?.t === 'set_list') {
                this.patchBlock(index, {
                    ...block,
                    items: block.items.map((item, position) => (position === itemIndex ? value : item))
                });
            }
        },
        addListItem(index: number): void {
            const block = this.modelValue[index];

            if (block?.t === 'set_list' && block.items.length < 32) {
                this.patchBlock(index, { ...block, items: [...block.items, { t: 'text', v: '' }] });
            }
        },
        removeListItem(index: number, itemIndex: number): void {
            const block = this.modelValue[index];

            if (block?.t !== 'set_list') {
                return;
            }

            const items = block.items.filter((_, position) => position !== itemIndex);
            this.patchBlock(index, { ...block, items: items.length ? items : [{ t: 'text', v: '' }] });
        },
        patchTableCell(index: number, rowIndex: number, cellIndex: number, value: MacroValue): void {
            const block = this.modelValue[index];

            if (block?.t === 'set_table') {
                this.patchBlock(index, {
                    ...block,
                    rows: block.rows.map((row, position) =>
                        position === rowIndex
                            ? row.map((cell, cellPosition) => (cellPosition === cellIndex ? value : cell))
                            : row
                    )
                });
            }
        },
        addTableRow(index: number): void {
            const block = this.modelValue[index];

            if (block?.t === 'set_table' && block.rows.length < 100) {
                const width = block.rows[0]?.length ?? 2;
                this.patchBlock(index, {
                    ...block,
                    rows: [...block.rows, Array.from({ length: width }, () => ({ t: 'text', v: '' }) as MacroValue)]
                });
            }
        },
        removeTableRow(index: number, rowIndex: number): void {
            const block = this.modelValue[index];

            if (block?.t === 'set_table') {
                this.patchBlock(index, { ...block, rows: block.rows.filter((_, position) => position !== rowIndex) });
            }
        },
        addTableCell(index: number, rowIndex: number): void {
            const block = this.modelValue[index];

            if (block?.t !== 'set_table') {
                return;
            }

            const row = block.rows[rowIndex];

            if (!row || row.length >= 8) {
                return;
            }

            this.patchBlock(index, {
                ...block,
                rows: block.rows.map((current, position) =>
                    position === rowIndex ? [...current, { t: 'text', v: '' } as MacroValue] : current
                )
            });
        },
        removeTableCell(index: number, rowIndex: number, cellIndex: number): void {
            const block = this.modelValue[index];

            if (block?.t === 'set_table') {
                this.patchBlock(index, {
                    ...block,
                    rows: block.rows.map((row, position) =>
                        position === rowIndex ? row.filter((_, cellPosition) => cellPosition !== cellIndex) : row
                    )
                });
            }
        },
        sectionSuggestions(): string[] {
            return this.sectionNames.length ? this.sectionNames : Object.keys(this.attributeOptions);
        },
        attributesFor(block: MacroBlock): string[] {
            if (!this.hasTarget(block)) {
                return [];
            }

            return this.attributeOptions[block.target.section] ?? [];
        },
        targetSection(block: MacroBlock): string {
            return this.hasTarget(block) ? block.target.section : '';
        },
        targetAttribute(block: MacroBlock): string {
            return this.hasTarget(block) ? block.target.attribute : '';
        }
    }
});
</script>

<template>
    <div
        class="site-macro-blocos site-macro-receita"
        :class="{ 'site-macro-blocos--aninhado': nested }"
    >
        <div class="site-macro-receita__coluna">
            <div class="site-macro-pilha">
                <p
                    class="kami-sr-only"
                    aria-live="polite"
                >
                    {{ announcement }}
                </p>
                <div
                    v-if="!nested"
                    class="site-macro-receita__barra"
                >
                    <div class="site-macro-receita__barra-info">
                        <p class="site-macro-pilha__titulo">{{ pileHeader }}</p>
                        <p class="site-macro-receita__barra-dica">Toque num bloco para editar</p>
                    </div>
                    <KamiButton
                        variant="primary"
                        class="site-macro-receita__testar-mobile"
                        :disabled="!modelValue.length"
                        @click="testar"
                    >
                        {{ testing ? 'PARAR TESTE' : 'TESTAR' }}
                    </KamiButton>
                </div>
                <div
                    v-if="!nested && (testMessage || testMessages.length)"
                    class="site-macro-receita__mobile-feedback"
                >
                    <p
                        v-if="testMessage"
                        role="status"
                        class="site-macro-receita__teste"
                        :class="{ 'site-macro-receita__teste--erro': testIsError }"
                    >
                        {{ testMessage }}
                    </p>
                    <div
                        v-if="testMessages.length"
                        class="site-macro-receita__teste-mensagens"
                    >
                        <p
                            v-for="(message, messageIndex) in testMessages"
                            :key="messageIndex"
                            class="site-macro-receita__teste-mensagem"
                        >
                            {{ messageIndex + 1 }}. {{ message }}
                        </p>
                    </div>
                </div>
                <div
                    v-if="!nested"
                    class="site-macro-pilha__cabecalho"
                >
                    <p class="site-macro-pilha__titulo">{{ pileHeader }}</p>
                    <p class="site-macro-pilha__dica">
                        USE
                        <KamiIcon
                            name="arrow-up"
                            :size="14"
                        />
                        <KamiIcon
                            name="arrow-down"
                            :size="14"
                        />
                        OU A ALÇA PARA REORDENAR
                    </p>
                </div>
                <p
                    v-if="limitError"
                    class="site-macro-aviso site-macro-aviso--vermelho"
                    role="alert"
                >
                    {{ limitError }}
                </p>

                <article
                    v-for="(block, index) in modelValue"
                    :key="`${block.t}-${index}`"
                    class="site-macro-bloco"
                    :class="[
                        blockClass(block),
                        `site-macro-bloco--tipo-${block.t}`,
                        {
                            'site-macro-bloco--aberta': isBlockExpanded(index),
                            'site-macro-bloco--arrastando': draggingIndex === index,
                            'site-macro-bloco--drop-before':
                                dragOverIndex === index && !dragOverAfter && draggingIndex !== index,
                            'site-macro-bloco--drop-after':
                                dragOverIndex === index && dragOverAfter && draggingIndex !== index
                        }
                    ]"
                    @dragover="dragOverBlock(index, $event)"
                    @dragleave="dragOverIndex = null"
                    @drop="dropBlock(index, $event)"
                >
                    <header class="site-macro-bloco__topo site-macro-bloco__chrome site-macro-instrucao__cabecalho">
                        <button
                            type="button"
                            class="site-macro-bloco__alca"
                            draggable="true"
                            :aria-label="`Arrastar instrução ${blockLabel(block)} pela alça. Use subir e descer pelo teclado.`"
                            @dragstart="startDrag(index, $event)"
                            @dragend="clearDrag"
                            @click.prevent
                        >
                            <KamiIcon
                                name="grip"
                                :size="22"
                            />
                        </button>
                        <span
                            v-if="!nested"
                            class="site-macro-instrucao__numero"
                            :class="`site-macro-instrucao__numero--${blockCategories[block.t]}`"
                            aria-hidden="true"
                        >
                            {{ index + 1 }}
                        </span>
                        <button
                            type="button"
                            class="site-macro-bloco__titulos"
                            :aria-expanded="isBlockExpanded(index)"
                            @click="toggleBlock(index)"
                        >
                            <span class="site-macro-instrucao__titulo">{{ instructionTitle(block) }}</span>
                            <span
                                v-if="mobileSummary(block)"
                                class="site-macro-bloco__resumo"
                            >
                                {{ mobileSummary(block) }}
                            </span>
                        </button>
                        <button
                            v-if="blockHasError(block)"
                            type="button"
                            class="site-macro-instrucao__erro"
                            @click="focusInstructionError(index, $event)"
                        >
                            VERIFICAR
                        </button>
                        <span class="site-macro-bloco__acoes">
                            <button
                                type="button"
                                class="site-macro-icone site-macro-bloco__acao"
                                :disabled="index === 0"
                                :aria-label="`Mover instrução ${blockLabel(block)} para cima`"
                                @click="moveBlock(index, -1)"
                            >
                                <KamiIcon
                                    name="arrow-up"
                                    :size="22"
                                />
                            </button>
                            <button
                                type="button"
                                class="site-macro-icone site-macro-bloco__acao"
                                :disabled="index === modelValue.length - 1"
                                :aria-label="`Mover instrução ${blockLabel(block)} para baixo`"
                                @click="moveBlock(index, 1)"
                            >
                                <KamiIcon
                                    name="arrow-down"
                                    :size="22"
                                />
                            </button>
                            <button
                                type="button"
                                class="site-macro-icone site-macro-bloco__acao"
                                :aria-label="`Duplicar instrução ${blockLabel(block)}`"
                                @click="duplicateBlock(index)"
                            >
                                <KamiIcon
                                    name="copy"
                                    :size="22"
                                />
                            </button>
                            <button
                                type="button"
                                class="site-macro-icone site-macro-icone--perigo site-macro-bloco__acao"
                                :aria-label="`Excluir instrução ${blockLabel(block)}`"
                                @click="removeBlock(index)"
                            >
                                <KamiIcon
                                    name="x"
                                    :size="22"
                                />
                            </button>
                            <button
                                type="button"
                                class="site-macro-icone site-macro-bloco__acoes-mais"
                                :aria-label="`Ações do bloco ${blockLabel(block)}`"
                                :aria-haspopup="'dialog'"
                                @click="openBlockActions(index)"
                            >
                                <KamiIcon
                                    name="more"
                                    :size="20"
                                />
                            </button>
                        </span>
                    </header>

                    <div class="site-macro-bloco__corpo">
                        <div class="site-macro-bloco__frase">
                            <span
                                v-if="block.t === 'result' && isRollResult(block)"
                                class="site-macro-bloco__texto"
                            >
                                Rolar
                            </span>
                            <span
                                v-else-if="block.t === 'result'"
                                class="site-macro-bloco__texto"
                            >
                                Definir resultado como
                            </span>
                            <span
                                v-else-if="block.t === 'say'"
                                class="site-macro-bloco__texto"
                            >
                                Mostrar
                            </span>
                            <span
                                v-else-if="block.t === 'set_var'"
                                class="site-macro-bloco__texto"
                            >
                                Definir variável
                            </span>
                            <span
                                v-else-if="block.t === 'set_text'"
                                class="site-macro-bloco__texto"
                            >
                                Escrever em
                            </span>
                            <span
                                v-else-if="block.t === 'set_number'"
                                class="site-macro-bloco__texto"
                            >
                                Definir em
                            </span>
                            <span
                                v-else-if="block.t === 'add_number'"
                                class="site-macro-bloco__texto"
                            >
                                Somar
                            </span>
                            <span
                                v-else-if="block.t === 'subtract_number'"
                                class="site-macro-bloco__texto"
                            >
                                Subtrair
                            </span>
                            <span
                                v-else-if="block.t === 'set_image'"
                                class="site-macro-bloco__texto"
                            >
                                Definir imagem de
                            </span>
                            <span
                                v-else-if="block.t === 'set_bar'"
                                class="site-macro-bloco__texto"
                            >
                                Definir barra
                            </span>
                            <span
                                v-else-if="block.t === 'add_bar'"
                                class="site-macro-bloco__texto"
                            >
                                Somar
                            </span>
                            <span
                                v-else-if="block.t === 'subtract_bar'"
                                class="site-macro-bloco__texto"
                            >
                                Subtrair
                            </span>
                            <span
                                v-else-if="block.t === 'add_item'"
                                class="site-macro-bloco__texto"
                            >
                                Adicionar
                            </span>
                            <span
                                v-else-if="block.t === 'remove_item'"
                                class="site-macro-bloco__texto"
                            >
                                Remover
                            </span>
                            <span
                                v-else-if="block.t === 'set_item_quantity'"
                                class="site-macro-bloco__texto"
                            >
                                Definir quantidade de
                            </span>
                            <span
                                v-else-if="block.t === 'set_list'"
                                class="site-macro-bloco__texto"
                            >
                                Definir lista
                            </span>
                            <span
                                v-else-if="block.t === 'toggle_status'"
                                class="site-macro-bloco__texto"
                            >
                                Alternar status
                            </span>
                            <span
                                v-else-if="block.t === 'set_status'"
                                class="site-macro-bloco__texto"
                            >
                                Definir status
                            </span>
                            <span
                                v-else-if="block.t === 'set_table_cell'"
                                class="site-macro-bloco__texto"
                            >
                                Definir célula
                            </span>
                            <span
                                v-else-if="block.t === 'set_table'"
                                class="site-macro-bloco__texto"
                            >
                                Definir tabela
                            </span>
                            <span
                                v-else-if="block.t === 'if'"
                                class="site-macro-bloco__texto"
                            >
                                Se
                            </span>
                            <span
                                v-else-if="block.t === 'repeat'"
                                class="site-macro-bloco__texto"
                            >
                                Repetir
                            </span>
                            <span
                                v-else-if="block.t === 'repeat_while'"
                                class="site-macro-bloco__texto"
                            >
                                Repetir enquanto
                            </span>

                            <input
                                v-if="block.t === 'set_var'"
                                class="kami-input site-macro-chip"
                                type="text"
                                maxlength="32"
                                aria-label="Nome da variável definida"
                                :value="block.name"
                                @input="patchVarName(index, ($event.target as HTMLInputElement).value)"
                            />
                            <span
                                v-if="block.t === 'set_var'"
                                aria-hidden="true"
                            >
                                =
                            </span>
                            <KamiMacroValueEditor
                                v-if="block.t === 'if'"
                                :model-value="block.cond"
                                label="Condição do se"
                                :has-sheet="hasSheet"
                                :section-names="sectionNames"
                                :attribute-options="attributeOptions"
                                compact
                                simple
                                @update:model-value="patchNamedValue(index, 'cond', $event)"
                            />
                            <span
                                v-if="block.t === 'if'"
                                class="site-macro-bloco__texto"
                            >
                                então
                            </span>
                            <KamiMacroValueEditor
                                v-if="block.t === 'repeat'"
                                :model-value="block.times"
                                label="Quantidade de vezes para repetir"
                                :has-sheet="hasSheet"
                                :section-names="sectionNames"
                                :attribute-options="attributeOptions"
                                compact
                                simple
                                @update:model-value="patchNamedValue(index, 'times', $event)"
                            />
                            <span
                                v-if="block.t === 'repeat'"
                                class="site-macro-bloco__texto"
                            >
                                vezes
                            </span>
                            <KamiMacroValueEditor
                                v-if="block.t === 'repeat_while'"
                                :model-value="block.cond"
                                label="Condição para repetir enquanto"
                                :has-sheet="hasSheet"
                                :section-names="sectionNames"
                                :attribute-options="attributeOptions"
                                compact
                                simple
                                @update:model-value="patchNamedValue(index, 'cond', $event)"
                            />

                            <span
                                v-if="targetPosition(block) === 'before'"
                                class="site-macro-bloco__alvo"
                            >
                                <input
                                    class="kami-input site-macro-chip"
                                    type="text"
                                    :list="`macro-secoes-${depth}-${index}`"
                                    :value="targetSection(block)"
                                    :disabled="!hasSheet"
                                    :aria-label="`Seção do atributo do bloco ${blockLabel(block)}`"
                                    @input="patchTargetSection(index, ($event.target as HTMLInputElement).value)"
                                />
                                <KamiIcon
                                    name="chevron-right"
                                    :size="14"
                                />
                                <input
                                    class="kami-input site-macro-chip"
                                    type="text"
                                    :list="`macro-atributos-${depth}-${index}`"
                                    :value="targetAttribute(block)"
                                    :disabled="!hasSheet"
                                    :aria-label="`Atributo do bloco ${blockLabel(block)}`"
                                    @input="patchTargetAttribute(index, ($event.target as HTMLInputElement).value)"
                                />
                                <datalist :id="`macro-secoes-${depth}-${index}`">
                                    <option
                                        v-for="name in sectionSuggestions()"
                                        :key="name"
                                        :value="name"
                                    />
                                </datalist>
                                <datalist :id="`macro-atributos-${depth}-${index}`">
                                    <option
                                        v-for="name in attributesFor(block)"
                                        :key="name"
                                        :value="name"
                                    />
                                </datalist>
                                <span
                                    v-if="!hasSheet"
                                    class="site-macro-bloco__nota-ficha"
                                >
                                    Disponível apenas em macro dentro de uma ficha.
                                </span>
                            </span>
                            <span
                                v-if="block.t === 'set_text'"
                                class="site-macro-bloco__texto"
                            >
                                o texto
                            </span>
                            <span
                                v-if="block.t === 'set_number'"
                                class="site-macro-bloco__texto"
                            >
                                o valor
                            </span>
                            <span
                                v-if="block.t === 'set_image'"
                                class="site-macro-bloco__texto"
                            >
                                como
                            </span>
                            <span
                                v-if="block.t === 'set_bar'"
                                class="site-macro-bloco__texto"
                            >
                                para
                            </span>
                            <span
                                v-if="block.t === 'set_table_cell'"
                                class="site-macro-bloco__texto"
                            >
                                linha
                            </span>

                            <KamiMacroValueEditor
                                v-if="'value' in block && block.t !== 'set_table_cell'"
                                :model-value="block.value"
                                :label="valueLabel(block)"
                                :has-sheet="hasSheet"
                                :section-names="sectionNames"
                                :attribute-options="attributeOptions"
                                compact
                                simple
                                @update:model-value="patchValue(index, $event)"
                            />
                            <span
                                v-if="block.t === 'result' && isRollResult(block)"
                                class="site-macro-bloco__fluxo"
                                aria-hidden="true"
                            >
                                <KamiIcon
                                    name="arrow-right"
                                    :size="14"
                                />
                                resultado
                            </span>

                            <span
                                v-if="targetPosition(block) === 'after-value'"
                                class="site-macro-bloco__texto"
                            >
                                {{ block.t === 'add_number' ? 'em' : '' }}
                                {{ block.t === 'subtract_number' ? 'de' : '' }}
                                {{ block.t === 'add_bar' ? 'à barra' : '' }}
                                {{ block.t === 'subtract_bar' ? 'da barra' : '' }}
                            </span>
                            <span
                                v-if="targetPosition(block) === 'after-value'"
                                class="site-macro-bloco__alvo"
                            >
                                <input
                                    class="kami-input site-macro-chip"
                                    type="text"
                                    :list="`macro-secoes-${depth}-${index}`"
                                    :value="targetSection(block)"
                                    :disabled="!hasSheet"
                                    :aria-label="`Seção do atributo do bloco ${blockLabel(block)}`"
                                    @input="patchTargetSection(index, ($event.target as HTMLInputElement).value)"
                                />
                                <KamiIcon
                                    name="chevron-right"
                                    :size="14"
                                />
                                <input
                                    class="kami-input site-macro-chip"
                                    type="text"
                                    :list="`macro-atributos-${depth}-${index}`"
                                    :value="targetAttribute(block)"
                                    :disabled="!hasSheet"
                                    :aria-label="`Atributo do bloco ${blockLabel(block)}`"
                                    @input="patchTargetAttribute(index, ($event.target as HTMLInputElement).value)"
                                />
                                <datalist :id="`macro-secoes-${depth}-${index}`">
                                    <option
                                        v-for="name in sectionSuggestions()"
                                        :key="name"
                                        :value="name"
                                    />
                                </datalist>
                                <datalist :id="`macro-atributos-${depth}-${index}`">
                                    <option
                                        v-for="name in attributesFor(block)"
                                        :key="name"
                                        :value="name"
                                    />
                                </datalist>
                                <span
                                    v-if="!hasSheet"
                                    class="site-macro-bloco__nota-ficha"
                                >
                                    Disponível apenas em macro dentro de uma ficha.
                                </span>
                            </span>

                            <KamiMacroValueEditor
                                v-if="
                                    block.t === 'add_item' ||
                                    block.t === 'remove_item' ||
                                    block.t === 'set_item_quantity'
                                "
                                :model-value="block.name"
                                label="Nome do item"
                                :has-sheet="hasSheet"
                                :section-names="sectionNames"
                                :attribute-options="attributeOptions"
                                compact
                                simple
                                @update:model-value="patchNamedValue(index, 'name', $event)"
                            />
                            <KamiMacroValueEditor
                                v-if="block.t === 'toggle_status' || block.t === 'set_status'"
                                :model-value="block.item"
                                label="Status (nome ou id)"
                                :has-sheet="hasSheet"
                                :section-names="sectionNames"
                                :attribute-options="attributeOptions"
                                compact
                                simple
                                @update:model-value="patchNamedValue(index, 'item', $event)"
                            />

                            <span
                                v-if="targetPosition(block) === 'after-name'"
                                class="site-macro-bloco__texto"
                            >
                                {{ block.t === 'toggle_status' || block.t === 'set_status' ? 'em' : '' }}
                                {{ block.t === 'add_item' ? 'em' : '' }}
                                {{ block.t === 'remove_item' ? 'de' : '' }}
                                {{ block.t === 'set_item_quantity' ? 'em' : '' }}
                            </span>
                            <span
                                v-if="targetPosition(block) === 'after-name'"
                                class="site-macro-bloco__alvo"
                            >
                                <input
                                    class="kami-input site-macro-chip"
                                    type="text"
                                    :list="`macro-secoes-${depth}-${index}`"
                                    :value="targetSection(block)"
                                    :disabled="!hasSheet"
                                    :aria-label="`Seção do atributo do bloco ${blockLabel(block)}`"
                                    @input="patchTargetSection(index, ($event.target as HTMLInputElement).value)"
                                />
                                <KamiIcon
                                    name="chevron-right"
                                    :size="14"
                                />
                                <input
                                    class="kami-input site-macro-chip"
                                    type="text"
                                    :list="`macro-atributos-${depth}-${index}`"
                                    :value="targetAttribute(block)"
                                    :disabled="!hasSheet"
                                    :aria-label="`Atributo do bloco ${blockLabel(block)}`"
                                    @input="patchTargetAttribute(index, ($event.target as HTMLInputElement).value)"
                                />
                                <datalist :id="`macro-secoes-${depth}-${index}`">
                                    <option
                                        v-for="name in sectionSuggestions()"
                                        :key="name"
                                        :value="name"
                                    />
                                </datalist>
                                <datalist :id="`macro-atributos-${depth}-${index}`">
                                    <option
                                        v-for="name in attributesFor(block)"
                                        :key="name"
                                        :value="name"
                                    />
                                </datalist>
                                <span
                                    v-if="!hasSheet"
                                    class="site-macro-bloco__nota-ficha"
                                >
                                    Disponível apenas em macro dentro de uma ficha.
                                </span>
                            </span>

                            <KamiMacroValueEditor
                                v-if="block.t === 'set_item_quantity'"
                                :model-value="block.quantity"
                                label="Quantidade do item"
                                :has-sheet="hasSheet"
                                :section-names="sectionNames"
                                :attribute-options="attributeOptions"
                                compact
                                simple
                                @update:model-value="patchNamedValue(index, 'quantity', $event)"
                            />
                            <label
                                v-if="block.t === 'add_item'"
                                class="site-macro-bloco__check site-macro-chip"
                            >
                                <input
                                    type="checkbox"
                                    :checked="hasQuantity(block)"
                                    aria-label="Usar quantidade ao adicionar o item"
                                    @change="
                                        patchQuantityIncluded(
                                            index,
                                            ($event.target as HTMLInputElement).checked,
                                            $event
                                        )
                                    "
                                />
                                <span>Usar quantidade</span>
                            </label>
                            <KamiMacroValueEditor
                                v-if="block.t === 'add_item' && block.quantity"
                                :model-value="block.quantity"
                                label="Quantidade do item"
                                :has-sheet="hasSheet"
                                :section-names="sectionNames"
                                :attribute-options="attributeOptions"
                                compact
                                simple
                                @update:model-value="patchNamedValue(index, 'quantity', $event)"
                            />
                            <span
                                v-if="block.t === 'set_status'"
                                class="site-macro-bloco__texto"
                            >
                                como
                            </span>
                            <KamiMacroValueEditor
                                v-if="block.t === 'set_status'"
                                :model-value="block.active"
                                label="Status ativo?"
                                :has-sheet="hasSheet"
                                :section-names="sectionNames"
                                :attribute-options="attributeOptions"
                                compact
                                simple
                                @update:model-value="patchNamedValue(index, 'active', $event)"
                            />
                            <KamiMacroValueEditor
                                v-if="block.t === 'set_table_cell'"
                                :model-value="block.row"
                                label="Linha da célula"
                                :has-sheet="hasSheet"
                                :section-names="sectionNames"
                                :attribute-options="attributeOptions"
                                compact
                                simple
                                @update:model-value="patchNamedValue(index, 'row', $event)"
                            />
                            <span
                                v-if="block.t === 'set_table_cell'"
                                class="site-macro-bloco__texto"
                            >
                                coluna
                            </span>
                            <KamiMacroValueEditor
                                v-if="block.t === 'set_table_cell'"
                                :model-value="block.column"
                                label="Coluna da célula"
                                :has-sheet="hasSheet"
                                :section-names="sectionNames"
                                :attribute-options="attributeOptions"
                                compact
                                simple
                                @update:model-value="patchNamedValue(index, 'column', $event)"
                            />
                            <span
                                v-if="block.t === 'set_table_cell'"
                                class="site-macro-bloco__texto"
                            >
                                como
                            </span>
                            <KamiMacroValueEditor
                                v-if="block.t === 'set_table_cell'"
                                :model-value="block.value"
                                label="Valor da célula"
                                :has-sheet="hasSheet"
                                :section-names="sectionNames"
                                :attribute-options="attributeOptions"
                                compact
                                simple
                                @update:model-value="patchValue(index, $event)"
                            />
                            <span
                                v-if="block.t === 'set_list'"
                                class="site-macro-receita__resumo-chip"
                            >
                                {{ block.items.length }} {{ block.items.length === 1 ? 'item' : 'itens' }}
                            </span>
                            <button
                                v-if="block.t === 'set_list'"
                                type="button"
                                class="site-macro-receita__toggle"
                                :aria-expanded="isExpansaoOpen(index)"
                                @click="toggleExpansao(index)"
                            >
                                {{ isExpansaoOpen(index) ? 'FECHAR ITENS' : 'EDITAR ITENS' }}
                            </button>
                            <span
                                v-if="block.t === 'set_table'"
                                class="site-macro-receita__resumo-chip"
                            >
                                {{ block.rows.length }} × {{ block.rows[0]?.length ?? 0 }}
                            </span>
                            <button
                                v-if="block.t === 'set_table'"
                                type="button"
                                class="site-macro-receita__toggle"
                                :aria-expanded="isExpansaoOpen(index)"
                                @click="toggleExpansao(index)"
                            >
                                {{ isExpansaoOpen(index) ? 'FECHAR CÉLULAS' : 'EDITAR CÉLULAS' }}
                            </button>
                        </div>

                        <div
                            v-if="block.t === 'set_list' && isExpansaoOpen(index)"
                            class="site-macro-bloco__expansao"
                        >
                            <div
                                v-for="(item, itemIndex) in block.items"
                                :key="itemIndex"
                                class="site-macro-bloco__linha-valor"
                            >
                                <KamiMacroValueEditor
                                    :model-value="item"
                                    :label="`Item ${itemIndex + 1} da lista`"
                                    :has-sheet="hasSheet"
                                    :section-names="sectionNames"
                                    :attribute-options="attributeOptions"
                                    compact
                                    simple
                                    @update:model-value="patchListItem(index, itemIndex, $event)"
                                />
                                <KamiButton
                                    size="sm"
                                    :aria-label="`Remover item ${itemIndex + 1} da lista`"
                                    @click="removeListItem(index, itemIndex)"
                                >
                                    <KamiIcon
                                        name="x"
                                        :size="18"
                                    />
                                </KamiButton>
                            </div>
                            <KamiButton
                                size="sm"
                                :disabled="block.items.length >= 32"
                                @click="addListItem(index)"
                            >
                                <KamiIcon
                                    name="plus"
                                    :size="16"
                                />
                                ITEM
                            </KamiButton>
                        </div>

                        <div
                            v-if="block.t === 'set_table' && isExpansaoOpen(index)"
                            class="site-macro-bloco__expansao"
                        >
                            <div
                                v-for="(row, rowIndex) in block.rows"
                                :key="rowIndex"
                                class="site-macro-bloco__tabela-linha"
                            >
                                <span class="site-macro-bloco__tabela-rotulo">Linha {{ rowIndex + 1 }}</span>
                                <div
                                    v-for="(cell, cellIndex) in row"
                                    :key="cellIndex"
                                    class="site-macro-bloco__linha-valor"
                                >
                                    <KamiMacroValueEditor
                                        :model-value="cell"
                                        :label="`Célula ${cellIndex + 1} da linha ${rowIndex + 1}`"
                                        :has-sheet="hasSheet"
                                        :section-names="sectionNames"
                                        :attribute-options="attributeOptions"
                                        compact
                                        simple
                                        @update:model-value="patchTableCell(index, rowIndex, cellIndex, $event)"
                                    />
                                    <KamiButton
                                        size="sm"
                                        :aria-label="`Remover célula ${cellIndex + 1} da linha ${rowIndex + 1}`"
                                        @click="removeTableCell(index, rowIndex, cellIndex)"
                                    >
                                        <KamiIcon
                                            name="x"
                                            :size="18"
                                        />
                                    </KamiButton>
                                </div>
                                <div class="site-macro-bloco__acoes-linha">
                                    <KamiButton
                                        size="sm"
                                        :disabled="row.length >= 8"
                                        @click="addTableCell(index, rowIndex)"
                                    >
                                        <KamiIcon
                                            name="plus"
                                            :size="16"
                                        />
                                        CÉLULA
                                    </KamiButton>
                                    <KamiButton
                                        size="sm"
                                        @click="removeTableRow(index, rowIndex)"
                                    >
                                        REMOVER LINHA
                                    </KamiButton>
                                </div>
                            </div>
                            <KamiButton
                                size="sm"
                                :disabled="block.rows.length >= 100"
                                @click="addTableRow(index)"
                            >
                                <KamiIcon
                                    name="plus"
                                    :size="16"
                                />
                                LINHA
                            </KamiButton>
                        </div>

                        <div
                            v-if="block.t === 'if'"
                            class="site-macro-receita__faixas"
                        >
                            <section
                                class="site-macro-receita__faixa site-macro-receita__faixa--se"
                                :class="{ 'site-macro-receita__faixa--aberta': isBranchOpen(index, 'then') }"
                            >
                                <h4 class="site-macro-receita__faixa-rotulo">SE</h4>
                                <button
                                    type="button"
                                    class="site-macro-receita__faixa-toggle"
                                    :aria-expanded="isBranchOpen(index, 'then')"
                                    @click="toggleBranch(index, 'then')"
                                >
                                    <span class="site-macro-receita__faixa-rotulo">SE</span>
                                    <span class="site-macro-receita__faixa-resumo">{{
                                        branchActionCountLabel(block.then)
                                    }}</span>
                                    <KamiIcon
                                        :name="isBranchOpen(index, 'then') ? 'chevron-up' : 'chevron-right'"
                                        :size="18"
                                    />
                                </button>
                                <KamiMacroBlocksEditor
                                    :model-value="block.then"
                                    :depth="depth + 1"
                                    nested
                                    :has-sheet="hasSheet"
                                    :sheet="sheet"
                                    :section-names="sectionNames"
                                    :attribute-options="attributeOptions"
                                    @update:model-value="patchThen(index, $event)"
                                />
                            </section>
                            <section
                                v-if="block.else !== undefined"
                                class="site-macro-receita__faixa site-macro-receita__faixa--senao"
                                :class="{ 'site-macro-receita__faixa--aberta': isBranchOpen(index, 'else') }"
                            >
                                <h4 class="site-macro-receita__faixa-rotulo">SENÃO</h4>
                                <button
                                    type="button"
                                    class="site-macro-receita__faixa-toggle"
                                    :aria-expanded="isBranchOpen(index, 'else')"
                                    @click="toggleBranch(index, 'else')"
                                >
                                    <span class="site-macro-receita__faixa-rotulo">SENÃO</span>
                                    <span class="site-macro-receita__faixa-resumo">{{
                                        branchActionCountLabel(block.else)
                                    }}</span>
                                    <KamiIcon
                                        :name="isBranchOpen(index, 'else') ? 'chevron-up' : 'chevron-right'"
                                        :size="18"
                                    />
                                </button>
                                <KamiMacroBlocksEditor
                                    :model-value="block.else"
                                    :depth="depth + 1"
                                    nested
                                    :has-sheet="hasSheet"
                                    :sheet="sheet"
                                    :section-names="sectionNames"
                                    :attribute-options="attributeOptions"
                                    @update:model-value="patchElse(index, $event)"
                                />
                            </section>
                            <KamiButton
                                v-else
                                size="sm"
                                class="site-macro-bloco__adicionar-senao"
                                @click="addElse(index)"
                            >
                                <KamiIcon
                                    name="plus"
                                    :size="16"
                                />
                                SENÃO
                            </KamiButton>
                        </div>

                        <button
                            v-if="block.t === 'repeat' || block.t === 'repeat_while'"
                            type="button"
                            class="site-macro-receita__toggle"
                            :aria-expanded="isRepeatOpen(index, block)"
                            :aria-controls="`${receitaId}-acoes-${index}`"
                            @click="toggleRepeat(index, block)"
                        >
                            {{ isRepeatOpen(index, block) ? 'FECHAR AÇÕES' : 'EDITAR AÇÕES' }}
                        </button>
                        <div
                            v-if="(block.t === 'repeat' || block.t === 'repeat_while') && isRepeatOpen(index, block)"
                            :id="`${receitaId}-acoes-${index}`"
                            class="site-macro-bloco__aninhado"
                        >
                            <div class="site-macro-bloco__ramo">
                                <KamiMacroBlocksEditor
                                    :model-value="block.body"
                                    :depth="depth + 1"
                                    nested
                                    :has-sheet="hasSheet"
                                    :sheet="sheet"
                                    :section-names="sectionNames"
                                    :attribute-options="attributeOptions"
                                    @update:model-value="patchBody(index, $event)"
                                />
                            </div>
                        </div>
                    </div>
                </article>

                <div
                    v-if="!modelValue.length && !nested"
                    class="site-macro-receita__vazio"
                >
                    Seu botão está vazio. Comece escolhendo uma ação.
                </div>
                <p
                    v-else-if="!modelValue.length"
                    class="site-macro-receita__vazio-ramo"
                >
                    Nenhuma ação ainda.
                </p>

                <div
                    v-if="nested"
                    class="site-macro-bloco__adicionar"
                >
                    <label>
                        <span class="kami-sr-only">Novo bloco</span>
                        <select
                            v-model="selectedKind"
                            class="kami-input"
                            aria-label="Novo bloco"
                        >
                            <optgroup
                                v-for="category in paletteCategories"
                                :key="category.id"
                                :label="category.label"
                            >
                                <option
                                    v-for="entry in entriesFor(category.id)"
                                    :key="entry.kind"
                                    :value="entry.kind"
                                    :disabled="Boolean(entry.needsSheet && !hasSheet)"
                                >
                                    {{ entry.label }}{{ entry.needsSheet && !hasSheet ? ' — requer ficha' : '' }}
                                </option>
                            </optgroup>
                        </select>
                    </label>
                    <KamiButton
                        size="sm"
                        :disabled="!canAdd"
                        @click="appendSelected"
                    >
                        <KamiIcon
                            name="plus"
                            :size="16"
                        />
                        AÇÃO
                    </KamiButton>
                </div>

                <div
                    v-if="!nested"
                    class="site-macro-receita__adicionar"
                >
                    <button
                        type="button"
                        class="site-macro-receita__escolher"
                        :aria-expanded="addPanelOpen"
                        :aria-controls="`${receitaId}-painel-acoes`"
                        @click="addPanelOpen = !addPanelOpen"
                    >
                        <KamiIcon
                            name="plus"
                            :size="16"
                        />
                        <span class="site-macro-receita__escolher-longo">ESCOLHER O QUE ACONTECE</span>
                        <span class="site-macro-receita__escolher-curto">ADICIONAR BLOCO</span>
                    </button>
                    <div
                        v-if="addPanelOpen"
                        :id="`${receitaId}-painel-acoes`"
                        class="site-macro-receita__painel"
                    >
                        <p
                            v-if="!hasSheet"
                            class="site-macro-receita__dica"
                        >
                            Ações de atributo só funcionam em macro dentro de uma ficha. Variáveis, dados e lógica
                            funcionam em qualquer macro.
                        </p>
                        <div
                            v-for="group in intentionEntries"
                            :key="group.id"
                            class="site-macro-receita__grupo"
                            :class="`site-macro-receita__grupo--${group.id}`"
                        >
                            <h4 class="site-macro-receita__grupo-titulo">{{ group.label }}</h4>
                            <button
                                v-for="entry in group.entries"
                                :key="entry.kind"
                                type="button"
                                class="site-macro-receita__acao"
                                :disabled="isDisabledEntry(entry)"
                                :title="entryTitle(entry)"
                                @click="appendBlock(entry.kind)"
                            >
                                <span>{{ entry.label }}</span>
                                <span
                                    v-if="entry.needsSheet && !hasSheet"
                                    class="site-macro-paleta__selo"
                                >
                                    REQUER FICHA
                                </span>
                            </button>
                        </div>
                    </div>
                </div>

                <aside
                    v-if="!nested"
                    class="site-macro-receita__resumo-mobile"
                    aria-label="Resumo do botão"
                >
                    <h3 class="site-macro-receita__resumo-titulo">O BOTÃO VAI FAZER</h3>
                    <p class="site-macro-receita__resumo-texto">{{ recipeSummary }}</p>
                </aside>
            </div>
        </div>

        <aside
            v-if="!nested"
            class="site-macro-receita__resumo"
            aria-label="Resumo do botão"
        >
            <h3 class="site-macro-receita__resumo-titulo">O BOTÃO VAI FAZER</h3>
            <p class="site-macro-receita__resumo-texto">{{ recipeSummary }}</p>
            <KamiButton
                variant="primary"
                class="site-macro-receita__testar"
                :disabled="!modelValue.length"
                @click="testar"
            >
                {{ testing ? 'PARAR TESTE' : 'TESTAR' }}
            </KamiButton>
            <p
                v-if="testMessage"
                role="status"
                class="site-macro-receita__teste"
                :class="{ 'site-macro-receita__teste--erro': testIsError }"
            >
                {{ testMessage }}
            </p>
            <div
                v-if="testMessages.length"
                class="site-macro-receita__teste-mensagens"
            >
                <p
                    v-for="(message, messageIndex) in testMessages"
                    :key="messageIndex"
                    class="site-macro-receita__teste-mensagem"
                >
                    {{ messageIndex + 1 }}. {{ message }}
                </p>
            </div>
        </aside>

        <KamiActionSheet
            :open="actionMenuIndex !== null"
            :label="actionMenuLabel"
            :title="actionMenuTitle"
            @close="closeBlockActions"
        >
            <button
                type="button"
                class="site-macro-folha__acao"
                :disabled="actionMenuIndex === 0"
                @click="moveBlockFromMenu(-1)"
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
                :disabled="actionMenuIndex === modelValue.length - 1"
                @click="moveBlockFromMenu(1)"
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
                :disabled="!canAdd"
                @click="duplicateBlockFromMenu"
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
                @click="removeBlockFromMenu"
            >
                <KamiIcon
                    name="trash"
                    :size="18"
                />
                EXCLUIR
            </button>
        </KamiActionSheet>
    </div>
</template>
