export class EmailAlreadyRegisteredError extends Error {
    constructor() {
        super('E-mail já cadastrado');
        this.name = 'EmailAlreadyRegisteredError';
    }
}

export class InvalidCurrentPasswordError extends Error {
    constructor() {
        super('Senha atual incorreta');
        this.name = 'InvalidCurrentPasswordError';
    }
}

export class AccountNotFoundError extends Error {
    constructor() {
        super('Conta não encontrada');
        this.name = 'AccountNotFoundError';
    }
}
