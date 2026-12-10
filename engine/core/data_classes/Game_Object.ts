import { Asset_Base, AssetSave } from './Asset_Base';
import { CATEGORY_ID } from '@engine/core/Enums';
import { Sprite } from './Sprite';
import { iEngineLogic } from '@engine/core/LogicInterfaces';
import type { Cached_Generator } from '@engine/core/Cached_Generator';

export enum OBJECT_EXIT_TYPES {
    TO_DESTINATION = 'TD',
    KEEP_POSITION = 'KP',
    TRANSITION_ONLY = 'TO',
};

export type GameObjectSave = [
    ...AssetSave,
	startFrame: number,
	spriteId: number | '',
	animFPS: number,
	loopAnim: 1 | 0,
	playAnim: 1 | 0,
	zDepth: number,
	isSolid: 1 | 0,
	useGrav: 1 | 0,
	triggerExit: 1 | 0,
	exitBehavior: string,
	keepCamSettings: 1 | 0,
	customLogic: 1 | 0,
	logicScriptId: number | '',
	groupList: Array<string>,
];

export class Game_Object extends Asset_Base {
    private _startFrame: number = 0;
    private _zDepth: number = 0;

    sprite: Sprite | null = null;
    fps = 6;
    animLoop: boolean = true;
    animPlaying: boolean = false;
    isSolid: boolean = false;
    applyGravity: boolean = false;
    triggerExits: boolean = false;
    exitBehavior: OBJECT_EXIT_TYPES = OBJECT_EXIT_TYPES.TO_DESTINATION;
    keepCameraSettings: boolean = true;
    customLogic: boolean = false;
    logicScriptID: symbol | null = null;
    logicScript: iEngineLogic | null = null;
    groups: string[] = [];

    get thumbnail(){
        const thumbFrame = this.sprite?.frames[this._startFrame];

        if (!(thumbFrame && this.sprite)){
            return null;
        }

        return this.sprite.frameIsEmpty(this._startFrame) ? null : this.sprite.drawToCanvas(this._startFrame);
    }

    get zDepth(){return this._zDepth}
    set zDepth(newDepth: number){
        this._zDepth = Math.max(Math.min(newDepth, 99), -99);
    }

    clone(): Game_Object {
        const clone = new Game_Object();
        Object.assign(clone, this);
        return clone;
    }

    toSaveData(assetIDs: Cached_Generator<symbol, number>): GameObjectSave {
        return [
            ...this.getBaseAssetData(assetIDs),
            this._startFrame,
            this.sprite?.id ? assetIDs.getVal(this.sprite.id) : '',
            this.fps,
            +this.animLoop as (0 | 1),
            +this.animPlaying as (0 | 1),
            this.zDepth,
            +this.isSolid as (0 | 1),
            +this.applyGravity as (0 | 1),
            +this.triggerExits as (0 | 1),
            this.exitBehavior,
            +this.keepCameraSettings as (0 | 1),
            +this.customLogic as (0 | 1),
            this.logicScriptID ? assetIDs.getVal(this.logicScriptID) : '',
            this.groups,
        ];
    }

    static fromSaveData(data: GameObjectSave, assetIDs: Cached_Generator<number, symbol>, spriteMap: Map<symbol, Sprite>, logicMap?: Map<symbol, iEngineLogic>): Game_Object {
        return new Game_Object()._loadSaveData(data, assetIDs, spriteMap, logicMap);
    }

    private _loadSaveData(data: GameObjectSave, assetIDs: Cached_Generator<number, symbol>, spriteMap: Map<symbol, Sprite>, logicMap?: Map<symbol, iEngineLogic>): Game_Object {
        this.loadBaseAssetData(data, assetIDs);

        const spriteId = data[4] == '' ? null : assetIDs.getVal(data[4]);

        this._startFrame = data[3];
        this.sprite = spriteId ? spriteMap.get(spriteId)! : null;
        this.fps = data[5];
        this.animLoop = !!data[6];
        this.animPlaying = !!data[7];
        this.zDepth = data[8];
        this.isSolid = !!data[9];
        this.applyGravity = !!data[10];
        this.triggerExits = !!data[11];
        this.exitBehavior = data[12] as OBJECT_EXIT_TYPES;
        this.keepCameraSettings = !!data[13];
        this.customLogic = !!data[14];
        this.logicScriptID = data[15] != '' ? assetIDs.getVal(data[15]) : null;
        this.logicScript = logicMap?.get(this.logicScriptID!) ?? null;
        this.groups = data[16];

        return this;
    }

    purgeMissingReferences(sprites: Sprite[]): void {
        if (this.sprite){
            const spriteFound = sprites.find(s => s.id == this.sprite?.id);

            if (!spriteFound){
                this.sprite = null;
            }
        }
    }

    get category_ID(){return CATEGORY_ID.OBJECT}
    get editorFrameNum(){return this._startFrame}

    get startFrame(){return this._startFrame}
    set startFrame(frame){
        this._startFrame = Math.max(Math.min(frame, (this.sprite?.frames.length ?? 0) - 1), 0);
    }
};
