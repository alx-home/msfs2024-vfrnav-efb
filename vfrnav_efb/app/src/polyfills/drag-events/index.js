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
/* eslint-disable no-empty */
/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable getter-return */
/* eslint-disable no-undef */
const TEXT_NODE_TYPE = 3;
const ALLOWED_EFFECT_LINK_INDEX = 7;
const ALLOWED_EFFECT_MOVE_INDEX = 6;
const DRAG_OPERATION_COPY_INDEX = 3;
const DRAG_STATE_CANCELLED = 3;
const DRAG_STATE_OPERATION = 2;
const ALLOWED_EFFECT_COPY_INDEX = 1;
const DRAG_STATE_END_PHASE = 3;


var CLASS_PREFIX = "dnd-poly-";
var CLASS_DRAG_IMAGE = CLASS_PREFIX + "drag-image";
var CLASS_DRAG_IMAGE_SNAPBACK = CLASS_PREFIX + "snapback";
var CLASS_DRAG_OPERATION_ICON = CLASS_PREFIX + "icon";
var EVENT_PREFIX = "dnd-poly-";
var EVENT_DRAG_DRAGSTART_PENDING = EVENT_PREFIX + "dragstart-pending";
var EVENT_DRAG_DRAGSTART_CANCEL = EVENT_PREFIX + "dragstart-cancel";
var ALLOWED_EFFECTS = ["none", "copy", "copyLink", "copyMove", "link", "linkMove", "move", "all"];
var DROP_EFFECTS = ["none", "copy", "move", "link"];

function detectFeatures() {
    var isBlinkEngine = !!(window.chrome) || /chrome/i.test(navigator.userAgent);
    return {
        dragEvents: ("ondragstart" in document.documentElement),
        draggable: ("draggable" in document.documentElement),
        userAgentSupportingNativeDnD: !((/iPad|iPhone|iPod|Android/.test(navigator.userAgent))
            ||
            (isBlinkEngine && ("ontouchstart" in document.documentElement)))
    };
}
export function supportsPassiveEventListener() {
    var supportsPassiveEventListeners = false;
    try {
        var opts = Object.defineProperty({}, "passive", {
            get() {
                supportsPassiveEventListeners = true;
            }
        });
        window.addEventListener("test", null, opts);
    }
    catch {
        // Passive options are optional on older engines; the feature probe simply fails.
    }
    return supportsPassiveEventListeners;
}

