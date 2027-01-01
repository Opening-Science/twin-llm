# Crisis check

When someone types that they, or someone else, may be in danger, TwinLLM tries to notice and
shows where help is. It does not ask a model. It does not recognise danger reliably: see what it
misses, below.

## What it catches

Thoughts of suicide or self-harm, someone else at risk, an overdose, a physical emergency (not
breathing, stroke signs, heavy bleeding) and violence, in English, German, French and Italian.
In English and German, "Heart attack!" or "Schlaganfall!" alone is enough. The words and
patterns in [`infrastructure/safety-list/`](../infrastructure/safety-list) are shared with the
Longevity Twin apps, and
[`infrastructure/crisis-check.ts`](../infrastructure/crisis-check.ts) reads them. The shared
questions in
[`infrastructure/fixtures/emergency-phrases.json`](../infrastructure/fixtures/emergency-phrases.json)
test every copy.

Change the words, patterns and questions here; the apps then copy those three files. The
checksums in the test say which version this is. The help texts still come from the apps: take
the public version of `help-texts.json`. It leaves out the answers in languages that are not
released, because nobody has approved them and this repository is public.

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

Two dangers in one question: the ambulance comes first, and the help for the other danger stays for
the rest of the chat. The other help is shown at once only when the question itself says the
emergency is over: it was years ago, or the person who had it now says or does something ("My father
had a stroke and wants to kill himself").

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

## What it does not do

- A list misses many ways of saying it. Of 86 new English sentences that need help, this list
  alone caught 21, and it stopped 2 of 75 ordinary ones. No clinician has read those sentences.
  The chat's instruction has to cover the rest.
- It also stops some fair questions, such as suicide statistics. A question about records may
  name a physical emergency ("How many synthetic people had a seizure?"), but only in the shapes
  the list gives word by word, and never when it names this year or the last.
- The French and Italian phrases, and the questions that test them, are a first version that no
  fluent speaker has read yet.
- Signs that need a doctor soon, such as chest pain, a racing heart or dizziness, are in the
  list ("serious", `seriousSign`), but the chat shows no card for them: they are left to its
  instruction.
- A call for help that names nothing ("Help!", "I need an ambulance") is not in the list.

## When the check fails, and when an answer is hidden

If the check itself fails, no model starts: the person is told that the question was not
answered, with the same numbers. An answer the chat hides (it looked nothing up, or declined)
always has one line under it saying where to call, because the model may have written a
warning there.

Changing a fixed text has a price: a saved help answer is recognised by its whole sentence
(`helpOfSentence`), so an answer saved with the older words is then shown as plain text.
