/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2026 Alexandre GARCIN
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the
 * GNU General Public License as published by the Free Software Foundation, version 3.
 *
 * This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without
 * even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
 * General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License along with this program. If
 * not, see <https://www.gnu.org/licenses/>.
 */

import {
  translations,
  type Language
} from "../content";
import SectionHeading from "../components/SectionHeading";

function NotesPage({ language }: { readonly language: Language }) {
  const text = translations[language];

  return (
    <section id="notes" className="scroll-mt-24 py-[clamp(3.4rem,7vw,5rem)] max-[900px]:scroll-mt-4 max-[600px]:py-10">
      <SectionHeading title={text.notes[0]} description={text.notes[1]} />
      <div className="grid grid-cols-2 gap-4 max-[600px]:grid-cols-1">
        {text.notes[2].map(([heading, body]) => (
          <article className="rounded-[13px] border border-line bg-[linear-gradient(145deg,rgba(23,36,55,.9),rgba(17,28,44,.9))] p-[1.3rem] text-muted" key={heading}>
            <strong className="mb-[.4rem] block font-bold text-ink">{heading}</strong>
            <span>{body}</span>
          </article>
        ))}
      </div>
    </section>
  );
}

export default NotesPage;
