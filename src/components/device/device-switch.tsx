"use client";

import { BellRing, LoaderCircle, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { ErrorCode } from "@/domain/errors";
import { Button } from "../ui/button";
import { useToast } from "../ui/toast";
import { deviceState, turnOff, turnOn, type DeviceState, type Me } from "./device";

type Props = { publicKey: string; /** The address of the browser that the server has for this login. */ saved: string | null; me: Me };

/** Turns notifications on this device on and off. The browser only asks for permission after a press. */
export function DeviceSwitch({ publicKey, saved, me }: Props) {
  const t = useTranslations("device");
  const success = useTranslations("success");
  const errors = useTranslations("errors");
  const ui = useTranslations("ui");
  const toast = useToast();
  const [state, setState] = useState<DeviceState | null>(null);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<ErrorCode | null>(null);

  useEffect(() => {
    let isOpen = true;
    const check = async () => {
      const now = await deviceState(publicKey, saved).catch(() => "impossible" as const);
      if (isOpen) setState(now);
    };
    void check();
    // The person may come back from the settings of the browser.
    document.addEventListener("visibilitychange", check);
    return () => {
      isOpen = false;
      document.removeEventListener("visibilitychange", check);
    };
  }, [publicKey, saved]);

  async function press() {
    if (pending) return;
    setPending(true);
    setProblem(null);
    try {
      const result = state === "on" ? await turnOff() : await turnOn(publicKey, me);
      if (result?.status === "error") setProblem(result.code);
      if (result?.status === "success") {
        setState(state === "on" ? "off" : "on");
        if (result.code) toast(success(result.code));
      }
      if (!result && Notification.permission === "denied") setState("blocked");
    } catch {
      setProblem("FAILED");
    }
    setPending(false);
  }

  if (state === "blocked" || state === "impossible") return <p>{t(state)}</p>;
  return (
    <>
      {state === "on" && (
        <p className="mb-4 flex gap-3 font-medium">
          <BellRing aria-hidden className="mt-1 size-5 shrink-0 text-plate" />
          {t("on")}
        </p>
      )}
      <Button look="secondary" onClick={press} aria-disabled={pending || !state} className={pending ? "opacity-70" : ""}>
        {t(state === "on" ? "turnOff" : "turnOn")}
        {pending && (
          <>
            <LoaderCircle aria-hidden className="size-5 animate-spin" />
            <span className="sr-only">{ui("sending")}</span>
          </>
        )}
      </Button>
      {pending && state === "off" && <p className="mt-3 text-muted">{t("wait")}</p>}
      {problem && (
        <p role="alert" className="mt-4 flex gap-3 rounded-control bg-bad-wash px-4 py-3 text-bad-deep">
          <TriangleAlert aria-hidden className="mt-1 size-5 shrink-0" />
          {problem === "FAILED" ? t("failed") : errors(problem)}
        </p>
      )}
    </>
  );
}
