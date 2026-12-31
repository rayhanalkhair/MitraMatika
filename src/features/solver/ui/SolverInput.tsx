"use client";

import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type SubmitEvent,
} from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Camera, ImageUp, Keyboard, Sparkles } from "lucide-react";
import { HintTip } from "@/components/ui/hint-tip";
import { putFile } from "@/features/materials/ui/put-file";
import {
  card,
  noticeClass,
  primaryButton,
  secondaryButton,
} from "@/features/materials/ui/styles";
import { cn } from "@/lib/utils";
import {
  finalizePhotoAction,
  solveTextAction,
  startPhotoAction,
} from "../actions/solver";
import {
  MAX_PROBLEM_CHARS,
  SOLVER_PHOTO_ACCEPT,
  USER_DAILY_SOLVES,
  type SolverPhotoMime,
} from "../schema/solver";
import { USER_DAILY_VISION_READS } from "@/features/materials/ui/vision-cap";
import { useSolverErrorText } from "./error-text";
import { shrinkPhoto } from "./shrink-photo";

type Tab = "text" | "photo";
type PhotoKind = "photo" | "file";
type Notice = { kind: "status" | "alert"; text: string } | null;

const isPhotoMime = (type: string): type is SolverPhotoMime =>
  type === "image/png" || type === "image/jpeg";

const allowed = (file: File) =>
  isPhotoMime(file.type) &&
  SOLVER_PHOTO_ACCEPT.split(",").some((end) => file.name.toLowerCase().endsWith(end));

const TOUCH = "(pointer: coarse)";

// A phone or tablet, where the camera is a choice of its own.
function useTouchDevice(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(TOUCH);
      query.addEventListener("change", onChange);
      return () => {
        query.removeEventListener("change", onChange);
      };
    },
    () => window.matchMedia(TOUCH).matches,
    () => false,
  );
}

/**
 * The problem, typed plainly or as a photo. A typed problem is solved at once; a photo goes
 * straight to storage with a signed PUT and is then read by the vision model. Both take the
 * teacher to the session page.
 */
