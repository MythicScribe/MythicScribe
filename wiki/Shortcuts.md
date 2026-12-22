A shortcut is a short text that MythicScribe turns into a whole mechanic as you type it. There is one, for the `setvariable` mechanic. Shortcuts work in every MythicMobs file while `MythicScribe.enableShortcuts` is on, as it is by default (see [Settings](Settings)).

## setvariable

Anywhere on a row, right after a `-` and one blank (a space or a tab), type `[scope].[name]=` or `[scope].[type].[name]=`. When you type the `=`, the text becomes a `setvariable` mechanic, with the cursor in its `value`; press Tab to go past the mechanic and the blank it writes after it, to write a targeter.

```yaml
  - t.f.damage=
```

becomes

```yaml
  - setvariable{var=target.damage;type=FLOAT;value=}
```

| Scope | Writes |
| --- | --- |
| `c` | `caster` |
| `t` | `target` |
| `w` | `world` |
| `g` | `global` |
| `s` | `skill` |

| Type | Writes |
| --- | --- |
| none | `INTEGER` |
| `i` | `INTEGER` |
| `f` | `FLOAT` |
| `d` | `DOUBLE` |
| `s` | `STRING` |

The name is the variable's: letters, digits, `_` and `-`.
