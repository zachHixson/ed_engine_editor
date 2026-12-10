import { Vec2 } from 'linearz';
import { iCollisionEvent, Instance_Base, InstanceBaseSave, IDMapGroup } from './Instance_Base';
import { INSTANCE_TYPE, TRANSITION_TYPE } from '@engine/core/Enums';
import { Instance_Object } from './Instance_Object';
import { OBJECT_EXIT_TYPES } from './Game_Object';
import { Camera } from './Camera';
import Engine from '@engine/Engine';
import { COLLISION_EVENT } from '@engine/core/nodes/Node_Enums';
import { u32ToVec2 } from '@engine/core/Util';
import { AssetMap } from '@engine/core/interfaces';

export type ExitSave = [
    ...InstanceBaseSave,
    detectBackTrack: 0 | 1,
    isEnd: 0 | 1,
    destRoomId: number | '',
    destRoomExit: number | '',
    transitionType: string,
    endDialog: string,
];

export class Instance_Exit extends Instance_Base {
    static EXIT_ICON_ID = Symbol('EXIT_ICON');
    static ENDING_ICON_ID = Symbol('ENDING_ICON');
    static EXIT_ICON = [new ImageData(1, 1)];
    static ENDING_ICON = [new ImageData(1, 1)];
    static engine: Engine | null;
    static exitInstance: Instance_Object | null;
    static exitCamera: Camera | null;
    static destExit: Instance_Exit | null;
    static bindEngineEvents(engine: Engine): void {
        engine.onStop.listen(()=>{
            this.resetState();
            this.engine = null;
        }, {once: true});
    }
    static resetState(): void {
        Instance_Exit.exitInstance?.clearPrevExit();
        Instance_Exit.exitInstance = null;
        Instance_Exit.exitCamera = null;
        Instance_Exit.destExit = null;
    }

    isEnding: boolean = false;
    detectBacktracking: boolean = true;
    destinationRoom: symbol | null = null;
    destinationExit: symbol | null = null;
    transition: TRANSITION_TYPE = TRANSITION_TYPE.NONE;
    endingDialog: string = '';

    get TYPE(){return INSTANCE_TYPE.EXIT}
    get sourceId(){return Symbol()}

    get frameDataId(){return this.isEnding ? Instance_Exit.ENDING_ICON_ID : Instance_Exit.EXIT_ICON_ID}
    get frameData(){return this.isEnding ? Instance_Exit.ENDING_ICON : Instance_Exit.EXIT_ICON}

    get hasCollisionEvent(){return true};

    private _loadRoom(objInstance: Instance_Object, instDirection?: Readonly<Vec2>){
        const engine = Instance_Exit.engine!;
        const exitBehavior = objInstance.objRef.exitBehavior;
        const direction = instDirection ?? objInstance.pos.clone().subtract(objInstance.lastPos).normalize();

        //remove object from room so it doesn't respawn on re-enter
        if (exitBehavior != OBJECT_EXIT_TYPES.TRANSITION_ONLY) {
            const prevRoomData = engine.getRoomData(engine.room.id)!;

            if (prevRoomData.hasInstance(objInstance.id)){
                prevRoomData.removeInstance(objInstance.id);
            }

            objInstance.lastPos.copy(objInstance.pos);
        }

        engine.loadRoom(this.destinationRoom!);

        if (exitBehavior == OBJECT_EXIT_TYPES.TO_DESTINATION && this.destinationExit){
            Instance_Exit.destExit = engine.room.instances.find(e => e.id == this.destinationExit)! as Instance_Exit;

            objInstance.pos.copy(Instance_Exit.destExit.pos);
            objInstance.lastPos.copy(objInstance.pos);
            objInstance.setPrevExit(Instance_Exit.destExit, direction);
        }

        if (this.destinationExit == null){
            Instance_Exit.resetState();
        }

        if (exitBehavior != OBJECT_EXIT_TYPES.TRANSITION_ONLY){
            engine.addInstance(objInstance);
        }

        if (Instance_Exit.exitCamera){
            const oldPos = engine.room.camera.pos.clone();
            engine.room.camera.copyCameraSettings(Instance_Exit.exitCamera);
            engine.room.camera.pos.copy(oldPos);
        }
    }

    override onUpdate(): void {
        if (Instance_Exit.destExit != this) return;

        const overlapping = Instance_Exit.engine!.getInstancesOverlapping(this).filter(i => i.id == Instance_Exit.exitInstance?.id);

        if (!overlapping.length) {
            Instance_Exit.resetState();
        }
    }

    override onCollision(event: iCollisionEvent): void {
        if (Instance_Exit.exitInstance) return;
        if (event.type != COLLISION_EVENT.START) return;
        if (!event.instance.triggerExits) return;
        if (this.isEnding) {
            Instance_Exit.engine!.triggerEnding(this.endingDialog);
            return;
        }
        if (this.destinationRoom == null || event.instance.TYPE != INSTANCE_TYPE.OBJECT) return;
        this.triggerExit(event.instance as Instance_Object);
    }

    triggerExit(objInstance: Instance_Object, instDirection?: Vec2): void {
        if (this.destinationRoom != null){
            const transition = Instance_Exit.engine!.setTransition(this.transition);
            Instance_Exit.exitInstance = objInstance;
            Instance_Exit.engine!.enableInput = false;
            transition.onRoomLoad.listen(()=>this._loadRoom(objInstance, instDirection), {once:true});
            transition.onCompleted.listen(()=>Instance_Exit.engine!.enableInput = true, {once: true});

            if (Instance_Exit.exitInstance.objRef.keepCameraSettings){
                Instance_Exit.exitCamera = Instance_Exit.engine!.room.camera;
            }

            transition.start(this.destinationRoom);
        }
    }

    override clone(): Instance_Exit {
        const clone = new Instance_Exit(this.id, this.pos);
        Object.assign(clone, this);
        clone.pos = this.pos.clone();
        return clone;
    }

    override toSaveData(idMaps: IDMapGroup<symbol, number>): ExitSave {
        return [
            ...this.getBaseSaveData(idMaps),
            <0 | 1>(+this.detectBacktracking),
            <0 | 1>(+this.isEnding),
            this.destinationRoom === null ? '' : idMaps.assetIDs.getVal(this.destinationRoom),
            this.destinationExit === null ? '' : idMaps.instanceIDs.getVal(this.destinationExit),
            this.transition,
            this.endingDialog,
        ];
    }

    override needsPurge(assetMap: AssetMap): boolean {
        const destRoom = assetMap.room?.get(this.destinationRoom!);
        const destExit = destRoom?.instances.find(i => i.id == this.destinationExit);

        if (!destRoom){
            this.destinationRoom = null;
        }

        if (!destExit){
            this.destinationExit = null;
        }

        return false;
    }

    static fromSaveData(data: ExitSave, idMaps: IDMapGroup<number, symbol>): Instance_Exit {
        const id = idMaps.instanceIDs.getVal(data[0]);
        return new Instance_Exit(id, u32ToVec2(data[3]))._loadSaveData(data, idMaps);
    }

    private _loadSaveData(data: ExitSave, idMaps: IDMapGroup<number, symbol>): Instance_Exit {
        this.loadBaseSaveData(data, idMaps);

        this.detectBacktracking = !!data[10];
        this.isEnding = !!data[11];
        this.destinationRoom = data[12] === '' ? null : idMaps.assetIDs.getVal(data[12]);
        this.destinationExit = data[13] === '' ? null : idMaps.instanceIDs.getVal(data[13]);
        this.transition = data[14] as TRANSITION_TYPE;
        this.endingDialog = data[15];

        return this;
    }
};
