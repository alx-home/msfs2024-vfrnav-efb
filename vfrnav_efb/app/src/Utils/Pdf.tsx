/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2024 Alexandre GARCIN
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

import { createRef, JSX, MouseEvent, PointerEvent, PropsWithChildren, RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button, Scroll } from "@alx-home/Utils";
import { PanZoomGesture, GestureView } from "./PanZoomGesture";
import { listenPointerGesture } from "@alx-home/Events";
import { useTranslation } from "@shared/i18n/I18nContext";

import '@alx-home/pdfjs-dist/web/pdf_viewer.css';

import prevImage from "@alx-home/images/prev.svg";
import nextImage from "@alx-home/images/next.svg";
import zoomInImg from '@alx-home/images/zoom-in.svg';
import zoomOutImg from '@alx-home/images/zoom-out.svg';

import { PDFDocumentProxy, RenderTask } from "@alx-home/pdfjs-dist";
import { useEvent } from "react-use-event-hook";
const PDF_RENDER_DELAY_MS = 500;
const INITIAL_ZOOM = 1.5;
const ZOOM_WHEEL_DIVISOR = 500;
const WHEEL_SCROLL_DIVISOR = 3;


type PDFJs = typeof import("@alx-home/pdfjs-dist/types/src/pdf");

const getDocument = (async () => {
  if (__MSFS_EMBEDED__) {
    const pdfjs = await import('@alx-home/pdfjs-dist');
    return pdfjs.getDocument;
  } else {
    const pdfjs = await import('pdfjs-dist') as unknown as PDFJs;
    return pdfjs.getDocument;
  }
})();

type Refs = { canvas: RefObject<HTMLCanvasElement | null>, text: RefObject<HTMLDivElement | null>, container: RefObject<HTMLDivElement | null> };

const usePdf = (src: Uint8Array, id: string) => {
  const [canvas, setCanvas] = useState<JSX.Element[]>([]);
  const timeouts = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [renderers, setRenderers] = useState<((_scale: number) => Promise<void>)[]>([]);
  const [ref, setRef] = useState<(Refs & { renderIndex: number })[]>([]);
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const tasks = useRef<(RenderTask | undefined)[]>([]);

  useEffect(() => {
    if (pdfRef.current) {
      pdfRef.current.destroy();
    }

    pdfRef.current = null;
    void getDocument.then(loadDocument =>
      loadDocument({
        ...(src instanceof Uint8Array ? { data: new Uint8Array(src) } : { url: src }),
        stopAtErrors: true,
        useSystemFonts: true, disableFontFace: false
      }).promise.then(pdf => {
        if (pdfRef.current === null) {
          pdfRef.current = pdf;

          const refs = Array.from({ length: pdf.numPages }, () => ({ canvas: createRef<HTMLCanvasElement>(), text: createRef<HTMLDivElement>(), container: createRef<HTMLDivElement>(), renderIndex: 0 }));

          timeouts.current = Array.from({ length: pdf.numPages });
          tasks.current = Array.from({ length: pdf.numPages }, () => undefined);

          setRef(refs);
          setRenderers(Array.from({ length: pdf.numPages }, () => (() => Promise.resolve())));
          setCanvas(Array.from({ length: pdf.numPages }, (_v, index) => {
            const { canvas: canvasRef, container } = refs[index];

            return <div ref={container} key={"pdf-" + id} className="relative pdfViewer overflow-hidden">
              <canvas ref={canvasRef} className="select-none" />
              {/* <div className="absolute left-0 right-0 bottom-0 top-0 overflow-hidden"> */}
              {/* <div ref={text} className="textLayer"></div> */}
              {/* </div> */}
            </div>
          }
          ));
        }
      })).catch(() => undefined);
  }, [src, id]);


  useEffect(() => {
    const pdf = pdfRef.current;
    if (pdf) {
      const getPage = (pageNumber: number): Promise<(_scale: number) => Promise<void>> => {
        return pdf.getPage(pageNumber + 1).then(page => {
          const promise = { ref: Promise.resolve() };
          return (scale: number) => {
            ref[pageNumber].renderIndex += 1;
            const renderIndex = ref[pageNumber].renderIndex;

            promise.ref = promise.ref.catch(() => { }).then(() => {
              const render = new Promise<void>((resolve, reject) => {
                if (pdfRef.current === pdf && renderIndex === ref[pageNumber].renderIndex) {
                  const renderCanvas = document.createElement("canvas");
                  const displayedCanvas = ref[pageNumber].canvas.current!;
                  const container = ref[pageNumber].container.current!;

                  const viewport = page.getViewport({ scale });

                  const renderCtx = renderCanvas.getContext('2d')!;

                  const outputScale = window.devicePixelRatio || 1;
                  renderCanvas.width = Math.floor(viewport.width * outputScale);
                  renderCanvas.height = Math.floor(viewport.height * outputScale);

                  const scaleX = renderCanvas.width / displayedCanvas.width;
                  const scaleY = renderCanvas.height / displayedCanvas.height;
                  displayedCanvas.style.transform = `scale(${scaleX}, ${scaleY})`
                    + ` translate(${(renderCanvas.width - displayedCanvas.width) / (2 * scaleX)}px, ${(renderCanvas.height - displayedCanvas.height) / (2 * scaleY)}px)`;

                  container.style.width = renderCanvas.width + 'px';
                  container.style.height = renderCanvas.height + 'px';
                  resolve();

                  const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;

                  const renderContext = {
                    canvasContext: renderCtx,
                    transform,
                    viewport
                  };

                  timeouts.current[pageNumber] = setTimeout(() => {
                    if (pdfRef.current === pdf && renderIndex === ref[pageNumber].renderIndex) {
                      const task = page.render(renderContext);
                      try {
                        tasks.current[pageNumber]?.cancel();
                      }
                      // eslint-disable-next-line no-empty
                      catch { }

                      tasks.current[pageNumber] = task;
                      task.promise.then(() => {
                        if (pdfRef.current === pdf && renderIndex === ref[pageNumber].renderIndex) {
                          console.assert(tasks.current[pageNumber] === task);
                          tasks.current[pageNumber] = undefined;

                          displayedCanvas.width = renderCanvas.width;
                          displayedCanvas.height = renderCanvas.height;
                          displayedCanvas.style.transform = "";

                          const displayCtx = displayedCanvas.getContext('2d')!;
                          displayCtx.drawImage(renderCanvas, 0, 0);
                          // const textContent = await page.getTextContent();
                          // const textLayer = new TextLayer({
                          //    textContentSource: textContent,
                          //    container: ref[pageNumber].ref[1].current!,
                          //    viewport: viewport
                          // });

                          // textLayer.render();
                        }
                      });
                    }
                  }, PDF_RENDER_DELAY_MS);
                } else if (pdfRef.current === pdf) {
                  reject(new Error(`pdf rendering (1) aborted ${renderIndex}/${ref[pageNumber].renderIndex}`));
                } else {
                  reject(new Error("pdf closed"));
                }
              });

              return render;
            });

            return promise.ref;
          };
        });
      }

      Promise.all(Array.from({ length: pdf.numPages }, (_value, index) => getPage(index))).then(pageRenderers => setRenderers(pageRenderers)).catch(() => undefined);
    }
  }, [ref]);

  return { pages: canvas, renderers };
};

