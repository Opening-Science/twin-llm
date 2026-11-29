import Link from "next/link";

import { Button } from "@/infrastructure/ui-kit/button";
import { Field } from "@/infrastructure/ui-kit/field";

import { YOUR_TEN_DAYS_COPY } from "../twin-page-copy";
import {
  MAX_NIGHTS,
  RANGE_CHOICES,
  type NightSpan,
  type RangeChoice,
  rangeHref,
} from "./ten-days-range";

/**
 * Week · 10 days · Month · Custom. Each choice is a plain link, so the range
 * lives in the URL and needs no client state. Custom opens a small form of
 * two dates that submits back to the same page.
 */

const COPY = YOUR_TEN_DAYS_COPY;
const PATH = "/digital-twin/your-10-days";

const CustomForm = ({
  span,
  days,
}: Readonly<{ span: NightSpan; days: readonly string[] }>) => (
  <form action={PATH} method="get" className="ten-days-custom">
    <input type="hidden" name="range" value="custom" />
    <Field
      label={COPY.from}
      type="date"
      name="from"
      required
      min={span.first}
      max={span.last}
      defaultValue={days[0]}
    />
    <Field
      label={COPY.to}
      type="date"
      name="to"
      required
      min={span.first}
      max={span.last}
      defaultValue={days.at(-1)}
      hint={COPY.customNote(MAX_NIGHTS)}
    />
    <Button type="submit" className="justify-self-start sm:mt-5">
      {COPY.apply}
    </Button>
  </form>
);

export const TenDaysRangeControl = ({
  choice,
  span,
  days,
}: Readonly<{ choice: RangeChoice; span: NightSpan; days: readonly string[] }>) => (
  <div className="flex flex-col gap-3">
    <nav aria-label={COPY.rangeNav} className="segmented self-start">
      {RANGE_CHOICES.map((one) => (
        <Link
          key={one}
          href={rangeHref(PATH, one)}
          prefetch={false}
          aria-current={one === choice ? "page" : undefined}
          className="segmented-item"
        >
          {COPY.rangeChoices[one]}
        </Link>
      ))}
    </nav>
    {choice === "custom" ? <CustomForm span={span} days={days} /> : null}
  </div>
);
