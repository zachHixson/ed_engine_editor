import { Vec2 } from 'linearz';
import Renderer from './Renderer';
import Logic from './Logic';
import Dialog_Base from './text/Dialog_Base';
import Dialog_Box from './text/Dialog_Box';
import Dialog_Fullscreen from './text/Dialog_Fullscreen';
import {
    Instance_Exit,
    Room,
    Sprite,
    Game_Object,
    Instance_Base,
    tSerializedGameData,
    AssetMap,
    Instance_Object,
    Util,
    INSTANCE_TYPE,
    Node_Enums,
    WGL,
    iEngineLogic,
    Instance_Logic,
    MOUSE_EVENT,
    iEngineVariable,
    iNodeExceptionData,
    iEventSignature,
    Event_Emitter,
} from '@engine/core/core';
import iGameData from './iGameData';
import getTransitions from './transitions/getTransitions';
import Transition_Base from './transitions/Transition_Base';
import { SOCKET_TYPE } from './core/nodes/Node_Enums';
import { KEY_STATE, TRANSITION_TYPE } from '@engine/core/Enums';
import type { E_KEYBOARD, E_MESSAGE, E_MOUSE_BUTTON, E_MOUSE_MOVE } from './core/nodes/Cat_Events';

import * as Physics from './Physics';
import { Cached_Generator } from './core/Cached_Generator';
export * as Core from '@engine/core/core';

declare global {
    interface Window {
        IS_ENGINE: boolean;
    }
}

type ConsoleLog = [src: string[], data: string];

interface iEngineCallbacks {
    log?: (...args: ConsoleLog)=>void
    warn?: (...args: ConsoleLog)=>void
    error?: (...args: ConsoleLog)=>void
    nodeException?: (data: iNodeExceptionData)=>void;
    restart?: ()=>void
}

interface iCollisionMapping {
    sourceInstance: Instance_Base,
    collisions: Map<symbol, {
        instance: Instance_Base,
        normal?: Vec2,
        startCollision: number,
        lastChecked: number,
        active: boolean,
        force: boolean,
    }>,
}

export class Engine implements iEngineCallbacks {
    private static _defaultConsoleFormat(...args: ConsoleLog): string {
        let output = '';

        if (args[0].length > 0){
            output += `[${args[0].join(':')}]`;
        }

        output += args[1];

        return output;
    }

    static readonly VERSION = '0.1.0';
    static readonly DEFAULT_ACTION_KEY = 'Space';
    static readonly FIXED_TIMESTEP = 1 / 60;
    static readonly MAX_FRAME_DELTA = 0.25;
    private static readonly _TIMESTEP_EPSILON = 1e-9;

    private _canvas: HTMLCanvasElement;
    private _gl: WebGL2RenderingContext;
    private _timeStart: number = -1;
    private _curTime: number = 0;
    private _deltaTime: number = 0;
    private _accumulator: number = 0;
    private _lastLoopTimestamp: number = 0;
    private _awayTime: number = 0;
    private _loadedRoom: Room = new Room();
    private _renderer: Renderer;
    private _dialogBox: Dialog_Box;
    private _dialogFullscreen: Dialog_Fullscreen;
    private _nextAnimationFrame: number = -1;
    private _keymap: Map<string, KEY_STATE> = new Map();
    private _nodeEventMap: Map<string, Array<Instance_Object>> = new Map();
    private _collisionMap: Map<symbol, iCollisionMapping> = new Map();
    private _globalVariables: Map<string, iEngineVariable> = new Map();
    private _gameData: iGameData;
    private _mouse = {
        screenPos: new Vec2,
        pos: new Vec2(),
        down: false,
        moved: false,
        buttons: 0,
    };
    private _transitionMap: Map<TRANSITION_TYPE, Transition_Base>;
    private _transition: Transition_Base;

    enableInput = true;
    enableUpdate = true;

    onStop = new Event_Emitter<()=>void>();

    log: (...args: ConsoleLog)=>void = function(src, data){
        console.log(Engine._defaultConsoleFormat(src, data));
    };
    warn: (...args: ConsoleLog)=>void = function(src, data){
        console.warn(Engine._defaultConsoleFormat(src, data));
    };
    error: (...args: ConsoleLog)=>void = function(src, data){
        console.error(Engine._defaultConsoleFormat(src, data));
    };
    nodeException: (data: iNodeExceptionData)=>void = function(data: iNodeExceptionData){console.error(data)};
    restart: ()=>void = function(){location.reload()};

