import type { MythicAttribute, MythicMechanic } from '@core/datasets/ScribeMechanic';
import type { NodeInUse } from '@core/mythicnodes/nodesInUse';
import type { SchemaElement } from '@core/objectInfos';
import { outgoingMarkdown } from '@core/outgoingUrls';
import { datasetsInUse } from '@core/datasets/datasetsInUse';

// What a hover says about a place, as Markdown. The editor wraps it; any other front end (a
// language server, an MCP tool) can show the same words.

/**
 * A hover text as it leaves the core: what `text` writes, with each of its links sent out through
 * `outgoingMarkdown`. Every hover text of this module is made with it.
 */
function hoverText<Subject extends unknown[]>(
    text: (...subject: Subject) => string
): (...subject: Subject) => string {
    return (...subject) => outgoingMarkdown(text(...subject), 'hover');
}

/** The Markdown as a link to `url`, or as it is when there is none, as a Custom dataset may say. */
function linked(markdown: string, url: string | undefined): string {
    return url ? `[${markdown}](${url})` : markdown;
}

/** The hover of a Node: its description, if it has one, over a rule, then its kind. */
export const nodeHoverText = hoverText(
    (node: NodeInUse) =>
        (node.description.text !== '' ? node.description.text + '\n---\n' : ``) +
        `Type: ${node.type.replace(/s$/, '')}\n\n`
);

/** The hover of a Mechanic: of each Mechanic of a Shared name, one after the other. */
export const mechanicHoverText = hoverText((mechanic: MythicMechanic) =>
    mechanic.mechanics().map(oneMechanicText).join('\n\n---\n\n')
);

/** The hover of one Mechanic: its names, its description, a table of its own attributes. */
function oneMechanicText(mechanic: MythicMechanic): string {
    const mechanicNames = mechanic.name.join(', ');

    let text = `
### ${linked(datasetsInUse().objectTypes.headingOf(mechanic.registry.objectType), mechanic.link)}
${linked(`\`${mechanicNames}\``, mechanic.link)}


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
    if (mechanic.link) {
        text += `---\n\n${linked('Get More Information By Visiting Its Wiki Page', mechanic.link)}`;
    }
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
export const attributeHoverText = hoverText((attribute: MythicAttribute) => {
    const attributeNames = attribute.name.join(', ');

    return `
## ${linked('Attribute', attribute.link)}
### ${linked(`\`${attributeNames}\``, attribute.link)}

#### Type \`${attribute.displayType ?? 'Unknown'}\`
#### Default \`${attribute.default_value}\`
### Description\n\n${attribute.description}
`;
});

/**
 * The hover of a Schema option, or of an Alias: the hover of its option, with the option's
 * name. Its default is Markdown already, so it is not put in code.
 */
export const optionHoverText = hoverText((title: string, schemaElement: SchemaElement) => {
    const defaultLine =
        schemaElement.default !== undefined ? `\n#### Default ${schemaElement.default}\n` : '';
    return `
## ${linked(title, schemaElement.link)}
${aliasLine(schemaElement)}${defaultLine}
${schemaElement.description ? schemaElement.description : 'No description provided.'}

---

##### Plugin: ${schemaElement.plugin || 'Base'}

---
`;
});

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
