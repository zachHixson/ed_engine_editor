import { Vec2 } from 'linearz';
import { INSTANCE_TYPE } from '@engine/core/Enums';
import { Sprite } from './Sprite';
import { Instance_Exit } from './Instance_Exit';
import { Game_Object } from './Game_Object';
import { InstanceAnimEvent, iCollisionEvent, Instance_Base, InstanceBaseSave } from './Instance_Base';
import { iEngineVariable } from '@engine/core/LogicInterfaces';
import { u32ToVec2 } from '@engine/core/Util';
import type { AssetMap } from '@engine/core/interfaces';
import type { IDMapGroup } from './Instance_Base';

export enum INSTANCE_COLLISION_OVERRIDE {
    KEEP = 'K',
    FORCE = 'F',
    IGNORE = 'I',
};

export type InstanceObjectSave = [
    ...InstanceBaseSave,
    sourceObjId: number,
    zDepthOverride: number | '',
    collisionOverride: string,
];

export class Instance_Object extends Instance_Base {
    static DEFAULT_INSTANCE_ICON_ID = Symbol('INSTANCE_OBJECT_ICON');
    static DEFAULT_INSTANCE_ICON = [new ImageData(Sprite.DIMENSIONS, Sprite.DIMENSIONS)];

    protected  _objRef: Game_Object;

    private _hasCollisionEvent: boolean | null = null;
    private _prevExit: {
        exit: Instance_Exit,
        direction: Readonly<Vec2>,
    } | null = null;
    private _useIcon = false;

    gravityOverride: boolean | null = null;
    collisionOverride: INSTANCE_COLLISION_OVERRIDE = INSTANCE_COLLISION_OVERRIDE.KEEP;
    localVariables: Map<string, iEngineVariable> = new Map();
    exposedProps: Map<string, unknown> = new Map();

    constructor(id: symbol, pos: Readonly<Vec2>, objRef: Game_Object){
        super(id, pos);

        this._objRef = objRef;
        this.sprite = this._objRef.sprite;
        this.name = '';
        this.collisionOverride = INSTANCE_COLLISION_OVERRIDE.KEEP;

        //engine props
        if (window.IS_ENGINE){
            this.lastPos = this.pos.clone();
            this.localVariables = new Map<string, iEngineVariable>();
            this.initLocalVariables();

            if (this._objRef){
                this.animFrame = this._objRef.startFrame;
            }
        }
    }

    get TYPE(){return INSTANCE_TYPE.OBJECT};
    get sourceId(){return this._objRef.id};
    get COLLISION_OVERRIDES(){return INSTANCE_COLLISION_OVERRIDE};

    get objRef(){return this._objRef};
    set objRef(obj: Game_Object){this._objRef = obj};
    get userDepth(){return this.zDepthOverride ?? this._objRef.zDepth};
    get hasEditorFrame(){
        this.sprite = this._objRef.sprite;
        this._useIcon = this.sprite?.frameIsEmpty(this.startFrame) ?? true;
        return !this._useIcon;
    };
    get frameDataId(){return this._useIcon || !this.renderable ? Instance_Object.DEFAULT_INSTANCE_ICON_ID : this.sprite!.id};
    get frameData(){return this._useIcon || !this.renderable ? Instance_Object.DEFAULT_INSTANCE_ICON : this.sprite!.frames};
    get logic(){return this._objRef.logicScript};
    get isSolid(){
        switch(this.collisionOverride){
            case INSTANCE_COLLISION_OVERRIDE.KEEP: return this._objRef.isSolid;
            case INSTANCE_COLLISION_OVERRIDE.FORCE: return true;
            case INSTANCE_COLLISION_OVERRIDE.IGNORE: return false;
        }
    }
    get applyGravity(){return this.gravityOverride == null ? this.objRef.applyGravity : this.gravityOverride}
    set applyGravity(newVal: boolean){this.gravityOverride = newVal}

    get startFrame(){return this.startFrameOverride ?? this._objRef.startFrame};
    get fps(){return this.fpsOverride ?? this._objRef.fps};
    get animLoop(){return this.animLoopOverride ?? this._objRef.animLoop};
    get animPlaying(){
        return this.animPlayingOverride ?? this._objRef.animPlaying
    };
    set animPlaying(playing: boolean){
        super.animPlaying = playing;
    }