export function SolverInput({
  solvesLeft,
  visionLeft,
}: {
  solvesLeft: number;
  /** Vision reads left today, OCR pages and photo reads together (R28). */
  visionLeft: number;
}) {
  const t = useTranslations("solve.input");
  const tSolve = useTranslations("solve");
  const errorText = useSolverErrorText();
  const router = useRouter();
  const id = useId();
  const touch = useTouchDevice();
  const [tab, setTab] = useState<Tab>("text");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [photo, setPhoto] = useState<{
    file: File;
    kind: PhotoKind;
    url: string;
  } | null>(null);
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({
    text: null,
    photo: null,
  });
  const noneLeft = solvesLeft <= 0;
  const noVisionLeft = visionLeft <= 0;

  function choose(next: Tab, focus = false) {
    setTab(next);
    setNotice(null);
    if (focus) tabRefs.current[next]?.focus();
  }

  async function solveText(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (text.trim() === "") {
      setNotice({ kind: "alert", text: errorText("empty") });
      return;
    }
    setBusy(true);
    setNotice({ kind: "status", text: t("sending") });
    try {
      const result = await solveTextAction({ text });
      if (!result.ok) {
        setNotice({ kind: "alert", text: errorText(result.error) });
        return;
      }
      router.push(`/solve/${result.sessionId}`);
    } catch {
      setNotice({ kind: "alert", text: errorText("generic") });
    } finally {
      setBusy(false);
    }
  }

  function pick(kind: PhotoKind, files: FileList | null | undefined) {
    const file = files?.[0];
    if (!file || busy) return;
    if (!allowed(file)) {
      setPhoto(null);
      setNotice({ kind: "alert", text: errorText("type") });
      return;
    }
    setNotice(null);
    setPhoto({ file, kind, url: URL.createObjectURL(file) });
  }

  const url = photo?.url;
  useEffect(() => {
    if (!url) return;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [url]);

  const paste = useEffectEvent((event: ClipboardEvent) => {
    const files = event.clipboardData?.files;
    if (!files?.length) return;
    event.preventDefault();
    pick("file", files);
  });
  useEffect(() => {
    if (tab !== "photo") return;
    const onPaste = (event: ClipboardEvent) => {
      paste(event);
    };
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("paste", onPaste);
    };
  }, [tab]);

  async function sendPhoto() {
    if (!photo) return;
    setBusy(true);
    setNotice({ kind: "status", text: t("preparing") });
    try {
      const file = await shrinkPhoto(photo.file);
      if (!file || !isPhotoMime(file.type)) {
        setNotice({ kind: "alert", text: errorText("size") });
        return;
      }
      const started = await startPhotoAction({
        kind: photo.kind,
        mime: file.type,
        size: file.size,
      });
      if (!started.ok) {
        setNotice({ kind: "alert", text: errorText(started.error) });
        return;
      }
      let shown = -1;
      const sent = await putFile(started.uploadUrl, file, file.type, (percent) => {
        // Announce in steps of 10 %, not every progress event.
        const step = Math.floor(percent / 10) * 10;
        if (step !== shown) {
          shown = step;
          setNotice({ kind: "status", text: t("uploading", { percent: step }) });
        }
      });
      if (!sent) {
        setNotice({ kind: "alert", text: errorText("upload") });
        return;
      }
      setNotice({ kind: "status", text: t("checking") });
      const finalized = await finalizePhotoAction({ sessionId: started.sessionId });
      if (!finalized.ok) {
        setNotice({ kind: "alert", text: errorText(finalized.error) });
        return;
      }
      router.push(`/solve/${started.sessionId}`);
    } catch {
      setNotice({ kind: "alert", text: errorText("generic") });
    } finally {
      setBusy(false);
    }
  }

  const tabClass = (active: boolean) =>
    cn(
      "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md px-3 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
      active
        ? "bg-card text-primary shadow-card"
        : "text-muted-foreground hover:text-foreground",
    );

  const fileButton = (
    kind: PhotoKind,
    label: string,
    Icon: typeof Camera,
    capture?: "environment",
  ) => (
    <label
      className={cn(
        secondaryButton,
        "cursor-pointer focus-within:ring-2 focus-within:ring-ring",
      )}
    >
      <Icon aria-hidden="true" className="size-4" />
      {label}
      <input
        type="file"
        accept={SOLVER_PHOTO_ACCEPT}
        capture={capture}
        className="sr-only"
        disabled={busy}
        onChange={(event) => {
          pick(kind, event.target.files);
          // The same file may be chosen again.
          event.target.value = "";
        }}
      />
    </label>
  );

  return (
    <section aria-labelledby={`${id}-heading`} className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <h2 id={`${id}-heading`} className="font-heading text-lg font-bold">
            {t("heading")}
          </h2>
          <HintTip label={tSolve("how.heading")}>
            <ol className="list-decimal space-y-2 ps-4">
              <li>{tSolve("how.input")}</li>
              <li>{tSolve("how.confirm")}</li>
              <li>{tSolve("how.verify")}</li>
              <li>{tSolve("how.another")}</li>
            </ol>
          </HintTip>
        </div>
        <p className="text-sm text-muted-foreground">
          {tSolve("left", { left: solvesLeft, limit: USER_DAILY_SOLVES })}
        </p>
      </div>
      <div
        role="tablist"
        aria-label={t("tabsLabel")}
        className="flex gap-1 rounded-lg bg-muted p-1"
      >
        {(["text", "photo"] as const).map((value) => (
          <button
            key={value}
            ref={(element) => {
              tabRefs.current[value] = element;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${value}`}
            aria-selected={tab === value}
            aria-controls={`${id}-panel-${value}`}
            tabIndex={tab === value ? 0 : -1}
            onClick={() => {
              choose(value);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                event.preventDefault();
                choose(value === "text" ? "photo" : "text", true);
              }
            }}
            className={tabClass(tab === value)}
          >
            {value === "text" ? (
              <Keyboard aria-hidden="true" className="size-4" />
            ) : (
              <Camera aria-hidden="true" className="size-4" />
            )}
            {value === "text" ? t("typeTab") : t("photoTab")}
          </button>
        ))}
      </div>

      {tab === "text" ? (
        <form
          id={`${id}-panel-text`}
          role="tabpanel"
          aria-labelledby={`${id}-tab-text`}
          onSubmit={(event) => void solveText(event)}
          className="flex min-w-0 flex-col gap-3"
        >
          <label htmlFor={`${id}-text`} className="text-sm font-semibold">
            {t("textLabel")}
          </label>
          {/* The counter has its own line inside the box, so it never covers the text. */}
          <div className="rounded-lg border border-input bg-card focus-within:ring-2 focus-within:ring-ring">
            <textarea
              id={`${id}-text`}
              value={text}
              maxLength={MAX_PROBLEM_CHARS}
              rows={8}
              placeholder={t("placeholder")}
              aria-describedby={`${id}-count`}
              onChange={(event) => {
                setText(event.target.value);
              }}
              className="block min-h-44 w-full min-w-0 resize-y rounded-t-lg bg-transparent px-3 py-2 text-base leading-relaxed text-foreground outline-none"
            />
            <p
              id={`${id}-count`}
              className="px-3 pb-2 text-right text-xs text-muted-foreground"
            >
              {t("count", { count: text.length, max: MAX_PROBLEM_CHARS })}
            </p>
          </div>
          <button
            type="submit"
            disabled={busy || noneLeft}
            aria-busy={busy}
            className={cn(primaryButton, "sm:self-end")}
          >
            <Sparkles aria-hidden="true" className="size-4" />
            {t("submit")}
          </button>
        </form>
      ) : (
        <div
          id={`${id}-panel-photo`}
          role="tabpanel"
          aria-labelledby={`${id}-tab-photo`}
          className="flex min-w-0 flex-col gap-3"
        >
          <p className="text-sm text-muted-foreground">{t("photoHint")}</p>
          <div
            data-testid="photo-drop"
            onDragOver={(event) => {
              event.preventDefault();
            }}
            onDrop={(event) => {
              event.preventDefault();
              pick("file", event.dataTransfer.files);
            }}
            className="flex min-w-0 flex-col items-center gap-3 rounded-lg border border-dashed bg-muted/50 p-4 text-center"
          >
            {photo && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element -- a local preview */}
                <img
                  src={photo.url}
                  alt={t("photoPreview")}
                  className="max-h-64 max-w-full rounded-lg border bg-card object-contain"
                />
                <p className="max-w-full text-sm break-words">
                  {t("chosen", { name: photo.file.name })}
                </p>
              </>
            )}
            {touch ? (
              <div className="flex w-full flex-col justify-center gap-2 sm:flex-row">
                {fileButton("photo", t("camera"), Camera, "environment")}
                {fileButton("file", t("gallery"), ImageUp)}
              </div>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">{t("drop")}</p>
                {fileButton("file", t("pick"), ImageUp)}
              </>
            )}
          </div>
          <p className="text-sm text-muted-foreground">{t("privacy")}</p>
          <p className="text-sm font-semibold">
            {t("visionLeft", { left: visionLeft, cap: USER_DAILY_VISION_READS })}
          </p>
          {noVisionLeft && !noneLeft && (
            <p className={noticeClass("alert")}>{errorText("visionLimit")}</p>
          )}
          <button
            type="button"
            disabled={busy || photo === null || noneLeft || noVisionLeft}
            aria-busy={busy}
            onClick={() => void sendPhoto()}
            className={cn(primaryButton, "sm:self-end")}
          >
            <Sparkles aria-hidden="true" className="size-4" />
            {t("sendPhoto")}
          </button>
        </div>
      )}

      {noneLeft && <p className={noticeClass("alert")}>{errorText("limit")}</p>}
      <p
        role={notice?.kind === "alert" ? "alert" : "status"}
        className={notice ? noticeClass(notice.kind) : "sr-only"}
      >
        {notice?.text}
      </p>
    </section>
  );
}