var supportsPassive = supportsPassiveEventListener();
function isDOMElement(object) {
    return object?.tagName;
}
function addDocumentListener(ev, handler, passive) {
    if (passive === void 0) { passive = true; }
    if (supportsPassive) {
        document.addEventListener(ev, handler, { passive });
    } else {
        document.addEventListener(ev, handler, false);
    }
}
function removeDocumentListener(ev, handler) {
    document.removeEventListener(ev, handler);
}
function prepareNodeCopyAsDragImage(srcNode, dstNode) {
    if (srcNode.nodeType === 1) {
        var cs = getComputedStyle(srcNode);
        for (const csName of Array.from(cs)) {
            dstNode.style.setProperty(csName, cs.getPropertyValue(csName), cs.getPropertyPriority(csName));
        }
        dstNode.style.pointerEvents = "none";
        dstNode.removeAttribute("id");
        dstNode.removeAttribute("class");
        dstNode.removeAttribute("draggable");
        if (dstNode.nodeName === "CANVAS") {
            var canvasSrc = srcNode;
            var canvasDst = dstNode;
            var canvasSrcImgData = canvasSrc.getContext("2d").getImageData(0, 0, canvasSrc.width, canvasSrc.height);
            canvasDst.getContext("2d").putImageData(canvasSrcImgData, 0, 0);
        }
    }
    if (srcNode.hasChildNodes()) {
        for (var i = 0; i < srcNode.childNodes.length; i++) {
            prepareNodeCopyAsDragImage(srcNode.childNodes[i], dstNode.childNodes[i]);
        }
    }
    removePointerEventsFromShadoDomChildNodes(dstNode);
}
function removePointerEventsFromShadoDomChildNodes(node) {
    if (node instanceof HTMLElement) {
        node.style.pointerEvents = "none";
    }
    if (node.children?.length) {
        for (const child of node.children) {
            removePointerEventsFromShadoDomChildNodes(child);
        }
    }
    if (node.shadowRoot?.children.length) {
        for (const child of node.shadowRoot.children) {
            removePointerEventsFromShadoDomChildNodes(child);
        }
    }
}
function createDragImage(sourceNode) {
    var dragImage = sourceNode.cloneNode(true);
    prepareNodeCopyAsDragImage(sourceNode, dragImage);
    return dragImage;
}
function updateCentroidCoordinatesOfTouchesIn(coordinateProp, event, outPoint) {
    outPoint.x = event[coordinateProp + "X"];
    outPoint.y = event[coordinateProp + "Y"];
}
var TRANSFORM_CSS_VENDOR_PREFIXES = ["", "-webkit-"];
function extractTransformStyles(sourceNode) {
    return TRANSFORM_CSS_VENDOR_PREFIXES.map(function (prefix) {
        var transform = sourceNode.style[prefix + "transform"];
        if (!transform || transform === "none") {
            return "";
        }
        return transform.replace(/translate\([^,)]*,[^,)]*\)\s*/g, "");
    });
}
function translateElementToPoint(element, pnt, originalTransforms, offset, centerOnCoordinates) {
    if (centerOnCoordinates === void 0) { centerOnCoordinates = true; }
    var { x, y } = pnt;
    if (offset) {
        x += offset.x;
        y += offset.y;
    }
    if (centerOnCoordinates) {
        x -= (Number.parseInt(element.offsetWidth, 10) / 2);
        y -= (Number.parseInt(element.offsetHeight, 10) / 2);
    }
    var translate = `translate3d(${x}px,${y}px, 0)`;
    for (const [index, prefix] of TRANSFORM_CSS_VENDOR_PREFIXES.entries()) {
        var transformProp = `${prefix}transform`;
        element.style[transformProp] = `${translate} ${originalTransforms[index]}`;
    }
}
function applyDragImageSnapback(sourceEl, dragImage, dragImageTransforms, transitionEndCb) {
    var cs = getComputedStyle(sourceEl);
    if (cs.visibility === "hidden" || cs.display === "none") {
        transitionEndCb();
        return;
    }
    dragImage.classList.add(CLASS_DRAG_IMAGE_SNAPBACK);
    var csDragImage = getComputedStyle(dragImage);
    var durationInS = Number.parseFloat(csDragImage.transitionDuration);
    if (Number.isNaN(durationInS) || durationInS === 0) {
        transitionEndCb();
        return;
    }
    var rect = sourceEl.getBoundingClientRect();
    var pnt = {
        x: rect.left,
        y: rect.top
    };
    pnt.x += (document.body.scrollLeft || document.documentElement.scrollLeft);
    pnt.y += (document.body.scrollTop || document.documentElement.scrollTop);
    pnt.x -= Number.parseInt(cs.marginLeft, 10);
    pnt.y -= Number.parseInt(cs.marginTop, 10);
    var delayInS = Number.parseFloat(csDragImage.transitionDelay);
    var durationInMs = Math.round((durationInS + delayInS) * 1000);
    translateElementToPoint(dragImage, pnt, dragImageTransforms, undefined, false);
    setTimeout(transitionEndCb, durationInMs);
}

var DataTransfer = class dataTransfer {
    constructor(_dataStore, _setDragImageHandler) {
        this._dataStore = _dataStore;
        this._setDragImageHandler = _setDragImageHandler;
        this._dropEffect = DROP_EFFECTS[0];
    }
    get dropEffect() {
        return this._dropEffect;
    }
    set dropEffect(value) {
        if (this._dataStore.mode !== 0
            && ALLOWED_EFFECTS.includes(value)) {
            this._dropEffect = value;
        }
    }
    get types() {
        if (this._dataStore.mode !== 0) {
            return Object.freeze(this._dataStore.types);
        }
        return undefined;
    }
    get effectAllowed() {
        return this._dataStore.effectAllowed;
    }
    set effectAllowed(value) {
        if (this._dataStore.mode === 2
            && ALLOWED_EFFECTS.includes(value)) {
            this._dataStore.effectAllowed = value;
        }
    }
    setData(type, data) {
        if (this._dataStore.mode === 2) {
            if (type.includes(" ")) {
                throw new Error("illegal arg: type contains space");
            }
            this._dataStore.data[type] = data;
            if (!this._dataStore.types.includes(type)) {
                this._dataStore.types.push(type);
            }
        }
    }
    getData(type) {
        if (this._dataStore.mode === 1
            || this._dataStore.mode === 2) {
            return this._dataStore.data[type] || "";
        }
        return "";
    }
    clearData(format) {
        if (this._dataStore.mode === 2) {
            if (format && this._dataStore.data[format]) {
                delete this._dataStore.data[format];
                const index = this._dataStore.types.indexOf(format);
                if (index > -1) {
                    this._dataStore.types.splice(index, 1);
                }
                return;
            }
            this._dataStore.data = {};
            this._dataStore.types = [];
        }
    }
    setDragImage(image, x, y) {
        if (this._dataStore.mode === 2) {
            this._setDragImageHandler(image, x, y);
        }
    }
};

