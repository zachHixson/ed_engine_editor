import assert from 'node:assert/strict';
import { Vec2 } from 'linearz';
import { Engine, Core } from '@engine/Engine';
import type { tSerializedGameData } from '@engine/core/interfaces';
import type { iEngineLogic, iEventSignature } from '@engine/core/LogicInterfaces';
import type { RoomSave } from '@engine/core/data_classes/Room';
import type { GameObjectSave } from '@engine/core/data_classes/Game_Object';
import type { InstanceObjectSave } from '@engine/core/data_classes/Instance_Object';
import type { iCollisionEvent } from '@engine/core/data_classes/Instance_Base';
import type { E_KEYBOARD } from '@engine/core/nodes/Cat_Events';

type Listener = (event: unknown) => void;
type RafCallback = (time: number) => void;

class MockEventTarget {
    private _listeners = new Map<string, Set<Listener>>();

    addEventListener(type: string, listener: Listener): void {
        let set = this._listeners.get(type);
        if (!set) {
            set = new Set();
            this._listeners.set(type, set);
        }
        set.add(listener);
    }

    removeEventListener(type: string, listener: Listener): void {
        this._listeners.get(type)?.delete(listener);
    }

    dispatch(type: string, event: unknown): void {
        this._listeners.get(type)?.forEach(fn => fn(event));
    }
}

function createMockGL(): WebGL2RenderingContext {
    const noop = () => {};
    const handler: ProxyHandler<Record<string, unknown>> = {
        get(_target, prop: string) {
            if (prop === 'getShaderParameter' || prop === 'getProgramParameter') return () => true;
            if (prop === 'getAttribLocation') return () => 0;
            if (prop === 'getUniformLocation') return () => ({});
            if (
                prop === 'createBuffer' ||
                prop === 'createTexture' ||
                prop === 'createProgram' ||
                prop === 'createShader' ||
                prop === 'createVertexArray'
            ) {
                return () => ({});
            }
            if (prop === 'getShaderInfoLog' || prop === 'getProgramInfoLog') return () => '';
            if (typeof prop === 'string' && prop === prop.toUpperCase()) return 1;
            return noop;
        },
    };
    return new Proxy({}, handler) as unknown as WebGL2RenderingContext;
}

class MockCanvas extends MockEventTarget {
    clientWidth = 240;
    clientHeight = 240;
    width = 240;
    height = 240;

    getContext(kind: string): WebGL2RenderingContext | null {
        return kind === 'webgl2' ? createMockGL() : null;
    }
}

class MockDocument extends MockEventTarget {
    visibilityState = 'visible';
}

class MockHarness {
    canvas = new MockCanvas();
    doc = new MockDocument();
    nowMs = 0;
    private _nextId = 1;
    private _rafQueue = new Map<number, RafCallback>();
    engine: Engine;

    constructor(gameData: tSerializedGameData) {
        (globalThis as unknown as Record<string, unknown>).document = this.doc;
        (globalThis as unknown as Record<string, unknown>).window = { IS_ENGINE: false };
        (globalThis as unknown as Record<string, unknown>).performance = { now: () => this.nowMs };
        (globalThis as unknown as Record<string, unknown>).requestAnimationFrame = (cb: RafCallback): number => {
            const id = this._nextId++;
            this._rafQueue.set(id, cb);
            return id;
        };
        (globalThis as unknown as Record<string, unknown>).cancelAnimationFrame = (id: number): void => {
            this._rafQueue.delete(id);
        };

        this.engine = new Engine(this.canvas as unknown as HTMLCanvasElement, JSON.stringify(gameData));
    }

    start(): void {
        this.engine.start();
    }

    stop(): void {
        this.engine.stop();
    }

    keyDown(code: string): void {
        this.doc.dispatch('keydown', { code });
    }

    keyUp(code: string): void {
        this.doc.dispatch('keyup', { code });
    }

    stepFrame(dtMs: number): void {
        this.nowMs += dtMs;
        const callbacks = Array.from(this._rafQueue.values());
        this._rafQueue.clear();
        for (const cb of callbacks) {
            cb(this.nowMs);
        }
    }

    runForDuration(totalMs: number, hz: number): void {
        const frameMs = 1000 / hz;
        const frames = Math.round(totalMs / frameMs);
        for (let i = 0; i < frames; i++) {
            this.stepFrame(frameMs);
        }
    }
}

