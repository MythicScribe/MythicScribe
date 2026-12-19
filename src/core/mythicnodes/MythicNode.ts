import { Range } from 'vscode-languageserver-types';
import type { Link } from '@core/links';
import type { NodeKind } from '@core/fileType';

import type { NodeInUse, NodesInUse } from './nodesInUse';

/** The places of the templates of a Node, by name. */
type NodeTemplates = Map<string, Range[]>;

/** A Link of a Node, with its place in the file. */
export interface NodeLink {
    link: Link;
    range: Range;
}

/** A part of a Node: its text and its place in the file. */
interface NodePart {
    text: string;
    range: Range;
}

/** A Node as `readNodes` reads it from the text of its file. */
export class MythicNode implements NodeInUse {
    /** The templates it names, with their places. */
    templates: NodeTemplates = new Map();
    /** Its Links to other Nodes, in the order of the text. Templates are in `templates` instead. */
    links: NodeLink[] = [];
    metadata = new Map<string, unknown>();
    /**
     * The values of its top-level options that the Composed Enums ask about (`where`), as
     * written, such as `Spell: true`.
     */
    options = new Map<string, string>();

    constructor(
        public type: NodeKind,
        public uri: string,
        public range: Range,
        /** The comment lines above it, without their `#`. */
        public description: NodePart,
        public name: NodePart
    ) {}

    get hash(): string {
        return `${this.uri}#${this.range.start.line}`;
    }

    /** The value of one of its `options`, or else that of its nearest template that sets it. */
    public templatedOption(
        option: string,
        nodes: NodesInUse,
        seen = new Set<MythicNode>()
    ): string | undefined {
        const own = this.options.get(option);
        if (own !== undefined) {
            return own;
        }
        // Two Nodes can be templates of each other.
        seen.add(this);
        for (const [name] of Array.from(this.templates).reverse()) {
            const template = nodes.getNode(this.type, name);
            if (template instanceof MythicNode && !seen.has(template)) {
                const value = template.templatedOption(option, nodes, seen);
                if (value !== undefined) {
                    return value;
                }
            }
        }
        return undefined;
    }
}

export class MobMythicNode extends MythicNode {
    /** Its variables and those of its templates. */
    variables(nodes: NodesInUse): Set<string> {
        return this.fetchVariables(nodes, new Set());
    }

    /** `seen` has the mobs on the way here: two can be templates of each other. */
    private fetchVariables(nodes: NodesInUse, seen: Set<MobMythicNode>): Set<string> {
        const fetchedVariables = new Set<string>();
        if (seen.has(this)) {
            return fetchedVariables;
        }
        seen.add(this);
        (this.metadata.get('variables') as Set<string> | undefined)?.forEach((variable) =>
            fetchedVariables.add(variable)
        );
        for (const [name] of this.templates) {
            const template = nodes.getNode('mob', name);
            if (template instanceof MobMythicNode) {
                template
                    .fetchVariables(nodes, seen)
                    .forEach((variable) => fetchedVariables.add(variable));
            }
        }
        return fetchedVariables;
    }

    /** The variables of its templates that it does not set itself. */
    missingVariables(nodes: NodesInUse): Set<string> {
        const variables = this.variables(nodes);
        (this.metadata.get('variables') as Set<string> | undefined)?.forEach((variable) =>
            variables.delete(variable)
        );
        return variables;
    }
}

/** A template that no file defines, for the graph. */
export class MockMythicNode extends MythicNode {
    constructor(type: NodeKind, name: string, creator: MythicNode) {
        const nowhere = Range.create(0, 0, 0, 0);
        super(
            type,
            creator.uri,
            creator.range,
            { text: '', range: nowhere },
            { text: name, range: creator.name.range }
        );
    }
    override get hash(): string {
        return `Mock:${this.name.text}@${this.type}`;
    }
}
