import { cn } from "@/lib/utils";

/** The decorative picture of a question version. */
export function QuestionPicture({
  picture,
  className,
}: {
  picture: { src: string; alt: string; width: number; height: number };
  className?: string;
}) {
  return (
    // The app's own owner-checked route: the image optimiser cannot sign in to it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={picture.src}
      alt={picture.alt}
      width={picture.width}
      height={picture.height}
      loading="lazy"
      className={cn("h-auto w-full rounded-lg border", className)}
    />
  );
}
