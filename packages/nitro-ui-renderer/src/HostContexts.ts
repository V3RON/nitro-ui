import type { HostTextInstance, ReconcilerHostContext } from "./types/NitroUIReconcilerHostConfig";

// Stable objects: React compares host contexts by identity and pushes a new one only when it
// differs, so a type must always hand out the same object.
export const emptyHostContext: ReconcilerHostContext = {};
/** Below a box element: strings are allowed. */
export const boxHostContext: ReconcilerHostContext = { inBox: true };
/** Below a text element: strings and nested text elements are allowed. */
export const textHostContext: ReconcilerHostContext = { inText: true };

type TextInstanceFactory = (text: string, hostContext: ReconcilerHostContext) => HostTextInstance;
let textInstanceFactory: TextInstanceFactory | undefined;

/**
 * Registers what `createTextInstance` creates for a string inside `boxHostContext` or
 * `textHostContext`. Without a factory, and in every other context, a string throws as before: the
 * built-in text component keeps its string as a text content.
 */
export function registerTextInstanceFactory(factory: TextInstanceFactory | undefined): void {
  textInstanceFactory = factory;
}

export function createHostText(text: string, hostContext: ReconcilerHostContext): HostTextInstance | undefined {
  if (textInstanceFactory === undefined) return undefined;
  if (hostContext !== boxHostContext && hostContext !== textHostContext) return undefined;
  return textInstanceFactory(text, hostContext);
}
