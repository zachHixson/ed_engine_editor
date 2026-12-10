import { CATEGORY_ID } from '../Enums';
import type { Cached_Generator } from '@engine/core/Cached_Generator';

export type AssetSave = [
    id: number,
	assetName: string,
	sortOrder: number,
];

export abstract class Asset_Base {
    id: symbol = Symbol();
    name:string = this.id.toString();
    sortOrder: number = 0;

    abstract get category_ID(): CATEGORY_ID;
    get thumbnail(): HTMLCanvasElement | null {return null}

    loadBaseAssetData(data: [...AssetSave, ...unknown[]], assetIDs: Cached_Generator<number, symbol>): void {
        this.id = assetIDs.getVal(data[0]);
        this.name = data[1];
        this.sortOrder = data[2];
    }

    getBaseAssetData(assetIDs: Cached_Generator<symbol, number>): AssetSave {
        return [
            assetIDs.getVal(this.id),
            this.name,
            this.sortOrder,
        ];
    }

    purgeMissingReferences(...args: unknown[]): void {};
};