function tryFindDraggableTarget(event) {
    for (const element of event.composedPath()) {
        let el = element;
        while (el) {
            if (el.draggable === true) {
                return el;
            }
            if (el.draggable !== false && el.getAttribute?.("draggable") === "true") {
                return el;
            }
            el = el.parentNode;
            if (el === document.body) {
                break;
            }
        }
    }
    return undefined;
}
function determineDropEffect(effectAllowed, sourceNode) {
    if (!effectAllowed) {
        if (sourceNode.nodeType === TEXT_NODE_TYPE && sourceNode.tagName === "A") {
            return DROP_EFFECTS[DRAG_OPERATION_COPY_INDEX];
        }
        return DROP_EFFECTS[1];
    }
    if (effectAllowed === ALLOWED_EFFECTS[0]) {
        return DROP_EFFECTS[0];
    }
    if (effectAllowed.indexOf(ALLOWED_EFFECTS[ALLOWED_EFFECT_COPY_INDEX]) === 0 || effectAllowed === ALLOWED_EFFECTS[ALLOWED_EFFECT_LINK_INDEX]) {
        return DROP_EFFECTS[1];
    }
    if (effectAllowed.indexOf(ALLOWED_EFFECTS[4]) === 0) {
        return DROP_EFFECTS[DRAG_OPERATION_COPY_INDEX];
    }
    if (effectAllowed === ALLOWED_EFFECTS[ALLOWED_EFFECT_MOVE_INDEX]) {
        return DROP_EFFECTS[2];
    }
    return DROP_EFFECTS[1];
}
function createDragEventFromTouch(targetElement, e, type, cancelable, _window, dataTransfer, relatedTarget) {
    if (relatedTarget === void 0) { relatedTarget = null; }
    var dndEvent = new Event(type, {
        bubbles: true,
        cancelable
    });
    dndEvent.dataTransfer = dataTransfer;
    dndEvent.relatedTarget = relatedTarget;
    dndEvent.screenX = e.screenX;
    dndEvent.screenY = e.screenY;
    dndEvent.clientX = e.clientX;
    dndEvent.clientY = e.clientY;
    dndEvent.pageX = e.pageX;
    dndEvent.pageY = e.pageY;
    var targetRect = targetElement.getBoundingClientRect();
    dndEvent.offsetX = dndEvent.clientX - targetRect.left;
    dndEvent.offsetY = dndEvent.clientY - targetRect.top;
    return dndEvent;
}
function dispatchDragEvent(dragEvent, targetElement, touchEvent, dataStore, dataTransfer, cancelable, relatedTarget) {
    if (cancelable === void 0) { cancelable = true; }
    if (relatedTarget === void 0) { relatedTarget = null; }
    var leaveEvt = createDragEventFromTouch(targetElement, touchEvent, dragEvent, cancelable, document.defaultView, dataTransfer, relatedTarget);
    var cancelled = !targetElement.dispatchEvent(leaveEvt);
    dataStore.mode = 0;
    return cancelled;
}
const DRAG_OPERATIONS = [
    { drop: DROP_EFFECTS[1], prefix: DROP_EFFECTS[1], marker: null },
    { drop: DROP_EFFECTS[DRAG_OPERATION_COPY_INDEX], prefix: DROP_EFFECTS[DRAG_OPERATION_COPY_INDEX], marker: "Link" },
    { drop: DROP_EFFECTS[2], prefix: DROP_EFFECTS[2], marker: "Move" },
];
function determineDragOperation(effectAllowed, dropEffect) {
    if (!effectAllowed || effectAllowed === ALLOWED_EFFECTS[ALLOWED_EFFECT_LINK_INDEX]) {
        return dropEffect;
    }
    const operation = DRAG_OPERATIONS.find(candidate =>
        candidate.drop === dropEffect
        && (effectAllowed.indexOf(candidate.prefix) === 0
            || (candidate.marker !== null && effectAllowed.includes(candidate.marker))));
    return operation?.drop ?? DROP_EFFECTS[0];
}
function elementFromPoint(x, y) {
    var el = document.elementFromPoint(x, y);
    if (el) {
        while (el.shadowRoot) {
            var customEl = el.shadowRoot.elementFromPoint(x, y);
            if (customEl === null || customEl === el) {
                break;
            }
            el = customEl;
        }
        return el;
    }
    return undefined;
}