    constructor(canvas: HTMLCanvasElement, gameData: string, callbacks?: iEngineCallbacks){
        window.IS_ENGINE = true;

        this._canvas = canvas;
        this._gl = WGL.getGLContext(this._canvas, {alpha: false})!;
        this._renderer = new Renderer(this._gl);
        this._dialogBox = new Dialog_Box(this._gl);
        this._dialogFullscreen = new Dialog_Fullscreen(this._gl);
        this._gameData = this._parseGameData(gameData);
        this._transitionMap = getTransitions(this._gl, this._renderer);
        this._transition = this._transitionMap.get(TRANSITION_TYPE.NONE)!;

        //integrate callbacks
        if (callbacks){
            if (callbacks.log) this.log = callbacks.log;
            if (callbacks.warn) this.warn = callbacks.warn;
            if (callbacks.error) this.error = callbacks.error;
            if (callbacks.nodeException) this.nodeException = callbacks.nodeException;
            if (callbacks.restart) this.restart = callbacks.restart;
        }

        window.IS_ENGINE = false;

        //setup static properties
        Instance_Exit.engine = this;
    }

    get gameData(){return this._gameData}
    get room(){return this._loadedRoom}
    get currentTime(){return this._curTime}
    get deltaTime(){return this._deltaTime}
    get mouse(){return this._mouse}
    get keyMap(){return this._keymap}
    get isRunning(){return this._timeStart >= 0}

    loadRoom = (roomId: symbol): void =>{
        const room = this._gameData.rooms.find((r: Room) => r.id == roomId)!;

        this._loadedRoom && this._loadedRoom.clearSpacialData();

        this._loadedRoom = room.persist ? room : room.clone();
        this._loadedRoom.initSpacialData();
        this._collisionMap = new Map();
        this._renderer.setRoom(this._loadedRoom);
        this._clearNodeEvents();

        //setup instances
        this._loadedRoom.instances.forEach(instance => {
            if (instance.renderable){
                this._renderer.addInstance(instance);
            }

            if (instance.TYPE == INSTANCE_TYPE.OBJECT || instance.TYPE == INSTANCE_TYPE.LOGIC){
                const objInstance = instance as Instance_Object | Instance_Logic;
                objInstance.initLocalVariables();
                this._registerInstanceEvents(objInstance);
            }

            instance.setEngine(this);
            instance.setRoom(room);
        });

        this._loadedRoom.instances.forEach(instance => {
            instance.onCreate();
        });
    }

    private _updateLoop = (time: number): void => {
        const rawDelta = Math.max((time - this._lastLoopTimestamp - this._awayTime) / 1000, 0);
        const frameDelta = Math.min(rawDelta, Engine.MAX_FRAME_DELTA);
        this._awayTime = 0;
        this._lastLoopTimestamp = time;
        this._accumulator += frameDelta;

        window.IS_ENGINE = true;

        try {
            while (this._accumulator + Engine._TIMESTEP_EPSILON >= Engine.FIXED_TIMESTEP) {
                this._accumulator = Math.max(this._accumulator - Engine.FIXED_TIMESTEP, 0);
                this._curTime += Engine.FIXED_TIMESTEP * 1000;
                this._deltaTime = Engine.FIXED_TIMESTEP;
                this._stepUpdate();

                if (!this.isRunning) {
                    return;
                }
            }

            this._deltaTime = frameDelta;
            this._render(frameDelta);
        }
        finally {
            window.IS_ENGINE = false;
        }

        if (this.isRunning) {
            this._nextAnimationFrame = requestAnimationFrame(this._updateLoop);
        }
    }

    private _stepUpdate = (): void => {
        this._dispatchInputEvents();

        if (this.enableUpdate) {
            try {
                this._updateInstances();
                this._updateAnimations();
                this._mapInstanceOverlaps();
                this._dispatchCollisionEvents();
                this._updateCamera();
            }
            catch (e) {
                console.error(e);
                this.stop();
            }
        }
    }

    private _render = (frameDelta: number): void => {
        this._renderer.render();
        this._transition.render(frameDelta);
        this._dialogBox.render(frameDelta);
        this._dialogFullscreen.render(frameDelta);
    }

