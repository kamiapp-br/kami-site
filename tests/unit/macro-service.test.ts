import { compare } from 'bcryptjs';
import type { PoolClient } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MACRO_LIMIT_FREE } from '../../shared/constants/macro';
import type { MacroDocument } from '../../shared/types/macro';
import { macroRoom } from '../../shared/utils/realtime';
import {
    buildMacroCopyName,
    buildMacroQuota,
    createMacroService,
    type MacroRow
} from '../../server/services/macro.service';
import { setRealtimeServer, type RealtimeServer } from '../../server/services/realtime.service';
import {
    InvalidMacroError,
    InvalidMacroPasswordError,
    MacroCloneConfirmationError,
    MacroConflictError,
    MacroInUseError,
    MacroLimitError,
    MacroNameTakenError,
    MacroNotFoundError,
    MacroPasswordRequiredError,
    resolveMacroError
} from '../../server/services/macro-errors';

const createdAt = new Date('2026-05-01T10:00:00Z');
const lastUse = new Date('2026-10-31T15:30:00.123Z');
const version = lastUse.toISOString();

function createRow(overrides: Partial<MacroRow> = {}): MacroRow {
    return {
        id: 10,
        user_id: 42,
        macro_name: 'Golpe',
        document: { version: 1, buttons: [] },
        is_public: false,
        password_hash: null,
        button_count: 2,
        last_use: lastUse,
        created_at: createdAt,
        ...overrides
    };
}

interface ServiceDependencies {
    findMacro: ReturnType<typeof vi.fn>;
    findPublicMacroById: ReturnType<typeof vi.fn>;
    findMacroName: ReturnType<typeof vi.fn>;
    countMacros: ReturnType<typeof vi.fn>;
    listMacros: ReturnType<typeof vi.fn>;
    insertMacro: ReturnType<typeof vi.fn>;
    updateMacroRecord: ReturnType<typeof vi.fn>;
    updateMacroSharingRecord: ReturnType<typeof vi.fn>;
    deleteMacroRecord: ReturnType<typeof vi.fn>;
    findMacroReferences: ReturnType<typeof vi.fn>;
    macroExists: ReturnType<typeof vi.fn>;
}

afterEach(() => {
    setRealtimeServer(null);
});

function createService() {
    const deps: ServiceDependencies = {
        findMacro: vi.fn(),
        findPublicMacroById: vi.fn(),
        findMacroName: vi.fn(),
        countMacros: vi.fn().mockResolvedValue(0),
        listMacros: vi.fn().mockResolvedValue([]),
        insertMacro: vi.fn(),
        updateMacroRecord: vi.fn(),
        updateMacroSharingRecord: vi.fn(),
        deleteMacroRecord: vi.fn(),
        findMacroReferences: vi.fn().mockResolvedValue([]),
        macroExists: vi.fn()
    };
    const service = createMacroService(deps);

    return { service, deps };
}

function validDocumentWithFormula(): MacroDocument {
    return {
        version: 1,
        buttons: [
            {
                id: 'b1',
                name: 'Golpe',
                blocks: [{ t: 'result', value: { t: 'roll', formula: '1d20' } }],
                formula: '1d20'
            }
        ]
    };
}

function oversizedDocument(): MacroDocument {
    return {
        version: 1,
        buttons: [
            {
                id: 'b1',
                name: 'Grande',
                blocks: Array.from({ length: 400 }, () => ({
                    t: 'say' as const,
                    value: { t: 'text' as const, v: 'x'.repeat(4096) }
                }))
            }
        ]
    };
}

describe('serviço de macros: leitura e cota', () => {
    it('lista documentos mapeando contagem de botões, senha e datas', async () => {
        const { service, deps } = createService();
        const document: MacroDocument = {
            version: 1,
            buttons: [
                validDocumentWithFormula().buttons[0]!,
                {
                    id: 'b2',
                    name: 'Defesa',
                    blocks: [{ t: 'result', value: { t: 'num', v: 0 } }]
                }
            ]
        };

        deps.listMacros.mockResolvedValue([
            createRow({
                document,
                is_public: true,
                password_hash: 'hash'
            })
        ]);

        const items = await service.list(42);

        expect(deps.listMacros).toHaveBeenCalledWith(42, 500);
        expect(items).toEqual([
            {
                id: 10,
                userId: 42,
                name: 'Golpe',
                isPublic: true,
                hasPassword: true,
                buttonCount: 2,
                updatedAt: lastUse.toISOString(),
                createdAt: createdAt.toISOString()
            }
        ]);

        await service.list(42, 10);
        expect(deps.listMacros).toHaveBeenLastCalledWith(42, 10);
    });

    it('devolve cota gratuita e premium a partir da contagem', async () => {
        const { service, deps } = createService();
        deps.countMacros.mockResolvedValue(12);

        await expect(service.getQuota(42, false)).resolves.toEqual({
            used: 12,
            limit: MACRO_LIMIT_FREE,
            remaining: 88,
            isPremium: false,
            canCreate: true
        });

        deps.countMacros.mockResolvedValue(100);
        await expect(service.getQuota(42, false)).resolves.toEqual({
            used: 100,
            limit: MACRO_LIMIT_FREE,
            remaining: 0,
            isPremium: false,
            canCreate: false
        });

        deps.countMacros.mockResolvedValue(80);
        await expect(service.getQuota(42, true)).resolves.toEqual({
            used: 80,
            limit: null,
            remaining: null,
            isPremium: true,
            canCreate: true
        });
    });

    it('devolve o documento do dono normalizado e falha se não existir', async () => {
        const { service, deps } = createService();
        deps.findMacro.mockResolvedValue(createRow({ password_hash: 'hash', document: { quebrado: true } }));

        const detail = await service.getMacro(42, 10);

        expect(deps.findMacro).toHaveBeenCalledWith(42, 10);
        expect(detail).toEqual({
            id: 10,
            userId: 42,
            name: 'Golpe',
            isPublic: false,
            hasPassword: true,
            document: { version: 1, buttons: [] },
            version,
            createdAt: createdAt.toISOString(),
            updatedAt: version
        });
        expect('isOwner' in detail).toBe(false);
        expect('creatorName' in detail).toBe(false);

        deps.findMacro.mockResolvedValue(null);
        await expect(service.getMacro(42, 99)).rejects.toBeInstanceOf(MacroNotFoundError);
    });
});

