/** Limite de documentos Macro por conta gratuita; contas premium não têm limite. */
export const MACRO_LIMIT_FREE = 100;

/** Teto de corpo de um documento Macro, validado antes do parse. */
export const MACRO_BODY_MAX_BYTES = 512_000;

/** Nome do documento Macro: 1 a 64 caracteres. */
export const MACRO_NAME_MAX_LENGTH = 64;

/** Nome de botão dentro do documento: 1 a 48 caracteres. */
export const MACRO_BUTTON_NAME_MAX_LENGTH = 48;

/** Botões por documento Macro. */
export const MACRO_BUTTONS_MAX = 50;

/** Variáveis locais simultâneas durante uma execução. */
export const MACRO_VARIABLES_MAX = 64;

/** Profundidade máxima de blocos aninhados (se/senão, repetição). */
export const MACRO_NESTING_MAX = 16;

/** Total de blocos por botão (incluindo aninhados). */
export const MACRO_BLOCKS_MAX = 400;

/** Tamanho máximo do texto de uma fórmula de dados. */
export const MACRO_FORMULA_MAX_LENGTH = 200;

/** Tamanho máximo de um valor de texto no documento/blocos. */
export const MACRO_TEXT_MAX_LENGTH = 4096;

/** Nome de variável local aceito pelo editor e pelo interpretador. */
export const MACRO_VARIABLE_NAME_MAX_LENGTH = 32;

/** Tempo máximo de execução de um botão no worker. */
export const MACRO_EXECUTION_TIMEOUT_MS = 5000;

/** Teto de passos executados pelo interpretador. */
export const MACRO_EXECUTION_MAX_STEPS = 10_000;

/** Teto de iterações por repetição. */
export const MACRO_LOOP_MAX_ITERATIONS = 1000;

/** Teto de linhas no trace exibido e transmitido. */
export const MACRO_TRACE_MAX = 500;

/** Senha opcional de compartilhamento público (legadas curtas seguem verificáveis no acesso). */
export const MACRO_PASSWORD_MIN_LENGTH = 8;
export const MACRO_PASSWORD_MAX_LENGTH = 64;

/** Tamanho máximo do payload aceito nos eventos de execução em tempo real. */
export const MACRO_REALTIME_EVENTS_PER_SECOND = 30;
/** Limite de assinatura/remoção de salas de macro por usuário (acomoda fichas com várias seções). */
export const MACRO_REALTIME_ROOM_EVENTS_PER_SECOND = 120;
export const MACRO_REALTIME_TRACE_CHUNK_MAX = 60;
/** Teto de buffer da conexão Socket.IO (deve acompanhar `maxHttpBufferSize`). */
export const MACRO_REALTIME_SOCKET_MAX_BYTES = 1024 * 1024;
/** Folga para o envelope do Socket.IO sobre o payload serializado do finish. */
export const MACRO_REALTIME_ENVELOPE_MARGIN_BYTES = 4096;
/** Teto de bytes do payload serializado de `macro.execution.finished`. */
export const MACRO_REALTIME_FINISHED_MAX_BYTES = MACRO_REALTIME_SOCKET_MAX_BYTES - MACRO_REALTIME_ENVELOPE_MARGIN_BYTES;
