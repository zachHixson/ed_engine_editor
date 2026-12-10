export class Cached_Generator<T, U> {
    private _map = new Map<T, U>();
    private _getNext: (key: T)=>U;

    constructor(getNext: (key: T)=>U) {
        this._getNext = getNext;
    }

    getVal(key: T): U {
        let mapGet = this._map.get(key);

        if (mapGet === undefined) {
            mapGet = this._getNext(key);
            this._map.set(key, mapGet);
        }

        return mapGet;
    }

    forEach(callback: (value: U, key: T, map: Readonly<Map<T, U>>)=>void): void {
        this._map.forEach((val, key, map)=>{
            callback(val, key, map);
        });
    }
}
