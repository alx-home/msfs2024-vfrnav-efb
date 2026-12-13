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

/* eslint-disable @typescript-eslint/no-explicit-any */
export declare const enum DragDataStoreMode {
    _DISCONNECTED = 0,
    READONLY = 1,
    READWRITE = 2,
    PROTECTED = 3
}
export interface DragDataStore {
    mode: DragDataStoreMode;
    data: {
        [type: string]: any;
    };
    types: Array<string>;
    effectAllowed: string;
}
export declare class DataTransfer {
    private _dataStore;
    private _setDragImageHandler;
    private _dropEffect;
    get dropEffect(): string;
    set dropEffect(value: string);
    get types(): ReadonlyArray<string>;
    get effectAllowed(): string;
    set effectAllowed(value: string);
    constructor(_dataStore: DragDataStore, _setDragImageHandler: (image: Element, x: number, y: number) => void);
    setData(type: string, data: string): void;
    getData(type: string): string;
    clearData(format?: string): void;
    setDragImage(image: Element, x: number, y: number): void;
}
