import { ConsentCard } from "./consent-card";
import { PRIVACY_COPY } from "./privacy-copy";
import { type ScopeView, SOURCE_CHOICES } from "./privacy-view";

/**
 * Customize · Privacy (#145, docs/privacy-design.md 2.4): "Learning from your
 * data". Off by default, one card per use, and what withdrawing does and
 * does not undo.
 */
export const PrivacyScreen = ({
  mode,
  signedIn,
  views,
}: Readonly<{
  mode: "synthetic" | "personal";
  signedIn: boolean;
  views: readonly ScopeView[];
}>) => (
  <section aria-labelledby="learning-heading">
    <h2 id="learning-heading" className="text-lg">
      Learning from your data
    </h2>
    <p className="text-muted-foreground mt-1 max-w-2xl text-sm">
      TwinLLM can learn from your own data only with your consent, given here one use at a
      time: training models, building answer keys, or testing how well models answer.
      Every use is off until you turn it on. Removing names or dates doesn&apos;t replace
      consent. Synthetic data never needs it. {PRIVACY_COPY.noPersonalRunYet}
    </p>
    <p className="text-muted-foreground mt-2 max-w-2xl text-sm">
      Using TwinLLM yourself needs no consent: chatting, saving a twin note with{" "}
      <span className="font-mono">/compact</span>, and searching or exporting your
      threads.
    </p>
    {mode === "synthetic" ? (
      <p className="mt-4 text-sm">
        This install holds synthetic data only, so there&apos;s nothing to consent to.
      </p>
    ) : !signedIn ? (
      <p className="text-muted-foreground mt-4 text-sm">{PRIVACY_COPY.signIn}</p>
    ) : (
      <>
        <ul className="mt-4 flex flex-col gap-4">
          {views.map((view) => (
            <ConsentCard key={view.scope} view={view} choices={SOURCE_CHOICES} />
          ))}
        </ul>
        <div className="mt-6 max-w-2xl text-sm">
          <h3 className="font-medium">When you withdraw</h3>
          <p className="text-muted-foreground mt-1">
            From that moment, no new run uses your data for that purpose. Each run checks
            before it uses your data. Making a training set, an answer key or an
            evaluation checks again before its result can be used.
          </p>
          <h3 className="mt-3 font-medium">What withdrawing can&apos;t undo</h3>
          <p className="text-muted-foreground mt-1">
            A model already trained on your data can&apos;t unlearn it. Training sets,
            answer keys and scores made while your consent was on stay where they are
            until you delete them. Each one lists the consents it used (in its{" "}
            <span className="font-mono">learning_consents</span> field), so you can find
            them. When you gave and withdrew consent stays listed under Who read your
            data.
          </p>
        </div>
      </>
    )}
  </section>
);