function makeInstanceSave(id: number, objId: number, x: number, y: number): InstanceObjectSave {
    return [
        id,
        `inst_${id}`,
        Core.INSTANCE_TYPE.OBJECT,
        Core.Util.vec2ToU32(new Vec2(x, y)),
        '',
        [],
        '',
        '',
        0,
        0,
        objId,
        '',
        'K',
    ];
}

function makeGameData(instances: InstanceObjectSave[], gravity = 9.81): tSerializedGameData {
    const playerObj: GameObjectSave = [1, 'player', 0, 0, '', 6, 1, 0, 0, 1, 1, 0, 'TD', 1, 0, '', []];
    const floorObj: GameObjectSave = [2, 'floor', 1, 0, '', 6, 1, 0, 0, 1, 0, 0, 'TD', 1, 0, '', []];
    const sensorObj: GameObjectSave = [3, 'sensor', 2, 0, '', 6, 1, 0, 0, 0, 0, 0, 'TD', 1, 0, '', []];

    const room: RoomSave = [
        1,
        'main',
        0,
        [15, [8, 8], [0, 0], 'L', 'R', 10, '', 'S'],
        instances,
        'ffffff',
        0,
        1,
        gravity,
        [],
    ];

    return {
        startRoom: 1,
        sprites: [],
        objects: [playerObj, floorObj, sensorObj],
        rooms: [room],
        logic: [],
    };
}

function attachMockLogic(
    instance: Core.Instance_Object,
    handlers: {
        onUpdate?: (inst: Core.Instance_Object, dt: number) => void;
        onKey?: (inst: Core.Instance_Object, data: E_KEYBOARD['data']) => void;
        onCollision?: (inst: Core.Instance_Object, event: iCollisionEvent) => void;
    }
): void {
    const events = new Map<string, unknown>();
    if (handlers.onUpdate) events.set('e_update', true);
    if (handlers.onKey) events.set('e_keyboard', true);
    if (handlers.onCollision) events.set('e_collision', true);

    const logic: iEngineLogic = {
        events: events as iEngineLogic['events'],
        localVariableDefaults: new Map(),
        dispatchOnCreate: () => {},
        executeEvent<T extends iEventSignature>(eventName: T['id'], inst: Core.Instance_Object, data?: T['data']): void {
            if (eventName === 'e_update' && handlers.onUpdate) {
                handlers.onUpdate(inst, data as number);
            }
            if (eventName === 'e_keyboard' && handlers.onKey) {
                handlers.onKey(inst, data as E_KEYBOARD['data']);
            }
            if (eventName === 'e_collision' && handlers.onCollision) {
                handlers.onCollision(inst, data as iCollisionEvent);
            }
        },
    };
    instance.objRef.logicScript = logic;
}

function assertClose(actual: number, expected: number, eps: number, label: string): void {
    assert.ok(
        Math.abs(actual - expected) <= eps,
        `${label}: expected ${expected}, got ${actual} (diff ${Math.abs(actual - expected)})`
    );
}

// 1. Jump arc & gravity invariance across 30, 60, 144, 240 Hz
function testJumpArcInvariance(): void {
    const rates = [30, 60, 144, 240];
    const results: Array<{ hz: number; steps: number; peakY: number; finalY: number }> = [];

    for (const hz of rates) {
        const floorTiles: InstanceObjectSave[] = [];
        for (let i = 0; i < 6; i++) {
            floorTiles.push(makeInstanceSave(10 + i, 2, i * 16, 0));
        }
        const harness = new MockHarness(makeGameData([makeInstanceSave(1, 1, 32, 16), ...floorTiles], 9.81));
        harness.start();

        const player = harness.engine.room.instances.find(i => i.objRef?.name === 'player') as Core.Instance_Object;
        assert.ok(player, 'player instance exists');

        let steps = 0;
        let peakY = player.pos.y;
        attachMockLogic(player, {
            onUpdate: (inst) => {
                steps++;
                peakY = Math.max(peakY, inst.pos.y);
            },
        });

        // Allow player to settle on floor briefly, then apply upward jump impulse.
        harness.runForDuration(200, hz);
        player.applyForce(new Vec2(0, 180));
        harness.runForDuration(1300, hz);

        results.push({ hz, steps, peakY, finalY: player.pos.y });
        harness.stop();
    }

    const baseline = results[1]; // 60 Hz
    for (const r of results) {
        assert.equal(r.steps, baseline.steps, `step count matches at ${r.hz} Hz`);
        assertClose(r.peakY, baseline.peakY, 1e-6, `peak jump height matches at ${r.hz} Hz`);
        assertClose(r.finalY, baseline.finalY, 1e-6, `final Y matches at ${r.hz} Hz`);
    }
    assert.ok(baseline.peakY > 32, `jump should lift player noticeably (peakY=${baseline.peakY})`);
    console.log('✅ jump arc & gravity invariance across 30/60/144/240 Hz:', baseline);
}