    private _dispatchInputEvents = (): void => {
        //Dispatch keyboard events
        for (let [code, state] of this._keymap){
            if (state != KEY_STATE.NONE){
                let nextState: KEY_STATE = state;

                if (this.enableInput){
                    this._dispatchLogicEvent<E_KEYBOARD>('e_keyboard', {
                        which_key: code.toUpperCase(),
                        code: code,
                        type: state,
                    });
                }
                else if (state == KEY_STATE.DOWN){
                    this._dialogBox.checkInteractKey(code);
                    this._dialogFullscreen.checkInteractKey(code);
                }

                switch(state){
                    case KEY_STATE.DOWN:
                        nextState = KEY_STATE.PRESSED;
                        break;
                    case KEY_STATE.UP:
                        nextState = KEY_STATE.NONE;
                        break;
                }

                this._keymap.set(code, nextState);
            }
        }

        //Dispatch mouse events
        {
            const instances = this.getInstancesAtPosition(this.mouse.pos);
            const eventType = this.mouse.down ? MOUSE_EVENT.DOWN : MOUSE_EVENT.UP;

            this._dispatchLogicEvent<E_MOUSE_BUTTON>('e_mouse_button', {
                type: eventType,
                buttons: this.mouse.buttons,
                pos: this.mouse.pos,
                instances,
            });
        }

        if (this.mouse.moved){
            this._dispatchLogicEvent<E_MOUSE_MOVE>('e_mouse_move');
            this.mouse.moved = false;
        }
    }

    private _updateInstances = (): void => {
        this._loadedRoom.instances.forEach(instance => {
            instance.onUpdate(this._deltaTime);
        });
    }

    private _updateAnimations = (): void => {
        this._loadedRoom.instances.forEach(instance => {
            instance.advanceAnimation(this._deltaTime);

            if (instance.needsRenderUpdate){
                this._renderer.updateInstance(instance, instance.animFrame);
                instance.needsRenderUpdate = false;
            }
        });
    }

    private _updateCamera = (): void =>{
        this._loadedRoom.camera.update(this.deltaTime, this._loadedRoom!, this._renderer.updateViewMatrix);
    }

    private _mapInstanceOverlaps = (): void =>{
        this._loadedRoom!.instances.forEach(instance => {
            if (!instance.hasCollisionEvent) return;

            const overlappingInstances = this.getInstancesOverlapping(instance);

            //iterate over overlapped instances and make collision entries
            for (let i = 0; i < overlappingInstances.length; i++){
                const collisionInstance = overlappingInstances[i];
                this.registerCollision(instance, collisionInstance);
            }
        });
    }

    private _dispatchCollisionEvents = (): void =>{
        this._collisionMap.forEach(instanceEntry => {
            const sourceInstance = instanceEntry.sourceInstance;

            instanceEntry.collisions.forEach(collision => {
                if (collision.active){
                    let eventType: Node_Enums.COLLISION_EVENT;

                    if (collision.startCollision == this._curTime || collision.force){
                        eventType = Node_Enums.COLLISION_EVENT.START;
                    }
                    else if (collision.lastChecked != this._curTime){
                        eventType = Node_Enums.COLLISION_EVENT.STOP;
                        collision.active = false;
                    }
                    else{
                        eventType = Node_Enums.COLLISION_EVENT.REPEAT;
                    }

                    collision.force = false;

                    sourceInstance.onCollision({
                        type: eventType,
                        instance: collision.instance,
                        normal: collision.normal,
                    });
                }
            });
        });
    }

    private _parseGameData = (gameData: string): iGameData => {
        type serialSprite = tSerializedGameData["sprites"][number];
        type serialObject = tSerializedGameData["objects"][number];
        type serialRoom = tSerializedGameData["rooms"][number];
        type serialLogic = tSerializedGameData["logic"][number];

        const loadedData = {} as iGameData;
        const spriteMap = new Map<symbol, Sprite>();
        const objectMap = new Map<symbol, Game_Object>();
        const logicMap = new Map<symbol, iEngineLogic>();
        const assetMap: AssetMap = {
            sprite: spriteMap,
            object: objectMap,
            engineLogic: logicMap,
        };
        const assetIDs = new Cached_Generator<number, symbol>(()=>Symbol());
        let parsedJson: tSerializedGameData;

        try {
            parsedJson = JSON.parse(gameData);
        }
        catch (e) {
            console.error("ERROR: Engine could not parse provided JSON", e);
            throw e;
        }

        loadedData.logic = parsedJson.logic.map((l: serialLogic) => {
            const logic = new Logic(l, assetIDs, this);
            logicMap.set(logic.id, logic);
            return logic;
        });

        loadedData.sprites = parsedJson.sprites.map((s: serialSprite) => {
            const sprite = Sprite.fromSaveData(s, assetIDs);
            spriteMap.set(sprite.id, sprite);
            return sprite;
        });

        loadedData.objects = parsedJson.objects.map((o: serialObject) => {
            const object = Game_Object.fromSaveData(o, assetIDs, spriteMap, logicMap);
            objectMap.set(object.id, object);
            return object;
        });

        loadedData.rooms = parsedJson.rooms.map((r: serialRoom) => Room.fromSaveData(r, assetIDs, assetMap));

        loadedData.startRoom = parsedJson.startRoom ? assetIDs.getVal(parsedJson.startRoom) : loadedData.rooms[0].id;

        loadedData.logic.forEach(logic => logic.dispatchAfterGameDataLoaded());

        return loadedData;
    }

