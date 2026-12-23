"use client";

import { useEffect, useState } from "react";
import { formatLocalTimestamp } from "@/lib/time";

export function LocalTime({
  iso,
  mode = "datetime",
}: {
  iso: string;
  mode?: "datetime" | "date";
}) {
  const [text, setText] = useState("");

  useEffect(() => {
    setText(formatLocalTimestamp(iso, mode));
  }, [iso, mode]);

  return (
    <time dateTime={iso} suppressHydrationWarning>
      {text || iso}
    </time>
  );
}