// 2. Horizontal movement + ground friction invariance across 30, 60, 144 Hz
function testHorizontalMovementAndFriction(): void {
    const rates = [30, 60, 144];
    const results: Array<{ hz: number; finalX: number; steps: number }> = [];

    for (const hz of rates) {
        const floorTiles: InstanceObjectSave[] = [];
        for (let i = 0; i < 20; i++) {
            floorTiles.push(makeInstanceSave(10 + i, 2, i * 16, 0));
        }
        const harness = new MockHarness(makeGameData([makeInstanceSave(1, 1, 16, 16), ...floorTiles], 9.81));
        harness.start();

        const player = harness.engine.room.instances.find(i => i.objRef?.name === 'player') as Core.Instance_Object;
        let steps = 0;
        attachMockLogic(player, {
            onKey: (inst, data) => {
                if (data.code === 'ArrowRight' && data.type === Core.KEY_STATE.PRESSED) {
                    inst.moveVector.x += 60;
                }
            },
            onUpdate: () => {
                steps++;
            },
        });
        // Re-register keyboard listener in engine map for this instance.
        (harness.engine as unknown as { _registerInstanceEvents: (i: Core.Instance_Object) => void })._registerInstanceEvents(player);

        // Apply ground friction impulse and hold right arrow for 1s (multiples of 1/60 s).
        player.applyForce(new Vec2(120, 0));
        harness.keyDown('ArrowRight');
        harness.runForDuration(1000, hz);
        harness.keyUp('ArrowRight');
        harness.runForDuration(500, hz);

        results.push({ hz, finalX: player.pos.x, steps });
        harness.stop();
    }

    const baseline = results[1]; // 60 Hz
    for (const r of results) {
        assert.equal(r.steps, baseline.steps, `step count matches at ${r.hz} Hz`);
        assertClose(r.finalX, baseline.finalX, 1e-6, `final X matches at ${r.hz} Hz`);
    }
    console.log('✅ horizontal movement & ground friction invariance across 30/60/144 Hz:', baseline);
}

// 3. Input edge handling on 0-step (144 Hz) and multi-step (30 Hz) frames
function testInputEdgeHandling(): void {
    // 144 Hz: press key before a 0-step frame; KEY_STATE.DOWN must fire on the next fixed step.
    {
        const harness = new MockHarness(makeGameData([makeInstanceSave(1, 3, 16, 16)], 0));
        harness.start();
        const inst = harness.engine.room.instances.find(i => i.objRef?.name === 'sensor') as Core.Instance_Object;
        const events: string[] = [];
        attachMockLogic(inst, {
            onKey: (_i, data) => {
                if (data.code === 'Space') events.push(data.type);
            },
        });
        (harness.engine as unknown as { _registerInstanceEvents: (i: Core.Instance_Object) => void })._registerInstanceEvents(inst);

        harness.keyDown('Space');
        harness.stepFrame(1000 / 144); // ~6.94 ms -> 0 fixed steps
        assert.deepEqual(events, [], '0-step frame should not consume KEY_STATE.DOWN');

        harness.stepFrame(1000 / 144); // ~13.89 ms -> 0 fixed steps
        assert.deepEqual(events, [], 'second 0-step frame should not consume KEY_STATE.DOWN');

        harness.stepFrame(1000 / 144); // ~20.83 ms -> 1 fixed step
        assert.deepEqual(events, [Core.KEY_STATE.DOWN], 'KEY_STATE.DOWN should fire once on next fixed step');
        harness.stop();
    }

    // 30 Hz: press key before a 2-step frame; DOWN fires once, PRESSED fires on step 2.
    {
        const harness = new MockHarness(makeGameData([makeInstanceSave(1, 3, 16, 16)], 0));
        harness.start();
        const inst = harness.engine.room.instances.find(i => i.objRef?.name === 'sensor') as Core.Instance_Object;
        const events: string[] = [];
        attachMockLogic(inst, {
            onKey: (_i, data) => {
                if (data.code === 'Space') events.push(data.type);
            },
        });
        (harness.engine as unknown as { _registerInstanceEvents: (i: Core.Instance_Object) => void })._registerInstanceEvents(inst);

        harness.keyDown('Space');
        harness.stepFrame(1000 / 30); // ~33.33 ms -> 2 fixed steps
        assert.deepEqual(
            events,
            [Core.KEY_STATE.DOWN, Core.KEY_STATE.PRESSED],
            '30 Hz 2-step frame must fire DOWN once and PRESSED on step 2'
        );
        harness.stop();
    }

    console.log('✅ input edge handling (144 Hz 0-step & 30 Hz 2-step)');
}