    private _bindInputEvents = ()=>{
        document.addEventListener('visibilitychange', this._visibilityChange);
        document.addEventListener("keydown", this._keyDown);
        document.addEventListener("keyup", this._keyUp);
        this._canvas.addEventListener("mousedown", this._mouseDown);
        this._canvas.addEventListener("mouseup", this._mouseUp);
        this._canvas.addEventListener("mousemove", this._mouseMove);
        this._canvas.addEventListener("mouseleave", this._mouseLeave);
        this._canvas.addEventListener("contextmenu", this._contextMenu);
    }

    private _unbindInputEvents = ()=>{
        document.removeEventListener('visibilitychange', this._visibilityChange);
        document.removeEventListener('keydown', this._keyDown);
        document.removeEventListener('keyup', this._keyUp);
        this._canvas.removeEventListener('mousedown', this._mouseDown);
        this._canvas.removeEventListener('mouseup', this._mouseUp);
        this._canvas.removeEventListener('mousemove', this._mouseMove);
        this._canvas.removeEventListener('mouseleave', this._mouseLeave);
        this._canvas.removeEventListener('mouseleave', this._contextMenu);
    }

    private _visibilityChange = (): void => {
        if (document.visibilityState == 'hidden'){
            this._awayTime = performance.now();
            this._keymap.forEach((_, key)=>{
                this._keymap.set(key, KEY_STATE.NONE);
            });
            this.mouse.down = false;
            this.mouse.buttons = 0;
        }
        else{
            this._awayTime = performance.now() - this._awayTime;
        }
    }

    private _keyDown = (e: KeyboardEvent): void =>{
        const keyGet = this._keymap.get(e.code) ?? KEY_STATE.NONE;
        const inactive = keyGet == KEY_STATE.NONE;

        if (inactive){
            this._keymap.set(e.code, KEY_STATE.DOWN);
        }
    }

    private _keyUp = (e: KeyboardEvent): void =>{
        this._keymap.set(e.code, KEY_STATE.UP);
    }

    private _mouseDown = (e: MouseEvent): void =>{
        this.mouse.down = true;
        this.mouse.buttons = e.buttons;
    }

    private _mouseUp = (e: MouseEvent): void =>{
        this.mouse.down = false;
        this.mouse.buttons = e.buttons;
    }

    private _mouseMove = (e: MouseEvent): void =>{
        this.mouse.screenPos.set(e.offsetX, e.offsetY);
        this.mouse.pos.copy(this._screenToWorldPos(this.mouse.screenPos));
        this.mouse.moved = true;
    }

    private _mouseLeave = (e: MouseEvent): void =>{
        if (this.mouse.down){
            this._mouseUp(e);
        }
    }

    private _contextMenu = (e: MouseEvent): void =>{
        e.preventDefault();
    }

    private _screenToWorldPos = (pos: Readonly<Vec2>): Vec2 =>{
        const p = pos.clone();

        //convert to clip space
        p.divide(new Vec2(this._canvas.clientWidth, this._canvas.clientHeight));
        p.subtractScalar(0.5);
        p.multiplyScalar(2);
        p.y *= -1;

        //convert to world space
        p.multiplyMat3(this._renderer.viewMatrixInv.clone().transpose());

        return p;
    }

    private _registerInstanceEvents = (instance: Instance_Object): void =>{
        const logicEvents = instance.logic?.events;

        logicEvents?.forEach((_, key) => {
            this._registerNodeEvent(key, instance);
        });
    }