describe('serviço de macros: criação', () => {
    it('cria documento vazio privado e sem senha com nome limpo', async () => {
        const { service, deps } = createService();
        deps.findMacroName.mockResolvedValue(null);
        deps.insertMacro.mockResolvedValue(createRow({ macro_name: 'Golpe' }));

        const detail = await service.createMacro(42, '  Golpe  ');

        expect(detail.name).toBe('Golpe');
        expect(deps.findMacroName).toHaveBeenCalledWith(42, 'Golpe', 0);
        expect(deps.countMacros).toHaveBeenCalledWith(42);
        expect(deps.insertMacro).toHaveBeenCalledWith(42, 'Golpe', { version: 1, buttons: [] }, false, null);
    });

    it('rejeita nome inválido sem tocar dependências', async () => {
        const cases: Array<{ name: string; fragment: string }> = [
            { name: '   ', fragment: 'Informe o nome do macro' },
            { name: 'x'.repeat(65), fragment: 'no máximo 64 caracteres' },
            { name: 'a/b', fragment: 'não pode conter /, \\, ? nem #' },
            { name: 'a\\b', fragment: 'não pode conter /, \\, ? nem #' },
            { name: 'a?b', fragment: 'não pode conter /, \\, ? nem #' },
            { name: 'a#b', fragment: 'não pode conter /, \\, ? nem #' },
            { name: 'a\nb', fragment: 'não pode ter caracteres de controle' }
        ];

        for (const entry of cases) {
            const { service, deps } = createService();

            await expect(service.createMacro(42, entry.name)).rejects.toThrow(InvalidMacroError);
            await expect(service.createMacro(42, entry.name)).rejects.toThrow(entry.fragment);
            expect(deps.findMacroName).not.toHaveBeenCalled();
            expect(deps.insertMacro).not.toHaveBeenCalled();
        }
    });

    it('recusa nome já usado pela conta', async () => {
        const { service, deps } = createService();
        deps.findMacroName.mockResolvedValue({ id: 5 });

        await expect(service.createMacro(42, 'Golpe')).rejects.toBeInstanceOf(MacroNameTakenError);
        expect(deps.countMacros).not.toHaveBeenCalled();
        expect(deps.insertMacro).not.toHaveBeenCalled();
    });

    it('bloqueia a conta gratuita no limite de 100 documentos', async () => {
        const { service, deps } = createService();
        deps.findMacroName.mockResolvedValue(null);
        deps.countMacros.mockResolvedValue(MACRO_LIMIT_FREE);

        const error = await service.createMacro(42, 'Nova').catch(raised => raised);

        expect(error).toBeInstanceOf(MacroLimitError);
        expect(error.statusCode).toBe(403);
        expect(error.code).toBe('macro_limit_reached');
        expect(deps.insertMacro).not.toHaveBeenCalled();
    });

    it('libera a conta premium sem consultar a cota', async () => {
        const { service, deps } = createService();
        deps.findMacroName.mockResolvedValue(null);
        deps.insertMacro.mockResolvedValue(createRow({ macro_name: 'Nova' }));

        const detail = await service.createMacro(42, 'Nova', true);

        expect(detail.name).toBe('Nova');
        expect(deps.countMacros).not.toHaveBeenCalled();
        expect(deps.insertMacro).toHaveBeenCalled();
    });

    it('converte violação 23505 em nome em uso e falha quando o insert não devolve linha', async () => {
        const raced = createService();
        raced.deps.findMacroName.mockResolvedValue(null);
        raced.deps.insertMacro.mockRejectedValue(Object.assign(new Error('duplicado'), { code: '23505' }));

        await expect(raced.service.createMacro(42, 'Golpe')).rejects.toBeInstanceOf(MacroNameTakenError);

        const empty = createService();
        empty.deps.findMacroName.mockResolvedValue(null);
        empty.deps.insertMacro.mockResolvedValue(null);

        await expect(empty.service.createMacro(42, 'Golpe')).rejects.toThrow('Macro não criada');
    });
});

