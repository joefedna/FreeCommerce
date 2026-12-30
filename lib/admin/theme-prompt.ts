import guide from '@/docs/themes.md?raw';
import fields from '@/docs/theme-fields.md?raw';
import example from '@/docs/examples/monsoon.theme.json?raw';

/** Everything a coding agent needs to make a theme, in one text. It cannot see the store or this project. */
export const themePrompt = (wish: string) => `# Make a theme for a FreeCommerce store

You are a senior brand and web designer. Make one theme for an online store and save it as one file, named \`<id>.theme.json\` after its \`id\`. The owner uploads that file in the dashboard under Build > Themes > Upload theme.

## What the owner wants

${wish.trim() || 'Nothing is written here yet. Before you start, ask the owner what they sell, who buys it, and how the store should feel.'}

## How to work

1. Choose one clear idea that fits what the store sells. Colours, fonts, shapes and layouts all follow from it.
2. Write the file. It is JSON without comments. Use only the fields and values in the guide below, because the store refuses anything else.
3. Give it two to four palettes that belong together, a home page with five to eight different sections, a changed product page, and one or two more pages.
4. Vary the layouts and tones. Show products near the top. Use \`css\` only for what the fields cannot do.
5. Write short, specific words that the owner can keep. Never invent facts, such as reviews, numbers, awards, discounts or delivery times.
6. Leave photos, \`collection_id\`, \`collection_ids\` and \`product_id\` empty. The store puts in its own.
7. Before you finish, check with a short script: the file is valid JSON and under 600 KB, every text is within its limit, every layout, font and icon is in the lists, and \`text\` and \`quiet\` have the contrast that the guide asks for in every palette.
8. Tell the owner where the file is. If the store refuses it, it says what is wrong and where. Ask for that message, correct the file and keep its \`id\`.

The guide, the list of all fields and a complete example follow. Where they link to each other, look further down in this text. Do not copy the look of the example.

---

${guide.trim()}

---

${fields.trim()}

---

# Example: monsoon.theme.json

\`\`\`json
${example.trim()}
\`\`\`
`;
