import type { MacroErrorResponse, MacroReference } from '~~/shared/types/macro';
import { MACRO_LIMIT_FREE } from '~~/shared/constants/macro';

export type MacroErrorCode = NonNullable<MacroErrorResponse['code']>;

export class MacroError extends Error {
    readonly code: MacroErrorCode;
    readonly statusCode: number;
    readonly references?: MacroReference[];

    constructor(code: MacroErrorCode, statusCode: number, message: string, references?: MacroReference[]) {
        super(message);
        this.name = 'MacroError';
        this.code = code;
        this.statusCode = statusCode;
        this.references = references;
    }
}

export class InvalidMacroError extends MacroError {
    constructor(message = 'Confira os dados do macro.') {
        super('invalid_macro', 400, message);
        this.name = 'InvalidMacroError';
    }
}

export class MacroNotFoundError extends MacroError {
    constructor() {
        super('macro_not_found', 404, 'Macro não encontrado.');
        this.name = 'MacroNotFoundError';
    }
}

export class MacroConflictError extends MacroError {
    constructor() {
        super('macro_conflict', 409, 'O macro foi alterado em outra janela. Recarregue e tente novamente.');
        this.name = 'MacroConflictError';
    }
}

export class MacroNameTakenError extends MacroError {
    constructor() {
        super('macro_name_taken', 409, 'Você já tem um macro com esse nome. Escolha outro.');
        this.name = 'MacroNameTakenError';
    }
}

export class MacroLimitError extends MacroError {
    constructor() {
        super(
            'macro_limit_reached',
            403,
            `Você atingiu o limite de ${MACRO_LIMIT_FREE} macros da conta. Exclua um macro para criar outro.`
        );
        this.name = 'MacroLimitError';
    }
}

export class MacroInUseError extends MacroError {
    constructor(references: MacroReference[]) {
        super('macro_in_use', 409, 'Este macro é usado por fichas. Confirme a exclusão para continuar.', references);
        this.name = 'MacroInUseError';
    }
}

export class MacroPasswordRequiredError extends MacroError {
    constructor() {
        super('macro_password_required', 401, 'Este macro precisa de senha.');
        this.name = 'MacroPasswordRequiredError';
    }
}

export class InvalidMacroPasswordError extends MacroError {
    constructor() {
        super('invalid_password', 403, 'Senha incorreta.');
        this.name = 'InvalidMacroPasswordError';
    }
}

export class MacroCloneConfirmationError extends MacroError {
    constructor(count: number) {
        super(
            'macro_clone_confirmation_required',
            409,
            `Esta ficha usa ${count} ${count === 1 ? 'documento Macro' : 'documentos Macro'}. Confirme a clonagem para continuar.`
        );
        this.name = 'MacroCloneConfirmationError';
    }
}

export interface MacroErrorDetails {
    statusCode: number;
    response: MacroErrorResponse;
}

export function resolveMacroError(error: unknown): MacroErrorDetails | null {
    if (!(error instanceof MacroError)) {
        return null;
    }

    return {
        statusCode: error.statusCode,
        response: {
            message: error.message,
            code: error.code,
            ...(error.references ? { references: error.references } : {})
        }
    };
}