describe('serviço de macros: posse leve e eventos', () => {
    it('valida posse com a consulta leve sem carregar o documento', async () => {
        const { service, deps } = createService();

        deps.macroExists.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

        await expect(service.hasMacro(42, 10)).resolves.toBe(true);
        await expect(service.hasMacro(7, 10)).resolves.toBe(false);
        expect(deps.macroExists).toHaveBeenNthCalledWith(1, 42, 10);
        expect(deps.macroExists).toHaveBeenNthCalledWith(2, 7, 10);
        expect(deps.findMacro).not.toHaveBeenCalled();
    });

    it('emite macro.updated e macro.deleted do serviço para a sala do macro', async () => {
        const { service, deps } = createService();
        const emit = vi.fn();
        const chain = { to: vi.fn(), emit };

        chain.to.mockReturnValue(chain);
        setRealtimeServer(chain as unknown as RealtimeServer);
        deps.findMacro.mockResolvedValue(createRow());
        deps.updateMacroRecord.mockResolvedValue(createRow({ macro_name: 'Novo' }));
        deps.deleteMacroRecord.mockResolvedValue(10);

        await service.updateMacro(42, 10, { version, name: 'Novo' });
        await service.deleteMacro(42, 10, { version });

        expect(chain.to).toHaveBeenNthCalledWith(1, macroRoom(10));
        expect(emit).toHaveBeenNthCalledWith(
            1,
            'macro.updated',
            expect.objectContaining({ resourceId: 10, name: 'Novo', version })
        );
        expect(chain.to).toHaveBeenNthCalledWith(2, macroRoom(10));
        expect(emit).toHaveBeenNthCalledWith(
            2,
            'macro.deleted',
            expect.objectContaining({ resourceId: 10, name: 'Golpe', version })
        );
    });
});

describe('serviço de macros: atualização e compartilhamento', () => {
    it('renomeia mantendo o documento atual e valida unicidade excluindo o próprio id', async () => {
        const { service, deps } = createService();
        const current = createRow();
        const next = new Date('2026-11-01T10:00:00Z');

        deps.findMacro.mockResolvedValue(current);
        deps.findMacroName.mockResolvedValue(null);
        deps.updateMacroRecord.mockResolvedValue(createRow({ macro_name: 'Novo', last_use: next }));

        const detail = await service.updateMacro(42, 10, { version, name: '  Novo  ' });

        expect(detail.name).toBe('Novo');
        expect(detail.version).toBe(next.toISOString());
        expect(deps.findMacroName).toHaveBeenCalledWith(42, 'Novo', 10);
        expect(deps.updateMacroRecord).toHaveBeenCalledWith(42, 10, {
            name: 'Novo',
            document: current.document,
            version
        });
    });

    it('atualiza o documento validado sem consultar nome', async () => {
        const { service, deps } = createService();
        const document = validDocumentWithFormula();

        deps.findMacro.mockResolvedValue(createRow());
        deps.updateMacroRecord.mockResolvedValue(createRow({ document }));

        const detail = await service.updateMacro(42, 10, { version, document });

        expect(deps.findMacroName).not.toHaveBeenCalled();
        expect(deps.updateMacroRecord).toHaveBeenCalledWith(42, 10, {
            name: 'Golpe',
            document,
            version
        });
        expect(deps.updateMacroRecord.mock.calls[0]?.[2]?.document).not.toBe(document);
        expect(detail.document).toEqual(document);
    });

    it('recusa documento inválido e acima de 512 KB', async () => {
        const { service, deps } = createService();
        deps.findMacro.mockResolvedValue(createRow());

        const invalidName = await service
            .updateMacro(42, 10, {
                version,
                document: {
                    version: 1,
                    buttons: [{ id: 'b1', name: '', blocks: [] }]
                }
            })
            .catch(raised => raised);

        expect(invalidName).toBeInstanceOf(InvalidMacroError);
        expect(invalidName.message).toContain('buttons.0.name: Informe o nome do botão');

        const tooBig = await service
            .updateMacro(42, 10, { version, document: oversizedDocument() })
            .catch(raised => raised);

        expect(tooBig).toBeInstanceOf(InvalidMacroError);
        expect(tooBig.message).toContain('512 KB');
        expect(deps.updateMacroRecord).not.toHaveBeenCalled();
    });

    it('sinaliza conflito de versão, corrida de nome e documento removido no update', async () => {
        const conflict = createService();
        conflict.deps.findMacro.mockResolvedValueOnce(createRow()).mockResolvedValueOnce(createRow());
        conflict.deps.findMacroName.mockResolvedValue(null);
        conflict.deps.updateMacroRecord.mockResolvedValue(null);

        await expect(conflict.service.updateMacro(42, 10, { version, name: 'Outro' })).rejects.toBeInstanceOf(
            MacroConflictError
        );
        expect(conflict.deps.findMacro).toHaveBeenCalledTimes(2);

        const gone = createService();
        gone.deps.findMacro.mockResolvedValueOnce(createRow()).mockResolvedValueOnce(null);
        gone.deps.updateMacroRecord.mockResolvedValue(null);

        await expect(gone.service.updateMacro(42, 10, { version, name: 'Outro' })).rejects.toBeInstanceOf(
            MacroNotFoundError
        );

        const taken = createService();
        taken.deps.findMacro.mockResolvedValue(createRow());
        taken.deps.findMacroName.mockResolvedValue({ id: 11 });

        await expect(taken.service.updateMacro(42, 10, { version, name: 'Outro' })).rejects.toBeInstanceOf(
            MacroNameTakenError
        );
        expect(taken.deps.updateMacroRecord).not.toHaveBeenCalled();

        const raced = createService();
        raced.deps.findMacro.mockResolvedValue(createRow());
        raced.deps.findMacroName.mockResolvedValue(null);
        raced.deps.updateMacroRecord.mockRejectedValue(Object.assign(new Error('dup'), { code: '23505' }));

        await expect(raced.service.updateMacro(42, 10, { version, name: 'Outro' })).rejects.toBeInstanceOf(
            MacroNameTakenError
        );
        expect(raced.deps.findMacroName).toHaveBeenCalledTimes(1);
    });

    it('mantém a senha quando password é omitida e a remove com null ou vazio', async () => {
        const kept = createService();
        kept.deps.findMacro.mockResolvedValue(createRow({ password_hash: 'hash-antigo' }));
        kept.deps.updateMacroSharingRecord.mockImplementation(async (_userId, _id, input) =>
            createRow({ is_public: input.isPublic, password_hash: input.passwordHash })
        );

        const keptDetail = await kept.service.updateMacroSharing(42, 10, { version, isPublic: true });

        expect(kept.deps.updateMacroSharingRecord).toHaveBeenCalledWith(42, 10, {
            isPublic: true,
            passwordHash: 'hash-antigo',
            version
        });
        expect(keptDetail.hasPassword).toBe(true);
        expect(keptDetail.isPublic).toBe(true);

        for (const password of [null, '']) {
            const removed = createService();
            removed.deps.findMacro.mockResolvedValue(createRow({ password_hash: 'hash-antigo' }));
            removed.deps.updateMacroSharingRecord.mockImplementation(async (_userId, _id, input) =>
                createRow({ is_public: input.isPublic, password_hash: input.passwordHash })
            );

            const detail = await removed.service.updateMacroSharing(42, 10, {
                version,
                isPublic: true,
                password
            });

            expect(removed.deps.updateMacroSharingRecord).toHaveBeenCalledWith(42, 10, {
                isPublic: true,
                passwordHash: null,
                version
            });
            expect(detail.hasPassword).toBe(false);
        }
    });

    it('grava senha nova em bcrypt custo 12 sem guardar texto puro', async () => {
        const { service, deps } = createService();
        const next = new Date('2026-11-01T10:00:00Z');

        deps.findMacro.mockResolvedValue(createRow());
        deps.updateMacroSharingRecord.mockImplementation(async (_userId, _id, input) =>
            createRow({ is_public: input.isPublic, password_hash: input.passwordHash, last_use: next })
        );

        const detail = await service.updateMacroSharing(42, 10, {
            version,
            isPublic: true,
            password: 'segredo'
        });
        const call = deps.updateMacroSharingRecord.mock.calls[0];
        const passwordHash = call?.[2]?.passwordHash as string;

        expect(passwordHash).toMatch(/^\$2[aby]\$12\$/);
        expect(passwordHash).not.toBe('segredo');
        await expect(compare('segredo', passwordHash)).resolves.toBe(true);
        await expect(compare('outra', passwordHash)).resolves.toBe(false);
        expect(call?.[2]).toMatchObject({ isPublic: true, version });
        expect(detail.hasPassword).toBe(true);
        expect(detail.version).toBe(next.toISOString());
    });

    it('sinaliza conflito e not found ao atualizar compartilhamento', async () => {
        const conflict = createService();
        conflict.deps.findMacro.mockResolvedValueOnce(createRow()).mockResolvedValueOnce(createRow());
        conflict.deps.updateMacroSharingRecord.mockResolvedValue(null);

        await expect(conflict.service.updateMacroSharing(42, 10, { version, isPublic: true })).rejects.toBeInstanceOf(
            MacroConflictError
        );

        const gone = createService();
        gone.deps.findMacro.mockResolvedValueOnce(createRow()).mockResolvedValueOnce(null);
        gone.deps.updateMacroSharingRecord.mockResolvedValue(null);

        await expect(gone.service.updateMacroSharing(42, 10, { version, isPublic: true })).rejects.toBeInstanceOf(
            MacroNotFoundError
        );
    });
});

