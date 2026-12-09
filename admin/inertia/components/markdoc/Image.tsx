// Markdown places an image inside a paragraph, so this renders spans styled as
// blocks: a <figure>/<div> there is invalid HTML and breaks React hydration.
export function Image({ src, alt, title }: { src: string; alt?: string; title?: string }) {
  return (
    <span className="my-8 block">
      <span className="block overflow-hidden rounded-lg border border-border-subtle shadow-md">
        <img src={src} alt={alt || ''} title={title} className="h-auto w-full" loading="lazy" />
      </span>
      {alt && <span className="mt-3 block text-center text-sm italic text-text-muted">{alt}</span>}
    </span>
  )
}
