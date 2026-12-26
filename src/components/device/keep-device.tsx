"use client";

import { useEffect } from "react";
import { keepDevice, type Me } from "./device";

/** Runs once on every page load, see `keepDevice`. */
export function KeepDevice({ person, login, locale }: Me) {
  useEffect(() => {
    // Without a connection, the next page load tries again.
    keepDevice({ person, login, locale }).catch(() => {});
  }, [person, login, locale]);
  return null;
}