describe('serviço de macros: referências e exclusão', () => {
    const referenceRows = [
        { sheet_id: 7, sheet_name: 'Ficha A', section_name: 'Ataques' },
        { sheet_id: 9, sheet_name: 'Ficha B', section_name: 'Magias' }
    ];

    it('lista fichas que usam a macro apenas para o dono', async () => {
        const { service, deps } = createService();
        deps.findMacro.mockResolvedValue(createRow());
        deps.findMacroReferences.mockResolvedValue(referenceRows);

        const references = await service.getReferences(42, 10);

        expect(deps.findMacro).toHaveBeenCalledWith(42, 10);
        expect(deps.findMacroReferences).toHaveBeenCalledWith(42, 10);
        expect(references).toEqual([
            { sheetId: 7, sheetName: 'Ficha A', sectionName: 'Ataques' },
            { sheetId: 9, sheetName: 'Ficha B', sectionName: 'Magias' }
        ]);

        const missing = createService();
        missing.deps.findMacro.mockResolvedValue(null);
        await expect(missing.service.getReferences(42, 10)).rejects.toBeInstanceOf(MacroNotFoundError);
        expect(missing.deps.findMacroReferences).not.toHaveBeenCalled();
    });

    it('exige confirmação quando há referências e devolve a lista de fichas', async () => {
        const { service, deps } = createService();
        deps.findMacro.mockResolvedValue(createRow());
        deps.findMacroReferences.mockResolvedValue(referenceRows);

        const error = await service.deleteMacro(42, 10, { version, confirmReferences: false }).catch(raised => raised);

        expect(error).toBeInstanceOf(MacroInUseError);
        expect(error.statusCode).toBe(409);
        expect(error.code).toBe('macro_in_use');
        expect(error.references).toEqual([
            { sheetId: 7, sheetName: 'Ficha A', sectionName: 'Ataques' },
            { sheetId: 9, sheetName: 'Ficha B', sectionName: 'Magias' }
        ]);
        expect(resolveMacroError(error)?.response.references).toEqual(error.references);
        expect(deps.deleteMacroRecord).not.toHaveBeenCalled();

        const omitted = await service.deleteMacro(42, 10, { version }).catch(raised => raised);
        expect(omitted).toBeInstanceOf(MacroInUseError);
        expect(deps.deleteMacroRecord).not.toHaveBeenCalled();
    });

    it('exclui quando confirmado mesmo com referências', async () => {
        const { service, deps } = createService();
        deps.findMacro.mockResolvedValue(createRow());
        deps.findMacroReferences.mockResolvedValue(referenceRows);
        deps.deleteMacroRecord.mockResolvedValue(10);

        await expect(service.deleteMacro(42, 10, { version, confirmReferences: true })).resolves.toBeUndefined();
        expect(deps.deleteMacroRecord).toHaveBeenCalledWith(42, 10, version, { confirmReferences: true });
    });

    it('exclui diretamente quando não há referências', async () => {
        const { service, deps } = createService();
        deps.findMacro.mockResolvedValue(createRow());
        deps.deleteMacroRecord.mockResolvedValue(10);

        await expect(service.deleteMacro(42, 10, { version })).resolves.toBeUndefined();
        expect(deps.findMacroReferences).toHaveBeenCalledWith(42, 10);
        expect(deps.deleteMacroRecord).toHaveBeenCalledWith(42, 10, version, { confirmReferences: false });
    });

    it('recusa versão divergente antes de buscar referências', async () => {
        const { service, deps } = createService();
        deps.findMacro.mockResolvedValue(createRow());

        await expect(
            service.deleteMacro(42, 10, { version: '2026-01-01T00:00:00.000Z', confirmReferences: true })
        ).rejects.toBeInstanceOf(MacroConflictError);
        expect(deps.findMacroReferences).not.toHaveBeenCalled();
        expect(deps.deleteMacroRecord).not.toHaveBeenCalled();
    });

    it('distingue conflito, not found e violação única ao excluir', async () => {
        const conflict = createService();
        conflict.deps.findMacro.mockResolvedValueOnce(createRow()).mockResolvedValueOnce(createRow());
        conflict.deps.deleteMacroRecord.mockResolvedValue(null);

        await expect(conflict.service.deleteMacro(42, 10, { version })).rejects.toBeInstanceOf(MacroConflictError);

        const gone = createService();
        gone.deps.findMacro.mockResolvedValueOnce(createRow()).mockResolvedValueOnce(null);
        gone.deps.deleteMacroRecord.mockResolvedValue(null);

        await expect(gone.service.deleteMacro(42, 10, { version })).rejects.toBeInstanceOf(MacroNotFoundError);

        const raced = createService();
        raced.deps.findMacro.mockResolvedValue(createRow());
        raced.deps.deleteMacroRecord.mockRejectedValue(Object.assign(new Error('dup'), { code: '23505' }));

        await expect(raced.service.deleteMacro(42, 10, { version })).rejects.toBeInstanceOf(MacroConflictError);

        const missing = createService();
        missing.deps.findMacro.mockResolvedValue(null);

        await expect(missing.service.deleteMacro(42, 10, { version })).rejects.toBeInstanceOf(MacroNotFoundError);
        expect(missing.deps.deleteMacroRecord).not.toHaveBeenCalled();
    });
});

