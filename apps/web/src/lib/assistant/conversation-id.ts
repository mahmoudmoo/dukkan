/**
 * The assistant's conversation id lives in `sessionStorage`, so a reload or another page keeps
 * the conversation going for this tab. Only the id is stored, never what anyone wrote.
 */
export const CONVERSATION_KEY = 'dukkan.assistant.conversation';

/** The stored id, or `undefined` (none yet, or storage blocked). */
export function readConversationId(): string | undefined {
  try {
    return globalThis.sessionStorage.getItem(CONVERSATION_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Remembers the id the API answered with; a blocked storage just starts over next time. */
export function storeConversationId(id: string): void {
  try {
    globalThis.sessionStorage.setItem(CONVERSATION_KEY, id);
  } catch {
    // Private mode or a full storage: the next message starts a new conversation.
  }
}
