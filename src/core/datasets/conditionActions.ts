import { EnumDatasetValue, EnumValues } from './types/Enum';

/** The Enum whose values are the condition actions. */
export const CONDITION_ACTIONS_ENUM = 'conditionaction';

/** The condition actions by their names, in lower case, the short ones included. */
const actions = new Map<string, EnumDatasetValue>();

export function setConditionActions(data: EnumValues): void {
    actions.clear();
    for (const [name, action] of Object.entries(data)) {
        for (const alias of [name, ...(action.name ?? [])]) {
            actions.set(alias.toLowerCase(), action);
        }
    }
}

export function getConditionActions(): string[] {
    return [...actions.keys()];
}

export function isConditionAction(word: string): boolean {
    return actions.has(word.toLowerCase());
}

/** The Enum that what comes after an action is a value of. */
export function getArgumentEnum(action: string): string | undefined {
    return actions.get(action.toLowerCase())?.argument?.enum;
}