    private _registerNodeEvent = (eventName: string, instance: Instance_Object)=>{
        let registeredInstances = this._nodeEventMap.get(eventName);

        if (!registeredInstances){
            registeredInstances = new Array();
            this._nodeEventMap.set(eventName, registeredInstances);
        }

        registeredInstances.push(instance);
    }

    private _dispatchLogicEvent = <T extends iEventSignature>(eventName: T['id'], data?: T['data']): void => {
        const registeredInstances = this._nodeEventMap.get(eventName);
        const staleInstanceIndexes = new Array<number>();

        if (!registeredInstances) return;

        //dispatch events
        for (let i = 0; i < registeredInstances.length; i++) {
            const instance = registeredInstances[i];

            if (instance.room) {
                instance.executeNodeEvent(eventName, data);
            }
            else {
                staleInstanceIndexes.push(i);
            }
        }

        //purge stale instances
        const sortedIndexes = [...staleInstanceIndexes].sort((a, b) => b - a);

        for (let i = 0; i < sortedIndexes.length; i++) {
            registeredInstances.splice(sortedIndexes[i], 1);
        }
    }

    private _clearNodeEvents = (): void =>{
        this._nodeEventMap = new Map();
    }

    private _filterOverlapping = ({id, pos, TYPE}: {id: symbol, pos: Vec2, TYPE: INSTANCE_TYPE}): Instance_Base[] =>{
        const broadCheck = this.room!.getInstancesInRadius(pos, 32);
        return broadCheck.filter(checkEntity => (
                checkEntity.pos.x + 16 > pos.x &&
                checkEntity.pos.x < pos.x + 16 &&
                checkEntity.pos.y + 16 > pos.y &&
                checkEntity.pos.y < pos.y + 16 &&
                (checkEntity.id != id || checkEntity.TYPE != TYPE)
        ));
    }

    start = (): void =>{
        window.IS_ENGINE = true;
        this._timeStart = performance.now();
        this._curTime = this._timeStart;
        this._lastLoopTimestamp = this._timeStart;
        this._accumulator = 0;
        this._awayTime = 0;
        this._deltaTime = 0;

        this._bindInputEvents();

        //load first room
        if (this._gameData.rooms.length <= 0){
            this.error(['Engine'], 'No rooms found in game data');
            this.stop();
            return;
        }
        else{
            const startRoomId = this._gameData.startRoom ?? this._gameData.rooms[0].id;

            try{
                this.loadRoom(startRoomId);
            }
            catch (e){
                console.error(e);
                this.stop();
                return;
            }
        }

        this._updateCamera();
        this._render(0);
        this._nextAnimationFrame = requestAnimationFrame(this._updateLoop);
        window.IS_ENGINE = false;

        Instance_Exit.bindEngineEvents(this);
    }

    stop = (): void =>{
        cancelAnimationFrame(this._nextAnimationFrame);
        this._unbindInputEvents();
        this._keymap = new Map();
        this._nodeEventMap = new Map();
        this._collisionMap = new Map();
        this._globalVariables = new Map();
        this._accumulator = 0;
        this._deltaTime = 0;
        this._awayTime = 0;
        this._timeStart = -1;
        window.IS_ENGINE = false;
        this.onStop.emit();
    }

    getRoomData = (roomId: symbol): Room | undefined => {
        return this._gameData.rooms.find(room => room.id == roomId);
    }

    setTransition = (transitionType: TRANSITION_TYPE): Transition_Base => {
        this._transition = this._transitionMap.get(transitionType) ?? this._transitionMap.get(TRANSITION_TYPE.NONE)!;
        return this._transition;
    }

    triggerEnding = (endingText: string): void =>{
        this.enableInput = false;
        this.enableUpdate = false;
        this._dialogFullscreen.onClose.listen(()=>this.restart(), {once:true});
        this._dialogFullscreen.open(endingText, Engine.DEFAULT_ACTION_KEY);
    }

    registerCollision = (sourceInstance: Instance_Base, collisionInstance: Instance_Base, normal?: Vec2, force = false): void =>{
        let sourceInstanceEntry = this._collisionMap.get(sourceInstance.id);
        let subInstanceEntry;

        //create entry for source instance if it does not already exist
        if (!sourceInstanceEntry){
            sourceInstanceEntry = {
                sourceInstance,
                collisions: new Map(),
            }
            this._collisionMap.set(sourceInstance.id, sourceInstanceEntry);
        }

        subInstanceEntry = sourceInstanceEntry.collisions.get(collisionInstance.id);

        //Register collision to map
        if (subInstanceEntry){
            if (normal){
                subInstanceEntry.normal = normal;
            }

            subInstanceEntry.startCollision = subInstanceEntry.active ? subInstanceEntry.startCollision : this._curTime;
            subInstanceEntry.lastChecked = this._curTime;
            subInstanceEntry.active = true;
            subInstanceEntry.force = force;
        }
        else{
            sourceInstanceEntry.collisions.set(collisionInstance.id, {
                instance: collisionInstance,
                normal: normal,
                startCollision: this._curTime,
                lastChecked: this._curTime,
                active: true,
                force,
            });
        }
    }

