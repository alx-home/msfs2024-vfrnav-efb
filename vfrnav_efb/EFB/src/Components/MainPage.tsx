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

import { EfbSettingsManager, GamepadUiView, RequiredProps, TVNode, UiViewProps } from "@alx-home/efb-api";
import { FSComponent } from "@microsoft/msfs-sdk";
import { GetFacilities, GetFacility, GetICAOS as GetIcaos, GetLatLon, GetMetar } from "@shared/Facilities";
import { MessageHandler, MessageType } from "@shared/MessageHandler";
import { EditRecord, GetPlaneBlob, RemoveRecord } from "@shared/PlanPos";
import { Manager } from "../Manager";
import { FileExist, GetFile, OpenFile } from "@shared/Files";
import { DefaultFuelPreset, FuelPresets, GetFuel, SetFuelCurve } from "@shared/Fuel";
import { DefaultDeviationPreset, DeviationPresets, SetDeviationCurve } from "@shared/Deviation";
import { GetPanelSize, SetPanelSize, TabletShortcutMessage, TabletJoystickMessage, GetSettings } from "@shared/Settings";
import { PdfProcessed } from "@shared/Pdfs";
import { GetLang, SetLang, WatchLang } from "@shared/Lang";
import { GetDate } from "@shared/Date";
import { GetATCId } from "@shared/ATCId";

interface MainPageProps extends RequiredProps<UiViewProps, "appViewService"> {
  /** The page title */
  title: string;

  /** The page background color */
  color: string;

  manager: Manager;

  settings: EfbSettingsManager;
}

let messageHandler: MessageHandler | undefined = undefined;

export class MainPage extends GamepadUiView<HTMLDivElement, MainPageProps> {
  public readonly tabName = MainPage.name;
  private readonly elementRef = FSComponent.createRef<HTMLIFrameElement>();

  private readonly messageHandle = (message: MessageType) => { messageHandler?.send(message) };
  private resizeCallback: (() => void) | undefined = undefined;
  private resizeEnabled = false;
  private canDrag: boolean | undefined = undefined;
  private updateResizeTimeout: number | undefined = undefined;
  private readonly resizeTimeouts = new Set<number>();
  private readonly resizeStyles = new Map<HTMLElement, Map<string, { value: string; priority: string }>>();
  private hiddenResizeContent: { element: HTMLElement; display: string; priority: string } | undefined;
  private widthRatio = 1;
  private heightRatio = 1;
  private captionBar = true;
  private xRatio = 0;
  private yRatio = 0;
  private borderScale = 1;
  private dpiScale = 1;
  private menuDpiScale = 1;
  private onHideObserver: MutationObserver | undefined = undefined;
  private resizeOutline: HTMLDivElement | null = null;
  private resizing: {
    type: 'move' | 'resize';
    x: number | undefined;
    y: number | undefined;
    xRatio: number;
    yRatio: number;
    widthRatio: number;
    heightRatio: number;
  } | undefined = undefined;

  constructor(props: MainPageProps) {
    super(props);

    const resizeData = GetStoredData(`efb-resize`);
    if (resizeData) {
      const resize = JSON.parse(resizeData as string);

      this.resizeEnabled = resize.enabled ?? false;
      this.captionBar = resize.captionBar ?? true;
      this.xRatio = resize.x ?? 0;
      this.yRatio = resize.y ?? 0;
      this.widthRatio = resize.width;
      this.heightRatio = resize.height;
      this.borderScale = resize.borderScale;
      this.dpiScale = resize.dpiScale;
      this.menuDpiScale = resize.menuDpiScale;
    }
  }

  onGetSettings(message: GetSettings) {
    this.props.manager.onGetSettings(0, message.id);

    messageHandler!.send({
      __SET_PANEL_SIZE__: true,

      enabled: this.resizeEnabled,
      captionBar: this.captionBar,
      x: this.xRatio,
      y: this.yRatio,
      width: this.widthRatio,
      height: this.heightRatio,
      borderScale: this.borderScale,
      dpiScale: this.dpiScale,
      menuDpiScale: this.menuDpiScale
    });
  }