describe('serviço de macros: clone e duplicação', () => {
    it('resolve a origem do clone: própria, pública de terceiro e privada de terceiro', async () => {
        const own = createService();
        const ownRow = createRow();

        own.deps.findMacro.mockResolvedValue(ownRow);
        await expect(own.service.getCloneSource(42, 10)).resolves.toEqual({ row: ownRow, isOwner: true });
        expect(own.deps.findPublicMacroById).not.toHaveBeenCalled();

        const thirdPublic = createService();
        const publicRow = createRow({ id: 20, user_id: 99, is_public: true, password_hash: 'hash' });

        thirdPublic.deps.findMacro.mockResolvedValue(null);
        thirdPublic.deps.findPublicMacroById.mockResolvedValue(publicRow);
        await expect(thirdPublic.service.getCloneSource(42, 20)).resolves.toEqual({
            row: publicRow,
            isOwner: false
        });
        expect(thirdPublic.deps.findPublicMacroById).toHaveBeenCalledWith(20);

        const thirdPrivate = createService();
        thirdPrivate.deps.findMacro.mockResolvedValue(null);
        thirdPrivate.deps.findPublicMacroById.mockResolvedValue(null);

        await expect(thirdPrivate.service.getCloneSource(42, 30)).rejects.toBeInstanceOf(MacroNotFoundError);
    });

    it('duplica com sufixo crescente em documento privado sem senha e conta cota', async () => {
        const { service, deps } = createService();

        deps.findMacro.mockResolvedValue(createRow());
        deps.findMacroName
            .mockResolvedValueOnce({ id: 1 })
            .mockResolvedValueOnce({ id: 2 })
            .mockResolvedValueOnce(null);
        deps.insertMacro.mockImplementation(async (userId, name, document, isPublic, passwordHash) =>
            createRow({
                id: 11,
                user_id: userId,
                macro_name: name,
                document,
                is_public: isPublic,
                password_hash: passwordHash
            })
        );

        const detail = await service.duplicateMacro(42, 10);

        expect(detail).toMatchObject({
            id: 11,
            userId: 42,
            name: 'Golpe (cópia 2)',
            isPublic: false,
            hasPassword: false
        });
        expect(deps.findMacroName).toHaveBeenNthCalledWith(1, 42, 'Golpe', 0);
        expect(deps.findMacroName).toHaveBeenNthCalledWith(2, 42, 'Golpe (cópia)', 0);
        expect(deps.findMacroName).toHaveBeenNthCalledWith(3, 42, 'Golpe (cópia 2)', 0);
        expect(deps.insertMacro).toHaveBeenCalledWith(42, 'Golpe (cópia 2)', { version: 1, buttons: [] }, false, null);
    });

    it('duplica normalizando documento inválido e recusando por cota', async () => {
        const normalized = createService();
        normalized.deps.findMacro.mockResolvedValue(createRow({ document: { lixo: true } }));
        normalized.deps.findMacroName.mockResolvedValue(null);
        normalized.deps.insertMacro.mockImplementation(async (userId, name, document) =>
            createRow({ id: 11, user_id: userId, macro_name: name, document })
        );

        await normalized.service.duplicateMacro(42, 10);
        expect(normalized.deps.findMacroName).toHaveBeenCalledWith(42, 'Golpe', 0);
        expect(normalized.deps.insertMacro).toHaveBeenCalledWith(42, 'Golpe', { version: 1, buttons: [] }, false, null);

        const blocked = createService();
        blocked.deps.findMacro.mockResolvedValue(createRow());
        blocked.deps.countMacros.mockResolvedValue(MACRO_LIMIT_FREE);

        await expect(blocked.service.duplicateMacro(42, 10)).rejects.toBeInstanceOf(MacroLimitError);
        expect(blocked.deps.findMacroName).not.toHaveBeenCalled();
        expect(blocked.deps.insertMacro).not.toHaveBeenCalled();

        const premium = createService();
        premium.deps.findMacro.mockResolvedValue(createRow());
        premium.deps.countMacros.mockResolvedValue(MACRO_LIMIT_FREE);
        premium.deps.findMacroName.mockResolvedValue(null);
        premium.deps.insertMacro.mockResolvedValue(createRow({ id: 11, macro_name: 'Golpe' }));

        await expect(premium.service.duplicateMacro(42, 10, true)).resolves.toMatchObject({ id: 11 });
        expect(premium.deps.countMacros).not.toHaveBeenCalled();

        const missing = createService();
        missing.deps.findMacro.mockResolvedValue(null);
        await expect(missing.service.duplicateMacro(42, 10)).rejects.toBeInstanceOf(MacroNotFoundError);
    });

    it('retenta nome automático quando o insert colide com 23505', async () => {
        const { service, deps } = createService();
        deps.findMacro.mockResolvedValue(createRow());
        deps.findMacroName.mockResolvedValue(null);
        deps.insertMacro
            .mockRejectedValueOnce(Object.assign(new Error('corrida'), { code: '23505' }))
            .mockImplementation(async (userId, name, document, isPublic, passwordHash) =>
                createRow({
                    id: 11,
                    user_id: userId,
                    macro_name: name,
                    document,
                    is_public: isPublic,
                    password_hash: passwordHash
                })
            );

        const detail = await service.duplicateMacro(42, 10);

        expect(detail.name).toBe('Golpe (cópia)');
        expect(deps.insertMacro).toHaveBeenNthCalledWith(1, 42, 'Golpe', { version: 1, buttons: [] }, false, null);
        expect(deps.insertMacro).toHaveBeenNthCalledWith(
            2,
            42,
            'Golpe (cópia)',
            { version: 1, buttons: [] },
            false,
            null
        );
    });

    it('clona macro pública de terceiro com nome explícito como documento privado próprio', async () => {
        const { service, deps } = createService();
        const source = {
            row: createRow({
                id: 20,
                user_id: 99,
                macro_name: 'Público',
                is_public: true,
                password_hash: 'hash-terceiro',
                document: validDocumentWithFormula()
            }),
            isOwner: false
        };

        deps.findMacroName.mockResolvedValue(null);
        deps.insertMacro.mockImplementation(async (userId, name, document, isPublic, passwordHash) =>
            createRow({
                id: 31,
                user_id: userId,
                macro_name: name,
                document,
                is_public: isPublic,
                password_hash: passwordHash
            })
        );

        const detail = await service.cloneMacro(42, false, source, { name: '  Minha  ' });

        expect(detail).toMatchObject({
            id: 31,
            userId: 42,
            name: 'Minha',
            isPublic: false,
            hasPassword: false
        });
        expect(deps.findMacroName).toHaveBeenCalledWith(42, 'Minha', 0);
        expect(deps.insertMacro).toHaveBeenCalledWith(42, 'Minha', validDocumentWithFormula(), false, null);
    });

    it('recusa nome explícito repetido/inválido e corrida 23505 no clone', async () => {
        const source = {
            row: createRow({ id: 20, user_id: 99, macro_name: 'Público', is_public: true }),
            isOwner: false
        };

        const taken = createService();
        taken.deps.findMacroName.mockResolvedValue({ id: 5 });
        await expect(taken.service.cloneMacro(42, false, source, { name: 'Minha' })).rejects.toBeInstanceOf(
            MacroNameTakenError
        );
        expect(taken.deps.insertMacro).not.toHaveBeenCalled();

        const raced = createService();
        raced.deps.findMacroName.mockResolvedValue(null);
        raced.deps.insertMacro.mockRejectedValue(Object.assign(new Error('dup'), { code: '23505' }));
        await expect(raced.service.cloneMacro(42, false, source, { name: 'Minha' })).rejects.toBeInstanceOf(
            MacroNameTakenError
        );

        const invalid = createService();
        await expect(invalid.service.cloneMacro(42, false, source, { name: 'a/b' })).rejects.toBeInstanceOf(
            InvalidMacroError
        );
        expect(invalid.deps.findMacroName).not.toHaveBeenCalled();
        expect(invalid.deps.insertMacro).not.toHaveBeenCalled();
    });

    it('clona sem nome usando sufixo automático e respeita a cota', async () => {
        const source = {
            row: createRow({ id: 20, user_id: 99, macro_name: 'Origem', is_public: true }),
            isOwner: false
        };
        const { service, deps } = createService();

        deps.findMacroName
            .mockResolvedValueOnce({ id: 1 })
            .mockResolvedValueOnce({ id: 2 })
            .mockResolvedValueOnce(null);
        deps.insertMacro.mockImplementation(async (userId, name, document, isPublic, passwordHash) =>
            createRow({
                id: 32,
                user_id: userId,
                macro_name: name,
                document,
                is_public: isPublic,
                password_hash: passwordHash
            })
        );

        const detail = await service.cloneMacro(42, false, source);

        expect(detail.name).toBe('Origem (cópia 2)');
        expect(deps.findMacroName).toHaveBeenNthCalledWith(1, 42, 'Origem', 0);
        expect(deps.findMacroName).toHaveBeenNthCalledWith(2, 42, 'Origem (cópia)', 0);
        expect(deps.findMacroName).toHaveBeenNthCalledWith(3, 42, 'Origem (cópia 2)', 0);

        const blocked = createService();
        blocked.deps.countMacros.mockResolvedValue(MACRO_LIMIT_FREE);

        await expect(blocked.service.cloneMacro(42, false, source)).rejects.toBeInstanceOf(MacroLimitError);
        expect(blocked.deps.findMacroName).not.toHaveBeenCalled();
        expect(blocked.deps.insertMacro).not.toHaveBeenCalled();
    });

    it('retenta nome automático do clone quando o insert colide com 23505', async () => {
        const source = {
            row: createRow({ id: 20, user_id: 99, macro_name: 'Origem', is_public: true }),
            isOwner: false
        };
        const { service, deps } = createService();

        deps.findMacroName.mockResolvedValue(null);
        deps.insertMacro
            .mockRejectedValueOnce(Object.assign(new Error('corrida'), { code: '23505' }))
            .mockImplementation(async (userId, name, document, isPublic, passwordHash) =>
                createRow({
                    id: 33,
                    user_id: userId,
                    macro_name: name,
                    document,
                    is_public: isPublic,
                    password_hash: passwordHash
                })
            );

        const detail = await service.cloneMacro(42, false, source);

        expect(detail.name).toBe('Origem (cópia)');
        expect(deps.insertMacro.mock.calls.map(call => call[1])).toEqual(['Origem', 'Origem (cópia)']);
    });

    it('serializa criação, duplicação e clone com o lock por usuário', async () => {
        const { deps } = createService();
        const withUserLock = vi.fn(
            async <T>(_userId: number, callback: (client: PoolClient | null) => Promise<T>): Promise<T> =>
                callback(null)
        );
        const service = createMacroService({ ...deps, withUserLock });

        deps.findMacroName.mockResolvedValue(null);
        deps.countMacros.mockResolvedValue(0);
        deps.findMacro.mockResolvedValue(createRow());
        deps.insertMacro.mockImplementation(async (userId, name, document, isPublic, passwordHash) =>
            createRow({
                id: 11,
                user_id: userId,
                macro_name: name,
                document,
                is_public: isPublic,
                password_hash: passwordHash
            })
        );

        await service.createMacro(42, 'Nova');
        await service.duplicateMacro(42, 10);
        await service.cloneMacro(42, false, {
            row: createRow({ id: 20, user_id: 99, macro_name: 'Origem', is_public: true }),
            isOwner: false
        });
        await service.cloneMacro(
            42,
            false,
            {
                row: createRow({ id: 21, user_id: 99, macro_name: 'Outra', is_public: true }),
                isOwner: false
            },
            { name: 'Minha' }
        );

        expect(withUserLock).toHaveBeenCalledTimes(4);
        expect(withUserLock.mock.calls.map(call => call[0])).toEqual([42, 42, 42, 42]);
    });

    it('repassa o mesmo client do lock para nome, cota e insert', async () => {
        const { deps } = createService();
        const fakeClient = { query: vi.fn() } as unknown as PoolClient;
        const withUserLock = async <T>(
            _userId: number,
            callback: (client: PoolClient | null) => Promise<T>
        ): Promise<T> => callback(fakeClient);
        const service = createMacroService({ ...deps, withUserLock });

        deps.findMacroName.mockResolvedValue(null);
        deps.countMacros.mockResolvedValue(0);
        deps.insertMacro.mockResolvedValue(createRow({ id: 11, macro_name: 'Nova' }));

        await service.createMacro(42, 'Nova');

        expect(deps.findMacroName).toHaveBeenCalledWith(42, 'Nova', 0, fakeClient);
        expect(deps.countMacros).toHaveBeenCalledWith(42, fakeClient);
        expect(deps.insertMacro).toHaveBeenCalledWith(42, 'Nova', { version: 1, buttons: [] }, false, null, fakeClient);
    });
});

