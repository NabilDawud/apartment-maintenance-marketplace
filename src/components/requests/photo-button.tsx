"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { DialogBox } from "../ui/dialog-box";

type Props = { photo: { id: string; width: number; height: number }; name: string; open: string };

/** A small photo that opens large. The address checks every time who may see it, so no other server may keep a copy. */
export function PhotoButton({ photo: { id, width, height }, name, open }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [isOpen, setOpen] = useState(false);
  const src = `/api/photos/${id}`;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={open}
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
        className="block overflow-hidden rounded-control border border-line bg-white hover:border-ink"
      >
        <Image unoptimized src={src} width={width} height={height} alt="" className="aspect-square w-full object-cover" />
      </button>
      <DialogBox ref={dialog} title={name} wide onClose={() => setOpen(false)}>
        {isOpen && <Image unoptimized loading="eager" src={src} width={width} height={height} alt={name} className="mx-auto h-auto max-h-[calc(100dvh-9rem)] w-auto max-w-full rounded-control" />}
      </DialogBox>
    </>
  );
}
