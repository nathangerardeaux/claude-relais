---
name: learn2skills
description: Mines a long conversation for reusable skills and creates the ones the user picks. Use when the user types /relais:learn2skills, accepts the relais gauge suggestion about turning the session into skills, or asks to extract, learn or create skills from this conversation ("décortique la conversation", "tire des skills de cette session", "learn skills from this session").
---

# learn2skills: turn a long session into skills

Goal: find, in the conversation, procedures worth keeping as skills, check them independently, let the
user choose, then write the chosen ones. Talk to the user **in their language**, briefly. NEVER read the
whole conversation in this context: a script extracts a compact version and subagents read it.

`<base>` below is this skill's base directory (given when the skill loads); scripts are in `<base>/scripts/`.
Nothing is created before the user has chosen in step 5.

## 1. Extract the conversation (compact)

Use the transcript path given in the "[learn2skills]" note of your context when there is one, else none.

```
node "<base>/scripts/learn2skills.mjs" extraire [--transcript "<path>"] --cwd "<current project folder>"
```

It prints JSON: `fichier` (the extract, user messages, assistant text, tool names and commands, errors;
no tool results; secrets and e-mails masked), `messages`, `tronque`, `avertissement`. If it says it
guessed the conversation (`avertissement`) and several sessions may be open, say so. On `erreur`, tell the
user and stop. Do not read the extract yourself.

## 2. Inventory the existing skills

```
node "<base>/scripts/learn2skills.mjs" inventaire --cwd "<current project folder>"
```

Prints JSON `[{ nom, description, emplacement, source }]` (user, claude.ai account = `compte`, project,
plugins, marketplaces). The script cannot see everything: complete it with the skills shown in the skills
list of your own context (the system list holds every loaded skill, account skills included) that are
missing from it (add them with `source: "contexte"`, name and description only). Save the result to a
temporary file next to the extract (Write), so the subagents can read it.

## 3. Analysis subagent (Agent tool, `model: "sonnet"`)

Give it ONLY the two file paths and this brief: read the extract and the inventory, then answer with
STRICT JSON, a list of at most 8 candidates `{ "nom": kebab-case, "description": "what it does and WHEN
to use it (triggers, in the language of the conversation)", "utilite": "why it is worth it", "preuves":
["facts from the conversation: a procedure repeated, a pitfall met, commands that worked"], "destination":
"global" or "projet", "proche": "name of a similar existing skill or null", "corps": "the SKILL.md body
without header: short imperative steps, the exact commands that worked, the pitfalls" }`.
Rules for it: only what recurs or cost real time (a procedure done 2+ times, a pitfall and its fix, a
non-obvious command sequence); never a one-off task; "global" only if useful in any project, otherwise
"projet"; if an existing skill is close, set `proche` and prefer improving it over duplicating; no
secret, token, password, e-mail or personal path anywhere, replace by a placeholder.

## 4. Verification subagent (a second, independent Agent, read-only, `model: "sonnet"`)

Give it the same two file paths and the candidates as DATA to check, not as conclusions. Brief: for each
candidate, check against the extract that the evidence is real, that the skill has real value, that it is
not a duplicate of the inventory, that it generalises (not a one-off), and that nothing sensitive is in
it (secrets, tokens, passwords, e-mails, personal paths). Answer in STRICT JSON: for each candidate
`{ "nom", "verdict": "garder" | "rejeter" | "fusionner", "raison", "corrections": { fields to change } }`.
It reads, never writes. Apply its verdicts yourself: drop "rejeter", merge "fusionner" with the named
candidate or existing skill (an existing skill is only merged by hand, with the user's agreement).

## 5. Show the list and ask

First give the retained candidates (`nom`, `description`, `corps`) to
`echo '<json>' | node "<base>/scripts/learn2skills.mjs" estimer`: it returns `tokens: { liste, complet }`
for each (about 1 token per 3.5 characters, so an estimate). Then a numbered list: name, one-line
description, usefulness, proposed destination, and the cost as "≈ X tokens in every session, ≈ Y when it is used"
(`liste`, `complet`; say they are estimates, and give the total of `liste` for the skills picked):
- `global`: `<CLAUDE_CONFIG_DIR, else ~/.claude>/skills/<name>/SKILL.md` (every project);
- `projet`: `<project>/.claude/skills/<name>/SKILL.md` (this project only).

Ask which to create (several, or "all") and the destination of each if they want to change it (use
AskUserQuestion with multiSelect when available). If nothing is worth keeping, say so: that is a good result.

## 6. Write the chosen skills

Build the JSON list `[{ "nom", "description", "corps", "destination": "global"|"projet" }]` of the chosen
ones (final text, destination as the user decided) and pipe it:

```
echo '<json>' | node "<base>/scripts/learn2skills.mjs" ecrire --cwd "<current project folder>"
```

The script validates the name, refuses secrets and **never overwrites** an existing skill: for each entry in
`refuses`, tell the user why (`existe`: offer another name, or a merge to do by hand only with their
agreement; never delete or replace anything). Show the paths of `crees` (with their `tokens`), and remind that new skills are
loaded by sessions opened afterwards (restart or `/clear` for this one).

## Rules

- Never write a skill outside this flow, never to a path other than the two destinations.
- Never put secrets, e-mails or personal paths in a skill; the script refuses them.
- This skill works even when the gauge suggestion is turned off in the relais settings.