const Page = ({ hidden, children, renderer }: PropsWithChildren<{
  hidden: boolean,
  renderer: (_scale: number) => Promise<void>
}>) => {
  const { t } = useTranslation();
  const gesture = useRef(new PanZoomGesture());
  const gestureView = useRef<GestureView | undefined>(undefined);
  const ref = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(INITIAL_ZOOM);
  const zoomRef = useRef(zoom);
  const oldZoom = useRef(0);
  const oldClient = useRef<{ width: number, height: number } | undefined>(undefined);
  const unsubscribe = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    renderer(zoom).then(() => {
      if (!ref.current || zoomRef.current !== zoom) { return; }
      if (oldZoom.current !== zoom) {
        const delta = oldZoom.current > 0 ? zoom / oldZoom.current - 1 : 0;
        const client = oldClient.current ?? { width: ref.current!.clientWidth, height: ref.current!.clientHeight };
        const view = gestureView.current?.zoom === zoom ? gestureView.current : undefined;

        ref.current.scroll({
          left: view?.left ?? ref.current!.scrollLeft + delta * (ref.current!.scrollLeft + client.width / 2),
          top: view?.top ?? ref.current!.scrollTop + delta * (ref.current!.scrollTop + client.height / 2),
        });

        oldClient.current = { width: ref.current!.clientWidth, height: ref.current!.clientHeight };
        oldZoom.current = zoom;
      }
    }).catch(() => { });
  }, [renderer, zoom]);

  const stopGesture = useEvent(() => {
    unsubscribe.current?.();
    unsubscribe.current = undefined;

    gesture.current.cancel();
    gestureView.current = undefined;
  });

  const currentView = useEvent((element: HTMLDivElement): GestureView => {
    if (oldZoom.current !== zoomRef.current && gestureView.current?.zoom === zoomRef.current) {
      return gestureView.current;
    }
    return { left: element.scrollLeft, top: element.scrollTop, zoom: zoomRef.current };
  });

  const onMove = useEvent((event: globalThis.PointerEvent) => {
    if (hidden) {
      stopGesture();
      return;
    }

    if (!ref.current) {
      return;
    }

    const bounds = ref.current.getBoundingClientRect();
    const view = gesture.current.move(event.pointerId, {
      x: event.clientX - bounds.left, y: event.clientY - bounds.top
    });

    if (!view) {
      return;
    }

    gestureView.current = view;
    zoomRef.current = view.zoom;
    setZoom(view.zoom);
    ref.current.scroll({ left: view.left, top: view.top });
  });

  const onRelease = useEvent((event: globalThis.PointerEvent) => {
    if (event.type === 'pointercancel') {
      gesture.current.cancel(event.pointerId);
    } else if (ref.current) {
      onMove(event);
      gesture.current.end(event.pointerId, currentView(ref.current));
    }

    if (!gesture.current.active) {
      unsubscribe.current?.();
      unsubscribe.current = undefined;
    }
  });

  const onPointerDown = useEvent((event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !ref.current || hidden) {
      return;
    }

    const bounds = ref.current.getBoundingClientRect();
    gesture.current.start(event.pointerId, { x: event.clientX - bounds.left, y: event.clientY - bounds.top }, currentView(ref.current));

    unsubscribe.current ??= listenPointerGesture(onMove, onRelease);
  });

  const onRef = useEvent((element: HTMLDivElement | null) => {
    if (!element) {
      stopGesture();
    }
  });

  const onWheel = useEvent((e: WheelEvent) => {
    gestureView.current = undefined;

    if (e.altKey || e.shiftKey) {
      const delta = -e.deltaY / ZOOM_WHEEL_DIVISOR;
      zoomRef.current = Math.max(1, zoomRef.current + delta);
      setZoom(zoomRef.current);
      e.preventDefault();
    } else if (e.ctrlKey) {
      ref.current!.scrollBy({
        left: e.deltaY / WHEEL_SCROLL_DIVISOR
      });
      e.preventDefault();
    }
  });

  const zoomIn = useEvent((e: MouseEvent<HTMLButtonElement>) => {
    gestureView.current = undefined;
    e.currentTarget.blur();
    zoomRef.current += 1;
    setZoom(zoomRef.current);
  });

  const zoomOut = useEvent((e: MouseEvent<HTMLButtonElement>) => {
    gestureView.current = undefined;
    e.currentTarget.blur();
    zoomRef.current = Math.max(1, zoomRef.current - 1);
    setZoom(zoomRef.current);
  });

  return <div ref={onRef} className="flex flex-row grow justify-center overflow-hidden">
    <div className={"absolute flex flex-col transition-all right-0 top-0 mt-[40px] mr-3 z-10 p-2 opacity-40 w-12 hocus-within:w-20 hocus-within:h-auto hocus-within:opacity-100 cursor-pointer"
      + (hidden ? ' hidden' : '')
    }>
      <button className="group transition-all right-0 top-0 mr-3 z-10 w-full cursor-pointer bg-transparent"
        onClick={zoomIn}
      >
        <img src={zoomInImg} alt={t('common.pdf.zoomIn')} className="w-full opacity-20 group-hocus:opacity-100 invert transition"></img>
      </button>
      <button className="group transition-all right-0 top-0 mr-3 mt-1 z-10 w-full cursor-pointer bg-transparent"
        onClick={zoomOut}
      >
        <img src={zoomOutImg} alt={t('common.pdf.zoomOut')} className="w-full invert opacity-20 group-hocus:opacity-100 transition"></img>
      </button>
    </div>
    <Scroll hidden={hidden} ref={ref} onWheel={onWheel} >
      <div onPointerDown={onPointerDown} style={{ touchAction: 'none' }}
        className="flex flex-row grow justify-center overflow-visible">
        {children}
      </div>
    </Scroll>
  </div>;
};