    get startFrameOverrideClamped(){return this.startFrameOverride};
    set startFrameOverrideClamped(val: number | null){
        this.startFrameOverride = val === null ? null : Math.max(Math.min(val, (this.sprite?.frames.length ?? 0) - 1), 0);
    };

    get hasCollisionEvent(){
        if (this._hasCollisionEvent != null) return this._hasCollisionEvent;

        this._hasCollisionEvent = false;

        this.logic?.events.forEach((_, key) => {
            this._hasCollisionEvent ||= key == 'e_collision';
        });

        return !!this._hasCollisionEvent;
    }

    get triggerExits(){
        return this._objRef.triggerExits;
    }

    get prevExit(){return this._prevExit}

    override onCreate(): void {
        super.onCreate();
        this.logic?.dispatchOnCreate(this);
        this.executeNodeEvent('e_create');

        if (this.animPlaying){
            this.onAnimationChange(InstanceAnimEvent.START);
        }
    }

    override onUpdate(deltaTime: number): void {
        super.onUpdate(deltaTime, false);
        this.executeNodeEvent('e_update', deltaTime);
        this._onGround = false;
    }

    override onAnimationChange(state: InstanceAnimEvent): void {
        this.executeNodeEvent('e_animation', state);
    }

    override onCollision(event: iCollisionEvent): void {
        super.onCollision(event);
        this.executeNodeEvent('e_collision', event);
    }

    override clone(): Instance_Object {
        const clone = new Instance_Object(this.id, this.pos, this._objRef);
        Object.assign(clone, this);
        clone.pos = this.pos.clone();
        if (this.lastPos) clone.lastPos = this.lastPos.clone();
        clone.localVariables = new Map(this.localVariables);
        return clone;
    }

    override toSaveData(idMaps: IDMapGroup<symbol, number>): [...InstanceObjectSave, ...unknown[]] {
        return [
            ...this.getBaseSaveData(idMaps),
            idMaps.assetIDs.getVal(this._objRef.id),
            this._zDepthOverride ?? '',
            this.collisionOverride,
        ];
    }

    override needsPurge(assetMap: AssetMap): boolean {
        return !assetMap.object.get(this._objRef.id);
    }

    static fromSaveData(data: InstanceObjectSave, idMaps: IDMapGroup<number, symbol>, objMap: Map<symbol, Game_Object>): Instance_Object {
        const objSymbol = idMaps.assetIDs.getVal(data[10]);

        const newObj = new Instance_Object(
            idMaps.instanceIDs.getVal(data[0]),
            u32ToVec2(data[3]),
            objMap.get(objSymbol)!
        );
        newObj._loadSaveData(data, idMaps);

        return newObj;
    }

    private _loadSaveData(data: InstanceObjectSave, idMaps: IDMapGroup<number, symbol>): void {
        this.loadBaseSaveData(data, idMaps);

        this.zDepthOverride = data[4] == '' ? null : data[4];
        this.collisionOverride = data[12] as INSTANCE_COLLISION_OVERRIDE;
    }

    executeNodeEvent(eventName: string, data?: unknown): void {
        this.logic?.executeEvent(eventName, this, data);
    }

    setPrevExit(exit: Instance_Exit, direction: Readonly<Vec2>): void {
        this._prevExit = {
            exit,
            direction,
        };
    }

    clearPrevExit(): void {
        this._prevExit = null;
    }

    initLocalVariables(): void {
        this.logic?.localVariableDefaults.forEach((varDef, name) => {
            this.localVariables.set(name, Object.assign({}, varDef));
        });
    }

    setLocalVariable(name: string, value: unknown): void {
        const varName = name.trim().toLowerCase();
        const varData = this.localVariables.get(varName)!;
        varData.value = value;
    }

    getLocalVariable(name: string): iEngineVariable | null {
        const varName = name.trim().toLowerCase();
        return this.localVariables.get(varName) ?? null;
    }

    override isInGroup(group: string): boolean {
        return !!this.groups.find(g => g == group) || !!this.objRef?.groups.find(g => g == group);
    }
};
