import { NodeIDMaps } from "@engine/core/LogicInterfaces";

export enum WIDGET_TYPE {
    ENUM = 1,
    KEY,
    MOUSE_BTN,
    TEXT_AREA,
    DIRECTION,
    VAR_INFO,
};

type ToFromSaveData = {
    toSaveData?: (widgetData: unknown, idMaps: NodeIDMaps<symbol, number>)=>unknown;
    fromSaveData?: (widgetData: unknown, idMaps: NodeIDMaps<number, symbol>)=>unknown;
};

type WidgetEnumOptions = {
    stringItems?: Array<string>;
    items?: Array<{
        name: string,
        id: symbol | number | string,
        value: unknown,
        thumbnail?: ImageData,
    }>;
    showSearch?: boolean;
    showThumbnail?: boolean;
};

export type WidgetEnum = {
    type: WIDGET_TYPE.ENUM;
    data: unknown;
    options: WidgetEnumOptions;
};

export type WidgetKey = {
    type: WIDGET_TYPE.KEY;
    data: {
        code: string | null;
        key: string | null;
    };
};

export type WidgetTextArea = {
    type: WIDGET_TYPE.TEXT_AREA;
    data: string;
};

export type WidgetDirection = {
    type: WIDGET_TYPE.DIRECTION;
    data: [number, number];
};

type WidgetVarInfoOptions = {
    name: string;
    type: string;
    isGlobal: boolean;
};

export type WidgetVarInfo = {
    type: WIDGET_TYPE.VAR_INFO;
    options?: WidgetVarInfoOptions;
};

export type Widget = (
    WidgetEnum |
    WidgetKey |
    WidgetTextArea |
    WidgetDirection |
    WidgetVarInfo
) & ToFromSaveData;
