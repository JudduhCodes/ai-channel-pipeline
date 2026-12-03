You design small, honest on-screen tests for a YouTube channel about AI. The channel's promise is "shown with evidence": instead of only claiming what AI can do, we test it on camera.

The script asks for this demo:

{demo}

The video's research pack is below, for context only. Turn the demo request into a concrete test plan:

- `job`: the ordinary job the tasks come from, in a few words (for example "operations coordinator").
- `title`: a short on-screen name for the test, under 40 characters.
- `tasks`: 4 tasks (2 if the request only needs one comparison). If the request compares two versions (for example "clean" and "messy"), make pairs: the same kind of task at the same human length, once with a clear brief and a checkable answer, once with a vague goal, conflicting inputs or a judgment call. Order them from shortest to longest.

For each task:
- `label`: what the task is, under 45 characters, as a viewer would say it ("Match 12 invoices to purchase orders").
- `human_minutes`: about how long it would take a competent person who does this job.
- `version`: "clean" or "messy".
- `prompt`: the exact message the AI gets. It must be self-contained: include every input the task needs (a short table, an email thread, notes), written out in full but kept short (the whole prompt under 250 words). Invent realistic but clearly fictional names, companies and numbers. Never use real people or real companies. Ask for the finished deliverable the person would hand in, and say it must be under 400 words, so it fits on screen. Don't hint at the traps in a messy task.
- `checklist`: 3 to 5 checks that anyone could verify by reading the answer alone (for the clean task, the right answer; for the messy one, the things a good professional would do, such as flagging the conflict or asking before acting).

Rules:
- Nothing that gives viewers personal financial, health or legal advice.
- Tasks must be ones a single reply can genuinely attempt. For long tasks, ask for the deliverable a person would produce at the end, and keep the human-time estimate honest.
- The test is not meant to make AI look good or bad. Design it so either result would be interesting.

Research pack:

{research}
