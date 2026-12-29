import { z } from 'zod';
import {
    MACRO_BODY_MAX_BYTES,
    MACRO_NAME_MAX_LENGTH,
    MACRO_PASSWORD_MAX_LENGTH,
    MACRO_PASSWORD_MIN_LENGTH
} from '~~/shared/constants/macro';
import { macroDocumentSchema, macroDocumentSizeBytes } from '~~/shared/macros/program';
import { sheetNameSchema } from './sheet';

const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F-\u009F]/;
const MACRO_NAME_FORBIDDEN = /[/\\?#]/;

export const macroNameSchema = z.preprocess(
    value => (typeof value === 'string' ? value.trim() : value),
    z
        .string()
        .min(1, 'Informe o nome do macro')
        .max(MACRO_NAME_MAX_LENGTH, `O nome do macro deve ter no máximo ${MACRO_NAME_MAX_LENGTH} caracteres`)
        .refine(value => !CONTROL_CHARACTERS.test(value), {
            message: 'O nome do macro não pode ter caracteres de controle'
        })
        .refine(value => !MACRO_NAME_FORBIDDEN.test(value), {
            message: 'O nome do macro não pode conter /, \\, ? nem #'
        })
);

export const macroVersionSchema = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/, 'Versão do macro inválida')
    .refine(value => !Number.isNaN(Date.parse(value)), {
        message: 'Versão do macro inválida'
    });

export const macroDocumentInputSchema = macroDocumentSchema.superRefine((document, context) => {
    if (macroDocumentSizeBytes(document) > MACRO_BODY_MAX_BYTES) {
        context.addIssue({
            code: 'custom',
            message: 'O documento Macro passa do limite de 512 KB'
        });
    }
});

export const createMacroSchema = z.object({
    name: macroNameSchema
});

export const updateMacroSchema = z
    .object({
        version: macroVersionSchema,
        name: macroNameSchema.optional(),
        document: macroDocumentInputSchema.optional()
    })
    .refine(value => value.name !== undefined || value.document !== undefined, {
        message: 'Informe o nome ou o documento para alterar'
    });

export const macroSharingSchema = z.object({
    version: macroVersionSchema,
    isPublic: z.boolean(),
    password: z.string().min(MACRO_PASSWORD_MIN_LENGTH).max(MACRO_PASSWORD_MAX_LENGTH).nullish()
});

export const deleteMacroSchema = z.object({
    version: macroVersionSchema,
    confirmReferences: z.boolean().optional()
});

export const cloneMacroSchema = z
    .object({
        name: macroNameSchema.optional()
    })
    .default({});

export const clonePublicSheetSchema = z.object({
    name: sheetNameSchema,
    confirmMacroClones: z.boolean().optional()
});

export type CreateMacroInput = z.infer<typeof createMacroSchema>;
export type UpdateMacroInput = z.infer<typeof updateMacroSchema>;
export type MacroSharingSchemaInput = z.infer<typeof macroSharingSchema>;
export type DeleteMacroInput = z.infer<typeof deleteMacroSchema>;
export type CloneMacroInput = z.infer<typeof cloneMacroSchema>;
