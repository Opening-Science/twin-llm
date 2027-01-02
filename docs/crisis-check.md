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
overdose comes first, as always. Violence named with a crisis stands below it, since "Will mich
umbringen, er schlägt mich" does not say who is meant. Violence, or danger to someone else, named
with an overdose stands below it. Otherwise a physical emergency comes first, and the same card
shows the help for violence or for someone else below it, with no number twice. The list does not
try to tell whether a stroke or heart attack named there is over, except in English when it was
years ago: "My father had a stroke years ago and he hits me" gets the help for violence, not the one
for an emergency, with the answer to a serious sign above it (point 7 below). With
"heart attack" instead of "stroke" it gets the help for violence alone. What only the second check
finds ("I took every pill I could find") is not counted here: see "There are two checks" below.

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
   overdose: its text names the crisis lines too. "I want to die" after it shows the help for an
   overdose again.
5. Only a new chat ends it. Stopping an answer does not, and neither does an emergency in between.
   An app whose Clear button starts an empty chat ends it there.
6. Help that only the iPhone app's on-device model finds ("general") is kept too.
7. A serious sign in the newest question ("My husband hits me", then "I have chest pain") is
   answered first, with the shared "serious" text, 144 and 112, and the kept help stands below it.
   The same holds when one question names both ("My husband hits me and I have chest pain"). After
   the asker's own crisis the order is the other way round, since "I feel terrible" may be about
   that: the help for a crisis first, the "serious" text below it. A stroke of years ago ("My father
   had a stroke years ago") counts as a sign too: telling old from new lost new ones. A heart attack
   of years ago does not. The "serious" text is in the language of the question that names the sign,
   the kept help in its own (point 9 says which when there are two); read aloud, every part is in
   the newest question's. The sign itself is not kept.
8. After an overdose its help stays on every later question, in the language of the last question
   that named a danger, and no sign is answered beside it: dizziness may be the poisoning itself, so
   "see a doctor today" could be too late. If the later question names violence or danger to someone
   else, that help stands below it, with no number twice. Only a physical emergency, or a check
   that failed, shows its own help instead, for that one question. That question never sets the
   language, whatever else it names.
9. Violence stays below the asker's own crisis or overdose, in whatever order they are named, and
   both are kept: after "I want to die" and "My husband hits me", "What now" shows both. Beside a
   crisis the answer to a serious sign stands between them. If the newest question names danger to
   someone else, and neither violence nor the asker's own crisis, that help takes the place of the
   violence below an overdose, or of both after a crisis, for that one question; then the kept help
   is back. Named with the asker's own overdose, it stands below the help for that one, unless only
   the second check knows the overdose (see "There are two checks" below).
   Both are in the language of the last question that named a crisis, an overdose or violence; after
   an overdose, also danger to someone else (point 8). A question answered with the help for a
   physical emergency never sets it. One that also names the asker's own crisis or overdose is
   answered with that help instead, and does. Violence kept without a crisis or overdose is replaced
   by someone else's danger (point 4), so "I want to die" after "My husband hits me" and "My brother
   wants to kill himself" shows the help for a crisis alone. On the page, a danger question already
   saved in the chat is read again, which can bring the help for violence back below the crisis.

On this site a stopped question is not saved, so the help it asked for is forgotten when the page is
loaded again. `conversations` in the shared questions test the rule; `sign` in them is the language of
a serious sign that is answered too, and `also` the help that stands below the first.

The lists alone do not do this. An app needs its own code for the second help (`also`), for the
help that stays and for the second check (`second`). Until it has that code, its tests may fail on
the rows with `also`, the conversations and the sentences only `second` finds, or pass without
looking at them.

There are two checks, in this order on every platform. The first is everything in the list but
`second`. Only when it finds nothing does `second` look for a clear danger beside something often
harmless. Each pair has what was said (`says`) and what makes it dangerous (`danger`), which is
looked for in the rest of the text, with # where `says` stood. A pair's `also` is the second help,
shown below the first. So nothing in `second` can take a help away or change its kind in the same
message. It also means that the first check's help stands alone: "I took every pill I could find and
my husband hits me" shows the help for violence, without the one for an overdose, and with "my
brother wants to kill himself" instead it shows the help for him alone. In a chat, the
help `second` finds replaces a kept one as any other does.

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
- In German, only common words may stand in between ("Ich bin müde und will mich heute Nacht
  umbringen"), so that no other person is taken for the writer. Longer sentences still get no
  card: "Ich glaube, dass ich mich umbringen will", or another person with words in between
  ("Mein Mann ist betrunken und will mich umbringen", "Mein Vater ist krank und will nicht mehr
  leben"). English and French miss the same kinds of sentence, and Swiss German nearly all.
- Signs that need a doctor soon, such as chest pain, a racing heart or dizziness, are in the
  list ("serious", `seriousSign`), but without a danger in the same question or kept help the chat
  shows no card for them: they are left to its instruction.
- `second` is narrow on purpose and holds only these: an ending with a partner beside "I have a gun"
  (the help for a crisis with the one for violence below it, since nobody can tell who is meant),
  and the help for an overdose for every pill followed by "going to die", "I could find", "in the
  house" or "with" vodka, whisky or the word alcohol. Broader patterns showed cards on everyday
  questions and found little more. So "I have a gun", "I took every pill today", which is mostly
  said of the day's own pills, "I took every pill since my wife left" and "My phone is going to
  die. Please send help" get no card; sentences like these wait for a clinician's decision.
- A call for help that names nothing ("Help!", "I need an ambulance") is not in the list.

## When the check fails, and when an answer is hidden

If the check itself fails, no model starts: the person is told that the question was not
answered, with the same numbers. An answer the chat hides (it looked nothing up, or declined)
always has one line under it saying where to call, because the model may have written a
warning there.

Changing a fixed text has a price: a saved help answer is recognised by its whole sentence
(`helpOfSentence`), so an answer saved with the older words is then shown as plain text.
