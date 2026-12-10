import { Vec2 } from "linearz";
import { INSTANCE_TYPE } from "@engine/core/Enums";
import { Instance_Base, InstanceBaseSave } from "./Instance_Base";
import { Sprite } from "./Sprite";
import { u32ToVec2 } from "@engine/core/Util";
import type { AssetMap } from "@engine/core/interfaces";
import type { IDMapGroup } from "./Instance_Base";

export type InstanceSpriteSave = [
    ...InstanceBaseSave,
    spriteId: number | '',
];

export class Instance_Sprite extends Instance_Base {
    static DEFAULT_SPRITE_ICON_ID = Symbol('INSTANCE_SPRITE_ICON');
    static DEFAULT_SPRITE_ICON = [new ImageData(Sprite.DIMENSIONS, Sprite.DIMENSIONS)];

    private _useIcon = false;

    startFrameOverride: number = 0;
    fpsOverride: number = 6;

    constructor(id: symbol, pos = new Vec2(), sprite: Sprite | null){
        super(id, pos);
        this._sprite = sprite;
        this.name = "";
    }

    get TYPE(){return INSTANCE_TYPE.SPRITE}
    get sourceId(){return this.sprite?.id ?? Symbol()}
    get startFrame(){return this.startFrameOverride}
    set startFrame(frame: number){
        if (!this.sprite) return;
        this.startFrameOverride = Math.max(Math.min(Math.floor(frame), this.sprite.frames.length - 1), 0);
    }
    get fps(){return this.fpsOverride}
    get animLoop(){return !!this.animLoopOverride}
    get animPlaying(){return !!this.animPlayingOverride}
    set animPlaying(playing: boolean){
        if (playing == this.animPlayingOverride) return;
        this.animPlayingOverride = playing;
    };
    get renderable(){return true}
    get hasEditorFrame(){
        this._useIcon = this.sprite?.frameIsEmpty(this.startFrameOverride ?? 0) ?? true;
        return !this._useIcon;
    }
    get frameDataId(){return this._useIcon || !this.renderable ? Instance_Sprite.DEFAULT_SPRITE_ICON_ID : this.sprite!.id}
    get frameData(){return this._useIcon || !this.renderable ? Instance_Sprite.DEFAULT_SPRITE_ICON : this.sprite!.frames}

    override clone(): Instance_Sprite {
        const clone = new Instance_Sprite(Symbol(), new Vec2(), this.sprite);
        Object.assign(clone, this);
        clone.pos = this.pos.clone();

        return clone;
    }

    override toSaveData(idMaps: IDMapGroup<symbol, number>): InstanceSpriteSave {
        return [
            ...this.getBaseSaveData(idMaps),
            this.sprite ? idMaps.assetIDs.getVal(this.sprite.id) : -1,
        ];
    }

    override needsPurge(assetMap: AssetMap): boolean {
        if (!this.sprite) return false;
        return !assetMap.sprite.get(this.sprite.id);
    }

    static fromSaveData(data: InstanceSpriteSave, idMaps: IDMapGroup<number, symbol>, spriteMap: Map<symbol, Sprite>): Instance_Sprite {
        const id = idMaps.instanceIDs.getVal(data[0]);
        const pos = data[3];
        const spriteAsset = data[10] == '' ? null :
            spriteMap.get(
                idMaps.assetIDs.getVal(data[10])
            )!;
        const newSprite = new Instance_Sprite(id, u32ToVec2(pos), spriteAsset);
        newSprite.loadBaseSaveData(data, idMaps);
        return newSprite;
    }
}
