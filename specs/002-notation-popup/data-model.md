# Data Model: Notation at Hand and More Terms Explained

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)

There is no stored data. The two entities are content written in `site/index.html`.

## Notation Entry

A symbol used in the advanced view's formulas and its plain-language description.

| Field | Description | Rules |
| --- | --- | --- |
| symbols | One or more related symbols, written in MathML (e.g. W⁽¹⁾, b⁽¹⁾) | At least one symbol; shown in the row header (`<th scope="row">`) |
| description | Plain-language meaning, with sizes where they apply (e.g. "32 (3 in the miniature network)") | One sentence or phrase; glossary terms in it are marked as term buttons (spec Story 3) |

- **Where it lives**: one row of the table `#notation-table` in the problem chapter. This table is
  the only written copy (FR-002, FR-008).
- **Copies**: at start up, every row is copied into the notation popover `#notation`. The copy
  has the same symbols and the same description text, row for row (SC-003).
- **Changes in this feature**: the rows listed in [research N6](research.md#n6-missing-symbols-in-the-notation)
  are added, in the order the symbols are introduced in the chapters.

## Glossary Term (extended)

Defined in [spec 001's data model](../001-neural-net-tutorial/data-model.md#glossary-term). This
feature adds terms and uses; the entity is unchanged:

| Field | Description | Rules |
| --- | --- | --- |
| id | `g-<kebab-case term>` | Unique; matches the definition element's id |
| term | The `<dfn>` text | Unique; sorted alphabetically on the glossary page |
| definition | One or more paragraphs, each `.v-shared`, `.v-beginner` or `.v-advanced` | Plain language, at most three sentences per view, with an example where it helps (FR-010); an advanced paragraph may use notation but must make sense without it (FR-011) |
| uses | Term buttons `button.term[popovertarget="g-<id>"]` in the text or in notation entries | At least one use; in each chapter, one at the first occurrence a reader of each view sees (so a term first used in advanced-only text is marked again in beginner text); notation entries mark their terms as well, because the notation is opened from every page |

- **New terms**: the 35 listed in [research N7](research.md#n7-which-expressions-get-a-glossary-entry).

## Notation Popover state

The popover is either closed or open. It has no other state.

| From | Event | To |
| --- | --- | --- |
| closed | the reader activates the header control | open |
| open | close button, Escape, click outside | closed; focus back on the control |
| open | view switches to beginner | closed |
| open | another page is shown (route change) | closed |
| open | a glossary term inside it is activated | open, with the term's definition on top |
