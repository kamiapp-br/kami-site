import type { MacroButton } from '../../types/macro';

export interface TutorialExampleRecipe {
    /** Nome da variável guardada pela primeira instrução. */
    variableName: string;
    /** Fórmula de dados usada para guardar o valor. */
    formula: string;
    /** Rótulo da condição (ex.: "Se"). */
    conditionTitle: string;
    /** Texto do comparador (ex.: "maior que"). */
    compareLabel: string;
    /** Valor comparado com a variável. */
    threshold: number;
    /** Mensagem mostrada quando a condição é verdadeira. */
    thenMessage: string;
    /** Mensagem mostrada quando a condição é falsa. */
    elseMessage: string;
    /** Rótulo da instrução de resultado (ex.: "Resultado do botão ="). */
    resultPrefix: string;
    /** Variável devolvida como resultado. */
    resultVariable: string;
}

export interface TutorialExample {
    label: string;
    code: string;
    buttonName: string;
    summaryTitle: string;
    summary: string;
    recipe: TutorialExampleRecipe;
    /** Botão real executado pelo TESTAR da página. */
    button: MacroButton;
}

export interface TutorialParagraphBlock {
    type: 'paragraph';
    text: string;
}

export interface TutorialStepsBlock {
    type: 'steps';
    items: string[];
}

export interface TutorialListBlock {
    type: 'list';
    items: string[];
}

export interface TutorialCalloutBlock {
    type: 'callout';
    label: string;
    code?: string;
    text: string;
}

export interface TutorialCodeBlock {
    type: 'code';
    code: string;
    label?: string;
    language?: string;
}

export interface TutorialExampleBlock {
    type: 'example';
    example: TutorialExample;
}

export type TutorialBlock =
    | TutorialParagraphBlock
    | TutorialStepsBlock
    | TutorialListBlock
    | TutorialCalloutBlock
    | TutorialCodeBlock
    | TutorialExampleBlock;

export interface TutorialSection {
    title: string;
    blocks: TutorialBlock[];
}

export interface Tutorial {
    slug: string;
    title: string;
    summary: string;
    tags: string[];
    readingMinutes: number;
    sections: TutorialSection[];
}
