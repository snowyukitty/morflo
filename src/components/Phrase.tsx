import { Fragment } from "react";

import { phrases } from "../lib/phrases";

/** A sentence that breaks between phrases, never inside a word. */
export function Phrase({ children }: { children: string | undefined }) {
  return phrases(children ?? "").map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? <wbr /> : null}
      {part}
    </Fragment>
  ));
}
