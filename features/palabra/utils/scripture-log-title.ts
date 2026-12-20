import { PASSAGES } from "@/lib/seeds/content";
import { formatPassageRef } from "./passage-ref";
import { parseStudyPassageKey } from "./study-progress";

/** Human title for a scripture log: weekly plan passage or "Estudio · Efesios 2". */
export function scriptureLogTitle(passageKey: string): string {
  const study = parseStudyPassageKey(passageKey);
  if (study) return `Estudio · ${formatPassageRef({ bookKey: study.bookKey, chapter: study.chapter })}`;
  return PASSAGES.find((p) => p.key === passageKey)?.title || passageKey;
}