export const Pdf = ({ src, alt, id, className }: {
  src: Uint8Array,
  id: string,
  alt: string,
  className: string
}) => {
  const { t } = useTranslation();
  const [currentPage, setCurrentPage] = useState(0);
  const { pages, renderers } = usePdf(src, id);

  const childs = useMemo(() => pages.map((canvas, index) =>
    <Page key={`scroll-${alt}@${index}`} hidden={currentPage !== index} renderer={renderers[index]}>
      {canvas}
    </Page>
  ), [currentPage, pages, renderers, alt]);
  const numPages = useMemo(() => pages.length, [pages]);

  const prevDisabled = useMemo(() => currentPage === 0, [currentPage]);
  const nextDisabled = useMemo(() => currentPage === Math.max(0, numPages - 1), [currentPage, numPages]);

  const next = useCallback(() => setCurrentPage(page => {
    if (numPages) {
      return Math.min(numPages - 1, page + 1);
    }
    return 0;
  }), [numPages]);
  const prev = useCallback(() => setCurrentPage(page => Math.max(0, page - 1)), []);

  return <div className={"relative flex flex-col grow justify-start max-h-full max-w-full " + className}>
    <div className="flex flex-row justify-begin min-h-max h-max">
      <Button active={true} disabled={prevDisabled} className="flex flex-row justify-begin"
        onClick={prev}>
        <img className="h-5" src={prevImage} alt={t('common.pdf.previousPage')} />
      </Button>
      <div className="flex flex-row grow justify-end">
        <Button className="flex flex-row justify-end" active={true} disabled={nextDisabled}
          onClick={next}>
          <img className="h-5" src={nextImage} alt={t('common.pdf.nextPage')} />
        </Button>
      </div>
    </div>
    {childs}
  </div >;
}