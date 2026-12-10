import Tool_Base from './Tool_Base';
import { RoomMainEventBus, ROOM_ACTION } from '../RoomMain.vue';
import type { iActionArguments } from '../RoomMain.vue';
import { useRoomEditorStore, ROOM_TOOL_TYPE } from '@/stores/RoomEditor';
import { useI18nStore } from '@/stores/I18n';
import Core from '@/core';
import type { imEvent } from '../RoomEditWindow.vue';

const { Vec2 } = Core;
type Vec2 = Core.Vec2;

export type AddProps = {actionType: ROOM_ACTION.ADD, newInstance?: Core.Instance_Base, instRefList?: Core.Instance_Base[], pos?: Vec2};
export type ExitAddProps = {actionType: ROOM_ACTION.EXIT_ADD, exitRef?: Core.Instance_Exit, pos: Readonly<Vec2>};

export function useAdd(args: iActionArguments){

    const roomEditorStore = useRoomEditorStore();
    const { t } = useI18nStore();

    class Add_Brush extends Tool_Base {
        private _mouseDown = false;
        private _curCell: Vec2 | null = null;

        private _instanceFromAsset(pos: Vec2): Core.Instance_Base | null {
            const asset = args.props.selectedAsset;

            switch (asset.category_ID){
                case Core.CATEGORY_ID.SPRITE:
                    const sprite = asset as Core.Sprite;
                    return new Core.Instance_Sprite(Symbol(), pos, sprite);
                case Core.CATEGORY_ID.OBJECT:
                    const object = asset as Core.Game_Object;
                    return new Core.Instance_Object(Symbol(), pos!, object);
                case Core.CATEGORY_ID.LOGIC:
                    const logicName = asset.name;
                    const logicId = asset.id;
                    return new Core.Instance_Logic(Symbol(), pos, logicId, logicName);
                default:
                    return null;
            }
        }

        private _instanceFromCopy(pos: Readonly<Vec2>): Core.Instance_Base | null {
            const selectedInstance = args.editorSelection.value;

            if (!selectedInstance) return null;

            const newInstance = selectedInstance.clone();
            newInstance.id = Symbol();
            newInstance.name = '';
            newInstance.pos.copy(pos);

            return newInstance;
        }

        private _getInstancesAtPos(cell: Vec2, id: symbol): Core.Instance_Base[] {
            return args.props.selectedRoom.getInstancesInRadius(cell, 0)
                .filter(inst =>{
                    const samePos = inst.pos.equalTo(cell);
                    const assetSource = inst.sourceId == id;
                    return samePos && assetSource;
                });
        }

        override mouseMove(mEvent: imEvent): void {
            const sourceId = roomEditorStore.addBrushCopy ?
                args.editorSelection?.value?.id : args.props.selectedAsset?.id;

            if (sourceId == undefined) return;

            const instancesInCell = roomEditorStore.addBrushOverlap ? [] : this._getInstancesAtPos(mEvent.worldCell, sourceId);
            const newCell = this._curCell ? !this._curCell.equalTo(mEvent.worldCell) : true;

            if (this._mouseDown && newCell && !instancesInCell.length){
                const createFunc = roomEditorStore.addBrushCopy ? this._instanceFromCopy : this._instanceFromAsset;
                const newInstance = createFunc(mEvent.worldCell)!;
                const data = {actionType: ROOM_ACTION.ADD, newInstance, pos: mEvent.worldCell} as AddProps;

                if (roomEditorStore.addBrushDepth != null){
                    newInstance.zDepthOverride = roomEditorStore.addBrushDepth;
                }

                actionAdd(data, false);
                this._curCell = mEvent.worldCell.clone();
            }
        }

        override mouseDown(mEvent: imEvent): void {
            this._mouseDown = true;
            this.mouseMove(mEvent);
            this._curCell = mEvent.worldCell.clone();
        }

        override mouseUp(): void {
            actionAdd({actionType: ROOM_ACTION.ADD}, true);
            this._mouseDown = false;
            this._curCell = null;
        }
    }

    class Add_Exit extends Tool_Base {
        override mouseDown(mEvent: imEvent): void {
            const exitAtCursor = args.props.selectedRoom.getInstancesInRadius(mEvent.worldCell, 0)
                .find(e => e.pos.equalTo(mEvent.worldCell) && e.TYPE == Core.INSTANCE_TYPE.EXIT);

            if (exitAtCursor){
                args.editorSelection.value = exitAtCursor;
            }
            else{
                const data = {actionType: ROOM_ACTION.ADD, pos: mEvent.worldCell} as AddProps;
                args.editorSelection.value = actionExitAdd(data).exitRef;
            }
        }
    }

    function actionAdd(data: Core.ActionCallbackData, makeCommit = true): void {
        const {newInstance, instRefList = []} = data as AddProps;
        const cacheList = args.undoStore.cache.get('add_list') as Core.Instance_Base[];

        if (makeCommit && cacheList){
            const data = {actionType: ROOM_ACTION.ADD, instRefList: cacheList} as AddProps;
            args.undoStore.commit(data);
            args.undoStore.cache.delete('add_list');
            return;
        }

        if (newInstance){
            instRefList.push(newInstance);

            if (cacheList){
                cacheList.push(newInstance);
            }
            else if (newInstance){
                args.undoStore.cache.set('add_list', [newInstance]);
            }
        }

        for (let i = 0; i < instRefList.length; i++){
            args.props.selectedRoom.addInstance(instRefList[i]);
            RoomMainEventBus.onInstanceAdded.emit(instRefList[i]);
        }
    }

    function actionExitAdd(data: Core.ActionCallbackData, makeCommit = true): Required<ExitAddProps> {
        const {exitRef, pos} = data as ExitAddProps;
        const newExit = exitRef ?? new Core.Instance_Exit(Symbol(), pos);
        const existingExits = args.props.selectedRoom.instances.findAll(inst => inst.TYPE == Core.INSTANCE_TYPE.EXIT);
        const highestExitNum = (()=>{
            let highest: number = -1;

            existingExits.forEach(exit => {
                const splits = exit.name.split('_');
                const lastSplit = parseInt(splits[splits.length - 1]);

                if (Number.isInteger(lastSplit) && lastSplit > highest) {
                    highest = lastSplit;
                }
            });

            return highest;
        })() + 1;
        const newExitName = t('room_editor.new_exit_prefix') + highestExitNum.toString();

        args.props.selectedRoom.addInstance(newExit);
        newExit.name = newExitName;
        RoomMainEventBus.onInstanceAdded.emit(newExit);

        if (makeCommit){
            const commitData = {actionType: ROOM_ACTION.EXIT_ADD, exitRef: newExit, pos: pos.clone()} as ExitAddProps;
            args.undoStore.commit(commitData);
        }

        return {actionType: ROOM_ACTION.EXIT_ADD, exitRef: newExit, pos};
    }

    function revertAdd(data: Core.ActionCallbackData): void {
        const {instRefList = []} = data as AddProps;

        for (let i = 0; i < instRefList.length; i++){
            const instRef = instRefList[i];
            const editorSelection = args.editorSelection;

            if (instRef.id == editorSelection.value?.id){
                editorSelection.value = null;
            }

            args.props.selectedRoom.removeInstance(instRef.id);
            RoomMainEventBus.onInstanceRemoved.emit(instRef);
        }
    }

    function revertExitAdd(data: Core.ActionCallbackData): void {
        const {exitRef} = data as ExitAddProps;

        if (exitRef!.id == args.editorSelection.value?.id){
            args.editorSelection.value = null;
        }

        args.props.selectedRoom.removeInstance(exitRef!.id);
        RoomMainEventBus.onInstanceRemoved.emit(exitRef!);
    }

    args.toolMap.set(ROOM_TOOL_TYPE.ADD_BRUSH, Add_Brush);
    args.toolMap.set(ROOM_TOOL_TYPE.EXIT, Add_Exit);
    args.actionMap.set(ROOM_ACTION.ADD, actionAdd);
    args.actionMap.set(ROOM_ACTION.EXIT_ADD, actionExitAdd);
    args.revertMap.set(ROOM_ACTION.ADD, revertAdd);
    args.revertMap.set(ROOM_ACTION.EXIT_ADD, revertExitAdd);
}
