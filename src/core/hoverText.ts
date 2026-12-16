import { headingOf } from '@core/datasets/objectTypes';
import type { MythicAttribute, MythicMechanic } from '@core/datasets/ScribeMechanic';
import type { MythicNode } from '@core/mythicnodes/MythicNode';
import type { SchemaElement } from '@core/objectInfos';
import { outgoingMarkdown } from '@core/outgoingUrls';

// What a hover says about a place, as Markdown. The editor wraps it; any other front end (a
// language server, an MCP tool) can show the same words. Each link of it goes out through
// `outgoingMarkdown`.

/** The hover of a Node: its description, if it has one, over a rule, then its kind. */
export function nodeHoverText(node: MythicNode): string {
    return outgoingMarkdown(
        (node.description.text !== '' ? node.description.text + '\n---\n' : ``) +
            `Type: ${node.type.replace(/s$/, '')}\n\n`,
        'hover'
    );
}

/** The hover of a Mechanic: of each Mechanic of a Shared name, one after the other. */
export function mechanicHoverText(mechanic: MythicMechanic): string {
    return outgoingMarkdown(mechanic.mechanics().map(oneMechanicText).join('\n\n---\n\n'), 'hover');
}

/** The hover of one Mechanic: its names, its description, a table of its own attributes. */
function oneMechanicText(mechanic: MythicMechanic): string {
    const mechanicNames = mechanic.name.join(', ');

    let text = `
### [${headingOf(mechanic.registry.objectType)}](${mechanic.link})
[\`${mechanicNames}\`](${mechanic.link})


### Description
${mechanic.description}

---

`;
    const mechanicAttributes = mechanic.getMyAttributes();
    if (mechanicAttributes.length > 0) {
        text += `\n\n`;
        text += `
| **Name**        | **Aliases**    | **Description**                  | **Default**       | **Type**            |
|-----------------|----------------|----------------------------------|-------------------|---------------------|
`;
        for (const attribute of mechanicAttributes) {
            text += attributeRow(attribute);
        }
    }

    text += `\n\n##### Plugin: ${mechanic.plugin}\n\n`;

    if (mechanic.author) {
        text += `\n\n##### Author: ${mechanic.author}\n\n`;
    }
    text += `---`;

    text += `\n\n[Get More Information By Visiting Its Wiki Page](${mechanic.link})`;
    return text;
}

/** The row of an attribute in the table of its Mechanic: the first name, then the aliases. */
function attributeRow(attribute: MythicAttribute): string {
    const attributeName = attribute.name[0];
    const attributeAliases = attribute.name.slice(1).join(', ');
    const attributeDescription = attribute.description || 'No description provided.';
    const defaultValue = attribute.default_value || 'None';
    const attributeType = attribute.displayType || '';

    return `| ${attributeName ? `\`${attributeName}\`` : ''} | ${attributeAliases ? `\`${attributeAliases}\`` : ''} | ${attributeDescription} | \`${defaultValue}\` | ${attributeType ? `\`${attributeType}\`` : ''} |\n`;
}

/** The hover of an attribute: its names, its type, its default and its description. */
export function attributeHoverText(attribute: MythicAttribute): string {
    const attributeNames = attribute.name.join(', ');

    return outgoingMarkdown(
        `
## [Attribute](${attribute.link})
### [\`${attributeNames}\`](${attribute.link})

#### Type \`${attribute.displayType ?? 'Unknown'}\`
#### Default \`${attribute.default_value}\`
### Description\n\n${attribute.description}
`,
        'hover'
    );
}

/**
 * The hover of a Schema option, or of an Alias: the hover of its option, with the option's
 * name. Its default is Markdown already, so it is not put in code.
 */
export function optionHoverText(title: string, schemaElement: SchemaElement): string {
    const defaultLine =
        schemaElement.default !== undefined ? `\n#### Default ${schemaElement.default}\n` : '';
    return outgoingMarkdown(
        `
## [${title}](${schemaElement.link})
${aliasLine(schemaElement)}${defaultLine}
${schemaElement.description ? schemaElement.description : 'No description provided.'}

---

##### Plugin: ${schemaElement.plugin || 'Base'}

---
`,
        'hover'
    );
}

/** Which option an Alias is of, or the Aliases of an option. */
function aliasLine({ aliasOf, aliases }: SchemaElement): string {
    if (aliasOf) {
        return `\n#### Alias of \`${aliasOf}\`\n`;
    }
    if (aliases?.length) {
        return `\n#### Aliases ${aliases.map((alias) => `\`${alias}\``).join(', ')}\n`;
    }
    return '';
}
