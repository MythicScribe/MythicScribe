import { noNodesInUse } from '../mythicnodes/nodesInUse';
import type { ScribeEnumHandlerImpl } from './ScribeEnum';
import { EnumDatasetValue } from './types/Enum';

/** The Enum whose values are the condition actions. */
const CONDITION_ACTIONS_ENUM = 'conditionaction';

/** The condition actions of a set of Datasets: the values of their Enum, which no file adds to. */
export class ConditionActions {
    /** The condition actions by their names, in lower case, the short ones included. */
    private readonly actions = new Map<string, EnumDatasetValue>();

    constructor(enums: ScribeEnumHandlerImpl) {
        const values = enums.getEnum(CONDITION_ACTIONS_ENUM)?.getDataset(noNodesInUse) ?? [];
        for (const [name, action] of values) {
            for (const alias of [name, ...(action.name ?? [])]) {
                this.actions.set(alias.toLowerCase(), action);
            }
        }
    }

    /** Their names, in lower case, the short ones included. */
    names(): string[] {
        return [...this.actions.keys()];
    }

    has(word: string): boolean {
        return this.actions.has(word.toLowerCase());
    }

    /** The Enum that what comes after an action is a value of. */
    argumentEnum(action: string): string | undefined {
        return this.actions.get(action.toLowerCase())?.argument?.enum;
    }
}