var DragOperationController = class dragOperationController {
    constructor(_initialEvent, _config, _sourceNode, _dragOperationEndedCb) {
        this._initialEvent = _initialEvent;
        this._config = _config;
        this._sourceNode = _sourceNode;
        this._dragOperationEndedCb = _dragOperationEndedCb;
        this._dragOperationState = 0;
        this._immediateUserSelection = null;
        this._currentDropTarget = null;
        this._lastTouchEvent = _initialEvent;
        this._touchMoveHandler = this._onTouchMove.bind(this);
        this._touchEndOrCancelHandler = this._onTouchEndOrCancel.bind(this);
        addDocumentListener("pointermove", this._touchMoveHandler, false);
        addDocumentListener("pointerup", this._touchEndOrCancelHandler, false);
        addDocumentListener("pointercancel", this._touchEndOrCancelHandler, false);
    }
    _setup() {
        this._dragOperationState = 1;
        this._currentDragOperation = DROP_EFFECTS[0];
        this._dragDataStore = {
            data: {},
            effectAllowed: null,
            mode: 3,
            types: [],
        };
        this._currentHotspotCoordinates = {
            x: null,
            y: null
        };
        this._dragImagePageCoordinates = {
            x: null,
            y: null
        };
        var dragImageSrc = this._sourceNode;
        this._dataTransfer = new DataTransfer(this._dragDataStore, (element, x, y) => {
            dragImageSrc = element;
            if (typeof x === "number" || typeof y === "number") {
                this._dragImageOffset = {
                    x: x || 0,
                    y: y || 0
                };
            }
        });
        this._dragDataStore.mode = 2;
        this._dataTransfer.dropEffect = DROP_EFFECTS[0];
        if (dispatchDragEvent("dragstart", this._sourceNode, this._lastTouchEvent, this._dragDataStore, this._dataTransfer)) {
            this._dragOperationState = 3;
            this._cleanup();
            return false;
        }
        updateCentroidCoordinatesOfTouchesIn("page", this._lastTouchEvent, this._dragImagePageCoordinates);
        const dragImage = this._config.dragImageSetup(dragImageSrc);
        this._dragImageTransforms = extractTransformStyles(dragImage);
        dragImage.style.position = "absolute";
        dragImage.style.left = "0px";
        dragImage.style.top = "0px";
        dragImage.style.zIndex = "999999";
        dragImage.classList.add(CLASS_DRAG_IMAGE, CLASS_DRAG_OPERATION_ICON);
        this._dragImage = dragImage;
        this._dragImageOffset ??= this._computeDragImageOffset(dragImageSrc);
        translateElementToPoint(this._dragImage, this._dragImagePageCoordinates, this._dragImageTransforms, this._dragImageOffset, this._config.dragImageCenterOnTouch);
        document.body.appendChild(this._dragImage);
        this._iterationIntervalId = window.setInterval(() => {
            if (this._iterationLock) {
                return;
            }
            this._iterationLock = true;
            this._dragAndDropProcessModelIteration();
            this._iterationLock = false;
        }, this._config.iterationInterval);
        return true;
    }
    _computeDragImageOffset(dragImageSrc) {
        if (this._config.dragImageOffset) {
            return {
                x: this._config.dragImageOffset.x,
                y: this._config.dragImageOffset.y
            };
        }

        const computedStyle = getComputedStyle(dragImageSrc);
        if (this._config.dragImageCenterOnTouch) {
            return {
                x: 0 - Number.parseInt(computedStyle.marginLeft, 10),
                y: 0 - Number.parseInt(computedStyle.marginTop, 10)
            };
        }

        const targetRect = dragImageSrc.getBoundingClientRect();
        return {
            x: targetRect.left - this._initialEvent.clientX - Number.parseInt(computedStyle.marginLeft, 10) + targetRect.width / 2,
            y: targetRect.top - this._initialEvent.clientY - Number.parseInt(computedStyle.marginTop, 10) + targetRect.height / 2
        };
    }
    _cleanup() {
        if (this._iterationIntervalId) {
            clearInterval(this._iterationIntervalId);
            this._iterationIntervalId = null;
        }
        removeDocumentListener("pointermove", this._touchMoveHandler);
        removeDocumentListener("pointerend", this._touchEndOrCancelHandler);
        removeDocumentListener("pointercancel", this._touchEndOrCancelHandler);
        if (this._dragImage) {
            this._dragImage.remove();
            this._dragImage = null;
        }
        this._dragOperationEndedCb(this._config, this._lastTouchEvent, this._dragOperationState);
    }
    _onTouchMove(event) {
        this._lastTouchEvent = event;
        if (this._dragOperationState === 0) {
            let startDrag = true;
            if (this._config.dragStartConditionOverride) {
                try {
                    startDrag = this._config.dragStartConditionOverride(event);
                }
                catch (e) {
                    console.info("dnd-poly: error in dragStartConditionOverride hook: " + e);
                    startDrag = false;
                }
            }

            if (!startDrag) {
                this._cleanup();
                return;
            }
            if (this._setup() === true) {
                this._initialEvent.preventDefault();
                event.preventDefault();
            }
            return;
        }
        event.preventDefault();
        updateCentroidCoordinatesOfTouchesIn("client", event, this._currentHotspotCoordinates);
        updateCentroidCoordinatesOfTouchesIn("page", event, this._dragImagePageCoordinates);
        if (this._config.dragImageTranslateOverride) {
            try {
                var handledDragImageTranslate = false;
                this._config.dragImageTranslateOverride(event, {
                    x: this._currentHotspotCoordinates.x,
                    y: this._currentHotspotCoordinates.y
                }, this._immediateUserSelection, (offsetX, offsetY) => {
                    if (!this._dragImage) {
                        return;
                    }
                    handledDragImageTranslate = true;
                    this._currentHotspotCoordinates.x += offsetX;
                    this._currentHotspotCoordinates.y += offsetY;
                    this._dragImagePageCoordinates.x += offsetX;
                    this._dragImagePageCoordinates.y += offsetY;
                    translateElementToPoint(this._dragImage, this._dragImagePageCoordinates, this._dragImageTransforms, this._dragImageOffset, this._config.dragImageCenterOnTouch);
                });
                if (handledDragImageTranslate) {
                    return;
                }
            }
            catch (e) {
                console.info("dnd-poly: error in dragImageTranslateOverride hook: " + e);
            }
        }
        translateElementToPoint(this._dragImage, this._dragImagePageCoordinates, this._dragImageTransforms, this._dragImageOffset, this._config.dragImageCenterOnTouch);
    }
    _onTouchEndOrCancel(event) {
        if (this._config.dragImageTranslateOverride) {
            try {
                this._config.dragImageTranslateOverride(undefined, undefined, undefined, function () {
                });
            }
            catch (e) {
                console.info("dnd-poly: error in dragImageTranslateOverride hook: " + e);
            }
        }
        if (this._dragOperationState === 0) {
            this._cleanup();
            return;
        }
        event.preventDefault();
        if (event.type === "pointercancel") {
            this._dragOperationState = DRAG_STATE_CANCELLED;
        } else {
            this._dragOperationState = DRAG_STATE_OPERATION;
        }
    }
    _cancelDrag() {
        var dragFailed = this._dragOperationEnded(this._dragOperationState);
        if (dragFailed) {
            applyDragImageSnapback(this._sourceNode, this._dragImage, this._dragImageTransforms, () => {
                this._finishDragOperation();
            });
            return;
        }
        this._finishDragOperation();
    }
    _dragAndDropProcessModelIteration() {
        var previousDragOperation = this._currentDragOperation;
        var dragCancelled = this._dispatchDragStart();
        if (dragCancelled || this._dragOperationState === DRAG_STATE_OPERATION || this._dragOperationState === DRAG_STATE_CANCELLED) {
            this._cancelDrag();
            return;
        }

        var newUserSelection = this._config.elementFromPoint(this._currentHotspotCoordinates.x, this._currentHotspotCoordinates.y);
        var previousTargetElement = this._currentDropTarget;

        this._updateUserSelection(newUserSelection);

        if (previousTargetElement !== this._currentDropTarget && isDOMElement(previousTargetElement)) {
            this._setDropEffect(DROP_EFFECTS[0]);
            dispatchDragEvent("dragleave", previousTargetElement, this._lastTouchEvent, this._dragDataStore, this._dataTransfer, false, this._currentDropTarget);
        }

        this._updateDropTargets();
        this._updateDragImageClass(previousDragOperation);
    }

    _dispatchDragStart() {
        this._dragDataStore.mode = 3;
        this._dataTransfer.dropEffect = DROP_EFFECTS[0];
        var dragCancelled = dispatchDragEvent("drag", this._sourceNode, this._lastTouchEvent, this._dragDataStore, this._dataTransfer);

        if (dragCancelled) {
            this._currentDragOperation = DROP_EFFECTS[0];
        }

        return dragCancelled;
    }

    _updateUserSelection(newUserSelection) {
        if (newUserSelection === this._immediateUserSelection || newUserSelection === this._currentDropTarget) {
            return;
        }
        this._immediateUserSelection = newUserSelection;
        if (this._currentDropTarget !== null) {
            this._setDropEffect(DROP_EFFECTS[0]);
            dispatchDragEvent("dragexit", this._currentDropTarget, this._lastTouchEvent, this._dragDataStore, this._dataTransfer, false);
        }
        this._updateNewDropTarget();
    }
    _updateNewDropTarget() {
        if (this._immediateUserSelection === null) {
            this._currentDropTarget = this._immediateUserSelection;
            return;
        }
        this._setDropEffect(determineDropEffect(this._dragDataStore.effectAllowed, this._sourceNode));
        if (dispatchDragEvent("dragenter", this._immediateUserSelection, this._lastTouchEvent, this._dragDataStore, this._dataTransfer)) {
            this._currentDropTarget = this._immediateUserSelection;
            this._currentDragOperation = determineDragOperation(this._dataTransfer.effectAllowed, this._dataTransfer.dropEffect);
        }
        else if (this._immediateUserSelection !== document.body) {
            this._currentDropTarget = document.body;
        }
        else {
            // The body is already the fallback drop target.
        }
    }
    _updateDropTargets() {
        if (isDOMElement(this._currentDropTarget)) {
            this._setDropEffect(determineDropEffect(this._dragDataStore.effectAllowed, this._sourceNode));
            if (dispatchDragEvent("dragover", this._currentDropTarget, this._lastTouchEvent, this._dragDataStore, this._dataTransfer) === false) {
                this._currentDragOperation = DROP_EFFECTS[0];
            }
            else {
                this._currentDragOperation = determineDragOperation(this._dataTransfer.effectAllowed, this._dataTransfer.dropEffect);
            }
        }
    }
    _updateDragImageClass(previousDragOperation) {
        if (previousDragOperation !== this._currentDragOperation) {
            this._dragImage.classList.remove(CLASS_PREFIX + previousDragOperation);
        }
        this._dragImage.classList.add(CLASS_PREFIX + this._currentDragOperation);
    }
    _setDropEffect(dropEffect) {
        this._dragDataStore.mode = 3;
        this._dataTransfer.dropEffect = dropEffect;
    }
    _dragOperationEnded(state) {
        var dragFailed = (this._currentDragOperation === DROP_EFFECTS[0]
            || this._currentDropTarget === null
            || state === DRAG_STATE_CANCELLED);
        if (dragFailed) {
            this._cancelDropTarget();
        }
        else {
            this._completeDrop();
        }
        return dragFailed;
    }
    _cancelDropTarget() {
        if (isDOMElement(this._currentDropTarget)) {
            this._setDropEffect(DROP_EFFECTS[0]);
            dispatchDragEvent("dragleave", this._currentDropTarget, this._lastTouchEvent, this._dragDataStore, this._dataTransfer, false);
        }
    }
    _completeDrop() {
        if (!isDOMElement(this._currentDropTarget)) {
            return;
        }

        this._dragDataStore.mode = 1;
        this._dataTransfer.dropEffect = this._currentDragOperation;
        if (dispatchDragEvent("drop", this._currentDropTarget, this._lastTouchEvent, this._dragDataStore, this._dataTransfer) ===
            true) {
            this._currentDragOperation = this._dataTransfer.dropEffect;
        }
        else {
            this._currentDragOperation = DROP_EFFECTS[0];
        }
    }
    _finishDragOperation() {
        this._setDropEffect(this._currentDragOperation);
        dispatchDragEvent("dragend", this._sourceNode, this._lastTouchEvent, this._dragDataStore, this._dataTransfer, false);
        this._dragOperationState = 2;
        this._cleanup();
    }
};

