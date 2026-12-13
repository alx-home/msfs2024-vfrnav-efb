/*
MIT License

Copyright (c) 2013 Tim Ruffles

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

import { Config } from "../index";
export declare const enum DragOperationState {
    POTENTIAL = 0,
    STARTED = 1,
    ENDED = 2,
    CANCELLED = 3
}
export declare class DragOperationController {
    private _initialEvent;
    private _config;
    private _sourceNode;
    private _dragOperationEndedCb;
    private _dragOperationState;
    private _dragImage;
    private _dragImageTransforms;
    private _dragImagePageCoordinates;
    private _dragImageOffset;
    private _currentHotspotCoordinates;
    private _immediateUserSelection;
    private _currentDropTarget;
    private _dragDataStore;
    private _dataTransfer;
    private _currentDragOperation;
    private _initialTouch;
    private _touchMoveHandler;
    private _touchEndOrCancelHandler;
    private _lastTouchEvent;
    private _iterationLock;
    private _iterationIntervalId;
    constructor(_initialEvent: TouchEvent, _config: Config, _sourceNode: HTMLElement, _dragOperationEndedCb: (config: Config, event: TouchEvent, state: DragOperationState) => void);
    private _setup;
    private _cleanup;
    private _onTouchMove;
    private _onTouchEndOrCancel;
    private _dragAndDropProcessModelIteration;
    private _dragOperationEnded;
    private _finishDragOperation;
}
