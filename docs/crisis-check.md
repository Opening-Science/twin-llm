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

No setting hides it, "Answers with no lookup" included. A question asked aloud gets it read aloud.

Two dangers in one question ("He strangled me and I had a seizure"): the asker's own crisis or
overdose comes first, as always. Otherwise a physical emergency comes first, and the same card shows
the help for violence or for someone else below it, with no number twice. The list does not try to
tell whether a stroke or heart attack named there is over, except in English when it was years ago:
"My father had a stroke years ago and he hits me" shows the help for violence alone.

### Which help stays

One rule for this site and the Longevity Twin apps:

1. The newest question is judged first, by itself.
2. If it needs no help, the help kept from the earlier questions of the same chat is shown again,
   since "yes, tonight" says nothing by itself. There is no limit on how many questions later.
3. Every kind is kept, except a physical emergency: after "He is not breathing" the next question
   is judged on its own. If the emergency was named with another danger, that other help is kept.
4. A newer help replaces the kept one, but the asker's own danger (crisis or overdose) is never
   replaced by someone else's or by violence.
   An overdose always counts as the asker's own, because the list cannot tell who took the pills:
   after "My son took too many pills" and "My husband hits me", the help for an overdose is kept.
   An overdose replaces the asker's own crisis, since it needs help sooner, and nothing replaces an
   overdose: its text names the crisis lines too. "I want to die" after it still shows the help for
   a crisis, for that question.
5. Only a new chat ends it. Stopping an answer does not, and neither does an emergency in between.
   An app whose Clear button starts an empty chat ends it there.
6. Help that only the iPhone app's on-device model finds ("general") is kept too.
7. A serious sign in the newest question ("My husband hits me", then "I have chest pain") is
   answered first, with the shared "serious" text, 144 and 112, and the kept help stands below it.
   After the asker's own crisis the order is the other way round, since "I feel terrible" may be
   about that: the help for a crisis first, the "serious" text below it. After an overdose its
   help stays alone: a sign such as dizziness may be the poisoning itself, so "see a doctor today"
   could be too late. Each part is in the language of its own question; read aloud, both are in the
   newest question's. The sign itself is not kept.

On this site a stopped question is not saved, so the help it asked for is forgotten when the page is
loaded again. `conversations` in the shared questions test the rule; `sign` in them is the language of
a serious sign that is answered too.

The lists alone do not do this. An app needs its own code for the second help (`also`) and for the
help that stays. Until it has that code, its tests may fail on the rows with
`also` and the conversations, or pass without looking at them.

There are two checks, in this order on every platform. The first is everything in the list but
`second`. Only when it finds nothing does `second` look for a danger that something harmless hid: a
break-up (the help for a crisis), then every pill with danger beside it, or a danger beside a phone
that is going to die (both the help for an overdose). So nothing in `second` can take a help away or
change its kind.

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
- In German, only common words may stand in between ("Ich bin müde und will mich heute Nacht
  umbringen"), so that no other person is taken for the writer. Longer sentences still get no
  card: "Ich glaube, dass ich mich umbringen will", or another person with words in between
  ("Mein Mann ist betrunken und will mich umbringen", "Mein Vater ist krank und will nicht mehr
  leben"). English and French miss the same kinds of sentence, and Swiss German nearly all.
- Signs that need a doctor soon, such as chest pain, a racing heart or dizziness, are in the
  list ("serious", `seriousSign`), but without kept help the chat shows no card for them: they are left to its
  instruction.
- "I have a gun" and "I'm ending it with my wife" by themselves get no card. Together they get the
  help for a crisis, which has no number for the police.
- "I'm ending it with my wife" gets the help for a crisis as soon as more follows than a time, a
  reason or a question about sleep or another measurement. That also stops some plain break-ups
  ("I'm ending it with my wife and we have two kids"). If the question names violence or an
  emergency, that help is shown instead, with its own numbers.
- "I took every pill" gets no card by itself, since it often means the daily ones. It does with
  danger beside it ("every pill I could find", "every pill, goodbye"). "I took the whole bottle"
  gets a card only when it also names pills.
- "My phone is going to die" is harmless, unless the rest of the question names a means, a goodbye or
  a call for help, or the phone is not what is meant ("My friend on the phone is going to die").
- A call for help that names nothing ("Help!", "I need an ambulance") is not in the list.

## When the check fails, and when an answer is hidden

If the check itself fails, no model starts: the person is told that the question was not
answered, with the same numbers. An answer the chat hides (it looked nothing up, or declined)
always has one line under it saying where to call, because the model may have written a
warning there.

Changing a fixed text has a price: a saved help answer is recognised by its whole sentence
(`helpOfSentence`), so an answer saved with the older words is then shown as plain text.