describe('buildMacroCopyName e buildMacroQuota', () => {
    it('usa o nome base sem sufixo no attempt 0 e sufixos nos attempts seguintes', () => {
        expect(buildMacroCopyName('Golpe', 0)).toBe('Golpe');
        expect(buildMacroCopyName('Golpe', 1)).toBe('Golpe (cópia)');
        expect(buildMacroCopyName('Golpe', 2)).toBe('Golpe (cópia 2)');
        expect(buildMacroCopyName('Golpe', 12)).toBe('Golpe (cópia 12)');
        expect(buildMacroCopyName('  Golpe  ', 0)).toBe('Golpe');
        expect(buildMacroCopyName('   ', 0)).toBe('Macro');
        expect(buildMacroCopyName('   ', 1)).toBe('Macro (cópia)');

        const longBase = buildMacroCopyName('M'.repeat(80), 0);
        const longCopy = buildMacroCopyName('M'.repeat(64), 1);
        const numbered = buildMacroCopyName('M'.repeat(64), 2);

        expect(longBase).toBe('M'.repeat(64));
        expect(longCopy).toHaveLength(64);
        expect(longCopy.endsWith(' (cópia)')).toBe(true);
        expect(numbered).toHaveLength(64);
        expect(numbered.endsWith(' (cópia 2)')).toBe(true);
    });

    it('calcula cota gratuita e premium nos limites', () => {
        expect(buildMacroQuota(0, false)).toEqual({
            used: 0,
            limit: 100,
            remaining: 100,
            isPremium: false,
            canCreate: true
        });
        expect(buildMacroQuota(99, false)).toEqual({
            used: 99,
            limit: 100,
            remaining: 1,
            isPremium: false,
            canCreate: true
        });
        expect(buildMacroQuota(100, false)).toEqual({
            used: 100,
            limit: 100,
            remaining: 0,
            isPremium: false,
            canCreate: false
        });
        expect(buildMacroQuota(130, false)).toEqual({
            used: 130,
            limit: 100,
            remaining: 0,
            isPremium: false,
            canCreate: false
        });
        expect(buildMacroQuota(130, true)).toEqual({
            used: 130,
            limit: null,
            remaining: null,
            isPremium: true,
            canCreate: true
        });
    });
});

