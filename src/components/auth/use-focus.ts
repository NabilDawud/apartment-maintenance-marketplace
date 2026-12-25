"use client";

import { useEffect, useState } from "react";

/** When one step takes the place of another, people who use a keyboard or a screen reader start at its heading. */
export function useFocusOnContent(step: unknown) {
  const [first] = useState(step);
  useEffect(() => {
    if (step !== first) document.getElementById("content")?.focus();
  }, [step, first]);
}