// 4. Collision START / REPEAT / STOP lifecycle across multi-step (30 Hz) and 0-step (144 Hz) frames
function testCollisionLifecycle(): void {
    for (const hz of [30, 144]) {
        const harness = new MockHarness(
            makeGameData([makeInstanceSave(1, 3, 16, 16), makeInstanceSave(2, 3, 16, 16)], 0)
        );
        harness.start();
        const [a, b] = harness.engine.room.instances.toArray() as Core.Instance_Object[];
        const events: Core.Node_Enums.COLLISION_EVENT[] = [];
        attachMockLogic(a, {
            onCollision: (_i, ev) => {
                if (ev.instance.id === b.id) events.push(ev.type);
            },
        });

        // Force-cache rebuild of hasCollisionEvent before running frames.
        harness.stepFrame(1000 / 30); // 2 fixed steps while overlapping -> START, REPEAT
        assert.equal(events[0], Core.Node_Enums.COLLISION_EVENT.START, `${hz} Hz: first event is START`);
        assert.equal(events[1], Core.Node_Enums.COLLISION_EVENT.REPEAT, `${hz} Hz: second event is REPEAT`);

        if (hz === 144) {
            const countBefore = events.length;
            harness.stepFrame(1000 / 144); // 0 fixed steps must not emit STOP
            assert.equal(events.length, countBefore, '144 Hz 0-step frame must not emit spurious STOP');
        }

        harness.engine.setInstancePosition(b, new Vec2(200, 200));
        harness.stepFrame(1000 / 30); // 2 fixed steps after separation -> STOP once (inactive on step 2)
        const stops = events.filter(e => e === Core.Node_Enums.COLLISION_EVENT.STOP);
        assert.equal(stops.length, 1, `${hz} Hz: STOP emitted exactly once after separation`);
        harness.stop();
    }

    console.log('✅ collision START/REPEAT/STOP lifecycle across 30 Hz and 144 Hz');
}

// 5. Render & Timer frameDelta preservation
function testFrameDeltaPreservation(): void {
    const harness = new MockHarness(makeGameData([makeInstanceSave(1, 3, 16, 16)], 0));
    harness.start();

    const frameMs = 1000 / 144;
    harness.stepFrame(frameMs);
    assertClose(harness.engine.deltaTime, frameMs / 1000, 1e-9, '144 Hz deltaTime restored to frameDelta');

    harness.stepFrame(5000);
    assertClose(
        harness.engine.deltaTime,
        Engine.MAX_FRAME_DELTA,
        1e-9,
        'huge frame spike deltaTime clamped to MAX_FRAME_DELTA'
    );
    harness.stop();

    console.log('✅ render/timer frameDelta preservation');
}

// 6. Spiral-of-death clamping (5.0s jump executes at most 15 fixed steps)
function testSpiralOfDeathClamping(): void {
    const harness = new MockHarness(makeGameData([makeInstanceSave(1, 3, 16, 16)], 0));
    harness.start();
    const inst = harness.engine.room.instances.find(i => i.objRef?.name === 'sensor') as Core.Instance_Object;
    let steps = 0;
    attachMockLogic(inst, {
        onUpdate: () => {
            steps++;
        },
    });

    harness.stepFrame(5000);
    const expectedMaxSteps = Math.floor(Engine.MAX_FRAME_DELTA / Engine.FIXED_TIMESTEP);
    assert.equal(steps, expectedMaxSteps, `5s frame jump should clamp to ${expectedMaxSteps} fixed steps`);
    harness.stop();

    console.log(`✅ spiral-of-death clamp (${steps} steps for 5.0s frame)`);
}

testJumpArcInvariance();
testHorizontalMovementAndFriction();
testInputEdgeHandling();
testCollisionLifecycle();
testFrameDeltaPreservation();
testSpiralOfDeathClamping();
console.log('All fixed timestep tests passed.');
