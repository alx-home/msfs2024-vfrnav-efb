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
import { FileExist, GetFile, OpenFile, SaveFile } from "@shared/Files";
import { GetFuel } from "@shared/Fuel";
import { GetPanelSize, SetPanelSize, TabletShortcutMessage, TabletJoystickMessage, GetSettings } from "@shared/Settings";
import { SyncSettings } from "@shared/SyncedSettings";
import { PdfProcessed } from "@shared/Pdfs";
import { GetLang, SetLang, WatchLang } from "@shared/Lang";
import { GetDate } from "@shared/Date";
import { GetATCId } from "@shared/ATCId";
import { EFB_RESIZE_RECORD } from "@shared/StoredRecords";
import { GetStoredSetting, SetStoredSetting } from "../Storage";
import { createInputFieldBridge, InputCoherent, InputFieldBridge, InputNavigation } from "../InputFieldBridge";

/** @brief Reads the EFB OS keyboard navigation facade from the view's global scope. */
const getNavigation = (): InputNavigation | undefined => {
  const candidate = (globalThis as { UINavigation?: InputNavigation }).UINavigation;

  return candidate && typeof candidate.askGrabKeys === "function" ? candidate : undefined;
};

interface MainPageProps extends RequiredProps<UiViewProps, "appViewService"> {
  /** The page title */
  title: string;

  /** The page background color */
  color: string;

  manager: Manager;

  settings: EfbSettingsManager;
}

let messageHandler: MessageHandler | null = null;

const TABLET_READ_RETRY_DELAY_MS = 500;
const PANEL_WIDTH_VAR = '--panel-width';
const PANEL_HEIGHT_VAR = '--panel-height';
const PANEL_UI_SELECTOR = '.panel-ui';
const PANEL_UI_ACTIONS_SELECTOR = '.panel-ui-actions';
const BORDER_WIDTH_VAR = '--border-width';
const RESIZE_DELAY_MS = 100;

/** @brief How often the input bridge follows the app iframe for reloads. */
const INPUT_BRIDGE_SYNC_INTERVAL_MS = 500;

const getComputedNumber = (name: string): number =>
  Number.parseInt(window.getComputedStyle(document.body).getPropertyValue(name), 10);

const isOnPanelBorder = (event: MouseEvent, panel: HTMLElement): boolean => {
  const bounds = panel.getBoundingClientRect();
  const styles = globalThis.getComputedStyle(panel);
  const left = Number.parseFloat(styles.borderLeftWidth);
  const right = Number.parseFloat(styles.borderRightWidth);
  const top = Number.parseFloat(styles.borderTopWidth);
  const bottom = Number.parseFloat(styles.borderBottomWidth);

  return (event.clientX < (bounds.left + left))
    || (event.clientX >= (bounds.right - right))
    || (event.clientY < (bounds.top + top))
    || (event.clientY >= (bounds.bottom - bottom));
};

export class MainPage extends GamepadUiView<HTMLDivElement, MainPageProps> {
  public readonly tabName = MainPage.name;
  private readonly elementRef = FSComponent.createRef<HTMLIFrameElement>();

  private readonly messageHandle = (message: MessageType) => { messageHandler?.send(message) };
  private readonly inputFieldBridge: InputFieldBridge;
  private inputBridgeSyncTimer: number | null = null;
  private resizeCallback: (() => void) | null = null;
  private resizeEnabled = false;
  private canDrag: boolean | undefined = undefined;
  private updateResizeTimeout: number | null = null;
  private readonly resizeTimeouts = new Set<number>();
  private readonly resizeStyles = new Map<HTMLElement, Map<string, { value: string; priority: string }>>();
  private hiddenResizeContent: { element: HTMLElement; display: string; priority: string } | null = null;
  private widthRatio = 1;
  private heightRatio = 1;
  private captionBar = true;
  private xRatio = 0;
  private yRatio = 0;
  private borderScale = 1;
  private dpiScale = 1;
  private menuDpiScale = 1;
  private onHideObserver: MutationObserver | null = null;
  private resizeOutline: HTMLDivElement | null = null;
  private resizing: {
    type: 'move' | 'resize';
    x: number | null;
    y: number | null;
    xRatio: number;
    yRatio: number;
    widthRatio: number;
    heightRatio: number;
  } | null = null;

