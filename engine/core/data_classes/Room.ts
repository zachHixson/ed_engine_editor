import { Vec2 } from 'linearz';
import { Camera, CameraSave } from './Camera';
import { Spacial_Collection } from '@engine/core/Spacial_Collection';
import { CATEGORY_ID, INSTANCE_TYPE } from '@engine/core/Enums';
import type { AssetMap } from '@engine/core/interfaces';
import { NavState, tNavSaveData } from '@engine/core/NavState';
import { Color } from '@engine/core/Draw';
import { Asset_Base, type AssetSave } from './Asset_Base';
import { Instance_Base, InstanceBaseSave, IDMapGroup } from './Instance_Base';
import { Instance_Sprite, InstanceSpriteSave } from './Instance_Sprite';
import { Instance_Object, InstanceObjectSave } from './Instance_Object';
import { Instance_Logic } from './Instance_Logic';
import { Instance_Exit, ExitSave } from './Instance_Exit';
import { Linked_List } from '@engine/core/Linked_List';
import { Cached_Generator } from '@engine/core/Cached_Generator';

export type RoomSave = [
    ...AssetSave,
    camData: CameraSave,
    instanceList: Array<InstanceBaseSave>,
    bgColor: string,
    persist: 1 | 0,
    useGravity: 1 | 0,
    gravityStrength: number,
    navData: tNavSaveData,
];

function instanceFromSave(inst: InstanceBaseSave, idMaps: IDMapGroup<number, symbol>, assetMap: AssetMap): Instance_Base {
    const instType = inst[2];

    switch(instType){
        case INSTANCE_TYPE.SPRITE:
            return Instance_Sprite.fromSaveData(
                inst as unknown as InstanceSpriteSave,
                idMaps,
                assetMap.sprite
            );
        case INSTANCE_TYPE.OBJECT:
            return Instance_Object.fromSaveData(
                inst as unknown as InstanceObjectSave,
                idMaps,
                assetMap.object
            );
        case INSTANCE_TYPE.EXIT:
            return Instance_Exit.fromSaveData(inst as unknown as ExitSave, idMaps);
        case INSTANCE_TYPE.LOGIC:
            const logicInstance = Instance_Logic.fromSaveData(
                inst as unknown as InstanceObjectSave,
                idMaps,
                assetMap.object
            );

            if (assetMap.engineLogic) {
                logicInstance.setLogic(assetMap.engineLogic);
            }

            return logicInstance;
    }

    throw new Error("Unknown instance type");
}

export class Room extends Asset_Base {
    private _instances: Linked_List<Instance_Base> = new Linked_List();
    private _spacialCollection: Spacial_Collection<Instance_Base> | null = null;

    navState: NavState = new NavState();
    camera: Camera = new Camera();
    bgColor: Color = new Color(255, 255, 255);
    persist: boolean = false;
    useGravity: boolean = false;
    gravity: number = 9.81;

    get category_ID(){return CATEGORY_ID.ROOM}
    get instances(){return this._instances}

    clone(): Room {
        const clone = Object.assign(new Room(), this) as Room;
        clone.camera = this.camera.clone();
        clone._instances = this.instances.map(i => i.clone());
        clone.bgColor = Object.assign(new Color(), this.bgColor);
        return clone;
    }

    toSaveData(assetIDs: Cached_Generator<symbol, number>): RoomSave {
        const idMaps: IDMapGroup<symbol, number> = {
            assetIDs,
            instanceIDs: new Cached_Generator<symbol, number>((()=>{
                let curID = 1;
                return ()=>curID++;
            })()),
        };

        return [
            ...this.getBaseAssetData(assetIDs),
            this.camera.toSaveData(idMaps.instanceIDs),
            this.instances.toArray().map(i => i.toSaveData(idMaps)),
            this.bgColor.toHex().replace('#', ''),
            +this.persist as (0 | 1),
            +this.useGravity as (0 | 1),
            this.gravity,
            this.navState.toSaveData(),
        ] as RoomSave;
    }

    static fromSaveData(data: RoomSave, assetIDs: Cached_Generator<number, symbol>, assetMap: AssetMap): Room {
        const idMaps: IDMapGroup<number, symbol> = {
            assetIDs,
            instanceIDs: new Cached_Generator<number, symbol>((id)=>Symbol(id)),
        };

        return new Room()._loadSaveData(data, idMaps, assetMap);
    }

    private _loadSaveData(data: RoomSave, idMaps: IDMapGroup<number, symbol>, assetMap: AssetMap){
        const instancesSerial = data[4];

        this.loadBaseAssetData(data, idMaps.assetIDs);
        this.camera = Camera.fromSaveData(data[3], idMaps.instanceIDs);
        this.bgColor = new Color().fromHex(data[5]);
        this.persist = !!data[6];
        this.useGravity = !!data[7];
        this.gravity = data[8];
        this.navState = NavState.fromSaveData(data[9]);

        for (let i = 0; i < instancesSerial.length; i++){
            const curInstance = instancesSerial[i];
            const newInstance = instanceFromSave(curInstance, idMaps, assetMap);

            this.addInstance(newInstance)
        }

        return this;
    }

    private _noSpacialDataError(): void {
        console.error('ERROR: Cannot perform spacial operations without initializing spacial data');
    }

    purgeMissingReferences(assetMap: AssetMap){
        this._instances.forEach(instance => {
            if (instance.needsPurge(assetMap)){
                this.removeInstance(instance.id);

                if (this.camera.followObjId == instance.id){
                    this.camera.followObjId = null;
                }
            }
        });
    }

    initSpacialData(): void {
        this._spacialCollection = new Spacial_Collection(2000, 64);
        this._instances.forEach(i => this._spacialCollection!.add(i));
    }

    clearSpacialData(): void {
        this._spacialCollection = null;
    }

    addInstance(newInstance: Instance_Base): void {
        newInstance.setRoom(this);
        this.instances.push(newInstance);
        this._spacialCollection?.add(newInstance);
    }

    getInstanceById(instId: symbol): Instance_Base | null {
        return this.instances.find(i => i.id == instId) ?? null;
    }

    getInstancesInRadius(pos: Vec2, radius: number): Instance_Base[] {
        if (!this._spacialCollection) {
            this._noSpacialDataError();
            return [];
        }

        return this._spacialCollection.getByRadius(pos, radius);
    }

    removeInstance(instId: symbol): Instance_Base | null {
        const instance = this._instances.remove(i => i.id == instId);

        instance?.clearRoom();
        this._spacialCollection?.remove(instId);

        return instance;
    }

    setInstancePosition(instRef: Instance_Base, newPos: Readonly<Vec2>): void {
        instRef.setPosition(newPos);
        this._spacialCollection?.updatePosition(instRef.id);
    }

    hasInstance(instanceId: symbol): boolean {
        let doesExist = false;

        this.instances.forEach(i => doesExist ||= i.id == instanceId);

        return doesExist;
    }

    getContentsBounds(): number[] {
        const bounds = new Array(4);

        bounds[0] = this.camera.pos.x;
        bounds[1] = this.camera.pos.y;
        bounds[2] = this.camera.pos.x;
        bounds[3] = this.camera.pos.y;

        this.instances.forEach(i =>{
            bounds[0] = Math.min(i.pos.x, bounds[0]);
            bounds[1] = Math.min(i.pos.y, bounds[1]);
            bounds[2] = Math.max(i.pos.x, bounds[2]);
            bounds[3] = Math.max(i.pos.y, bounds[3]);
        });

        bounds[2] += 16;
        bounds[3] += 16;
        bounds[1] *= -1;
        bounds[3] *= -1;

        return bounds;
    }
};
