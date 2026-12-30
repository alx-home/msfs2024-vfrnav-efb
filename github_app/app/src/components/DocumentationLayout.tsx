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

const MIN_CONTENT_HEIGHT = 160;

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { isPlainLeftClick } from "../navigation";

const DOCUMENTATION_HEIGHT_PROPERTY = "--documentation-height";

function updateDocumentationHeight(article: HTMLElement, container: HTMLElement, footer: HTMLElement, section: Element) {
  if (window.matchMedia("(width < 900px)").matches) {
    container.style.removeProperty(DOCUMENTATION_HEIGHT_PROPERTY);
    return;
  }
  const top = article.getBoundingClientRect().top + window.scrollY;
  const bottomSpace = footer.getBoundingClientRect().height + Number.parseFloat(getComputedStyle(section).paddingBottom);
  const height = `${Math.max(MIN_CONTENT_HEIGHT, window.innerHeight - top - bottomSpace)}px`;
  if (container.style.getPropertyValue(DOCUMENTATION_HEIGHT_PROPERTY) !== height) {
    container.style.setProperty(DOCUMENTATION_HEIGHT_PROPERTY, height);
  }
}

function scrollSelectedTopic(list: HTMLElement | null) {
  const selected = list?.querySelector<HTMLElement>('[aria-current="page"]');
  if (!list || !selected) {
    return;
  }
  if (selected.offsetTop < list.scrollTop) {
    list.scrollTop = selected.offsetTop;
  } else if (selected.offsetTop + selected.offsetHeight > list.scrollTop + list.clientHeight) {
    list.scrollTop = selected.offsetTop + selected.offsetHeight - list.clientHeight;
  }
}

function syncDocumentationLayout(article: HTMLElement | null, container: HTMLElement | null, list: HTMLElement | null) {
  if (!article || !container) { throw new Error("The documentation layout elements were not found."); }
  const navigation = document.getElementById("site-navigation");
  const footer = document.querySelector("footer");
  const section = article.closest("section");
  if (!navigation || !footer || !section) { throw new Error("The documentation layout elements were not found."); }
  const updateHeight = () => updateDocumentationHeight(article, container, footer, section);
  updateHeight();
  scrollSelectedTopic(list);
  const observer = new ResizeObserver(updateHeight);
  observer.observe(navigation);
  observer.observe(footer);
  const heading = article.parentElement?.previousElementSibling;
  if (heading) { observer.observe(heading); }
  window.addEventListener("resize", updateHeight);
  window.addEventListener("scroll", updateHeight, { passive: true });
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", updateHeight);
    window.removeEventListener("scroll", updateHeight);
  };
}

export default function DocumentationLayout({
  topics,
  selectedId,
  label,
  onSelectTopic,
  children
}: {
  readonly topics: ReadonlyArray<{ id: string; label: string }>;
  readonly selectedId: string;
  readonly label: string;
  readonly onSelectTopic: (topic: string) => void;
  readonly children: ReactNode;
}) {
  const content = useRef<HTMLElement>(null);
  const layout = useRef<HTMLDivElement>(null);
  const topicList = useRef<HTMLElement>(null);

  useLayoutEffect(() => syncDocumentationLayout(content.current, layout.current, topicList.current), [selectedId, label]);

  return (
    <div ref={layout} className="documentation-layout grid scroll-mt-24 grid-cols-[minmax(210px,270px)_minmax(0,1fr)] items-start gap-[clamp(1rem,3vw,2rem)] max-[900px]:scroll-mt-4 max-[900px]:grid-cols-1 [&>*]:min-w-0">
      <nav ref={topicList} className="documentation-topics sticky top-[calc(var(--navigation-height,0px)_+_1rem)] flex max-h-[var(--documentation-height)] flex-col items-stretch gap-[.4rem] overflow-y-auto overscroll-contain text-[.88rem] [scrollbar-gutter:stable] max-[900px]:hidden" aria-label={label}>
        {topics.map(topic => (
          <a
            className="flex min-h-12 shrink-0 items-center rounded-[9px] border border-line bg-surface px-4 py-[.8rem] text-muted no-underline hover:text-ink aria-[current=page]:border-accent aria-[current=page]:bg-accent/10 aria-[current=page]:font-bold aria-[current=page]:text-accent"
            href={`#${topic.id}`}
            key={topic.id}
            aria-current={selectedId === topic.id ? "page" : undefined}
            onClick={event => {
              if (!isPlainLeftClick(event)) { return; }
              event.preventDefault();
              onSelectTopic(topic.id);
            }}
          >
            {topic.label}
          </a>
        ))}
      </nav>
      <label className="documentation-picker hidden gap-2 text-muted max-[900px]:grid">
        <span>{label}</span>
        <select
          className="min-h-11 w-full min-w-0 rounded-lg border border-line bg-surface px-[.65rem] py-2 text-base text-ink"
          value={selectedId}
          onChange={event => {
            const topic = topics.find(item => item.id === event.currentTarget.value);
            if (!topic) { throw new Error(`Unknown documentation topic: ${event.currentTarget.value}`); }
            onSelectTopic(topic.id);
          }}
        >
          {topics.map(topic => <option value={topic.id} key={topic.id}>{topic.label}</option>)}
        </select>
      </label>
      <article key={selectedId} ref={content} className="documentation-article max-h-[var(--documentation-height)] min-w-0 overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface p-[clamp(1.25rem,3vw,2.5rem)] text-base leading-8 text-muted [scrollbar-gutter:stable] max-[900px]:max-h-none max-[900px]:overflow-visible max-[900px]:overscroll-auto max-[900px]:[scrollbar-gutter:auto] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&_h3]:mb-6 [&_h3]:text-[clamp(1.35rem,3vw,1.8rem)] [&_h3]:leading-[1.3] [&_h3]:font-bold [&_h3]:text-ink [&>p]:mb-6 [&>:last-child]:mb-0" id={selectedId} tabIndex={-1}>
        {children}
      </article>
    </div>
  );
}