  constructor(props: MainPageProps) {
    super(props);

    this.inputFieldBridge = createInputFieldBridge({
      coherent: Coherent as unknown as InputCoherent,
      getDocument: () => {
        try {
          return this.elementRef.getOrDefault()?.contentWindow?.document ?? null;
        } catch {
          // The frame is not same-origin yet: nothing to bridge until it is.
          return null;
        }
      },
      dispatchInputFocused: () => {
        window.dispatchEvent(new Event("InputFieldFocused"));
      },
      getNavigation
    });

    const resize = GetStoredSetting(`efb-resize`, EFB_RESIZE_RECORD);
    if (resize) {
      this.resizeEnabled = resize.enabled ?? false;
      this.captionBar = resize.captionBar ?? true;
      this.xRatio = resize.x ?? 0;
      this.yRatio = resize.y ?? 0;
      this.widthRatio = resize.width;
      this.heightRatio = resize.height;
      this.borderScale = resize.borderScale ?? 1;
      this.dpiScale = resize.dpiScale ?? 1;
      this.menuDpiScale = resize.menuDpiScale ?? 1;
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
   * @brief Relay the synchronised settings changed by the embedded app to the server.
   *
   * @param message Leaves the embedded app changed.
   */
  onSyncSettings(message: SyncSettings) {
    this.props.manager.onSyncSettingsFromUI(message);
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

  onSaveFile(message: SaveFile) {
    this.props.manager.onSaveFile(message);
  }

  onFileExists(message: FileExist) {
    this.props.manager.onFileExists(message);
  }

  setPanelSize(message: SetPanelSize) {
    this.onSetPanelSize(message);

    if (this.updateResizeTimeout !== null) {
      window.clearTimeout(this.updateResizeTimeout);
    }
    this.updateResizeTimeout = window.setTimeout(() => {
      messageHandler!.send(message);
    }, TABLET_READ_RETRY_DELAY_MS);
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

    SetStoredSetting(`efb-resize`, {
      enabled: this.resizeEnabled,
      width: this.widthRatio,
      height: this.heightRatio,
      x: this.xRatio,
      y: this.yRatio,
      borderScale: this.borderScale,
      dpiScale: this.dpiScale,
      menuDpiScale: this.menuDpiScale,
      captionBar: this.captionBar
    }, EFB_RESIZE_RECORD);

    if (this.resizeEnabled) {
      this.addResizeCallback();
    } else {
      this.disableResize();
    }
  }

  destroy(): void {
    this.disableResize();

    if (this.inputBridgeSyncTimer !== null) {
      window.clearInterval(this.inputBridgeSyncTimer);
      this.inputBridgeSyncTimer = null;
    }
    this.inputFieldBridge.destroy();

    this.stopListenMouseMove();
    this.stopListenMouseUp();
    this.stopListenMouseDown();
    this.stopListenCanDrag();

    if (messageHandler !== null) {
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
      messageHandler.unsubscribe("__SYNC_SETTINGS__", this.onSyncSettings)
      messageHandler.unsubscribe("__GET_LANG__", this.onGetLang)
      messageHandler.unsubscribe("__SET_LANG__", this.onSetLang)
      messageHandler.unsubscribe("__WATCH_LANG__", this.onWatchLang)
      messageHandler.unsubscribe("__TABLET_SHORTCUT__", this.onTabletShortcutMessage)
      messageHandler.unsubscribe("__TABLET_JOYSTICK__", this.onTabletJoystickMessage)
      messageHandler.unsubscribe("__OPEN_FILE__", this.onOpenFile)
      messageHandler.unsubscribe("__SAVE_FILE__", this.onSaveFile)
      messageHandler.unsubscribe("__PDF_PROCESSED__", this.onPdfProcessed)
      messageHandler.unsubscribe("__REMOVE_RECORD__", this.onRemoveRecord)
      messageHandler.unsubscribe("__SET_PANEL_SIZE__", this.onSetPanelSize)
      messageHandler.unsubscribe("__GET_PANEL_SIZE__", this.onGetPanelSize)
      messageHandler.unsubscribe("__SETTINGS__", this.props.manager.onSharedSettings)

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
      this.hiddenResizeContent = null;
    }
  }

  public disableResize = () => {
    if (this.resizeCallback) {
      window.removeEventListener('resize', this.resizeCallback);
      this.resizeCallback = null;
    }
    this.onHideObserver?.disconnect();
    this.onHideObserver = null;

    if (this.updateResizeTimeout !== null) {
      window.clearTimeout(this.updateResizeTimeout);
      this.updateResizeTimeout = null;
    }

    for (const timeout of this.resizeTimeouts) {
      window.clearTimeout(timeout);
    }
    this.resizeTimeouts.clear();

    this.resizing = null;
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

  private applyPanelCssVariables(mode: string, orientation: string, panelWidth: number, panelHeight: number) {
    for (const element of document.body.children) {
      this.rememberResizeStyles(element as HTMLElement, [PANEL_WIDTH_VAR, PANEL_HEIGHT_VAR, '--orientation', '--mode']);
      (element as HTMLElement).style.setProperty(PANEL_WIDTH_VAR, panelWidth.toFixed(0));
      (element as HTMLElement).style.setProperty(PANEL_HEIGHT_VAR, panelHeight.toFixed(0));
      (element as HTMLElement).style.setProperty('--orientation', orientation);
      (element as HTMLElement).style.setProperty('--mode', mode);
    }
  }

  private applyIframeRootStyles(mode: string) {
    const iframeRoot = this.elementRef.getOrDefault()?.contentWindow?.document.documentElement;
    if (!iframeRoot) {
      return;
    }

    this.rememberResizeStyles(iframeRoot, ['--dpi-scale', '--resize-ratio', '--font-size']);
    iframeRoot.style.setProperty('--dpi-scale', mode === '2D' ? (this.menuDpiScale / (this.dpiScale * this.widthRatio)).toString() : '1');
    iframeRoot.style.setProperty('--resize-ratio', mode === '2D' ? this.widthRatio.toFixed(2) : '1');
    iframeRoot.style.setProperty('--font-size', mode === '2D' ? (this.dpiScale * 100).toFixed(0) + '%' : '100%');
  }

  private updateResizeOutline(mode: string, viewportWidth: number, viewportHeight: number, lastChild: HTMLElement) {
    if ((mode !== '2D') || !this.resizing) {
      if (this.resizeOutline) {
        this.resizeOutline.remove();
        this.resizeOutline = null;
      }

      return;
    }

    if (this.resizeOutline) {
      return;
    }

    this.resizeOutline = document.createElement('div');
    this.resizeOutline.style.userSelect = 'none';
    this.resizeOutline.style.pointerEvents = 'none';
    this.resizeOutline.inert = true;
    this.resizeOutline.style.boxSizing = 'border-box';
    this.resizeOutline.style.boxShadow = '0 0 0 10px #00b4ff inset';
    this.resizeOutline.style.position = 'absolute';
    this.resizeOutline.style.height = viewportHeight.toFixed(0) + "px";
    this.resizeOutline.style.width = viewportWidth.toFixed(0) + "px";
    this.resizeOutline.className = 'efb-resize-outline';
    this.resizeOutline.style.top = `${lastChild.offsetTop + window.scrollY}px`;
    this.resizeOutline.style.left = `${lastChild.offsetLeft + window.scrollX}px`;
    document.body.appendChild(this.resizeOutline);
  }

  private applyPanelControls(
    mode: string, viewportWidth: number, viewportHeight: number,
    panelWidth: number, panelOffsetX: number, panelOffsetY: number
  ) {
    const actionsElement: HTMLElement | null = document.body.querySelector(PANEL_UI_ACTIONS_SELECTOR);
    const lastChild: HTMLElement | null = document.body.querySelector(PANEL_UI_SELECTOR);
    console.assert(actionsElement !== null);
    console.assert(lastChild !== null);

    if (!actionsElement || !lastChild) {
      return;
    }

    this.rememberResizeStyles(actionsElement, ['display', 'margin-right', 'transform']);
    this.rememberResizeStyles(lastChild, [
      BORDER_WIDTH_VAR, 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
      'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
      'border-image-width', 'transform'
    ]);
    const borderWidth = document.body.style.getPropertyValue(BORDER_WIDTH_VAR);

    actionsElement.style.display = this.captionBar ? '' : 'none';
    actionsElement.style.marginRight = (viewportWidth - panelWidth).toFixed(0) + "px";
    actionsElement.style.transform = `translate(${panelOffsetX.toFixed(0)}px, ${panelOffsetY.toFixed(0)}px)`;

    lastChild.style.setProperty(BORDER_WIDTH_VAR, (this.borderScale * Number.parseInt(borderWidth, 10)).toFixed(2));
    lastChild.style.borderWidth = `calc(1px * ${this.borderScale} * var(--border-height)) calc(1px * ${BORDER_WIDTH_VAR})`;
    lastChild.style.borderRadius = `calc(var(--tablet-border-radius) * ${this.borderScale})`;
    lastChild.style.borderImageWidth = `calc(22px * ${this.borderScale})`;
    lastChild.style.transform = `translate(${panelOffsetX.toFixed(0)}px, ${panelOffsetY.toFixed(0)}px)`;

    this.updateResizeOutline(mode, viewportWidth, viewportHeight, lastChild);
  }

  private getPanelLayout(mode: string, viewportWidth: number, viewportHeight: number) {
    const is2D = mode === '2D';
    const panelWidth = Math.floor(viewportWidth * (is2D ? this.widthRatio : 1));
    const panelHeight = Math.floor(viewportHeight * (is2D ? this.heightRatio : 1));
    const panelOffsetX = Math.floor(viewportWidth - panelWidth) * (is2D ? this.xRatio : 0);
    const panelOffsetY = Math.floor(viewportHeight - panelHeight) * (is2D ? this.yRatio : 0);

    return { panelWidth, panelHeight, panelOffsetX, panelOffsetY };
  }

  private applyResizeLayout() {
    const hidden = (document.body.firstElementChild as HTMLElement || null)?.classList.contains('panel-ui-actions--hidden') ?? true;
    const mode = this.props.settings.getSetting('mode').value === 0 ? '2D' : '3D';
    if (mode === '2D' && hidden) {
      return;
    }

    const orientation = this.props.settings.getSetting('orientationMode').value === 0 ? 'vertical' : 'horizontal';
    const viewportWidth = getComputedNumber(PANEL_WIDTH_VAR);
    const viewportHeight = getComputedNumber(PANEL_HEIGHT_VAR);
    const { panelWidth, panelHeight, panelOffsetX, panelOffsetY } =
      this.getPanelLayout(mode, viewportWidth, viewportHeight);

    this.applyPanelCssVariables(mode, orientation, panelWidth, panelHeight);
    this.applyIframeRootStyles(mode);
    this.applyPanelControls(mode, viewportWidth, viewportHeight, panelWidth, panelOffsetX, panelOffsetY);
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
          this.applyResizeLayout();
        }, RESIZE_DELAY_MS);
        this.resizeTimeouts.add(timeout);
      };

      window.addEventListener('resize', this.resizeCallback);
      const firstChild = document.body.querySelector(PANEL_UI_ACTIONS_SELECTOR);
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
    const resizing = this.resizing;
    if (!resizing || !this.resizeEnabled) {
      return;
    }

    event.stopPropagation();
    const originX = resizing.x ?? event.pageX;
    const originY = resizing.y ?? event.pageY;
    if (resizing.x === null || resizing.y === null) {
      resizing.x = originX;
      resizing.y = originY;
    }

    const deltaX = event.pageX - originX;
    const deltaY = event.pageY - originY;
    const panelWidth = getComputedNumber(PANEL_WIDTH_VAR);
    const panelHeight = getComputedNumber(PANEL_HEIGHT_VAR);

    if (resizing.type === 'move') {
      this.setPanelSize({
        __SET_PANEL_SIZE__: true,
        captionBar: this.captionBar,
        x: Math.max(0, Math.min(1.0, resizing.xRatio + deltaX / (panelWidth - resizing.widthRatio * panelWidth))),
        y: Math.max(0, Math.min(1.0, resizing.yRatio + deltaY / (panelHeight - resizing.heightRatio * panelHeight))),
        width: this.widthRatio,
        height: this.heightRatio,
        enabled: this.resizeEnabled,
        borderScale: this.borderScale,
        dpiScale: this.dpiScale,
        menuDpiScale: this.menuDpiScale
      });
      return;
    }

    const width = Math.max(0.1, Math.min(1.0, resizing.widthRatio + deltaX / panelWidth));
    const height = Math.max(0.1, Math.min(1.0, resizing.heightRatio + deltaY / panelHeight));
    const blankWidth = panelWidth - width * panelWidth;
    const oldBlankWidth = panelWidth - resizing.widthRatio * panelWidth;
    const x = blankWidth === 0 ? 0 : resizing.xRatio * oldBlankWidth / blankWidth;
    const blankHeight = panelHeight - height * panelHeight;
    const oldBlankHeight = panelHeight - resizing.heightRatio * panelHeight;
    const y = blankHeight === 0 ? 0 : resizing.yRatio * oldBlankHeight / blankHeight;

    this.setPanelSize({
      __SET_PANEL_SIZE__: true,
      captionBar: this.captionBar,
      x: Math.max(0, Math.min(1.0, x)),
      y: Math.max(0, Math.min(1.0, y)),
      enabled: this.resizeEnabled,
      borderScale: this.borderScale,
      dpiScale: this.dpiScale,
      menuDpiScale: this.menuDpiScale,
      width,
      height
    });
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

    const panel = document.body.querySelector<HTMLElement>(PANEL_UI_SELECTOR);
    const onBorder = Boolean(panel && event.currentTarget === panel && isOnPanelBorder(event, panel));
    this.setCanDrag(onBorder || (this.resizeEnabled && event.altKey));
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
    this.resizing = null;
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

  private isResizeGesture(event: MouseEvent): boolean {
    return event.ctrlKey && event.shiftKey && !event.altKey && event.button === 0;
  }

  private isMoveGesture(event: MouseEvent): boolean {
    return event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0;
  }

  private startResizeGesture(event: MouseEvent, type: 'resize' | 'move') {
    event.stopPropagation();
    event.preventDefault();

    // Hide the EFB to prevent it from capturing pointer events during resizing.
    const efb = document.body.querySelector(PANEL_UI_SELECTOR)!.firstChild as HTMLElement;
    this.hiddenResizeContent ??= {
      element: efb,
      display: efb.style.getPropertyValue('display'),
      priority: efb.style.getPropertyPriority('display')
    };
    efb.style.display = "none";

    this.resizing = {
      x: null,
      y: null,
      xRatio: this.xRatio,
      yRatio: this.yRatio,
      widthRatio: this.widthRatio,
      heightRatio: this.heightRatio,
      type
    };
  }

  private readonly mouseDownCallback = (event: MouseEvent) => {
    if (!this.resizeEnabled || !this.resizeCallback || this.resizing) {
      return;
    }

    if (this.isResizeGesture(event)) {
      this.startResizeGesture(event, 'resize');
    } else if (this.isMoveGesture(event)) {
      this.startResizeGesture(event, 'move');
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

    // The iframe document is replaced when the app reloads: follow it until the view is destroyed.
    this.inputFieldBridge.sync();
    this.inputBridgeSyncTimer = window.setInterval(() => {
      this.inputFieldBridge.sync();
    }, INPUT_BRIDGE_SYNC_INTERVAL_MS);

    const firstChild: HTMLElement | null = document.body.querySelector('.panel-ui-actions');
    const lastChild: HTMLElement | null = document.body.querySelector('.panel-ui');
    console.assert(firstChild !== null);
    console.assert(lastChild !== null);

    if (messageHandler === null) {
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
      messageHandler.subscribe("__SYNC_SETTINGS__", this.onSyncSettings.bind(this))
      messageHandler.subscribe("__TABLET_SHORTCUT__", this.onTabletShortcutMessage.bind(this))
      messageHandler.subscribe("__TABLET_JOYSTICK__", this.onTabletJoystickMessage.bind(this))
      messageHandler.subscribe("__OPEN_FILE__", this.onOpenFile.bind(this))
      messageHandler.subscribe("__SAVE_FILE__", this.onSaveFile.bind(this))
      messageHandler.subscribe("__PDF_PROCESSED__", this.onPdfProcessed.bind(this))
      messageHandler.subscribe("__REMOVE_RECORD__", this.onRemoveRecord.bind(this))
      messageHandler.subscribe("__SET_PANEL_SIZE__", this.onSetPanelSize.bind(this))
      messageHandler.subscribe("__GET_PANEL_SIZE__", this.onGetPanelSize.bind(this))
      messageHandler.subscribe("__SETTINGS__", this.props.manager.onSharedSettings.bind(this.props.manager))
    }
  }

}
