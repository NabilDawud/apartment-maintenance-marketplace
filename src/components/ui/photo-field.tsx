"use client";

import { ImagePlus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { MAX_PHOTO_BYTES, PHOTO_EDGE } from "@/domain/photos";
import { useFormState } from "./action-form";
import { buttonClass } from "./button";
import { FieldError } from "./fields";

type Chosen = { id: string; file: File; url: string };

const jpegOf = (canvas: HTMLCanvasElement, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

/** Makes a photo small enough to send, which saves people's data. Null when this browser cannot open it. */
async function shrink(file: File): Promise<File | null> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, PHOTO_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    // JPEG has no transparent parts. Without this they would be black.
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.8, 0.6, 0.4]) {
      const picture = await jpegOf(canvas, quality);
      if (picture && picture.size <= MAX_PHOTO_BYTES) return new File([picture], "photo.jpg", { type: "image/jpeg" });
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** What the form sends: the photos below the button, and not what the person picked last. */
function put(input: HTMLInputElement, photos: Chosen[]) {
  const files = new DataTransfer();
  for (const { file } of photos) files.items.add(file);
  input.files = files.files;
}

/** Photos from the camera or the phone, with a small picture of each. Pressing the button again adds more. */
export function PhotoField({ name, label, hint, max, required }: { name: string; label: ReactNode; hint: ReactNode; max: number; required?: boolean }) {
  const t = useTranslations("ui");
  const errors = useTranslations("errors");
  const { state } = useFormState();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<Chosen[]>([]);
  const [isBusy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** How many times somebody chose photos that are not ready yet. */
  const busy = useRef(0);
  const queue = useRef(Promise.resolve());
  /** The form was sent while photos were still being prepared. It goes off when they are ready. */
  const isWaiting = useRef(false);
  const shown = useRef<Chosen[]>([]);

  const show = (next: Chosen[]) => {
    for (const { id: before, url } of shown.current) if (!next.some((photo) => photo.id === before)) URL.revokeObjectURL(url);
    shown.current = next;
    setPhotos(next);
    if (input.current) put(input.current, next);
  };

  const prepare = async (picked: File[]) => {
    const room = max - shown.current.length;
    let isFine = picked.length <= room;
    setProblem(isFine ? null : errors("TOO_MANY_PHOTOS", { detail: String(max) }));
    for (const file of picked.slice(0, room)) {
      const small = await shrink(file);
      if (small) show([...shown.current, { id: crypto.randomUUID(), file: small, url: URL.createObjectURL(small) }]);
      else setProblem(errors("PHOTO_UNREADABLE"));
      isFine &&= small !== null;
    }
    return isFine;
  };

  const add = (picked: File[]) => {
    // Until the new ones are ready, the form has the ones from before.
    show(shown.current);
    if (!picked.length) return;
    busy.current++;
    setBusy(true);
    // One after the other, also when somebody chooses again in the meantime.
    queue.current = queue.current.then(async () => {
      const isFine = await prepare(picked);
      if (--busy.current) return;
      setBusy(false);
      // With a photo missing, the person reads why and decides.
      if (isWaiting.current && isFine) input.current?.form?.requestSubmit();
      isWaiting.current = false;
    });
  };
  const addEarly = useEffectEvent(add);

  useEffect(() => {
    const form = input.current?.form;
    const onReset = () => {
      for (const { url } of shown.current) URL.revokeObjectURL(url);
      shown.current = [];
      setPhotos([]);
      setProblem(null);
    };
    const onSubmit = (event: SubmitEvent) => {
      if (!busy.current) return;
      event.preventDefault();
      event.stopPropagation();
      isWaiting.current = true;
    };
    // On a slow connection, somebody can choose photos before this page is ready to notice.
    if (input.current?.files?.length) addEarly([...input.current.files]);
    form?.addEventListener("reset", onReset);
    form?.addEventListener("submit", onSubmit, true);
    return () => {
      form?.removeEventListener("reset", onReset);
      form?.removeEventListener("submit", onSubmit, true);
      for (const { url } of shown.current) URL.revokeObjectURL(url);
    };
  }, []);

  const refused = state.status === "error" && state.field === name ? errors(state.code, { detail: state.detail ?? "" }) : null;
  const isFull = photos.length >= max;
  return (
    <div className="grid content-start gap-1">
      <p id={`${id}-label`} className="font-medium">
        {label} {!required && <span className="font-normal text-muted">({t("optional")})</span>}
      </p>
      <p id={`${id}-hint`} className="text-sm text-muted">
        {hint}
      </p>
      {photos.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-3">
          {photos.map((photo, index) => (
            <li key={photo.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- it is only in this browser yet */}
              <img src={photo.url} alt={t("photo", { number: index + 1 })} className="size-28 rounded-control border border-line object-cover" />
              <button
                type="button"
                aria-label={t("photoTakeOut", { number: index + 1 })}
                onClick={() => {
                  setProblem(null);
                  // At once, because the button to choose photos is hidden as long as there is no room.
                  flushSync(() => show(shown.current.filter(({ id: other }) => other !== photo.id)));
                  input.current?.focus();
                }}
                className="absolute end-0 top-0 grid size-11 place-items-center"
              >
                <span className="grid size-8 place-items-center rounded-control bg-ink text-white">
                  <X aria-hidden className="size-5" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={isFull ? "hidden" : "mt-1"}>
        {/* The label is the button. The field itself is there for the keyboard and for people who hear the page. */}
        <label className={buttonClass("secondary", "relative cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-plate")}>
          <ImagePlus aria-hidden className="size-5" />
          {t(isBusy ? "photosPreparing" : "photosAdd")}
          <input
            ref={input}
            type="file"
            name={name}
            multiple
            // Naming the kinds lets iPhones turn their own format into JPEG.
            accept="image/jpeg,image/png,image/webp"
            aria-describedby={`${id}-error ${id}-hint`}
            className="sr-only"
            onChange={(event) => add([...(event.target.files ?? [])])}
          />
        </label>
      </div>
      <span role="status" className="sr-only">
        {isBusy && t("photosPreparing")}
      </span>
      <FieldError id={id} error={problem ?? refused} />
    </div>
  );
}
