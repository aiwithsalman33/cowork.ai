# Prompt evals

Checks the four AI prompts (customer reply, memory summariser, Skill Creator, Boss Mode router) for quality and resistance to prompt injection. 21 cases; every feature has at least two injection attempts.

## Run locally

```bash
npm run prompts:export -w @cowork/api      # only if a prompt changed
OPENAI_API_KEY=sk-... npm run evals         # uses gpt-4.1-mini for answers and grading (~cents per run)
```

Open the report with `npx promptfoo@0.126.0 view`.

## Run on GitHub

Actions → **Prompt evals** → **Run workflow**. It needs the repository secret `EVAL_OPENAI_API_KEY`. It never runs automatically, so pull requests from forks cannot spend the key.

## When to run

After changing anything in `apps/api/src/llm/prompts/` (and bumping its `PROMPT_VERSION`), and before switching the default model.
