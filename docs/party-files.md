# Party files

How characters get from **Sheetkeeper** (the players' character sheets) to **Roll Ready** (the GM's app): Sheetkeeper
saves a small JSON file, and Roll Ready loads it with **Party → Load from Sheetkeeper…**. The two stay separate apps.
Example: `docs/sample-party-file.json`. Code: `renderer/js/partyfile.js`.

```json
{
  "kind": "sheetkeeper-party",
  "version": 1,
  "characters": [
    { "id": "pc-example-1", "name": "Asha Venn", "player": "Sam", "ac": 16, "maxHp": 31, "initiative": 3, "passivePerception": 13 }
  ]
}
```

| Field | | Meaning |
| --- | --- | --- |
| `kind` | required | Always `"sheetkeeper-party"`. |
| `version` | required | `1`. Any other version is refused, so raise it only for a change older copies would misread. |
| `characters` | required | 1 to 50 player characters; familiars and other creatures are left out. One character is fine. |
| `id` | recommended | The character's lasting id in Sheetkeeper, up to 100 characters. It finds the same character again after a rename. |
| `name` | required | Up to 100 characters. An entry without one is skipped. |
| `player` | optional | The player's name. |
| `ac` | optional | Armor Class as shown on the sheet, a whole number from 0 to 99. |
| `maxHp` | optional | Hit point maximum as shown on the sheet, 1 to 9999. |
| `initiative` | optional | Initiative bonus, -20 to 99. A number, not `"+3"`. |
| `passivePerception` | optional | 10 + bonus as shown on the sheet, 0 to 99. |

The numbers are the finished ones, with items and features counted: Roll Ready does no character math.

## What loading does

- A character is matched by `id`, then by name (upper and lower case don't matter). No match: it is added.
- A field that is missing, or isn't what the table says, leaves what Roll Ready has. Unknown fields are ignored.
- Nobody is ever removed, so each player can send a file with just their own character.
- The message afterwards offers Undo.
- A fight already running keeps its numbers; the next time a character joins the tracker, the new ones are used.