var config = {
    iterationInterval: 150,
    dragImageSetup: createDragImage,
    tryFindDraggableTarget,
    elementFromPoint
};
var activeDragOperation;
function onTouchstart(e) {
    if (activeDragOperation) {
        activeDragOperation._cancelDrag();
    }

    var dragTarget = config.tryFindDraggableTarget(e);
    if (!dragTarget) {
        return;
    }
    try {
        activeDragOperation = new DragOperationController(e, config, dragTarget, dragOperationEnded);
    }
    catch (err) {
        dragOperationEnded(config, e, DRAG_STATE_END_PHASE);
        throw err;
    }
}


function createEvent(type, originalEvent, params, bubbles) {
    const pointerEventProperties = 'screenX screenY clientX clientY pageX pageY ctrlKey shiftKey altKey metaKey relatedTarget detail button buttons pointerId pointerType width height pressure tiltX tiltY isPrimary'.split(' ');
    var pointerEvent, i;

    pointerEvent = new UIEvent(type, { view: window, bubbles });

    i = pointerEventProperties.length;
    while (i > 0) {
        i -= 1;
        Object.defineProperty(pointerEvent, pointerEventProperties[i], {
            value: params[pointerEventProperties[i]],
            writable: false
        });
    }

    Object.defineProperty(pointerEvent, 'originalEvent', {
        value: originalEvent,
        writable: false
    });

    Object.defineProperty(pointerEvent, 'preventDefault', {
        value: originalEvent.preventDefault,
        writable: false
    });

    return pointerEvent;
};

