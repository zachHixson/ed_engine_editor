import { Game_Object, Room, Sprite } from "./core/core";
import Logic from "./Logic";

export default interface iGameData {
    startRoom: symbol,
    sprites: Sprite[],
    objects: Game_Object[],
    rooms: Room[],
    logic: Logic[],
}
