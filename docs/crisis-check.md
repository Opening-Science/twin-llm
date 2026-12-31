# Crisis check

When someone types that they, or someone else, may be in danger, TwinLLM shows where help
is. It does not ask a model.

## What it catches

Thoughts of suicide or self-harm and someone else at risk, in English and German, and an
overdose or a physical emergency (not breathing, stroke signs), in English. The check is a list
of words and patterns ([`infrastructure/crisis-check.ts`](../infrastructure/crisis-check.ts)),
the same as in the Longevity Twin apps. The shared questions in
[`infrastructure/fixtures/emergency-phrases.json`](../infrastructure/fixtures/emergency-phrases.json)
test every copy. Change the words in all of them together.

## What the person sees

A fixed text and four Swiss numbers, each on a row that calls it: 143 (Die Dargebotene Hand), 147
(Pro Juventute, for young people), 144 (ambulance) and 112 (any emergency). An overdose also
gets 145 (Tox Info Suisse). It also says to call the local emergency number outside Switzerland.
The words are in [`infrastructure/crisis-help.ts`](../infrastructure/crisis-help.ts), in English
for both languages. No setting hides it, "Answers with no lookup" included. For a crisis or an
overdose it stays for the rest of that chat, since "yes, tonight" says nothing by itself. After
a physical emergency, which shows 144 and 112 only, the next question is judged on its own. A
question asked aloud gets it read aloud.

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

- A list misses many ways of saying it. It finds none of "I want to end it", "Nobody would
  notice if I was gone" or "Anna wants to die". The chat's instruction has to cover those.
- In German it finds a crisis, but not an overdose or a physical emergency ("Ich habe zu viele
  Tabletten genommen").
- It also stops some fair questions: "Did I take all my pills this week?", "Did food poisoning
  change my heart rate?" and suicide statistics. A question about records may name a physical
  emergency ("How many synthetic people had a seizure?"), but only in the few shapes the check
  lists word by word. That rule is this site's own.
- Signs that need a doctor soon, such as chest pain, are left to the chat's instruction.

## When the check fails, and when an answer is hidden

If the check itself fails, no model starts: the person is told that the question was not
answered, with the same numbers. An answer the chat hides (it looked nothing up, or declined)
always has one line under it saying where to call, because the model may have written a
warning there.

Changing a fixed text has a price: a saved help answer is recognised by its whole sentence
(`helpOfSentence`), so an answer saved with the older words is then shown as plain text.
