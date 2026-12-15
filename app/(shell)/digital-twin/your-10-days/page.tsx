import { permanentRedirect } from "next/navigation";

import { legacyTenDaysHref } from "@/features/digital-twin/day/time-selection";

type Param = string | string[] | undefined;

/** Your 10-Days is a range in Your Day now (#866); old links keep their nights. */
export default async function YourTenDaysRedirect({
  searchParams,
}: Readonly<{
  searchParams: Promise<
    Readonly<{ range?: Param; from?: Param; to?: Param; day?: Param }>
  >;
}>) {
  permanentRedirect(legacyTenDaysHref(await searchParams));
}