var dragPending = null;

function onDelayTouchCancel(_evt) {
    if (dragPending) {
        dragPending.cancel();
    }
}

function onDelayTouchstart(_evt) {
    if (dragPending) {
        return;
    }

    if (activeDragOperation) {
        activeDragOperation._cancelDrag();
    }

    var heldItem = function () {
        if (dragPending) {
            dragPending.el.dispatchEvent(dragPending.evt);
            dragPending.clear();
        }
    };
    if (_evt.target) {
        _evt.target.dispatchEvent(new CustomEvent(EVENT_DRAG_DRAGSTART_PENDING, { bubbles: true, cancelable: true }));
    }

    dragPending = {
        evt: createEvent("pointerdownDelayed", _evt, _evt, _evt.bubbles),
        el: _evt.target,
        currentTarget: _evt.currentTarget,
        timer: window.setTimeout(heldItem, config.holdToDrag),
        cancel: () => {
            if (dragPending.el) {
                dragPending.el.dispatchEvent(new CustomEvent(EVENT_DRAG_DRAGSTART_CANCEL, { bubbles: true, cancelable: true }));
            }
            clearTimeout(dragPending.timer);
            dragPending.clear();
        },
        clear: () => {
            dragPending = null;
        }
    };
}

function dragOperationEnded(_config, event, state) {
    if (state === 0 && _config.defaultActionOverride) {
        try {
            _config.defaultActionOverride(event);
            if (event.defaultPrevented) {
            }
        }
        catch (e) {
            console.info("dnd-poly: error in defaultActionOverride: " + e);
        }
    }
    activeDragOperation = null;
}
export function polyfill(override) {
    if (override) {
        for (const key of Object.keys(override)) {
            config[key] = override[key];
        }
    }
    if (!config.forceApply) {
        var detectedFeatures = detectFeatures();
        if (detectedFeatures.userAgentSupportingNativeDnD
            && detectedFeatures.draggable
            && detectedFeatures.dragEvents) {
            return false;
        }
    }
    if (config.holdToDrag) {
        addDocumentListener("pointerup", onDelayTouchCancel, false);
        addDocumentListener("pointercancel", onDelayTouchCancel, false);
        addDocumentListener("scroll", onDelayTouchCancel, false);
        addDocumentListener("pointerdown", onDelayTouchstart, false);
        addDocumentListener("pointerdownDelayed", onTouchstart, false);
    }
    else {
        addDocumentListener("pointerdown", onTouchstart, false);
    }
    return true;
}


//# sourceMappingURL=index.js.map