    getInstancesAtPosition = (pos: Vec2): Instance_Base[] =>{
        const broadCheck = this.room!.getInstancesInRadius(pos, 32);
        return broadCheck.filter(instance =>
            Util.isInBounds(
                pos.x,
                pos.y,
                instance.pos.x,
                instance.pos.y,
                instance.pos.x + 15,
                instance.pos.y + 15
            )
        );
    }

    getInstancesOverlapping = (instance: Instance_Base): Instance_Object[] =>{
        return this._filterOverlapping(instance) as Instance_Object[];
    }

    addInstance = (instance: Instance_Base): void => {
        this.room!.addInstance(instance);

        if (instance.renderable){
            this._renderer.addInstance(instance);
        }

        if (instance.TYPE == INSTANCE_TYPE.OBJECT){
            this._registerInstanceEvents(instance as Instance_Object);
        }
    }

    removeInstance = (instance: Instance_Base): void =>{
        const wasRemoved = !!this.room!.removeInstance(instance.id);

        if (wasRemoved && instance.renderable){
            this._renderer.removeInstance(instance);
        }

        instance.needsRenderUpdate = false;
    }

    setInstancePosition = (instance: Instance_Base, pos: Vec2): void =>{
        this.room!.setInstancePosition(instance, pos);

        if (instance.renderable){
            this._renderer.updateInstance(instance);
        }
    }

    translateInstance = (instance: Instance_Base, velocity: Readonly<Vec2>): void => {
        const vel = velocity.clone().scale(this._deltaTime);
        const newPos = instance.pos.clone().add(vel);
        this.setInstancePosition(instance, newPos);
    }

    moveAndSlide = (instance: Instance_Base, velocity: Vec2): void => {
        const vel = velocity.clone().scale(this._deltaTime);
        const nearByInstances = this.room.getInstancesInRadius(instance.pos, vel.length())
            .filter(i => i.isSolid && i.id != instance.id);
        const result = Physics.moveAndSlide(instance.pos, nearByInstances, vel);

        this.setInstancePosition(instance, result.point);
        result.collisions.forEach(({instance: collisionBody, normal}) => {
            this.registerCollision(instance, collisionBody, normal);
            this.registerCollision(collisionBody, instance, normal);
        });
    }

    refreshRenderedInstance = (instance: Instance_Base): void =>{
        if (this._renderer.hasInstance(instance.id)){
            this._renderer.removeInstance(instance);
        }

        if (!instance.renderable) return;

        this._renderer.addInstance(instance);
    }

    createGlobalVariable = (name: string, value: unknown, type: SOCKET_TYPE, isList: boolean): void =>{
        const varname = name.trim().toLowerCase();
        this._globalVariables.set(varname, {value, type, isList});
    }

    setGlobalVariable = (name: string, value: unknown): void =>{
        const varname = name.trim().toLowerCase();
        const varGet = this._globalVariables.get(varname);

        if (varGet){
            varGet.value = value;
        }
    }

    getGlobalVariable = (name: string): iEngineVariable | null =>{
        const varname = name.trim().toLowerCase();
        return this._globalVariables.get(varname) ?? null;
    }

    openDialogBox = (text: string, pause: boolean, fullscreen: boolean, interactionKey = Engine.DEFAULT_ACTION_KEY): Dialog_Base =>{
        const dialogBox = fullscreen ? this._dialogFullscreen : this._dialogBox;

        dialogBox.onOpen.listen(()=>{
            this.enableInput = false;
            this.enableUpdate = !pause;
        }, {once:true});
        dialogBox.onClose.listen(()=>{
            this.enableInput = true;
            this.enableUpdate = true;
        }, {once:true});
        dialogBox.open(text, interactionKey);

        return dialogBox;
    }

    broadcastMessage = (name: string): void => {
        this._dispatchLogicEvent<E_MESSAGE>('e_message', {name});
    }
}

export default Engine;
