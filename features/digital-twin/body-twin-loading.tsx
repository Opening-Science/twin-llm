import { BODY_TWIN_LOADING } from "./body-twin-copy";

export function BodyViewportLoading({ label }: Readonly<{ label: string }>) {
  return (
    <div role="status" className="twin-view-grid">
      <div
        aria-hidden="true"
        className="bg-muted h-8 rounded-md motion-safe:animate-pulse lg:col-span-2"
      />
      <div className="twin-viewport-size bg-muted text-muted-foreground grid place-items-center rounded-xl p-4 text-center text-sm">
        {label}
      </div>
      <div
        aria-hidden="true"
        className="twin-viewport-ghost twin-viewport-size bg-muted hidden rounded-xl motion-safe:animate-pulse lg:block"
      />
    </div>
  );
}

export function BodyTwinLoading() {
  return (
    <div>
      <div aria-hidden="true" className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="bg-muted h-14 rounded-md motion-safe:animate-pulse" />
        <div className="bg-muted h-14 rounded-md motion-safe:animate-pulse" />
      </div>
      <div
        aria-hidden="true"
        className="bg-muted mt-2 h-4 w-64 max-w-full rounded motion-safe:animate-pulse"
      />
      <BodyViewportLoading label={BODY_TWIN_LOADING} />
    </div>
  );
}
