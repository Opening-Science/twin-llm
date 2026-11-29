/**
 * Skeleton of a Docs page while it loads: the path line, the title, then
 * paragraphs and a code block in the same reading column, so the text does
 * not jump when it arrives.
 */
const Paragraph = ({ lines }: Readonly<{ lines: readonly string[] }>) => (
  <div className="flex max-w-prose flex-col gap-2.5 py-[5px]">
    {lines.map((width, index) => (
      <div key={index} className={`bg-muted h-4 ${width} animate-pulse rounded`} />
    ))}
  </div>
);

export default function DocsLoading() {
  return (
    <div className="page-reading page-stack" role="status" aria-busy="true">
      <span className="sr-only">Loading the docs</span>
      <div className="bg-muted h-4 w-48 animate-pulse rounded" />
      <div className="bg-muted h-[38px] w-72 max-w-full animate-pulse rounded" />
      <Paragraph lines={["w-full", "w-full", "w-full", "w-2/3"]} />
      <div className="bg-muted h-[54px] animate-pulse rounded-lg" />
      <Paragraph lines={["w-full", "w-5/6"]} />
      <Paragraph lines={["w-full", "w-full", "w-1/2"]} />
    </div>
  );
}
