import type {
    Sprite,
    Game_Object,
    iEngineLogic,
    iEditorLogic,
    Room,
    SpriteSave,
    GameObjectSave,
    RoomSave,
    LogicSave,
} from './core';

export type ActionCallbackData = {actionType: Symbol | number};
export type ActionCallback = (data: ActionCallbackData, commit?: boolean) => (ActionCallbackData | void);

export type AssetMap = {
    sprite: Map<symbol, Sprite>,
    object: Map<symbol, Game_Object>,
    engineLogic?: Map<symbol, iEngineLogic>
    editorLogic?: Map<symbol, iEditorLogic>
    room?: Map<symbol, Room>,
}

export type tSerializedGameData = {
    projectName: string,
    editor_version: string,
    selectedRoomId: number | null,
    startRoom: number | null,
    sprites: SpriteSave[],
    objects: GameObjectSave[],
    rooms: RoomSave[],
    logic: LogicSave[],
}