describe('erros de macro e resolveMacroError', () => {
    it('mapeia status, código e mensagem de cada erro de domínio', () => {
        const cases: Array<{ error: Error & { code: string; statusCode: number }; status: number; code: string }> = [
            { error: new InvalidMacroError(), status: 400, code: 'invalid_macro' },
            { error: new MacroNotFoundError(), status: 404, code: 'macro_not_found' },
            { error: new MacroConflictError(), status: 409, code: 'macro_conflict' },
            { error: new MacroNameTakenError(), status: 409, code: 'macro_name_taken' },
            { error: new MacroLimitError(), status: 403, code: 'macro_limit_reached' },
            { error: new MacroPasswordRequiredError(), status: 401, code: 'macro_password_required' },
            { error: new InvalidMacroPasswordError(), status: 403, code: 'invalid_password' }
        ];

        for (const entry of cases) {
            const resolved = resolveMacroError(entry.error);

            expect(resolved?.statusCode).toBe(entry.status);
            expect(resolved?.response.code).toBe(entry.code);
            expect(resolved?.response.message).toBe(entry.error.message);
            expect('references' in (resolved?.response ?? {})).toBe(false);
        }

        expect(new InvalidMacroError().message).toBe('Confira os dados do macro.');
        expect(new InvalidMacroError('Nome ruim').message).toBe('Nome ruim');
        expect(new MacroNotFoundError().message).toBe('Macro não encontrado.');
        expect(new MacroLimitError().message).toContain('limite de 100 macros');
        expect(new MacroPasswordRequiredError().message).toBe('Este macro precisa de senha.');
        expect(new InvalidMacroPasswordError().message).toBe('Senha incorreta.');
    });

    it('inclui referências em macro_in_use e conta em macro_clone_confirmation_required', () => {
        const references = [{ sheetId: 7, sheetName: 'Ficha', sectionName: 'Ataques' }];
        const inUse = new MacroInUseError(references);
        const resolvedUse = resolveMacroError(inUse);

        expect(resolvedUse).toEqual({
            statusCode: 409,
            response: {
                message: 'Este macro é usado por fichas. Confirme a exclusão para continuar.',
                code: 'macro_in_use',
                references
            }
        });

        const singular = resolveMacroError(new MacroCloneConfirmationError(1));
        const plural = resolveMacroError(new MacroCloneConfirmationError(2));

        expect(singular).toEqual({
            statusCode: 409,
            response: {
                message: 'Esta ficha usa 1 documento Macro. Confirme a clonagem para continuar.',
                code: 'macro_clone_confirmation_required'
            }
        });
        expect(plural?.response.message).toBe('Esta ficha usa 2 documentos Macro. Confirme a clonagem para continuar.');
    });

    it('ignora erros desconhecidos', () => {
        expect(resolveMacroError(new Error('banco fora'))).toBeNull();
        expect(resolveMacroError(null)).toBeNull();
        expect(resolveMacroError({ code: 'macro_not_found', statusCode: 404 })).toBeNull();
    });
});