  /**
   * @brief Bridge keyboard binding requests and report the active shortcut after a failure.
   *
   * @param message Shortcut request received from settings.
   *
   * @returns A promise that resolves after the response is sent.
   */
  private readonly onTabletShortcutMessage = async (message: TabletShortcutMessage) => {
    if (message.action === "get") {
      try {
        const shortcut = await this.props.manager.getTabletShortcut();
        messageHandler?.send({
          shortcut, __TABLET_SHORTCUT__: true, action: "response", error: ""
        });
      } catch (error) {
        messageHandler?.send({
          __TABLET_SHORTCUT__: true, action: "response", shortcut: "Ctrl+T",
          error: error instanceof Error ? error.message : String(error)
        });
      }
    } else if (message.action === "set") {
      try {
        const shortcut = await this.props.manager.setTabletShortcut(message.shortcut);
        messageHandler?.send({
          shortcut, __TABLET_SHORTCUT__: true, action: "response", error: ""
        });
      } catch (error) {
        let shortcut = message.shortcut;
        try {
          shortcut = await this.props.manager.getTabletShortcut();
        } catch (readError) {
          console.info("Unable to read the current tablet shortcut", readError);
        }
        messageHandler?.send({
          shortcut, __TABLET_SHORTCUT__: true, action: "response",
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
  };

  onGetDate(message: GetDate) {
    this.props.manager.onGetDate(0, message);
  }

  onGetLang(message: GetLang) {
    this.props.manager.onGetLang(0, message.id);
  }

  onSetLang(message: SetLang) {
    this.props.manager.onSetLang(message.value, message.date);
  }

  onWatchLang(message: WatchLang) {
    this.props.manager.onWatchLang(0, message.id);
  }

  /**
   * @brief Forward joystick requests to WASM and return the correlated result to settings.
   *
   * @param message Joystick request received from settings.
   *
   * @returns A promise that resolves after the response is sent or the message is ignored.
   */
  private readonly onTabletJoystickMessage = async (message: TabletJoystickMessage) => {
    if (message.action === "response") {
      return;
    }

    let binding = message.binding;
    let error = "";
    try {
      binding = await this.props.manager.tabletJoystick(message.action);
    } catch (reason) {
      error = reason instanceof Error ? reason.message : String(reason);

      try {
        binding = await this.props.manager.tabletJoystick("get");
      } catch (readError) {
        console.error("Unable to read the current tablet joystick binding", readError);
      }
    }

    messageHandler?.send({
      __TABLET_JOYSTICK__: true, action: "response", requestId: message.requestId, binding, error
    });
  };

  onGetATCId(message: GetATCId) {
    this.props.manager.onGetATCId(0, message.id);
  }

  onGetServerState() {
    this.props.manager.onGetServerState(0);
  }

  onCleanPlaneRecords() {
    this.props.manager.recordManager.onCleanPlaneRecords();
  }

  onGetPlaneRecords() {
    this.props.manager.recordManager.onGetPlaneRecords(0);
  }

  onGetFacilities(message: GetFacilities) {
    this.props.manager.onGetFacilities(0, message);
  }

  onGetFacility(message: GetFacility) {
    this.props.manager.onGetFacility(0, message);
  }

  onGetMetar(message: GetMetar) {
    this.props.manager.onGetMetar(0, message);
  }

  onGetLatLon(message: GetLatLon) {
    this.props.manager.onGetLatLon(0, message);
  }

  onGetIcaos(message: GetIcaos) {
    this.props.manager.onGetIcaos(0, message);
  }

  onEditRecord(message: EditRecord) {
    this.props.manager.recordManager.onEditRecord(message);
  }

  onPdfProcessed(message: PdfProcessed) {
    this.props.manager.onPdfProcessed(message);
  }

  onRemoveRecord(message: RemoveRecord) {
    this.props.manager.recordManager.onRemoveRecord(message);
  }

  onGetPlaneBlob(message: GetPlaneBlob) {
    this.props.manager.recordManager.onGetPlaneBlob(0, message);
  }

  onGetFuel(message: GetFuel) {
    this.props.manager.onGetFuel(0, message);
  }

  onGetFile(message: GetFile) {
    this.props.manager.onGetFile(message);
  }

  onOpenFile(message: OpenFile) {
    this.props.manager.onOpenFile(message);
  }

  onFileExists(message: FileExist) {
    this.props.manager.onFileExists(message);
  }

  setPanelSize(message: SetPanelSize) {
    this.onSetPanelSize(message);

    window.clearTimeout(this.updateResizeTimeout);
    this.updateResizeTimeout = window.setTimeout(() => {
      messageHandler!.send(message);
    }, 500);
  }

  onGetPanelSize(_message: GetPanelSize) {
    messageHandler!.send({
      __SET_PANEL_SIZE__: true,

      enabled: this.resizeEnabled,
      captionBar: this.captionBar,
      x: this.xRatio,
      y: this.yRatio,
      width: this.widthRatio,
      height: this.heightRatio,
      borderScale: this.borderScale,
      dpiScale: this.dpiScale,
      menuDpiScale: this.menuDpiScale
    });
  }

  onSetPanelSize({ enabled, width, height, x, y, dpiScale, menuDpiScale, borderScale, captionBar }: SetPanelSize) {
    this.resizeEnabled = enabled;
    this.captionBar = captionBar;
    this.xRatio = x;
    this.yRatio = y;
    this.widthRatio = width;
    this.heightRatio = height;
    this.borderScale = borderScale;
    this.dpiScale = dpiScale;
    this.menuDpiScale = menuDpiScale;

    SetStoredData(`efb-resize`, JSON.stringify({
      enabled: this.resizeEnabled,
      width: this.widthRatio,
      height: this.heightRatio,
      x: this.xRatio,
      y: this.yRatio,
      borderScale: this.borderScale,
      dpiScale: this.dpiScale,
      menuDpiScale: this.menuDpiScale,
      captionBar: this.captionBar
    }));

    if (this.resizeEnabled) {
      this.addResizeCallback();
    } else {
      this.disableResize();
    }
  }

  onFuelPresets(message: FuelPresets) {
    this.props.manager.onFuelPresets(0, message);
  }

  onFuelCurve(message: SetFuelCurve) {
    this.props.manager.onFuelCurve(0, message);
  }

  onDefaultFuelPreset(message: DefaultFuelPreset) {
    this.props.manager.onDefaultFuelPreset(0, message);
  }

  onDeviationPresets(message: DeviationPresets) {
    this.props.manager.onDeviationPresets(0, message);
  }

  onDeviationCurve(message: SetDeviationCurve) {
    this.props.manager.onDeviationCurve(0, message);
  }

  onDefaultDeviationPreset(message: DefaultDeviationPreset) {
    this.props.manager.onDefaultDeviationPreset(0, message);
  }

  destroy(): void {
    this.disableResize();

    this.stopListenMouseMove();
    this.stopListenMouseUp();
    this.stopListenMouseDown();
    this.stopListenCanDrag();

    if (messageHandler !== undefined) {
      this.props.manager.closeEFB();

      messageHandler.unsubscribe("__CLEAN_PLANE_RECORDS__", this.onCleanPlaneRecords)
      messageHandler.unsubscribe("__EDIT_RECORD__", this.onEditRecord)
      messageHandler.unsubscribe("__FILE_EXISTS__", this.onFileExists)
      messageHandler.unsubscribe("__GET_ATC_ID__", this.onGetATCId)
      messageHandler.unsubscribe("__GET_DATE__", this.onGetDate)
      messageHandler.unsubscribe("__GET_FACILITIES__", this.onGetFacilities)
      messageHandler.unsubscribe("__GET_FACILITY__", this.onGetFacility)
      messageHandler.unsubscribe("__GET_FILE__", this.onGetFile)
      messageHandler.unsubscribe("__GET_FUEL__", this.onGetFuel)
      messageHandler.unsubscribe("__GET_ICAOS__", this.onGetIcaos)
      messageHandler.unsubscribe("__GET_LAT_LON__", this.onGetLatLon)
      messageHandler.unsubscribe("__GET_METAR__", this.onGetMetar)
      messageHandler.unsubscribe("__GET_PLANE_BLOB__", this.onGetPlaneBlob)
      messageHandler.unsubscribe("__GET_RECORDS__", this.onGetPlaneRecords)
      messageHandler.unsubscribe("__GET_SERVER_STATE__", this.onGetServerState)
      messageHandler.unsubscribe("__GET_SETTINGS__", this.onGetSettings)
      messageHandler.unsubscribe("__GET_LANG__", this.onGetLang)
      messageHandler.unsubscribe("__SET_LANG__", this.onSetLang)
      messageHandler.unsubscribe("__WATCH_LANG__", this.onWatchLang)
      messageHandler.unsubscribe("__TABLET_SHORTCUT__", this.onTabletShortcutMessage)
      messageHandler.unsubscribe("__TABLET_JOYSTICK__", this.onTabletJoystickMessage)
      messageHandler.unsubscribe("__OPEN_FILE__", this.onOpenFile)
      messageHandler.unsubscribe("__PDF_PROCESSED__", this.onPdfProcessed)
      messageHandler.unsubscribe("__REMOVE_RECORD__", this.onRemoveRecord)
      messageHandler.unsubscribe("__SET_PANEL_SIZE__", this.onSetPanelSize)
      messageHandler.unsubscribe("__GET_PANEL_SIZE__", this.onGetPanelSize)
      messageHandler.unsubscribe("__SETTINGS__", this.props.manager.onSharedSettings)

      messageHandler.unsubscribe("__DEFAULT_FUEL_PRESET__", this.onDefaultFuelPreset)
      messageHandler.unsubscribe("__FUEL_CURVE__", this.onFuelCurve)
      messageHandler.unsubscribe("__FUEL_PRESETS__", this.onFuelPresets)

      messageHandler.unsubscribe("__DEFAULT_DEVIATION_PRESET__", this.onDefaultDeviationPreset)
      messageHandler.unsubscribe("__DEVIATION_CURVE__", this.onDeviationCurve)
      messageHandler.unsubscribe("__DEVIATION_PRESETS__", this.onDeviationPresets)
    }

    super.destroy();
  }

  public render(): TVNode<HTMLDivElement> {
    return (
      <div ref={this.gamepadUiViewRef} className="sample-page" style={`height: 100%; --color: ${this.props.color}`}>
        <iframe ref={this.elementRef} title="msfs2024-vfrnav" height="100%" width="100%"
          src={`${BASE_URL}/efb/index.html`}>
        </iframe>
      </div>
    );
  }


  private rememberResizeStyles(element: HTMLElement, properties: string[]): void {
    let styles = this.resizeStyles.get(element);
    if (!styles) {
      styles = new Map();
      this.resizeStyles.set(element, styles);
    }

    for (const property of properties) {
      if (!styles.has(property)) {
        styles.set(property, {
          value: element.style.getPropertyValue(property),
          priority: element.style.getPropertyPriority(property)
        });
      }
    }
  }

  private restoreResizeContent(): void {
    if (this.hiddenResizeContent) {
      const { element, display, priority } = this.hiddenResizeContent;
      element.style.setProperty('display', display, priority);
      this.hiddenResizeContent = undefined;
    }
  }

  public disableResize = () => {
    if (this.resizeCallback) {
      window.removeEventListener('resize', this.resizeCallback);
      this.resizeCallback = undefined;
    }
    this.onHideObserver?.disconnect();
    this.onHideObserver = undefined;

    if (this.updateResizeTimeout !== undefined) {
      window.clearTimeout(this.updateResizeTimeout);
      this.updateResizeTimeout = undefined;
    }

    for (const timeout of this.resizeTimeouts) {
      window.clearTimeout(timeout);
    }
    this.resizeTimeouts.clear();

    this.resizing = undefined;
    this.restoreResizeContent();
    this.resizeOutline?.remove();
    this.resizeOutline = null;

    for (const [element, styles] of this.resizeStyles) {
      for (const [property, { value, priority }] of styles) {
        element.style.setProperty(property, value, priority);
      }
    }
    this.resizeStyles.clear();
  }

  public addResizeCallback = () => {
    if (!this.resizeEnabled) {
      this.disableResize();
      return;
    }

    if (!this.resizeCallback) {
      this.resizeCallback = () => {
        // Delay to ensure EFB is fully loaded
        const timeout = window.setTimeout(() => {
          this.resizeTimeouts.delete(timeout);
          const hidden = (document.body.firstElementChild as HTMLElement || null)?.classList.contains('panel-ui-actions--hidden') ?? true;
          const mode = this.props.settings.getSetting('mode').value === 0 ? '2D' : '3D';

          if (mode === '2D' && hidden) {
            return;
          }

          const orientation = this.props.settings.getSetting('orientationMode').value === 0 ? 'vertical' : 'horizontal';
          const viewportWidth = Number.parseInt(window.getComputedStyle(document.body).getPropertyValue('--panel-width'), 10);
          const viewportHeight = Number.parseInt(window.getComputedStyle(document.body).getPropertyValue('--panel-height'), 10);
          const panelWidth = Math.floor(viewportWidth * (mode === '2D' ? this.widthRatio : 1));
          const panelHeight = Math.floor(viewportHeight * (mode === '2D' ? this.heightRatio : 1));
          const panelOffsetX = Math.floor((viewportWidth - panelWidth)) * (mode === '2D' ? this.xRatio : 0);
          const panelOffsetY = Math.floor((viewportHeight - panelHeight)) * (mode === '2D' ? this.yRatio : 0);

          for (const element of document.body.children) {
            this.rememberResizeStyles(element as HTMLElement, ['--panel-width', '--panel-height', '--orientation', '--mode']);

            (element as HTMLElement).style.setProperty('--panel-width', panelWidth.toFixed(0));
            (element as HTMLElement).style.setProperty('--panel-height', panelHeight.toFixed(0));
            (element as HTMLElement).style.setProperty('--orientation', orientation);
            (element as HTMLElement).style.setProperty('--mode', mode);
          }

          const iframeRoot = this.elementRef.getOrDefault()?.contentWindow?.document.documentElement;
          if (iframeRoot) {
            this.rememberResizeStyles(iframeRoot, ['--dpi-scale', '--resize-ratio', '--font-size']);

            iframeRoot.style.setProperty('--dpi-scale', mode === '2D' ? (this.menuDpiScale / (this.dpiScale * this.widthRatio)).toString() : '1');
            iframeRoot.style.setProperty('--resize-ratio', mode === '2D' ? this.widthRatio.toFixed(2) : '1');
            iframeRoot.style.setProperty('--font-size', mode === '2D' ? (this.dpiScale * 100).toFixed(0) + '%' : '100%');
          }

          const firstChild: HTMLElement | null = document.body.querySelector('.panel-ui-actions');
          const lastChild: HTMLElement | null = document.body.querySelector('.panel-ui');
          console.assert(firstChild !== null);
          console.assert(lastChild !== null);


          if (firstChild && lastChild) {
            this.rememberResizeStyles(firstChild, ['display', 'margin-right', 'transform']);
            this.rememberResizeStyles(lastChild, [
              '--border-width', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
              'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
              'border-image-width', 'transform'
            ]);
            const borderWidth = document.body.style.getPropertyValue('--border-width');

            if (this.captionBar) {
              firstChild.style.display = '';
            } else {
              firstChild.style.display = 'none';
            }

            firstChild.style.marginRight = (viewportWidth - panelWidth).toFixed(0) + "px";
            firstChild.style.transform = `translate(${panelOffsetX.toFixed(0)}px, ${panelOffsetY.toFixed(0)}px)`;

            lastChild.style.setProperty('--border-width', (this.borderScale * Number.parseInt(borderWidth, 10)).toFixed(2));
            lastChild.style.borderWidth = `calc(1px * ${this.borderScale} * var(--border-height)) calc(1px * var(--border-width))`;
            lastChild.style.borderRadius = `calc(var(--tablet-border-radius) * ${this.borderScale})`;
            lastChild.style.borderImageWidth = `calc(22px * ${this.borderScale})`;
            lastChild.style.transform = `translate(${panelOffsetX.toFixed(0)}px, ${panelOffsetY.toFixed(0)}px)`;

            if ((mode === '2D') && this.resizing) {
              if (!this.resizeOutline) {
                this.resizeOutline = document.createElement('div');

                this.resizeOutline.style.userSelect = 'none';
                this.resizeOutline.style.pointerEvents = 'none';
                this.resizeOutline.inert = true;
                this.resizeOutline.style.boxSizing = 'border-box';
                this.resizeOutline.style.boxShadow = '0 0 0 10px #00b4ff inset';
                this.resizeOutline.style.position = 'absolute';
                this.resizeOutline.style.top = '0px';
                this.resizeOutline.style.left = '0px';
                this.resizeOutline.style.height = viewportHeight.toFixed(0) + "px";
                this.resizeOutline.style.width = viewportWidth.toFixed(0) + "px";
                this.resizeOutline.className = 'efb-resize-outline';

                this.resizeOutline.style.top = `${lastChild.offsetTop + window.scrollY}px`;
                this.resizeOutline.style.left = `${lastChild.offsetLeft + window.scrollX}px`;

                document.body.appendChild(this.resizeOutline);
              }
            } else if (this.resizeOutline) {
              this.resizeOutline.remove();
              this.resizeOutline = null;
            }
          }
        }, 100);
        this.resizeTimeouts.add(timeout);
      };

      window.addEventListener('resize', this.resizeCallback);
      const firstChild = document.body.querySelector('.panel-ui-actions');
      if (firstChild) {
        this.onHideObserver = new MutationObserver(() => {
          this.resizeCallback?.();
        });
        this.onHideObserver.observe(firstChild, { attributes: true, attributeFilter: ['class'] });
      }
    }

    this.resizeCallback?.();
  };

  private readonly mouseMoveCallback = (event: MouseEvent) => {
    if (this.resizing && this.resizeEnabled) {
      event.stopPropagation();

      if ((this.resizing.x === undefined) || (this.resizing.y === undefined)) {
        this.resizing.x = event.pageX;
        this.resizing.y = event.pageY;
      }

      const deltaX = event.pageX - this.resizing.x;
      const deltaY = event.pageY - this.resizing.y;
      const panelWidth = Number.parseInt(window.getComputedStyle(document.body).getPropertyValue('--panel-width'), 10);
      const panelHeight = Number.parseInt(window.getComputedStyle(document.body).getPropertyValue('--panel-height'), 10);

      if (this.resizing.type === 'move') {
        this.setPanelSize({
          __SET_PANEL_SIZE__: true,

          enabled: this.resizeEnabled,
          captionBar: this.captionBar,
          x: Math.max(0, Math.min(1.0, this.resizing.xRatio + deltaX / (panelWidth - this.resizing.widthRatio * panelWidth))),
          y: Math.max(0, Math.min(1.0, this.resizing.yRatio + deltaY / (panelHeight - this.resizing.heightRatio * panelHeight))),
          width: this.widthRatio,
          height: this.heightRatio,
          borderScale: this.borderScale,
          dpiScale: this.dpiScale,
          menuDpiScale: this.menuDpiScale
        });
      } else {
        const width = Math.max(0.1, Math.min(1.0, this.resizing.widthRatio + deltaX / panelWidth));
        const height = Math.max(0.1, Math.min(1.0, this.resizing.heightRatio + deltaY / panelHeight));

        const blankWidth = (panelWidth - width * panelWidth);
        const oldBlankWidth = (panelWidth - this.resizing.widthRatio * panelWidth);
        const x = blankWidth === 0 ? 0 : this.resizing.xRatio * oldBlankWidth / blankWidth;

        const blankHeight = (panelHeight - height * panelHeight);
        const oldBlankHeight = (panelHeight - this.resizing.heightRatio * panelHeight);
        const y = blankHeight === 0 ? 0 : this.resizing.yRatio * oldBlankHeight / blankHeight;

        this.setPanelSize({
          __SET_PANEL_SIZE__: true,

          enabled: this.resizeEnabled,
          captionBar: this.captionBar,
          x: Math.max(0, Math.min(1.0, x)),
          y: Math.max(0, Math.min(1.0, y)),
          width,
          height,
          borderScale: this.borderScale,
          dpiScale: this.dpiScale,
          menuDpiScale: this.menuDpiScale
        });
      }
    }
  };

  private setCanDrag(canDrag: boolean): void {
    if (this.canDrag !== canDrag) {
      this.canDrag = canDrag;
      Coherent.trigger("CAN_DRAG", canDrag);
    }
  }

  private readonly canDragCallback = (event: MouseEvent) => {
    if (event.ctrlKey || event.shiftKey || this.resizing || this.hiddenResizeContent) {
      this.setCanDrag(false);
      return;
    }

    const panel = document.body.querySelector<HTMLElement>('.panel-ui');
    let onBorder = false;

    if (panel && event.currentTarget === panel) {
      const bounds = panel.getBoundingClientRect();
      const styles = globalThis.getComputedStyle(panel);
      const left = Number.parseFloat(styles.borderLeftWidth);
      const right = Number.parseFloat(styles.borderRightWidth);
      const top = Number.parseFloat(styles.borderTopWidth);
      const bottom = Number.parseFloat(styles.borderBottomWidth);

      onBorder = (event.clientX < (bounds.left + left))
        || (event.clientX >= (bounds.right - right))
        || (event.clientY < (bounds.top + top))
        || (event.clientY >= (bounds.bottom - bottom));
    }

    this.setCanDrag(onBorder || this.resizeEnabled && event.altKey);
  };

  public listenCanDrag = () => {
    const lastChild: HTMLElement | null = document.body.querySelector('.panel-ui');
    lastChild?.addEventListener('mousemove', this.canDragCallback);
    this.elementRef.getOrDefault()?.contentWindow?.document.body.addEventListener('mousemove', this.canDragCallback);
  };

  private stopListenCanDrag(): void {
    const lastChild: HTMLElement | null = document.body.querySelector('.panel-ui');
    lastChild?.removeEventListener('mousemove', this.canDragCallback);
    this.elementRef.getOrDefault()?.contentWindow?.document.body.removeEventListener('mousemove', this.canDragCallback);
  }

  private listenMouseMove(): void {
    const lastChild: HTMLElement | null = document.body.querySelector('.panel-ui');
    lastChild?.addEventListener('mousemove', this.mouseMoveCallback, { capture: true });
  }

  private stopListenMouseMove(): void {
    const lastChild: HTMLElement | null = document.body.querySelector('.panel-ui');
    lastChild?.removeEventListener('mousemove', this.mouseMoveCallback, { capture: true });
  }


  private readonly mouseUpCallback = (event: MouseEvent) => {
    this.resizing = undefined;
    this.restoreResizeContent();

    if (!this.resizeEnabled) {
      return;
    }

    if (event.button !== 2) {
      return;
    }

    if (event.ctrlKey) {
      if (event.shiftKey) {
        event.stopPropagation();
        event.preventDefault();

        this.setPanelSize({
          __SET_PANEL_SIZE__: true,

          enabled: this.resizeEnabled,
          captionBar: true,
          x: 0,
          y: 0,
          width: 1,
          height: 1,
          borderScale: 1,
          dpiScale: 1,
          menuDpiScale: 1
        });
      }

      if (event.altKey) {
        event.stopPropagation();
        event.preventDefault();

        location.reload();
      }
    }
  };

  public listenMouseUp = () => {
    window.addEventListener('mouseup', this.mouseUpCallback, { capture: true });
    this.elementRef.getOrDefault()?.contentWindow?.document.body.addEventListener('mouseup', this.mouseUpCallback, { capture: true });
  };

  private stopListenMouseUp(): void {
    window.removeEventListener('mouseup', this.mouseUpCallback, { capture: true });
    this.elementRef.getOrDefault()?.contentWindow?.document.body.removeEventListener('mouseup', this.mouseUpCallback, { capture: true });
  }

  private readonly mouseOutCallback = () => {
    this.setCanDrag(false);
  };

  private readonly mouseDownCallback = (event: MouseEvent) => {
    if (!this.resizeEnabled || !this.resizeCallback || this.resizing) {
      return;
    }

    const resizing = event.ctrlKey && event.shiftKey && !event.altKey && (event.button === 0);
    const moving = event.ctrlKey && !event.shiftKey && !event.altKey && (event.button === 0);

    if (resizing || moving) {
      event.stopPropagation();
      event.preventDefault();

      // Hide the EFB to prevent it from capturing pointer events during resizing.
      const efb = document.body.querySelector('.panel-ui')!.firstChild as HTMLElement;
      this.hiddenResizeContent ??= {
        element: efb,
        display: efb.style.getPropertyValue('display'),
        priority: efb.style.getPropertyPriority('display')
      };
      efb.style.display = "none";

      this.resizing = {
        x: undefined,
        y: undefined,
        xRatio: this.xRatio,
        yRatio: this.yRatio,
        widthRatio: this.widthRatio,
        heightRatio: this.heightRatio,
        type: resizing ? 'resize' : 'move'
      };
    }
  };

  private listenMouseDown(): void {
    const lastChild: HTMLElement | null = document.body.querySelector('.panel-ui');

    this.elementRef.getOrDefault()?.contentWindow?.document.body.addEventListener('mousedown', this.mouseDownCallback, { capture: true });
    lastChild?.addEventListener('mousedown', this.mouseDownCallback, { capture: true });
    lastChild?.addEventListener('mouseleave', this.mouseOutCallback);
  }

  private stopListenMouseDown(): void {
    const lastChild: HTMLElement | null = document.body.querySelector('.panel-ui');

    this.elementRef.getOrDefault()?.contentWindow?.document.body.removeEventListener('mousedown', this.mouseDownCallback, { capture: true });
    lastChild?.removeEventListener('mousedown', this.mouseDownCallback, { capture: true });
    lastChild?.removeEventListener('mouseleave', this.mouseOutCallback);
  }

  public onAfterRender(): void {
    this.addResizeCallback();

    // Delay to ensure EFB is fully loaded
    setTimeout(() => {
      this.listenMouseUp();
      this.listenMouseDown();
      this.listenMouseMove();
      this.listenCanDrag();
    }, 1000);

    const firstChild: HTMLElement | null = document.body.querySelector('.panel-ui-actions');
    const lastChild: HTMLElement | null = document.body.querySelector('.panel-ui');
    console.assert(firstChild !== null);
    console.assert(lastChild !== null);

    if (messageHandler === undefined) {
      messageHandler = new MessageHandler(this.elementRef.instance);

      this.props.manager.openEFB(this.messageHandle);

      messageHandler.subscribe("__CLEAN_PLANE_RECORDS__", this.onCleanPlaneRecords.bind(this))
      messageHandler.subscribe("__EDIT_RECORD__", this.onEditRecord.bind(this))
      messageHandler.subscribe("__FILE_EXISTS__", this.onFileExists.bind(this))
      messageHandler.subscribe("__GET_ATC_ID__", this.onGetATCId.bind(this))
      messageHandler.subscribe("__GET_DATE__", this.onGetDate.bind(this))
      messageHandler.subscribe("__GET_FACILITIES__", this.onGetFacilities.bind(this))
      messageHandler.subscribe("__GET_FACILITY__", this.onGetFacility.bind(this))
      messageHandler.subscribe("__GET_FILE__", this.onGetFile.bind(this))
      messageHandler.subscribe("__GET_FUEL__", this.onGetFuel.bind(this))
      messageHandler.subscribe("__GET_ICAOS__", this.onGetIcaos.bind(this))
      messageHandler.subscribe("__GET_LAT_LON__", this.onGetLatLon.bind(this))
      messageHandler.subscribe("__GET_METAR__", this.onGetMetar.bind(this))
      messageHandler.subscribe("__GET_PLANE_BLOB__", this.onGetPlaneBlob.bind(this))
      messageHandler.subscribe("__GET_RECORDS__", this.onGetPlaneRecords.bind(this))
      messageHandler.subscribe("__GET_LANG__", this.onGetLang.bind(this))
      messageHandler.subscribe("__SET_LANG__", this.onSetLang.bind(this))
      messageHandler.subscribe("__WATCH_LANG__", this.onWatchLang.bind(this))
      messageHandler.subscribe("__GET_SERVER_STATE__", this.onGetServerState.bind(this))
      messageHandler.subscribe("__GET_SETTINGS__", this.onGetSettings.bind(this))
      messageHandler.subscribe("__TABLET_SHORTCUT__", this.onTabletShortcutMessage.bind(this))
      messageHandler.subscribe("__TABLET_JOYSTICK__", this.onTabletJoystickMessage.bind(this))
      messageHandler.subscribe("__OPEN_FILE__", this.onOpenFile.bind(this))
      messageHandler.subscribe("__PDF_PROCESSED__", this.onPdfProcessed.bind(this))
      messageHandler.subscribe("__REMOVE_RECORD__", this.onRemoveRecord.bind(this))
      messageHandler.subscribe("__SET_PANEL_SIZE__", this.onSetPanelSize.bind(this))
      messageHandler.subscribe("__GET_PANEL_SIZE__", this.onGetPanelSize.bind(this))
      messageHandler.subscribe("__SETTINGS__", this.props.manager.onSharedSettings.bind(this.props.manager))

      messageHandler.subscribe("__DEFAULT_FUEL_PRESET__", this.onDefaultFuelPreset.bind(this))
      messageHandler.subscribe("__FUEL_CURVE__", this.onFuelCurve.bind(this))
      messageHandler.subscribe("__FUEL_PRESETS__", this.onFuelPresets.bind(this))

      messageHandler.subscribe("__DEFAULT_DEVIATION_PRESET__", this.onDefaultDeviationPreset.bind(this))
      messageHandler.subscribe("__DEVIATION_CURVE__", this.onDeviationCurve.bind(this))
      messageHandler.subscribe("__DEVIATION_PRESETS__", this.onDeviationPresets.bind(this))
    }
  }

}
