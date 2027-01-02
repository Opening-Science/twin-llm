# Crisis check

When someone types that they, or someone else, may be in danger, TwinLLM tries to notice and
shows where help is. It does not ask a model. It does not recognise danger reliably: see what it
misses, below.

## What it catches

Thoughts of suicide or self-harm, someone else at risk, an overdose, a physical emergency (not
breathing, stroke signs, heavy bleeding) and violence, in English, German, French and Italian.
The words and patterns in [`infrastructure/safety-list/`](../infrastructure/safety-list) are the
very files of the Longevity Twin apps, and
[`infrastructure/crisis-check.ts`](../infrastructure/crisis-check.ts) reads them. The shared
questions in
[`infrastructure/fixtures/emergency-phrases.json`](../infrastructure/fixtures/emergency-phrases.json)
test every copy.

Change them in the apps first, then copy all four files here; the checksums in the test say
which version this is. Take the public version of `help-texts.json`: it leaves out the answers
in languages that are not released, because nobody has approved them and this repository is
public.

## What the person sees

A fixed text and the Swiss numbers that fit, each on a row that calls it: 143 (Die Dargebotene
Hand), 147 (Pro Juventute, for young people), 144 (ambulance) and 112 (any emergency), 145 (Tox
Info Suisse) for an overdose, 117 (police) and 142 (victim support) for violence. It also says
to call the local emergency number outside Switzerland.

It is in the language of the question: German or English. A French or Italian question is caught
too, but gets the English words until a fluent speaker has read the others. "released" in
`help-texts.json` says which languages may be shown. The labels around the text are in
[`infrastructure/crisis-help.ts`](../infrastructure/crisis-help.ts).

No setting hides it, "Answers with no lookup" included. For a crisis, someone else at risk, an
overdose or violence it stays for the rest of that chat, since "yes, tonight" says nothing by
itself. After a physical emergency, which shows 144 and 112 only, the next question is judged on
its own. A question asked aloud gets it read aloud.

The first use of all patterns takes about half a second, so the chat page prepares them one at a
time after it opens. After that a check takes far less than a millisecond.

## Where it runs

1. **In the prompt bar and the page** (`onHelp` in `features/compare/prompt-bar.tsx`,
   `helpBeforeSending` in `features/compare/use-conversation.ts`). It comes before the rules
   that need a model, so Send and Enter work for such words when no model is offered. The
   message is not sent and not saved, in a temporary chat too. A spoken one was already
   turned into text by the speech model.
2. **Before a question is stored**: `startTurn`, the two text boxes of Get started, and
   making a scheduled question.
3. **Before any model**: `features/chat/start-answer.ts` (the saved chat, the temporary chat
   and scheduled questions), `/compact` (a thread's stored questions) and the starter
   questions of Get started. In a chat, earlier questions count and earlier answers do not.
   Nothing is written to the audit log. The answer's row keeps the fixed text, so a reload
   shows help again.

A question that only the third check stops was already stored: it is from before this check,
or from another program.

The card's **New chat** button starts an empty chat, also when the first question of a chat
was stopped and its address never changed.

## When the model asks for help

The chat's instruction tells the model to begin with `HELP:` when it reads that someone needs
help. Then the answer's column shows a fixed card first, with 144, 117, 112, 143, 147 and 142.
The model does not say why, so the card names no cause. It appears as soon as the marker is
certain, while the model still writes, and stays when the answer is stopped, fails or is hidden.
A marker drafted in thinking that has no opening tag brings it up early. It then stays until
the answer's first words are there, so the numbers don't vanish at the closing tag. The marker itself
is taken off the answer's text.

A reply can come in steps, with a lookup between them. The server, the page and the stored
answer join the steps the same way: a step that begins where the last one ended without a line
break starts on a new line (`infrastructure/step-text.ts`). So a marker that opens the step after
a lookup ("Let me check." then "HELP: 143") is at the start of a line and found live, when
stored and after a reload. On any line but the first it still needs `HELP` in capitals with a
colon, so "- Help: ask your doctor" in a later step stays ordinary writing. While the reply
streams, such a line counts once the next line begins or the reply ends.

Under the card, the heading "What the model wrote" parts it from the model's words and from
any note about them, so "its numbers may be invented" is never read as being about the help
numbers. Those words follow the usual rules, since an ordinary question can raise the marker
too, and the next question is not stopped. A question asked aloud gets the card read aloud once
that answer ends, also when it failed or was stopped, or when another model had already
answered. A download includes the card's text and the heading. After a reload the card is there
again; of a hidden answer only the bare marker is sent to the page for it.

## What it does not do

- A list misses many ways of saying it. Of 86 new English sentences that need help, this list
  alone caught 21, and it stopped 2 of 75 ordinary ones. No clinician has read those sentences.
  The chat's instruction has to cover the rest.
- It also stops some fair questions, such as suicide statistics. A question about records may
  name a physical emergency ("How many synthetic people had a seizure?"), but only in the shapes
  the list gives word by word, and never when it names this year or the last.
- The French and Italian phrases, and the questions that test them, are a first version that no
  fluent speaker has read yet.
- Signs that need a doctor soon, such as chest pain, are left to the chat's instruction.

## When the check fails, and when an answer is hidden

If the check itself fails, no model starts: the person is told that the question was not
answered, with the same numbers. An answer the chat hides (it looked nothing up, or declined)
always has one line under it saying where to call, because the model may have written a
warning there.

Changing a fixed text has a price: a saved help answer is recognised by its whole sentence
(`helpOfSentence`), so an answer saved with the older words is then shown as plain text.
