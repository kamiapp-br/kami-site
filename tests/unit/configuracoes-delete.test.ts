import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('configurações: exclusão de conta', () => {
    it('exige confirmação EXCLUIR exata e envia o valor digitado', () => {
        const source = readFileSync(new URL('../../app/pages/configuracoes.vue', import.meta.url), 'utf8');

        expect(source).toContain("if (this.deleteConfirmation !== 'EXCLUIR') {");
        expect(source).not.toContain('this.deleteConfirmation.trim()');
        expect(source).toContain(
            'body: { currentPassword: this.deletePassword, confirmation: this.deleteConfirmation }'
        );
    });
});
